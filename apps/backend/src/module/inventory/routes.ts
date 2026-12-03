import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { singleCsvUpload } from "../../middlewares/upload.middleware.js";
import { INVENTORY_PERMISSIONS } from "../../config/permissions.js";
import {
  bulkStockUpdateController,
  listStockController,
  manualStockUpdateController,
} from "./controller.js";

const routes = express.Router();

routes.get("/stock", authenticate, authorize(INVENTORY_PERMISSIONS.READ), requireShop, listStockController);
routes.post(
  "/stock/manual",
  authenticate,
  authorize(INVENTORY_PERMISSIONS.UPDATE),
  requireShop,
  manualStockUpdateController,
);
routes.post(
  "/stock/bulk",
  authenticate,
  authorize(INVENTORY_PERMISSIONS.UPDATE),
  requireShop,
  singleCsvUpload("file"),
  bulkStockUpdateController,
);

export default routes;
