import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { INVENTORY_PERMISSIONS } from "../../config/permissions.js";
import {
  createMedicineController,
  deleteMedicineController,
  getMedicineByIdController,
  listMedicinesController,
  updateMedicineController,
  upsertMedicineLocationController,
} from "./controller.js";

const routes = express.Router();

routes.post("/", authenticate, authorize(INVENTORY_PERMISSIONS.CREATE), requireShop, createMedicineController);
routes.get("/", authenticate, authorize(INVENTORY_PERMISSIONS.READ), requireShop, listMedicinesController);
routes.get("/:id", authenticate, authorize(INVENTORY_PERMISSIONS.READ), requireShop, getMedicineByIdController);
routes.patch("/:id", authenticate, authorize(INVENTORY_PERMISSIONS.UPDATE), requireShop, updateMedicineController);
routes.put(
  "/:id/location",
  authenticate,
  authorize(INVENTORY_PERMISSIONS.UPDATE),
  requireShop,
  upsertMedicineLocationController,
);
routes.delete("/:id", authenticate, authorize(INVENTORY_PERMISSIONS.DELETE), requireShop, deleteMedicineController);

export default routes;
