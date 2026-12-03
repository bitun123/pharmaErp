import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { makeNormalizedBatch } from "../../utils/inventory/normalize.js";
import type { Prisma } from "../../generated/prisma/client.js";
import {
  bulkStockRowSchema,
  type BulkStockUpdateInput,
  type ListStockQuery,
  type ManualStockUpdateInput,
} from "@repo/contracts";

const SORTABLE_FIELDS = new Set(["expiryDate", "quantity", "createdAt", "updatedAt"]);
const LOW_STOCK_THRESHOLD = 10;
const EXPIRING_SOON_DAYS = 5;

function getUtcExpiryBounds() {
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const endOfSoonWindow = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + EXPIRING_SOON_DAYS, 23, 59, 59, 999),
  );
  return { startOfToday, endOfSoonWindow };
}

function parseExpiryRaw(raw?: string | null): Date | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,2})\s*[\/-]\s*(\d{2,4})$/);
  if (!match) return null;
  const month = Number(match[1]);
  const rawYear = Number(match[2]);
  const fullYear = rawYear < 100 ? 2000 + rawYear : rawYear;
  if (!Number.isInteger(month) || month < 1 || month > 12 || fullYear < 2000 || fullYear > 2100) {
    return null;
  }
  return new Date(Date.UTC(fullYear, month, 0));
}

function classifyStock(quantity: number, expiryDate: Date, startOfToday: Date, endOfSoonWindow: Date) {
  let expiryStatus: "EXPIRED" | "EXPIRING_SOON" | "HEALTHY" = "HEALTHY";
  if (expiryDate < startOfToday) {
    expiryStatus = "EXPIRED";
  } else if (expiryDate <= endOfSoonWindow) {
    expiryStatus = "EXPIRING_SOON";
  }
  return {
    expiryStatus,
    isLowStock: quantity < LOW_STOCK_THRESHOLD,
  };
}

/** Parses RFC-4180 CSV text into normalized row objects for bulk stock update. */
export function parseStockCsv(csvText: string): Array<Record<string, unknown>> {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[i + 1] === "\n") i++;
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];

  const headerAliases: Record<string, string> = {
    medicineid: "medicineId",
    medicine_id: "medicineId",
    medicinename: "medicineName",
    medicine_name: "medicineName",
    medicine: "medicineName",
    name: "medicineName",
    batchnumber: "batchNumber",
    batch_number: "batchNumber",
    batch: "batchNumber",
    quantity: "quantity",
    qty: "quantity",
    unitsperpack: "unitsPerPack",
    units_per_pack: "unitsPerPack",
    packsize: "unitsPerPack",
    purchaseprice: "purchasePrice",
    purchase_price: "purchasePrice",
    rate: "purchasePrice",
    mrp: "mrp",
    expirydate: "expiryDate",
    expiry_date: "expiryDate",
    expiryraw: "expiryRaw",
    expiry_raw: "expiryRaw",
    expiry: "expiryRaw",
    mode: "mode",
  };

  const headers = rows[0].map((h) => {
    const key = h.toLowerCase().replace(/[^a-z0-9_]/g, "");
    return headerAliases[key] ?? h;
  });

  return rows.slice(1).map((cells) => {
    const record: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      const value = cells[idx];
      if (value !== undefined && value !== "") {
        record[header] = value;
      }
    });
    return record;
  });
}

/** Lists batch-wise stock for the caller's shop with search, expiry status, low-stock filter, and FEFO sorting. */
export const listStockService = async (shopId: string, query: ListStockQuery) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const { startOfToday, endOfSoonWindow } = getUtcExpiryBounds();

  const where: Prisma.MedicineStockWhereInput = {
    ShopId: shopId,
    medicine: { deletedAt: null },
  };

  if (query.medicineId?.trim()) {
    where.medicineId = query.medicineId.trim();
  }

  if (query.expiryStatus === "expired") {
    where.expiryDate = { lt: startOfToday };
  } else if (query.expiryStatus === "expiringSoon") {
    where.expiryDate = { gte: startOfToday, lte: endOfSoonWindow };
  } else if (query.expiryStatus === "healthy") {
    where.expiryDate = { gt: endOfSoonWindow };
  }

  if (query.lowStock === "true") {
    where.quantity = { lt: LOW_STOCK_THRESHOLD };
  } else if (query.lowStock === "false") {
    where.quantity = { gte: LOW_STOCK_THRESHOLD };
  }

  if (query.search?.trim()) {
    const search = query.search.trim();
    where.OR = [
      { batchNumber: { contains: search, mode: "insensitive" } },
      { normalizedBatch: { contains: search.toUpperCase(), mode: "insensitive" } },
      { medicine: { name: { contains: search, mode: "insensitive" } } },
      { medicine: { brandName: { contains: search, mode: "insensitive" } } },
      { medicine: { genericName: { contains: search, mode: "insensitive" } } },
      { vendor: { name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const sortBy = SORTABLE_FIELDS.has(String(query.sortBy)) ? String(query.sortBy) : "expiryDate";
  const sortOrder = query.sortOrder === "desc" ? "desc" : "asc";

  const [total, stocks] = await prisma.$transaction([
    prisma.medicineStock.count({ where }),
    prisma.medicineStock.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: sortOrder }, { id: "asc" }],
      include: {
        medicine: {
          select: {
            id: true,
            name: true,
            strength: true,
            category: true,
            packSize: true,
            baseUnit: true,
            allowLoose: true,
            location: true,
          },
        },
        vendor: { select: { id: true, name: true } },
      },
    }),
  ]);

  const data = stocks.map((stock) => ({
    ...stock,
    ...classifyStock(stock.quantity, stock.expiryDate, startOfToday, endOfSoonWindow),
  }));

  const totalPages = Math.ceil(total / limit) || 1;
  return {
    data,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

/** Manually creates or updates a medicine batch stock row without a purchase invoice. */
export const manualStockUpdateService = async (shopId: string, input: ManualStockUpdateInput) => {
  const medicine = await prisma.medicine.findFirst({
    where: { id: input.medicineId, ShopId: shopId, deletedAt: null },
    select: { id: true, name: true, packSize: true },
  });
  if (!medicine) {
    throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found in this shop.", 404);
  }

  if (input.vendorId) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: input.vendorId, ShopId: shopId },
      select: { id: true },
    });
    if (!vendor) {
      throw new AppError("VENDOR_NOT_FOUND", "Selected vendor was not found in this shop.", 404);
    }
  }

  const normalizedBatch = makeNormalizedBatch(input.batchNumber);
  const parsedExpiry = input.expiryDate ?? parseExpiryRaw(input.expiryRaw);
  if (input.expiryRaw && !parsedExpiry) {
    throw new AppError("INVALID_EXPIRY_RAW", `Invalid expiryRaw '${input.expiryRaw}'. Expected MM/YY.`, 400);
  }

  const existing = await prisma.medicineStock.findUnique({
    where: {
      ShopId_medicineId_normalizedBatch: {
        ShopId: shopId,
        medicineId: medicine.id,
        normalizedBatch,
      },
    },
  });

  if (existing) {
    const nextQty = input.mode === "SET" ? input.quantity : existing.quantity + input.quantity;
    if (nextQty < 0) {
      throw new AppError(
        "INSUFFICIENT_STOCK",
        `Resulting stock cannot be negative (current: ${existing.quantity}, change: ${input.quantity}).`,
        400,
      );
    }

    return await prisma.medicineStock.update({
      where: { id: existing.id },
      data: {
        quantity: nextQty,
        ...(input.batchNumber ? { batchNumber: input.batchNumber } : {}),
        ...(input.unitsPerPack !== undefined ? { unitsPerPack: input.unitsPerPack } : {}),
        ...(input.purchasePrice !== undefined ? { purchasePrice: input.purchasePrice } : {}),
        ...(input.mrp !== undefined ? { mrp: input.mrp } : {}),
        ...(input.vendorId !== undefined ? { vendorId: input.vendorId } : {}),
        ...(parsedExpiry ? { expiryDate: parsedExpiry } : {}),
      },
      include: {
        medicine: { select: { id: true, name: true, baseUnit: true, category: true } },
      },
    });
  }

  if (!parsedExpiry) {
    throw new AppError(
      "EXPIRY_DATE_REQUIRED",
      "Expiry date (expiryDate or expiryRaw MM/YY) is required when adding a new batch.",
      400,
    );
  }
  if (input.quantity < 0) {
    throw new AppError("INVALID_QUANTITY", "Initial stock quantity for a new batch cannot be negative.", 400);
  }

  return await prisma.medicineStock.create({
    data: {
      ShopId: shopId,
      medicineId: medicine.id,
      batchNumber: input.batchNumber || null,
      normalizedBatch,
      quantity: input.quantity,
      unitsPerPack: input.unitsPerPack ?? medicine.packSize,
      purchasePrice: input.purchasePrice ?? 0,
      mrp: input.mrp ?? 0,
      vendorId: input.vendorId ?? null,
      expiryDate: parsedExpiry,
    },
    include: {
      medicine: { select: { id: true, name: true, baseUnit: true, category: true } },
    },
  });
};

/** Bulk-updates stock from CSV text/file or JSON rows with row-level validation and partial success. */
export const bulkStockUpdateService = async (
  shopId: string,
  input: BulkStockUpdateInput,
  csvBuffer?: Buffer,
) => {
  let rawRows: Array<Record<string, unknown>> = [];
  if (csvBuffer && csvBuffer.length > 0) {
    rawRows = parseStockCsv(csvBuffer.toString("utf8"));
  } else if (input.csv?.trim()) {
    rawRows = parseStockCsv(input.csv);
  } else if (input.rows && input.rows.length > 0) {
    rawRows = input.rows;
  }

  if (rawRows.length === 0) {
    throw new AppError(
      "EMPTY_BULK_STOCK",
      "Provide a non-empty CSV file, csv string, or rows array.",
      400,
    );
  }

  const updated: Array<{ row: number; medicineId: string; medicineName: string; batchNumber: string; quantity: number }> = [];
  const errors: Array<{ row: number; medicineName?: string; batchNumber?: string; error: string }> = [];

  for (let idx = 0; idx < rawRows.length; idx++) {
    const rowNumber = idx + 1;
    const raw = rawRows[idx];
    const parsed = bulkStockRowSchema.safeParse(raw);

    if (!parsed.success) {
      errors.push({
        row: rowNumber,
        medicineName: typeof raw.medicineName === "string" ? raw.medicineName : undefined,
        batchNumber: typeof raw.batchNumber === "string" ? raw.batchNumber : undefined,
        error: parsed.error.issues.map((i) => i.message).join("; "),
      });
      continue;
    }

    const row = parsed.data;
    if (!row.medicineId && !row.medicineName) {
      errors.push({
        row: rowNumber,
        batchNumber: row.batchNumber,
        error: "Either medicineId or medicineName is required.",
      });
      continue;
    }

    try {
      const medicine = row.medicineId
        ? await prisma.medicine.findFirst({
            where: { id: row.medicineId, ShopId: shopId, deletedAt: null },
            select: { id: true, name: true, packSize: true },
          })
        : await prisma.medicine.findFirst({
            where: {
              ShopId: shopId,
              deletedAt: null,
              name: { mode: "insensitive", equals: row.medicineName!.replace(/\s+/g, " ").trim() },
            },
            select: { id: true, name: true, packSize: true },
          });

      if (!medicine) {
        errors.push({
          row: rowNumber,
          medicineName: row.medicineName,
          batchNumber: row.batchNumber,
          error: "Medicine was not found in this shop.",
        });
        continue;
      }

      const result = await manualStockUpdateService(shopId, {
        medicineId: medicine.id,
        batchNumber: row.batchNumber,
        mode: row.mode ?? input.mode,
        quantity: row.quantity,
        unitsPerPack: row.unitsPerPack,
        purchasePrice: row.purchasePrice,
        mrp: row.mrp,
        expiryDate: row.expiryDate,
        expiryRaw: row.expiryRaw,
        reason: undefined,
      });

      updated.push({
        row: rowNumber,
        medicineId: medicine.id,
        medicineName: medicine.name,
        batchNumber: result.normalizedBatch ?? "NO-BATCH",
        quantity: result.quantity,
      });
    } catch (err: any) {
      errors.push({
        row: rowNumber,
        medicineName: row.medicineName,
        batchNumber: row.batchNumber,
        error: err?.message || "Failed to update stock row.",
      });
    }
  }

  return {
    summary: {
      totalRows: rawRows.length,
      updatedCount: updated.length,
      failedCount: errors.length,
    },
    updated,
    errors,
  };
};
