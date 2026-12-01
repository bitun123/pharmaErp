"use client";

import * as React from "react";
import { useForm, type Resolver } from "react-hook-form";
import { AtSign, KeyRound, Phone, User } from "lucide-react";
import { ImagePicker } from "@/components/common/image-picker";
import { FormInput } from "@/components/fromInput/input";
import { toast } from "@/components/ui/toast";
import { useCreateShop } from "../hooks/useShops";
import { useLogoUpload } from "../hooks/useLogoUpload";
import {
  REGISTER_SHOP_DEFAULTS,
  REGISTER_SHOP_LIMITS,
  isRegisterShopFormFilled,
  registerShop,
  registerShopResolver,
  registeredMessage,
  SHOP_LOGO_FOLDER,
  type RegisterShopField,
  type RegisterShopFormValues,
} from "../lib/register-shop-form";
import { FormSectionTitle, ShopDetailsFields, ShopFormFooter, ShopFormFrame } from "./shop-form-parts";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * "Register New Shop" form in a right-hand sheet. Fields are handled by react-hook-form and
 * validated with the shared createShopSchema (the same rules the backend uses).
 * Submitting registers the shop with the logo's file id. Backend refusals show up on the right
 * field, or as a banner at the top when no single field is to blame.
 */
export function ShopRegisterSheet({ open, onOpenChange }: Props) {
  const {
    register,
    control,
    handleSubmit,
    reset,
    getValues,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterShopFormValues>({
    resolver: registerShopResolver as unknown as Resolver<RegisterShopFormValues>,
    defaultValues: REGISTER_SHOP_DEFAULTS,
    mode: "onTouched",
  });

  // The logo is uploaded as soon as it is picked. The returned file id goes into the form,
  // and is what the shop is registered with.
  const logo = useLogoUpload({
    folder: SHOP_LOGO_FOLDER,
    onFileIdChange: (fileId) => setValue("logoFileId", fileId ?? "", { shouldValidate: true }),
  });

  const createShop = useCreateShop();
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  const [formError, setFormError] = React.useState<{ message: string; signIn: boolean } | null>(null);

  const closeNow = () => {
    setConfirmingDiscard(false);
    setFormError(null);
    logo.remove(); // cancels a running upload and deletes an uploaded logo that was never saved
    reset(REGISTER_SHOP_DEFAULTS);
    onOpenChange(false);
  };

  // The X button, Esc and a click outside all end up here. Typed data is never thrown away silently.
  const requestClose = () => {
    if (isSubmitting) return;
    if (isRegisterShopFormFilled(getValues()) || logo.file) setConfirmingDiscard(true);
    else closeNow();
  };

  const onSubmit = async (values: RegisterShopFormValues) => {
    setFormError(null);
    if (logo.blocksSubmit) return; // the button is disabled too; this covers pressing Enter in a field

    const result = await registerShop(values, createShop.mutateAsync);

    if (result.ok) {
      logo.markSaved(); // the shop owns the file now, so closing must not delete it
      toast.add({ type: "success", ...registeredMessage(result.response) });
      closeNow();
      return;
    }

    // Everything the user typed stays, and an uploaded logo is not uploaded again.
    const { failure } = result;
    const fields = Object.entries(failure.fieldErrors) as [RegisterShopField, string][];
    fields.forEach(([field, message], index) => setError(field, { type: "server", message }, { shouldFocus: index === 0 }));
    setFormError(failure.formError ? { message: failure.formError, signIn: failure.signIn } : null);
    if (failure.clearLogo) logo.remove();
  };

  return (
    <ShopFormFrame
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
      title="Register New Shop"
      description="Add a pharmacy and the person who will manage it."
      onSubmit={handleSubmit(onSubmit)}
      formError={formError}
      footer={
        <ShopFormFooter
          confirmingDiscard={confirmingDiscard}
          onKeepEditing={() => setConfirmingDiscard(false)}
          onDiscard={closeNow}
          onCancel={requestClose}
          cancelDisabled={isSubmitting}
          submitDisabled={isSubmitting || logo.blocksSubmit}
          submitBusy={isSubmitting || logo.status === "uploading"}
          submitLabel={logo.status === "uploading" ? "Uploading logo..." : "Register Shop"}
        />
      }
    >
      <ShopDetailsFields
        register={register}
        control={control}
        errors={errors}
        disabled={isSubmitting}
        slugHelp="Optional. Lowercase letters, numbers and hyphens. Leave empty to create it from the shop name."
        activeHelp="Blocked shops cannot sign in or be used."
        logoFailed={logo.status === "error"}
        logoField={
          <ImagePicker
            file={logo.file}
            status={logo.status}
            error={logo.error}
            canRetry={logo.canRetry}
            onPick={logo.pick}
            onRemove={logo.remove}
            onRetry={logo.retry}
            disabled={isSubmitting}
            label="Add a shop logo"
          />
        }
      />

      <hr className="border-border" />

      {/* ---- Administrator ---- */}
      <section className="space-y-4">
        <FormSectionTitle title="Shop administrator" text="This person manages the shop and signs in with the email below." />

        <FormInput
          label="Admin name"
          required
          autoComplete="off"
          placeholder="Aarav Sharma"
          maxLength={REGISTER_SHOP_LIMITS.adminName}
          disabled={isSubmitting}
          leftIcon={<User className="size-4" />}
          error={errors.adminName?.message}
          {...register("adminName")}
        />

        <FormInput
          label="Admin email"
          type="email"
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          placeholder="aarav@example.com"
          disabled={isSubmitting}
          leftIcon={<AtSign className="size-4" />}
          error={errors.adminEmail?.message}
          {...register("adminEmail")}
        />

        <FormInput
          label="Admin phone"
          type="tel"
          autoComplete="off"
          inputMode="tel"
          placeholder="+91 98765 43210"
          maxLength={REGISTER_SHOP_LIMITS.phone}
          disabled={isSubmitting}
          leftIcon={<Phone className="size-4" />}
          helperText="Optional. Shown as the shop's contact number."
          error={errors.adminPhone?.message}
          {...register("adminPhone")}
        />

        <FormInput
          label="Admin password"
          type="password"
          // "new-password" stops the browser from filling in the Super Admin's own saved password.
          autoComplete="new-password"
          placeholder="At least 8 characters"
          maxLength={REGISTER_SHOP_LIMITS.password}
          disabled={isSubmitting}
          leftIcon={<KeyRound className="size-4" />}
          helperText="Optional. Leave empty and the admin gets an email link to choose their own password. If you set one, it is emailed to them."
          error={errors.adminPassword?.message}
          {...register("adminPassword")}
        />
      </section>
    </ShopFormFrame>
  );
}
