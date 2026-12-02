/**
 * The "same medicine" key of a shop's catalog: lower-cased name, strength and manufacturer, with extra spaces
 * collapsed. A blank strength or manufacturer counts as "none". The database keeps it unique per shop.
 */
export const buildMedicineDedupeKey = (parts: {
  name: string;
  strength?: string | null;
  manufacturer?: string | null;
}): string =>
  [parts.name, parts.strength ?? "", parts.manufacturer ?? ""]
    .map((value) => value.trim().replace(/\s+/g, " ").toLowerCase())
    .join("|");

/** The key a deleted medicine is renamed to, so the same medicine can be added again. */
export const buildDeletedMedicineKey = (dedupeKey: string, id: string): string =>
  `${dedupeKey}--deleted-${id.slice(-8)}`;
