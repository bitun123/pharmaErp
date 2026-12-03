import type { Request, Response, NextFunction } from "express";
import {
  approvePurchaseInvoiceSchema,
  listPurchaseInvoicesQuerySchema,
  rejectPurchaseInvoiceSchema,
  scanBillSchema,
  updatePurchaseInvoiceItemSchema,
} from "@repo/contracts";
import { getShopId } from "../../middlewares/authorization.middleware.js";
import {
  approvePurchaseInvoiceService,
  getPurchaseInvoiceService,
  listPurchaseInvoicesService,
  rejectPurchaseInvoiceService,
  retryBillOcrService,
  scanBillService,
  updatePurchaseInvoiceItemService,
} from "./service.js";

const invoiceIdParam = (req: Request): string =>
  Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

const itemIdParam = (req: Request): string =>
  Array.isArray(req.params.itemId) ? req.params.itemId[0] : req.params.itemId;

export const scanBillController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = scanBillSchema.parse(req.body ?? {});
    const invoice = await scanBillService(getShopId(req), req.user.id, data, req.file);
    res.status(202).json({
      success: true,
      message: "Bill uploaded and queued for OCR extraction.",
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
};

export const listPurchaseInvoicesController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = listPurchaseInvoicesQuerySchema.parse(req.query);
    const result = await listPurchaseInvoicesService(getShopId(req), query);
    res.status(200).json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    next(error);
  }
};

export const getPurchaseInvoiceController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const invoice = await getPurchaseInvoiceService(getShopId(req), invoiceIdParam(req));
    res.status(200).json({ success: true, data: invoice });
  } catch (error) {
    next(error);
  }
};

export const approvePurchaseInvoiceController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = approvePurchaseInvoiceSchema.parse(req.body ?? {});
    const result = await approvePurchaseInvoiceService(
      getShopId(req),
      req.user.id,
      invoiceIdParam(req),
      data,
    );
    const { matched, created } = result.medicineSummary;
    const parts: string[] = ["Invoice approved and stock updated."];
    if (matched.length > 0) {
      parts.push(`Matched existing (${matched.length}): ${matched.map((m) => m.name).join(", ")}.`);
    }
    if (created.length > 0) {
      parts.push(`Created new (${created.length}): ${created.map((m) => m.name).join(", ")}.`);
    }
    res.status(200).json({
      success: true,
      message: parts.join(" "),
      medicineSummary: result.medicineSummary,
      data: result.invoice,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectPurchaseInvoiceController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = rejectPurchaseInvoiceSchema.parse(req.body ?? {});
    const invoice = await rejectPurchaseInvoiceService(getShopId(req), invoiceIdParam(req), data.reason);
    res.status(200).json({
      success: true,
      message: "Invoice rejected.",
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
};

export const retryBillOcrController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const invoice = await retryBillOcrService(getShopId(req), invoiceIdParam(req));
    res.status(202).json({
      success: true,
      message: "OCR extraction re-queued.",
      data: invoice,
    });
  } catch (error) {
    next(error);
  }
};

export const updatePurchaseInvoiceItemController = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = updatePurchaseInvoiceItemSchema.parse(req.body ?? {});
    const item = await updatePurchaseInvoiceItemService(
      getShopId(req),
      invoiceIdParam(req),
      itemIdParam(req),
      data,
    );
    res.status(200).json({
      success: true,
      message: "Draft item updated successfully.",
      data: item,
    });
  } catch (error) {
    next(error);
  }
};
