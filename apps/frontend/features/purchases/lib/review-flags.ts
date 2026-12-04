/** Why a scanned row needs a person to check it. The backend sends short codes; this turns them into plain words. */
const REVIEW_FLAG_TEXT: Record<string, string> = {
  LAYOUT_NOT_RECOGNISED: "The bill table was not recognised. Check every value.",
  PAGE_LOW_CONFIDENCE: "The photo was hard to read. Check every value.",
  NAME_UNREADABLE: "Medicine name could not be read.",
  NAME_LOW_CONFIDENCE: "Medicine name may be misread.",
  QTY_UNREADABLE: "Quantity could not be read.",
  QTY_LOW_CONFIDENCE: "Quantity may be misread.",
  PACK_SIZE_UNKNOWN: "Pack size not found. The quantity may be in packs, not units.",
  PACK_MISMATCH: "Pack size differs from the Packing column on the bill.",
  BATCH_MISSING: "Batch number could not be read.",
  BATCH_LOW_CONFIDENCE: "Batch number may be misread.",
  EXPIRY_MISSING: "Expiry date could not be read.",
  EXPIRY_INVALID: "Expiry date is not a valid month/year.",
  EXPIRY_LOW_CONFIDENCE: "Expiry date may be misread.",
  EXPIRED: "Expiry date looked already past when scanned.",
  MRP_MISSING: "MRP could not be read.",
  MRP_FORMAT: "MRP is not printed with two decimals, so it may be misread.",
  MRP_LOW_CONFIDENCE: "MRP may be misread.",
  PRICE_MISSING: "Rate could not be read.",
  PRICE_FORMAT: "Rate is not printed with two decimals, so it may be misread.",
  PRICE_LOW_CONFIDENCE: "Rate may be misread.",
  PRICE_UNVERIFIED: "Rate could not be checked against the discount.",
  PRICE_DISCOUNT_APPLIED: "Rate was worked out from the discount. Check it.",
  AMOUNT_MISSING: "Line amount could not be read.",
  AMOUNT_FORMAT: "Line amount is not printed with two decimals, so it may be misread.",
  AMOUNT_LOW_CONFIDENCE: "Line amount may be misread.",
  AMOUNT_MISMATCH: "Line amount does not match quantity x rate.",
  RATE_ABOVE_MRP: "Rate is higher than the MRP.",
};

const UNKNOWN_FLAG_TEXT = "Check this row against the bill.";

export const reviewFlagText = (flag: string): string => REVIEW_FLAG_TEXT[flag] ?? UNKNOWN_FLAG_TEXT;

/**
 * True when the expiry date (yyyy-mm-dd) is already past. Same rule as the backend: the date is read as UTC midnight
 * and compared with now, so both sides always agree. A blank or invalid date is not "expired" (it has its own error).
 */
export function isExpiredDate(expiryDate: string, now: number = Date.now()): boolean {
  if (!expiryDate) return false;
  const time = new Date(`${expiryDate}T00:00:00Z`).getTime();
  return Number.isFinite(time) && time < now;
}

type ReviewRow = { reviewFlags: string[]; expiryDate: string };

/** A flagged or expired row must be confirmed by the reviewer before it can add stock (the backend refuses otherwise). */
export function needsConfirmation(row: ReviewRow, now: number = Date.now()): boolean {
  return row.reviewFlags.length > 0 || isExpiredDate(row.expiryDate, now);
}

/** The reasons to show for one row, without repeats. A past expiry typed in by the reviewer counts as well. */
export function reviewReasons(row: ReviewRow, now: number = Date.now()): string[] {
  const reasons = new Set(row.reviewFlags.map(reviewFlagText));
  if (isExpiredDate(row.expiryDate, now) && !row.reviewFlags.includes("EXPIRED")) {
    reasons.add("This medicine is already expired.");
  }
  return [...reasons];
}
