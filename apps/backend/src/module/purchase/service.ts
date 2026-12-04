import { prisma } from "../auth/config/database.js";
import { AppError } from "../../error/app-error.js";
import { logger } from "../../config/logger.js";
import { deleteImage, uploadImage } from "../../services/imagekit.service.js";
import { getImageKitConfig } from "../../config/imagekit.js";
import { inngest } from "../../utils/inngest/client.js";
import { makeDedupeKey, makeExpiryDate, makeNormalizedBatch, makeNormalizedName } from "../../utils/inventory/normalize.js";
import { isUniqueViolation } from "../../utils/prisma-errors.js";
import { checkApproveGate } from "../../utils/purchase/approve-gate.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { InvoiceSource, InvoiceStatus, MedicineCategory, PurchaseItemStatus } from "../../generated/prisma/enums.js";
import type {
  ApprovePurchaseInvoiceInput,
  ListPurchaseInvoicesQuery,
  ScanBillInput,
  UpdatePurchaseInvoiceItemInput,
} from "@repo/contracts";

const SORTABLE_FIELDS = new Set(["createdAt", "invoiceDate", "totalAmount", "status"]);

/**
 * Uploads a scanned bill image (if provided as a file), creates a PROCESSING PurchaseInvoice,
 * and dispatches the `bill/image.uploaded` Inngest background job for Tesseract OCR extraction.
 */
export const scanBillService = async (
  shopId: string,
  staffUserId: string,
  input: ScanBillInput,
  file?: Express.Multer.File,
) => {
  let resolvedVendorId: string | null = null;

  if (input.vendorId) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: input.vendorId, ShopId: shopId },
      select: { id: true, name: true, isActive: true },
    });
    if (!vendor) {
      throw new AppError("VENDOR_NOT_FOUND", "Vendor was not found in this shop.", 404);
    }
    if (!vendor.isActive) {
      throw new AppError("VENDOR_INACTIVE", "Cannot create an invoice for an inactive vendor.", 400);
    }
    resolvedVendorId = vendor.id;
  } else if (input.vendorName) {
    const normalized = makeNormalizedName(input.vendorName);
    if (normalized) {
      const matched = await prisma.vendor.findUnique({
        where: { ShopId_normalizedName: { ShopId: shopId, normalizedName: normalized } },
        select: { id: true, isActive: true },
      });
      if (matched?.isActive) {
        resolvedVendorId = matched.id;
      }
    }
  }

  if (resolvedVendorId && input.invoiceNumber) {
    const existingInvoice = await prisma.purchaseInvoice.findUnique({
      where: {
        ShopId_vendorId_invoiceNumber: {
          ShopId: shopId,
          vendorId: resolvedVendorId,
          invoiceNumber: input.invoiceNumber,
        },
      },
      select: { id: true },
    });

    if (existingInvoice) {
      throw new AppError(
        "INVOICE_ALREADY_EXISTS",
        `Invoice '${input.invoiceNumber}' already exists for this vendor.`,
        409,
      );
    }
  }

  let billImageUrl = input.billImageUrl?.trim() || null;
  let billFileName: string | null = null;
  let uploadedFileId: string | null = null;

  if (file) {
    const uploaded = await uploadImage({
      file: file.buffer,
      fileName: file.originalname,
      folder: `/shops/bills/${shopId}`,
      tags: ["purchase-bill", shopId],
    });
    billImageUrl = uploaded.url;
    billFileName = uploaded.name;
    uploadedFileId = uploaded.fileId;
  } else if (billImageUrl) {
    // Prevent SSRF when client supplies an external URL instead of uploading a file
    let parsed: URL;
    try {
      parsed = new URL(billImageUrl);
    } catch {
      throw new AppError("INVALID_BILL_IMAGE_URL", "Bill image URL is invalid.", 400);
    }
    const { urlEndpoint } = getImageKitConfig();
    const isHttps = parsed.protocol === "https:";
    const matchesImageKit = urlEndpoint ? billImageUrl.startsWith(urlEndpoint) : true;
    if (!isHttps || !matchesImageKit) {
      throw new AppError(
        "UNTRUSTED_BILL_IMAGE_URL",
        "Bill image URL must be a valid HTTPS ImageKit asset URL.",
        400,
      );
    }
  }

  if (!billImageUrl) {
    throw new AppError("BILL_IMAGE_REQUIRED", "A bill image file or billImageUrl is required.", 400);
  }

  let invoice;
  try {
    invoice = await prisma.purchaseInvoice.create({
      data: {
        Shop: { connect: { id: shopId } },
        ...(resolvedVendorId ? { vendor: { connect: { id: resolvedVendorId } } } : {}),
        invoiceNumber: input.invoiceNumber ?? null,
        invoiceDate: input.invoiceDate ?? null,
        source: InvoiceSource.SCANNED_BILL,
        status: InvoiceStatus.PROCESSING,
        billImageUrl,
        billFileName,
        createdByStaff: { connect: { id: staffUserId } },
        note: input.note ?? null,
      },
      include: {
        vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
      },
    });
  } catch (error) {
    // Clean up newly uploaded ImageKit asset if DB creation failed (e.g. race-condition duplicate)
    if (uploadedFileId) {
      void deleteImage(uploadedFileId).catch((delErr) =>
        logger.warn({ err: delErr, fileId: uploadedFileId }, "Failed to clean up orphan bill image"),
      );
    }
    if (isUniqueViolation(error)) {
      throw new AppError("INVOICE_ALREADY_EXISTS", "This invoice number already exists for this vendor.", 409);
    }
    throw error;
  }

  try {
    await inngest.send({
      name: "bill/image.uploaded",
      data: { invoiceId: invoice.id, shopId },
    });
  } catch (error) {
    logger.error({ err: error, invoiceId: invoice.id }, "Failed to dispatch bill/image.uploaded event");
    await prisma.purchaseInvoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.FAILED },
    });
    throw new AppError(
      "OCR_JOB_DISPATCH_FAILED",
      "Bill was saved, but failed to queue OCR background processing. Please try again.",
      502,
    );
  }

  return invoice;
};

/** Lists purchase invoices for the caller's shop with filtering, search, sorting, and pagination. */
export const listPurchaseInvoicesService = async (shopId: string, query: ListPurchaseInvoicesQuery) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  const skip = (page - 1) * limit;

  const where: Prisma.PurchaseInvoiceWhereInput = { ShopId: shopId };

  if (query.vendorId) where.vendorId = query.vendorId;
  if (query.status && query.status !== "all") where.status = query.status as InvoiceStatus;

  if (query.search?.trim()) {
    const search = query.search.trim();
    where.OR = [
      { invoiceNumber: { contains: search, mode: "insensitive" } },
      { vendor: { name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const sortBy = SORTABLE_FIELDS.has(String(query.sortBy)) ? String(query.sortBy) : "createdAt";
  const sortOrder = query.sortOrder === "asc" ? "asc" : "desc";

  const [total, invoices] = await prisma.$transaction([
    prisma.purchaseInvoice.count({ where }),
    prisma.purchaseInvoice.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ [sortBy]: sortOrder }, { id: "asc" }],
      include: {
        vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
        _count: { select: { items: true } },
      },
    }),
  ]);

  const totalPages = Math.ceil(total / limit) || 1;
  return {
    data: invoices,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

/** Fetches a single purchase invoice with its vendor and OCR/draft items (used for polling & review). */
export const getPurchaseInvoiceService = async (shopId: string, invoiceId: string) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    include: {
      vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          medicine: {
            select: { id: true, name: true, strength: true, category: true, packSize: true, baseUnit: true },
          },
        },
      },
    },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }

  return invoice;
};

/**
 * Approves a DRAFT/FAILED invoice: confirms items, upserts batch stock into MedicineStock,
 * optionally saves vendor MedicineAliases, and marks the invoice APPROVED atomically.
 */
export const approvePurchaseInvoiceService = async (
  shopId: string,
  approverUserId: string,
  invoiceId: string,
  input: ApprovePurchaseInvoiceInput,
) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, vendorId: true, invoiceDate: true, status: true, note: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status === InvoiceStatus.APPROVED) {
    throw new AppError("INVOICE_ALREADY_APPROVED", "This invoice has already been approved.", 409);
  }
  if (invoice.status === InvoiceStatus.PROCESSING) {
    throw new AppError("INVOICE_STILL_PROCESSING", "OCR extraction is still running for this invoice.", 409);
  }
  if (invoice.status === InvoiceStatus.REJECTED) {
    throw new AppError("INVOICE_REJECTED", "Rejected invoices cannot be approved.", 409);
  }

  // Approve gate: flagged or expired rows must be confirmed by the reviewer. Fee rows never become stock.
  const draftRows = await prisma.purchaseInvoiceItem.findMany({
    where: { invoiceId: invoice.id, ShopId: shopId },
    select: { id: true, name: true, status: true, reviewFlags: true },
  });
  const gate = checkApproveGate(draftRows, input.items, new Date());
  if (gate.unknownDraftIds.length > 0) {
    throw new AppError("INVALID_DRAFT_ITEM", "One or more items do not belong to this invoice.", 400);
  }
  if (gate.needConfirmation.length > 0) {
    const shown = gate.needConfirmation.slice(0, 5).join(", ");
    const more = gate.needConfirmation.length > 5 ? ` and ${gate.needConfirmation.length - 5} more` : "";
    throw new AppError(
      "UNCONFIRMED_REVIEW_ITEMS",
      `Confirm these items against the bill before approving: ${shown}${more}.`,
      400,
    );
  }
  const stockItems = input.items.filter((i) => !(i.draftItemId && gate.notMedicineDraftIds.has(i.draftItemId)));
  if (stockItems.length === 0) {
    throw new AppError("NO_STOCK_ITEMS", "There is no medicine item to add to stock.", 400);
  }
  const flagsByDraftId = new Map(draftRows.map((d) => [d.id, d.reviewFlags]));

  const vendor = await prisma.vendor.findFirst({
    where: { id: input.vendorId, ShopId: shopId },
    select: { id: true, name: true, isActive: true },
  });
  if (!vendor) {
    throw new AppError("VENDOR_NOT_FOUND", "Selected vendor was not found in this shop. Please create the vendor first.", 404);
  }
  if (!vendor.isActive) {
    throw new AppError("VENDOR_INACTIVE", "Cannot approve an invoice for an inactive vendor.", 400);
  }

  const duplicateInvoice = await prisma.purchaseInvoice.findFirst({
    where: {
      ShopId: shopId,
      vendorId: vendor.id,
      invoiceNumber: input.invoiceNumber,
      id: { not: invoice.id },
    },
    select: { id: true },
  });
  if (duplicateInvoice) {
    throw new AppError(
      "INVOICE_ALREADY_EXISTS",
      `Invoice '${input.invoiceNumber}' already exists for vendor '${vendor.name}'.`,
      409,
    );
  }

  const providedMedicineIds = [
    ...new Set(stockItems.map((i) => i.medicineId).filter((id): id is string => Boolean(id))),
  ];
  const validMedicines = providedMedicineIds.length
    ? await prisma.medicine.findMany({
        where: { id: { in: providedMedicineIds }, ShopId: shopId, deletedAt: null },
        select: { id: true, name: true },
      })
    : [];

  if (validMedicines.length !== providedMedicineIds.length) {
    throw new AppError(
      "MEDICINE_NOT_FOUND",
      "One or more selected medicines do not exist or have been removed from this shop.",
      400,
    );
  }

  const medicineById = new Map(validMedicines.map((m) => [m.id, m]));
  const computedTotal =
    input.totalAmount ??
    stockItems.reduce((sum, item) => sum + item.quantity * item.purchasePrice, 0);

  try {
    return await prisma.$transaction(async (tx) => {
      const resolvedByDedupe = new Map<string, { id: string; name: string }>();
      const matchedMedicines = new Map<string, { id: string; name: string }>();
      const createdMedicines = new Map<string, { id: string; name: string }>();
      const resolvedItems: Array<{
        item: ApprovePurchaseInvoiceInput["items"][number];
        medicine: { id: string; name: string };
      }> = [];

      for (const item of stockItems) {
        let resolvedMedicine = item.medicineId ? medicineById.get(item.medicineId) : undefined;

        if (resolvedMedicine && item.category) {
          const nextCat = item.category as MedicineCategory;
          const forceNonLoose = nextCat !== MedicineCategory.TABLET && nextCat !== MedicineCategory.CAPSULE;
          await tx.medicine.update({
            where: { id: resolvedMedicine.id },
            data: {
              category: nextCat,
              ...(forceNonLoose ? { allowLoose: false } : {}),
            },
          });
        }

        if (resolvedMedicine) {
          matchedMedicines.set(resolvedMedicine.id, resolvedMedicine);
        } else {
          const targetName = (item.medicineName?.trim() || item.name.trim()).replace(/\s+/g, " ").slice(0, 150);
          const dedupeKey = makeDedupeKey(targetName, item.strength, item.manufacturer);

          resolvedMedicine = resolvedByDedupe.get(dedupeKey);

          if (!resolvedMedicine) {
            const byDedupe = await tx.medicine.findUnique({
              where: { ShopId_dedupeKey: { ShopId: shopId, dedupeKey } },
              select: { id: true, name: true, deletedAt: true },
            });

            if (byDedupe) {
              if (byDedupe.deletedAt) {
                resolvedMedicine = await tx.medicine.update({
                  where: { id: byDedupe.id },
                  data: {
                    deletedAt: null,
                    deletedReason: null,
                    deletedById: null,
                    isActive: true,
                    ...(item.mrp > 0 ? { mrp: item.mrp } : {}),
                  },
                  select: { id: true, name: true },
                });
                createdMedicines.set(resolvedMedicine.id, resolvedMedicine);
              } else {
                resolvedMedicine = { id: byDedupe.id, name: byDedupe.name };
                matchedMedicines.set(resolvedMedicine.id, resolvedMedicine);
              }
            } else {
              const byName = await tx.medicine.findFirst({
                where: {
                  ShopId: shopId,
                  deletedAt: null,
                  name: { mode: "insensitive", equals: targetName },
                },
                select: { id: true, name: true },
              });

              if (byName) {
                resolvedMedicine = byName;
                matchedMedicines.set(resolvedMedicine.id, resolvedMedicine);
              } else {
                const normalizedTarget = makeNormalizedName(targetName);
                const aliasMatch = normalizedTarget
                  ? await tx.medicineAlias.findFirst({
                      where: {
                        ShopId: shopId,
                        normalizedAlias: normalizedTarget,
                        medicine: { deletedAt: null },
                        OR: [{ vendorId: vendor.id }, { vendorId: null }],
                      },
                      orderBy: { vendorId: "desc" },
                      select: { medicine: { select: { id: true, name: true } } },
                    })
                  : null;

                if (aliasMatch?.medicine) {
                  resolvedMedicine = aliasMatch.medicine;
                  matchedMedicines.set(resolvedMedicine.id, resolvedMedicine);
                } else {
                  const category = (item.category as MedicineCategory | undefined) ?? MedicineCategory.TABLET;
                  const allowLoose =
                    item.allowLoose ?? (category === MedicineCategory.TABLET || category === MedicineCategory.CAPSULE);
                  const defaultBaseUnit =
                    category === MedicineCategory.SYRUP || category === MedicineCategory.DROPS
                      ? "BOTTLE"
                      : category === MedicineCategory.INJECTION
                        ? "VIAL"
                        : category === MedicineCategory.OINTMENT
                          ? "TUBE"
                          : category === MedicineCategory.CAPSULE
                            ? "CAPSULE"
                            : "TABLET";

                  resolvedMedicine = await tx.medicine.create({
                    data: {
                      ShopId: shopId,
                      name: targetName,
                      strength: item.strength ?? null,
                      brandName: item.brandName ?? null,
                      genericName: item.genericName ?? null,
                      manufacturer: item.manufacturer ?? null,
                      category,
                      packSize: item.unitsPerPack || 10,
                      baseUnit: item.baseUnit?.trim().toUpperCase() || defaultBaseUnit,
                      allowLoose,
                      ...(item.mrp > 0 ? { mrp: item.mrp } : {}),
                      dedupeKey,
                    },
                    select: { id: true, name: true },
                  });
                  createdMedicines.set(resolvedMedicine.id, resolvedMedicine);
                }
              }
            }

            resolvedByDedupe.set(dedupeKey, resolvedMedicine);
          }
        }

        resolvedItems.push({ item, medicine: resolvedMedicine });
      }

    await tx.purchaseInvoiceItem.deleteMany({
      where: { invoiceId: invoice.id, ShopId: shopId, status: { not: PurchaseItemStatus.NOT_MEDICINE } },
    });

    await tx.purchaseInvoiceItem.createMany({
      data: resolvedItems.map(({ item, medicine }) => ({
        invoiceId: invoice.id,
        ShopId: shopId,
        medicineId: medicine.id,
        name: item.name,
        batchNumber: item.batchNumber,
        normalizedBatch: makeNormalizedBatch(item.batchNumber),
        quantity: item.quantity,
        boxes: item.boxes,
        unitsPerPack: item.unitsPerPack,
        matchConfidence: 1,
        status: PurchaseItemStatus.MATCHED,
        purchasePrice: item.purchasePrice,
        mrp: item.mrp,
        expiryDate: item.expiryDate,
        freeQty: item.freeQty,
        totalAmount: item.quantity * item.purchasePrice,
        reviewFlags: (item.draftItemId && flagsByDraftId.get(item.draftItemId)) || [],
      })),
    });

    for (const { item, medicine } of resolvedItems) {
      const normalizedBatch = makeNormalizedBatch(item.batchNumber);
      const stockIncrement = item.quantity + item.freeQty;

      await tx.medicineStock.upsert({
        where: {
          ShopId_medicineId_normalizedBatch: {
            ShopId: shopId,
            medicineId: medicine.id,
            normalizedBatch,
          },
        },
        update: {
          quantity: { increment: stockIncrement },
          unitsPerPack: item.unitsPerPack,
          purchasePrice: item.purchasePrice,
          mrp: item.mrp,
          vendorId: vendor.id,
          purchaseDate: input.invoiceDate,
          expiryDate: item.expiryDate,
        },
        create: {
          ShopId: shopId,
          medicineId: medicine.id,
          batchNumber: item.batchNumber || null,
          normalizedBatch,
          quantity: stockIncrement,
          unitsPerPack: item.unitsPerPack,
          purchasePrice: item.purchasePrice,
          mrp: item.mrp,
          vendorId: vendor.id,
          purchaseDate: input.invoiceDate,
          expiryDate: item.expiryDate,
        },
      });

      if (item.saveAlias) {
        const normalizedAlias = makeNormalizedName(item.name);
        const normalizedMedName = makeNormalizedName(medicine.name);
        if (normalizedAlias && normalizedAlias !== normalizedMedName) {
          await tx.medicineAlias.upsert({
            where: {
              ShopId_vendorId_normalizedAlias: {
                ShopId: shopId,
                vendorId: vendor.id,
                normalizedAlias,
              },
            },
            update: { medicineId: medicine.id, aliasName: item.name },
            create: {
              ShopId: shopId,
              vendorId: vendor.id,
              medicineId: medicine.id,
              aliasName: item.name,
              normalizedAlias,
            },
          });
        }
      }
    }

    const approvedInvoice = await tx.purchaseInvoice.update({
      where: { id: invoice.id },
      data: {
        vendorId: vendor.id,
        invoiceNumber: input.invoiceNumber,
        invoiceDate: input.invoiceDate,
        status: InvoiceStatus.APPROVED,
        approvedByStaffId: approverUserId,
        approvedAt: new Date(),
        totalAmount: computedTotal,
        note: input.note !== undefined ? input.note : invoice.note,
      },
      include: {
        vendor: { select: { id: true, name: true, gstin: true, phone: true, address: true } },
        items: { orderBy: { createdAt: "asc" } },
      },
    });

    return {
      invoice: approvedInvoice,
      medicineSummary: {
        matched: [...matchedMedicines.values()],
        created: [...createdMedicines.values()],
      },
    };
  });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(
        "INVOICE_APPROVAL_CONFLICT",
        "Conflicting duplicate invoice, medicine, or batch record during approval.",
        409,
      );
    }
    throw error;
  }
};

export const rejectPurchaseInvoiceService = async (shopId: string, invoiceId: string, reason?: string) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, status: true, note: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status === InvoiceStatus.APPROVED) {
    throw new AppError("INVOICE_ALREADY_APPROVED", "Approved invoices cannot be rejected.", 409);
  }
  if (invoice.status === InvoiceStatus.PROCESSING) {
    throw new AppError("INVOICE_STILL_PROCESSING", "Cannot reject an invoice while OCR is still processing.", 409);
  }
  if (invoice.status === InvoiceStatus.REJECTED) {
    throw new AppError("INVOICE_ALREADY_REJECTED", "This invoice is already rejected.", 409);
  }

  return await prisma.purchaseInvoice.update({
    where: { id: invoice.id },
    data: {
      status: InvoiceStatus.REJECTED,
      note: reason ?? invoice.note,
    },
  });
};

/** Re-queues a FAILED bill OCR job without requiring a duplicate invoice upload. */
export const retryBillOcrService = async (shopId: string, invoiceId: string) => {
  if (!invoiceId?.trim()) {
    throw new AppError("INVALID_INVOICE_ID", "Invoice ID is required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, status: true, billImageUrl: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status !== InvoiceStatus.FAILED) {
    throw new AppError("INVALID_INVOICE_STATUS", "Only FAILED invoices can retry OCR extraction.", 409);
  }
  if (!invoice.billImageUrl) {
    throw new AppError("BILL_IMAGE_REQUIRED", "This invoice has no bill image to process.", 400);
  }

  const updated = await prisma.purchaseInvoice.update({
    where: { id: invoice.id },
    data: { status: InvoiceStatus.PROCESSING },
  });

  try {
    await inngest.send({
      name: "bill/image.uploaded",
      data: { invoiceId: invoice.id, shopId },
    });
  } catch (error) {
    logger.error({ err: error, invoiceId: invoice.id }, "Failed to re-dispatch bill/image.uploaded event");
    await prisma.purchaseInvoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.FAILED },
    });
    throw new AppError("OCR_JOB_DISPATCH_FAILED", "Failed to queue OCR retry. Please try again.", 502);
  }

  return updated;
};

/** Edits a single draft/failed purchase invoice item during review before approval. */
export const updatePurchaseInvoiceItemService = async (
  shopId: string,
  invoiceId: string,
  itemId: string,
  input: UpdatePurchaseInvoiceItemInput,
) => {
  if (!invoiceId?.trim() || !itemId?.trim()) {
    throw new AppError("INVALID_PARAMS", "Invoice ID and item ID are required.", 400);
  }

  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: invoiceId.trim(), ShopId: shopId },
    select: { id: true, status: true },
  });

  if (!invoice) {
    throw new AppError("INVOICE_NOT_FOUND", "Purchase invoice was not found.", 404);
  }
  if (invoice.status === InvoiceStatus.APPROVED) {
    throw new AppError("INVOICE_ALREADY_APPROVED", "Approved invoice items cannot be edited.", 409);
  }
  if (invoice.status === InvoiceStatus.PROCESSING) {
    throw new AppError("INVOICE_STILL_PROCESSING", "Cannot edit items while OCR is still processing.", 409);
  }
  if (invoice.status === InvoiceStatus.REJECTED) {
    throw new AppError("INVOICE_REJECTED", "Rejected invoice items cannot be edited.", 409);
  }

  const existingItem = await prisma.purchaseInvoiceItem.findFirst({
    where: { id: itemId.trim(), invoiceId: invoice.id, ShopId: shopId },
  });
  if (!existingItem) {
    throw new AppError("INVOICE_ITEM_NOT_FOUND", "Purchase invoice item was not found.", 404);
  }

  let nextMedicineUpdate: { medicineId: string | null; status: PurchaseItemStatus; matchConfidence: number } | undefined;
  if (input.medicineId !== undefined) {
    if (input.medicineId === null) {
      nextMedicineUpdate = {
        medicineId: null,
        status: PurchaseItemStatus.NEEDS_REVIEW,
        matchConfidence: 0,
      };
    } else {
      const medicine = await prisma.medicine.findFirst({
        where: { id: input.medicineId, ShopId: shopId, deletedAt: null },
        select: { id: true },
      });
      if (!medicine) {
        throw new AppError("MEDICINE_NOT_FOUND", "Selected medicine was not found in this shop.", 404);
      }
      nextMedicineUpdate = {
        medicineId: medicine.id,
        status: PurchaseItemStatus.MATCHED,
        matchConfidence: 1,
      };
    }
  }

  let nextExpiryDate = input.expiryDate;
  if (nextExpiryDate === undefined && input.expiryRaw !== undefined) {
    if (input.expiryRaw === null) {
      nextExpiryDate = null;
    } else {
      const parsed = makeExpiryDate(input.expiryRaw);
      if (!parsed) {
        throw new AppError("INVALID_EXPIRY_RAW", `Invalid expiryRaw '${input.expiryRaw}'. Expected MM/YY.`, 400);
      }
      nextExpiryDate = parsed;
    }
  }

  const nextQuantity = input.quantity ?? existingItem.quantity;
  const nextPurchasePrice = input.purchasePrice ?? existingItem.purchasePrice;
  const computedLineTotal =
    input.totalAmount !== undefined
      ? input.totalAmount
      : input.quantity !== undefined || input.purchasePrice !== undefined
        ? Math.round(nextQuantity * nextPurchasePrice * 100) / 100
        : undefined;

  const targetMedIdForCategory =
    nextMedicineUpdate !== undefined ? nextMedicineUpdate.medicineId : existingItem.medicineId;

  if (input.category && targetMedIdForCategory) {
    const nextCat = input.category as MedicineCategory;
    const forceNonLoose = nextCat !== MedicineCategory.TABLET && nextCat !== MedicineCategory.CAPSULE;
    await prisma.medicine.update({
      where: { id: targetMedIdForCategory },
      data: {
        category: nextCat,
        ...(forceNonLoose ? { allowLoose: false } : {}),
      },
    });
  }

  return await prisma.purchaseInvoiceItem.update({
    where: { id: existingItem.id },
    data: {
      ...(nextMedicineUpdate ?? {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.batchNumber !== undefined
        ? { batchNumber: input.batchNumber, normalizedBatch: makeNormalizedBatch(input.batchNumber) }
        : {}),
      ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
      ...(input.boxes !== undefined ? { boxes: input.boxes } : {}),
      ...(input.unitsPerPack !== undefined ? { unitsPerPack: input.unitsPerPack } : {}),
      ...(input.freeQty !== undefined ? { freeQty: input.freeQty } : {}),
      ...(input.purchasePrice !== undefined ? { purchasePrice: input.purchasePrice } : {}),
      ...(input.mrp !== undefined ? { mrp: input.mrp } : {}),
      ...(nextExpiryDate !== undefined ? { expiryDate: nextExpiryDate } : {}),
      ...(input.expiryRaw !== undefined ? { expiryRaw: input.expiryRaw } : {}),
      ...(computedLineTotal !== undefined ? { totalAmount: computedLineTotal } : {}),
    },
    include: {
      medicine: {
        select: { id: true, name: true, strength: true, category: true, packSize: true, baseUnit: true },
      },
    },
  });
};
