// GSTIN check character and OCR repair. Pure functions, no database.
//
// A GSTIN has 15 characters: state (2 digits), PAN (5 letters, 4 digits, 1 letter), entity (1-9 or A-Z),
// the letter Z, and a check character computed from the first 14. OCR often swaps look-alike characters
// (B/R, V/Y, 0/O, 5/S ...). The check character tells us when a read is wrong.
//
// IMPORTANT: a checksum matches a random wrong string about 1 time in 36. So a repair is only fully trusted
// when it equals a GSTIN the shop already knows ("repaired-known"). Without that it is a suggestion
// ("repaired") and the caller MUST flag it for the reviewer. Never save it silently.

const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const STRUCTURE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// Characters OCR commonly mixes up. A repair may only swap a character for one in its own group.
const CONFUSABLE_GROUPS = ["0OQD", "1IL", "2Z", "5S", "6G", "8BR", "UVY", "MN"];
const CONFUSABLE = new Map<string, string[]>();
for (const group of CONFUSABLE_GROUPS) {
  for (const char of group) CONFUSABLE.set(char, [...group].filter((other) => other !== char));
}

// Without a known GSTIN to confirm it, only a repair this close is offered (and it is still only a suggestion).
const DEFAULT_MAX_SUBSTITUTIONS = 2;
// With the shop's known GSTINs a repair can be confirmed by an exact match, so a deeper search is safe.
const DEFAULT_KNOWN_MAX_SUBSTITUTIONS = 4;

export type GstinStatus = "valid" | "repaired-known" | "repaired" | "invalid";
export type GstinResult = { value: string | null; status: GstinStatus };

/** The check character for the first 14 characters of a GSTIN, or null if they are not letters and digits. */
export function gstinCheckChar(first14: string): string | null {
  if (first14.length !== 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARSET.indexOf(first14[i]);
    if (value < 0) return null;
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36];
}

/** True when the text has the GSTIN structure and a correct check character. */
export function isValidGstin(value: string): boolean {
  return STRUCTURE.test(value) && gstinCheckChar(value.slice(0, 14)) === value[14];
}

const cleanGstin = (raw?: string | null): string => (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * Checks an OCR-read GSTIN and tries to repair it using look-alike characters.
 * - "valid": already correct.
 * - "repaired-known": the only repair (up to `knownMaxSubstitutions` swaps) that equals one of `known`
 *   (the shop's vendor GSTINs). Safe to use.
 * - "repaired": the only closest repair (up to `maxSubstitutions` swaps). A suggestion: flag it for review.
 * - "invalid": wrong length, no repair, or more than one equally close repair (value is null).
 */
export function repairGstin(
  raw: string | null | undefined,
  options: { known?: readonly string[]; maxSubstitutions?: number; knownMaxSubstitutions?: number } = {},
): GstinResult {
  const cleaned = cleanGstin(raw);
  if (cleaned.length !== 15) return { value: null, status: "invalid" };
  if (isValidGstin(cleaned)) return { value: cleaned, status: "valid" };

  const maxSubstitutions = options.maxSubstitutions ?? DEFAULT_MAX_SUBSTITUTIONS;
  const hasKnown = (options.known?.length ?? 0) > 0;
  const searchLimit = hasKnown
    ? Math.max(maxSubstitutions, options.knownMaxSubstitutions ?? DEFAULT_KNOWN_MAX_SUBSTITUTIONS)
    : maxSubstitutions;

  // Every way to swap up to `searchLimit` of the first 14 characters for a look-alike.
  let variants: Array<{ chars: string[]; count: number }> = [{ chars: [...cleaned.slice(0, 14)], count: 0 }];
  for (let position = 0; position < 14; position++) {
    const swaps = CONFUSABLE.get(cleaned[position]) ?? [];
    const extra = variants
      .filter((variant) => variant.count < searchLimit)
      .flatMap((variant) =>
        swaps.map((swap) => {
          const chars = [...variant.chars];
          chars[position] = swap;
          return { chars, count: variant.count + 1 };
        }),
      );
    variants = variants.concat(extra);
  }

  // The 15th character is always recomputed from the first 14. Changing it also counts as one substitution.
  const candidates = new Map<string, number>(); // GSTIN -> substitutions
  for (const variant of variants) {
    const first14 = variant.chars.join("");
    const check = gstinCheckChar(first14);
    if (check === null) continue;
    const candidate = first14 + check;
    const substitutions = variant.count + (check === cleaned[14] ? 0 : 1);
    if (substitutions === 0 || substitutions > searchLimit || !STRUCTURE.test(candidate)) continue;
    const best = candidates.get(candidate);
    if (best === undefined || substitutions < best) candidates.set(candidate, substitutions);
  }

  const knownSet = new Set((options.known ?? []).map(cleanGstin));
  const knownHits = [...candidates.keys()].filter((candidate) => knownSet.has(candidate));
  if (knownHits.length === 1) return { value: knownHits[0], status: "repaired-known" };

  // Not confirmed by a known GSTIN: only offer a close repair, and only when it is the single closest one.
  const close = [...candidates.entries()].filter(([, count]) => count <= maxSubstitutions);
  if (close.length > 0) {
    const fewest = Math.min(...close.map(([, count]) => count));
    const closest = close.filter(([, count]) => count === fewest).map(([candidate]) => candidate);
    if (closest.length === 1) return { value: closest[0], status: "repaired" };
  }

  return { value: null, status: "invalid" };
}

// A read can pass the check character by chance (1 in 36), so a known vendor is the only real confirmation.
const MAX_KNOWN_DIFFERENCES = 4;

/**
 * The one saved-vendor GSTIN that this read matches: every differing character must be a look-alike pair
 * (B/R, V/Y, 0/O ...) and at most 4 may differ. Returns null when none or more than one qualifies.
 */
export function matchKnownGstin(raw: string | null | undefined, known: Array<string | null | undefined>): string | null {
  const read = cleanGstin(raw);
  if (read.length !== 15) return null;
  const hits = new Set<string>();
  for (const candidate of known.map(cleanGstin)) {
    if (candidate.length !== 15) continue;
    let differences = 0;
    let allLookAlikes = true;
    for (let i = 0; i < 15 && allLookAlikes; i++) {
      if (read[i] === candidate[i]) continue;
      differences++;
      allLookAlikes = CONFUSABLE.get(read[i])?.includes(candidate[i]) ?? false;
    }
    if (allLookAlikes && differences <= MAX_KNOWN_DIFFERENCES) hits.add(candidate);
  }
  return hits.size === 1 ? [...hits][0] : null;
}
