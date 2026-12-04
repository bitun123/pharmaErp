"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { REASON_MAX_LENGTH, REASON_MIN_LENGTH, type Medicine } from "@repo/contracts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ShopFormFooter } from "@/features/shops/components/shop-form-parts";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { inventoryKeys, useDeleteMedicine } from "../hooks/useInventory";
import { DELETE_FORM_DEFAULTS, deleteResolver, mapDeleteError, toDeleteInput, type DeleteFormValues } from "../lib/medicine-side-forms";

type Props = {
  /** The medicine being removed, or null when the dialog is closed. */
  medicine: Medicine | null;
  onClose: () => void;
};

/** Soft-deletes a medicine. A reason is required (same rule as the backend). */
export function MedicineDeleteDialog({ medicine, onClose }: Props) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DeleteFormValues>({
    resolver: deleteResolver,
    defaultValues: DELETE_FORM_DEFAULTS,
    mode: "onTouched",
  });

  const queryClient = useQueryClient();
  const deleteMedicine = useDeleteMedicine();
  const guard = useDiscardGuard({ hasChanges: isDirty, isBusy: isSubmitting, onClose });

  React.useEffect(() => {
    if (medicine) reset(DELETE_FORM_DEFAULTS);
  }, [medicine, reset]);

  const onSubmit = async (values: DeleteFormValues) => {
    if (!medicine) return;
    try {
      await deleteMedicine.mutateAsync({ id: medicine.id, input: toDeleteInput(values) });
      guard.closeNow();
    } catch (error) {
      const failure = mapDeleteError(error);
      if (failure.fieldErrors.reason) setError("reason", { type: "server", message: failure.fieldErrors.reason }, { shouldFocus: true });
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
            <DialogTitle>Remove Medicine</DialogTitle>
            <DialogDescription>
              Soft-delete <strong>{medicine?.name}</strong> from the active catalog (reason of at least {REASON_MIN_LENGTH} characters).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1.5 py-4">
            <Textarea
              autoFocus
              maxLength={REASON_MAX_LENGTH}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.reason)}
              placeholder="Reason for removing (e.g. Discontinued by manufacturer)..."
              {...register("reason")}
            />
            {errors.reason && (
              <p role="alert" className="text-[11px] font-medium text-destructive">
                {errors.reason.message}
              </p>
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
            submitLabel="Confirm Remove"
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
