import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { logger } from "../../config/logger.js";
import { isUniqueViolation } from "../../utils/prisma-errors.js";
import { buildDeletedMedicineKey, buildMedicineDedupeKey } from "./medicine-key.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type {
  CreateMedicineInput,
  UpdateMedicineInput,
  DeleteMedicineInput,
  ListMedicinesQuery,
  Medicine,
} from "@repo/contracts";

/**
 * Every query here is limited to ONE shop (`shopId` comes from the signed-in user's session, never from the
 * request) and to medicines that have not been deleted. So nobody can see or change another shop's catalog,
 * and a foreign id answers "not found".
 */

const medicineSelect = {
  id: true,
  name: true,
  strength: true,
  genericName: true,
  manufacturer: true,
  category: true,
  unit: true,
  gstRate: true,
  mrp: true,
  barcode: true,
  dedupeKey: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MedicineSelect;

type MedicineRow = Prisma.MedicineGetPayload<{ select: typeof medicineSelect }>;

const toMedicine = (row: MedicineRow): Medicine => ({
  id: row.id,
  name: row.name,
  strength: row.strength,
  genericName: row.genericName,
  manufacturer: row.manufacturer,
  category: row.category,
  unit: row.unit,
  gstRate: Number(row.gstRate),
  mrp: row.mrp === null ? null : Number(row.mrp),
  barcode: row.barcode,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const liveMedicine = (shopId: string, id?: string): Prisma.MedicineWhereInput => ({
  ...(id ? { id } : {}),
  shopId,
  deletedAt: null,
});

const findMedicineOrThrow = async (shopId: string, id: string): Promise<MedicineRow> => {
  if (!id || !id.trim()) {
    throw new AppError("INVALID_MEDICINE_ID", "Medicine ID is required.", 400);
  }
  const row = await prisma.medicine.findFirst({
    where: liveMedicine(shopId, id.trim()),
    select: medicineSelect,
  });
  if (!row) {
    throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found.", 404);
  }
  return row;
};

const duplicateMedicineError = () =>
  new AppError(
    "MEDICINE_ALREADY_EXISTS",
    "A medicine with the same name, strength and manufacturer already exists in your shop.",
    409,
  );

const duplicateBarcodeError = () =>
  new AppError("BARCODE_ALREADY_EXISTS", "Another medicine in your shop already uses this barcode.", 409);

/** Turns a lost race on a unique index into the same friendly 409 the pre-checks give. */
const mapUniqueViolation = (error: unknown): AppError | null => {
  if (isUniqueViolation(error, "dedupeKey")) return duplicateMedicineError();
  if (isUniqueViolation(error, "barcode")) return duplicateBarcodeError();
  if (isUniqueViolation(error)) return duplicateMedicineError();
  return null;
};

/** Refuses a duplicate medicine or barcode with a friendly message before writing. `exceptId` skips the medicine being edited. */
const assertNoDuplicate = async (
  shopId: string,
  dedupeKey: string,
  barcode: string | null | undefined,
  exceptId?: string,
) => {
  const notSelf = exceptId ? { id: { not: exceptId } } : {};
  const sameKey = await prisma.medicine.findFirst({
    where: { shopId, dedupeKey, ...notSelf },
    select: { id: true },
  });
  if (sameKey) throw duplicateMedicineError();

  if (barcode) {
    const sameBarcode = await prisma.medicine.findFirst({
      where: { shopId, barcode, ...notSelf },
      select: { id: true },
    });
    if (sameBarcode) throw duplicateBarcodeError();
  }
};

const SORTABLE_FIELDS = new Set(["createdAt", "name", "gstRate", "mrp"]);

/** Adds a medicine to the shop's catalog. */
export const createMedicineService = async (shopId: string, input: CreateMedicineInput): Promise<Medicine> => {
  try {
    const dedupeKey = buildMedicineDedupeKey(input);
    await assertNoDuplicate(shopId, dedupeKey, input.barcode);

    const row = await prisma.medicine.create({
      data: {
        shopId,
        name: input.name.trim(),
        strength: input.strength,
        genericName: input.genericName,
        manufacturer: input.manufacturer,
        category: input.category,
        unit: input.unit.trim(),
        gstRate: input.gstRate,
        mrp: input.mrp,
        barcode: input.barcode,
        dedupeKey,
      },
      select: medicineSelect,
    });
    return toMedicine(row);
  } catch (error) {
    if (error instanceof AppError) throw error;
    const duplicate = mapUniqueViolation(error);
    if (duplicate) throw duplicate;
    logger.error({ err: error }, "createMedicineService failed");
    throw new AppError("MEDICINE_CREATE_FAILED", "Failed to add the medicine. Please try again.", 500);
  }
};

/** Lists the shop's medicines with search, category filter, sorting and pagination. */
export const listMedicinesService = async (shopId: string, query: ListMedicinesQuery) => {
  try {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.MedicineWhereInput = liveMedicine(shopId);

    const searchTerm = query.search?.trim();
    if (searchTerm) {
      where.OR = [
        { name: { contains: searchTerm, mode: "insensitive" } },
        { genericName: { contains: searchTerm, mode: "insensitive" } },
        { manufacturer: { contains: searchTerm, mode: "insensitive" } },
        { barcode: { contains: searchTerm, mode: "insensitive" } },
      ];
    }

    const category = query.category?.trim();
    if (category) where.category = { equals: category, mode: "insensitive" };

    const sortBy = SORTABLE_FIELDS.has(String(query.sortBy)) ? String(query.sortBy) : "createdAt";
    const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";
    // `id` as a tiebreaker keeps pagination stable when many rows share the sort value.
    const orderBy = [{ [sortBy]: sortOrder }, { id: "asc" }] as Prisma.MedicineOrderByWithRelationInput[];

    const [total, rows] = await prisma.$transaction([
      prisma.medicine.count({ where }),
      prisma.medicine.findMany({ where, skip, take: limit, orderBy, select: medicineSelect }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    return {
      data: rows.map(toMedicine),
      pagination: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "listMedicinesService failed");
    throw new AppError("MEDICINE_LIST_FAILED", "Failed to fetch medicines. Please try again.", 500);
  }
};

/** One medicine of the shop's catalog. */
export const getMedicineService = async (shopId: string, id: string): Promise<Medicine> => {
  try {
    return toMedicine(await findMedicineOrThrow(shopId, id));
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "getMedicineService failed");
    throw new AppError("MEDICINE_FETCH_FAILED", "Failed to fetch the medicine. Please try again.", 500);
  }
};

/** Updates a medicine. A missing field is left unchanged; null clears an optional field. */
export const updateMedicineService = async (
  shopId: string,
  id: string,
  input: UpdateMedicineInput,
): Promise<Medicine> => {
  try {
    const existing = await findMedicineOrThrow(shopId, id);

    // The "same medicine" key is rebuilt from the values the medicine will have after this update.
    const name = input.name?.trim() ?? existing.name;
    const strength = input.strength === undefined ? existing.strength : input.strength;
    const manufacturer = input.manufacturer === undefined ? existing.manufacturer : input.manufacturer;
    const dedupeKey = buildMedicineDedupeKey({ name, strength, manufacturer });
    const barcode = input.barcode === undefined ? existing.barcode : input.barcode;

    if (dedupeKey !== existing.dedupeKey || (input.barcode && input.barcode !== existing.barcode)) {
      await assertNoDuplicate(shopId, dedupeKey, input.barcode, existing.id);
    }

    // Guarded write: the medicine must still be live and in this shop.
    const { count } = await prisma.medicine.updateMany({
      where: liveMedicine(shopId, existing.id),
      data: {
        name,
        strength,
        genericName: input.genericName,
        manufacturer,
        category: input.category,
        unit: input.unit?.trim(),
        gstRate: input.gstRate,
        mrp: input.mrp,
        barcode,
        dedupeKey,
      },
    });
    if (count === 0) {
      throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found.", 404);
    }

    return toMedicine(await findMedicineOrThrow(shopId, existing.id));
  } catch (error) {
    if (error instanceof AppError) throw error;
    const duplicate = mapUniqueViolation(error);
    if (duplicate) throw duplicate;
    logger.error({ err: error }, "updateMedicineService failed");
    throw new AppError("MEDICINE_UPDATE_FAILED", "Failed to update the medicine. Please try again.", 500);
  }
};

/**
 * Deletes a medicine (soft delete: the row stays for history). Needs a reason; records who did it.
 * Its key and barcode are freed so the same medicine can be added again.
 */
export const deleteMedicineService = async (
  shopId: string,
  id: string,
  input: DeleteMedicineInput,
  actorId: string,
) => {
  try {
    const existing = await findMedicineOrThrow(shopId, id);

    // Guarded write: a concurrent delete of the same medicine makes this update match nothing.
    const { count } = await prisma.medicine.updateMany({
      where: liveMedicine(shopId, existing.id),
      data: {
        deletedAt: new Date(),
        deletedReason: input.reason,
        deletedById: actorId,
        dedupeKey: buildDeletedMedicineKey(existing.dedupeKey, existing.id),
        barcode: null,
      },
    });
    if (count === 0) {
      throw new AppError("MEDICINE_NOT_FOUND", "Medicine was not found.", 404);
    }

    return { id: existing.id, name: existing.name };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "deleteMedicineService failed");
    throw new AppError("MEDICINE_DELETE_FAILED", "Failed to delete the medicine. Please try again.", 500);
  }
};
