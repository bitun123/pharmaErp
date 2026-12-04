"use client";

import * as React from "react";
import Link from "next/link";
import { useFieldArray, useForm, useWatch, type FieldPath } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, Loader2, RefreshCw, UserPlus, XCircle } from "lucide-react";
import type { MedicineCategory, PurchaseInvoiceItem, Vendor } from "@repo/contracts";
import { FormInput } from "@/components/fromInput/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { VendorFormDialog } from "@/features/vendors/components/vendor-form-dialog";
import { VendorPicker } from "@/features/vendors/components/vendor-picker";
import {
  purchaseKeys,
  useApprovePurchaseInvoice,
  usePurchaseInvoice,
  useRejectPurchaseInvoice,
  useRetryBillOcr,
  useUpdatePurchaseItem,
} from "../hooks/usePurchases";
import {
  PURCHASE_LIMITS,
  feeRowsOf,
  invoiceToFormValues,
  mapPurchaseError,
  purchaseResolver,
  toApproveInput,
  toItemUpdateInput,
  validateItemForSave,
  type PurchaseFormFailure,
  type PurchaseFormValues,
} from "../lib/purchase-form";
import { vendorPrefillFromNote, withoutVendorNotFoundNote } from "../lib/vendor-from-note";
import { STATUS_LABEL } from "../lib/invoice-status";
import { BillImageView } from "./bill-image-view";
import { BillExtractionProgress } from "./bill-extraction-progress";
import { PurchaseItemRow } from "./purchase-item-row";
import { ReviewChecklist, RowsToConfirmNote } from "./review-checklist";

/** What the empty item list should say, by invoice state. */
function emptyItemsMessage(status: string, feeRowCount: number, canRetry: boolean): string {
  const next = canRetry ? "press Retry OCR" : "ask an admin to scan it again";
  if (status === "FAILED") return `The bill could not be read. Check that the photo is clear and upright, then ${next}.`;
  if (feeRowCount > 0) return "Only fee rows were found. There is no medicine to add to stock.";
  if (status === "DRAFT") return `No items were found on this bill. Check that the photo shows the whole item table, then ${next}.`;
  return "No items on this invoice.";
}

const EMPTY_FORM: PurchaseFormValues = { vendorId: "", invoiceNumber: "", invoiceDate: "", totalAmount: "", note: "", items: [] };

/**
 * Review of a scanned bill: confirm the invoice details and every extracted item, then approve to update stock.
 * Fields are handled by react-hook-form and validated with the shared approvePurchaseInvoiceSchema (the same rules
 * the backend uses). A draft row can be saved on its own with the looser "update" rules (expiry may still be blank).
 * Backend refusals show on the right field, and the global error toast shows the message.
 */
export function PurchaseDetailView({
  invoiceId,
  canCreate,
  canUpdate,
  canApprove,
  canCreateVendor,
}: {
  invoiceId: string;
  /** Scan and retry reading a bill (purchase:create). */
  canCreate: boolean;
  /** Change the items (purchase:update). Without it the item rows are read-only. */
  canUpdate: boolean;
  canApprove: boolean;
  canCreateVendor: boolean;
}) {
  const { data, isLoading, isError, error } = usePurchaseInvoice(invoiceId);

  const queryClient = useQueryClient();
  const updateItemMut = useUpdatePurchaseItem(invoiceId);
  const approveMut = useApprovePurchaseInvoice(invoiceId);
  const rejectMut = useRejectPurchaseInvoice(invoiceId);
  const retryMut = useRetryBillOcr(invoiceId);

  const invoice = data?.data;

  // Vendor not matched by the scan: the reviewer creates it first (prefilled from the scan), then reviews the medicines.
  const [vendorDialogOpen, setVendorDialogOpen] = React.useState(false);
  const [createdVendor, setCreatedVendor] = React.useState<Pick<Vendor, "id" | "name"> | null>(null);
  const vendorPrefill = vendorPrefillFromNote(invoice?.note);

  // Tell the reviewer when the bill finishes reading while they are on this page. Opening a page that is already
  // finished stays silent, because the first status seen is only remembered, never announced.
  const previousStatus = React.useRef(invoice?.status);
  const itemCount = invoice?.items?.filter((item) => item.status !== "NOT_MEDICINE").length ?? 0;
  React.useEffect(() => {
    const status = invoice?.status;
    const wasReading = previousStatus.current === "PROCESSING" || previousStatus.current === "UPLOADING";
    if (wasReading && status === "DRAFT") {
      toast.add({ type: "success", title: itemCount > 0 ? `Bill read: ${itemCount} ${itemCount === 1 ? "item" : "items"} found.` : "Bill read, but no items were found." });
    } else if (wasReading && status === "FAILED") {
      toast.add({ type: "error", title: `The bill could not be read. Check the photo, then ${canCreate ? "press Retry OCR" : "ask an admin to scan it again"}.` });
    }
    previousStatus.current = status;
  }, [invoice?.status, itemCount, canCreate]);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    setValue,
    getValues,
    control,
    formState: { errors, isSubmitting },
  } = useForm<PurchaseFormValues>({ resolver: purchaseResolver, defaultValues: EMPTY_FORM, mode: "onTouched" });
  const { fields } = useFieldArray({ control, name: "items" });
  const vendorId = useWatch({ control, name: "vendorId" });

  // Fill the form from the saved invoice. Whatever the user has already typed is kept: saving one row or the
  // automatic refresh while OCR runs must never wipe the other edits.
  React.useEffect(() => {
    if (invoice) reset(invoiceToFormValues(invoice), { keepDirtyValues: true });
  }, [invoice, reset]);

  const showFailure = (failure: PurchaseFormFailure) => {
    Object.entries(failure.fieldErrors).forEach(([field, message], index) =>
      setError(field as FieldPath<PurchaseFormValues>, { type: "server", message }, { shouldFocus: index === 0 }),
    );
    if (failure.refresh) {
      void queryClient.invalidateQueries({ queryKey: purchaseKeys.detail(invoiceId) });
      void queryClient.invalidateQueries({ queryKey: purchaseKeys.all });
    }
  };

  const handleApprove = handleSubmit(async (values) => {
    try {
      await approveMut.mutateAsync(toApproveInput(values));
    } catch (failure) {
      showFailure(mapPurchaseError(failure));
    }
  });

  const handleSaveRow = async (index: number) => {
    const item = getValues(`items.${index}`);
    clearErrors(`items.${index}`);

    const messages = await validateItemForSave(item);
    const entries = Object.entries(messages);
    if (entries.length > 0) {
      entries.forEach(([field, message], position) =>
        setError(`items.${index}.${field}` as FieldPath<PurchaseFormValues>, { type: "custom", message }, { shouldFocus: position === 0 }),
      );
      return;
    }

    try {
      await updateItemMut.mutateAsync({ itemId: item.itemId, input: toItemUpdateInput(item) });
    } catch (failure) {
      showFailure(mapPurchaseError(failure, { itemIndex: index }));
    }
  };

  const handleMedicineChange = (index: number, medicineId: string, category: MedicineCategory | undefined) => {
    setValue(`items.${index}.medicineId`, medicineId, { shouldDirty: true, shouldValidate: true });
    if (category) setValue(`items.${index}.category`, category, { shouldDirty: true });
  };

  const handleCategoryChange = (index: number, category: MedicineCategory) =>
    setValue(`items.${index}.category`, category, { shouldDirty: true });

  // Once a vendor is chosen (picked or just created) the "vendor not found" sentence in the note is no longer true.
  const handleVendorChange = (id: string) => {
    setValue("vendorId", id, { shouldDirty: true, shouldValidate: true });
    const note = getValues("note");
    const cleaned = withoutVendorNotFoundNote(note);
    if (id && cleaned !== note) setValue("note", cleaned, { shouldDirty: true });
  };

  const handleVendorCreated = (vendor: Vendor) => {
    setCreatedVendor({ id: vendor.id, name: vendor.name });
    handleVendorChange(vendor.id);
  };

  const handleConfirmChange = (index: number, confirmed: boolean) =>
    setValue(`items.${index}.confirmed`, confirmed, { shouldDirty: true, shouldValidate: true });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[520px] w-full" />
          <Skeleton className="h-[520px] w-full" />
        </div>
      </div>
    );
  }

  if (isError || !invoice) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : "Purchase invoice not found."}
        </CardContent>
      </Card>
    );
  }

  const isProcessing = invoice.status === "PROCESSING" || invoice.status === "UPLOADING";
  const isEditable = invoice.status === "DRAFT" || invoice.status === "FAILED";
  const locked = !isEditable || isSubmitting;
  const feeRows = feeRowsOf(invoice);
  const needsVendor = invoice.status === "DRAFT" && !vendorId;
  const vendorJustCreated = createdVendor !== null && createdVendor.id === vendorId;
  const vendorLabel = vendorJustCreated ? createdVendor.name : invoice.vendor?.name;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" render={<Link href="/admin/purchases" />}>
            <ArrowLeft className="mr-1 size-4" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Invoice {invoice.invoiceNumber ? `#${invoice.invoiceNumber}` : "Review"}
            </h1>
            <p className="text-xs text-muted-foreground">
              Status: <span className="font-semibold">{STATUS_LABEL[invoice.status] ?? invoice.status}</span>
              {invoice.note ? ` • ${invoice.note}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {invoice.status === "FAILED" && canCreate && (
            <Button variant="outline" size="sm" onClick={() => retryMut.mutate()} disabled={retryMut.isPending}>
              {retryMut.isPending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
              Retry OCR
            </Button>
          )}
          {isEditable && canApprove && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => rejectMut.mutate("Rejected during review")}
              disabled={rejectMut.isPending}
            >
              <XCircle className="mr-1.5 size-4" /> Reject
            </Button>
          )}
        </div>
      </div>

      {needsVendor && (
        <Card role="status" className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold">Step 1: add the vendor</p>
                <p className="text-muted-foreground">
                  This bill did not match a saved vendor
                  {vendorPrefill.name ? (
                    <>
                      {" "}
                      (read as <span className="font-medium text-foreground">&ldquo;{vendorPrefill.name}&rdquo;</span>, it may be misread)
                    </>
                  ) : null}
                  . Create it from the bill, or pick an existing vendor under Invoice Details. The medicines unlock after that.
                </p>
              </div>
            </div>
            {canCreateVendor ? (
              <Button type="button" onClick={() => setVendorDialogOpen(true)}>
                <UserPlus className="mr-1.5 size-4" /> Create vendor
              </Button>
            ) : (
              <p className="max-w-xs text-xs text-muted-foreground">
                You do not have permission to add vendors. Ask an admin, then pick the vendor under Invoice Details.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {vendorJustCreated && (
        <Card role="status" className="border-green-500/40 bg-green-500/10">
          <CardContent className="flex items-center gap-3 py-3 text-sm">
            <CheckCircle2 className="size-5 shrink-0 text-green-600" />
            <span>
              Vendor <span className="font-semibold">{createdVendor.name}</span> created and selected. Now check each medicine below.
            </span>
          </CardContent>
        </Card>
      )}

      <form onSubmit={handleApprove} noValidate className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Scanned Bill</CardTitle>
                {invoice.billImageUrl && (
                  <a
                    href={invoice.billImageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Open Full <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <BillImageView url={invoice.billImageUrl} isProcessing={isProcessing} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Invoice Details</CardTitle>
              <CardDescription>Confirm vendor, invoice number, date, and net total before approving.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="grid gap-1.5">
                <Label>
                  Vendor <span className="font-bold text-destructive" aria-hidden="true">*</span>
                </Label>
                <VendorPicker
                  value={vendorId}
                  selectedLabel={vendorLabel}
                  disabled={locked}
                  invalid={Boolean(errors.vendorId)}
                  className="h-11"
                  onValueChange={handleVendorChange}
                />
                {errors.vendorId && (
                  <p role="alert" className="text-[11px] font-medium text-destructive">
                    {errors.vendorId.message}
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormInput
                  label="Invoice Number"
                  required
                  autoComplete="off"
                  maxLength={PURCHASE_LIMITS.invoiceNumber}
                  disabled={locked}
                  error={errors.invoiceNumber?.message}
                  {...register("invoiceNumber")}
                />
                <FormInput
                  label="Invoice Date"
                  required
                  type="date"
                  disabled={locked}
                  error={errors.invoiceDate?.message}
                  {...register("invoiceDate")}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <FormInput
                  label="Total Amount (₹)"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={0}
                  disabled={locked}
                  error={errors.totalAmount?.message}
                  {...register("totalAmount")}
                />
                <FormInput
                  label="Note"
                  autoComplete="off"
                  maxLength={PURCHASE_LIMITS.note}
                  disabled={locked}
                  error={errors.note?.message}
                  {...register("note")}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-7">
          {invoice.status === "DRAFT" && fields.length > 0 && canApprove && (
            <div className="animate-in duration-500 fade-in slide-in-from-top-2 motion-reduce:animate-none">
              <ReviewChecklist control={control} feeCount={feeRows.length} canApprove={canApprove} />
            </div>
          )}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Extracted Items ({fields.length})</CardTitle>
                  <CardDescription>Link to an existing medicine or leave blank to auto-create on approval.</CardDescription>
                </div>
                {isEditable && canApprove && (
                  <div className="flex flex-col items-end gap-1">
                    <Button type="submit" disabled={isSubmitting || approveMut.isPending || fields.length === 0}>
                      {isSubmitting || approveMut.isPending ? (
                        <Loader2 className="mr-1.5 size-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="mr-1.5 size-4" />
                      )}
                      Approve &amp; Update Stock
                    </Button>
                    <RowsToConfirmNote control={control} />
                  </div>
                )}
              </div>
            </CardHeader>

            <CardContent className={`space-y-3 ${needsVendor ? "opacity-60" : ""}`}>
              {needsVendor && fields.length > 0 && (
                <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  Select or create the vendor first. Medicines are matched using that vendor&apos;s saved names, so the rows unlock after that.
                </p>
              )}
              {fields.length === 0 ? (
                isProcessing ? (
                  <BillExtractionProgress since={invoice.updatedAt} />
                ) : (
                  <p className="py-12 text-center text-sm text-muted-foreground">{emptyItemsMessage(invoice.status, feeRows.length, canCreate)}</p>
                )
              ) : (
                fields.map((field, index) => {
                  const linkedItem = (invoice.items ?? []).find((item) => item.id === field.itemId) as
                    | (PurchaseInvoiceItem & { medicine?: { name?: string } | null })
                    | undefined;
                  return (
                    <div
                      key={field.id}
                      className="animate-in duration-300 fade-in slide-in-from-bottom-2 fill-mode-backwards motion-reduce:animate-none"
                      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
                    >
                    <PurchaseItemRow
                      index={index}
                      register={register}
                      control={control}
                      errors={errors.items?.[index]}
                      linkedMedicineName={linkedItem?.medicine?.name}
                      isEditable={!locked && !needsVendor && canUpdate}
                      canUpdate={canUpdate}
                      canConfirm={canApprove}
                      isSaving={updateItemMut.isPending}
                      onMedicineChange={handleMedicineChange}
                      onCategoryChange={handleCategoryChange}
                      onConfirmChange={handleConfirmChange}
                      onSave={handleSaveRow}
                    />
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {feeRows.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Not medicines ({feeRows.length})</CardTitle>
                <CardDescription>Fees and charges on the bill. They are not added to stock.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {feeRows.map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                      <span>{row.name}</span>
                      <span className="tabular-nums">
                        {row.totalAmount > 0 ? `₹${row.totalAmount.toFixed(2)}` : "Amount not read"}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </form>

      <VendorFormDialog
        open={vendorDialogOpen}
        vendor={null}
        initialValues={vendorPrefill}
        hint="Prefilled from the scan, so it may be misread. Check the name, then copy the GSTIN, phone and address from the bill image."
        onCreated={handleVendorCreated}
        onClose={() => setVendorDialogOpen(false)}
      />
    </div>
  );
}
