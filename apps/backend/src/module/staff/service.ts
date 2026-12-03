import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { logger } from "../../config/logger.js";
import { isUniqueViolation } from "../../utils/prisma-errors.js";
import { sendStaffInviteEmail } from "../auth/service/email.service.js";
import {
  buildPasswordSetupUrl,
  createPasswordSetupToken,
  passwordSetupIdentifier,
} from "../auth/service/password-setup.service.js";
import {
  normalizePermissions,
  resolveGrantedPermissions,
  type PermissionMap,
} from "../auth/service/membership.service.js";
import type { Prisma } from "../../generated/prisma/client.js";
import type { StaffStatusAction } from "../../generated/prisma/enums.js";
import type {
  CreateStaffInput,
  UpdateStaffInput,
  SetStaffStatusInput,
  RemoveStaffInput,
  ListStaffQuery,
  Staff,
} from "@repo/contracts";

/**
 * Every query here is limited to ONE shop (`shopId` comes from the signed-in admin's session, never from the
 * request) and to STAFF members that have not been removed. So an admin can never see or change another shop's
 * people, another admin, or themselves, and a foreign id answers "not found".
 */

const staffSelect = {
  id: true,
  userId: true,
  title: true,
  permissions: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { name: true, email: true, phoneNumber: true } },
} satisfies Prisma.MembershipSelect;

type StaffRow = Prisma.MembershipGetPayload<{ select: typeof staffSelect }>;

const toStaff = (row: StaffRow): Staff => ({
  id: row.id,
  userId: row.userId,
  name: row.user.name,
  email: row.user.email,
  phoneNumber: row.user.phoneNumber,
  title: row.title,
  permissions: Object.entries(normalizePermissions(row.permissions))
    .filter(([, granted]) => granted === true)
    .map(([key]) => key),
  isActive: row.isActive,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const staffScope = (ShopId: string, id?: string): Prisma.MembershipWhereInput => ({
  ...(id ? { id } : {}),
  ShopId,
  role: "STAFF",
  deletedAt: null,
});

const findStaffOrThrow = async (shopId: string, id: string): Promise<StaffRow> => {
  if (!id || !id.trim()) {
    throw new AppError("INVALID_STAFF_ID", "Staff ID is required.", 400);
  }
  const row = await prisma.membership.findFirst({
    where: staffScope(shopId, id.trim()),
    select: staffSelect,
  });
  if (!row) {
    throw new AppError("STAFF_NOT_FOUND", "Staff member was not found.", 404);
  }
  return row;
};

/** Records who blocked / unblocked / removed a staff member and why. Runs inside the caller's transaction. */
const recordStaffStatusLog = (
  tx: Prisma.TransactionClient,
  entry: { membershipId: string; action: StaffStatusAction; reason?: string; performedById: string },
) =>
  tx.staffStatusLog.create({
    data: {
      membershipId: entry.membershipId,
      action: entry.action,
      reason: entry.reason ?? null,
      performedById: entry.performedById,
    },
  });

const SORTABLE_FIELDS = new Set(["createdAt", "name", "email", "isActive"]);

/**
 * Adds a staff member to the admin's shop and emails them a link to choose their own password.
 * Nothing is written unless every step succeeds. An email that already has an account is refused:
 * staff accounts are never created on top of an existing user.
 */
export const createStaffService = async (
  shopId: string,
  input: CreateStaffInput,
  adminPermissions: PermissionMap,
): Promise<Staff> => {
  try {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();

    const [existingUser, shop] = await Promise.all([
      prisma.user.findUnique({ where: { email }, select: { id: true } }),
      prisma.shop.findFirst({ where: { id: shopId, deletedAt: null }, select: { name: true } }),
    ]);
    if (!shop) {
      throw new AppError("SHOP_NOT_FOUND", "Your shop was not found.", 404);
    }
    if (existingUser) {
      throw new AppError("EMAIL_ALREADY_EXISTS", "An account with this email already exists.", 409);
    }

    const permissions = input.permissions ? resolveGrantedPermissions(input.permissions, adminPermissions) : {};

    const { staff, setupToken } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        // role matches the STAFF membership created below (access itself is decided by the membership).
        data: { name, email, emailVerified: true, twoFactorEnabled: true, phoneNumber: input.phone, role: "STAFF" },
        select: { id: true },
      });
      const setupToken = await createPasswordSetupToken(tx, email);
      const membership = await tx.membership.create({
        data: { userId: user.id, role: "STAFF", ShopId: shopId, title: input.title, permissions },
        select: staffSelect,
      });
      return { staff: membership, setupToken };
    });

    // An email failure must never fail a staff member who is already created.
    void Promise.resolve(
      sendStaffInviteEmail({ email, name, shopName: shop.name, setupUrl: buildPasswordSetupUrl(setupToken, email) }),
    ).catch((err) => logger.error({ err }, "sendStaffInviteEmail failed"));

    return toStaff(staff);
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (isUniqueViolation(error, "email")) {
      throw new AppError("EMAIL_ALREADY_EXISTS", "An account with this email already exists.", 409);
    }
    logger.error({ err: error }, "createStaffService failed");
    throw new AppError("STAFF_CREATE_FAILED", "Failed to add the staff member. Please try again.", 500);
  }
};

/** Lists the shop's staff with search, status filter, sorting and pagination. */
export const listStaffService = async (shopId: string, query: ListStaffQuery) => {
  try {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const where: Prisma.MembershipWhereInput = staffScope(shopId);
    if (query.isActive === "true") where.isActive = true;
    else if (query.isActive === "false") where.isActive = false;

    const searchTerm = query.search?.trim();
    if (searchTerm) {
      where.user = {
        OR: [
          { name: { contains: searchTerm, mode: "insensitive" } },
          { email: { contains: searchTerm, mode: "insensitive" } },
        ],
      };
    }

    const sortBy = SORTABLE_FIELDS.has(String(query.sortBy)) ? String(query.sortBy) : "createdAt";
    const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";
    // `id` as a tiebreaker keeps pagination stable when many rows share the sort value.
    const primarySort: Prisma.MembershipOrderByWithRelationInput =
      sortBy === "name" || sortBy === "email" ? { user: { [sortBy]: sortOrder } } : { [sortBy]: sortOrder };

    const [total, rows] = await prisma.$transaction([
      prisma.membership.count({ where }),
      prisma.membership.findMany({
        where,
        skip,
        take: limit,
        orderBy: [primarySort, { id: "asc" }],
        select: staffSelect,
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    return {
      data: rows.map(toStaff),
      pagination: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "listStaffService failed");
    throw new AppError("STAFF_LIST_FAILED", "Failed to fetch staff. Please try again.", 500);
  }
};

/** One staff member of the admin's shop. */
export const getStaffService = async (shopId: string, id: string): Promise<Staff> => {
  try {
    return toStaff(await findStaffOrThrow(shopId, id));
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "getStaffService failed");
    throw new AppError("STAFF_FETCH_FAILED", "Failed to fetch the staff member. Please try again.", 500);
  }
};

/** Updates name, phone, title and permissions. A missing field is left unchanged; null clears title and phone. */
export const updateStaffService = async (
  shopId: string,
  id: string,
  input: UpdateStaffInput,
  adminPermissions: PermissionMap,
): Promise<Staff> => {
  try {
    const existing = await findStaffOrThrow(shopId, id);
    const permissions = input.permissions ? resolveGrantedPermissions(input.permissions, adminPermissions) : undefined;

    await prisma.$transaction(async (tx) => {
      // Guarded write: the member must still be a live staff member of this shop.
      const { count } = await tx.membership.updateMany({
        where: staffScope(shopId, existing.id),
        data: { title: input.title, permissions },
      });
      if (count === 0) {
        throw new AppError("STAFF_NOT_FOUND", "Staff member was not found.", 404);
      }
      if (input.name !== undefined || input.phone !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { name: input.name?.trim(), phoneNumber: input.phone },
        });
      }
    });

    return toStaff(await findStaffOrThrow(shopId, existing.id));
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "updateStaffService failed");
    throw new AppError("STAFF_UPDATE_FAILED", "Failed to update the staff member. Please try again.", 500);
  }
};

/** Blocks (isActive: false) or unblocks a staff member. Blocking signs them out right away. Both are logged. */
export const setStaffStatusService = async (
  shopId: string,
  id: string,
  input: SetStaffStatusInput,
  actorId: string,
): Promise<Staff> => {
  try {
    const existing = await findStaffOrThrow(shopId, id);

    if (existing.isActive === input.isActive) {
      throw new AppError(
        input.isActive ? "STAFF_ALREADY_ACTIVE" : "STAFF_ALREADY_BLOCKED",
        `${existing.user.name} is already ${input.isActive ? "active" : "blocked"}.`,
        409,
      );
    }

    return await prisma.$transaction(async (tx) => {
      // Guarded write: only changes the member if their state is still what we just read.
      const { count } = await tx.membership.updateMany({
        where: { ...staffScope(shopId, existing.id), isActive: existing.isActive },
        data: { isActive: input.isActive },
      });
      if (count === 0) {
        throw new AppError(
          "STAFF_STATE_CHANGED",
          "This staff member was changed by someone else. Please refresh and try again.",
          409,
        );
      }

      if (!input.isActive) {
        await tx.session.deleteMany({ where: { userId: existing.userId } });
      }

      await recordStaffStatusLog(tx, {
        membershipId: existing.id,
        action: input.isActive ? "UNBLOCKED" : "BLOCKED",
        reason: input.reason,
        performedById: actorId,
      });

      return toStaff(await tx.membership.findUniqueOrThrow({ where: { id: existing.id }, select: staffSelect }));
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "setStaffStatusService failed");
    throw new AppError("STAFF_STATUS_UPDATE_FAILED", "Failed to change the staff status. Please try again.", 500);
  }
};

/**
 * Removes a staff member (soft remove: the rows stay for history). They are signed out, can no longer sign in,
 * and any unused password-setup link is deleted. Needs a reason and is logged.
 */
export const removeStaffService = async (
  shopId: string,
  id: string,
  input: RemoveStaffInput,
  actorId: string,
) => {
  try {
    const existing = await findStaffOrThrow(shopId, id);

    await prisma.$transaction(async (tx) => {
      // Guarded write: a concurrent removal of the same member makes this update match nothing.
      const { count } = await tx.membership.updateMany({
        where: staffScope(shopId, existing.id),
        data: { deletedAt: new Date(), isActive: false },
      });
      if (count === 0) {
        throw new AppError("STAFF_NOT_FOUND", "Staff member was not found.", 404);
      }

      await tx.session.deleteMany({ where: { userId: existing.userId } });
      await tx.verification.deleteMany({ where: { identifier: passwordSetupIdentifier(existing.user.email) } });

      await recordStaffStatusLog(tx, {
        membershipId: existing.id,
        action: "REMOVED",
        reason: input.reason,
        performedById: actorId,
      });
    });

    return { id: existing.id, name: existing.user.name };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error({ err: error }, "removeStaffService failed");
    throw new AppError("STAFF_REMOVE_FAILED", "Failed to remove the staff member. Please try again.", 500);
  }
};
