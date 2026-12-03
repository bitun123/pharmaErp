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

export function makeDedupeKey(name?: string | null, strength?: string | null, manufacturer?: string | null): string {
  // Paracetamol + 650 + Mankind -> paracetamol|650|mankind
  // Ek hi Medicine dobara na ban jaye, isliye ye Key banate hai
  return `${(name ?? "").toLowerCase().trim()}|${(strength ?? "").toLowerCase().trim()}|${(manufacturer ?? "").toLowerCase().trim()}`;
}
