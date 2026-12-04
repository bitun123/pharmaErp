"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import type { Medicine } from "@repo/contracts";
import { FormInput } from "@/components/fromInput/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ShopFormFooter } from "@/features/shops/components/shop-form-parts";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { inventoryKeys, useUpsertMedicineLocation } from "../hooks/useInventory";
import {
  LOCATION_FORM_DEFAULTS,
  LOCATION_LIMIT,
  locationResolver,
  locationToFormValues,
  mapLocationError,
  toLocationInput,
  type LocationFormValues,
} from "../lib/medicine-side-forms";

type Props = {
  /** The medicine whose location is edited, or null when the dialog is closed. */
  medicine: Medicine | null;
  onClose: () => void;
};

/** Rack / shelf / bin of one medicine. Leaving all three empty clears the location. */
export function MedicineLocationDialog({ medicine, onClose }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<LocationFormValues>({
    resolver: locationResolver,
    defaultValues: LOCATION_FORM_DEFAULTS,
    mode: "onTouched",
  });

  const queryClient = useQueryClient();
  const upsertLocation = useUpsertMedicineLocation();
  const guard = useDiscardGuard({ hasChanges: isDirty, isBusy: isSubmitting, onClose });

  React.useEffect(() => {
    if (medicine) reset(locationToFormValues(medicine));
  }, [medicine, reset]);

  const onSubmit = async (values: LocationFormValues) => {
    if (!medicine) return;
    if (!isDirty) {
      guard.closeNow(); // nothing changed: no request
      return;
    }
    try {
      await upsertLocation.mutateAsync({ id: medicine.id, input: toLocationInput(values) });
      guard.closeNow();
    } catch (error) {
      const failure = mapLocationError(error);
      Object.entries(failure.fieldErrors).forEach(([field, message], index) =>
        setError(field as keyof LocationFormValues, { type: "server", message }, { shouldFocus: index === 0 }),
      );
      if (failure.gone) {
        void queryClient.invalidateQueries({ queryKey: inventoryKeys.allMedicines });
        guard.closeNow();
      }
    }
  };

  return (
    <Dialog open={Boolean(medicine)} onOpenChange={(next) => !next && guard.requestClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogHeader>
            <DialogTitle>Rack / Shelf Location</DialogTitle>
            <DialogDescription>{medicine?.name}</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-3 gap-3 py-4">
            <FormInput label="Rack" autoFocus autoComplete="off" placeholder="A1" maxLength={LOCATION_LIMIT} disabled={isSubmitting} error={errors.rack?.message} {...register("rack")} />
            <FormInput label="Shelf" autoComplete="off" placeholder="S2" maxLength={LOCATION_LIMIT} disabled={isSubmitting} error={errors.shelf?.message} {...register("shelf")} />
            <FormInput label="Bin / Box" autoComplete="off" placeholder="B4" maxLength={LOCATION_LIMIT} disabled={isSubmitting} error={errors.binOrBox?.message} {...register("binOrBox")} />
          </div>

          <ShopFormFooter
            confirmingDiscard={guard.confirmingDiscard}
            onKeepEditing={guard.keepEditing}
            onDiscard={guard.closeNow}
            onCancel={guard.requestClose}
            cancelDisabled={isSubmitting}
            submitDisabled={isSubmitting}
            submitBusy={isSubmitting}
            submitLabel="Save Location"
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
