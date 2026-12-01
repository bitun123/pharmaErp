"use client";

import * as React from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import { Mail, Phone } from "lucide-react";
import { FormInput } from "@/components/fromInput/input";
import type { Shop } from "@repo/contracts";
import { ImagePicker } from "@/components/common/image-picker";
import { toast } from "@/components/ui/toast";
import { useLogoUpload } from "../hooks/useLogoUpload";
import { useUpdateShop } from "../hooks/useShops";
import { editShop, editShopResolver, editValuesFromShop, hasEditChanges, type EditShopFormValues } from "../lib/edit-shop-form";
import { REGISTER_SHOP_DEFAULTS, REGISTER_SHOP_LIMITS, SHOP_LOGO_FOLDER, type RegisterShopFormValues } from "../lib/register-shop-form";
import type { ShopFormField } from "../lib/shop-form-errors";
import { AdminCell } from "./shop-parts";
import { FormSectionTitle, ShopDetailsFields, ShopFormFooter, ShopFormFrame } from "./shop-form-parts";

type Props = {
  /** The shop being edited, as the server last sent it. */
  shop: Shop;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** The fields the edit form owns. The admin's name and email are only displayed. */
const pickEditValues = (values: RegisterShopFormValues): EditShopFormValues => ({
  name: values.name,
  slug: values.slug,
  address: values.address,
  logoFileId: values.logoFileId,
  adminPhone: values.adminPhone,
});

/**
 * "Edit Shop" form in a right-hand sheet. It reuses the create form's parts and starts with the shop's
 * current values. Only the fields the user changed are sent. The administrator is shown read-only,
 * because the backend does not change an administrator's name, email or password here.
 *
 * Mount a fresh one each time it opens (give it a new `key`): it keeps a snapshot of the shop to
 * compare against, so a refresh of the shop in the background cannot change what counts as "changed".
 */
export function ShopEditSheet({ shop, open, onOpenChange }: Props) {
  const [initial] = React.useState(() => editValuesFromShop(shop));
  const hadLogo = initial.logoFileId !== "";

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterShopFormValues>({
    resolver: ((values: RegisterShopFormValues) => editShopResolver(pickEditValues(values))) as unknown as Resolver<RegisterShopFormValues>,
    defaultValues: {
      ...REGISTER_SHOP_DEFAULTS,
      ...initial,
      adminName: shop.admin?.name ?? "",
      adminEmail: shop.admin?.email ?? "",
    },
    mode: "onTouched",
  });

  // The logo that is already saved stays until the user replaces or removes it.
  const [keepCurrentLogo, setKeepCurrentLogo] = React.useState(hadLogo);
  const logo = useLogoUpload({
    folder: SHOP_LOGO_FOLDER,
    onFileIdChange: (fileId) => setValue("logoFileId", fileId ?? "", { shouldValidate: true }),
  });

  const updateShop = useUpdateShop(shop.id);
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  const [formError, setFormError] = React.useState<{ message: string; signIn: boolean } | null>(null);
  const [gone, setGone] = React.useState(false);

  const values = useWatch({ control });
  const current: EditShopFormValues = {
    name: values.name ?? "",
    slug: values.slug ?? "",
    address: values.address ?? "",
    logoFileId: values.logoFileId ?? "",
    adminPhone: values.adminPhone ?? "",
  };
  const changed = hasEditChanges(initial, current);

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

  const onSubmit = async (formValues: RegisterShopFormValues) => {
    setFormError(null);
    if (logo.blocksSubmit || gone) return; // the button is disabled too; this covers pressing Enter in a field

    const result = await editShop(initial, pickEditValues(formValues), updateShop.mutateAsync);

    if (result.ok === "unchanged") return;

    if (result.ok === true) {
      logo.markSaved(); // the shop owns the new file now, so closing must not delete it
      toast.add({ type: "success", title: "Shop updated", description: `${result.response.data.name} was saved.` });
      closeNow();
      return;
    }

    // Everything the user typed stays, and an uploaded logo is not uploaded again.
    const { failure } = result;
    const fields = Object.entries(failure.fieldErrors) as [ShopFormField, string][];
    fields.forEach(([field, message], index) => setError(field, { type: "server", message }, { shouldFocus: index === 0 }));
    setFormError(failure.formError ? { message: failure.formError, signIn: failure.signIn } : null);
    if (failure.gone) setGone(true);
    if (failure.clearLogo) {
      logo.remove();
      setKeepCurrentLogo(false);
    }
  };

  const admin = shop.admin;

  return (
    <ShopFormFrame
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}
      title="Edit Shop"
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
      <ShopDetailsFields
        register={register}
        control={control}
        errors={errors}
        disabled={isSubmitting || gone}
        slugHelp="Lowercase letters, numbers and hyphens. It must be unique."
        logoFailed={logo.status === "error"}
        logoField={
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
            disabled={isSubmitting || gone}
            label="Add a shop logo"
          />
        }
      />

      <hr className="border-border" />

      {/* ---- Administrator (read only) ---- */}
      <section className="space-y-3">
        <FormSectionTitle title="Shop administrator" text="Only the phone number can be changed here." />
        {admin?.name?.trim() ? (
          <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
            <AdminCell name={admin.name.trim()} />
            <dl className="space-y-2 text-sm">
              <div className="flex items-start gap-2">
                <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <dd className="min-w-0 break-all">{admin.email || "—"}</dd>
              </div>
            </dl>
            <FormInput
              label="Admin phone"
              type="tel"
              autoComplete="off"
              inputMode="tel"
              placeholder="+91 98765 43210"
              maxLength={REGISTER_SHOP_LIMITS.phone}
              disabled={isSubmitting || gone}
              leftIcon={<Phone className="size-4" />}
              helperText="Optional. Shown as the shop's contact number. Empty it to remove it."
              error={errors.adminPhone?.message}
              {...register("adminPhone")}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No administrator is assigned to this shop.</p>
        )}
      </section>
    </ShopFormFrame>
  );
}
