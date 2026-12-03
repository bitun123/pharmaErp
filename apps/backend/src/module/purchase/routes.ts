import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { singleImageUpload } from "../../middlewares/upload.middleware.js";
import { PURCHASE_PERMISSIONS } from "../../config/permissions.js";
import {
  approvePurchaseInvoiceController,
  getPurchaseInvoiceController,
  listPurchaseInvoicesController,
  rejectPurchaseInvoiceController,
  retryBillOcrController,
  scanBillController,
  updatePurchaseInvoiceItemController,
} from "./controller.js";

const routes = express.Router();

routes.post(
  "/scan",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.CREATE),
  requireShop,
  singleImageUpload("image"),
  scanBillController,
);

routes.get(
  "/",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.READ),
  requireShop,
  listPurchaseInvoicesController,
);

routes.get(
  "/:id",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.READ),
  requireShop,
  getPurchaseInvoiceController,
);

routes.patch(
  "/:id/items/:itemId",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.UPDATE),
  requireShop,
  updatePurchaseInvoiceItemController,
);

routes.patch(
  "/:id/approve",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.APPROVE),
  requireShop,
  approvePurchaseInvoiceController,
);

routes.patch(
  "/:id/reject",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.APPROVE),
  requireShop,
  rejectPurchaseInvoiceController,
);

routes.post(
  "/:id/retry-ocr",
  authenticate,
  authorize(PURCHASE_PERMISSIONS.CREATE),
  requireShop,
  retryBillOcrController,
);

export default routes;
