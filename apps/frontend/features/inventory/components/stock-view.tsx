"use client";

import * as React from "react";
import { AlertTriangle, Boxes, Loader2, Plus, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { BulkStockResponse } from "../api/inventory.api";
import {
  useBulkStockUpdate,
  useManualStockUpdate,
  useMedicines,
  useStockList,
} from "../hooks/useInventory";

const EXPIRY_LABELS: Record<"all" | "expired" | "expiringSoon" | "healthy", string> = {
  all: "All Expiry Statuses",
  expired: "Expired",
  expiringSoon: "Expiring ≤ 5 Days",
  healthy: "Healthy",
};

const LOW_STOCK_LABELS: Record<"all" | "true" | "false", string> = {
  all: "All Stock Levels",
  true: "Low Stock (< 10)",
  false: "Normal (≥ 10)",
};

export function StockView({ canUpdate }: { canUpdate: boolean }) {
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [expiryStatus, setExpiryStatus] = React.useState<"all" | "expired" | "expiringSoon" | "healthy">("all");
  const [lowStock, setLowStock] = React.useState<"all" | "true" | "false">("all");

  const [manualOpen, setManualOpen] = React.useState(false);
  const [medicineId, setMedicineId] = React.useState("");
  const [batchNumber, setBatchNumber] = React.useState("");
  const [mode, setMode] = React.useState<"ADJUST" | "SET">("ADJUST");
  const [quantity, setQuantity] = React.useState("0");
  const [expiryRaw, setExpiryRaw] = React.useState("");
  const [mrp, setMrp] = React.useState("");
  const [purchasePrice, setPurchasePrice] = React.useState("");

  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkMode, setBulkMode] = React.useState<"SET" | "ADJUST">("SET");
  const [csvFile, setCsvFile] = React.useState<File | null>(null);
  const [csvText, setCsvText] = React.useState("medicineName,batchNumber,quantity,mrp,expiryRaw\n");
  const [bulkResult, setBulkResult] = React.useState<BulkStockResponse | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error } = useStockList({ page, limit: 20, search, expiryStatus, lowStock });
  const { data: medsData } = useMedicines({ page: 1, limit: 100 });
  const manualMut = useManualStockUpdate();
  const bulkMut = useBulkStockUpdate();

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedQty = Number(quantity);
    if (!Number.isInteger(parsedQty)) return;
    await manualMut.mutateAsync({
      medicineId,
      batchNumber: batchNumber.trim(),
      mode,
      quantity: parsedQty,
      expiryRaw: expiryRaw.trim() || undefined,
      mrp: mrp.trim() ? Number(mrp) : undefined,
      purchasePrice: purchasePrice.trim() ? Number(purchasePrice) : undefined,
      reason: undefined,
    });
    setManualOpen(false);
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await bulkMut.mutateAsync({
      file: csvFile ?? undefined,
      csv: csvFile ? undefined : csvText,
      mode: bulkMode,
    });
    setBulkResult(res);
  };

  const stocks = data?.data ?? [];
  const pagination = data?.pagination;
  const medicines = medsData?.data ?? [];
  const selectedMedName = medicines.find((m) => m.id === medicineId)?.name;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Boxes className="size-5 text-primary" /> Batch Stock (FEFO)
          </h1>
          <p className="text-sm text-muted-foreground">Monitor batch quantities, expiry alerts (≤ 5 days), and low stock (&lt; 10).</p>
        </div>
        {canUpdate && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setBulkResult(null);
                setCsvFile(null);
                setBulkOpen(true);
              }}
            >
              <Upload className="mr-1.5 size-4" /> Bulk CSV
            </Button>
            <Button onClick={() => setManualOpen(true)}>
              <Plus className="mr-1.5 size-4" /> Manual Stock
            </Button>
          </div>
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
                placeholder="Search medicine, batch, or vendor..."
                className="pl-8"
              />
            </div>
            <Select
              value={expiryStatus}
              onValueChange={(v) => {
                setExpiryStatus((v as typeof expiryStatus) ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue>{EXPIRY_LABELS[expiryStatus]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Expiry Statuses</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="expiringSoon">Expiring ≤ 5 Days</SelectItem>
                <SelectItem value="healthy">Healthy</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={lowStock}
              onValueChange={(v) => {
                setLowStock((v as typeof lowStock) ?? "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue>{LOW_STOCK_LABELS[lowStock]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stock Levels</SelectItem>
                <SelectItem value="true">Low Stock (&lt; 10)</SelectItem>
                <SelectItem value="false">Normal (&ge; 10)</SelectItem>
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
              {error instanceof Error ? error.message : "Failed to load stock."}
            </div>
          ) : stocks.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No stock batches match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2.5 pr-4 font-medium">Medicine</th>
                    <th className="py-2.5 pr-4 font-medium">Batch</th>
                    <th className="py-2.5 pr-4 font-medium">Qty (Boxes + Units)</th>
                    <th className="py-2.5 pr-4 font-medium">Rate / MRP</th>
                    <th className="py-2.5 pr-4 font-medium">Expiry</th>
                    <th className="py-2.5 pr-4 font-medium">Vendor</th>
                    <th className="py-2.5 font-medium">Alerts</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {stocks.map((s) => {
                    const perBox = s.unitsPerPack || s.medicine.packSize || 1;
                    const boxes = perBox > 1 ? Math.floor(s.quantity / perBox) : s.quantity;
                    const loose = perBox > 1 ? s.quantity % perBox : 0;
                    const boxLabel =
                      perBox <= 1
                        ? `${s.quantity} ${s.medicine.baseUnit.toLowerCase()}`
                        : [
                            boxes > 0 ? `${boxes} ${boxes === 1 ? "box" : "boxes"}` : null,
                            loose > 0 ? `${loose} loose` : null,
                          ]
                            .filter(Boolean)
                            .join(" + ") || `0 ${s.medicine.baseUnit.toLowerCase()}`;

                    return (
                    <tr key={s.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{s.medicine.name}</div>
                        <div className="text-xs text-muted-foreground">{s.medicine.category} • {s.medicine.baseUnit}</div>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs">{s.batchNumber || s.normalizedBatch || "NO-BATCH"}</td>
                      <td className="py-3 pr-4">
                        <div className="font-semibold">{boxLabel}</div>
                        <div className="text-xs text-muted-foreground">
                          {s.quantity} {s.medicine.baseUnit.toLowerCase()} ({perBox}/box)
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        ₹{s.purchasePrice.toFixed(2)} / ₹{s.mrp.toFixed(2)}
                      </td>
                      <td className="py-3 pr-4 text-xs">{new Date(s.expiryDate).toLocaleDateString()}</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">{s.vendor?.name || "—"}</td>
                      <td className="py-3 space-x-1.5 whitespace-nowrap">
                        {s.expiryStatus === "EXPIRED" && (
                          <span className="inline-flex items-center rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-medium text-destructive">
                            EXPIRED
                          </span>
                        )}
                        {s.expiryStatus === "EXPIRING_SOON" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="size-3" /> ≤ 5d
                          </span>
                        )}
                        {s.isLowStock && (
                          <span className="inline-flex items-center rounded-full bg-orange-500/15 px-2 py-0.5 text-xs font-medium text-orange-600 dark:text-orange-400">
                            LOW STOCK
                          </span>
                        )}
                        {s.expiryStatus === "HEALTHY" && !s.isLowStock && (
                          <span className="text-xs text-muted-foreground">OK</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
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

      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent>
          <form onSubmit={handleManualSubmit}>
            <DialogHeader>
              <DialogTitle>Manual Stock Update</DialogTitle>
              <DialogDescription>Add a new batch or adjust an existing batch quantity without an invoice.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid gap-1.5">
                <Label>Medicine *</Label>
                <Select value={medicineId} onValueChange={(v) => setMedicineId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select medicine...">{selectedMedName || "Select medicine..."}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {medicines.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Batch Number</Label>
                  <Input value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder="B123" />
                </div>
                <div className="grid gap-1.5">
                  <Label>Mode</Label>
                  <Select value={mode} onValueChange={(v) => setMode((v as "ADJUST" | "SET") ?? "ADJUST")}>
                    <SelectTrigger><SelectValue>{mode === "ADJUST" ? "ADJUST (+/-)" : "SET (Exact)"}</SelectValue></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ADJUST">ADJUST (+/-)</SelectItem>
                      <SelectItem value="SET">SET (Exact)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Quantity *</Label>
                  <Input type="number" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Expiry (MM/YY)</Label>
                  <Input value={expiryRaw} onChange={(e) => setExpiryRaw(e.target.value)} placeholder="05/29" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Purchase Rate (₹)</Label>
                  <Input type="number" step="0.01" min={0} value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>MRP (₹)</Label>
                  <Input type="number" step="0.01" min={0} value={mrp} onChange={(e) => setMrp(e.target.value)} />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManualOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={manualMut.isPending || !medicineId}>
                {manualMut.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Save Stock
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-xl">
          <form onSubmit={handleBulkSubmit}>
            <DialogHeader>
              <DialogTitle>Bulk CSV Stock Update</DialogTitle>
              <DialogDescription>
                Upload a `.csv` file or paste CSV rows. Invalid rows are reported without failing valid rows.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 py-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>CSV File (optional)</Label>
                  <Input type="file" accept=".csv,text/csv" onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Default Mode</Label>
                  <Select value={bulkMode} onValueChange={(v) => setBulkMode((v as "SET" | "ADJUST") ?? "SET")}>
                    <SelectTrigger><SelectValue>{bulkMode === "SET" ? "SET (Exact)" : "ADJUST (+/-)"}</SelectValue></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SET">SET (Exact)</SelectItem>
                      <SelectItem value="ADJUST">ADJUST (+/-)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {!csvFile && (
                <div className="grid gap-1.5">
                  <Label>Or Paste CSV</Label>
                  <Textarea rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="font-mono text-xs" />
                </div>
              )}

              {bulkResult && (
                <div className="rounded-md border p-3 text-xs space-y-2">
                  <p className="font-medium">
                    Updated: {bulkResult.summary.updatedCount} | Failed: {bulkResult.summary.failedCount}
                  </p>
                  {bulkResult.errors.length > 0 && (
                    <ul className="max-h-28 overflow-y-auto space-y-1 text-destructive">
                      {bulkResult.errors.map((err) => (
                        <li key={err.row}>
                          Row {err.row} ({err.medicineName || "Unknown"}): {err.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBulkOpen(false)}>Close</Button>
              <Button type="submit" disabled={bulkMut.isPending}>
                {bulkMut.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
                Run Import
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
