import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { makeDedupeKey } from "../../utils/inventory/normalize.js";
import { isUniqueViolation } from "../../utils/prisma-errors.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { MedicineCategory } from "../../generated/prisma/enums.js";
import type {
  CreateMedicineInput,
  ListMedicinesQuery,
  UpdateMedicineInput,
  UpsertMedicineLocationInput,
} from "@repo/contracts";

const SORTABLE_FIELDS = new Set(["createdAt", "updatedAt", "name", "gstRate", "mrp"]);

const cleanOptionalText = (value?: string | null): string | null => {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
};

const inferBaseUnit = (category: MedicineCategory): string => {
  if (category === MedicineCategory.SYRUP || category === MedicineCategory.DROPS) return "BOTTLE";
  if (category === MedicineCategory.INJECTION) return "VIAL";
  if (category === MedicineCategory.OINTMENT) return "TUBE";
  if (category === MedicineCategory.CAPSULE) return "CAPSULE";
  return "TABLET";
};

const resolveAllowLoose = (category: MedicineCategory, requested?: boolean): boolean => {
  // Loose selling is only permitted for TABLET and CAPSULE.
  if (category !== MedicineCategory.TABLET && category !== MedicineCategory.CAPSULE) {
    return false;
  }
  return requested ?? false;
};

const hasLocationValues = (loc?: UpsertMedicineLocationInput | null): boolean =>
  Boolean(loc && (loc.rack !== undefined || loc.shelf !== undefined || loc.binOrBox !== undefined));

/** Creates a medicine in the shop catalog and optionally sets its rack/shelf location. */
export const createMedicineService = async (shopId: string, input: CreateMedicineInput) => {
  const name = input.name.replace(/\s+/g, " ").trim();
  const strength = cleanOptionalText(input.strength);
  const brandName = cleanOptionalText(input.brandName);
  const genericName = cleanOptionalText(input.genericName);
  const manufacturer = cleanOptionalText(input.manufacturer);
  const barcode = cleanOptionalText(input.barcode);
  const category = input.category as MedicineCategory;
  const dedupeKey = makeDedupeKey(name, strength, manufacturer);

  const existingByDedupe = await prisma.medicine.findUnique({
    where: { ShopId_dedupeKey: { ShopId: shopId, dedupeKey } },
    select: { id: true, deletedAt: true },
  });

  if (existingByDedupe) {
    if (existingByDedupe.deletedAt) {
      throw new AppError(
        "MEDICINE_PREVIOUSLY_DELETED",
        "A medicine with the same name, strength, and manufacturer was previously deleted.",
        409,
      );
    }
    throw new AppError(
      "MEDICINE_ALREADY_EXISTS",
      "This medicine already exists in your shop catalog.",
      409,
    );
  }

  if (barcode) {
    const existingBarcode = await prisma.medicine.findUnique({
      where: { ShopId_barcode: { ShopId: shopId, barcode } },
      select: { id: true },
    });
    if (existingBarcode) {
      throw new AppError("BARCODE_ALREADY_EXISTS", `Barcode '${barcode}' is already assigned to another medicine.`, 409);
    }
  }

  const baseUnit = input.baseUnit?.trim().toUpperCase() || inferBaseUnit(category);
  const allowLoose = resolveAllowLoose(category, input.allowLoose);
  const locationCreate =
    input.location &&
    (cleanOptionalText(input.location.rack) ||
      cleanOptionalText(input.location.shelf) ||
      cleanOptionalText(input.location.binOrBox))
      ? {
          create: {
            ShopId: shopId,
            rack: cleanOptionalText(input.location.rack),
            shelf: cleanOptionalText(input.location.shelf),
            binOrBox: cleanOptionalText(input.location.binOrBox),
          },
        }
      : undefined;

  try {
    return await prisma.medicine.create({
      data: {
        ShopId: shopId,
        name,
        strength,
        brandName,
        genericName,
        manufacturer,
        category,
        packSize: input.packSize,
        baseUnit,
        allowLoose,
        ...(input.gstRate !== undefined ? { gstRate: input.gstRate } : {}),
        ...(input.mrp !== undefined ? { mrp: input.mrp } : {}),
        barcode,
        dedupeKey,
        ...(locationCreate ? { location: locationCreate } : {}),
      },
      include: { location: true },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("MEDICINE_ALREADY_EXISTS", "A medicine with the same details or barcode already exists.", 409);
    }
    throw error;
  }
};

/** Lists active shop medicines with search, category/status filters, pagination, and stock totals. */
export const listMedicinesService = async (shopId: string, query: ListMedicinesQuery) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const where: Prisma.MedicineWhereInput = { ShopId: shopId, deletedAt: null };

  if (query.category && query.category !== "all") {
    where.category = query.category as MedicineCategory;
  }
  if (query.isActive === "true") where.isActive = true;
  if (query.isActive === "false") where.isActive = false;

  if (query.search?.trim()) {
    const search = query.search.trim();
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { brandName: { contains: search, mode: "insensitive" } },
      { genericName: { contains: search, mode: "insensitive" } },
      { manufacturer: { contains: search, mode: "insensitive" } },
      { barcode: { contains: search, mode: "insensitive" } },
    ];
  }

  const sortBy = SORTABLE_FIELDS.has(String(query.sortBy)) ? String(query.sortBy) : "createdAt";
  const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";

  const [total, medicines] = await prisma.$transaction([
    prisma.medicine.count({ where }),
    prisma.medicine.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: sortOrder }, { id: "asc" }],
      include: {
        location: true,
        stocks: { select: { quantity: true } },
      },
    }),
  ]);

  const data = medicines.map(({ stocks, ...med }) => ({
    ...med,
    totalStock: stocks.reduce((sum, s) => sum + s.quantity, 0),
    batchCount: stocks.length,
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

/** Fetches a single active medicine with its location, FEFO-ordered batch stocks, and vendor aliases. */
export const getMedicineByIdService = async (shopId: string, medicineId: string) => {
  if (!medicineId?.trim()) {
    throw new AppError("INVALID_MEDICINE_ID", "Medicine ID is required.", 400);
  }

  const medicine = await prisma.medicine.findFirst({
    where: { id: medicineId.trim(), ShopId: shopId, deletedAt: null },
    include: {
      location: true,
      stocks: {
        orderBy: { expiryDate: "asc" },
        include: { vendor: { select: { id: true, name: true } } },
      },
      aliases: {
        include: { vendor: { select: { id: true, name: true } } },
      },
    },
  });

  if (!medicine) {
    throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found in this shop.", 404);
  }

  const totalStock = medicine.stocks.reduce((sum, s) => sum + s.quantity, 0);
  return { ...medicine, totalStock };
};

/** Updates medicine details (and optionally its location), enforcing dedupeKey, barcode, and allowLoose rules. */
export const updateMedicineService = async (shopId: string, medicineId: string, input: UpdateMedicineInput) => {
  if (!medicineId?.trim()) {
    throw new AppError("INVALID_MEDICINE_ID", "Medicine ID is required.", 400);
  }

  const existing = await prisma.medicine.findFirst({
    where: { id: medicineId.trim(), ShopId: shopId, deletedAt: null },
    select: {
      id: true,
      name: true,
      strength: true,
      manufacturer: true,
      category: true,
      allowLoose: true,
      barcode: true,
    },
  });

  if (!existing) {
    throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found in this shop.", 404);
  }

  const nextName = input.name !== undefined ? input.name.replace(/\s+/g, " ").trim() : existing.name;
  const nextStrength = input.strength !== undefined ? cleanOptionalText(input.strength) : existing.strength;
  const nextManufacturer =
    input.manufacturer !== undefined ? cleanOptionalText(input.manufacturer) : existing.manufacturer;
  const nextDedupeKey = makeDedupeKey(nextName, nextStrength, nextManufacturer);

  const duplicateDedupe = await prisma.medicine.findFirst({
    where: { ShopId: shopId, dedupeKey: nextDedupeKey, id: { not: existing.id } },
    select: { id: true },
  });
  if (duplicateDedupe) {
    throw new AppError(
      "MEDICINE_ALREADY_EXISTS",
      "Another medicine with the same name, strength, and manufacturer already exists.",
      409,
    );
  }

  const nextBarcode = input.barcode !== undefined ? cleanOptionalText(input.barcode) : existing.barcode;
  if (nextBarcode && nextBarcode !== existing.barcode) {
    const duplicateBarcode = await prisma.medicine.findFirst({
      where: { ShopId: shopId, barcode: nextBarcode, id: { not: existing.id } },
      select: { id: true },
    });
    if (duplicateBarcode) {
      throw new AppError(
        "BARCODE_ALREADY_EXISTS",
        `Barcode '${nextBarcode}' is already assigned to another medicine.`,
        409,
      );
    }
  }

  const nextCategory = (input.category as MedicineCategory | undefined) ?? existing.category;
  const nextAllowLoose = resolveAllowLoose(nextCategory, input.allowLoose ?? existing.allowLoose);

  try {
    return await prisma.$transaction(async (tx) => {
      if (hasLocationValues(input.location)) {
        await tx.medicineLocation.upsert({
          where: { medicineId: existing.id },
          update: {
            ...(input.location!.rack !== undefined ? { rack: cleanOptionalText(input.location!.rack) } : {}),
            ...(input.location!.shelf !== undefined ? { shelf: cleanOptionalText(input.location!.shelf) } : {}),
            ...(input.location!.binOrBox !== undefined ? { binOrBox: cleanOptionalText(input.location!.binOrBox) } : {}),
          },
          create: {
            ShopId: shopId,
            medicineId: existing.id,
            rack: cleanOptionalText(input.location!.rack),
            shelf: cleanOptionalText(input.location!.shelf),
            binOrBox: cleanOptionalText(input.location!.binOrBox),
          },
        });
      }

      return await tx.medicine.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: nextName } : {}),
          ...(input.strength !== undefined ? { strength: nextStrength } : {}),
          ...(input.brandName !== undefined ? { brandName: cleanOptionalText(input.brandName) } : {}),
          ...(input.genericName !== undefined ? { genericName: cleanOptionalText(input.genericName) } : {}),
          ...(input.manufacturer !== undefined ? { manufacturer: nextManufacturer } : {}),
          ...(input.category !== undefined ? { category: nextCategory } : {}),
          ...(input.packSize !== undefined ? { packSize: input.packSize } : {}),
          ...(input.baseUnit !== undefined ? { baseUnit: input.baseUnit } : {}),
          allowLoose: nextAllowLoose,
          ...(input.gstRate !== undefined ? { gstRate: input.gstRate } : {}),
          ...(input.mrp !== undefined ? { mrp: input.mrp } : {}),
          ...(input.barcode !== undefined ? { barcode: nextBarcode } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          dedupeKey: nextDedupeKey,
        },
        include: { location: true },
      });
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("MEDICINE_ALREADY_EXISTS", "A medicine with the same details or barcode already exists.", 409);
    }
    throw error;
  }
};

/** Creates or updates a medicine's rack, shelf, and bin/box location. */
export const upsertMedicineLocationService = async (
  shopId: string,
  medicineId: string,
  input: UpsertMedicineLocationInput,
) => {
  if (!medicineId?.trim()) {
    throw new AppError("INVALID_MEDICINE_ID", "Medicine ID is required.", 400);
  }

  const medicine = await prisma.medicine.findFirst({
    where: { id: medicineId.trim(), ShopId: shopId, deletedAt: null },
    select: { id: true },
  });
  if (!medicine) {
    throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found in this shop.", 404);
  }

  return await prisma.medicineLocation.upsert({
    where: { medicineId: medicine.id },
    update: {
      ...(input.rack !== undefined ? { rack: cleanOptionalText(input.rack) } : {}),
      ...(input.shelf !== undefined ? { shelf: cleanOptionalText(input.shelf) } : {}),
      ...(input.binOrBox !== undefined ? { binOrBox: cleanOptionalText(input.binOrBox) } : {}),
    },
    create: {
      ShopId: shopId,
      medicineId: medicine.id,
      rack: cleanOptionalText(input.rack),
      shelf: cleanOptionalText(input.shelf),
      binOrBox: cleanOptionalText(input.binOrBox),
    },
  });
};

/** Soft-deletes a medicine in the shop catalog while preserving historical invoice & stock links. */
export const deleteMedicineService = async (
  shopId: string,
  actorUserId: string,
  medicineId: string,
  reason: string,
) => {
  if (!medicineId?.trim()) {
    throw new AppError("INVALID_MEDICINE_ID", "Medicine ID is required.", 400);
  }

  const existing = await prisma.medicine.findFirst({
    where: { id: medicineId.trim(), ShopId: shopId, deletedAt: null },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found in this shop.", 404);
  }

  return await prisma.medicine.update({
    where: { id: existing.id },
    data: {
      isActive: false,
      deletedAt: new Date(),
      deletedReason: reason.trim(),
      deletedById: actorUserId,
    },
    select: {
      id: true,
      name: true,
      isActive: true,
      deletedAt: true,
      deletedReason: true,
    },
  });
};
