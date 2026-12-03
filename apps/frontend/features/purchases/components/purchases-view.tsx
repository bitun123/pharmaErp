"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, FileText, Loader2, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useVendors } from "@/features/vendors/hooks/useVendors";
import { usePurchaseInvoices, useScanBill } from "../hooks/usePurchases";

const STATUS_BADGE: Record<string, string> = {
  PROCESSING: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  DRAFT: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  APPROVED: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  REJECTED: "bg-muted text-muted-foreground",
  FAILED: "bg-destructive/15 text-destructive",
};

const STATUS_FILTER_LABELS: Record<"all" | "PROCESSING" | "DRAFT" | "APPROVED" | "REJECTED" | "FAILED", string> = {
  all: "All Statuses",
  PROCESSING: "Processing",
  DRAFT: "Draft (Review)",
  APPROVED: "Approved",
  FAILED: "Failed",
  REJECTED: "Rejected",
};

export function PurchasesView({ canCreate }: { canCreate: boolean }) {
  const router = useRouter();
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<"all" | "PROCESSING" | "DRAFT" | "APPROVED" | "REJECTED" | "FAILED">("all");

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [file, setFile] = React.useState<File | null>(null);
  const [vendorId, setVendorId] = React.useState("");
  const [note, setNote] = React.useState("");

  React.useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error } = usePurchaseInvoices({ page, limit: 15, search, status });
  const { data: vendorsData } = useVendors({ page: 1, limit: 100, isActive: "true" });
  const scanMut = useScanBill();

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    const res = await scanMut.mutateAsync({
      file,
      vendorId: vendorId || undefined,
      note: note.trim() || undefined,
    });
    setUploadOpen(false);
    setFile(null);
    setNote("");
    router.push(`/admin/purchases/${res.data.id}`);
  };

  const invoices = data?.data ?? [];
  const pagination = data?.pagination;
  const vendors = vendorsData?.data ?? [];
  const selectedVendorName = vendors.find((v) => v.id === vendorId)?.name;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <FileText className="size-5 text-primary" /> Purchase Invoices
          </h1>
          <p className="text-sm text-muted-foreground">Upload distributor bills for OCR extraction, review drafts, and approve into stock.</p>
        </div>
        {canCreate && (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="mr-1.5 size-4" /> Scan Bill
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
                placeholder="Search by invoice number or vendor..."
                className="pl-8"
              />
            </div>
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus((v as typeof status) ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[170px]">
                <SelectValue>{STATUS_FILTER_LABELS[status]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="PROCESSING">Processing</SelectItem>
                <SelectItem value="DRAFT">Draft (Review)</SelectItem>
                <SelectItem value="APPROVED">Approved</SelectItem>
                <SelectItem value="FAILED">Failed</SelectItem>
                <SelectItem value="REJECTED">Rejected</SelectItem>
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
              {error instanceof Error ? error.message : "Failed to load purchase invoices."}
            </div>
          ) : invoices.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No purchase invoices yet. Click &ldquo;Scan Bill&rdquo; to upload a distributor invoice.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2.5 pr-4 font-medium">Invoice #</th>
                    <th className="py-2.5 pr-4 font-medium">Vendor</th>
                    <th className="py-2.5 pr-4 font-medium">Date</th>
                    <th className="py-2.5 pr-4 font-medium">Total</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 text-right font-medium">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-4 font-medium">{inv.invoiceNumber || "Pending OCR"}</td>
                      <td className="py-3 pr-4">{inv.vendor?.name || "Unmatched"}</td>
                      <td className="py-3 pr-4 text-xs">
                        {inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : "—"}
                      </td>
                      <td className="py-3 pr-4">₹{inv.totalAmount.toFixed(2)}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[inv.status] ?? ""}`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <Button variant="outline" size="sm" render={<Link href={`/admin/purchases/${inv.id}`} />}>
                          <Eye className="mr-1 size-3.5" /> Open
                        </Button>
                      </td>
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

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent>
          <form onSubmit={handleScan}>
            <DialogHeader>
              <DialogTitle>Scan Distributor Bill</DialogTitle>
              <DialogDescription>
                Upload a JPEG/PNG bill photo. OCR runs in the background and opens your draft for review.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid gap-1.5">
                <Label>Bill Image *</Label>
                <Input
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Vendor (optional — auto-detected from GSTIN/phone if blank)</Label>
                <Select value={vendorId} onValueChange={(v) => setVendorId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue>{selectedVendorName || "Auto-detect vendor"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Auto-detect vendor</SelectItem>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Note (optional)</Label>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Monthly restock..." />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={scanMut.isPending || !file}>
                {scanMut.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Upload &amp; Extract
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
