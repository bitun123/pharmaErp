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
