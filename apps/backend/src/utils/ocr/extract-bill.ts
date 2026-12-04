import { PaddleOcrService } from "ppu-paddle-ocr";
import { logger } from "../../config/logger.js";
import { makeExpiryDate } from "../inventory/normalize.js";
import { parseQty } from "../inventory/qty.js";
import { readBillPage } from "./read-page.js";
import { checkHeader, flagLowConfidencePage } from "./validate-bill.js";
import { cleanAsciiText, interpretRow } from "./row-interpreter.js";
import { findAmountRightOfLabel, parseTableLayout, type ColumnRole } from "./table-layout.js";

export type ExtractedBillData = {
  rawName: string;
  batchNumber: string;
  quantity: number;
  boxes: number;
  pieces: number;
  unitsPerPack: number;
  freeQty: number;
  purchasePrice: number;
  mrp: number | null;
  totalAmount: number;
  expiryRaw: string | null;
  expiryDate: Date | null;
  /** NOT_MEDICINE = a fee row (COD, platform, delivery). Missing means MEDICINE. */
  kind?: "MEDICINE" | "NOT_MEDICINE";
  /** Why a person must check this row. Empty or missing = nothing to check. */
  reviewFlags?: string[];
};

export type ExtractedBillResult = {
  items: ExtractedBillData[];
  detectedVendorName: string | null;
  detectedGstin: string | null;
  detectedPhones: string[];
  detectedInvoiceNumber: string | null;
  detectedInvoiceDate: Date | null;
  detectedTotalAmount: number;
  /** Why a person must check the invoice-level values (GSTIN, vendor, total...). */
  headerFlags?: string[];
  headerLines: string[];
  rawText: string;
  confidence: number;
};

const GSTIN_REGEX = /(?:^|[^A-Z0-9])([0-9]{2}[A-Z0-9]{10}[0-9A-Z]Z[0-9A-Z])\b/i;
const INVOICE_NO_REGEX = /(?:INV(?:OICE)?|BILL)[\s.]*(?:NO\.?|#|NUMBER)[\s:.-]*([A-Z0-9][A-Z0-9\/-]*(?:\s+(?=[A-Z0-9\/-]*\d)[A-Z0-9\/-]{1,12})?)/i;
const INVOICE_DATE_REGEX = /(?:D\s*A\s*T\s*E\s*D?|DT)[\s:.-]*(\d{1,2}\s*[\/-]\s*\d{1,2}(?:\.\d)?\s*[\/-]\s*\d{2,4})|(\b\d{2}\/\d{2}\/\d{4}\b)/i;

// Most specific label first.
const INVOICE_TOTAL_LABELS = [/^(invtotal|invoicetotal|grandtotal)$/, /^(netamt|netamount|amountpayable)/];

let ocrServicePromise: Promise<PaddleOcrService> | null = null;
let ocrQueue: Promise<void> = Promise.resolve();

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const IMAGE_FETCH_TIMEOUT_MS = 20_000;

async function getOcrService(): Promise<PaddleOcrService> {
  if (!ocrServicePromise) {
    ocrServicePromise = (async () => {
      const service = new PaddleOcrService({
        unwarping: { enabled: true },
      });
      await service.initialize();
      return service;
    })().catch((err) => {
      ocrServicePromise = null;
      throw err;
    });
  }
  return ocrServicePromise;
}

/** Serializes ONNX OCR calls so concurrent Inngest jobs don't contend on one session. */
function runSerializedOcr<T>(task: (service: PaddleOcrService) => Promise<T>): Promise<T> {
  const next = ocrQueue.then(async () => {
    const service = await getOcrService();
    return await task(service);
  });
  ocrQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function fetchImageBuffer(imagePath: string): Promise<Buffer> {
  if (/^https?:\/\//i.test(imagePath)) {
    const response = await fetch(imagePath, {
      signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch bill image (${response.status}).`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.startsWith("image/") && !contentType.includes("octet-stream")) {
      throw new Error(`Unsupported bill content-type '${contentType}'. Expected an image.`);
    }
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length === 0) throw new Error("Fetched bill image is empty (0 bytes).");
    if (buf.length > MAX_IMAGE_BYTES) throw new Error("Bill image exceeds 15MB OCR limit.");
    return buf;
  }

  const fs = await import("node:fs/promises");
  const buf = await fs.readFile(imagePath);
  if (buf.length === 0) throw new Error("Bill image file is empty (0 bytes).");
  if (buf.length > MAX_IMAGE_BYTES) throw new Error("Bill image exceeds 15MB OCR limit.");
  return buf;
}

function parseOcrText(text: string, confidence: number): ExtractedBillResult {
  if (!text.trim()) {
    return {
      items: [],
      detectedVendorName: null,
      detectedGstin: null,
      detectedPhones: [],
      detectedInvoiceNumber: null,
      detectedInvoiceDate: null,
      detectedTotalAmount: 0,
      headerLines: [],
      rawText: "",
      confidence,
    };
  }

  const lines = text
    .split(/\r?\n/)
    .map((line) => cleanAsciiText(line))
    .filter((line) => line.length > 0);

  const headerLines = lines.slice(0, 16);
  const headerText = headerLines.join("\n");

  const gstinMatch = text.match(GSTIN_REGEX);
  const detectedGstin = gstinMatch?.[1]?.toUpperCase() ?? null;

  // Extract 10-digit phone numbers from the header (reliable even when dot-matrix vendor name is faded)
  const detectedPhones = [...new Set([...headerText.matchAll(/\b([6-9]\d{9})\b/g)].map((m) => m[1]))];

  const invNoMatch = headerText.match(INVOICE_NO_REGEX);
  const rawInvNo = invNoMatch?.[1]?.replace(/\s+/g, "").trim() ?? null;
  const detectedInvoiceNumber = rawInvNo && rawInvNo.length >= 2 ? rawInvNo : null;

  const invDateMatch = headerText.match(INVOICE_DATE_REGEX);
  const rawInvDate = invDateMatch?.[1] ?? invDateMatch?.[2] ?? null;
  const detectedInvoiceDate = rawInvDate ? parseBillDate(rawInvDate) : null;

  const detectedVendorName =
    headerLines.find(
      (line) =>
        line.length >= 3 &&
        /[A-Za-z]{3,}/.test(line) &&
        !/^(P\.?\s*O|PAGE\s*(?:NO\.?)?\s*\d+|DIST|PIN|AT|VILL|TAX\s*INVOICE|INVOICE|GSTIN|G5|BILL|DATE|QTY|ITEM|DESCRIPTION|DL\.?\s*NO|M\/S)/i.test(
          line,
        ),
    ) ?? null;

  const items: ExtractedBillData[] = [];

  for (const line of lines) {
    if (
      /^(GROSS|LESS|ADD|NET\s*AMT|OUTSTANDING|RUPEES|TAX\s*INVOICE|INVOICE|GSTIN|DL\.?\s*NO|QTY|PACKING|DESCRIPTION|ALL\s*SUBJECT|SUBTOTAL|SUB\s*TOTAL|TOTAL|TAX%|INV\s*TOTAL)/i.test(
        line,
      ) ||
      /^\d+(?:\.\d+)?\s*%/.test(line) ||
      /\b(CG[S5]T|SG[S5]T|IGST|ROUND\s*OFF|GROSS\s*AMOUNT|NET\s*AMT|LESS\s*DISCOUNT|COD\s*CHARGES|PLATFORM\s*FEES|ONLINE\s*PAID|WALLET\s*PAID)\b/i.test(line)
    ) {
      continue;
    }

    const plusMatch = line.match(/\b(\d+)\s*\+\s*(\d+)\b/);
    const starMatch = !plusMatch ? line.match(/(\d+)\s*\*\s*(\d+)/) : null;
    const decimalPrices = line.match(/\b\d+\.\d{1,2}\b/g) ?? [];
    const looksLikeGstItemRow = !starMatch && !plusMatch && decimalPrices.length >= 3;

    if (!starMatch && !plusMatch && !looksLikeGstItemRow) continue;

    let quantity = 0;
    let boxes = 0;
    let unitsPerPack = 10;
    let freeQty = 0;
    let rawName = "";
    let remainder = line;

    let batchNumber = "";
    let explicitExpiryRaw: string | null = null;

    if (starMatch) {
      const parsed = parseQty(starMatch[0]);
      if (parsed.pieces <= 0 || parsed.boxes <= 0) continue;
      quantity = parsed.pieces;
      boxes = parsed.boxes;
      unitsPerPack = parsed.perBox;
      const idx = line.indexOf(starMatch[0]);
      rawName = line.slice(0, idx).trim();
      remainder = line.slice(idx + starMatch[0].length).trim();
    } else if (plusMatch) {
      const paid = Number.parseInt(plusMatch[1], 10);
      const rightNum = Number.parseInt(plusMatch[2], 10);
      if (!Number.isFinite(paid) || paid <= 0) continue;
      quantity = paid;
      boxes = Number.isFinite(rightNum) && rightNum > 0 ? rightNum : 1;
      freeQty = Number.isFinite(rightNum) && rightNum >= 0 ? rightNum : 0;

      const idx = line.indexOf(plusMatch[0]);
      const afterQty = line.slice(idx + plusMatch[0].length).trim();
      const beforeQty = line.slice(0, idx).trim();
      remainder = afterQty;

      // Parse unitsPerPack from Packing token right after Qty (e.g. "10S", "1*10S", "15T", "1")
      const packingMatch = afterQty.match(/^(?:(\d+)\s*\*\s*)?(\d+)\s*[A-Z]*\b/i);
      if (packingMatch) {
        const packNum = Number.parseInt(packingMatch[2], 10);
        if (Number.isFinite(packNum) && packNum > 0 && packNum <= 100 && !/ML$/i.test(packingMatch[0])) {
          unitsPerPack = packNum;
        }
      }

      if (afterQty.length >= beforeQty.length) {
        const withoutPacking = afterQty.replace(/^(?:\d+\*\d+[A-Z]*|\d+[A-Z]*\.?)\s+/i, "").trim();
        const tailIdx = withoutPacking.search(
          /\b[A-Z]{2}\s+[0-9@]{6,8}\b|\b\d{6,8}\b|\b\d{1,2}\/\d{2}\b|\b\d+\.\d{2}\b/i,
        );
        rawName = (tailIdx > 2 ? withoutPacking.slice(0, tailIdx) : withoutPacking).trim();
      } else {
        rawName = beforeQty;
      }
    } else {
      // Structured GST invoice row: "<Sr> <Name> (<Pack>) <HSN> <Qty> <Unit> <Batch> [MKT] <Exp> <Prices...>"
      const structuredGst = line.match(
        /\b(\d{6,8})\s+(\d+)\s+(?:STRIP\.?|BOX(?:ES)?|BOTTLE|VIAL|TUBE|TAB(?:LET)?S?|CAP(?:SULE)?S?|NOS?|PCS?)\s+([A-Z0-9-]{4,18})(?:\s+[A-Z]{2,4})?\s+([A-Z0-9]{1,2}\/\d{2})\b/i,
      );
      if (structuredGst) {
        const hsnIdx = line.indexOf(structuredGst[0]);
        rawName = line.slice(0, hsnIdx).replace(/^\d+\s+/, "").trim();
        const packInName = rawName.match(/\(\s*(\d+)\s*[.,]?\s*(?:TAB|CAP|T|C|S|ML)?[A-Z]*\s*\)\s*$/i);
        if (packInName?.[1]) {
          const parsedPack = Number.parseInt(packInName[1], 10);
          if (Number.isFinite(parsedPack) && parsedPack > 0 && parsedPack <= 200) {
            unitsPerPack = parsedPack;
          }
          rawName = rawName.slice(0, packInName.index).trim();
        }
        const parsedQty = Number.parseInt(structuredGst[2], 10);
        quantity = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;
        boxes = quantity;
        batchNumber = structuredGst[3].toUpperCase();
        const normExp = structuredGst[4].replace(/^[nNoODQ]/, "0");
        const [em, ey] = normExp.split("/");
        if (/^\d{1,2}$/.test(em) && /^\d{2}$/.test(ey)) {
          explicitExpiryRaw = `${em.padStart(2, "0")}/${ey}`;
        }
        remainder = line.slice(hsnIdx + structuredGst[0].length).trim();
      } else {
        const firstNumIdx = line.search(/\b\d{1,2}\/\d{2}\b|\b\d+\.\d{1,2}\b/);
        rawName = (firstNumIdx > 0 ? line.slice(0, firstNumIdx) : line).replace(/^\d+\s+/, "").trim();
        quantity = 1;
        boxes = 1;
      }
    }

    // Extract batchNumber: explicit label OR trailing batch token(s) before Mfg/HSN
    const explicitBatch = line.match(/(?:BATCH|B\.?\s*NO|BN)[\s:.\-]*([A-Z0-9-]+)/i);
    if (!batchNumber && explicitBatch?.[1]) {
      batchNumber = explicitBatch[1].trim();
    } else if (!batchNumber) {
      // Strip trailing 2-letter Mfg code first (e.g. " SY")
      rawName = rawName.replace(/\s+[A-Z]{2}$/i, "").trim();
      const singleBatch = rawName.match(/\s+([A-Z0-9.:-]{4,14})$/i);
      const splitBatch = !singleBatch || !/\d/.test(singleBatch[1])
        ? rawName.match(/\s+([A-Z0-9]{2,6})\s+([A-Z0-9]{2,6})$/i)
        : null;

      if (splitBatch && /\d/.test(splitBatch[1] + splitBatch[2])) {
        batchNumber = `${splitBatch[1]}${splitBatch[2]}`.toUpperCase();
        rawName = rawName.slice(0, splitBatch.index).trim();
      } else if (singleBatch?.[1] && /\d/.test(singleBatch[1])) {
        batchNumber = singleBatch[1].replace(/[^A-Z0-9-]/gi, "").toUpperCase();
        rawName = rawName.slice(0, singleBatch.index).trim();
      }
    }

    // Strip trailing 6-8 digit HSN code and leading "B. 10 TAB " prefix if present
    rawName = rawName
      .replace(/\s+\d{6,8}$/, "")
      .replace(/^B\.\s*\d+\s+(?:TAB|CAP|SYP|INJ|OINT|DROP)\s+/i, "")
      .trim();
    rawName = cleanAsciiText(rawName);
    if (!rawName || rawName.length < 3 || /^(?:OTH|OTHER|TOTAL)$/i.test(rawName)) continue;

    const expiryMatch = !explicitExpiryRaw ? line.match(/\b(\d{1,2}\/\d{2})\b/) : null;
    let expiryRaw: string | null = explicitExpiryRaw;
    if (!expiryRaw && expiryMatch?.[1]) {
      const [expMonth, expYear] = expiryMatch[1].split("/");
      expiryRaw = `${expMonth.padStart(2, "0")}/${expYear}`;
    }

    // Extract MRP, Rate (purchasePrice), Total (last decimal on the row) from prices after expiry
    const rawAfterExpiry = explicitExpiryRaw
      ? remainder
      : expiryMatch
        ? line.slice(line.indexOf(expiryMatch[0]) + expiryMatch[0].length)
        : remainder;
    const afterExpiry = rawAfterExpiry.replace(/\b(\d+),(\d{2})\b/g, "$1.$2");
    const priceTokens = [...afterExpiry.matchAll(/\b(\d+(?:,\d{3})*\.\d{1,2})\b/g)].map((m) =>
      Number.parseFloat(m[1].replace(/,/g, "")),
    );

    const mrp = priceTokens[0] !== undefined && Number.isFinite(priceTokens[0]) ? priceTokens[0] : null;
    const purchasePrice = priceTokens[1] !== undefined && Number.isFinite(priceTokens[1]) ? priceTokens[1] : 0;
    const rawTotal =
      looksLikeGstItemRow && priceTokens.length >= 4
        ? priceTokens[priceTokens.length - 1]
        : priceTokens[2];
    const totalAmount = rawTotal !== undefined && Number.isFinite(rawTotal) ? rawTotal : 0;

    if (looksLikeGstItemRow && quantity === 1 && totalAmount > 0 && purchasePrice > 0) {
      const inferredQty = totalAmount / purchasePrice;
      if (inferredQty >= 1 && Math.abs(inferredQty - Math.round(inferredQty)) < 0.08) {
        quantity = Math.round(inferredQty);
        boxes = Math.round(inferredQty);
      }
    }

    items.push({
      rawName: rawName.slice(0, 150),
      batchNumber: batchNumber.slice(0, 40),
      quantity,
      boxes,
      pieces: quantity,
      unitsPerPack,
      freeQty,
      purchasePrice,
      mrp,
      totalAmount,
      expiryRaw,
      expiryDate: expiryRaw ? makeExpiryDate(expiryRaw) : null,
    });
  }

  const netAmtMatch = lines
    .join("\n")
    .match(/(?:NET\s*AMT\.?|NET\s*AMOUNT|GRAND\s*TOTAL|INV(?:OICE)?\s*TOTAL|AMOUNT\s*PAYABLE)\s*[:.-]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  const grossAmtMatch = lines
    .join("\n")
    .match(/(?:GROSS\s*AMOUNT|SUB\s*TOTAL)\s*[:.-]?\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
  const parsedNet = netAmtMatch?.[1] ? Number.parseFloat(netAmtMatch[1].replace(/,/g, "")) : NaN;
  const parsedGross = grossAmtMatch?.[1] ? Number.parseFloat(grossAmtMatch[1].replace(/,/g, "")) : NaN;
  const itemsTotal = items.reduce((sum, item) => sum + item.totalAmount, 0);
  const detectedTotalAmount =
    Number.isFinite(parsedNet) && parsedNet > 0
      ? parsedNet
      : Number.isFinite(parsedGross) && parsedGross > 0
        ? parsedGross
        : Math.round(itemsTotal * 100) / 100;

  return {
    items,
    detectedVendorName,
    detectedGstin,
    detectedPhones,
    detectedInvoiceNumber,
    detectedInvoiceDate,
    detectedTotalAmount,
    headerLines,
    rawText: text,
    confidence,
  };
}

/** Item rows from the table layout. Falls back to the older text parser (every row flagged) when no table is found. */
function buildResult(page: Awaited<ReturnType<typeof readBillPage>>): ExtractedBillResult {
  const result = parseOcrText(page.text, page.confidence);
  const table = parseTableLayout(page.lines);
  const roles = new Set<ColumnRole>(table?.columns.map((column) => column.role));
  const tableItems = (table?.rows ?? [])
    .map((row) => interpretRow(row, roles))
    .filter((item): item is ExtractedBillData => item !== null);

  const items =
    tableItems.length > 0
      ? tableItems
      : result.items.map((item) => ({ ...item, kind: "MEDICINE" as const, reviewFlags: ["LAYOUT_NOT_RECOGNISED"] }));
  // The invoice total sits to the right of its label. Reading it by position beats searching the flat text.
  const labelledTotal = INVOICE_TOTAL_LABELS.map((label) => findAmountRightOfLabel(page.lines, label)).find((v) => v !== null);
  const checked = {
    ...result,
    detectedTotalAmount: labelledTotal ?? result.detectedTotalAmount,
    items: flagLowConfidencePage(items, page.confidence),
  };
  return { ...checked, headerFlags: checkHeader(checked) };
}

export async function extractBillResultFromImage(imagePath: string): Promise<ExtractedBillResult> {
  const cleanPath = typeof imagePath === "string" ? imagePath.trim() : "";
  if (!cleanPath) {
    throw new Error("Image path/URL is required for bill OCR extraction.");
  }

  try {
    const rawBuffer = await fetchImageBuffer(cleanPath);
    return await runSerializedOcr(async (ocr) => buildResult(await readBillPage(ocr, rawBuffer)));
  } catch (error) {
    logger.error({ err: error }, "Error extracting bill data with PP-OCRv6 + sharp");
    throw error;
  }
}

export async function extractBillDataFromImage(imagePath: string): Promise<ExtractedBillData[]> {
  const result = await extractBillResultFromImage(imagePath);
  return result.items;
}

function parseBillDate(raw: string): Date | null {
  const cleaned = raw.replace(/\s+/g, "").replace(/(\d)\.(\d)/g, "$1$2");
  const parts = cleaned.split(/[\/-]/).map(Number);
  if (parts.length !== 3) return null;
  const [day, month, rawYear] = parts;
  if (!day || !month || !rawYear) return null;
  const year = rawYear < 100 ? 2000 + rawYear : rawYear > 2100 ? 2000 + (rawYear % 100) : rawYear;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}
