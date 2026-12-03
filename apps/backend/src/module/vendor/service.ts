import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { makeNormalizedName } from "../../utils/inventory/normalize.js";
import { isUniqueViolation } from "../../utils/prisma-errors.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { CreateVendorInput, ListVendorsQuery, UpdateVendorInput } from "@repo/contracts";

export const createVendorService = async (shopId: string, input: CreateVendorInput) => {
  const name = input.name.trim();
  const normalizedName = makeNormalizedName(name);

  if (!normalizedName) {
    throw new AppError("INVALID_VENDOR_NAME", "Vendor name must contain alphanumeric characters.", 400);
  }

  try {
    return await prisma.vendor.create({
      data: {
        ShopId: shopId,
        name,
        normalizedName,
        gstin: input.gstin ?? null,
        phone: input.phone ?? null,
        address: input.address ?? null,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("VENDOR_ALREADY_EXISTS", `Vendor '${name}' already exists in this shop.`, 409);
    }
    throw error;
  }
};

export const listVendorsService = async (shopId: string, query: ListVendorsQuery) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const where: Prisma.VendorWhereInput = { ShopId: shopId };
  if (query.isActive === "true") where.isActive = true;
  else if (query.isActive === "false") where.isActive = false;

  if (query.search?.trim()) {
    const search = query.search.trim();
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { gstin: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
    ];
  }

  const [total, vendors] = await prisma.$transaction([
    prisma.vendor.count({ where }),
    prisma.vendor.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ]);

  const totalPages = Math.ceil(total / limit) || 1;
  return {
    data: vendors,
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

export const updateVendorService = async (shopId: string, id: string, input: UpdateVendorInput) => {
  if (!id?.trim()) {
    throw new AppError("INVALID_VENDOR_ID", "Vendor ID is required.", 400);
  }

  const existing = await prisma.vendor.findFirst({
    where: { id: id.trim(), ShopId: shopId },
  });

  if (!existing) {
    throw new AppError("VENDOR_NOT_FOUND", "Vendor was not found.", 404);
  }

  const nextName = input.name?.trim() ?? existing.name;
  const nextNormalizedName = makeNormalizedName(nextName);

  if (!nextNormalizedName) {
    throw new AppError("INVALID_VENDOR_NAME", "Vendor name must contain alphanumeric characters.", 400);
  }

  try {
    return await prisma.vendor.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        normalizedName: nextNormalizedName,
        gstin: input.gstin !== undefined ? input.gstin : existing.gstin,
        phone: input.phone !== undefined ? input.phone : existing.phone,
        address: input.address !== undefined ? input.address : existing.address,
        isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError("VENDOR_ALREADY_EXISTS", `Vendor '${nextName}' already exists in this shop.`, 409);
    }
    throw error;
  }
};
