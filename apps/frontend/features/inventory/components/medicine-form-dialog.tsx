"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { MEDICINE_CATEGORIES, type Medicine, type MedicineCategory } from "@repo/contracts";
import { FormInput } from "@/components/fromInput/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ShopFormFooter } from "@/features/shops/components/shop-form-parts";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { inventoryKeys, useCreateMedicine, useUpdateMedicine } from "../hooks/useInventory";
import {
  MEDICINE_FORM_DEFAULTS,
  MEDICINE_LIMITS,
  canSellLoose,
  mapMedicineError,
  medicineResolver,
  medicineToFormValues,
  toCreateMedicineInput,
  toUpdateMedicineInput,
  type MedicineFormValues,
} from "../lib/medicine-form";

type Props = {
  open: boolean;
  /** The medicine being edited, or null to add a new one. */
  medicine: Medicine | null;
  onClose: () => void;
};

/**
 * Add / edit medicine in a dialog. Fields are handled by react-hook-form and validated with the shared
 * createMedicineSchema (the same rules the backend uses). Backend refusals show up on the right field, and the
 * global error toast shows the message. Everything the user typed stays when saving fails.
 */
export function MedicineFormDialog({ open, medicine, onClose }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<MedicineFormValues>({
    resolver: medicineResolver,
    defaultValues: MEDICINE_FORM_DEFAULTS,
    mode: "onTouched",
  });

  const queryClient = useQueryClient();
  const createMedicine = useCreateMedicine();
  const updateMedicine = useUpdateMedicine();
  const guard = useDiscardGuard({ hasChanges: isDirty, isBusy: isSubmitting, onClose });

  // Every time the dialog opens it starts from the medicine's saved values (or empty), never from stale text.
  React.useEffect(() => {
    if (open) reset(medicine ? medicineToFormValues(medicine) : MEDICINE_FORM_DEFAULTS);
  }, [open, medicine, reset]);

  const category = useWatch({ control, name: "category" });
  const allowLoose = useWatch({ control, name: "allowLoose" });

  const onSubmit = async (values: MedicineFormValues) => {
    if (medicine && !isDirty) {
      guard.closeNow(); // nothing changed: no request
      return;
    }
    try {
      if (medicine) await updateMedicine.mutateAsync({ id: medicine.id, input: toUpdateMedicineInput(values) });
      else await createMedicine.mutateAsync(toCreateMedicineInput(values));
      guard.closeNow();
    } catch (error) {
      const failure = mapMedicineError(error);
      Object.entries(failure.fieldErrors).forEach(([field, message], index) =>
        setError(field as keyof MedicineFormValues, { type: "server", message }, { shouldFocus: index === 0 }),
      );
      if (failure.gone) {
        void queryClient.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
        guard.closeNow();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && guard.requestClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogHeader>
            <DialogTitle>{medicine ? "Edit Medicine" : "Add Medicine"}</DialogTitle>
            <DialogDescription>Fields marked * are required.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-4">
            <FormInput
              label="Name"
              required
              autoFocus
              autoComplete="off"
              placeholder="Paracetamol"
              maxLength={MEDICINE_LIMITS.name}
              disabled={isSubmitting}
              error={errors.name?.message}
              {...register("name")}
            />

            <div className="grid grid-cols-2 gap-3">
              <FormInput
                label="Strength"
                autoComplete="off"
                placeholder="650 mg"
                maxLength={MEDICINE_LIMITS.strength}
                disabled={isSubmitting}
                error={errors.strength?.message}
                {...register("strength")}
              />
              <FormInput
                label="Manufacturer"
                autoComplete="off"
                placeholder="Cipla"
                maxLength={MEDICINE_LIMITS.manufacturer}
                disabled={isSubmitting}
                error={errors.manufacturer?.message}
                {...register("manufacturer")}
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="grid content-start gap-1.5">
                <Label>Category</Label>
                <Select
                  value={category}
                  disabled={isSubmitting}
                  onValueChange={(value) => {
                    const next = (value as MedicineCategory) ?? "TABLET";
                    setValue("category", next, { shouldDirty: true });
                    if (!canSellLoose(next)) setValue("allowLoose", false, { shouldDirty: true });
                  }}
                >
                  <SelectTrigger className="h-11 w-full">
                    <SelectValue>{category}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {MEDICINE_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <FormInput
                label="Pack Size"
                required
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                disabled={isSubmitting}
                error={errors.packSize?.message}
                {...register("packSize")}
              />
              <FormInput
                label="MRP (₹)"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                disabled={isSubmitting}
                error={errors.mrp?.message}
                {...register("mrp")}
              />
            </div>

            <FormInput
              label="Barcode"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="8901234567890"
              maxLength={MEDICINE_LIMITS.barcode}
              disabled={isSubmitting}
              error={errors.barcode?.message}
              {...register("barcode")}
            />

            {canSellLoose(category) && (
              <div className="flex items-center justify-between rounded-md border p-2.5">
                <div>
                  <p className="text-sm font-medium">Allow Loose Selling</p>
                  <p className="text-xs text-muted-foreground">Permitted only for TABLET and CAPSULE.</p>
                </div>
                <Switch
                  checked={allowLoose}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) => setValue("allowLoose", checked, { shouldDirty: true })}
                />
              </div>
            )}
          </div>

          <ShopFormFooter
            confirmingDiscard={guard.confirmingDiscard}
            onKeepEditing={guard.keepEditing}
            onDiscard={guard.closeNow}
            onCancel={guard.requestClose}
            cancelDisabled={isSubmitting}
            submitDisabled={isSubmitting}
            submitBusy={isSubmitting}
            submitLabel="Save"
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
