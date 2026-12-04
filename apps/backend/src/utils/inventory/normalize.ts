// apps/backend/src/utils/inventory/normalize.ts - Backend me

export function makeNormalizedBatch(batchNumber?: string | null): string {
  // SL60105 -> SL60105, sl-60105 -> SL60105, empty -> NO-BATCH
  // Batch ko saaf karke compare karne ke liye, taaki SL60105 aur sl60105 ek hi lage
  if (!batchNumber) return "NO-BATCH";
  const cleaned = batchNumber.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return cleaned || "NO-BATCH";
}

export function makeNormalizedName(name?: string | null): string {
  // OLI COLD NASAL INHALER -> OLICOLDNASALINHALER
  // Naam ko saaf karke compare karne ke liye, taaki Space aur Chhota Bada ka farak na pade
  if (!name) return "";
  return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function makeExpiryDate(expiryRaw?: string | null): Date | null {
  // 01/29 => 31 Jan 2029, 6-28 => 30 Jun 2028, 12/2027 => 31 Dec 2027 (always the last day of the month, UTC)
  // Returns null when the text is not a month/year (month 1-12, year 2000-2100). One parser for every module.
  if (!expiryRaw) return null;
  const match = expiryRaw.trim().match(/^(\d{1,2})\s*[\/-]\s*(\d{2,4})$/);
  if (!match) return null;
  const month = Number(match[1]);
  const rawYear = Number(match[2]);
  const fullYear = rawYear < 100 ? 2000 + rawYear : rawYear;
  if (month < 1 || month > 12 || fullYear < 2000 || fullYear > 2100) return null;
  return new Date(Date.UTC(fullYear, month, 0));
}

export function makeDedupeKey(name?: string | null, strength?: string | null, manufacturer?: string | null): string {
  // Paracetamol + 650 + Mankind -> paracetamol|650|mankind
  // Ek hi Medicine dobara na ban jaye, isliye ye Key banate hai
  return `${(name ?? "").toLowerCase().trim()}|${(strength ?? "").toLowerCase().trim()}|${(manufacturer ?? "").toLowerCase().trim()}`;
}
