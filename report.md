# Frontend Analysis Report (`apps/frontend`)

> **Scope:** Read-only audit of `apps/frontend`. No code was modified during this analysis.

---

## 1. Architecture & Route Inventory

The frontend is built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS 4**, **TanStack React Query**, **shadcn / Base UI (`@base-ui/react`)**, and shared Zod/TypeScript contracts from `@repo/contracts`.

### Route Map (`apps/frontend/app`)

| Route Group | Path | Rendering & Auth Guard | Purpose |
|---|---|---|---|
| Root | `/` (`app/page.tsx`) | Server Component (`requireUser()`) | Redirects to `/dashboard`, `/admin`, `/forbidden`, or `/signin` |
| Root | `/forbidden` (`app/forbidden/page.tsx`) | Public / fallback | Shown when user lacks any area permission |
| `(auth)` | `/signin`, `/forgotpassword`, `/otpverify`, `/set-password` | Public (`proxy.ts` allowlist; `/otpverify` requires `two_factor` cookie) | Email/password login, 6-digit email OTP 2FA, password reset, shop-admin invite setup |
| `(dashboard)` | `/dashboard`, `/shops`, `/shops/[id]` | Server Components (`requirePermission("shop:read")`) + `DashboardShell` | Super Admin dashboard, shop list, shop details, create/edit/block/delete shops |
| `(admin)` | `/admin` | Server Component (`requireAdminAreaPermission("shop:read-own")`) | Shop Admin overview & `AdminShell` |
| `(admin)` | `/admin/shop` | Server Component (`requireAdminAreaPermission`) | View/edit own shop details |
| `(admin)` | `/admin/staff` | Server Component (`requireAdminAreaPermission("staff:read")`) | Staff list, create, edit, block/unblock, remove |
| `(admin)` | `/admin/vendors` | Server Component (`requireAdminAreaPermission("vendor:read")`) | Vendor CRUD + right-side Vendor Details drawer with invoice cards |
| `(admin)` | `/admin/purchases` | Server Component (`requireAdminAreaPermission("purchase:read")`) | Purchase invoice list + Scan Bill upload dialog |
| `(admin)` | `/admin/purchases/[id]` | Server Component (`requireAdminAreaPermission("purchase:read")`) | Side-by-side Bill Image & editable OCR draft review / approve / reject / retry |
| `(admin)` | `/admin/medicines` | Server Component (`requireAdminAreaPermission("inventory:read")`) | Medicine catalog CRUD, rack/shelf/bin location, soft delete, box/loose stock view |
| `(admin)` | `/admin/stock` | Server Component (`requireAdminAreaPermission("inventory:read")`) | Batch-wise FEFO stock list, expiry/low-stock filters, manual & bulk CSV stock update |

### Feature Modules (`apps/frontend/features`)
- `auth/` — Sign-in, sign-up, OTP verify, password reset hooks & forms.
- `shops/` — Super Admin shop management hooks, tables, sheets, and dialogs.
- `my-shop/` — Admin overview & own-shop edit sheet.
- `staff/` — Staff list, URL-synced params (`useStaffListParams`), register/edit sheets, status/remove dialogs.
- `vendors/` — Vendor API/hooks (`useVendors`) and `VendorsView` with right-side invoice card drawer.
- `purchases/` — Purchase/OCR API/hooks (`usePurchases` with 2.5s auto-polling during `PROCESSING`), `PurchasesView`, `PurchaseDetailView`.
- `inventory/` — Medicine & Stock API/hooks (`useInventory`) and `MedicinesView`, `StockView`.

---

## 2. Security Audit

### Strengths Already in Place
1. **Same-Origin API Proxy (`next.config.ts`):**
   - `BACKEND_URL` is server-only (no `NEXT_PUBLIC_` exposure) and throws on startup if missing.
   - All `/api/*` calls are rewritten to `${backendUrl}/api/*`, keeping session cookies same-origin (`HttpOnly` cookies never read in JS).
2. **HTTP Security Headers (`next.config.ts`):**
   - `poweredByHeader: false`
   - `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'` (clickjacking protection)
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
3. **Two-Layer Server Authorization (`proxy.ts` + `lib/dal.ts`):**
   - `proxy.ts` gates unauthenticated routes at the edge (checking `better-auth.session_token` / `__Secure-better-auth.session_token`, and allowing `/otpverify` only with `better-auth.two_factor`).
   - `lib/dal.ts` validates sessions directly against `${BACKEND_URL}/api/auth/get-session` (`cache: "no-store"`), distinguishes `401` from backend outages (throwing to `error.tsx`), and checks `emailVerified`, `permissions`, and `membership.shopId`.
   - Every `(admin)` and `(dashboard)` `page.tsx` is a Server Component calling `requireAdminAreaPermission(...)` / `requirePermission(...)` directly (not relying solely on `layout.tsx`, which does not re-run on client navigation).
4. **Client Session Hydration (`AuthSessionProvider`):**
   - `toClientAuthSession(session)` strips sensitive fields and only passes display user info + permission map.

### Security Gaps & Risks Found
1. **Incomplete Content-Security-Policy (`next.config.ts:15`):**
   - `Content-Security-Policy` currently only sets `frame-ancestors 'none'`. There is no `default-src`, `script-src`, `object-src 'none'`, or `img-src` policy for XSS defense-in-depth (noted in code comments as pending nonce setup).
2. **Unvalidated External Image / Anchor URLs (`purchase-detail-view.tsx`, `vendors-view.tsx`):**
   - `invoice.billImageUrl` is rendered directly in `<img src={invoice.billImageUrl}>` and `<a href={invoice.billImageUrl} target="_blank" rel="noreferrer">` without verifying the URL protocol (`https:`) or allowed ImageKit host on the frontend.
3. **No Client-Side File Size / Type Pre-Check Before Upload (`purchases-view.tsx`, `stock-view.tsx`):**
   - File inputs rely only on `accept="..."` and backend Multer limits (5 MB). Oversized files (> 5 MB) are uploaded over the network before failing on the server.
4. **CSRF / Origin Trust:**
   - Relies on Better Auth / Express CORS (`FRONTEND_URL`) and `SameSite` cookie defaults; explicit `rel="noreferrer"` is present on external bill links, which is good.

---

## 3. Edge Cases & Bugs Observed

### A. Form Validation & Error Mapping
- **Shared `form-shared.ts` not used in Phase 3 forms:**
  - `lib/form-shared.ts` (`validateWithSchema`, `formResolver`, `mapFormError`) exists for `react-hook-form` + `@repo/contracts` Zod validation and field-level backend `VALIDATION_ERROR` mapping.
  - However, `vendors-view.tsx`, `medicines-view.tsx`, `stock-view.tsx`, `purchases-view.tsx`, and `purchase-detail-view.tsx` use raw `useState` + HTML `required` instead. As a result, server-side field validation errors (e.g., invalid GSTIN format, duplicate barcode, invalid `expiryRaw`) only appear as generic error toasts rather than inline field errors.

### B. State, Filtering & Pagination Edge Cases
- **No URL query synchronization in Phase 3 lists:**
  - `staff` syncs `page`, `search`, `isActive`, and `sortBy` to URL search params (`useStaffListParams`).
  - `vendors-view.tsx`, `medicines-view.tsx`, `stock-view.tsx`, and `purchases-view.tsx` store `page`, `search`, and filters in local React state only — refreshing the page or navigating back from `/admin/purchases/[id]` resets all filters and pagination.
- **Empty-page trap after delete/filter:**
  - If a user soft-deletes the last medicine on page 2 (`medicines-view.tsx`), `page` stays `2` even when `totalPages` drops to `1`.
- **100-item dropdown cap (`limit: 100`):**
  - `stock-view.tsx`, `purchases-view.tsx`, and `purchase-detail-view.tsx` fetch `useMedicines({ page: 1, limit: 100 })` and `useVendors({ page: 1, limit: 100 })`. Shops with >100 medicines or >100 vendors cannot select items beyond the first 100 in dropdowns; a searchable async combobox is needed.
- **Manual Stock dialog state persistence (`stock-view.tsx`):**
  - Closing or submitting the `Manual Stock` dialog does not reset `medicineId`, `batchNumber`, `quantity`, `expiryRaw`, `mrp`, or `purchasePrice` when reopened.

### C. Bill Review (`purchase-detail-view.tsx`) Edge Cases
- **Unsaved row edits overwritten on single-row Save:**
  - `handleSaveRow` invalidates `purchaseKeys.detail(invoiceId)`. When the query refetches, the `React.useEffect` on `[invoice]` replaces the entire `rows` array, discarding unsaved edits in *other* rows on the same invoice.
- **No confirmation before Reject:**
  - Clicking **Reject** immediately fires `rejectMut.mutate("Rejected during review")` with no confirmation dialog or custom reason input.
- **Invoice total not auto-recalculated:**
  - Editing row `Qty` or `Rate` updates the row on save, but header `Total Amount` stays at the initial OCR value unless edited manually.
- **Date input UX for `MM/YY` pharma expiries:**
  - Uses `<input type="date">` (`YYYY-MM-DD`) rather than `MM/YY` (which auto-converts to last day of month), slowing down manual entry for bills where OCR misread the expiry month.

### D. Routing & Error Handling
- **Missing `not-found.tsx`:**
  - No custom `app/not-found.tsx` or `(admin)/not-found.tsx` was found in `apps/frontend/app/`.
- **Error boundaries:**
  - `(admin)/error.tsx` and `(dashboard)/error.tsx` exist, which handles server-side `dal.ts` failures cleanly.

---

## 4. Missing Features (Frontend Roadmap Gaps)

1. **Phase 4 — Sales / POS Billing UI (`/admin/sales`):**
   - Medicine search, unit type selector (`TABLET` / `STRIP` / `BOX` / `BOTTLE` / `VIAL`), FEFO batch preview, loose-selling guard, and printable customer receipt.
2. **Phase 5 — Reports & Alerts UI (`/admin/reports`):**
   - Sales, Purchase, Stock, Expiry, and Stock Ledger reports with date-range filters and CSV export.
3. **Admin Overview (`/admin`) Inventory KPIs:**
   - Surface live counts on `/admin` for pending `DRAFT` bills, `EXPIRED` / `EXPIRING_SOON` (≤ 5 days) batches, and `LOW_STOCK` (`< 10`) batches linking directly to `/admin/stock?expiryStatus=...`.
4. **Bulk CSV Template Download (`/admin/stock`):**
   - Add a "Download Sample CSV" button matching the expected `medicineName,batchNumber,quantity,mrp,expiryRaw` header format.
5. **Async Searchable Comboboxes:**
   - Replace `limit: 100` `<Select>` dropdowns for Medicines and Vendors with debounced server-searched comboboxes.
6. **Frontend Automated Tests:**
   - No unit, component, or E2E test runner (Vitest / Playwright) is currently configured in `apps/frontend`.
