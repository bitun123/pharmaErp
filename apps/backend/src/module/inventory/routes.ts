import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { INVENTORY_PERMISSIONS } from "../../config/permissions.js";
import {
  createMedicineController,
  listMedicinesController,
  getMedicineController,
  updateMedicineController,
  deleteMedicineController,
} from "./controller.js";

const routes = express.Router();

// Every route: signed in, has the permission, and belongs to a shop. The data is always the caller's own shop's.

/** POST /api/inventory/medicines - adds a medicine to the shop's catalog. */
routes.post("/medicines", authenticate, authorize(INVENTORY_PERMISSIONS.CREATE), requireShop, createMedicineController);

/** GET /api/inventory/medicines - lists medicines (search, category filter, sort, pagination). */
routes.get("/medicines", authenticate, authorize(INVENTORY_PERMISSIONS.READ), requireShop, listMedicinesController);

/** GET /api/inventory/medicines/:id - one medicine. */
routes.get("/medicines/:id", authenticate, authorize(INVENTORY_PERMISSIONS.READ), requireShop, getMedicineController);

/** PATCH /api/inventory/medicines/:id - updates a medicine. */
routes.patch(
  "/medicines/:id",
  authenticate,
  authorize(INVENTORY_PERMISSIONS.UPDATE),
  requireShop,
  updateMedicineController
);

/** DELETE /api/inventory/medicines/:id - deletes a medicine. Body: { reason } (required). */
routes.delete(
  "/medicines/:id",
  authenticate,
  authorize(INVENTORY_PERMISSIONS.DELETE),
  requireShop,
  deleteMedicineController
);

export default routes;
