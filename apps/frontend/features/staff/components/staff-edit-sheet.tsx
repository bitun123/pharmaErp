"use client";

import * as React from "react";
import { Controller, useForm, useWatch, type Resolver } from "react-hook-form";
import { Briefcase, Mail, Phone, User } from "lucide-react";
import type { Staff } from "@repo/contracts";
import { FormInput } from "@/components/fromInput/input";
import { toast } from "@/components/ui/toast";
import { FormSectionTitle, ShopFormFooter, ShopFormFrame } from "@/features/shops/components/shop-form-parts";
import { StaffPermissionsField } from "./staff-permissions-field";
import { useUpdateStaff } from "../hooks/useStaff";
import {
  editStaff,
  editStaffResolver,
  editValuesFromStaff,
  hasStaffChanges,
  type EditStaffFormValues,
} from "../lib/edit-staff-form";
import { STAFF_LIMITS } from "../lib/register-staff-form";

type Props = {
  /** The staff member being edited, as the server last sent them. */
  staff: Staff;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * "Edit staff member" form in a right-hand sheet: name, phone, title and what they can do. Only what the user changed is sent.
 * The email is shown but cannot be changed.
 *
 * Mount a fresh one each time it opens (give it a new `key`): it keeps a snapshot to compare against, so a
 * background refresh cannot change what counts as "changed".
 */
export function StaffEditSheet({ staff, open, onOpenChange }: Props) {
  const [initial] = React.useState(() => editValuesFromStaff(staff));

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<EditStaffFormValues>({
    resolver: editStaffResolver as unknown as Resolver<EditStaffFormValues>,
    defaultValues: initial,
    mode: "onTouched",
  });

  const updateStaff = useUpdateStaff(staff.id);
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  const [formError, setFormError] = React.useState<{ message: string; signIn: boolean } | null>(null);
  const [gone, setGone] = React.useState(false);

  const values = useWatch({ control });
  const current: EditStaffFormValues = {
    name: values.name ?? "",
    phone: values.phone ?? "",
    title: values.title ?? "",
    permissions: values.permissions ?? [],
  };
  const changed = hasStaffChanges(initial, current);

  const closeNow = () => {
    setConfirmingDiscard(false);
    setFormError(null);
    onOpenChange(false);
  };

  // The X button, Esc and a click outside all end up here. Changes are never thrown away silently.
  const requestClose = () => {
    if (isSubmitting) return;
    if (changed) setConfirmingDiscard(true);
    else closeNow();
  };

  const onSubmit = async (formValues: EditStaffFormValues) => {
    setFormError(null);
    if (gone) return;

    const result = await editStaff(initial, formValues, updateStaff.mutateAsync);
    if (result.ok === "unchanged") return;

    if (result.ok === true) {
      toast.add({ type: "success", title: "Staff member updated", description: `${result.response.data.name} was saved.` });
      closeNow();
      return;
    }

    // Everything the user typed stays.
    const { failure } = result;
    Object.entries(failure.fieldErrors).forEach(([field, message], index) => {
      if (field === "name" || field === "phone" || field === "title") setError(field, { type: "server", message }, { shouldFocus: index === 0 });
    });
    setFormError(failure.formError ? { message: failure.formError, signIn: failure.signIn } : null);
    if (failure.gone) setGone(true);
  };

  const disabled = isSubmitting || gone;

  return (
    <ShopFormFrame
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
      title="Edit Staff Member"
      description={`Change the details of ${initial.name}.`}
      onSubmit={handleSubmit(onSubmit)}
      wide
      formError={formError}
      footer={
        <ShopFormFooter
          confirmingDiscard={confirmingDiscard}
          onKeepEditing={() => setConfirmingDiscard(false)}
          onDiscard={closeNow}
          onCancel={requestClose}
          cancelDisabled={isSubmitting}
          submitDisabled={isSubmitting || !changed || gone}
          submitBusy={isSubmitting}
          submitLabel="Save changes"
          hint={!changed && !gone ? "Change something to save." : undefined}
        />
      }
    >
      <section className="space-y-4">
        <FormSectionTitle title="Staff details" />

        <FormInput
          label="Full name"
          required
          autoFocus
          autoComplete="off"
          maxLength={STAFF_LIMITS.name}
          disabled={disabled}
          leftIcon={<User className="size-4" />}
          error={errors.name?.message}
          {...register("name")}
        />

        <div className="space-y-1.5">
          <p className="text-sm font-medium">Email</p>
          <p className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm break-all">
            <Mail className="size-4 shrink-0 text-muted-foreground" />
            {staff.email}
          </p>
          <p className="text-[11px] text-muted-foreground">The email cannot be changed.</p>
        </div>

        <FormInput
          label="Phone"
          type="tel"
          autoComplete="off"
          inputMode="tel"
          placeholder="+91 98765 43210"
          maxLength={STAFF_LIMITS.phone}
          disabled={disabled}
          leftIcon={<Phone className="size-4" />}
          helperText="Optional. Empty it to remove it."
          error={errors.phone?.message}
          {...register("phone")}
        />

        <FormInput
          label="Title"
          autoComplete="off"
          placeholder="Pharmacist"
          maxLength={STAFF_LIMITS.title}
          disabled={disabled}
          leftIcon={<Briefcase className="size-4" />}
          helperText="Optional. Their role in the shop. Empty it to remove it."
          error={errors.title?.message}
          {...register("title")}
        />
      </section>

      <Controller
        control={control}
        name="permissions"
        render={({ field }) => (
          <StaffPermissionsField value={field.value} onChange={field.onChange} disabled={disabled} error={errors.permissions?.message} />
        )}
      />
    </ShopFormFrame>
  );
}
