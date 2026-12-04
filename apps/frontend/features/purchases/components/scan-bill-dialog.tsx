"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { FormInput } from "@/components/fromInput/input";
import { Label } from "@/components/ui/label";
import { useDiscardGuard } from "@/features/inventory/hooks/useDiscardGuard";
import { ShopFormFooter, ShopFormFrame } from "@/features/shops/components/shop-form-parts";
import { VendorPicker } from "@/features/vendors/components/vendor-picker";
import { useScanBill } from "../hooks/usePurchases";
import { BillImagePicker } from "./bill-image-picker";
import {
  SCAN_BILL_DEFAULTS,
  SCAN_NOTE_LIMIT,
  mapScanBillError,
  scanBillResolver,
  toScanBillPayload,
  type ScanBillFormValues,
} from "../lib/scan-bill-form";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Called with the new invoice's id once the bill is uploaded. */
  onScanned: (invoiceId: string) => void;
};

/**
 * Upload a distributor bill for OCR. The image is checked before upload with the same rules as the backend
 * (type and size). A failed upload keeps the file, vendor and note, so trying again is one click.
 */
export function ScanBillDialog({ open, onClose, onScanned }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ScanBillFormValues>({ resolver: scanBillResolver, defaultValues: SCAN_BILL_DEFAULTS, mode: "onTouched" });

  const scanBill = useScanBill();
  const guard = useDiscardGuard({ hasChanges: isDirty, isBusy: isSubmitting, onClose });

  // Every time the dialog opens it starts empty, never with the previous file.
  React.useEffect(() => {
    if (open) reset(SCAN_BILL_DEFAULTS);
  }, [open, reset]);

  const vendorId = useWatch({ control, name: "vendorId" });
  const file = useWatch({ control, name: "file" });

  // Checking a new file right away shows a wrong type or size at once. Removing the file clears the error.
  const handleFileChange = (next: File | null) => {
    setValue("file", next, { shouldDirty: true, shouldValidate: next !== null });
    if (next === null) clearErrors("file");
  };

  const onSubmit = async (values: ScanBillFormValues) => {
    try {
      const response = await scanBill.mutateAsync(toScanBillPayload(values));
      guard.closeNow();
      onScanned(response.data.id);
    } catch (error) {
      Object.entries(mapScanBillError(error)).forEach(([field, message], index) =>
        setError(field as keyof ScanBillFormValues, { type: "server", message }, { shouldFocus: index === 0 }),
      );
    }
  };

  return (
    <ShopFormFrame
      open={open}
      onOpenChange={(next) => !next && guard.requestClose()}
      title="Scan Distributor Bill"
      description="Upload a bill photo. OCR runs in the background and opens your draft for review."
      onSubmit={handleSubmit(onSubmit)}
      formError={null}
      footer={
        <ShopFormFooter
          confirmingDiscard={guard.confirmingDiscard}
          onKeepEditing={guard.keepEditing}
          onDiscard={guard.closeNow}
          onCancel={guard.requestClose}
          cancelDisabled={isSubmitting}
          submitDisabled={isSubmitting}
          submitBusy={isSubmitting}
          submitLabel="Upload & Extract"
        />
      }
    >
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="scan-bill-file">
            Bill Image <span className="font-bold text-destructive" aria-hidden="true">*</span>
          </Label>
          <BillImagePicker id="scan-bill-file" file={file} error={errors.file?.message} disabled={isSubmitting} onChange={handleFileChange} />
        </div>

        <div className="grid gap-1.5">
          <Label>Vendor (optional — auto-detected from GSTIN/phone if blank)</Label>
          <VendorPicker
            value={vendorId}
            noneLabel="Auto-detect vendor"
            placeholder="Auto-detect vendor"
            disabled={isSubmitting}
            invalid={Boolean(errors.vendorId)}
            className="h-11"
            onValueChange={(id) => setValue("vendorId", id, { shouldDirty: true, shouldValidate: true })}
          />
          {errors.vendorId && (
            <p role="alert" className="text-[11px] font-medium text-destructive">
              {errors.vendorId.message}
            </p>
          )}
        </div>

        <FormInput
          label="Note (optional)"
          autoComplete="off"
          placeholder="Monthly restock..."
          maxLength={SCAN_NOTE_LIMIT}
          disabled={isSubmitting}
          error={errors.note?.message}
          {...register("note")}
        />
      </div>
    </ShopFormFrame>
  );
}
