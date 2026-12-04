"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import type { Vendor } from "@repo/contracts";
import { FormInput } from "@/components/fromInput/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDiscardGuard } from "@/features/inventory/hooks/useDiscardGuard";
import { ShopFormFooter } from "@/features/shops/components/shop-form-parts";
import { useCreateVendor, useUpdateVendor, vendorKeys } from "../hooks/useVendors";
import {
  VENDOR_FORM_DEFAULTS,
  VENDOR_LIMITS,
  mapVendorError,
  toCreateVendorInput,
  toUpdateVendorInput,
  vendorResolver,
  vendorToFormValues,
  type VendorFormContext,
  type VendorFormValues,
} from "../lib/vendor-form";

type Props = {
  open: boolean;
  /** The vendor being edited, or null to add a new one. */
  vendor: Vendor | null;
  onClose: () => void;
  /** Starting text for a new vendor (for example read from a scanned bill). Ignored when editing. */
  initialValues?: Partial<VendorFormValues>;
  /** Replaces the default help text under the title. */
  hint?: string;
  /** Called with the saved vendor after a new one is created, before the dialog closes. */
  onCreated?: (vendor: Vendor) => void;
};

/**
 * Add / edit vendor in a dialog. Fields are handled by react-hook-form and validated with the shared
 * createVendorSchema (the same rules the backend uses). When editing, only the changed fields are sent. Backend
 * refusals show up on the right field, and the global error toast shows the message.
 */
export function VendorFormDialog({ open, vendor, onClose, initialValues, hint, onCreated }: Props) {
  // The values the form started from: used to send only what changed and to leave an untouched phone alone.
  const saved = vendor ? vendorToFormValues(vendor) : null;

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<VendorFormValues, VendorFormContext>({
    resolver: vendorResolver,
    context: { saved },
    defaultValues: VENDOR_FORM_DEFAULTS,
    mode: "onTouched",
  });

  const queryClient = useQueryClient();
  const createVendor = useCreateVendor();
  const updateVendor = useUpdateVendor();
  const guard = useDiscardGuard({ hasChanges: isDirty, isBusy: isSubmitting, onClose });

  // Every time the dialog opens it starts from the vendor's saved values (or empty), never from stale text.
  // The prefill is compared by content, so a parent re-render never wipes what the user is typing.
  const prefill = JSON.stringify(initialValues ?? {});
  React.useEffect(() => {
    if (open) reset(vendor ? vendorToFormValues(vendor) : { ...VENDOR_FORM_DEFAULTS, ...(JSON.parse(prefill) as Partial<VendorFormValues>) });
  }, [open, vendor, prefill, reset]);

  const gstin = register("gstin");

  const onSubmit = async (values: VendorFormValues) => {
    try {
      if (vendor) {
        const input = saved ? toUpdateVendorInput(values, saved) : null;
        if (!input) {
          guard.closeNow(); // nothing changed: no request
          return;
        }
        await updateVendor.mutateAsync({ id: vendor.id, input });
      } else {
        const created = await createVendor.mutateAsync(toCreateVendorInput(values));
        onCreated?.(created.data);
      }
      guard.closeNow();
    } catch (error) {
      const failure = mapVendorError(error);
      Object.entries(failure.fieldErrors).forEach(([field, message], index) =>
        setError(field as keyof VendorFormValues, { type: "server", message }, { shouldFocus: index === 0 }),
      );
      if (failure.gone) {
        void queryClient.invalidateQueries({ queryKey: vendorKeys.all });
        guard.closeNow();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && guard.requestClose()}>
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <DialogHeader>
            <DialogTitle>{vendor ? "Edit Vendor" : "Add Vendor"}</DialogTitle>
            <DialogDescription>{hint ?? "GSTIN and phone numbers are also used to auto-match scanned distributor bills."}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 py-4">
            <FormInput
              label="Name"
              required
              autoFocus
              autoComplete="off"
              placeholder="MONDAL AGENCY"
              maxLength={VENDOR_LIMITS.name}
              disabled={isSubmitting}
              error={errors.name?.message}
              {...register("name")}
            />
            <FormInput
              label="GSTIN"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="19ATGPM5239D1ZC"
              maxLength={VENDOR_LIMITS.gstin}
              disabled={isSubmitting}
              error={errors.gstin?.message}
              {...gstin}
              onChange={(event) => {
                event.target.value = event.target.value.toUpperCase();
                return gstin.onChange(event);
              }}
            />
            <FormInput
              label="Phone"
              type="tel"
              autoComplete="off"
              inputMode="tel"
              placeholder="+918436657095"
              maxLength={VENDOR_LIMITS.phone}
              disabled={isSubmitting}
              error={errors.phone?.message}
              {...register("phone")}
            />
            <div className="grid gap-1.5">
              <Label htmlFor="vendor-address">Address</Label>
              <Textarea
                id="vendor-address"
                rows={2}
                maxLength={VENDOR_LIMITS.address}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.address)}
                {...register("address")}
              />
              {errors.address && (
                <p role="alert" className="text-[11px] font-medium text-destructive">
                  {errors.address.message}
                </p>
              )}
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
            submitLabel={vendor ? "Save Changes" : "Create Vendor"}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
