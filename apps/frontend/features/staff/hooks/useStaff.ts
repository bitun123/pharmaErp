"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateStaffInput,
  ListStaffQuery,
  PaginatedStaffResponse,
  RemoveStaffInput,
  SetStaffStatusInput,
  StaffResponse,
  UpdateStaffInput,
} from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { createStaff, getStaff, listStaff, removeStaff, setStaffStatus, updateStaff } from "../api/staff.api";
import { findStaffInLists, isValidStaffIdentifier } from "../lib/staff-detail";
import { toListStaffQuery, type StaffListParams } from "../lib/staff-list-params";

/**
 * Every staff hook lives in this file: list, read one, add, edit, block / unblock, remove and the counts.
 * (The list's address parameters are separate: see useStaffListParams.)
 */

/**
 * Cache keys for staff data. Add / edit / status / remove invalidate `staffKeys.lists()` to refresh every
 * cached list (and the counts, which sit under it) at once.
 */
export const staffKeys = {
  all: ["staff"] as const,
  lists: () => [...staffKeys.all, "list"] as const,
  list: (query: ListStaffQuery) => [...staffKeys.lists(), query] as const,
  details: () => [...staffKeys.all, "detail"] as const,
  detail: (id: string) => [...staffKeys.details(), id] as const,
};

/** Staff data is fresh for only a few seconds and checked again when the tab regains focus. */
const STAFF_STALE_MS = 10_000;

/** Marks one staff member's details and every cached list out of date, so the screen shows the server's truth. */
const refreshStaff = (queryClient: ReturnType<typeof useQueryClient>, id: string) => {
  void queryClient.invalidateQueries({ queryKey: staffKeys.detail(id) });
  void queryClient.invalidateQueries({ queryKey: staffKeys.lists() });
};

/* ---------------------------------- Read ---------------------------------- */

/**
 * One page of staff for the current search, filter, sort and page.
 * Each distinct set of params is cached on its own; while a new page loads the previous one stays on screen.
 * Errors are not toasted: the page shows its own message with a Retry button.
 */
export function useStaffList(params: StaffListParams) {
  const query = toListStaffQuery(params);

  return useQuery({
    queryKey: staffKeys.list(query),
    queryFn: ({ signal }) => listStaff(query, signal),
    placeholderData: keepPreviousData,
    staleTime: STAFF_STALE_MS,
    refetchOnWindowFocus: true,
    meta: { silent: true },
  });
}

/**
 * One staff member for the details page. An id that cannot exist is never sent. If the member is already in a
 * cached list the page opens with it right away. 404 and other 4xx answers are not retried.
 */
export function useStaffMember(id: string) {
  const queryClient = useQueryClient();

  return useQuery<StaffResponse, Error>({
    queryKey: staffKeys.detail(id),
    queryFn: ({ signal }) => getStaff(id, signal),
    enabled: isValidStaffIdentifier(id),
    staleTime: STAFF_STALE_MS,
    refetchOnWindowFocus: true,
    meta: { silent: true },
    placeholderData: () =>
      findStaffInLists(queryClient.getQueriesData<PaginatedStaffResponse>({ queryKey: staffKeys.lists() }), id),
  });
}

/**
 * The numbers on the Overview: all, active and blocked staff. Each asks the staff list for a single row and
 * reads the total from its pagination, so no new backend endpoint is needed.
 */
export type StaffCountKey = "total" | "active" | "blocked";
const COUNT_FILTERS: Record<StaffCountKey, ListStaffQuery["isActive"]> = { total: "all", active: "true", blocked: "false" };

export function useStaffCount(key: StaffCountKey) {
  return useQuery({
    queryKey: [...staffKeys.lists(), "count", key] as const,
    queryFn: ({ signal }) =>
      listStaff({ page: 1, limit: 1, sortBy: "createdAt", sortOrder: "desc", isActive: COUNT_FILTERS[key] }, signal),
    select: (response: PaginatedStaffResponse) => response.pagination.total,
    staleTime: STAFF_STALE_MS,
    refetchOnWindowFocus: true,
    meta: { silent: true },
  });
}

/* ---------------------------------- Add ----------------------------------- */

/** Adds a staff member. On success every cached staff list is marked out of date. The form shows its own errors. */
export function useCreateStaff() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateStaffInput) => createStaff(input),
    meta: { silent: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: staffKeys.lists() });
    },
  });
}

/* ---------------------------------- Edit ---------------------------------- */

/** Saves changes to one staff member. On success their details are replaced with the server's answer. */
export function useUpdateStaff(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateStaffInput) => updateStaff(id, input),
    meta: { silent: true },
    onSuccess: (response) => {
      queryClient.setQueryData(staffKeys.detail(id), response);
      void queryClient.invalidateQueries({ queryKey: staffKeys.lists() });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "STAFF_NOT_FOUND") refreshStaff(queryClient, id);
    },
  });
}

/* ------------------------- Block / unblock (status) ------------------------ */

const STALE_STATUS_CODES = new Set(["STAFF_NOT_FOUND", "STAFF_ALREADY_ACTIVE", "STAFF_ALREADY_BLOCKED", "STAFF_STATE_CHANGED"]);

/** Blocks or unblocks one staff member. If the server says they are not in the state we thought, the copies are refreshed. */
export function useSetStaffStatus(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SetStaffStatusInput) => setStaffStatus(id, input),
    meta: { silent: true },
    onSuccess: (response) => {
      queryClient.setQueryData(staffKeys.detail(id), response);
      void queryClient.invalidateQueries({ queryKey: staffKeys.lists() });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code && STALE_STATUS_CODES.has(error.code)) refreshStaff(queryClient, id);
    },
  });
}

/* --------------------------------- Remove --------------------------------- */

/**
 * Removes one staff member. On success the lists are marked out of date, and the member's details are marked out of
 * date without refetching (a refetch would only answer 404 while the screen is leaving the page).
 */
export function useRemoveStaff(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: RemoveStaffInput) => removeStaff(id, input),
    meta: { silent: true },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: staffKeys.detail(id), refetchType: "none" });
      void queryClient.invalidateQueries({ queryKey: staffKeys.lists() });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "STAFF_NOT_FOUND") refreshStaff(queryClient, id);
    },
  });
}
