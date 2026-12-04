/** Friendly status names and badge colours for purchase invoices, shared by the list and the review page. */
export const STATUS_LABEL: Record<string, string> = {
  UPLOADING: "Uploading the bill",
  PROCESSING: "Reading the bill",
  DRAFT: "Ready for review",
  FAILED: "Could not be read",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const STATUS_BADGE: Record<string, string> = {
  UPLOADING: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  PROCESSING: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  DRAFT: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  APPROVED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  REJECTED: "bg-muted text-muted-foreground",
  FAILED: "bg-destructive/15 text-destructive",
};

/** True while the bill is still being uploaded or read. */
export function isInvoiceBusy(status: string): boolean {
  return status === "UPLOADING" || status === "PROCESSING";
}
