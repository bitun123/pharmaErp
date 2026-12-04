// apps/backend/src/utils/inventory/qty.ts - Backend me

export function parseQty(qtyText: string) {
  // 32*4 => pieces 32, boxes 4, perBox 8
  // 20*2 => pieces 20, boxes 2, perBox 10
  // 9*1 => pieces 9, boxes 1, perBox 9
  const [piecesStr = "", boxesStr = ""] = (qtyText ?? "").split("*").map((s) => s.trim());
  const rawPieces = Number.parseInt(piecesStr, 10);
  const rawBoxes = Number.parseInt(boxesStr, 10);

  const pieces = Number.isFinite(rawPieces) && rawPieces > 0 ? rawPieces : 0;
  const boxes = Number.isFinite(rawBoxes) && rawBoxes > 0 ? rawBoxes : 0;

  // perBox = Pieces / Boxes, 32/4 = 8 (minimum 1 when pieces > 0)
  const perBox = boxes > 0 ? Math.max(1, Math.floor(pieces / boxes)) : pieces;

  return { pieces, boxes, perBox };
}

const MAX_UNITS_PER_PACK = 1000; // same ceiling the API validates for unitsPerPack

export function packsToBaseUnits(packs: number, unitsPerPack: number): number {
  // 2 strips of 15 tablets => 30 tablets. Stock is always stored in base units.
  // Returns 0 when either number is not a positive whole number, so a bad read can never add stock.
  if (!Number.isInteger(packs) || packs <= 0) return 0;
  if (!Number.isInteger(unitsPerPack) || unitsPerPack <= 0 || unitsPerPack > MAX_UNITS_PER_PACK) return 0;
  return packs * unitsPerPack;
}

// "(15 TAB)", "(15.TAB)", "10 TAB", "10CAP", "10S", "15T", "1*10S" => the pack size (15, 15, 10, 10, 10, 15, 10).
// A bare number ("10", "1", "0") and liquid sizes ("100ML") are NOT a pack size: they return null.
const PACK_SIZE_REGEX = /(?:^|[^\d.])(?:\d+\s*\*\s*)?(\d{1,4})\s*[.,]?\s*(?:TABLETS?|TABS?|CAPSULES?|CAPS?|[TCS])(?![A-Z])/i;

export function parsePackSize(text?: string | null): number | null {
  const match = (text ?? "").match(PACK_SIZE_REGEX);
  if (!match) return null;
  const size = Number.parseInt(match[1], 10);
  return Number.isInteger(size) && size > 0 && size <= MAX_UNITS_PER_PACK ? size : null;
}
