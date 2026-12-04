"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Ban, CheckCircle2, Loader2, Mail, Pencil, Phone, RefreshCw, SearchX, ShieldAlert, Trash2, UserX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { permissionLabel } from "../lib/staff-permissions";
import { CARD_CLASS, StateMessage, StatusBadge, formatShopDateTime } from "@/features/shops/components/shop-parts";
import { cn } from "@/lib/utils";
import { StaffDetailSkeleton } from "../components/staff-skeletons";
import { StaffEditSheet } from "../components/staff-edit-sheet";
import { StaffAvatar } from "../components/staff-parts";
import { StaffRemoveDialog } from "../components/staff-remove-dialog";
import { StaffStatusDialog } from "../components/staff-status-dialog";
import { useStaffMember } from "../hooks/useStaff";
import { STAFF_NOT_FOUND, describeStaffLoadError, isValidStaffIdentifier, type StaffLoadProblem } from "../lib/staff-detail";

const EMPTY = "—";
const LIST_PATH = "/admin/staff";

const PROBLEM_ICONS: Record<StaffLoadProblem["kind"], typeof UserX> = {
  "not-found": SearchX,
  unauthorized: ShieldAlert,
  forbidden: ShieldAlert,
  network: WifiOff,
  server: AlertCircle,
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm font-medium break-words">{children}</dd>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href={LIST_PATH}
      className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <ArrowLeft className="size-4" />
      Staff
    </Link>
  );
}

function ProblemView({ problem, onRetry, retrying }: { problem: StaffLoadProblem; onRetry: () => void; retrying: boolean }) {
  return (
    <div className="space-y-4">
      <BackLink />
      <section className={CARD_CLASS}>
        <StateMessage icon={PROBLEM_ICONS[problem.kind]} title={problem.title} text={problem.message} role="alert" bordered={false}>
          <div className="flex flex-wrap justify-center gap-2">
            {problem.retryable && (
              <Button type="button" variant="outline" onClick={onRetry} disabled={retrying} className="gap-2">
                <RefreshCw className={retrying ? "size-4 animate-spin" : "size-4"} />
                Try again
              </Button>
            )}
            {problem.kind === "unauthorized" && (
              <Link href="/signin" className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                Sign in
              </Link>
            )}
            <Link href={LIST_PATH} className="inline-flex h-8 items-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-primary/10">
              Back to staff
            </Link>
          </div>
        </StateMessage>
      </section>
    </div>
  );
}

/** One staff member's details. The id comes from the address: /admin/staff/<id>. */
export function StaffDetailPage({
  id,
  canUpdate = false,
  canDelete = false,
}: {
  id: string;
  canUpdate?: boolean;
  canDelete?: boolean;
}) {
  const router = useRouter();
  const valid = isValidStaffIdentifier(id);
  // Each counter changes on every open, which gives the sheet or dialog a fresh start.
  const [editSession, setEditSession] = React.useState(0);
  const [editOpen, setEditOpen] = React.useState(false);
  const [statusSession, setStatusSession] = React.useState(0);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [removeSession, setRemoveSession] = React.useState(0);
  const [removeOpen, setRemoveOpen] = React.useState(false);
  const { data, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useStaffMember(id);

  // An id that cannot exist is never requested.
  if (!valid) return <ProblemView problem={STAFF_NOT_FOUND} onRetry={() => {}} retrying={false} />;

  const problem = isError ? describeStaffLoadError(error) : null;
  const member = data?.data;

  // Nothing to show, or the member is gone / no longer allowed (even if an older copy is in memory).
  if (problem && (!member || problem.kind === "not-found" || problem.kind === "forbidden" || problem.kind === "unauthorized")) {
    return <ProblemView problem={problem} onRetry={() => refetch()} retrying={isFetching} />;
  }
  if (!member) return isPending || isFetching ? <StaffDetailSkeleton /> : <ProblemView problem={STAFF_NOT_FOUND} onRetry={() => {}} retrying={false} />;

  return (
    <div className="space-y-4 sm:space-y-6" aria-busy={isPlaceholderData}>
      <BackLink />

      <div className="flex flex-wrap items-center gap-4">
        <StaffAvatar name={member.name} className="size-16 text-lg" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">{member.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={member.isActive ? "active" : "blocked"} />
            {member.title && <span className="text-sm text-muted-foreground">{member.title}</span>}
          </div>
        </div>
        {isFetching && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" />}
        {(canUpdate || canDelete) && (
          <div className="flex flex-wrap items-center gap-2">
            {canUpdate && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 gap-2"
                  onClick={() => {
                    setEditSession((n) => n + 1);
                    setEditOpen(true);
                  }}
                >
                  <Pencil className="size-4" />
                  Edit
                </Button>
                <Button
                  type="button"
                  variant={member.isActive ? "destructive" : "outline"}
                  className="h-9 gap-2"
                  onClick={() => {
                    setStatusSession((n) => n + 1);
                    setStatusOpen(true);
                  }}
                >
                  {member.isActive ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
                  {member.isActive ? "Block" : "Unblock"}
                </Button>
              </>
            )}
            {canDelete && (
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-2 text-destructive hover:text-destructive"
                onClick={() => {
                  setRemoveSession((n) => n + 1);
                  setRemoveOpen(true);
                }}
              >
                <Trash2 className="size-4" />
                Remove
              </Button>
            )}
          </div>
        )}
      </div>

      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <p className="flex-1">Couldn&apos;t refresh. You are seeing the last details that loaded.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            Try again
          </Button>
        </div>
      )}

      {!member.isActive && (
        <div role="status" className="flex items-start gap-2 rounded-lg bg-error-container p-3 text-sm text-on-error-container">
          <Ban className="mt-0.5 size-4 shrink-0" />
          <p>This person is blocked. They cannot sign in until you unblock them.</p>
        </div>
      )}

      <section className={cn(CARD_CLASS, "p-4 sm:p-6")} aria-label="Staff information">
        <h2 className="text-base font-semibold">Staff information</h2>
        <dl className="mt-2 divide-y divide-border/60">
          <Field label="Full name">{member.name}</Field>
          <Field label="Email">
            <span className="inline-flex items-start gap-2">
              <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <a href={`mailto:${member.email}`} className="break-all text-primary hover:underline">
                {member.email}
              </a>
            </span>
          </Field>
          <Field label="Phone">
            <span className="inline-flex items-start gap-2">
              <Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              {member.phoneNumber || EMPTY}
            </span>
          </Field>
          <Field label="Title">{member.title || <span className="font-normal text-muted-foreground">No title added</span>}</Field>
          <Field label="Status">
            <StatusBadge status={member.isActive ? "active" : "blocked"} />
          </Field>
          <Field label="Permissions">
            {member.permissions.length > 0 ? (
              <span className="flex flex-wrap gap-1.5">
                {member.permissions.map((permission) => (
                  <span key={permission} className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
                    {permissionLabel(permission)}
                  </span>
                ))}
              </span>
            ) : (
              <span className="font-normal text-muted-foreground">No permissions yet. They can sign in but see nothing.</span>
            )}
          </Field>
          <Field label="Added">{formatShopDateTime(member.createdAt)}</Field>
          <Field label="Last updated">{formatShopDateTime(member.updatedAt)}</Field>
        </dl>
      </section>

      {canUpdate && editSession > 0 && <StaffEditSheet key={`edit-${editSession}`} staff={member} open={editOpen} onOpenChange={setEditOpen} />}
      {canUpdate && statusSession > 0 && <StaffStatusDialog key={`status-${statusSession}`} staff={member} open={statusOpen} onOpenChange={setStatusOpen} />}
      {canDelete && removeSession > 0 && (
        <StaffRemoveDialog key={`remove-${removeSession}`} staff={member} open={removeOpen} onOpenChange={setRemoveOpen} onRemoved={() => router.replace(LIST_PATH)} />
      )}
    </div>
  );
}
