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
import { useDeleteShop } from "../hooks/useShops";
import { removeShop } from "../lib/shop-delete";
import { REASON_LIMIT, type StatusFailure } from "../lib/shop-status";

type Props = {
  shop: Shop;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after the shop was deleted and the dialog closed (the details page uses it to leave the page). */
  onDeleted?: () => void;
};

/**
 * Asks for a reason (always required), then deletes a shop. Its administrator and staff are signed out right away.
 *
 * Mount a fresh one each time it opens (give it a new `key`) so it never keeps a half-typed reason from before.
 */
export function ShopDeleteDialog({ shop, open, onOpenChange, onDeleted }: Props) {
  const [reason, setReason] = React.useState("");
  const [failure, setFailure] = React.useState<StatusFailure | null>(null);
  const [gone, setGone] = React.useState(false);
  const mutation = useDeleteShop(shop.id);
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

    const result = await removeShop(reason, mutation.mutateAsync);
    if (result.ok) {
      toast.add({
        type: "success",
        title: "Shop deleted",
        description: `${shop.name} was deleted and its users were signed out.`,
      });
      onOpenChange(false);
      onDeleted?.();
      return;
    }
    setFailure(result.failure);
    if (result.failure.gone) setGone(true);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent aria-label="Delete shop">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Delete shop</DialogTitle>
            <DialogDescription>
              Deleting {shop.name} signs out its administrator and staff right away, and they cannot sign in again. The shop disappears from the list.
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
              <Label htmlFor="shop-delete-reason">Reason</Label>
              <span className="text-[11px] font-normal text-muted-foreground">
                {reason.length}/{REASON_LIMIT}
              </span>
            </div>
            <Textarea
              id="shop-delete-reason"
              rows={3}
              autoFocus
              autoComplete="off"
              maxLength={REASON_LIMIT}
              placeholder="Why is this shop being deleted?"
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
            <Button type="submit" variant="destructive" disabled={pending || gone}>
              {pending && <Loader2 className="size-4 animate-spin" />}
              {pending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
