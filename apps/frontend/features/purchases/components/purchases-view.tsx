"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, FileText, Loader2, RefreshCw, SearchX, Upload } from "lucide-react";
import { SearchInput } from "@/components/common/search-input";
import { ListPagination } from "@/components/common/list-pagination";
import { StateMessage } from "@/components/common/state-message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useUrlListParams } from "@/hooks/use-url-list-params";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";
import { usePurchaseInvoices } from "../hooks/usePurchases";
import { STATUS_BADGE, STATUS_LABEL } from "../lib/invoice-status";
import {
  SEARCH_MAX_LENGTH,
  STATUS_OPTIONS,
  buildPurchaseListSearch,
  clampPage,
  hasActiveFilters,
  parsePurchaseListParams,
  toListPurchasesQuery,
  type PurchaseListParams,
  type PurchaseStatusFilter,
} from "../lib/purchase-list-params";
import { ScanBillDialog } from "./scan-bill-dialog";

const NOUN = { one: "invoice", other: "invoices" };
const statusItems = STATUS_OPTIONS.map(({ value, label }) => ({ value, label }));

function describeError(error: unknown): { message: string; signIn: boolean } {
  if (error instanceof ApiError && error.status === 401) return { message: "Your session has expired. Please sign in again.", signIn: true };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to view purchase invoices.", signIn: false };
  return { message: getErrorFriendlyMessage(error), signIn: false };
}

export function PurchasesView({ canCreate }: { canCreate: boolean }) {
  const router = useRouter();
  const [uploadOpen, setUploadOpen] = React.useState(false);

  const { params, update, reset, hrefFor } = useUrlListParams<PurchaseListParams>(parsePurchaseListParams, buildPurchaseListSearch);
  const { data, error, isPending, isError, isFetching, isPlaceholderData, refetch } = usePurchaseInvoices(toListPurchasesQuery(params), { liveList: true });

  const filtersOn = hasActiveFilters(params);
  const invoices = data?.data ?? [];
  const pagination = data?.pagination;

  // A page past the end (rows were removed, or a hand-edited URL) moves to the last page. `replace` keeps Back clean.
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
    const { message, signIn } = describeError(error);
    body = (
      <StateMessage icon={AlertCircle} title="Couldn't load purchase invoices" text={message} role="alert" bordered={false}>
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
  } else if (invoices.length === 0) {
    body = filtersOn ? (
      <StateMessage icon={SearchX} title="No invoices match your search" text="Try a different invoice number or vendor, or clear the filters." bordered={false}>
        <Button type="button" variant="outline" onClick={reset}>
          Clear filters
        </Button>
      </StateMessage>
    ) : (
      <StateMessage
        icon={FileText}
        title="No purchase invoices yet"
        text={canCreate ? "Scan a distributor bill to create your first draft." : "Invoices scanned for your shop will appear here."}
        bordered={false}
      >
        {canCreate && (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="mr-1.5 size-4" /> Scan Bill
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
                <td className="py-3 pr-4 text-xs">{inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : "—"}</td>
                <td className="py-3 pr-4">₹{inv.totalAmount.toFixed(2)}</td>
                <td className="py-3 pr-4">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[inv.status] ?? ""}`}>
                    {STATUS_LABEL[inv.status] ?? inv.status}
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
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <FileText className="size-5 text-primary" /> Purchase Invoices
          </h1>
          <p className="text-sm text-muted-foreground">Upload distributor bills for OCR extraction, review drafts, and approve into stock.</p>
        </div>
        <div className="flex items-center gap-3">
          {isFetching && !isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
          {canCreate && (
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="mr-1.5 size-4" /> Scan Bill
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={params.search}
              onSearch={(search) => update({ search, page: 1 }, "replace")}
              placeholder="Search by invoice number or vendor..."
              maxLength={SEARCH_MAX_LENGTH}
              className="min-w-[220px] flex-1"
            />
            <Select
              value={params.status}
              items={statusItems}
              onValueChange={(value) => value && update({ status: value as PurchaseStatusFilter, page: 1 }, "push")}
            >
              <SelectTrigger aria-label="Filter by status" className="w-[190px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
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
          </div>
        </CardHeader>

        <CardContent className="px-0">
          <div className="px-6">{body}</div>
          {pagination && invoices.length > 0 && (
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

      <ScanBillDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onScanned={(invoiceId) => router.push(`/admin/purchases/${invoiceId}`)}
      />
    </div>
  );
}
