import type { Request, Response, NextFunction } from "express";
import {
  createMedicineSchema,
  deleteMedicineSchema,
  listMedicinesQuerySchema,
  updateMedicineSchema,
  upsertMedicineLocationSchema,
} from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import {
  createMedicineService,
  deleteMedicineService,
  getMedicineByIdService,
  listMedicinesService,
  updateMedicineService,
  upsertMedicineLocationService,
} from "./service.js";

const medicineIdParam = (req: Request): string =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

export const createMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = createMedicineSchema.parse(req.body ?? {});
    const medicine = await createMedicineService(getShopId(req), data);
    res.status(201).json({ success: true, message: "Medicine created successfully.", data: medicine });
  } catch (error) {
    next(error);
  }
};

export const listMedicinesController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = listMedicinesQuerySchema.parse(req.query);
    const result = await listMedicinesService(getShopId(req), query);
    res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

export const getMedicineByIdController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const medicine = await getMedicineByIdService(getShopId(req), medicineIdParam(req));
    res.status(200).json({ success: true, data: medicine });
  } catch (error) {
    next(error);
  }
};

export const updateMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = updateMedicineSchema.parse(req.body ?? {});
    const medicine = await updateMedicineService(getShopId(req), medicineIdParam(req), data);
    res.status(200).json({ success: true, message: "Medicine updated successfully.", data: medicine });
  } catch (error) {
    next(error);
  }
};

export const upsertMedicineLocationController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = upsertMedicineLocationSchema.parse(req.body ?? {});
    const location = await upsertMedicineLocationService(getShopId(req), medicineIdParam(req), data);
    res.status(200).json({ success: true, message: "Medicine location updated successfully.", data: location });
  } catch (error) {
    next(error);
  }
};

export const deleteMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = deleteMedicineSchema.parse(req.body ?? {});
    const result = await deleteMedicineService(getShopId(req), req.user.id, medicineIdParam(req), data.reason);
    res.status(200).json({ success: true, message: "Medicine deleted successfully.", data: result });
  } catch (error) {
    next(error);
  }
};
