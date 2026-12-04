// The approve gate: a row that was flagged at scan time, or that is already expired, needs an explicit
// "confirmed" from the reviewer before it can add stock. Pure function, no database.

export type DraftRow = { id: string; name: string; status: string; reviewFlags: string[] };
export type ApproveRow = { draftItemId?: string; name: string; expiryDate: Date; confirmed?: boolean };

export type GateResult = {
  /** draftItemIds that are not rows of this invoice. */
  unknownDraftIds: string[];
  /** Names of rows that still need the reviewer to confirm them. */
  needConfirmation: string[];
  /** Fee rows (COD, platform, delivery): never stock. */
  notMedicineDraftIds: Set<string>;
};

export function checkApproveGate(drafts: DraftRow[], items: ApproveRow[], now: Date): GateResult {
  const draftById = new Map(drafts.map((draft) => [draft.id, draft]));
  const unknownDraftIds: string[] = [];
  const needConfirmation: string[] = [];
  const notMedicineDraftIds = new Set(drafts.filter((d) => d.status === "NOT_MEDICINE").map((d) => d.id));

  for (const item of items) {
    const draft = item.draftItemId ? draftById.get(item.draftItemId) : undefined;
    if (item.draftItemId && !draft) {
      unknownDraftIds.push(item.draftItemId);
      continue;
    }
    if (draft && notMedicineDraftIds.has(draft.id)) continue;

    const isFlagged = (draft?.reviewFlags.length ?? 0) > 0;
    const isExpired = item.expiryDate.getTime() < now.getTime();
    if ((isFlagged || isExpired) && !item.confirmed) needConfirmation.push(item.name);
  }
  return { unknownDraftIds, needConfirmation, notMedicineDraftIds };
}
