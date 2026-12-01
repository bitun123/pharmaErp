import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { SHOP_OWN_PERMISSIONS } from "../../config/permissions.js";
import { getMyShopController, updateMyShopController } from "./controller.js";

const routes = express.Router();

/**
 * GET /api/my-shop
 * The signed-in shop admin's own shop.
 */
routes.get(
  "/",
  authenticate,
  authorize(SHOP_OWN_PERMISSIONS.READ),
  requireShop,
  getMyShopController
);

/**
 * PATCH /api/my-shop
 * Updates the signed-in shop admin's own shop. Only name, address and logoFileId can be changed.
 */
routes.patch(
  "/",
  authenticate,
  authorize(SHOP_OWN_PERMISSIONS.UPDATE),
  requireShop,
  updateMyShopController
);

export default routes;
