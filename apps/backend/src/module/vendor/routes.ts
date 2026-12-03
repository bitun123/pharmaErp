import express from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize, requireShop } from "../../middlewares/authorization.middleware.js";
import { VENDOR_PERMISSIONS } from "../../config/permissions.js";
import { createVendorController, listVendorsController, updateVendorController } from "./controller.js";

const routes = express.Router();

routes.post("/", authenticate, authorize(VENDOR_PERMISSIONS.CREATE), requireShop, createVendorController);
routes.get("/", authenticate, authorize(VENDOR_PERMISSIONS.READ), requireShop, listVendorsController);
routes.patch("/:id", authenticate, authorize(VENDOR_PERMISSIONS.UPDATE), requireShop, updateVendorController);

export default routes;
