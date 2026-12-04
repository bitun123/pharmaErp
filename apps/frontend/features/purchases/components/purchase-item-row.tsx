"use client";

import * as React from "react";
import { useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { Save } from "lucide-react";
import { cn } from "cn";
import { MEDICINE_CATEGORIES, type MedicineCategory } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { MedicinePicker } from "@/features/inventory/components/medicine-picker";
import { PURCHASE_LIMITS, type PurchaseFormValues, type PurchaseItemFormValues } from "../lib/purchase-form";
import { needsConfirmation, reviewReasons } from "../lib/review-flags";

type Props = {
  index: number;
  register: UseFormRegister<PurchaseFormValues>;
  control: Control<PurchaseFormValues>;
  errors: FieldErrors<PurchaseItemFormValues> | undefined;
  /** The name of the medicine linked to this item when the page loaded (the picker only knows what the user searched for). */
  linkedMedicineName: string | undefined;
  /** False once the invoice is approved, rejected or still processing: nothing can be edited. */
  isEditable: boolean;
  canUpdate: boolean;
  /** Only whoever approves the bill confirms flagged rows, so others never see the switch. */
  canConfirm: boolean;
  isSaving: boolean;
  onMedicineChange: (index: number, medicineId: string, category: MedicineCategory | undefined) => void;
  onCategoryChange: (index: number, category: MedicineCategory) => void;
  onConfirmChange: (index: number, confirmed: boolean) => void;
  onSave: (index: number) => void;
};

function RowField({ label, error, className, children }: { label: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("grid content-start gap-1", className)}>
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      {children}
      {error && (
        <p role="alert" className="text-[11px] font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** One extracted bill item: link it to a catalog medicine (or let approval create one), then check batch, quantities, prices and expiry. */
export function PurchaseItemRow({
  index,
  register,
  control,
  errors,
  linkedMedicineName,
  isEditable,
  canUpdate,
  canConfirm,
  isSaving,
  onMedicineChange,
  onCategoryChange,
  onConfirmChange,
  onSave,
}: Props) {
  const medicineId = useWatch({ control, name: `items.${index}.medicineId` });
  const category = useWatch({ control, name: `items.${index}.category` });
  const reviewFlags = useWatch({ control, name: `items.${index}.reviewFlags` }) ?? [];
  const expiryDate = useWatch({ control, name: `items.${index}.expiryDate` }) ?? "";
  const confirmed = useWatch({ control, name: `items.${index}.confirmed` }) ?? false;

  // Flagged at scan time, or expired (also when the reviewer typed a past date): a person must confirm the row.
  const reasons = reviewReasons({ reviewFlags, expiryDate });
  const mustConfirm = needsConfirmation({ reviewFlags, expiryDate });

  const field = (name: keyof PurchaseItemFormValues) => ({
    ...register(`items.${index}.${name}` as `items.${number}.name`),
    disabled: !isEditable,
    "aria-invalid": Boolean(errors?.[name]),
  });

  return (
    <div className={cn("space-y-2.5 rounded-lg border p-3", mustConfirm && !confirmed && "border-amber-500/60")}>
      {reasons.length > 0 && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-[11px]">
          <p className="mb-1 font-semibold text-amber-900 dark:text-amber-200">Check this row against the bill:</p>
          <ul className="list-disc space-y-0.5 pl-4 text-amber-900 dark:text-amber-200">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {isEditable && canConfirm && mustConfirm && (
            <div className="mt-2 flex items-center gap-2">
              <Switch
                size="sm"
                checked={confirmed}
                aria-label="I checked this row against the bill"
                aria-invalid={Boolean(errors?.confirmed)}
                onCheckedChange={(checked) => onConfirmChange(index, checked)}
              />
              <span className="font-medium">I checked this row against the bill</span>
            </div>
          )}
          {errors?.confirmed?.message && (
            <p role="alert" className="mt-1 text-[11px] font-medium text-destructive">
              {errors.confirmed.message}
            </p>
          )}
        </div>
      )}

      <div className="grid items-end gap-2 sm:grid-cols-12">
        <RowField label="Bill Name" error={errors?.name?.message} className="sm:col-span-4">
          <Input maxLength={PURCHASE_LIMITS.itemName} className="h-8 text-xs" {...field("name")} />
        </RowField>

        <RowField label="Catalog Medicine" error={errors?.medicineId?.message} className="sm:col-span-4">
          <MedicinePicker
            value={medicineId}
            selectedLabel={linkedMedicineName}
            noneLabel="Auto-create new"
            placeholder="Auto-create new"
            disabled={!isEditable}
            className="h-8 text-xs"
            onValueChange={(id, category) => onMedicineChange(index, id, category)}
          />
        </RowField>

        <RowField label="Category" error={errors?.category?.message} className="sm:col-span-2">
          <Select
            value={category}
            disabled={!isEditable}
            onValueChange={(value) => onCategoryChange(index, (value as MedicineCategory) ?? "TABLET")}
          >
            <SelectTrigger className="h-8 text-xs">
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
        </RowField>

        <div className="flex justify-end sm:col-span-2">
          {isEditable && canUpdate && (
            <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={isSaving} onClick={() => onSave(index)}>
              <Save className="mr-1 size-3" /> Save
            </Button>
          )}
        </div>
      </div>

      {!medicineId && isEditable && (
        <RowField label="Clean New Medicine Name (optional)" error={errors?.medicineName?.message}>
          <Input placeholder="e.g. ULICOL NASAL INHALER" maxLength={PURCHASE_LIMITS.medicineName} className="h-8 text-xs" {...field("medicineName")} />
        </RowField>
      )}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
        <RowField label="Batch" error={errors?.batchNumber?.message}>
          <Input maxLength={PURCHASE_LIMITS.batchNumber} className="h-8 font-mono text-xs" {...field("batchNumber")} />
        </RowField>
        <RowField label="Qty" error={errors?.quantity?.message}>
          <Input type="number" inputMode="numeric" min={0} step={1} className="h-8 text-xs" {...field("quantity")} />
        </RowField>
        <RowField label="Boxes" error={errors?.boxes?.message}>
          <Input type="number" inputMode="numeric" min={0} step={1} className="h-8 text-xs" {...field("boxes")} />
        </RowField>
        <RowField label="Free" error={errors?.freeQty?.message}>
          <Input type="number" inputMode="numeric" min={0} step={1} className="h-8 text-xs" {...field("freeQty")} />
        </RowField>
        <RowField label="Rate" error={errors?.purchasePrice?.message}>
          <Input type="number" inputMode="decimal" step="0.01" min={0} className="h-8 text-xs" {...field("purchasePrice")} />
        </RowField>
        <RowField label="MRP" error={errors?.mrp?.message}>
          <Input type="number" inputMode="decimal" step="0.01" min={0} className="h-8 text-xs" {...field("mrp")} />
        </RowField>
        <RowField label="Expiry *" error={errors?.expiryDate?.message}>
          <Input type="date" className="h-8 text-xs" {...field("expiryDate")} />
        </RowField>
      </div>

      {errors?.unitsPerPack?.message && (
        <p role="alert" className="text-[11px] font-medium text-destructive">
          {errors.unitsPerPack.message}
        </p>
      )}
    </div>
  );
}
