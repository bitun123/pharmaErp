import { api } from "@/lib/client";
import type {
  CreateStaffInput,
  ListStaffQuery,
  PaginatedStaffResponse,
  RemoveStaffInput,
  SetStaffStatusInput,
  StaffResponse,
  UpdateStaffInput,
} from "@repo/contracts";

// The staff of the signed-in shop admin's own shop (reached through the same-origin /api rewrite).
// The shop always comes from the session on the server: it is never sent. `:id` is the membership id.
const STAFF = "/api/staff";

/** What DELETE /api/staff/:id answers with. */
export type RemoveStaffResponse = { success: boolean; message?: string; data: { id: string } };

/** Backend query -> URL parameters. Empty search and the "all" status filter are left out. */
export function toRequestParams(query: ListStaffQuery): Record<string, string> {
  const params: Record<string, string> = {
    page: String(query.page),
    limit: String(query.limit),
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
  };
  if (query.search) params.search = query.search;
  if (query.isActive && query.isActive !== "all") params.isActive = query.isActive;
  return params;
}

/** One page of staff. Search, filter, sort and paging are all done by the backend. */
export function listStaff(query: ListStaffQuery, signal?: AbortSignal) {
  return api.get<PaginatedStaffResponse>(STAFF, { params: toRequestParams(query), signal });
}

/** One staff member by membership id. Removed staff and other shops' staff answer 404. */
export function getStaff(id: string, signal?: AbortSignal) {
  return api.get<StaffResponse>(`${STAFF}/${encodeURIComponent(id)}`, { signal });
}

/** Adds a staff member and emails them a link to choose their password. */
export function createStaff(input: CreateStaffInput) {
  return api.post<StaffResponse>(STAFF, input);
}

/** Changes name, phone or title. Send only what changed; null clears the phone and the title. The email cannot change. */
export function updateStaff(id: string, input: UpdateStaffInput) {
  return api.patch<StaffResponse>(`${STAFF}/${encodeURIComponent(id)}`, input);
}

/** Blocks (isActive: false, reason required) or unblocks a staff member. Blocking signs them out. */
export function setStaffStatus(id: string, input: SetStaffStatusInput) {
  return api.patch<StaffResponse>(`${STAFF}/${encodeURIComponent(id)}/status`, input);
}

/** Removes a staff member (they are only hidden, never erased) and signs them out. A reason is required. */
export function removeStaff(id: string, input: RemoveStaffInput) {
  return api.delete<RemoveStaffResponse>(`${STAFF}/${encodeURIComponent(id)}`, input);
}
