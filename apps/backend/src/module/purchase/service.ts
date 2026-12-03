import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { logger } from "../../config/logger.js";
import { deleteImage, uploadImage } from "../../services/imagekit.service.js";
import { getImageKitConfig } from "../../config/imagekit.js";
import { inngest } from "../../utils/inngest/client.js";
import { makeNormalizedBatch, makeNormalizedName } from "../../utils/inventory/normalize.js";
import { isUniqueViolation } from "../../utils/prisma-errors.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { InvoiceSource, InvoiceStatus, PurchaseItemStatus } from "../../generated/prisma/enums.js";
import type {
  ApprovePurchaseInvoiceInput,
  ListPurchaseInvoicesQuery,
  ScanBillInput,
} from "@repo/contracts";

const SORTABLE_FIELDS = new Set(["createdAt", "invoiceDate", "totalAmount", "status"]);

/**
 * Uploads a scanned bill image (if provided as a file), creates a PROCESSING PurchaseInvoice,
 * and dispatches the `bill/image.uploaded` Inngest background job for Tesseract OCR extraction.
 */
export const scanBillService = async (
  shopId: string,
  staffUserId: string,
  input: ScanBillInput,
  file?: Express.Multer.File,
) => {
  let resolvedVendorId: string | null = null;

  if (input.vendorId) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: input.vendorId, ShopId: shopId },
      select: { id: true, name: true, isActive: true },
    });
    if (!vendor) {
      throw new AppError("VENDOR_NOT_FOUND", "Vendor was not found in this shop.", 404);
    }
    if (!vendor.isActive) {
      throw new AppError("VENDOR_INACTIVE", "Cannot create an invoice for an inactive vendor.", 400);
    }
    resolvedVendorId = vendor.id;
  } else if (input.vendorName) {
    const normalized = makeNormalizedName(input.vendorName);
    if (normalized) {
      const matched = await prisma.vendor.findUnique({
        where: { ShopId_normalizedName: { ShopId: shopId, normalizedName: normalized } },
        select: { id: true, isActive: true },
      });
      if (matched?.isActive) {
        resolvedVendorId = matched.id;
      }
    }
  }

  if (resolvedVendorId && input.invoiceNumber) {
    const existingInvoice = await prisma.purchaseInvoice.findUnique({
      where: {
        ShopId_vendorId_invoiceNumber: {
          ShopId: shopId,
          vendorId: resolvedVendorId,
          invoiceNumber: input.invoiceNumber,
        },
      },
      select: { id: true },
    });

    if (existingInvoice) {
      throw new AppError(
        "INVOICE_ALREADY_EXISTS",
        `Invoice '${input.invoiceNumber}' already exists for this vendor.`,
        409,
      );
    }
  }

  let billImageUrl = input.billImageUrl?.trim() || null;
  let billFileName: string | null = null;
  let uploadedFileId: string | null = null;

  if (file) {
    const uploaded = await uploadImage({
      file: file.buffer,
      fileName: file.originalname,
      folder: `/shops/bills/${shopId}`,
      tags: ["purchase-bill", shopId],
    });
    billImageUrl = uploaded.url;
    billFileName = uploaded.name;
    uploadedFileId = uploaded.fileId;
  } else if (billImageUrl) {
    // Prevent SSRF when client supplies an external URL instead of uploading a file
    let parsed: URL;
    try {
      parsed = new URL(billImageUrl);
    } catch {
      throw new AppError("INVALID_BILL_IMAGE_URL", "Bill image URL is invalid.", 400);
    }
    const { urlEndpoint } = getImageKitConfig();
    const isHttps = parsed.protocol === "https:";
    const matchesImageKit = urlEndpoint ? billImageUrl.startsWith(urlEndpoint) : true;
    if (!isHttps || !matchesImageKit) {
      throw new AppError(
        "UNTRUSTED_BILL_IMAGE_URL",
        "Bill image URL must be a valid HTTPS ImageKit asset URL.",
        400,
      );
    }
  }

  if (!billImageUrl) {
    throw new AppError("BILL_IMAGE_REQUIRED", "A bill image file or billImageUrl is required.", 400);
  }

  let invoice;
  try {
    invoice = await prisma.purchaseInvoice.create({
      data: {
        Shop: { connect: { id: shopId } },
        ...(resolvedVendorId ? { vendor: { connect: { id: resolvedVendorId } } } : {}),
        invoiceNumber: input.invoiceNumber ?? null,
        invoiceDate: input.invoiceDate ?? null,
        source: InvoiceSource.SCANNED_BILL,
        status: InvoiceStatus.PROCESSING,
        billImageUrl,
        billFileName,
        createdByStaff: { connect: { id: staffUserId } },
        note: input.note ?? null,
      },
      include: {
        vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
      },
    });
  } catch (error) {
    // Clean up newly uploaded ImageKit asset if DB creation failed (e.g. race-condition duplicate)
    if (uploadedFileId) {
      void deleteImage(uploadedFileId).catch((delErr) =>
        logger.warn({ err: delErr, fileId: uploadedFileId }, "Failed to clean up orphan bill image"),
      );
    }
    if (isUniqueViolation(error)) {
      throw new AppError("INVOICE_ALREADY_EXISTS", "This invoice number already exists for this vendor.", 409);
    }
    throw error;
  }

  try {
    await inngest.send({
      name: "bill/image.uploaded",
      data: { invoiceId: invoice.id, shopId },
    });
  } catch (error) {
    logger.error({ err: error, invoiceId: invoice.id }, "Failed to dispatch bill/image.uploaded event");
    await prisma.purchaseInvoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.FAILED },
    });
    throw new AppError(
      "OCR_JOB_DISPATCH_FAILED",
      "Bill was saved, but failed to queue OCR background processing. Please try again.",
      502,
    );
  }

  return invoice;
};

/** Lists purchase invoices for the caller's shop with filtering, search, sorting, and pagination. */
export const listPurchaseInvoicesService = async (shopId: string, query: ListPurchaseInvoicesQuery) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  const skip = (page - 1) * limit;

  const where: Prisma.PurchaseInvoiceWhereInput = { ShopId: shopId };

  if (query.vendorId) where.vendorId = query.vendorId;
  if (query.status && query.status !== "all") where.status = query.status as InvoiceStatus;

  if (query.search?.trim()) {
    const search = query.search.trim();
    where.OR = [
      { invoiceNumber: { contains: search, mode: "insensitive" } },
      { vendor: { name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const sortBy = SORTABLE_FIELDS.has(String(query.sortBy)) ? String(query.sortBy) : "createdAt";
  const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";

  const [total, invoices] = await prisma.$transaction([
    prisma.purchaseInvoice.count({ where }),
    prisma.purchaseInvoice.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: sortOrder }, { id: "asc" }],
      include: {
        vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  const totalPages = Math.ceil(total / limit) || 1;
  return {
    data: invoices,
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

/** Fetches a single purchase invoice with its vendor and OCR/draft items (used for polling & review). */
export const getPurchaseInvoiceService = async (shopId: string, invoiceId: string) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    include: {
      vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          medicine: {
            select: { id: true, name: true, strength: true, packSize: true, baseUnit: true },
          },
        },
      },
    },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }

  return invoice;
};

/**
 * Approves a DRAFT/FAILED invoice: confirms items, upserts batch stock into MedicineStock,
 * optionally saves vendor MedicineAliases, and marks the invoice APPROVED atomically.
 */
export const approvePurchaseInvoiceService = async (
  shopId: string,
  approverUserId: string,
  invoiceId: string,
  input: ApprovePurchaseInvoiceInput,
) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, vendorId: true, invoiceDate: true, status: true, note: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status === InvoiceStatus.APPROVED) {
    throw new AppError("INVOICE_ALREADY_APPROVED", "This invoice has already been approved.", 409);
  }
  if (invoice.status === InvoiceStatus.PROCESSING) {
    throw new AppError("INVOICE_STILL_PROCESSING", "OCR extraction is still running for this invoice.", 409);
  }
  if (invoice.status === InvoiceStatus.REJECTED) {
    throw new AppError("INVOICE_REJECTED", "Rejected invoices cannot be approved.", 409);
  }

  const vendor = await prisma.vendor.findFirst({
    where: { id: input.vendorId, ShopId: shopId },
    select: { id: true, name: true, isActive: true },
  });
  if (!vendor) {
    throw new AppError("VENDOR_NOT_FOUND", "Selected vendor was not found in this shop. Please create the vendor first.", 404);
  }
  if (!vendor.isActive) {
    throw new AppError("VENDOR_INACTIVE", "Cannot approve an invoice for an inactive vendor.", 400);
  }

  const duplicateInvoice = await prisma.purchaseInvoice.findFirst({
    where: {
      ShopId: shopId,
      vendorId: vendor.id,
      invoiceNumber: input.invoiceNumber,
      id: { not: invoice.id },
    },
    select: { id: true },
  });
  if (duplicateInvoice) {
    throw new AppError(
      "INVOICE_ALREADY_EXISTS",
      `Invoice '${input.invoiceNumber}' already exists for vendor '${vendor.name}'.`,
      409,
    );
  }

  const medicineIds = [...new Set(input.items.map((i) => i.medicineId))];
  const validMedicines = await prisma.medicine.findMany({
    where: { id: { in: medicineIds }, ShopId: shopId, deletedAt: null },
    select: { id: true },
  });

  if (validMedicines.length !== medicineIds.length) {
    throw new AppError(
      "MEDICINE_NOT_FOUND",
      "One or more selected medicines do not exist or have been removed from this shop.",
      400,
    );
  }

  const computedTotal =
    input.totalAmount ??
    input.items.reduce((sum, item) => sum + item.quantity * item.purchasePrice, 0);

  return await prisma.$transaction(async (tx) => {
    await tx.purchaseInvoiceItem.deleteMany({
      where: { invoiceId: invoice.id, ShopId: shopId },
    });

    await tx.purchaseInvoiceItem.createMany({
      data: input.items.map((item) => ({
        invoiceId: invoice.id,
        ShopId: shopId,
        medicineId: item.medicineId,
        name: item.name,
        batchNumber: item.batchNumber,
        normalizedBatch: makeNormalizedBatch(item.batchNumber),
        quantity: item.quantity,
        boxes: item.boxes,
        unitsPerPack: item.unitsPerPack,
        matchConfidence: 1,
        status: PurchaseItemStatus.MATCHED,
        purchasePrice: item.purchasePrice,
        mrp: item.mrp,
        expiryDate: item.expiryDate,
        freeQty: item.freeQty,
        totalAmount: item.quantity * item.purchasePrice,
      })),
    });

    for (const item of input.items) {
      const normalizedBatch = makeNormalizedBatch(item.batchNumber);
      const stockIncrement = item.quantity + item.freeQty;

      await tx.medicineStock.upsert({
        where: {
          ShopId_medicineId_normalizedBatch: {
            ShopId: shopId,
            medicineId: item.medicineId,
            normalizedBatch,
          },
        },
        update: {
          quantity: { increment: stockIncrement },
          unitsPerPack: item.unitsPerPack,
          purchasePrice: item.purchasePrice,
          mrp: item.mrp,
          vendorId: vendor.id,
          purchaseDate: input.invoiceDate,
          expiryDate: item.expiryDate,
        },
        create: {
          ShopId: shopId,
          medicineId: item.medicineId,
          batchNumber: item.batchNumber || null,
          normalizedBatch,
          quantity: stockIncrement,
          unitsPerPack: item.unitsPerPack,
          purchasePrice: item.purchasePrice,
          mrp: item.mrp,
          vendorId: vendor.id,
          purchaseDate: input.invoiceDate,
          expiryDate: item.expiryDate,
        },
      });

      if (item.saveAlias) {
        const normalizedAlias = makeNormalizedName(item.name);
        if (normalizedAlias) {
          await tx.medicineAlias.upsert({
            where: {
              ShopId_vendorId_normalizedAlias: {
                ShopId: shopId,
                vendorId: vendor.id,
                normalizedAlias,
              },
            },
            update: { medicineId: item.medicineId, aliasName: item.name },
            create: {
              ShopId: shopId,
              vendorId: vendor.id,
              medicineId: item.medicineId,
              aliasName: item.name,
              normalizedAlias,
            },
          });
        }
      }
    }

    return await tx.purchaseInvoice.update({
      where: { id: invoice.id },
      data: {
        vendorId: vendor.id,
        invoiceNumber: input.invoiceNumber,
        invoiceDate: input.invoiceDate,
        status: InvoiceStatus.APPROVED,
        approvedByStaffId: approverUserId,
        approvedAt: new Date(),
        totalAmount: computedTotal,
        note: input.note !== undefined ? input.note : invoice.note,
      },
      include: {
        vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });
  });
};

export const rejectPurchaseInvoiceService = async (shopId: string, invoiceId: string, reason?: string) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, status: true, note: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status === InvoiceStatus.APPROVED) {
    throw new AppError("INVOICE_ALREADY_APPROVED", "Approved invoices cannot be rejected.", 409);
  }
  if (invoice.status === InvoiceStatus.PROCESSING) {
    throw new AppError("INVOICE_STILL_PROCESSING", "Cannot reject an invoice while OCR is still processing.", 409);
  }
  if (invoice.status === InvoiceStatus.REJECTED) {
    throw new AppError("INVOICE_ALREADY_REJECTED", "This invoice is already rejected.", 409);
  }

  return await prisma.purchaseInvoice.update({
    where: { id: invoice.id },
    data: {
      status: InvoiceStatus.REJECTED,
      note: reason ?? invoice.note,
    },
  });
};

/** Re-queues a FAILED bill OCR job without requiring a duplicate invoice upload. */
export const retryBillOcrService = async (shopId: string, invoiceId: string) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, status: true, billImageUrl: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status !== InvoiceStatus.FAILED) {
    throw new AppError("INVALID_INVOICE_STATUS", "Only FAILED invoices can retry OCR extraction.", 409);
  }
  if (!invoice.billImageUrl) {
    throw new AppError("BILL_IMAGE_REQUIRED", "This invoice has no bill image to process.", 400);
  }

  const updated = await prisma.purchaseInvoice.update({
    where: { id: invoice.id },
    data: { status: InvoiceStatus.PROCESSING },
  });

  try {
    await inngest.send({
      name: "bill/image.uploaded",
      data: { invoiceId: invoice.id, shopId },
    });
  } catch (error) {
    logger.error({ err: error, invoiceId: invoice.id }, "Failed to re-dispatch bill/image.uploaded event");
    await prisma.purchaseInvoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.FAILED },
    });
    throw new AppError("OCR_JOB_DISPATCH_FAILED", "Failed to queue OCR retry. Please try again.", 502);
  }

  return updated;
};
