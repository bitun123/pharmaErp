// Gives meaning to the cells of one table row: quantity, pack size, batch, expiry and prices.
// Rule: never guess. A value that cannot be read, or looks wrong, is left empty and gets a review flag.
import { makeExpiryDate } from "../inventory/normalize.js";
import { packsToBaseUnits, parsePackSize, parseQty } from "../inventory/qty.js";
import type { ExtractedBillData } from "./extract-bill.js";
import { amountMatches } from "./validate-bill.js";
import { letters, type ColumnRole, type TableRow, type Token } from "./table-layout.js";

const LOW_CONFIDENCE = 0.85;
const MONEY_TOKEN = /^\d+(?:,\d{3})*(?:\.\d+)?$/;
const MONEY_TWO_DECIMALS = /^\d+(?:,\d{3})*\.\d{2}$/;
const PACK_HINT_IN_NAME = /\(\s*\d+\s*[.,]?\s*[A-Za-z]*\s*\)\s*$/;
const PIECE_UNIT = /^(?:NOS?|PCS?|PIECES?)\.?$/i;
const SERVICE_NAME = /codcharge|platfo\w*fee|delivery|handling|shipping|convenience|servicecharge|packingcharge|roundoff|coupon/;

export function cleanAsciiText(raw: string): string {
  return raw
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/^[*$.,:\-|\s]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

type Cells = TableRow["cells"];

function cellTokens(cells: Cells, role: ColumnRole): Token[] {
  return cells[role] ?? [];
}

function cellText(cells: Cells, role: ColumnRole): string {
  return cellTokens(cells, role)
    .map((t) => t.text)
    .join(" ")
    .trim();
}

/** The first number in a cell. Whether it is printed with two decimals is reported so the caller can flag it. */
function readMoney(token: Token | undefined): { value: number; wellFormed: boolean } | null {
  if (!token || !MONEY_TOKEN.test(token.text)) return null;
  const value = Number.parseFloat(token.text.replace(/,/g, ""));
  return Number.isFinite(value) ? { value, wellFormed: MONEY_TWO_DECIMALS.test(token.text) } : null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isLowConfidence(tokens: Token[]): boolean {
  return tokens.some((t) => t.confidence < LOW_CONFIDENCE);
}

export function isServiceRow(name: string, hsn: string): boolean {
  // HSN/SAC codes that start with 99 are services (delivery, platform fee), never medicines.
  return /^99\d{3,}/.test(hsn.replace(/\D/g, "")) || SERVICE_NAME.test(letters(name));
}

function readExpiry(cells: Cells, flags: Set<string>): { expiryRaw: string | null; expiryDate: Date | null } {
  const text = cellText(cells, "expiry");
  if (!text) {
    flags.add("EXPIRY_MISSING");
    return { expiryRaw: null, expiryDate: null };
  }
  const match = text.replace(/\s+/g, "").match(/^(\d{1,2})[\/-](\d{2}|\d{4})$/);
  const expiryRaw = match ? `${match[1].padStart(2, "0")}/${match[2].slice(-2)}` : text;
  const expiryDate = match ? makeExpiryDate(expiryRaw) : null;
  if (!expiryDate) flags.add("EXPIRY_INVALID");
  else if (expiryDate.getTime() < Date.now()) flags.add("EXPIRED");
  if (isLowConfidence(cellTokens(cells, "expiry"))) flags.add("EXPIRY_LOW_CONFIDENCE");
  return { expiryRaw, expiryDate };
}

type QtyResult = Pick<ExtractedBillData, "quantity" | "boxes" | "pieces" | "unitsPerPack" | "freeQty"> & {
  /** The number the bill multiplies by its rate: packs on a GST bill, pieces on a dot-matrix bill. */
  billedCount: number;
};

/**
 * Quantity is always returned in base units (owner decision):
 * - "32+4" or "32*4" (dot-matrix print): 32 pieces in 4 boxes. Stock is the first number, never multiplied.
 * - "4" with a pack size ("10 TAB", "(15 TAB)"): 4 packs of 10 = 40 base units.
 */
function readQuantity(cells: Cells, packSize: number | null, flags: Set<string>): QtyResult {
  const qtyText = cellText(cells, "qty").replace(/\s+/g, "");
  const unreadable: QtyResult = { billedCount: 0, quantity: 0, boxes: 0, pieces: 0, unitsPerPack: packSize ?? 1, freeQty: 0 };

  const plusOrStar = qtyText.match(/^(\d+)[+*](\d+)$/);
  if (plusOrStar) {
    const { pieces, boxes, perBox } = parseQty(`${plusOrStar[1]}*${plusOrStar[2]}`);
    if (pieces <= 0) {
      flags.add("QTY_UNREADABLE");
      return unreadable;
    }
    const unitsPerPack = boxes > 0 ? perBox : (packSize ?? 1);
    if (boxes > 0 && packSize !== null && packSize !== perBox) flags.add("PACK_MISMATCH");
    if (boxes === 0 && packSize === null) flags.add("PACK_SIZE_UNKNOWN");
    return { billedCount: pieces, quantity: pieces, boxes, pieces, unitsPerPack, freeQty: 0 };
  }

  if (/^\d+$/.test(qtyText)) {
    const packs = Number.parseInt(qtyText, 10);
    const unit = cellText(cells, "unit");
    const size = packSize ?? (PIECE_UNIT.test(unit) ? 1 : null);
    if (packs <= 0) {
      flags.add("QTY_UNREADABLE");
      return unreadable;
    }
    if (size === null) {
      flags.add("PACK_SIZE_UNKNOWN");
      return { billedCount: packs, quantity: packs, boxes: packs, pieces: packs, unitsPerPack: 1, freeQty: 0 };
    }
    const quantity = packsToBaseUnits(packs, size);
    if (quantity <= 0) {
      flags.add("QTY_UNREADABLE");
      return unreadable;
    }
    return { billedCount: packs, quantity, boxes: packs, pieces: quantity, unitsPerPack: size, freeQty: 0 };
  }

  flags.add("QTY_UNREADABLE");
  return unreadable;
}

/** Purchase price = net rate: the Net Rate column, else Rate after discount. */
function readPurchasePrice(
  cells: Cells,
  columns: Set<ColumnRole>,
  quantity: number,
  amount: number,
  flags: Set<string>,
): number {
  const money = (role: ColumnRole) => readMoney(cellTokens(cells, role)[0]);
  const netRate = money("netRate");
  const rate = money("rate");
  const used = netRate ?? rate;
  if (!used || used.value <= 0) {
    flags.add("PRICE_MISSING");
    return 0;
  }
  if (!used.wellFormed) flags.add("PRICE_FORMAT");
  if (isLowConfidence(cellTokens(cells, netRate ? "netRate" : "rate"))) flags.add("PRICE_LOW_CONFIDENCE");
  if (netRate) return netRate.value;

  const disc = money("disc");
  if (!disc || disc.value === 0) return rate!.value;

  // With a Taxable column (dot-matrix print) Disc is an amount taken off Total. Otherwise it is a percentage.
  if (columns.has("taxable")) {
    if (quantity <= 0 || amount <= 0) {
      flags.add("PRICE_UNVERIFIED");
      return rate!.value;
    }
    flags.add("PRICE_DISCOUNT_APPLIED");
    return round2((amount - disc.value) / quantity);
  }
  if (disc.value < 0 || disc.value >= 100) {
    flags.add("PRICE_UNVERIFIED");
    return rate!.value;
  }
  return round2(rate!.value * (1 - disc.value / 100));
}

/** Returns null only for a row with nothing readable at all. */
export function interpretRow(row: TableRow, columns: Set<ColumnRole>): ExtractedBillData | null {
  const { cells } = row;
  const flags = new Set<string>();

  const nameCell = cellText(cells, "name");
  const packHint = nameCell.match(PACK_HINT_IN_NAME);
  const rawName = cleanAsciiText(packHint ? nameCell.slice(0, packHint.index) : nameCell).slice(0, 150);
  const hsn = cellText(cells, "hsn");
  const amountToken = cellTokens(cells, "amount")[0];
  const amount = readMoney(amountToken);
  if (!rawName && !amount && !cellText(cells, "qty")) return null;

  if (amount && !amount.wellFormed) flags.add("AMOUNT_FORMAT");
  if (!amount) flags.add("AMOUNT_MISSING");
  if (isLowConfidence(cellTokens(cells, "amount"))) flags.add("AMOUNT_LOW_CONFIDENCE");
  const totalAmount = amount?.value ?? 0;

  if (isServiceRow(rawName, hsn)) {
    return {
      rawName: rawName || "SERVICE CHARGE",
      batchNumber: "",
      quantity: 0,
      boxes: 0,
      pieces: 0,
      unitsPerPack: 1,
      freeQty: 0,
      purchasePrice: 0,
      mrp: null,
      totalAmount,
      expiryRaw: null,
      expiryDate: null,
      kind: "NOT_MEDICINE",
      reviewFlags: [...flags],
    };
  }

  if (rawName.length < 3) flags.add("NAME_UNREADABLE");
  if (isLowConfidence(cellTokens(cells, "name"))) flags.add("NAME_LOW_CONFIDENCE");

  const packSize =
    parsePackSize(packHint?.[0]) ?? parsePackSize(cellText(cells, "pack")) ?? parsePackSize(cellText(cells, "unit"));
  const { billedCount, ...qty } = readQuantity(cells, packSize, flags);
  if (isLowConfidence(cellTokens(cells, "qty"))) flags.add("QTY_LOW_CONFIDENCE");

  const batchNumber = cellText(cells, "batch").toUpperCase().replace(/[^A-Z0-9/-]/g, "").slice(0, 40);
  if (!batchNumber) flags.add("BATCH_MISSING");
  else if (isLowConfidence(cellTokens(cells, "batch"))) flags.add("BATCH_LOW_CONFIDENCE");

  const { expiryRaw, expiryDate } = readExpiry(cells, flags);

  // A bill can print an old and a new MRP in one cell, one under the other. The lower line is the current MRP.
  const mrpTokens = cellTokens(cells, "mrp");
  const mrp = readMoney(mrpTokens[mrpTokens.length - 1]);
  if (!mrp) flags.add("MRP_MISSING");
  else if (!mrp.wellFormed) flags.add("MRP_FORMAT");
  if (isLowConfidence(mrpTokens)) flags.add("MRP_LOW_CONFIDENCE");

  const purchasePrice = readPurchasePrice(cells, columns, qty.pieces, totalAmount, flags);

  const printedRates = (["rate", "netRate"] as const)
    .map((role) => readMoney(cellTokens(cells, role)[0])?.value)
    .filter((value): value is number => value !== undefined && value > 0);
  if (amount && billedCount > 0 && printedRates.length > 0 && !amountMatches(totalAmount, billedCount, printedRates)) {
    flags.add("AMOUNT_MISMATCH");
  }
  if (mrp && printedRates.some((rate) => rate > mrp.value)) flags.add("RATE_ABOVE_MRP");

  return {
    rawName: rawName || "UNREADABLE ITEM",
    batchNumber,
    ...qty,
    purchasePrice,
    mrp: mrp?.value ?? null,
    totalAmount,
    expiryRaw,
    expiryDate,
    kind: "MEDICINE",
    reviewFlags: [...flags],
  };
}
