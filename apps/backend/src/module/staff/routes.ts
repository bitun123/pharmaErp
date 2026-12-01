import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { STAFF_PERMISSIONS } from "../../config/permissions.js";
import {
  createStaffController,
  listStaffController,
  getStaffController,
  updateStaffController,
  setStaffStatusController,
  removeStaffController,
} from "./controller.js";

const routes = express.Router();

// Every route: signed in, has the permission, and belongs to a shop. The staff are always the caller's own shop's.

/** POST /api/staff - adds a staff member and emails them a password setup link. */
routes.post("/", authenticate, authorize(STAFF_PERMISSIONS.CREATE), requireShop, createStaffController);

/** GET /api/staff - lists the shop's staff (search, status filter, sort, pagination). */
routes.get("/", authenticate, authorize(STAFF_PERMISSIONS.READ), requireShop, listStaffController);

/** GET /api/staff/:id - one staff member (:id is the membership id). */
routes.get("/:id", authenticate, authorize(STAFF_PERMISSIONS.READ), requireShop, getStaffController);

/** PATCH /api/staff/:id - updates name, phone, title and permissions. */
routes.patch("/:id", authenticate, authorize(STAFF_PERMISSIONS.UPDATE), requireShop, updateStaffController);

/** PATCH /api/staff/:id/status - blocks (reason required) or unblocks. Blocking signs the person out. */
routes.patch(
  "/:id/status",
  authenticate,
  authorize(STAFF_PERMISSIONS.UPDATE),
  requireShop,
  setStaffStatusController
);

/** DELETE /api/staff/:id - removes a staff member. Body: { reason } (required). */
routes.delete("/:id", authenticate, authorize(STAFF_PERMISSIONS.DELETE), requireShop, removeStaffController);

export default routes;
