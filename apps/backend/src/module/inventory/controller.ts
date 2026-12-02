import type { Request, Response, NextFunction } from "express";
import {
  createMedicineSchema,
  updateMedicineSchema,
  deleteMedicineSchema,
  listMedicinesQuerySchema,
} from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import {
  createMedicineService,
  listMedicinesService,
  getMedicineService,
  updateMedicineService,
  deleteMedicineService,
} from "./service.js";

// The shop always comes from the signed-in user's session (getShopId), never from the request.

const medicineIdParam = (req: Request): string =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

export const createMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = createMedicineSchema.parse(req.body);
    const medicine = await createMedicineService(getShopId(req), validatedData);

    res.status(201).json({ success: true, message: "Medicine added successfully.", data: medicine });
  } catch (error) {
    next(error);
  }
};

export const listMedicinesController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedQuery = listMedicinesQuerySchema.parse(req.query);
    const result = await listMedicinesService(getShopId(req), validatedQuery);

    res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

export const getMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const medicine = await getMedicineService(getShopId(req), medicineIdParam(req));

    res.status(200).json({ success: true, data: medicine });
  } catch (error) {
    next(error);
  }
};

export const updateMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = updateMedicineSchema.parse(req.body);
    const medicine = await updateMedicineService(getShopId(req), medicineIdParam(req), validatedData);

    res.status(200).json({ success: true, message: "Medicine updated successfully.", data: medicine });
  } catch (error) {
    next(error);
  }
};

export const deleteMedicineController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = deleteMedicineSchema.parse(req.body);
    const result = await deleteMedicineService(getShopId(req), medicineIdParam(req), validatedData, req.user.id);

    res.status(200).json({
      success: true,
      message: `${result.name} has been deleted.`,
      data: { id: result.id },
    });
  } catch (error) {
    next(error);
  }
};
