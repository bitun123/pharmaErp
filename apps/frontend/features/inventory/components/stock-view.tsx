"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, Boxes, Loader2, Plus, RefreshCw, SearchX, Upload } from "lucide-react";
import { ListPagination } from "@/components/common/list-pagination";
import { SearchInput } from "@/components/common/search-input";
import { StateMessage } from "@/components/common/state-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useUrlListParams } from "@/hooks/use-url-list-params";
import { ApiError } from "@/lib/client";
import { CSV_MAX_BYTES, hasCsvDataRows, validateCsvFile } from "@/lib/csv-file";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { formatBytes } from "@/lib/image-file";
import type { BulkStockResponse } from "../api/inventory.api";
import { useBulkStockUpdate, useStockList } from "../hooks/useInventory";
import {
  EXPIRY_OPTIONS,
  LEVEL_OPTIONS,
  SEARCH_MAX_LENGTH,
  buildStockListSearch,
  clampPage,
  hasActiveFilters,
  parseStockListParams,
  toListStockQuery,
  type StockExpiryFilter,
  type StockLevelFilter,
  type StockListParams,
} from "../lib/stock-list-params";
import { StockManualDialog } from "./stock-manual-dialog";

const NOUN = { one: "batch", other: "batches" };
const CSV_TEMPLATE = "medicineName,batchNumber,quantity,mrp,expiryRaw\n";
const expiryItems = EXPIRY_OPTIONS.map(({ value, label }) => ({ value, label }));
const levelItems = LEVEL_OPTIONS.map(({ value, label }) => ({ value, label }));

function describeError(error: unknown, what: string): { message: string; signIn: boolean } {
  if (error instanceof ApiError && error.status === 401) return { message: "Your session has expired. Please sign in again.", signIn: true };
  if (error instanceof ApiError && error.status === 403) return { message: `You don't have permission to view ${what}.`, signIn: false };
  return { message: getErrorFriendlyMessage(error), signIn: false };
}

export function StockView({ canUpdate }: { canUpdate: boolean }) {
  const [manualOpen, setManualOpen] = React.useState(false);

  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkMode, setBulkMode] = React.useState<"SET" | "ADJUST">("SET");
  const [csvFile, setCsvFile] = React.useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = React.useState(0);
  const [csvText, setCsvText] = React.useState(CSV_TEMPLATE);
  const [bulkResult, setBulkResult] = React.useState<BulkStockResponse | null>(null);
  const [bulkError, setBulkError] = React.useState<string | null>(null);

  const { params, update, reset, hrefFor } = useUrlListParams<StockListParams>(parseStockListParams, buildStockListSearch);
  const { data, error, isPending, isError, isFetching, isPlaceholderData, refetch } = useStockList(toListStockQuery(params));
  const bulkMut = useBulkStockUpdate();
  const filtersOn = hasActiveFilters(params);

  const openBulk = () => {
    setBulkResult(null);
    setBulkError(null);
    setCsvFile(null);
    setCsvText(CSV_TEMPLATE);
    setFileInputKey((key) => key + 1);
    setBulkOpen(true);
  };

  // The dialog cannot be closed while the import is running, so the result is never lost.
  const handleBulkOpenChange = (open: boolean) => {
    if (!open && bulkMut.isPending) return;
    setBulkOpen(open);
  };

  const handleCsvFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setBulkResult(null);
    const problem = file ? validateCsvFile(file) : null;
    if (problem) {
      setBulkError(problem);
      setCsvFile(null);
      setFileInputKey((key) => key + 1); // clears the chosen file so the same one can be picked again
      return;
    }
    setBulkError(null);
    setCsvFile(file);
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkMut.isPending) return;
    if (!csvFile && !hasCsvDataRows(csvText)) {
      setBulkError("Add at least one data row under the header line, or choose a CSV file.");
      return;
    }
    setBulkError(null);
    setBulkResult(null);
    try {
      const res = await bulkMut.mutateAsync({ file: csvFile ?? undefined, csv: csvFile ? undefined : csvText, mode: bulkMode });
      setBulkResult(res);
    } catch (err) {
      setBulkError(getErrorFriendlyMessage(err));
    }
  };

  const stocks = data?.data ?? [];
  const pagination = data?.pagination;

  // A page past the end (stock removed, or a hand-edited URL) moves to the last page. `replace` keeps Back clean.
  React.useEffect(() => {
    if (!pagination || isPlaceholderData) return;
    const fixed = clampPage(params.page, pagination.totalPages);
    if (fixed !== params.page) update({ page: fixed }, "replace");
  }, [pagination, isPlaceholderData, params.page, update]);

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
    const { message, signIn } = describeError(error, "stock");
    body = (
      <StateMessage icon={AlertCircle} title="Couldn't load stock" text={message} role="alert" bordered={false}>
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
  } else if (stocks.length === 0) {
    body = filtersOn ? (
      <StateMessage icon={SearchX} title="No stock matches your filters" text="Try a different medicine, batch or vendor, or clear the filters." bordered={false}>
        <Button type="button" variant="outline" onClick={reset}>
          Clear filters
        </Button>
      </StateMessage>
    ) : (
      <StateMessage icon={Boxes} title="No stock yet" text={canUpdate ? "Add stock by hand, import a CSV, or approve a scanned purchase bill." : "Stock added to your shop will appear here."} bordered={false}>
        {canUpdate && (
          <Button onClick={() => setManualOpen(true)}>
            <Plus className="mr-1.5 size-4" /> Manual Stock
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
    );
  }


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
              onClick={openBulk}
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
            <SearchInput
              value={params.search}
              onSearch={(search) => update({ search, page: 1 }, "replace")}
              placeholder="Search medicine, batch, or vendor..."
              maxLength={SEARCH_MAX_LENGTH}
              className="min-w-[220px] flex-1"
            />
            <Select
              value={params.expiry}
              items={expiryItems}
              onValueChange={(value) => value && update({ expiry: value as StockExpiryFilter, page: 1 }, "push")}
            >
              <SelectTrigger aria-label="Filter by expiry" className="w-[210px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPIRY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={params.level}
              items={levelItems}
              onValueChange={(value) => value && update({ level: value as StockLevelFilter, page: 1 }, "push")}
            >
              <SelectTrigger aria-label="Filter by stock level" className="w-[190px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEVEL_OPTIONS.map((option) => (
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
          {pagination && stocks.length > 0 && (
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

      <StockManualDialog open={manualOpen} onClose={() => setManualOpen(false)} />

      <Dialog open={bulkOpen} onOpenChange={handleBulkOpenChange}>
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
                  <Input
                    key={fileInputKey}
                    type="file"
                    accept=".csv,text/csv"
                    disabled={bulkMut.isPending}
                    aria-invalid={Boolean(bulkError)}
                    onChange={handleCsvFileChange}
                  />
                  <p className="text-[11px] text-muted-foreground">CSV only, up to {formatBytes(CSV_MAX_BYTES)}.</p>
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
                  <Textarea rows={5} value={csvText} disabled={bulkMut.isPending} onChange={(e) => setCsvText(e.target.value)} className="font-mono text-xs" />
                </div>
              )}

              {bulkError && (
                <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive">
                  {bulkError}
                </p>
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
              <Button type="button" variant="outline" disabled={bulkMut.isPending} onClick={() => setBulkOpen(false)}>Close</Button>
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
