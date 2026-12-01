import type { Request, Response, NextFunction } from "express";
import type { Permission } from "../config/permissions.js";
import { hasPermission } from "../module/auth/service/membership.service.js";
import { AppError } from "../error/app-error.js";

/**
 * Requires `requiredPermission` on the user's membership (loaded by `authenticate`).
 * Must run after `authenticate`.
 */
export const authorize = (requiredPermission: Permission) => {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError("UNAUTHORIZED", "Authentication required.", 401));
    }

    if (!req.user.membershipId) {
      return next(
        new AppError("NO_MEMBERSHIP", "No membership found for this account.", 403),
      );
    }

    if (!hasPermission(req.user.permissions, requiredPermission)) {
      return next(
        new AppError("FORBIDDEN", "Insufficient permissions.", 403),
      );
    }

    next();
  };
};

/**
 * The shop the signed-in user belongs to, from the session (never from the request body, URL or query).
 * Throws when the account is not linked to a shop (e.g. a super admin, or a user with no membership).
 */
export const getShopId = (req: Request): string => {
  if (!req.user) {
    throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
  }
  if (!req.user.shopId) {
    throw new AppError("NO_SHOP", "This account is not linked to a shop.", 403);
  }
  return req.user.shopId;
};

/**
 * Requires the user to belong to a shop. Use on every route that works on "my shop" data.
 * Must run after `authenticate`.
 */
export const requireShop = (req: Request, _res: Response, next: NextFunction) => {
  try {
    getShopId(req);
    next();
  } catch (error) {
    next(error);
  }
};
