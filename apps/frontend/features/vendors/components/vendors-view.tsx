"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Edit2, ExternalLink, FileText, Loader2, MapPin, Phone, Plus, Receipt, RefreshCw, SearchX, Truck } from "lucide-react";
import type { Vendor } from "@repo/contracts";
import { ListPagination } from "@/components/common/list-pagination";
import { SearchInput } from "@/components/common/search-input";
import { StateMessage } from "@/components/common/state-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { usePurchaseInvoices } from "@/features/purchases/hooks/usePurchases";
import { STATUS_BADGE, STATUS_LABEL } from "@/features/purchases/lib/invoice-status";
import { useUrlListParams } from "@/hooks/use-url-list-params";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { useUpdateVendor, useVendors } from "../hooks/useVendors";
import {
  ACTIVE_OPTIONS,
  SEARCH_MAX_LENGTH,
  buildVendorListSearch,
  clampPage,
  hasActiveFilters,
  parseVendorListParams,
  toListVendorsQuery,
  type VendorActiveFilter,
  type VendorListParams,
} from "../lib/vendor-list-params";
import { VendorDeactivateDialog } from "./vendor-deactivate-dialog";
import { VendorFormDialog } from "./vendor-form-dialog";

const NOUN = { one: "vendor", other: "vendors" };
const activeItems = ACTIVE_OPTIONS.map(({ value, label }) => ({ value, label }));

function describeError(error: unknown): { message: string; signIn: boolean } {
  if (error instanceof ApiError && error.status === 401) return { message: "Your session has expired. Please sign in again.", signIn: true };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to view vendors.", signIn: false };
  return { message: getErrorFriendlyMessage(error), signIn: false };
}

export function VendorsView({
  canCreate,
  canUpdate,
}: {
  canCreate: boolean;
  canUpdate: boolean;
}) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Vendor | null>(null);
  // The opened vendor is kept as a copy, so the drawer stays open when the list changes page or filter.
  const [selected, setSelected] = React.useState<Vendor | null>(null);
  // `session` changes on every open, which gives each confirm dialog a fresh start.
  const [deactivating, setDeactivating] = React.useState<{ vendor: Vendor; session: number } | null>(null);
  const [deactivateOpen, setDeactivateOpen] = React.useState(false);

  const { params, update, reset, hrefFor } = useUrlListParams<VendorListParams>(parseVendorListParams, buildVendorListSearch);
  const { data, error, isPending, isError, isFetching, isPlaceholderData, refetch } = useVendors(toListVendorsQuery(params), { keepPrevious: true });
  const updateMutation = useUpdateVendor();

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (vendor: Vendor) => {
    setEditing(vendor);
    setDialogOpen(true);
  };

  const filtersOn = hasActiveFilters(params);
  const vendors = data?.data ?? [];
  const pagination = data?.pagination;
  // Newest copy from the list when the vendor is on this page, otherwise the copy taken when it was opened.
  const selectedVendor = selected ? (vendors.find((v) => v.id === selected.id) ?? selected) : null;
  const vendorInvoicesQuery = usePurchaseInvoices(
    { vendorId: selectedVendor?.id, page: 1, limit: 10 },
    { enabled: Boolean(selectedVendor?.id) },
  );

  // A page past the end (vendors removed, or a hand-edited URL) moves to the last page. `replace` keeps Back clean.
  React.useEffect(() => {
    if (!pagination || isPlaceholderData) return;
    const fixed = clampPage(params.page, pagination.totalPages);
    if (fixed !== params.page) update({ page: fixed }, "replace");
  }, [pagination, isPlaceholderData, params.page, update]);

  const toggleActive = (vendor: Vendor, checked: boolean) => {
    if (checked) {
      updateMutation.mutate({ id: vendor.id, input: { isActive: true } });
      return;
    }
    setDeactivating((previous) => ({ vendor, session: (previous?.session ?? 0) + 1 }));
    setDeactivateOpen(true);
  };
  const savingId = updateMutation.isPending ? updateMutation.variables?.id : undefined;

  let body: React.ReactNode;
  if (isPending) {
    body = (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  } else if (isError) {
    const { message, signIn } = describeError(error);
    body = (
      <StateMessage icon={AlertCircle} title="Couldn't load vendors" text={message} role="alert" bordered={false}>
        {signIn ? (
          <Button render={<Link href="/signin" />}>Sign in</Button>
        ) : (
          <Button type="button" variant="outline" onClick={() => refetch()} disabled={isFetching} className="gap-2">
            <RefreshCw className={isFetching ? "size-4 animate-spin" : "size-4"} />
            Try again
          </Button>
        )}
      </StateMessage>
    );
  } else if (vendors.length === 0) {
    body = filtersOn ? (
      <StateMessage icon={SearchX} title="No vendors match your search" text="Try a different name, GSTIN or phone, or clear the filters." bordered={false}>
        <Button type="button" variant="outline" onClick={reset}>
          Clear filters
        </Button>
      </StateMessage>
    ) : (
      <StateMessage
        icon={Truck}
        title="No vendors yet"
        text={canCreate ? "Add your distributor to auto-match scanned purchase bills." : "Vendors added to your shop will appear here."}
        bordered={false}
      >
        {canCreate && (
          <Button onClick={openCreate}>
            <Plus className="mr-1.5 size-4" /> Add Vendor
          </Button>
        )}
      </StateMessage>
    );
  } else {
    body = (
      <div className={`overflow-x-auto transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="py-2.5 pr-4 font-medium">Vendor Name</th>
              <th className="py-2.5 pr-4 font-medium">GSTIN</th>
              <th className="py-2.5 pr-4 font-medium">Phone</th>
              <th className="py-2.5 pr-4 font-medium">Address</th>
              <th className="py-2.5 pr-4 font-medium">Active</th>
              {canUpdate && <th className="py-2.5 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {vendors.map((v) => (
              <tr key={v.id} onClick={() => setSelected(v)} className="cursor-pointer hover:bg-muted/40 transition-colors">
                <td className="py-3 pr-4 font-medium">{v.name}</td>
                <td className="py-3 pr-4 font-mono text-xs">{v.gstin || "—"}</td>
                <td className="py-3 pr-4">{v.phone || "—"}</td>
                <td className="py-3 pr-4 max-w-[260px] truncate text-muted-foreground">{v.address || "—"}</td>
                <td className="py-3 pr-4" onClick={(e) => e.stopPropagation()}>
                  <Switch
                    checked={v.isActive}
                    aria-label={`${v.name} is ${v.isActive ? "active" : "inactive"}`}
                    disabled={!canUpdate || savingId === v.id}
                    onCheckedChange={(checked) => toggleActive(v, checked)}
                  />
                </td>
                {canUpdate && (
                  <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(v)}>
                      <Edit2 className="mr-1 size-3.5" /> Edit
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Truck className="size-5 text-primary" /> Vendors
          </h1>
          <p className="text-sm text-muted-foreground">Manage medicine distributors and GSTIN/phone matching details.</p>
        </div>
        {canCreate && (
          <Button onClick={openCreate}>
            <Plus className="mr-1.5 size-4" /> Add Vendor
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={params.search}
              onSearch={(search) => update({ search, page: 1 }, "replace")}
              placeholder="Search by vendor name, GSTIN, or phone..."
              maxLength={SEARCH_MAX_LENGTH}
              className="min-w-[220px] flex-1"
            />
            <Select
              value={params.active}
              items={activeItems}
              onValueChange={(value) => value && update({ active: value as VendorActiveFilter, page: 1 }, "push")}
            >
              <SelectTrigger aria-label="Filter by status" className="w-[170px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTIVE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filtersOn && (
              <Button type="button" variant="ghost" size="sm" onClick={reset}>
                Clear filters
              </Button>
            )}
            {isFetching && !isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
          </div>
        </CardHeader>

        <CardContent className="px-0">
          <div className="px-6">{body}</div>
          {pagination && vendors.length > 0 && (
            <div className="mt-4">
              <ListPagination
                pagination={pagination}
                noun={NOUN}
                hrefForPage={(page) => hrefFor({ page })}
                onPageChange={(page) => update({ page }, "push")}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right-side Vendor Details Drawer */}
      <Sheet open={Boolean(selectedVendor)} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          {selectedVendor && (
            <>
              <SheetHeader className="border-b pb-4">
                <div className="flex items-start justify-between gap-3 pr-6">
                  <div>
                    <SheetTitle className="text-lg">{selectedVendor.name}</SheetTitle>
                    <SheetDescription className="mt-1 flex items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          selectedVendor.isActive
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {selectedVendor.isActive ? "Active" : "Inactive"}
                      </span>
                      <span className="text-xs">
                        Added {new Date(selectedVendor.createdAt).toLocaleDateString()}
                      </span>
                    </SheetDescription>
                  </div>
                  {canUpdate && (
                    <Button variant="outline" size="sm" onClick={() => openEdit(selectedVendor)}>
                      <Edit2 className="mr-1 size-3.5" /> Edit
                    </Button>
                  )}
                </div>
              </SheetHeader>

              <div className="space-y-6 p-4">
                <div className="space-y-3 rounded-lg border p-4 text-sm">
                  <div className="flex items-start gap-2.5">
                    <Receipt className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">GSTIN</p>
                      <p className="font-mono text-xs font-medium">{selectedVendor.gstin || "Not provided"}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Phone</p>
                      <p className="font-medium">{selectedVendor.phone || "Not provided"}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Address</p>
                      <p className="text-muted-foreground">{selectedVendor.address || "Not provided"}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold flex items-center gap-1.5">
                      <FileText className="size-4 text-primary" /> Purchase Invoice Bills
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      {vendorInvoicesQuery.data?.pagination?.total ?? 0} total
                    </span>
                  </div>

                  {vendorInvoicesQuery.isLoading ? (
                    <div className="space-y-2.5">
                      <Skeleton className="h-24 w-full" />
                      <Skeleton className="h-24 w-full" />
                    </div>
                  ) : vendorInvoicesQuery.isError ? (
                    <p className="text-xs text-destructive">Failed to load vendor invoices.</p>
                  ) : (vendorInvoicesQuery.data?.data ?? []).length === 0 ? (
                    <Card className="border-dashed">
                      <CardContent className="py-8 text-center text-xs text-muted-foreground">
                        No purchase invoices recorded for this vendor yet.
                      </CardContent>
                    </Card>
                  ) : (
                    <div className="space-y-3">
                      {(vendorInvoicesQuery.data?.data ?? []).map((inv) => {
                        const invWithCount = inv as typeof inv & { _count?: { items?: number } };
                        return (
                          <Link key={inv.id} href={`/admin/purchases/${inv.id}`} className="block group">
                            <Card className="transition-colors group-hover:border-primary/50 group-hover:bg-muted/30">
                              <CardContent className="flex items-center gap-3 p-3.5">
                                {inv.billImageUrl ? (
                                  <div className="size-14 shrink-0 overflow-hidden rounded-md border bg-muted/40">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={inv.billImageUrl}
                                      alt={`Invoice ${inv.invoiceNumber || inv.id}`}
                                      className="h-full w-full object-cover"
                                    />
                                  </div>
                                ) : (
                                  <div className="flex size-14 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground">
                                    <FileText className="size-5" />
                                  </div>
                                )}

                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="truncate font-semibold text-sm flex items-center gap-1">
                                      Invoice #{inv.invoiceNumber || "Pending OCR"}
                                      <ExternalLink className="size-3 text-muted-foreground opacity-70 group-hover:opacity-100" />
                                    </p>
                                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[inv.status] ?? ""}`}>
                                      {STATUS_LABEL[inv.status] ?? inv.status}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                                    <span>
                                      {inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : "No date"}
                                      {invWithCount._count?.items !== undefined ? ` • ${invWithCount._count.items} items` : ""}
                                    </span>
                                    <span className="font-semibold text-foreground text-sm">
                                      ₹{inv.totalAmount.toFixed(2)}
                                    </span>
                                  </div>
                                </div>
                              </CardContent>
                            </Card>
                          </Link>
                        );
                      })}
                      {(vendorInvoicesQuery.data?.pagination?.total ?? 0) > (vendorInvoicesQuery.data?.data.length ?? 0) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          render={<Link href={`/admin/purchases?q=${encodeURIComponent(selectedVendor.name)}`} />}
                        >
                          See all invoices
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {deactivating && (
        <VendorDeactivateDialog
          key={deactivating.session}
          vendor={deactivating.vendor}
          open={deactivateOpen}
          onOpenChange={setDeactivateOpen}
        />
      )}

      <VendorFormDialog open={dialogOpen} vendor={editing} onClose={() => setDialogOpen(false)} />
    </div>
  );
}
