// Matches what was read from a bill to the shop's saved vendors and medicines. Pure functions, no database.
// Rule: when more than one record fits, match nothing. A wrong match is worse than no match.
import { makeNormalizedName } from "../inventory/normalize.js";
import { matchKnownGstin } from "../ocr/gstin.js";

export type VendorRecord = { id: string; normalizedName: string; gstin: string | null; phone: string | null };
export type MedicineRecord = { id: string; name: string; strength: string | null; brandName: string | null };

export type VendorMatchInput = {
  gstin: string | null;
  phones: string[];
  vendorName: string | null;
  headerLines: string[];
  rawText: string;
};

const MIN_NAME_LENGTH = 5; // shorter names ("AB", "SAI") appear inside unrelated text
const FORM_WORDS = /(?:TABLETS?|TABS?|CAPSULES?|CAPS?|SYRUP|SYP|INJECTION|INJ)$/;

function onlyOne<T>(items: T[]): T | null {
  return items.length === 1 ? items[0] : null;
}

/** The vendor name on the bill is the first header line that is not the shop's own name (the shop is the buyer). */
export function pickVendorName(detected: string | null, headerLines: string[], shopName: string | null): string | null {
  const shop = makeNormalizedName(shopName);
  const isBuyer = (line: string) => shop.length >= MIN_NAME_LENGTH && makeNormalizedName(line).includes(shop);
  if (detected && !isBuyer(detected)) return detected;
  return headerLines.find((line) => /[A-Za-z]{3,}/.test(line) && !isBuyer(line) && line !== detected) ?? null;
}

/** GSTIN, then phone, then name. Each step must point at exactly one vendor. */
export function matchVendor(input: VendorMatchInput, vendors: VendorRecord[], shopName: string | null): string | null {
  const fullText = makeNormalizedName(input.rawText);

  const withGstin = vendors.filter((v) => v.gstin);
  const knownGstin = matchKnownGstin(input.gstin, withGstin.map((v) => v.gstin));
  const byGstin = knownGstin
    ? withGstin.filter((v) => makeNormalizedName(v.gstin) === knownGstin)
    : withGstin.filter((v) => makeNormalizedName(v.gstin).length === 15 && fullText.includes(makeNormalizedName(v.gstin)));
  const gstinHit = onlyOne(byGstin);
  if (gstinHit) return gstinHit.id;

  const byPhone = vendors.filter((v) => {
    const digits = (v.phone ?? "").replace(/\D/g, "").slice(-10);
    return digits.length === 10 && input.phones.includes(digits);
  });
  const phoneHit = onlyOne(byPhone);
  if (phoneHit) return phoneHit.id;

  const name = makeNormalizedName(pickVendorName(input.vendorName, input.headerLines, shopName));
  if (!name) return null;
  const exact = onlyOne(vendors.filter((v) => v.normalizedName === name));
  if (exact) return exact.id;
  const header = makeNormalizedName(input.headerLines.join(" "));
  const inside = vendors.filter(
    (v) => v.normalizedName.length >= MIN_NAME_LENGTH && (name.includes(v.normalizedName) || header.includes(v.normalizedName)),
  );
  return onlyOne(inside)?.id ?? null;
}

/** "PANRIL40MGTAB" and "PANRIL40MG" are the same medicine: also compare without the dosage-form word. */
export function nameKeys(name: string | null | undefined): string[] {
  const key = makeNormalizedName(name);
  if (!key) return [];
  const withoutForm = key.replace(FORM_WORDS, "");
  return withoutForm && withoutForm !== key ? [key, withoutForm] : [key];
}

export type MedicineMatch = { medicineId: string | null; confidence: number };

/**
 * Exact name (or name + strength, or brand) first, then the vendor's saved aliases.
 * Several medicines fitting = no match, so the reviewer picks.
 */
export function matchMedicine(billName: string, catalogue: MedicineRecord[], aliasMedicineIds: string[]): MedicineMatch {
  const wanted = new Set(nameKeys(billName));
  if (wanted.size === 0) return { medicineId: null, confidence: 0 };

  const byName = new Set(
    catalogue
      .filter((m) =>
        [m.name, `${m.name} ${m.strength ?? ""}`, m.brandName].some((candidate) => nameKeys(candidate).some((k) => wanted.has(k))),
      )
      .map((m) => m.id),
  );
  if (byName.size === 1) return { medicineId: [...byName][0], confidence: 1 };
  if (byName.size > 1) return { medicineId: null, confidence: 0 };

  const byAlias = new Set(aliasMedicineIds);
  return byAlias.size === 1 ? { medicineId: [...byAlias][0], confidence: 0.9 } : { medicineId: null, confidence: 0 };
}
