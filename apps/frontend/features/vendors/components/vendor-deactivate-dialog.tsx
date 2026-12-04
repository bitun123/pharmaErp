"use client";

import { AlertCircle } from "lucide-react";
import type { Vendor } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { useUpdateVendor } from "../hooks/useVendors";

type Props = { vendor: Vendor; open: boolean; onOpenChange: (open: boolean) => void };

/** Asks before a vendor is turned off, because bills from an inactive vendor may stop matching. Mount with a new `key` each time. */
export function VendorDeactivateDialog({ vendor, open, onOpenChange }: Props) {
  const mutation = useUpdateVendor();

  const handleOpenChange = (next: boolean) => {
    if (mutation.isPending) return;
    onOpenChange(next);
  };

  const confirm = () => {
    if (mutation.isPending) return;
    mutation.mutate({ id: vendor.id, input: { isActive: false } }, { onSuccess: () => onOpenChange(false) });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent aria-label={`Deactivate ${vendor.name}`}>
        <DialogHeader>
          <DialogTitle>Deactivate {vendor.name}?</DialogTitle>
          <DialogDescription>
            An inactive vendor is left out of the vendor list on new bills, and scanned bills may stop matching it. Existing
            invoices are not changed. You can turn it on again at any time.
          </DialogDescription>
        </DialogHeader>

        {mutation.isError && (
          <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p>{getErrorFriendlyMessage(mutation.error)}</p>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={mutation.isPending} onClick={confirm}>
            {mutation.isPending ? "Deactivating..." : "Deactivate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
