import type { Request, Response, NextFunction } from "express";
import { updateMyShopSchema } from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import { getShopByIdService, updateShopService } from "../shop/service.js";

/**
 * Controller to read the signed-in admin's own shop.
 * The shop comes from the session, never from the request.
 */
export const getMyShopController = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const shop = await getShopByIdService(getShopId(req));

    res.status(200).json({
      success: true,
      data: shop,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Controller to update the signed-in admin's own shop (name, address and logo only).
 */
export const updateMyShopController = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validatedData = updateMyShopSchema.parse(req.body);
    const updatedShop = await updateShopService(getShopId(req), validatedData);

    res.status(200).json({
      success: true,
      message: "Shop updated successfully.",
      data: updatedShop,
    });
  } catch (error) {
    next(error);
  }
};
