import type { Request, Response, NextFunction } from "express";
import {
  createStaffSchema,
  updateStaffSchema,
  setStaffStatusSchema,
  removeStaffSchema,
  listStaffQuerySchema,
} from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import {
  createStaffService,
  listStaffService,
  getStaffService,
  updateStaffService,
  setStaffStatusService,
  removeStaffService,
} from "./service.js";

// The shop always comes from the signed-in admin's session (getShopId), never from the request.

const staffIdParam = (req: Request): string =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

export const createStaffController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = createStaffSchema.parse(req.body);
    const staff = await createStaffService(getShopId(req), validatedData, req.user.permissions);

    res.status(201).json({
      success: true,
      message: "Staff member added. An email with a password setup link was sent.",
      data: staff,
    });
  } catch (error) {
    next(error);
  }
};

export const listStaffController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedQuery = listStaffQuerySchema.parse(req.query);
    const result = await listStaffService(getShopId(req), validatedQuery);

    res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

export const getStaffController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const staff = await getStaffService(getShopId(req), staffIdParam(req));

    res.status(200).json({ success: true, data: staff });
  } catch (error) {
    next(error);
  }
};

export const updateStaffController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = updateStaffSchema.parse(req.body);
    const staff = await updateStaffService(getShopId(req), staffIdParam(req), validatedData, req.user.permissions);

    res.status(200).json({ success: true, message: "Staff member updated successfully.", data: staff });
  } catch (error) {
    next(error);
  }
};

export const setStaffStatusController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = setStaffStatusSchema.parse(req.body);
    const staff = await setStaffStatusService(getShopId(req), staffIdParam(req), validatedData, req.user.id);

    res.status(200).json({
      success: true,
      message: staff.isActive ? "Staff member unblocked successfully." : "Staff member blocked successfully.",
      data: staff,
    });
  } catch (error) {
    next(error);
  }
};

export const removeStaffController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validatedData = removeStaffSchema.parse(req.body);
    const result = await removeStaffService(getShopId(req), staffIdParam(req), validatedData, req.user.id);

    res.status(200).json({
      success: true,
      message: `${result.name} has been removed.`,
      data: { id: result.id },
    });
  } catch (error) {
    next(error);
  }
};
