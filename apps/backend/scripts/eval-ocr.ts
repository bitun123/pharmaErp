// Accuracy report for bill extraction. For every *.expected.json in tests/fixtures/bills
// (or the folder given as the first argument) it runs the real extractor on the matching
// image and compares the result field by field. It never connects to the database.
// Run from apps/backend:
//   npx tsx scripts/eval-ocr.ts
//   npx tsx scripts/eval-ocr.ts path/to/other/fixtures
// An expected value of null means "not verified yet": the field is skipped and listed at the end.
// Each field is reported as one of: correct, flagged (wrong but the row carries reviewFlags),
// wrong (wrong with NO flag = a silent error), or missing (the whole row was not extracted).
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractBillResultFromImage, type ExtractedBillData } from "../src/utils/ocr/extract-bill.js";
import { makeNormalizedBatch, makeNormalizedName } from "../src/utils/inventory/normalize.js";

type ExpectedItem = {
  kind: "MEDICINE" | "NOT_MEDICINE";
  name: string | null;
  batchNumber: string | null;
  expiryRaw: string | null;
  quantity: number | null;
  unitsPerPack: number | null;
  mrp: number | null;
  purchasePrice: number | null;
  totalAmount: number; // also the key used to pair an expected row with an extracted row
};

type ExpectedBill = {
  image: string;
  header: {
    vendorContains: string | null;
    gstin: string | null;
    invoiceNumber: string | null;
    invoiceDate: string | null;
    totalAmount: number | null;
  };
  items: ExpectedItem[];
  ownerToVerify?: string[];
};

// The extractor does not set reviewFlags yet. The report already understands it, so it keeps working
// once the validation phase adds flags.
type ExtractedRow = ExtractedBillData & { reviewFlags?: string[] };

type Tally = { correct: number; flagged: number; wrong: number; missing: number; skipped: number };
const newTally = (): Tally => ({ correct: 0, flagged: 0, wrong: 0, missing: 0, skipped: 0 });

const MONEY_TOLERANCE = 0.005;
const PAIR_TOLERANCE = 0.011;

const sameMoney = (a: number, b: number) => Math.abs(a - b) <= MONEY_TOLERANCE;

const normalizeExpiry = (raw: string | null | undefined): string => {
  const match = (raw ?? "").trim().match(/^(\d{1,2})\s*\/\s*(\d{2})$/);
  return match ? `${match[1].padStart(2, "0")}/${match[2]}` : (raw ?? "").trim();
};

const show = (value: unknown): string => (value === null || value === undefined || value === "" ? "(empty)" : String(value));

/**
 * Same number of rows: pair them in printed order (a misread amount must not break the pairing).
 * Otherwise pair each expected row with the unused extracted row that has the same amount, else the same expiry.
 */
function pairRows(expected: ExpectedItem[], extracted: ExtractedRow[]): Array<ExtractedRow | null> {
  if (expected.length === extracted.length) return [...extracted];
  const used = new Set<number>();
  return expected.map((exp) => {
    let index = extracted.findIndex(
      (row, i) => !used.has(i) && Math.abs(row.totalAmount - exp.totalAmount) <= PAIR_TOLERANCE,
    );
    if (index === -1 && exp.expiryRaw) {
      index = extracted.findIndex((row, i) => !used.has(i) && normalizeExpiry(row.expiryRaw) === normalizeExpiry(exp.expiryRaw));
    }
    if (index === -1) return null;
    used.add(index);
    return extracted[index];
  });
}

async function evaluateBill(expectedPath: string, tally: Tally, toVerify: string[]) {
  const expected = JSON.parse(fs.readFileSync(expectedPath, "utf8")) as ExpectedBill;
  const imagePath = path.join(path.dirname(expectedPath), expected.image);
  console.log(`\n=== ${expected.image}`);

  if (!fs.existsSync(imagePath)) {
    console.log("  SKIPPED: image not found. Bill photos are git-ignored, copy them next to the .expected.json file.");
    return;
  }

  const startedAt = Date.now();
  let result;
  try {
    result = await extractBillResultFromImage(imagePath);
  } catch (error) {
    console.log(`  EXTRACTION FAILED: ${(error as Error).message}`);
    tally.missing += expected.items.length;
    return;
  }
  console.log(`  extracted ${result.items.length} row(s) for ${expected.items.length} expected, ${Date.now() - startedAt} ms`);

  const record = (label: string, outcome: keyof Tally, detail?: string) => {
    tally[outcome]++;
    if (outcome !== "correct" && outcome !== "skipped") console.log(`  ${outcome.toUpperCase().padEnd(8)} ${label}${detail ? `: ${detail}` : ""}`);
  };

  // Compares one field. `flagged` is true when the extracted row already carries a review flag.
  const check = <T extends string | number>(label: string, want: T | null, got: T | null | undefined, same: (a: T, b: T) => boolean, flagged = false) => {
    if (want === null) return record(label, "skipped");
    if (got !== null && got !== undefined && same(want, got)) return record(label, "correct");
    record(label, flagged ? "flagged" : "wrong", `expected ${show(want)}, got ${show(got)}`);
  };

  // Header
  const h = expected.header;
  const headerFlags = result.headerFlags ?? [];
  const headerFlagged = (prefix: string) => headerFlags.some((flag) => flag.startsWith(prefix));
  check("header.vendor", h.vendorContains, result.detectedVendorName, (want, got) =>
    makeNormalizedName(got).includes(makeNormalizedName(want)), headerFlagged("VENDOR"),
  );
  check("header.gstin", h.gstin, result.detectedGstin, (a, b) => a.toUpperCase() === b.toUpperCase(), headerFlagged("GSTIN"));
  check("header.invoiceNumber", h.invoiceNumber, result.detectedInvoiceNumber, (a, b) => makeNormalizedName(a) === makeNormalizedName(b), headerFlagged("INVOICE_NUMBER"));
  check("header.invoiceDate", h.invoiceDate, result.detectedInvoiceDate?.toISOString().slice(0, 10), (a, b) => a === b, headerFlagged("INVOICE_DATE"));
  check("header.totalAmount", h.totalAmount, result.detectedTotalAmount, sameMoney, headerFlagged("TOTAL"));

  // Rows
  const paired = pairRows(expected.items, result.items);
  expected.items.forEach((exp, i) => {
    const row = paired[i];
    const label = `row ${i + 1} ${exp.name ?? `(amount ${exp.totalAmount})`}`;
    if (!row) {
      record(label, "missing", "row not extracted");
      return;
    }
    const flagged = (row.reviewFlags?.length ?? 0) > 0;
    check(`${label} / name`, exp.name, row.rawName, (a, b) => makeNormalizedName(a) === makeNormalizedName(b), flagged);
    check(`${label} / batch`, exp.batchNumber, row.batchNumber, (a, b) => makeNormalizedBatch(a) === makeNormalizedBatch(b), flagged);
    check(`${label} / expiry`, exp.expiryRaw === null ? null : normalizeExpiry(exp.expiryRaw), normalizeExpiry(row.expiryRaw), (a, b) => a === b, flagged);
    check(`${label} / quantity`, exp.quantity, row.quantity, (a, b) => a === b, flagged);
    check(`${label} / unitsPerPack`, exp.unitsPerPack, row.unitsPerPack, (a, b) => a === b, flagged);
    check(`${label} / mrp`, exp.mrp, row.mrp, sameMoney, flagged);
    check(`${label} / purchasePrice`, exp.purchasePrice, row.purchasePrice, sameMoney, flagged);
    check(`${label} / amount`, exp.totalAmount, row.totalAmount, sameMoney, flagged);
  });

  // Rows the extractor produced that no expected row accounts for (noise rows).
  const extraRows = result.items.length - paired.filter(Boolean).length;
  if (extraRows > 0) console.log(`  EXTRA    ${extraRows} extracted row(s) match no expected row`);

  for (const note of expected.ownerToVerify ?? []) toVerify.push(`${expected.image}: ${note}`);
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const folder = path.resolve(process.argv[2] ?? path.join(here, "..", "tests", "fixtures", "bills"));
  const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => f.endsWith(".expected.json")).sort() : [];
  if (files.length === 0) {
    console.error(`No *.expected.json files found in ${folder}`);
    process.exit(1);
  }

  const tally = newTally();
  const toVerify: string[] = [];
  for (const file of files) await evaluateBill(path.join(folder, file), tally, toVerify);

  const checked = tally.correct + tally.flagged + tally.wrong + tally.missing;
  const pct = (n: number) => (checked === 0 ? "n/a" : `${((n / checked) * 100).toFixed(1)}%`);
  console.log("\n=== SUMMARY");
  console.log(`  fields checked          ${checked} (skipped, not verified yet: ${tally.skipped})`);
  console.log(`  correct                 ${tally.correct} (${pct(tally.correct)})`);
  console.log(`  wrong but flagged       ${tally.flagged} (${pct(tally.flagged)})`);
  console.log(`  WRONG, NO FLAG (silent) ${tally.wrong} (${pct(tally.wrong)})   <- must reach 0`);
  console.log(`  row missing             ${tally.missing} (${pct(tally.missing)})`);

  if (toVerify.length > 0) {
    console.log("\n=== OWNER TO VERIFY (expected values that rest on a decision or a hard-to-read photo)");
    for (const note of toVerify) console.log(`  - ${note}`);
  }
}

await main();
process.exit(0);
