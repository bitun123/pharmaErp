"use client";

import * as React from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { AtSign, Briefcase, Phone, User } from "lucide-react";
import { FormInput } from "@/components/fromInput/input";
import { toast } from "@/components/ui/toast";
import { FormSectionTitle, ShopFormFooter, ShopFormFrame } from "@/features/shops/components/shop-form-parts";
import { StaffPermissionsField } from "./staff-permissions-field";
import { useCreateStaff } from "../hooks/useStaff";
import {
  REGISTER_STAFF_DEFAULTS,
  STAFF_LIMITS,
  addedMessage,
  isRegisterStaffFormFilled,
  registerStaff,
  registerStaffResolver,
  type RegisterStaffFormValues,
} from "../lib/register-staff-form";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * "Add staff member" form in a right-hand sheet. Fields are handled by react-hook-form and validated with the
 * shared createStaffSchema (the same rules the backend uses). The new staff member gets an emailed link to
 * choose their own password. Backend refusals show up on the right field, or as a banner at the top.
 */
export function StaffRegisterSheet({ open, onOpenChange }: Props) {
  const {
    register,
    handleSubmit,
    control,
    reset,
    getValues,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterStaffFormValues>({
    resolver: registerStaffResolver as unknown as Resolver<RegisterStaffFormValues>,
    defaultValues: REGISTER_STAFF_DEFAULTS,
    mode: "onTouched",
  });

  const createStaff = useCreateStaff();
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  const [formError, setFormError] = React.useState<{ message: string; signIn: boolean } | null>(null);

  const closeNow = () => {
    setConfirmingDiscard(false);
    setFormError(null);
    reset(REGISTER_STAFF_DEFAULTS);
    onOpenChange(false);
  };

  // The X button, Esc and a click outside all end up here. Typed data is never thrown away silently.
  const requestClose = () => {
    if (isSubmitting) return;
    if (isRegisterStaffFormFilled(getValues())) setConfirmingDiscard(true);
    else closeNow();
  };

  const onSubmit = async (values: RegisterStaffFormValues) => {
    setFormError(null);
    const result = await registerStaff(values, createStaff.mutateAsync);

    if (result.ok) {
      toast.add({ type: "success", ...addedMessage(result.response.data) });
      closeNow();
      return;
    }

    // Everything the user typed stays.
    const { failure } = result;
    Object.entries(failure.fieldErrors).forEach(([field, message], index) =>
      setError(field as keyof RegisterStaffFormValues, { type: "server", message }, { shouldFocus: index === 0 }),
    );
    setFormError(failure.formError ? { message: failure.formError, signIn: failure.signIn } : null);
  };

  return (
    <ShopFormFrame
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
      title="Add Staff Member"
      description="They get an email with a link to choose their own password."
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
          submitDisabled={isSubmitting}
          submitBusy={isSubmitting}
          submitLabel="Add Staff Member"
        />
      }
    >
      <section className="space-y-4">
        <FormSectionTitle title="Staff details" text="The email is their sign-in and cannot be changed later." />

        <FormInput
          label="Full name"
          required
          autoFocus
          autoComplete="off"
          placeholder="Riya Patel"
          maxLength={STAFF_LIMITS.name}
          disabled={isSubmitting}
          leftIcon={<User className="size-4" />}
          error={errors.name?.message}
          {...register("name")}
        />

        <FormInput
          label="Email"
          type="email"
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          placeholder="riya@example.com"
          maxLength={STAFF_LIMITS.email}
          disabled={isSubmitting}
          leftIcon={<AtSign className="size-4" />}
          error={errors.email?.message}
          {...register("email")}
        />

        <FormInput
          label="Phone"
          type="tel"
          autoComplete="off"
          inputMode="tel"
          placeholder="+91 98765 43210"
          maxLength={STAFF_LIMITS.phone}
          disabled={isSubmitting}
          leftIcon={<Phone className="size-4" />}
          helperText="Optional."
          error={errors.phone?.message}
          {...register("phone")}
        />

        <FormInput
          label="Title"
          autoComplete="off"
          placeholder="Pharmacist"
          maxLength={STAFF_LIMITS.title}
          disabled={isSubmitting}
          leftIcon={<Briefcase className="size-4" />}
          helperText="Optional. Their role in the shop."
          error={errors.title?.message}
          {...register("title")}
        />
      </section>

      <Controller
        control={control}
        name="permissions"
        render={({ field }) => (
          <StaffPermissionsField
            value={field.value}
            onChange={field.onChange}
            disabled={isSubmitting}
            error={errors.permissions?.message}
          />
        )}
      />
    </ShopFormFrame>
  );
}
