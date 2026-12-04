"use client";

import * as React from "react";
import { useWatch, type Control } from "react-hook-form";
import { CheckCircle2, Circle } from "lucide-react";
import type { PurchaseFormValues } from "../lib/purchase-form";
import { needsConfirmation } from "../lib/review-flags";

// These two components read the form themselves (useWatch), so typing in an item row re-renders only them and
// never the whole review page.

function useRowCounts(control: Control<PurchaseFormValues>) {
  const items = useWatch({ control, name: "items" }) ?? [];
  const flagged = items.filter((item) => needsConfirmation(item)).length;
  const toConfirm = items.filter((item) => needsConfirmation(item) && !item.confirmed).length;
  return { total: items.length, flagged, toConfirm };
}

/** "N rows still to confirm", shown under the Approve button. Nothing when every row is confirmed. */
export function RowsToConfirmNote({ control }: { control: Control<PurchaseFormValues> }) {
  const { toConfirm } = useRowCounts(control);
  if (toConfirm === 0) return null;
  return (
    <p role="status" className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
      {toConfirm} {toConfirm === 1 ? "row" : "rows"} still to confirm
    </p>
  );
}

function Chip({ done, label }: { done: boolean; label: string }) {
  return (
    <li
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
        done ? "border-green-500/40 text-green-700 dark:text-green-400" : "text-muted-foreground"
      }`}
    >
      {done ? <CheckCircle2 className="size-3" aria-label="Done" /> : <Circle className="size-3" aria-label="To do" />}
      {label}
    </li>
  );
}

/** After the bill is read: one compact strip with what was found and what is left. Details open on request. */
export function ReviewChecklist({
  control,
  feeCount,
  canApprove,
}: {
  control: Control<PurchaseFormValues>;
  /** Fee rows (COD, platform, delivery) on the bill. They are not added to stock. */
  feeCount: number;
  canApprove: boolean;
}) {
  const { total, flagged, toConfirm } = useRowCounts(control);
  const [vendorId, invoiceNumber, invoiceDate] = useWatch({ control, name: ["vendorId", "invoiceNumber", "invoiceDate"] });
  const [open, setOpen] = React.useState(false);

  const vendorDone = Boolean(vendorId);
  const detailsDone = Boolean(invoiceNumber?.trim()) && Boolean(invoiceDate);
  const rowsDone = toConfirm === 0;
  const ready = vendorDone && detailsDone && rowsDone;

  const summary = [
    `${total} ${total === 1 ? "medicine" : "medicines"}`,
    flagged > 0 ? `${flagged} to check` : null,
    feeCount > 0 ? `${feeCount} fee ${feeCount === 1 ? "row" : "rows"} not in stock` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  if (ready) {
    return (
      <div role="status" className="flex items-center gap-2 rounded-lg border border-green-500/40 bg-green-500/5 px-3 py-2 text-sm">
        <CheckCircle2 className="size-4 shrink-0 text-green-600" aria-hidden="true" />
        <span className="font-medium">Ready to approve</span>
        <span className="truncate text-xs text-muted-foreground">
          {summary}. {canApprove ? "Press Approve & Update Stock." : "Someone with approve permission can finish it."}
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-lg border px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="font-medium">What to do next</span> <span className="text-xs text-muted-foreground">{summary}</span>
        </p>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="text-xs text-primary underline-offset-2 hover:underline"
        >
          {open ? "Hide steps" : "Show steps"}
        </button>
      </div>
      <ol className="mt-1.5 flex flex-wrap gap-1.5">
        <Chip done={vendorDone} label="Vendor" />
        <Chip done={rowsDone} label={rowsDone ? "Rows checked" : `Check ${toConfirm} ${toConfirm === 1 ? "row" : "rows"}`} />
        <Chip done={detailsDone} label="Invoice no. and date" />
      </ol>
      {open && (
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          {!vendorDone && <li>Create or pick the vendor under Invoice Details. The medicines unlock after that.</li>}
          {!rowsDone && (
            <li>
              Correct any value that differs from the bill photo, then switch on &quot;I checked this row&quot; for each highlighted
              medicine.
            </li>
          )}
          {!detailsDone && <li>The invoice number and date are required to approve.</li>}
          <li>Then press Approve &amp; Update Stock.</li>
        </ul>
      )}
    </div>
  );
}
