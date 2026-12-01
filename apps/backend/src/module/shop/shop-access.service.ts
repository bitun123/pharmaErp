import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";

export type ShopAccessState = { isActive: boolean; deletedAt: Date | null };

/**
 * Turns a shop's state into the error that should stop its people from using the system.
 * Returns null when the shop is usable.
 */
export const getShopAccessError = (shop: ShopAccessState | null | undefined): AppError | null => {
  if (!shop) return null;
  if (shop.deletedAt) {
    return new AppError(
      "SHOP_DELETED",
      "This shop has been removed. Please contact your Super Administrator.",
      403,
    );
  }
  if (!shop.isActive) {
    return new AppError(
      "SHOP_BLOCKED",
      "This shop has been blocked. Please contact your Super Administrator.",
      403,
    );
  }
  return null;
};

export type MembershipAccessState = { isActive: boolean; deletedAt: Date | null };

/**
 * Turns a membership's own state (a blocked or removed staff member) into the error that stops that person.
 * Returns null when the account is usable.
 */
export const getMembershipAccessError = (
  membership: MembershipAccessState | null | undefined,
): AppError | null => {
  if (!membership) return null;
  if (membership.deletedAt) {
    return new AppError(
      "ACCOUNT_REMOVED",
      "Your account has been removed. Please contact your administrator.",
      403,
    );
  }
  if (!membership.isActive) {
    return new AppError(
      "ACCOUNT_BLOCKED",
      "Your account has been blocked. Please contact your administrator.",
      403,
    );
  }
  return null;
};

/**
 * Same check as `assertUserShopAccess`, for a code that is about to be emailed to an address.
 * An address with no account passes (nothing to protect, and it must not reveal that the account is missing).
 */
export const assertEmailShopAccess = async (email: string): Promise<void> => {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true },
  });
  if (user) await assertUserShopAccess(user.id);
};

/**
 * Used at sign-in. A Super Admin is never affected. Everyone else is checked against
 * the shop they belong to (membership) and the shop they administer (adminId), so a
 * blocked or deleted shop cannot even create a session.
 */
export const assertUserShopAccess = async (userId: string): Promise<void> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      shop: { select: { isActive: true, deletedAt: true } },
      membership: {
        select: {
          role: true,
          isActive: true,
          deletedAt: true,
          shop: { select: { isActive: true, deletedAt: true } },
        },
      },
    },
  });

  if (!user || user.membership?.role === "SUPER_ADMIN") return;

  const error =
    getShopAccessError(user.membership?.shop) ??
    getShopAccessError(user.shop) ??
    getMembershipAccessError(user.membership);
  if (error) throw error;
};
