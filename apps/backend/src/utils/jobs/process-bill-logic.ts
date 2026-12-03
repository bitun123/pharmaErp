import { NonRetriableError } from "inngest";
import { logger } from "../../config/logger.js";
import { extractBillResultFromImage } from "../ocr/extract-bill.js";
import { makeNormalizedBatch, makeNormalizedName } from "../inventory/normalize.js";
import { prisma } from "../../module/auth/config/database.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { InvoiceStatus, PurchaseItemStatus } from "../../generated/prisma/enums.js";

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
      headerLines,
      rawText,
    } = ocrResult;
    logger.info({ invoiceId: cleanInvoiceId, count: extractedItems.length }, "Extracted bill items");

    // Step 2.5: Auto-match Vendor in DB by GSTIN (exact/fuzzy), Phone, or normalized Name
    let resolvedVendorId = invoice.vendorId;
    if (!resolvedVendorId) {
      const shopVendors = await prisma.vendor.findMany({
        where: { ShopId: cleanShopId, isActive: true },
        select: { id: true, normalizedName: true, gstin: true, phone: true },
      });

      const normalizedFullText = makeNormalizedName(rawText);
      const normalizedGstin = detectedGstin ? makeNormalizedName(detectedGstin) : "";
      const digitsInText = rawText.replace(/\D/g, "");

      // 1. Exact GSTIN match
      const byExactGstin =
        (normalizedGstin &&
          shopVendors.find((v) => v.gstin && makeNormalizedName(v.gstin) === normalizedGstin)) ||
        shopVendors.find(
          (v) => v.gstin && v.gstin.trim().length >= 10 && normalizedFullText.includes(makeNormalizedName(v.gstin)),
        );

      // 2. Fuzzy GSTIN match (handles 1-3 OCR char misreads in 15-char GSTIN like 19ATGrW3239912c vs 19ATGPM5239D1ZC)
      const byFuzzyGstin =
        !byExactGstin &&
        shopVendors.find((v) => {
          const target = v.gstin ? makeNormalizedName(v.gstin) : "";
          if (target.length !== 15) return false;
          // Slide a 15-char window over alphanumeric header text or compare against detectedGstin
          const candidates = [
            ...(normalizedGstin.length === 15 ? [normalizedGstin] : []),
            ...Array.from(
              { length: Math.max(0, makeNormalizedName(headerLines.join("")).length - 14) },
              (_, i) => makeNormalizedName(headerLines.join("")).slice(i, i + 15),
            ),
          ];
          return candidates.some((cand) => {
            let matches = 0;
            for (let i = 0; i < 15; i++) {
              if (cand[i] === target[i]) matches++;
            }
            return matches >= 11; // >= 11/15 characters match
          });
        });

      // 3. Phone number match (last 10 digits)
      const byPhone =
        !byExactGstin &&
        !byFuzzyGstin &&
        shopVendors.find((v) => {
          const vDigits = (v.phone ?? "").replace(/\D/g, "").slice(-10);
          if (vDigits.length < 10) return false;
          return detectedPhones.includes(vDigits) || digitsInText.includes(vDigits);
        });

      const matchedByMeta = byExactGstin || byFuzzyGstin || byPhone;
      if (matchedByMeta) {
        resolvedVendorId = matchedByMeta.id;
      } else {
        // 4. Vendor Name match (header first, then anywhere in OCR text)
        const normalizedCandidate = makeNormalizedName(detectedVendorName);
        const normalizedHeader = makeNormalizedName(headerLines.join(" "));

        const matchedVendor =
          shopVendors.find((v) => v.normalizedName === normalizedCandidate) ??
          shopVendors.find(
            (v) =>
              v.normalizedName.length >= 3 &&
              (normalizedCandidate.includes(v.normalizedName) ||
                normalizedHeader.includes(v.normalizedName) ||
                normalizedFullText.includes(v.normalizedName)),
          );

        if (matchedVendor) {
          resolvedVendorId = matchedVendor.id;
        }
      }
    }

    // Step 3: Match each extracted item against active shop medicines or vendor aliases
    const draftItems: Prisma.PurchaseInvoiceItemCreateManyInput[] = [];
    for (const item of extractedItems) {
      let medicine = await prisma.medicine.findFirst({
        where: {
          ShopId: cleanShopId,
          deletedAt: null,
          name: { mode: "insensitive", equals: item.rawName },
        },
        select: { id: true },
      });

      let confidence = medicine ? 1 : 0;

      if (!medicine) {
        const normalizedAlias = makeNormalizedName(item.rawName);
        if (normalizedAlias) {
          const aliasMatch = await prisma.medicineAlias.findFirst({
            where: {
              ShopId: cleanShopId,
              normalizedAlias,
              medicine: { deletedAt: null },
              ...(resolvedVendorId
                ? { OR: [{ vendorId: resolvedVendorId }, { vendorId: null }] }
                : {}),
            },
            orderBy: { vendorId: "desc" },
            select: { medicineId: true },
          });

          if (aliasMatch) {
            medicine = { id: aliasMatch.medicineId };
            confidence = 0.9;
          }
        }
      }

      draftItems.push({
        invoiceId: invoice.id,
        ShopId: cleanShopId,
        ...(medicine ? { medicineId: medicine.id } : {}),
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
        status: medicine ? PurchaseItemStatus.MATCHED : PurchaseItemStatus.NEEDS_REVIEW,
        matchConfidence: confidence,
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

    const vendorMissingNote =
      !resolvedVendorId && !invoice.note
        ? detectedVendorName
          ? `Vendor "${detectedVendorName}" not found in shop. Please create or select the vendor before approving.`
          : "Vendor could not be matched automatically. Please create or select a vendor before approving."
        : invoice.note;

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
