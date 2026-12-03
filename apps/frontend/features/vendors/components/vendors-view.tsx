"use client";

import * as React from "react";
import Link from "next/link";
import { Edit2, ExternalLink, FileText, Loader2, MapPin, Phone, Plus, Receipt, Search, Truck } from "lucide-react";
import type { Vendor } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { usePurchaseInvoices } from "@/features/purchases/hooks/usePurchases";
import { useCreateVendor, useUpdateVendor, useVendors } from "../hooks/useVendors";

const STATUS_LABELS: Record<"all" | "true" | "false", string> = {
  all: "All Statuses",
  true: "Active Only",
  false: "Inactive Only",
};

export function VendorsView({
  canCreate,
  canUpdate,
}: {
  canCreate: boolean;
  canUpdate: boolean;
}) {
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [isActive, setIsActive] = React.useState<"all" | "true" | "false">("all");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Vendor | null>(null);
  const [selectedVendorId, setSelectedVendorId] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [gstin, setGstin] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [address, setAddress] = React.useState("");

  React.useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error } = useVendors({ page, limit: 20, search, isActive });
  const createMutation = useCreateVendor();
  const updateMutation = useUpdateVendor();

  const openCreate = () => {
    setEditing(null);
    setName("");
    setGstin("");
    setPhone("");
    setAddress("");
    setDialogOpen(true);
  };

  const openEdit = (vendor: Vendor) => {
    setEditing(vendor);
    setName(vendor.name);
    setGstin(vendor.gstin ?? "");
    setPhone(vendor.phone ?? "");
    setAddress(vendor.address ?? "");
    setDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      await updateMutation.mutateAsync({
        id: editing.id,
        input: {
          name: name.trim(),
          gstin: gstin.trim() || null,
          phone: phone.trim() || null,
          address: address.trim() || null,
        },
      });
    } else {
      await createMutation.mutateAsync({
        name: name.trim(),
        gstin: gstin.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
      });
    }
    setDialogOpen(false);
  };

  const vendors = data?.data ?? [];
  const selectedVendor = React.useMemo(
    () => vendors.find((v) => v.id === selectedVendorId) ?? null,
    [vendors, selectedVendorId],
  );
  const vendorInvoicesQuery = usePurchaseInvoices(
    { vendorId: selectedVendor?.id, page: 1, limit: 10 },
    { enabled: Boolean(selectedVendor?.id) },
  );
  const pagination = data?.pagination;
  const isSaving = createMutation.isPending || updateMutation.isPending;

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
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by vendor name, GSTIN, or phone..."
                className="pl-8"
              />
            </div>
            <Select
              value={isActive}
              onValueChange={(val) => {
                setIsActive((val as "all" | "true" | "false") ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue>{STATUS_LABELS[isActive]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="true">Active Only</SelectItem>
                <SelectItem value="false">Inactive Only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : isError ? (
            <div className="py-12 text-center text-sm text-destructive">
              {error instanceof Error ? error.message : "Failed to load vendors."}
            </div>
          ) : vendors.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No vendors found. Add your distributor to auto-match scanned purchase bills.
            </div>
          ) : (
            <div className="overflow-x-auto">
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
                    <tr
                      key={v.id}
                      onClick={() => setSelectedVendorId(v.id)}
                      className="cursor-pointer hover:bg-muted/40 transition-colors"
                    >
                      <td className="py-3 pr-4 font-medium">{v.name}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{v.gstin || "—"}</td>
                      <td className="py-3 pr-4">{v.phone || "—"}</td>
                      <td className="py-3 pr-4 max-w-[260px] truncate text-muted-foreground">{v.address || "—"}</td>
                      <td className="py-3 pr-4" onClick={(e) => e.stopPropagation()}>
                        <Switch
                          checked={v.isActive}
                          disabled={!canUpdate || updateMutation.isPending}
                          onCheckedChange={(checked) =>
                            updateMutation.mutate({ id: v.id, input: { isActive: checked } })
                          }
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
          )}

          {pagination && pagination.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm">
              <span className="text-muted-foreground">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={!pagination.hasPrevPage} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button variant="outline" size="sm" disabled={!pagination.hasNextPage} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right-side Vendor Details Drawer */}
      <Sheet open={Boolean(selectedVendor)} onOpenChange={(open) => !open && setSelectedVendorId(null)}>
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
                        const statusStyle =
                          inv.status === "APPROVED"
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : inv.status === "DRAFT"
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : inv.status === "PROCESSING"
                                ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                                : inv.status === "FAILED"
                                  ? "bg-destructive/15 text-destructive"
                                  : "bg-muted text-muted-foreground";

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
                                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyle}`}>
                                      {inv.status}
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
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>{editing ? "Edit Vendor" : "Add Vendor"}</DialogTitle>
              <DialogDescription>
                GSTIN and phone numbers are also used to auto-match scanned distributor bills.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid gap-1.5">
                <Label htmlFor="vendor-name">Name *</Label>
                <Input id="vendor-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="MONDAL AGENCY" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="vendor-gstin">GSTIN</Label>
                <Input id="vendor-gstin" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="19ATGPM5239D1ZC" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="vendor-phone">Phone</Label>
                <Input id="vendor-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+918436657095" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="vendor-address">Address</Label>
                <Textarea id="vendor-address" rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving || !name.trim()}>
                {isSaving && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                {editing ? "Save Changes" : "Create Vendor"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
