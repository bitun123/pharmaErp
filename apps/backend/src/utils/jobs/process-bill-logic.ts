import { NonRetriableError } from "inngest";
import { logger } from "../../config/logger.js";
import { extractBillResultFromImage } from "../ocr/extract-bill.js";
import { makeNormalizedBatch } from "../inventory/normalize.js";
import { matchMedicine, matchVendor, nameKeys, pickVendorName } from "./match-bill.js";
import { prisma } from "../../module/auth/config/database.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { InvoiceStatus, PurchaseItemStatus } from "../../generated/prisma/enums.js";

const HEADER_FLAG_TEXT: Record<string, string> = {
  GSTIN_MISSING: "GSTIN not found",
  GSTIN_INVALID: "GSTIN looks misread",
  GSTIN_UNCONFIRMED: "GSTIN not confirmed against a saved vendor",
  VENDOR_MISSING: "vendor name not found",
  VENDOR_NAME_UNCERTAIN: "vendor name is unclear",
  INVOICE_NUMBER_MISSING: "invoice number not found",
  INVOICE_DATE_MISSING: "invoice date not found",
  TOTAL_MISSING: "invoice total not found",
  TOTAL_MISMATCH: "invoice total does not match the item rows",
};

export async function processBillLogic(invoiceId: string, shopId: string) {
  const cleanInvoiceId = invoiceId?.trim();
  const cleanShopId = shopId?.trim();

  if (!cleanInvoiceId || !cleanShopId) {
    throw new NonRetriableError("invoiceId and shopId are required.");
  }

  // Step 1: Fetch the invoice scoped to the shop and validate it can be processed
  const invoice = await prisma.purchaseInvoice.findFirst({
    where: { id: cleanInvoiceId, ShopId: cleanShopId },
    select: {
      id: true,
      vendorId: true,
      invoiceNumber: true,
      invoiceDate: true,
      billImageUrl: true,
      status: true,
      note: true,
    },
  });

  if (!invoice) {
    throw new NonRetriableError(`Purchase invoice '${cleanInvoiceId}' not found for shop '${cleanShopId}'.`);
  }

  if (invoice.status === InvoiceStatus.APPROVED || invoice.status === InvoiceStatus.REJECTED) {
    logger.info({ invoiceId: cleanInvoiceId, status: invoice.status }, "Bill Extract skipped: invoice already finalized");
    return { success: true, skipped: true, count: 0 };
  }

  if (!invoice.billImageUrl?.trim()) {
    await prisma.purchaseInvoice.update({
      where: { id: invoice.id },
      data: { status: InvoiceStatus.FAILED },
    });
    throw new NonRetriableError("Invoice does not have a billImageUrl to extract.");
  }

  try {
    if (invoice.status !== InvoiceStatus.PROCESSING) {
      await prisma.purchaseInvoice.update({
        where: { id: invoice.id },
        data: { status: InvoiceStatus.PROCESSING },
      });
    }

    // Step 2: Run Tesseract OCR on the uploaded bill image
    logger.info({ invoiceId: cleanInvoiceId }, "Bill Extract start");
    const ocrResult = await extractBillResultFromImage(invoice.billImageUrl);
    const {
      items: extractedItems,
      detectedVendorName,
      detectedGstin,
      detectedPhones,
      detectedInvoiceNumber,
      detectedInvoiceDate,
      detectedTotalAmount,
      headerFlags,
      headerLines,
      rawText,
    } = ocrResult;
    logger.info({ invoiceId: cleanInvoiceId, count: extractedItems.length }, "Extracted bill items");

    // Step 2.5: Auto-match the vendor (GSTIN, phone, name). Several candidates = no match.
    const shop = await prisma.shop.findUnique({ where: { id: cleanShopId }, select: { name: true } });
    const shopName = shop?.name ?? null;
    let resolvedVendorId = invoice.vendorId;
    if (!resolvedVendorId) {
      const shopVendors = await prisma.vendor.findMany({
        where: { ShopId: cleanShopId, isActive: true },
        select: { id: true, normalizedName: true, gstin: true, phone: true },
      });
      resolvedVendorId = matchVendor(
        { gstin: detectedGstin, phones: detectedPhones, vendorName: detectedVendorName, headerLines, rawText },
        shopVendors,
        shopName,
      );
    }
    // The shop is the buyer, so its own name is never the vendor name shown in the note.
    const vendorNameForNote = pickVendorName(detectedVendorName, headerLines, shopName);

    // Step 3: Match each extracted item against the shop's medicines or the vendor's saved aliases.
    const catalogue = await prisma.medicine.findMany({
      where: { ShopId: cleanShopId, deletedAt: null },
      select: { id: true, name: true, strength: true, brandName: true },
    });
    const draftItems: Prisma.PurchaseInvoiceItemCreateManyInput[] = [];
    for (const item of extractedItems) {
      // Fee rows (COD, platform, delivery) are not medicines: never match them to stock.
      const keys = item.kind === "NOT_MEDICINE" ? [] : nameKeys(item.rawName);
      const aliases = keys.length
        ? await prisma.medicineAlias.findMany({
            where: {
              ShopId: cleanShopId,
              normalizedAlias: { in: keys },
              medicine: { deletedAt: null },
              ...(resolvedVendorId ? { OR: [{ vendorId: resolvedVendorId }, { vendorId: null }] } : {}),
            },
            select: { medicineId: true, vendorId: true },
          })
        : [];
      // An alias saved for this vendor wins over a shop-wide one.
      const vendorAliases = aliases.filter((a) => a.vendorId !== null);
      const aliasIds = (vendorAliases.length > 0 ? vendorAliases : aliases).map((a) => a.medicineId);
      const { medicineId, confidence } = keys.length
        ? matchMedicine(item.rawName, catalogue, aliasIds)
        : { medicineId: null, confidence: 0 };

      draftItems.push({
        invoiceId: invoice.id,
        ShopId: cleanShopId,
        ...(medicineId ? { medicineId } : {}),
        name: item.rawName,
        batchNumber: item.batchNumber,
        normalizedBatch: makeNormalizedBatch(item.batchNumber),
        quantity: item.quantity,
        boxes: item.boxes,
        unitsPerPack: item.unitsPerPack,
        freeQty: item.freeQty,
        purchasePrice: item.purchasePrice,
        mrp: item.mrp ?? 0,
        totalAmount: item.totalAmount,
        expiryRaw: item.expiryRaw,
        expiryDate: item.expiryDate,
        status:
          item.kind === "NOT_MEDICINE"
            ? PurchaseItemStatus.NOT_MEDICINE
            : medicineId
              ? PurchaseItemStatus.MATCHED
              : PurchaseItemStatus.NEEDS_REVIEW,
        matchConfidence: confidence,
        reviewFlags: item.reviewFlags ?? [],
      });
    }

    let nextInvoiceNumber = invoice.invoiceNumber ?? detectedInvoiceNumber ?? null;
    const nextInvoiceDate = invoice.invoiceDate ?? detectedInvoiceDate ?? null;

    // Avoid unique constraint collision (ShopId, vendorId, invoiceNumber) during auto-fill
    if (resolvedVendorId && nextInvoiceNumber && !invoice.invoiceNumber) {
      const duplicate = await prisma.purchaseInvoice.findFirst({
        where: {
          ShopId: cleanShopId,
          vendorId: resolvedVendorId,
          invoiceNumber: nextInvoiceNumber,
          id: { not: invoice.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        nextInvoiceNumber = null;
      }
    }

    // A vendor matched to a saved record confirms who it is, so the "read the vendor yourself" checks are dropped.
    const invoiceChecks = (headerFlags ?? [])
      .filter((flag) => !(resolvedVendorId && /^(GSTIN|VENDOR)_/.test(flag)))
      .map((flag) => HEADER_FLAG_TEXT[flag] ?? flag);
    const noteParts = [
      !resolvedVendorId && !invoice.note
        ? vendorNameForNote
          ? `Vendor "${vendorNameForNote}" not found in shop. Please create or select the vendor before approving.`
          : "Vendor could not be matched automatically. Please create or select a vendor before approving."
        : invoice.note,
      invoiceChecks.length > 0 ? `Check on the bill: ${invoiceChecks.join("; ")}.` : null,
    ].filter((part): part is string => Boolean(part));
    const vendorMissingNote = noteParts.length > 0 ? noteParts.join(" ") : invoice.note;

    // Step 4: Replace any prior draft items (retry-safe) and move invoice to DRAFT atomically
    await prisma.$transaction(async (tx) => {
      await tx.purchaseInvoiceItem.deleteMany({
        where: { invoiceId: invoice.id, ShopId: cleanShopId },
      });

      if (draftItems.length > 0) {
        await tx.purchaseInvoiceItem.createMany({ data: draftItems });
      }

      await tx.purchaseInvoice.update({
        where: { id: invoice.id },
        data: {
          vendorId: resolvedVendorId,
          invoiceNumber: nextInvoiceNumber,
          invoiceDate: nextInvoiceDate,
          totalAmount: detectedTotalAmount > 0 ? detectedTotalAmount : undefined,
          note: vendorMissingNote,
          status: InvoiceStatus.DRAFT,
        },
      });
    });

    logger.info(
      { invoiceId: cleanInvoiceId, count: draftItems.length, vendorMatched: Boolean(resolvedVendorId) },
      "Bill Extract done",
    );
    return { success: true, count: draftItems.length, vendorMatched: Boolean(resolvedVendorId) };
  } catch (error) {
    logger.error({ err: error, invoiceId: cleanInvoiceId }, "Bill Extract failed");
    await prisma.purchaseInvoice.updateMany({
      where: { id: invoice.id, ShopId: cleanShopId },
      data: { status: InvoiceStatus.FAILED },
    });
    throw error;
  }
}
