"use client";

import * as React from "react";
import Link from "next/link";
import { Controller, useWatch, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { AlertCircle, Hash, Loader2, Store } from "lucide-react";
import { FormInput } from "@/components/fromInput/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { REGISTER_SHOP_LIMITS, type RegisterShopFormValues } from "../lib/register-shop-form";

/**
 * Pieces shared by the "Register New Shop" and "Edit Shop" sheets, so the two forms look and behave alike.
 */

export function FormSectionTitle({ title, text }: { title: string; text?: string }) {
  return (
    <div className="space-y-0.5">
      <h3 className="text-sm font-semibold">{title}</h3>
      {text && <p className="text-xs text-muted-foreground">{text}</p>}
    </div>
  );
}

type FrameProps = {
  open: boolean;
  /** Called with the new state when the sheet wants to open or close (X, Esc, outside click). */
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  /** A message for the top of the form, or null. */
  formError: { message: string; signIn: boolean } | null;
  footer: React.ReactNode;
  /** A wider panel with slightly smaller text, for forms with many fields. Other forms keep the default size. */
  wide?: boolean;
  children: React.ReactNode;
};

/** The right-hand sheet: header, error banner, scrolling body and a fixed footer. */
export function ShopFormFrame({ open, onOpenChange, title, description, onSubmit, formError, footer, wide = false, children }: FrameProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={`gap-0 p-0 data-[side=right]:w-full ${wide ? "data-[side=right]:sm:max-w-2xl" : "data-[side=right]:sm:max-w-lg"}`}
        aria-label={title}
      >
        <form onSubmit={onSubmit} noValidate className="flex h-full min-h-0 flex-col">
          <SheetHeader className="border-b border-border px-4 py-4 pr-14 sm:px-6">
            <SheetTitle className="text-base font-semibold">{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>

          {formError && (
            <div
              role="alert"
              className="mx-4 mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive sm:mx-6"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <p className="flex-1">
                {formError.message}
                {formError.signIn && (
                  <>
                    {" "}
                    <Link href="/signin" className="font-medium underline">
                      Sign in
                    </Link>
                  </>
                )}
              </p>
            </div>
          )}

          <div
            className={`min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6 ${
              wide ? "text-[13px] [&_input]:h-10 [&_input]:text-[13px] [&_label]:text-[13px]" : ""
            }`}
          >
            {children}
          </div>

          <div className="border-t border-border bg-popover px-4 py-3 sm:px-6">{footer}</div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

type FooterProps = {
  confirmingDiscard: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
  onCancel: () => void;
  cancelDisabled: boolean;
  submitDisabled: boolean;
  /** Show the spinner on the submit button. */
  submitBusy: boolean;
  submitLabel: string;
  /** Small text on the left, for example why Save is disabled. */
  hint?: string;
};

/**
 * Cancel + submit buttons, or the "Discard what you entered?" question.
 * The two states have different `key`s on purpose: without them React reuses the same button elements,
 * and the "Discard" button could still behave like the "Save" (submit) button it replaced.
 */
export function ShopFormFooter({
  confirmingDiscard,
  onKeepEditing,
  onDiscard,
  onCancel,
  cancelDisabled,
  submitDisabled,
  submitBusy,
  submitLabel,
  hint,
}: FooterProps) {
  if (confirmingDiscard) {
    return (
      <div key="discard-prompt" role="alertdialog" aria-label="Discard changes?" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-medium">Discard what you entered?</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none" onClick={onKeepEditing}>
            Keep editing
          </Button>
          <Button type="button" variant="destructive" className="h-10 flex-1 sm:flex-none" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div key="actions" className="flex flex-col gap-2 sm:flex-row sm:items-center">
      {hint && <p className="text-xs text-muted-foreground sm:mr-auto">{hint}</p>}
      <div className={hint ? "flex gap-2" : "flex flex-1 gap-2 sm:justify-end"}>
        <Button type="button" variant="outline" className="h-10 flex-1 sm:flex-none sm:px-5" onClick={onCancel} disabled={cancelDisabled}>
          Cancel
        </Button>
        <Button type="submit" className="h-10 flex-1 gap-2 sm:flex-none sm:px-5" disabled={submitDisabled}>
          {submitBusy && <Loader2 className="size-4 animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

type FieldsProps = {
  register: UseFormRegister<RegisterShopFormValues>;
  control: Control<RegisterShopFormValues>;
  errors: FieldErrors<RegisterShopFormValues>;
  disabled: boolean;
  /** The logo picker. Create and edit differ slightly (edit can show the current logo). */
  logoField: React.ReactNode;
  /** True when the logo upload failed, so a hint explains why Save is blocked. */
  logoFailed: boolean;
  slugHelp: string;
  /** Text under the "Shop is active" switch. Leave out to hide the switch (the edit form uses the Block / Unblock dialog). */
  activeHelp?: string;
};

/** Name, slug, address, logo and (create only) the active switch. */
export function ShopDetailsFields({ register, control, errors, disabled, logoField, logoFailed, slugHelp, activeHelp }: FieldsProps) {
  const addressLength = useWatch({ control, name: "address" }).length;

  return (
    <section className="space-y-4">
      <FormSectionTitle title="Shop details" />

      <FormInput
        label="Shop name"
        required
        autoFocus
        autoComplete="off"
        placeholder="Central Pharmacy Branch 1"
        maxLength={REGISTER_SHOP_LIMITS.name}
        disabled={disabled}
        leftIcon={<Store className="size-4" />}
        error={errors.name?.message}
        {...register("name")}
      />

      <FormInput
        label="Slug"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="central-pharmacy-branch-1"
        maxLength={REGISTER_SHOP_LIMITS.slug}
        disabled={disabled}
        leftIcon={<Hash className="size-4" />}
        helperText={slugHelp}
        error={errors.slug?.message}
        {...register("slug")}
      />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-sm font-medium">
          <Label htmlFor="shop-address">Address</Label>
          <span className="text-[11px] font-normal text-muted-foreground">
            {addressLength}/{REGISTER_SHOP_LIMITS.address}
          </span>
        </div>
        <Textarea
          id="shop-address"
          rows={3}
          autoComplete="off"
          placeholder="Street, area, city"
          maxLength={REGISTER_SHOP_LIMITS.address}
          disabled={disabled}
          aria-invalid={Boolean(errors.address)}
          className="min-h-20 resize-none"
          {...register("address")}
        />
        {errors.address?.message && <p role="alert" className="text-[11px] font-medium text-destructive">{errors.address.message}</p>}
      </div>

      <div className="space-y-1.5">
        <Label>Logo</Label>
        {logoField}
        {logoFailed && <p className="text-[11px] text-muted-foreground">Retry or remove the logo to continue.</p>}
        {errors.logoFileId?.message && <p role="alert" className="text-[11px] font-medium text-destructive">{errors.logoFileId.message}</p>}
      </div>

      {activeHelp !== undefined && (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
          <div className="space-y-0.5">
            <Label htmlFor="shop-active">Shop is active</Label>
            <p className="text-xs text-muted-foreground">{activeHelp}</p>
          </div>
          <Controller
            control={control}
            name="isActive"
            render={({ field }) => (
              <Switch id="shop-active" checked={field.value} onCheckedChange={field.onChange} disabled={disabled} aria-label="Shop is active" />
            )}
          />
        </div>
      )}
    </section>
  );
}
