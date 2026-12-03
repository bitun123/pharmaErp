import type { Request, Response, NextFunction } from "express";
import { bulkStockUpdateSchema, listStockQuerySchema, manualStockUpdateSchema } from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import { bulkStockUpdateService, listStockService, manualStockUpdateService } from "./service.js";

export const listStockController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = listStockQuerySchema.parse(req.query);
    const result = await listStockService(getShopId(req), query);
    res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

export const manualStockUpdateController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = manualStockUpdateSchema.parse(req.body ?? {});
    const stock = await manualStockUpdateService(getShopId(req), data);
    res.status(200).json({ success: true, message: "Stock updated successfully.", data: stock });
  } catch (error) {
    next(error);
  }
};

export const bulkStockUpdateController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = bulkStockUpdateSchema.parse(req.body ?? {});
    const result = await bulkStockUpdateService(getShopId(req), data, req.file?.buffer);
    res.status(200).json({
      success: true,
      message: `${result.summary.updatedCount} row(s) updated, ${result.summary.failedCount} row(s) failed.`,
      ...result,
    });
  } catch (error) {
    next(error);
  }
};
