"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { FormInput } from "@/components/fromInput/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ShopFormFooter } from "@/features/shops/components/shop-form-parts";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { MedicinePicker } from "./medicine-picker";
import { inventoryKeys, useManualStockUpdate } from "../hooks/useInventory";
import {
  STOCK_FORM_DEFAULTS,
  STOCK_LIMITS,
  mapStockError,
  stockResolver,
  toManualStockInput,
  type StockFormValues,
  type StockMode,
} from "../lib/stock-form";

type Props = {
  open: boolean;
  onClose: () => void;
};

const MODE_LABELS: Record<StockMode, string> = { ADJUST: "ADJUST (+/-)", SET: "SET (Exact)" };

/**
 * Manual stock update in a dialog. Fields are handled by react-hook-form and validated with the shared
 * manualStockUpdateSchema plus the stock rules the schema cannot express (see lib/stock-form.ts). Stock is never
 * allowed to go negative: exact stock below 0 is blocked here, and the backend refuses any change that would take
 * a batch below 0. Backend refusals show on the right field, and the global error toast shows the message.
 */
export function StockManualDialog({ open, onClose }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<StockFormValues>({
    resolver: stockResolver,
    defaultValues: STOCK_FORM_DEFAULTS,
    mode: "onTouched",
  });

  const queryClient = useQueryClient();
  const manualStockUpdate = useManualStockUpdate();
  const guard = useDiscardGuard({ hasChanges: isDirty, isBusy: isSubmitting, onClose });

  // Every time the dialog opens it starts empty, never from stale text.
  React.useEffect(() => {
    if (open) reset(STOCK_FORM_DEFAULTS);
  }, [open, reset]);

  const medicineId = useWatch({ control, name: "medicineId" });
  const mode = useWatch({ control, name: "mode" });

  const onSubmit = async (values: StockFormValues) => {
    try {
      await manualStockUpdate.mutateAsync(toManualStockInput(values));
      guard.closeNow();
    } catch (error) {
      const failure = mapStockError(error);
      Object.entries(failure.fieldErrors).forEach(([field, message], index) =>
        setError(field as keyof StockFormValues, { type: "server", message }, { shouldFocus: index === 0 }),
      );
      if (failure.gone) {
        void queryClient.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
        void queryClient.invalidateQueries({ queryKey: inventoryKeys.allStock });
        guard.closeNow();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && guard.requestClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogHeader>
            <DialogTitle>Manual Stock Update</DialogTitle>
            <DialogDescription>Add a new batch or adjust an existing batch quantity without an invoice.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-4">
            <div className="grid gap-1.5">
              <Label>
                Medicine <span className="font-bold text-destructive" aria-hidden="true">*</span>
              </Label>
              <MedicinePicker
                value={medicineId}
                disabled={isSubmitting}
                invalid={Boolean(errors.medicineId)}
                className="h-11"
                onValueChange={(id) => setValue("medicineId", id, { shouldDirty: true, shouldValidate: true })}
              />
              {errors.medicineId && (
                <p role="alert" className="text-[11px] font-medium text-destructive">
                  {errors.medicineId.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormInput
                label="Batch Number"
                autoComplete="off"
                placeholder="B123"
                maxLength={STOCK_LIMITS.batchNumber}
                disabled={isSubmitting}
                error={errors.batchNumber?.message}
                {...register("batchNumber")}
              />
              <div className="grid content-start gap-1.5">
                <Label>Mode</Label>
                <Select
                  value={mode}
                  disabled={isSubmitting}
                  onValueChange={(value) => setValue("mode", (value as StockMode) ?? "ADJUST", { shouldDirty: true, shouldValidate: true })}
                >
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue>{MODE_LABELS[mode]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ADJUST">{MODE_LABELS.ADJUST}</SelectItem>
                    <SelectItem value="SET">{MODE_LABELS.SET}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormInput
                label="Quantity"
                required
                type="number"
                inputMode="numeric"
                step={1}
                min={mode === "SET" ? 0 : undefined}
                disabled={isSubmitting}
                helperText={mode === "ADJUST" ? "Use a minus sign to reduce stock." : "The exact quantity in stock."}
                error={errors.quantity?.message}
                {...register("quantity")}
              />
              <FormInput
                label="Expiry (MM/YY)"
                autoComplete="off"
                placeholder="05/29"
                maxLength={STOCK_LIMITS.expiryRaw}
                disabled={isSubmitting}
                helperText="Required when this creates a new batch."
                error={errors.expiryRaw?.message}
                {...register("expiryRaw")}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormInput
                label="Purchase Rate (₹)"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                disabled={isSubmitting}
                error={errors.purchasePrice?.message}
                {...register("purchasePrice")}
              />
              <FormInput
                label="MRP (₹)"
                type="number"
                inputMode="decimal"
                step="0.01"
                min={0}
                disabled={isSubmitting}
                error={errors.mrp?.message}
                {...register("mrp")}
              />
            </div>
          </div>

          <ShopFormFooter
            confirmingDiscard={guard.confirmingDiscard}
            onKeepEditing={guard.keepEditing}
            onDiscard={guard.closeNow}
            onCancel={guard.requestClose}
            cancelDisabled={isSubmitting}
            submitDisabled={isSubmitting}
            submitBusy={isSubmitting}
            submitLabel="Save Stock"
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
