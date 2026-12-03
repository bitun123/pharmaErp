"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ExternalLink, Loader2, RefreshCw, Save, XCircle } from "lucide-react";
import { MEDICINE_CATEGORIES, type MedicineCategory, type PurchaseInvoiceItem } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMedicines } from "@/features/inventory/hooks/useInventory";
import { useVendors } from "@/features/vendors/hooks/useVendors";
import {
  useApprovePurchaseInvoice,
  usePurchaseInvoice,
  useRejectPurchaseInvoice,
  useRetryBillOcr,
  useUpdatePurchaseItem,
} from "../hooks/usePurchases";

interface EditableRow {
  id: string;
  medicineId: string;
  medicineName: string;
  category: MedicineCategory;
  name: string;
  batchNumber: string;
  quantity: string;
  boxes: string;
  unitsPerPack: string;
  freeQty: string;
  purchasePrice: string;
  mrp: string;
  expiryDate: string;
  saveAlias: boolean;
}

function toDateInputValue(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function mapItemToRow(item: PurchaseInvoiceItem): EditableRow {
  const medWithCat = (item as PurchaseInvoiceItem & { medicine?: { category?: MedicineCategory } | null }).medicine;
  return {
    id: item.id,
    medicineId: item.medicineId ?? "",
    medicineName: "",
    category: medWithCat?.category ?? "TABLET",
    name: item.name,
    batchNumber: item.batchNumber ?? "",
    quantity: String(item.quantity),
    boxes: String(item.boxes),
    unitsPerPack: String(item.unitsPerPack || 10),
    freeQty: String(item.freeQty ?? 0),
    purchasePrice: String(item.purchasePrice ?? 0),
    mrp: String(item.mrp ?? 0),
    expiryDate: toDateInputValue(item.expiryDate),
    saveAlias: true,
  };
}

export function PurchaseDetailView({
  invoiceId,
  canUpdate,
  canApprove,
}: {
  invoiceId: string;
  canUpdate: boolean;
  canApprove: boolean;
}) {
  const { data, isLoading, isError, error } = usePurchaseInvoice(invoiceId);
  const { data: vendorsData } = useVendors({ page: 1, limit: 100, isActive: "true" });
  const { data: medsData } = useMedicines({ page: 1, limit: 100 });

  const updateItemMut = useUpdatePurchaseItem(invoiceId);
  const approveMut = useApprovePurchaseInvoice(invoiceId);
  const rejectMut = useRejectPurchaseInvoice(invoiceId);
  const retryMut = useRetryBillOcr(invoiceId);

  const invoice = data?.data;
  const vendors = vendorsData?.data ?? [];
  const medicines = medsData?.data ?? [];

  const [vendorId, setVendorId] = React.useState("");
  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [invoiceDate, setInvoiceDate] = React.useState("");
  const [totalAmount, setTotalAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [rows, setRows] = React.useState<EditableRow[]>([]);

  React.useEffect(() => {
    if (!invoice) return;
    setVendorId(invoice.vendorId ?? "");
    setInvoiceNumber(invoice.invoiceNumber ?? "");
    setInvoiceDate(toDateInputValue(invoice.invoiceDate));
    setTotalAmount(String(invoice.totalAmount ?? 0));
    setNote(invoice.note ?? "");
    setRows((invoice.items ?? []).map(mapItemToRow));
  }, [invoice]);

  const updateRow = (idx: number, patch: Partial<EditableRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSaveRow = async (row: EditableRow) => {
    await updateItemMut.mutateAsync({
      itemId: row.id,
      input: {
        medicineId: row.medicineId || null,
        category: row.category,
        name: row.name.trim(),
        batchNumber: row.batchNumber.trim(),
        quantity: Number(row.quantity) || 0,
        boxes: Number(row.boxes) || 0,
        unitsPerPack: Number(row.unitsPerPack) || 10,
        freeQty: Number(row.freeQty) || 0,
        purchasePrice: Number(row.purchasePrice) || 0,
        mrp: Number(row.mrp) || 0,
        expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      },
    });
  };

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorId || !invoiceNumber.trim() || !invoiceDate) return;
    await approveMut.mutateAsync({
      vendorId,
      invoiceNumber: invoiceNumber.trim(),
      invoiceDate: new Date(invoiceDate),
      totalAmount: totalAmount.trim() ? Number(totalAmount) : undefined,
      note: note.trim() || undefined,
      items: rows.map((r) => ({
        medicineId: r.medicineId || null,
        medicineName: !r.medicineId && r.medicineName.trim() ? r.medicineName.trim() : undefined,
        category: r.category,
        name: r.name.trim(),
        batchNumber: r.batchNumber.trim(),
        quantity: Number(r.quantity) || 0,
        boxes: Number(r.boxes) || 0,
        unitsPerPack: Number(r.unitsPerPack) || 10,
        freeQty: Number(r.freeQty) || 0,
        purchasePrice: Number(r.purchasePrice) || 0,
        mrp: Number(r.mrp) || 0,
        expiryDate: new Date(r.expiryDate),
        saveAlias: r.saveAlias,
      })),
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[520px] w-full" />
          <Skeleton className="h-[520px] w-full" />
        </div>
      </div>
    );
  }

  if (isError || !invoice) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : "Purchase invoice not found."}
        </CardContent>
      </Card>
    );
  }

  const isProcessing = invoice.status === "PROCESSING" || invoice.status === "UPLOADING";
  const isEditable = invoice.status === "DRAFT" || invoice.status === "FAILED";
  const selectedVendorName = vendors.find((v) => v.id === vendorId)?.name || invoice.vendor?.name;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" render={<Link href="/admin/purchases" />}>
            <ArrowLeft className="mr-1 size-4" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">
              Invoice {invoice.invoiceNumber ? `#${invoice.invoiceNumber}` : "Review"}
            </h1>
            <p className="text-xs text-muted-foreground">
              Status: <span className="font-semibold">{invoice.status}</span>
              {invoice.note ? ` • ${invoice.note}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {invoice.status === "FAILED" && (
            <Button variant="outline" size="sm" onClick={() => retryMut.mutate()} disabled={retryMut.isPending}>
              {retryMut.isPending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <RefreshCw className="mr-1.5 size-4" />}
              Retry OCR
            </Button>
          )}
          {isEditable && canApprove && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => rejectMut.mutate("Rejected during review")}
              disabled={rejectMut.isPending}
            >
              <XCircle className="mr-1.5 size-4" /> Reject
            </Button>
          )}
        </div>
      </div>

      {isProcessing && (
        <Card className="border-blue-500/30 bg-blue-500/5">
          <CardContent className="flex items-center gap-3 py-4 text-sm">
            <Loader2 className="size-5 animate-spin text-blue-600" />
            <span>Extracting bill details and items via PP-OCRv6 + Inngest... This page refreshes automatically.</span>
          </CardContent>
        </Card>
      )}

      <form onSubmit={handleApprove} className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Scanned Bill</CardTitle>
                {invoice.billImageUrl && (
                  <a
                    href={invoice.billImageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Open Full <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {invoice.billImageUrl ? (
                <div className="overflow-hidden rounded-md border bg-muted/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={invoice.billImageUrl} alt="Scanned bill" className="max-h-[420px] w-full object-contain" />
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-muted-foreground">No bill image attached.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Invoice Details</CardTitle>
              <CardDescription>Confirm vendor, invoice number, date, and net total before approving.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="grid gap-1.5">
                <Label>Vendor *</Label>
                <Select value={vendorId} onValueChange={(v) => setVendorId(v ?? "")} disabled={!isEditable}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select vendor...">
                      {selectedVendorName || "Select vendor..."}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Invoice Number *</Label>
                  <Input required disabled={!isEditable} value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Invoice Date *</Label>
                  <Input type="date" required disabled={!isEditable} value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Total Amount (₹)</Label>
                  <Input type="number" step="0.01" disabled={!isEditable} value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Note</Label>
                  <Input disabled={!isEditable} value={note} onChange={(e) => setNote(e.target.value)} />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-7">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Extracted Items ({rows.length})</CardTitle>
                  <CardDescription>
                    Link to an existing medicine or leave blank to auto-create on approval.
                  </CardDescription>
                </div>
                {isEditable && canApprove && (
                  <Button type="submit" disabled={approveMut.isPending || rows.length === 0 || !vendorId || !invoiceNumber || !invoiceDate}>
                    {approveMut.isPending ? (
                      <Loader2 className="mr-1.5 size-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-1.5 size-4" />
                    )}
                    Approve &amp; Update Stock
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {rows.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground">No items extracted yet.</p>
              ) : (
                rows.map((row, idx) => {
                  const matchedMed = medicines.find((m) => m.id === row.medicineId);
                  const linkedItem = (invoice.items ?? []).find((it) => it.id === row.id) as
                    | (PurchaseInvoiceItem & { medicine?: { name?: string } | null })
                    | undefined;
                  const medLabel = matchedMed?.name || linkedItem?.medicine?.name;

                  return (
                    <div key={row.id} className="rounded-lg border p-3 space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-12 items-end">
                        <div className="sm:col-span-4 grid gap-1">
                          <Label className="text-xs">Bill Name</Label>
                          <Input
                            disabled={!isEditable}
                            value={row.name}
                            onChange={(e) => updateRow(idx, { name: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="sm:col-span-4 grid gap-1">
                          <Label className="text-xs">Catalog Medicine</Label>
                          <Select
                            value={row.medicineId}
                            onValueChange={(v) => {
                              const nextId = v ?? "";
                              const selectedMed = medicines.find((m) => m.id === nextId);
                              updateRow(idx, {
                                medicineId: nextId,
                                ...(selectedMed ? { category: selectedMed.category } : {}),
                              });
                            }}
                            disabled={!isEditable}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="Auto-create new">
                                {row.medicineId ? medLabel || "Linked medicine" : "Auto-create new"}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="">Auto-create new</SelectItem>
                              {medicines.map((m) => (
                                <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="sm:col-span-2 grid gap-1">
                          <Label className="text-xs">Category</Label>
                          <Select
                            value={row.category}
                            onValueChange={(v) => updateRow(idx, { category: (v as MedicineCategory) ?? "TABLET" })}
                            disabled={!isEditable}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue>{row.category}</SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {MEDICINE_CATEGORIES.map((c) => (
                                <SelectItem key={c} value={c}>{c}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                          {isEditable && canUpdate && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 text-xs"
                              disabled={updateItemMut.isPending}
                              onClick={() => handleSaveRow(row)}
                            >
                              <Save className="mr-1 size-3" /> Save
                            </Button>
                          )}
                        </div>
                      </div>

                      {!row.medicineId && isEditable && (
                        <div className="grid gap-1">
                          <Label className="text-xs text-muted-foreground">Clean New Medicine Name (optional)</Label>
                          <Input
                            placeholder="e.g. ULICOL NASAL INHALER"
                            value={row.medicineName}
                            onChange={(e) => updateRow(idx, { medicineName: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-3 sm:grid-cols-7 gap-2">
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">Batch</Label>
                          <Input disabled={!isEditable} value={row.batchNumber} onChange={(e) => updateRow(idx, { batchNumber: e.target.value })} className="h-8 text-xs font-mono" />
                        </div>
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">Qty</Label>
                          <Input type="number" min={0} disabled={!isEditable} value={row.quantity} onChange={(e) => updateRow(idx, { quantity: e.target.value })} className="h-8 text-xs" />
                        </div>
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">Boxes</Label>
                          <Input type="number" min={0} disabled={!isEditable} value={row.boxes} onChange={(e) => updateRow(idx, { boxes: e.target.value })} className="h-8 text-xs" />
                        </div>
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">Free</Label>
                          <Input type="number" min={0} disabled={!isEditable} value={row.freeQty} onChange={(e) => updateRow(idx, { freeQty: e.target.value })} className="h-8 text-xs" />
                        </div>
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">Rate</Label>
                          <Input type="number" step="0.01" min={0} disabled={!isEditable} value={row.purchasePrice} onChange={(e) => updateRow(idx, { purchasePrice: e.target.value })} className="h-8 text-xs" />
                        </div>
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">MRP</Label>
                          <Input type="number" step="0.01" min={0} disabled={!isEditable} value={row.mrp} onChange={(e) => updateRow(idx, { mrp: e.target.value })} className="h-8 text-xs" />
                        </div>
                        <div className="grid gap-1">
                          <Label className="text-[11px] text-muted-foreground">Expiry *</Label>
                          <Input type="date" required disabled={!isEditable} value={row.expiryDate} onChange={(e) => updateRow(idx, { expiryDate: e.target.value })} className="h-8 text-xs" />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </form>
    </div>
  );
}
