// Cross-checks of extracted values. A check that fails adds a review flag; it never changes a value.
import { isValidGstin } from "./gstin.js";
import type { ExtractedBillData, ExtractedBillResult } from "./extract-bill.js";

const PAGE_CONFIDENT = 0.9;
const GST_RATES = [0, 0.05, 0.12, 0.18, 0.28];
const AMOUNT_TOLERANCE = 0.1; // rupees: bills round each line
const TOTAL_TOLERANCE = 0.05; // sum of rows vs invoice total (tax, discount and rounding sit in between)

/**
 * Does the printed line amount fit "count x rate" for any rate printed on the row, with or without GST?
 * Bills differ: Ananda prints count x rate, Sastasundar prints count x net rate + GST.
 */
export function amountMatches(amount: number, count: number, rates: number[]): boolean {
  if (amount <= 0 || count <= 0) return false;
  return rates.some((rate) =>
    GST_RATES.some((gst) => Math.abs(count * rate * (1 + gst) - amount) <= Math.max(AMOUNT_TOLERANCE, amount * 0.001)),
  );
}

/** A whole page read with low confidence cannot be trusted field by field: every row needs a person. */
export function flagLowConfidencePage(items: ExtractedBillData[], pageConfidence: number): ExtractedBillData[] {
  if (pageConfidence >= PAGE_CONFIDENT) return items;
  return items.map((item) => ({ ...item, reviewFlags: [...new Set([...(item.reviewFlags ?? []), "PAGE_LOW_CONFIDENCE"])] }));
}

// Words that mix letters and digits ("Sla41", "Btune") are OCR noise in a business name.
const NOISY_NAME_WORD = /[A-Za-z]\d|\d[A-Za-z]/;

export function checkHeader(result: ExtractedBillResult): string[] {
  const flags: string[] = [];

  if (!result.detectedGstin) flags.push("GSTIN_MISSING");
  else if (!isValidGstin(result.detectedGstin)) flags.push("GSTIN_INVALID");
  // A misread can still pass the check character (1 in 36). Only a match with a saved vendor confirms it.
  else flags.push("GSTIN_UNCONFIRMED");

  const name = result.detectedVendorName ?? "";
  if (!name) flags.push("VENDOR_MISSING");
  else if (name.length > 60 || name.split(/\s+/).some((word) => NOISY_NAME_WORD.test(word))) flags.push("VENDOR_NAME_UNCERTAIN");

  if (!result.detectedInvoiceNumber) flags.push("INVOICE_NUMBER_MISSING");
  if (!result.detectedInvoiceDate) flags.push("INVOICE_DATE_MISSING");

  const rowsTotal = result.items.reduce((sum, item) => sum + item.totalAmount, 0);
  if (result.detectedTotalAmount <= 0) flags.push("TOTAL_MISSING");
  else if (rowsTotal > 0 && Math.abs(rowsTotal - result.detectedTotalAmount) / result.detectedTotalAmount > TOTAL_TOLERANCE) {
    flags.push("TOTAL_MISMATCH");
  }
  return flags;
}
