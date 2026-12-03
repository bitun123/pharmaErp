import type { Request, Response, NextFunction } from "express";
import { createVendorSchema, listVendorsQuerySchema, updateVendorSchema } from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import { createVendorService, listVendorsService, updateVendorService } from "./service.js";

const vendorIdParam = (req: Request): string =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

export const createVendorController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createVendorSchema.parse(req.body ?? {});
    const vendor = await createVendorService(getShopId(req), data);
    res.status(201).json({ success: true, message: "Vendor created successfully.", data: vendor });
  } catch (error) {
    next(error);
  }
};

export const listVendorsController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = listVendorsQuerySchema.parse(req.query);
    const result = await listVendorsService(getShopId(req), query);
    res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

export const updateVendorController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = updateVendorSchema.parse(req.body ?? {});
    const vendor = await updateVendorService(getShopId(req), vendorIdParam(req), data);
    res.status(200).json({ success: true, message: "Vendor updated successfully.", data: vendor });
  } catch (error) {
    next(error);
  }
};
