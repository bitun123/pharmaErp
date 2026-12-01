"use client";

import * as React from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { Store } from "lucide-react";
import type { Shop } from "@repo/contracts";
import { FormInput } from "@/components/fromInput/input";
import { ImagePicker } from "@/components/common/image-picker";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { FormSectionTitle, ShopFormFooter, ShopFormFrame } from "@/features/shops/components/shop-form-parts";
import { SHOP_LOGO_FOLDER } from "@/features/shops/lib/register-shop-form";
import { useLogoUpload } from "@/features/shops/hooks/useLogoUpload";
import { useUpdateMyShop } from "../hooks/useMyShop";
import {
  MY_SHOP_LIMITS,
  editMyShop,
  editMyShopResolver,
  editValuesFromShop,
  hasMyShopChanges,
  type EditMyShopFormValues,
} from "../lib/edit-my-shop-form";

type Props = {
  /** The shop being edited, as the server last sent it. */
  shop: Shop;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * "Edit my shop" in a right-hand sheet: name, address and logo. Only what the admin changed is sent.
 * The slug, status and administrator can only be changed by a Super Administrator.
 *
 * Mount a fresh one each time it opens (give it a new `key`): it keeps a snapshot of the shop to
 * compare against, so a background refresh cannot change what counts as "changed".
 */
export function MyShopEditSheet({ shop, open, onOpenChange }: Props) {
  const [initial] = React.useState(() => editValuesFromShop(shop));
  const hadLogo = initial.logoFileId !== "";

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<EditMyShopFormValues>({
    resolver: editMyShopResolver as unknown as Resolver<EditMyShopFormValues>,
    defaultValues: initial,
    mode: "onTouched",
  });

  // The logo that is already saved stays until the user replaces or removes it.
  const [keepCurrentLogo, setKeepCurrentLogo] = React.useState(hadLogo);
  const logo = useLogoUpload({
    folder: SHOP_LOGO_FOLDER,
    onFileIdChange: (fileId) => setValue("logoFileId", fileId ?? "", { shouldValidate: true }),
  });

  const updateShop = useUpdateMyShop();
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  const [formError, setFormError] = React.useState<{ message: string; signIn: boolean } | null>(null);
  const [gone, setGone] = React.useState(false);

  const values = useWatch({ control });
  const current: EditMyShopFormValues = {
    name: values.name ?? "",
    address: values.address ?? "",
    logoFileId: values.logoFileId ?? "",
  };
  const changed = hasMyShopChanges(initial, current);

  const closeNow = () => {
    setConfirmingDiscard(false);
    setFormError(null);
    logo.remove(); // cancels a running upload and deletes an upload that was never saved (the saved logo is untouched)
    onOpenChange(false);
  };

  // The X button, Esc and a click outside all end up here. Changes are never thrown away silently.
  const requestClose = () => {
    if (isSubmitting) return;
    if (changed || logo.file) setConfirmingDiscard(true);
    else closeNow();
  };

  const chooseLogo = (file: File) => {
    setKeepCurrentLogo(false);
    setValue("logoFileId", "", { shouldValidate: true }); // the saved logo is being replaced
    logo.pick(file);
  };

  const removeCurrentLogo = () => {
    setKeepCurrentLogo(false);
    setValue("logoFileId", "", { shouldValidate: true });
  };

  const onSubmit = async (formValues: EditMyShopFormValues) => {
    setFormError(null);
    if (logo.blocksSubmit || gone) return; // the button is disabled too; this covers pressing Enter in a field

    const result = await editMyShop(initial, formValues, updateShop.mutateAsync);

    if (result.ok === "unchanged") return;

    if (result.ok === true) {
      logo.markSaved(); // the shop owns the new file now, so closing must not delete it
      toast.add({ type: "success", title: "Shop updated", description: `${result.response.data.name} was saved.` });
      closeNow();
      return;
    }

    // Everything the user typed stays, and an uploaded logo is not uploaded again.
    const { failure } = result;
    const fields = Object.entries(failure.fieldErrors) as [keyof EditMyShopFormValues, string][];
    fields.forEach(([field, message], index) => {
      if (field === "name" || field === "address" || field === "logoFileId") setError(field, { type: "server", message }, { shouldFocus: index === 0 });
    });
    setFormError(failure.formError ? { message: failure.formError, signIn: failure.signIn } : null);
    if (failure.gone) setGone(true);
    if (failure.clearLogo) {
      logo.remove();
      setKeepCurrentLogo(false);
    }
  };

  const addressLength = current.address.length;
  const disabled = isSubmitting || gone;

  return (
    <ShopFormFrame
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
      title="Edit My Shop"
      description={`Change the details of ${initial.name}.`}
      onSubmit={handleSubmit(onSubmit)}
      formError={formError}
      footer={
        <ShopFormFooter
          confirmingDiscard={confirmingDiscard}
          onKeepEditing={() => setConfirmingDiscard(false)}
          onDiscard={closeNow}
          onCancel={requestClose}
          cancelDisabled={isSubmitting}
          submitDisabled={isSubmitting || logo.blocksSubmit || !changed || gone}
          submitBusy={isSubmitting || logo.status === "uploading"}
          submitLabel={logo.status === "uploading" ? "Uploading logo..." : "Save changes"}
          hint={!changed && !gone ? "Change something to save." : undefined}
        />
      }
    >
      <section className="space-y-4">
        <FormSectionTitle title="Shop details" text="The shop code, web address and status are managed by your Super Administrator." />

        <FormInput
          label="Shop name"
          required
          autoFocus
          autoComplete="off"
          placeholder="Central Pharmacy Branch 1"
          maxLength={MY_SHOP_LIMITS.name}
          disabled={disabled}
          leftIcon={<Store className="size-4" />}
          error={errors.name?.message}
          {...register("name")}
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-sm font-medium">
            <Label htmlFor="my-shop-address">Address</Label>
            <span className="text-[11px] font-normal text-muted-foreground">
              {addressLength}/{MY_SHOP_LIMITS.address}
            </span>
          </div>
          <Textarea
            id="my-shop-address"
            rows={3}
            autoComplete="off"
            placeholder="Street, area, city"
            maxLength={MY_SHOP_LIMITS.address}
            disabled={disabled}
            aria-invalid={Boolean(errors.address)}
            className="min-h-20 resize-none"
            {...register("address")}
          />
          {errors.address?.message && <p role="alert" className="text-[11px] font-medium text-destructive">{errors.address.message}</p>}
        </div>

        <div className="space-y-1.5">
          <Label>Logo</Label>
          <ImagePicker
            file={logo.file}
            status={logo.status}
            error={logo.error}
            canRetry={logo.canRetry}
            onPick={chooseLogo}
            onRemove={logo.remove}
            onRetry={logo.retry}
            current={keepCurrentLogo && hadLogo ? { url: shop.logo ?? "", label: "Current logo" } : null}
            onRemoveCurrent={removeCurrentLogo}
            disabled={disabled}
            label="Add a shop logo"
          />
          {logo.status === "error" && <p className="text-[11px] text-muted-foreground">Retry or remove the logo to continue.</p>}
          {errors.logoFileId?.message && <p role="alert" className="text-[11px] font-medium text-destructive">{errors.logoFileId.message}</p>}
        </div>
      </section>
    </ShopFormFrame>
  );
}
