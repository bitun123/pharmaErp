"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, Edit2, Loader2, MapPin, Pill, Plus, RefreshCw, SearchX, Trash2 } from "lucide-react";
import { MEDICINE_CATEGORIES, type Medicine } from "@repo/contracts";
import { ListPagination } from "@/components/common/list-pagination";
import { SearchInput } from "@/components/common/search-input";
import { StateMessage } from "@/components/common/state-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useUrlListParams } from "@/hooks/use-url-list-params";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { useMedicines } from "../hooks/useInventory";
import {
  SEARCH_MAX_LENGTH,
  buildMedicineListSearch,
  clampPage,
  hasActiveFilters,
  parseMedicineListParams,
  toListMedicinesQuery,
  type MedicineCategoryFilter,
  type MedicineListParams,
} from "../lib/medicine-list-params";
import { MedicineDeleteDialog } from "./medicine-delete-dialog";
import { MedicineFormDialog } from "./medicine-form-dialog";
import { MedicineLocationDialog } from "./medicine-location-dialog";

const NOUN = { one: "medicine", other: "medicines" };
const categoryItems = [
  { value: "all", label: "All categories" },
  ...MEDICINE_CATEGORIES.map((category) => ({ value: category, label: category })),
];

function describeError(error: unknown, what: string): { message: string; signIn: boolean } {
  if (error instanceof ApiError && error.status === 401) return { message: "Your session has expired. Please sign in again.", signIn: true };
  if (error instanceof ApiError && error.status === 403) return { message: `You don't have permission to view ${what}.`, signIn: false };
  return { message: getErrorFriendlyMessage(error), signIn: false };
}

function formatStockBreakdown(total: number, perPack: number, baseUnit: string) {
  const unit = baseUnit.toLowerCase();
  if (total <= 0) return { primary: `0 ${unit}`, detail: "Out of stock" };
  if (perPack <= 1) return { primary: `${total} ${unit}`, detail: `${total} × 1 ${unit}` };
  const boxes = Math.floor(total / perPack);
  const loose = total % perPack;
  const parts: string[] = [];
  if (boxes > 0) parts.push(`${boxes} ${boxes === 1 ? "box" : "boxes"}`);
  if (loose > 0) parts.push(`${loose} loose`);
  return {
    primary: parts.join(" + "),
    detail: `${total} ${unit} (${perPack}/box)`,
  };
}

export function MedicinesView({
  canCreate,
  canUpdate,
  canDelete,
}: {
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}) {
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Medicine | null>(null);
  const [locTarget, setLocTarget] = React.useState<Medicine | null>(null);
  const [delTarget, setDelTarget] = React.useState<Medicine | null>(null);

  const { params, update, reset, hrefFor } = useUrlListParams<MedicineListParams>(parseMedicineListParams, buildMedicineListSearch);
  const { data, error, isPending, isError, isFetching, isPlaceholderData, refetch } = useMedicines(toListMedicinesQuery(params), { keepPrevious: true });
  const filtersOn = hasActiveFilters(params);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (med: Medicine) => {
    setEditing(med);
    setFormOpen(true);
  };

  const openLocation = (med: Medicine) => setLocTarget(med);

  const medicines = data?.data ?? [];
  const pagination = data?.pagination;

  // A page past the end (medicines removed, or a hand-edited URL) moves to the last page. `replace` keeps Back clean.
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
    const { message, signIn } = describeError(error, "medicines");
    body = (
      <StateMessage icon={AlertCircle} title="Couldn't load medicines" text={message} role="alert" bordered={false}>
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
  } else if (medicines.length === 0) {
    body = filtersOn ? (
      <StateMessage icon={SearchX} title="No medicines match your search" text="Try a different name, brand, generic or barcode, or clear the filters." bordered={false}>
        <Button type="button" variant="outline" onClick={reset}>
          Clear filters
        </Button>
      </StateMessage>
    ) : (
      <StateMessage icon={Pill} title="No medicines yet" text={canCreate ? "Add a medicine, or approve a scanned purchase bill to create them." : "Medicines added to your shop will appear here."} bordered={false}>
        {canCreate && (
          <Button onClick={openCreate}>
            <Plus className="mr-1.5 size-4" /> Add Medicine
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
                    <th className="py-2.5 pr-4 font-medium">Category</th>
                    <th className="py-2.5 pr-4 font-medium">Items / Box</th>
                    <th className="py-2.5 pr-4 font-medium">MRP</th>
                    <th className="py-2.5 pr-4 font-medium">Stock (Boxes + Units)</th>
                    <th className="py-2.5 pr-4 font-medium">Location</th>
                    {(canUpdate || canDelete) && <th className="py-2.5 text-right font-medium">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {medicines.map((m) => {
                    const stockInfo = formatStockBreakdown(m.totalStock ?? 0, m.packSize || 1, m.baseUnit);
                    return (
                    <tr key={m.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{m.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {[m.strength, m.manufacturer].filter(Boolean).join(" • ") || "—"}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs">{m.category}</td>
                      <td className="py-3 pr-4 text-xs">
                        <span className="font-medium">{m.packSize}</span>{" "}
                        <span className="text-muted-foreground">{m.baseUnit.toLowerCase()} / box</span>
                      </td>
                      <td className="py-3 pr-4">{m.mrp ? `₹${Number(m.mrp).toFixed(2)}` : "—"}</td>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{stockInfo.primary}</div>
                        <div className="text-xs text-muted-foreground">
                          {stockInfo.detail} • {m.batchCount ?? 0} {(m.batchCount ?? 0) === 1 ? "batch" : "batches"}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {m.location
                          ? [m.location.rack && `R:${m.location.rack}`, m.location.shelf && `S:${m.location.shelf}`, m.location.binOrBox && `B:${m.location.binOrBox}`]
                              .filter(Boolean)
                              .join(" / ") || "—"
                          : "Unassigned"}
                      </td>
                      {(canUpdate || canDelete) && (
                        <td className="py-3 text-right space-x-1 whitespace-nowrap">
                          {canUpdate && (
                            <>
                              <Button variant="ghost" size="sm" onClick={() => openLocation(m)}>
                                <MapPin className="mr-1 size-3.5" /> Loc
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => openEdit(m)}>
                                <Edit2 className="mr-1 size-3.5" /> Edit
                              </Button>
                            </>
                          )}
                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDelTarget(m)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </td>
                      )}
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
            <Pill className="size-5 text-primary" /> Medicines
          </h1>
          <p className="text-sm text-muted-foreground">Shop medicine catalog, rack/shelf locations, and total stock.</p>
        </div>
        {canCreate && (
          <Button onClick={openCreate}>
            <Plus className="mr-1.5 size-4" /> Add Medicine
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={params.search}
              onSearch={(search) => update({ search, page: 1 }, "replace")}
              placeholder="Search by medicine name, brand, generic, or barcode..."
              maxLength={SEARCH_MAX_LENGTH}
              className="min-w-[220px] flex-1"
            />
            <Select
              value={params.category}
              items={categoryItems}
              onValueChange={(value) => value && update({ category: value as MedicineCategoryFilter, page: 1 }, "push")}
            >
              <SelectTrigger aria-label="Filter by category" className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categoryItems.map((option) => (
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
          {pagination && medicines.length > 0 && (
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

      <MedicineFormDialog open={formOpen} medicine={editing} onClose={() => setFormOpen(false)} />
      <MedicineLocationDialog medicine={locTarget} onClose={() => setLocTarget(null)} />
      <MedicineDeleteDialog medicine={delTarget} onClose={() => setDelTarget(null)} />
    </div>
  );
}
