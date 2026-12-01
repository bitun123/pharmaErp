"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REASON_LIMIT } from "@/features/shops/lib/shop-status";
import type { StaffActionFailure } from "../lib/staff-status";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  reasonRequired: boolean;
  placeholder: string;
  /** The button text, and the text while the request runs. */
  confirmLabel: string;
  pendingLabel: string;
  destructive: boolean;
  /** Sends the action. Never throws: a refusal comes back as `{ ok: false, failure }`. */
  onConfirm: (reason: string) => Promise<{ ok: true } | { ok: false; failure: StaffActionFailure }>;
  /** Called once the action worked, after the dialog closed. */
  onDone?: () => void;
};

/**
 * Asks for a reason, then runs a staff action (block, unblock or remove). Esc, a click outside and Cancel are
 * ignored while the request runs, so it can't be sent twice. A refusal keeps the dialog open with the reason kept.
 *
 * Mount a fresh one each time it opens (give it a new `key`) so it never keeps a half-typed reason from before.
 */
export function StaffReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  reasonRequired,
  placeholder,
  confirmLabel,
  pendingLabel,
  destructive,
  onConfirm,
  onDone,
}: Props) {
  const [reason, setReason] = React.useState("");
  const [failure, setFailure] = React.useState<StaffActionFailure | null>(null);
  const [gone, setGone] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  const handleOpenChange = (next: boolean) => {
    if (pending) return;
    onOpenChange(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || gone) return;
    setFailure(null);
    setPending(true);
    const result = await onConfirm(reason);
    setPending(false);

    if (result.ok) {
      onOpenChange(false);
      onDone?.();
      return;
    }
    setFailure(result.failure);
    if (result.failure.gone) setGone(true);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent aria-label={title}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          {failure?.formError && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <p className="flex-1">
                {failure.formError}
                {failure.signIn && (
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

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-sm font-medium">
              <Label htmlFor="staff-reason">{reasonRequired ? "Reason" : "Reason (optional)"}</Label>
              <span className="text-[11px] font-normal text-muted-foreground">
                {reason.length}/{REASON_LIMIT}
              </span>
            </div>
            <Textarea
              id="staff-reason"
              rows={3}
              autoFocus
              autoComplete="off"
              maxLength={REASON_LIMIT}
              placeholder={placeholder}
              value={reason}
              disabled={pending || gone}
              aria-invalid={Boolean(failure?.reasonError)}
              className="min-h-20 resize-none"
              onChange={(event) => {
                setReason(event.target.value);
                if (failure?.reasonError) setFailure({ ...failure, reasonError: null });
              }}
            />
            {failure?.reasonError && (
              <p role="alert" className="text-[11px] font-medium text-destructive">
                {failure.reasonError}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={() => handleOpenChange(false)}>
              {gone ? "Close" : "Cancel"}
            </Button>
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={pending || gone}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              {pending ? pendingLabel : confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
