"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Loader2 } from "lucide-react";
import type { Shop } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useSetShopStatus } from "../hooks/useShops";
import { REASON_LIMIT, changeShopStatus, statusActionFor, type StatusFailure } from "../lib/shop-status";

type Props = {
  /** The shop as the screen last knew it. Its state decides whether this blocks or unblocks. */
  shop: Shop;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Asks for a reason, then blocks or unblocks a shop. A reason is required to block and optional to unblock.
 *
 * Mount a fresh one each time it opens (give it a new `key`): the action is fixed when it opens, so a
 * background refresh of the shop cannot flip a half-typed "Block" into an "Unblock".
 */
export function ShopStatusDialog({ shop, open, onOpenChange }: Props) {
  const [action] = React.useState(() => statusActionFor(shop));
  const [reason, setReason] = React.useState("");
  const [failure, setFailure] = React.useState<StatusFailure | null>(null);
  const [gone, setGone] = React.useState(false);
  const mutation = useSetShopStatus(shop.id);
  const pending = mutation.isPending;

  // Esc, a click outside and Cancel are ignored while the request is running.
  const handleOpenChange = (next: boolean) => {
    if (pending) return;
    onOpenChange(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || gone) return;
    setFailure(null);

    const result = await changeShopStatus(action.nextIsActive, reason, mutation.mutateAsync);
    if (result.ok) {
      toast.add({
        type: "success",
        title: action.nextIsActive ? "Shop unblocked" : "Shop blocked",
        description: action.nextIsActive ? `${result.response.data.name} can be used again.` : `${result.response.data.name} was blocked and its users were signed out.`,
      });
      onOpenChange(false);
      return;
    }
    setFailure(result.failure);
    if (result.failure.gone) setGone(true);
  };

  const blocking = !action.nextIsActive;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent aria-label={action.title}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{action.title}</DialogTitle>
            <DialogDescription>
              {blocking
                ? `Blocking ${shop.name} signs out its administrator and staff right away. They cannot sign in again until it is unblocked.`
                : `Unblocking ${shop.name} lets its administrator and staff sign in again.`}
            </DialogDescription>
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
              <Label htmlFor="shop-status-reason">{action.reasonRequired ? "Reason" : "Reason (optional)"}</Label>
              <span className="text-[11px] font-normal text-muted-foreground">
                {reason.length}/{REASON_LIMIT}
              </span>
            </div>
            <Textarea
              id="shop-status-reason"
              rows={3}
              autoFocus
              autoComplete="off"
              maxLength={REASON_LIMIT}
              placeholder={blocking ? "Why is this shop being blocked?" : "Why is this shop being unblocked?"}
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
            <Button type="submit" variant={blocking ? "destructive" : "default"} disabled={pending || gone}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              {pending ? `${action.verb === "Block" ? "Blocking" : "Unblocking"}...` : action.verb}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
