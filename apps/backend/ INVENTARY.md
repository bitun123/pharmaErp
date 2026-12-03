# Inventory Module - Start to End Complete Workflow - UPDATED PLAN

## 1. Overview
This document covers Inventory Module for Pharmacy ERP, from start to end. Project is already running, some modules are done. Now Inventory Module will be added without breaking existing modules.

IMPORTANT CHANGES - Old plan is CANCELLED:
- NO LLM model will be used. NO LangChain, NO Mistral AI, NO OpenRouter, NO Gemini, NO GPT, NO Qwen.
- Extraction will be done by OCR Library Tesseract.js, NOT by LLM.
- Human Admin will do Review, then Approve, then Insert will happen.
- Package Manager: pnpm ONLY, do NOT use npm.
- Order: FIRST Backend, THEN Frontend. Do NOT start Frontend before Backend is verified.
- Worker: Inngest Worker will run Extract process, NOT Main Thread.
- Second DB Design is COMPLETE, Prisma already pushed.

Tech Stack - FINAL:
- Next.js App Router, TypeScript, Prisma ORM, PostgreSQL
- Frontend RBAC only, Backend cannot be changed for RBAC
- Package Manager: pnpm
- Worker: Inngest - FINAL, LOCKED. BullMQ NOT used. Vercel compatible, for ALL background work, NOT only bill.
- OCR: Tesseract.js, for Image to Text extraction, NO LLM
- PDF to Image: pdf-to-img, ONLY if Admin uploads PDF, for Image upload NOT required
- Validation: Zod
- Form: react-hook-form
- PDF Viewer: react-pdf
- CSV Parser: papaparse for Bulk Update
- Storage: Vercel Blob for bill Image / PDF

## 2. Core Business Rules - Do Not Break

- Shops are fully independent, no relation between shops. One shop can have only one active ADMIN. Staff belongs to one shop only.
- Use Staff, not User. Staff roles: ADMIN, MANAGER, PHARMACIST, CASHIER.
- Stock quantity is stored in base units. Example: Tablet stock is stored as total tablets.
- Loose selling is allowed ONLY for TABLET and CAPSULE. Syrup and Injection are never sold loose, only whole quantity like 1 bottle 100ml or 1 vial.
- Expiry belongs with batch/stock, not with location. System should ONLY alert about expiry, Admin will decide. Alert for medicine expiring in 5 days and already expired.
- Bill quantity format: First number is Pieces, Second number is Box. Example: 32*4 means 32 Pieces and 4 Boxes, Total Stock = 32, NOT 128. Never multiply. unitsPerPack = Pieces / Boxes, 32/4 = 8.
- OLI COLD NASAL INHALER is the medicine name itself, do not split it.
- If medicine does not exist, medicine-related fields must stay EMPTY, do not create dummy data.
- Admin can manually update stock without invoice/bill. Admin can bulk update stock.
- storageCondition is NOT required, do not add it.
- Some tables are ALREADY created. Do NOT recreate them. Check schema.prisma first, REUSE existing tables, ADD ONLY missing tables / columns with ADDITIVE migration. Do NOT use db push force reset, do NOT use migrate reset, data will be lost.

## 3. DB Design - All Tables - Second DB Design COMPLETE, Prisma Pushed

### 3.1 shops - ALREADY EXISTS, REUSE
- id, name, address, phone, gstin, drugLicense, adminStaffId unique, isActive, createdAt, updatedAt
- Partial unique index via SQL: CREATE UNIQUE INDEX one_active_admin_per_shop ON staff (shopId) WHERE role = 'ADMIN' AND isActive = true

### 3.2 staff - ALREADY EXISTS, REUSE
- id, shopId, name, email unique, phone, passwordHash, role, permissions String[], isActive, createdAt, updatedAt

### 3.3 vendors
- id, shopId, name, normalizedName, gstin, phone, address, isActive, createdAt, updatedAt
- Unique: [shopId, normalizedName]

### 3.4 medicines
- id, shopId, name, strength, brandName, genericName, manufacturer, category TABLET/CAPSULE/SYRUP/INJECTION/OINTMENT/DROPS/OTHER, packSize default 10, baseUnit default TABLET, allowLoose default false, gstRate, mrp, barcode, dedupeKey
- Soft delete: isActive, deletedAt, deletedReason, deletedById
- Unique: [shopId, dedupeKey], [shopId, barcode]
- dedupeKey = lower(name) + | + lower(strength) + | + lower(manufacturer)

### 3.5 medicine_locations
- id, shopId, medicineId unique, rack, shelf, binOrBox, createdAt, updatedAt
- No storageCondition
- If medicine is new, location will be empty null, Admin will fill later. If old, keep same.

### 3.6 medicine_stocks - Stock Maintain Table
- id, shopId, medicineId, batchNumber, normalizedBatch, quantity Int default 0, unitsPerPack default 10, openedQty default 0, purchasePrice, mrp, vendorId, purchaseDate, expiryDate, expiryRaw, createdAt, updatedAt
- Unique: [shopId, medicineId, normalizedBatch]
- normalizedBatch = batchNumber upper case, remove non alphanumeric, empty = NO-BATCH
- quantity is total base units. Example: 32 Pieces = quantity 32

### 3.7 medicine_aliases
- id, shopId, medicineId, vendorId, aliasName, normalizedAlias, createdAt, updatedAt
- Unique: [shopId, vendorId, normalizedAlias]
- Alias is created ONLY when bill name and medicine name are different. If same, do not create. Example: Bill PERA 650, Medicine Paracetamol 650, alias PERA 650 -> Paracetamol 650

### 3.8 purchase_invoices
- id, shopId, vendorId, invoiceNumber, invoiceDate, totalAmount, source SCANNED_BILL/MANUAL_ENTRY/BULK_CSV/MANUAL_STOCK, createdByStaffId, approvedByStaffId, approvedAt, billImageUrl, billFileName, status UPLOADING/PROCESSING/DRAFT/APPROVED/REJECTED/FAILED, note, createdAt, updatedAt
- Unique: [shopId, vendorId, invoiceNumber]

### 3.9 purchase_invoice_items - Draft Items Also Here
- id, invoiceId, shopId, medicineId nullable, rawName, batchNumber, normalizedBatch, quantity Int, boxes Int, unitsPerPack, purchasePrice, mrp, expiryDate, expiryRaw, freeQty, totalAmount, status NEEDS_REVIEW/MATCHED, matchConfidence Float, createdAt
- quantity = Pieces, boxes = Box. Example: 32*4 => quantity 32, boxes 4, unitsPerPack 8

### 3.10 sales
- id, shopId, invoiceNumber, totalAmount, status COMPLETED/RETURNED/CANCELLED, soldByStaffId, createdAt, updatedAt
- Unique: [shopId, invoiceNumber]

### 3.11 sale_items
- id, saleId, shopId, medicineId, medicineNameSnapshot, batchNumber, quantity Int base units, soldUnitType, soldQty Float, unitsPerPack, unitPrice, totalPrice, createdAt
- soldUnitType: TABLET, STRIP, BOX, BOTTLE, VIAL
- quantity is always base units after conversion. Example: 1 STRIP of 10 tablets = quantity 10

### 3.12 stock_ledger - Every Stock Change
- id, shopId, medicineId, batchNumber, change Int, quantityAfter Int, type, reason, invoiceId, staffId, createdAt
- type: PURCHASE, SALE, MANUAL_UPDATE, BULK_UPDATE, RETURN, DAMAGE, EXPIRED
- Every stock change must create a ledger entry. Example: Purchase +32, Sale -5

### 3.13 background_jobs - Optional, Inngest handles most, keep for logging
- id, shopId, invoiceId, type, status PENDING/PROCESSING/COMPLETED/FAILED, attempts, error, payload Json, result Json, createdAt, updatedAt

## 4. Helpers

### 4.1 lib/inventory/normalize.ts - Backend Only
- makeNormalizedBatch(batchNumber): upper case, remove non alphanumeric, empty = NO-BATCH
- makeNormalizedName(name): upper case, remove non alphanumeric
- makeDedupeKey(name, strength, manufacturer): lower + trim + join with |
- makeExpiryDate(expiryRaw): 01/29 => 31 Jan 2029, last day of month. 12/27 => 31 Dec 2027

### 4.2 lib/inventory/qty.ts - Backend Only
- parseQty(qtyText): split by *, first = pieces, second = boxes. parseQty 32*4 => { pieces: 32, boxes: 4, perBox: 8 }. parseQty 9*1 => { pieces: 9, boxes: 1, perBox: 9 }
- toBaseUnits(soldQty, soldUnitType, unitsPerPack): If STRIP or BOX, soldQty * unitsPerPack, else soldQty
- formatStock(quantity, openedQty, unitsPerPack): Example: 2 strip band + 3 tablet khula = 23 tablet total

### 4.3 lib/ocr/extract-bill.ts - Backend Only, NO LLM, Tesseract.js
- Input: billImageUrl
- Use Tesseract.recognize(imageUrl, eng) to get raw text.
- Split text by lines, for each line find qty pattern (\d+\*\d+), e.g. 32*4.
- rawName = text before qtyText, batchNumber via regex, expiryRaw via regex (\d{2}/\d{2}).
- quantity = pieces, boxes = boxes, unitsPerPack = pieces / boxes.
- Return items array with status NEEDS_REVIEW.
- Note: Tesseract accuracy 80-85%, 10-15% error possible, Admin Review is MANDATORY.

## 5. Implementation Order - BACKEND FIRST, THEN FRONTEND - FINAL

### Phase 1 Backend - DONE: Second DB Design + Prisma Push
- Add models, migrate with pnpm dlx prisma migrate dev --name add_inventory, generate with pnpm dlx prisma generate.
- Verify existing modules still work.

### Phase 2 Backend - DONE: Upload + Worker + Extract + Approve + Medicines + Stock APIs
- Lib: `src/utils/inventory/qty.ts`, `src/utils/inventory/normalize.ts`, `src/utils/ocr/extract-bill.ts` (`sharp` + `ppu-paddle-ocr` `PP-OCRv6_tiny`)
- Worker: `src/utils/inngest/client.ts`, `src/utils/inngest/process-bill.ts`, `src/utils/inngest/stock-alerts.ts` (`expiry-stock-alert` & `low-stock-alert` at `TZ=Asia/Kolkata 0 23 * * *`), mounted at `/api/inngest` in `src/app.ts`
- Implemented APIs (Express backend):
  - `POST /api/vendors`, `GET /api/vendors`, `PATCH /api/vendors/:id`
  - `POST /api/purchase-invoices/scan` - Upload bill image to ImageKit (`/shops/bills`), create `PROCESSING` invoice, emit `bill/image.uploaded`
  - `GET /api/purchase-invoices`, `GET /api/purchase-invoices/:id` - List & fetch invoice + draft items
  - `PATCH /api/purchase-invoices/:id/items/:itemId` - Edit single draft item during review
  - `PATCH /api/purchase-invoices/:id/approve` - Approve in one transaction, auto-create missing `Medicine` rows if needed, create `MedicineAlias` when bill name differs, upsert `MedicineStock`
  - `PATCH /api/purchase-invoices/:id/reject`, `POST /api/purchase-invoices/:id/retry-ocr`
  - `POST /api/medicines`, `GET /api/medicines`, `GET /api/medicines/:id`, `PATCH /api/medicines/:id`, `PUT /api/medicines/:id/location`, `DELETE /api/medicines/:id`
  - `GET /api/inventory/stock` - Batch-wise stock list (`expiryStatus`: `expired` / `expiringSoon` <= 5 days / `healthy`, `lowStock`: `quantity < 10`)
  - `POST /api/inventory/stock/manual` - Manual stock update without invoice
  - `POST /api/inventory/stock/bulk` - Bulk CSV/JSON stock update with row-level validation and partial-success report
- Note: `StockLedger` is planned for Phase 4 (`Sales` + ledger tracking) and is not in `schema.prisma` yet.

### Phase 3 Frontend - AFTER Backend Verified
- app/(inventory)/bills/upload/page.tsx - Upload Image, show PROCESSING
- app/(inventory)/bills/[id]/draft/page.tsx - Left: Bill Image, Right: Table wise Review, Edit, Approve button
- app/(inventory)/medicines/page.tsx - Medicine List, Search, Filter, Expiry badge
- app/(inventory)/stock/page.tsx - Stock List, Expiry Alert
- Reuse existing Layout and RBAC, do NOT create new Layout. Reuse existing UI components.

### Phase 4: Sales
- Sale creation with FEFO: First Expiry First Out. Sell from batch that expires first.
- Loose selling: Only TABLET/CAPSULE can sell loose. Example: 10 tablets per packet, sell only 5. Syrup and Injection only whole.
- On Sale: Reduce stock, create sale_items, create stock_ledger entry with change negative.

### Phase 5: Reports
- Stock Report, Sales Report, Purchase Report, Expiry Report, Ledger Report.


## 5.1 Worker - Inngest FINAL, One Worker, Many Jobs - LOCKED

Decision: Inngest is FINAL. BullMQ NOT used.
Reason: Project is on Vercel, No VPS, No Redis. Inngest needs No VPS, No Redis, Free 50k runs/month, Cron + Retry + Dashboard ready hai. BullMQ needs VPS + Redis + 1500-2500 rupee/month + khud ka Dashboard.

One Worker, Many Jobs - Worker sirf Bill ke liye nahi hai:

1. process-bill-image - Event: bill/image.uploaded - Admin ne Bill upload kiya, Tesseract se Extract, Draft banao. 10-20 sec lagta hai, isliye Worker me.
2. generate-sales-report - Event: report/sales.requested - Admin ne Sales Report manga, Worker me 10,000 sale ka hisab, Total, Medicine wise, Staff wise. Main Thread me karte toh page 15 sec hang hota.
3. generate-invoice-report - Event: report/invoice.requested - Admin ne Invoice Report manga, Vendor wise, Date wise, kitna paisa diya, kitna baki hai.
4. expiry-stock-alert - Cron: 0 9 * * * Roz subah 9 baje - Khud chalega, Admin ko bulana nahi padega. 1000 medicine check karega, jo 5 din me expire hogi + jo already expire ho gayi, uski list Admin ko bhejega.
5. low-stock-alert - Cron: 0 9 * * * Roz subah 9 baje - Quantity < 10 hai, uski list banao, Admin ko bhejo.
6. daily-summary - Cron: 0 22 * * * Roz raat 10 baje - Aaj kitni sale hui, kitna stock aaya, kitna profit hua, hisab karke Admin ko bhejo.

Register in app/api/inngest/route.ts:
- serve({ client: inngest, functions: [processBill, generateSalesReport, generateInvoiceReport, expiryStockAlert, lowStockAlert, dailySummary] })

Frontend se Event bhejne ka example:
- Bill: await inngest.send({ name: "bill/image.uploaded", data: { invoiceId, shopId } })
- Sales Report: await inngest.send({ name: "report/sales.requested", data: { shopId, fromDate, toDate } })
- Expiry Alert ke liye kuch bhejna nahi hai, Cron se khud chalega.

Keys:
- INNGEST_EVENT_KEY: Event bhejne ke liye, Upload API se Worker ko bulane ke liye, inngest.send() me use hota hai.
- INNGEST_SIGNING_KEY: Verify karne ke liye, Worker ko pata chale request asli Inngest se aayi hai, serve() me andar hi check hota hai.

Local Dev: pnpm dlx inngest-cli@latest dev in second terminal, while pnpm dev runs in first terminal. Local me key ki zaroorat nahi, CLI khud dummy key bana leta hai. Vercel pe dono key dalni hi padegi.


## 6. Bill Workflow - Start to End - UPDATED, NO LLM

### 6.1 Upload Step - API, Main Thread, 1 sec
- Route: POST /api/bills/upload
- Input: FormData file Image JPG/PNG/PDF, shopId, vendorId, staffId
- Step 1: Upload file to Vercel Blob, get billImageUrl
- Step 2: Create purchase_invoices with status = PROCESSING, invoiceNumber = PENDING, source = SCANNED_BILL, createdByStaffId = staffId, billImageUrl, billFileName
- Step 3: Send Inngest event bill/image.uploaded with invoiceId, shopId
- Step 4: Return immediately: { success: true, invoiceId, message: Bill upload ho gaya, Worker me Extract ho raha hai, Draft me aayega, status: PROCESSING }
- Do NOT do OCR in this API. Do NOT wait for AI. Admin can do other work.

### 6.2 Worker Step - Inngest Worker, NOT Main Thread, 10 to 20 sec, Background
- File: lib/inngest/functions/process-bill.ts
- Function: id process-bill-image, event bill/image.uploaded, retries 2
- Route: app/api/inngest/route.ts with serve client and functions [processBill]
- Why Worker: If OCR runs in Main Thread, Admin page will hang 20 sec, Vercel will timeout in 10 sec. Worker runs separately, Main Thread stays free.
- Step 1: Get invoice by invoiceId. If no billImageUrl, throw error.
- Step 2: If file is PDF, convert PDF to Images using pdf-to-img, scale 2, each page = 1 image. If file is Image, use directly.
- Step 3: For each image, call Tesseract.js via lib/ocr/extract-bill.ts, NOT LLM. Get raw text, parse with Regex + parseQty to Table items.
- Step 4: Save Draft in purchase_invoice_items, update invoice status PROCESSING -> DRAFT
- Local Dev Worker: pnpm dlx inngest-cli@latest dev in second terminal, while pnpm dev runs in first terminal.

### 6.3 Matching Logic - Backend, Not OCR
- For each extracted item, Backend searches medicines by dedupeKey or name insensitive in same shopId.
- If found: purchase_invoice_items medicineId = found id, status = MATCHED, matchConfidence = 1
- If not found: medicineId = null, status = NEEDS_REVIEW, matchConfidence = 0, Admin will see Nayi medicine hai
- If bill name != medicine name, alias will be created on Approve, not now.

### 6.4 Review Step - Admin, Table Wise, Human in the Loop
- Page: app/(inventory)/bills/[id]/draft/page.tsx
- Layout: Left 50% Bill Image, Right 50% Table.
- Table Columns: Medicine Name, Batch, Qty, Box, MRP, Expiry, Status, Action Edit/Save.
- Admin can Edit any field in Table. Save via PATCH /api/bills/[id]/items/[itemId].
- Tesseract may have 10-15% error, Admin MUST review. Without Admin Review, data will NOT go to Stock.
- Concept: Extract System karega, Review Admin karega, Insert Approve ke baad hoga. This is Human in the Loop, NOT Migration. Migration is DB table creation, Workflow is daily bill processing.

### 6.5 Example - Inv 2297
- Vendor: MONDAL AGENCY, Shop: Basuli Medical Store
- Invoice: 2297, Date: 2026-11-25, Total: 2425.00
- Items: 6 items
  1. OLI COLD NASAL INHALER, Batch SL60105, Qty 32*4, quantity 32, boxes 4, unitsPerPack 8, mrp 64.69, expiry 01/29 => 2029-01-31, New medicine, NEEDS_REVIEW
  2. MEGA-JOY 50 OBS, Batch BL22628, Qty 20*2, quantity 20, boxes 2, unitsPerPack 10, expiry 05/29, Old medicine, New batch, MATCHED
  3. CLOCODE DX SYP, Batch L0179, Qty 9*1, quantity 9, boxes 1, unitsPerPack 9, expiry 08/28, Old medicine, MATCHED
  4. PERA 650, Batch P123, Qty 50*5, quantity 50, boxes 5, unitsPerPack 10, Old medicine, Alias case, MATCHED

## 7. Draft Ke Baad Konsa Data Konsi Table Me Jayega - On Approve
When Admin clicks Approve, do in ONE transaction, if fails rollback all. This is NOT Migration, this is Workflow Insert.

1. purchase_invoices: status DRAFT -> APPROVED, approvedByStaffId, approvedAt
2. purchase_invoice_items: Already exists as Draft, no new row.
3. medicines: If medicine already exists, do NOT create new row. If new, create new row with name, brandName, category, baseUnit, allowLoose, packSize, dedupeKey, isActive true.
4. medicine_aliases: Create ONLY if bill name != medicine name. If same, do not create.
5. medicine_stocks:
   - If medicine exists and batch exists: quantity = old + new. No new row.
   - If medicine exists but batch is new: Create new row.
   - If medicine is new: Create new row.
6. stock_ledger: For each item, create entry with change = +quantity, quantityAfter, type = PURCHASE, invoiceId, staffId, reason = Invoice XXX approved.
7. medicine_locations: If medicine is new, location will be empty null, Admin will fill later. If old, keep same.

## 8. Sales Workflow
- Admin selects medicine, batch is auto selected by FEFO, earliest expiry first.
- Admin enters soldQty and soldUnitType: TABLET, STRIP, BOX, BOTTLE, VIAL.
- Convert to base units: toBaseUnits(soldQty, soldUnitType, unitsPerPack)
- Check stock: If stock < required, show error, do not allow sale.
- If allowLoose = false and soldUnitType = TABLET for Syrup, block sale.
- Create sales row, create sale_items rows with medicineNameSnapshot, batchNumber, quantity base units, soldQty, soldUnitType, unitPrice, totalPrice.
- Reduce medicine_stocks quantity, update openedQty if loose sale.
- Create stock_ledger entry with change negative, type SALE.

## 9. Manual Stock Update Workflow
- Admin selects medicine, batch, enters quantity, purchasePrice, mrp, expiry, reason.
- If batch exists, update quantity. If batch new, create new stock row.
- Create stock_ledger entry with type MANUAL_UPDATE.
- No invoice is created for manual update.

## 10. Bulk Stock Update Workflow
- Admin uploads CSV or uses UI table.
- CSV columns: medicineName, batchNumber, quantity, boxes, mrp, expiryRaw, purchasePrice
- Use papaparse to parse CSV.
- For each row, validate. Update valid rows, collect errors for invalid rows.
- Show report: X rows updated, Y rows failed with reason.
- Do NOT fail all if one row fails.

## 11. File Structure - Backend First, Then Frontend
Backend - Build FIRST:
- lib/inventory/normalize.ts
- lib/inventory/qty.ts
- lib/ocr/extract-bill.ts
- lib/inngest/client.ts
- lib/inngest/functions/process-bill.ts
- app/api/inngest/route.ts
- app/api/bills/upload/route.ts
- app/api/bills/[id]/route.ts
- app/api/bills/[id]/items/[itemId]/route.ts
- app/api/bills/[id]/approve/route.ts
- app/api/inventory/stock/route.ts
- app/api/inventory/medicines/route.ts

Frontend - Build AFTER Backend Verified:
- app/(inventory)/medicines/page.tsx
- app/(inventory)/medicines/[id]/page.tsx
- app/(inventory)/stock/page.tsx
- app/(inventory)/bills/page.tsx
- app/(inventory)/bills/upload/page.tsx
- app/(inventory)/bills/[id]/draft/page.tsx

## 12. Packages Required - pnpm ONLY, Do NOT use npm
- pnpm add inngest tesseract.js @vercel/blob react-hook-form zod papaparse react-pdf
- pnpm add pdf-to-img - ONLY if Admin uploads PDF also, for Image only NOT required
- inngest: Worker ke liye, Extract Main Thread me nahi, Worker me chalega
- tesseract.js: Image se Text nikalne ke liye, OCR, NO LLM
- @vercel/blob: Bill Image / PDF store karne ke liye
- react-hook-form + zod: Form + Validation ke liye, Draft Table Edit ke liye
- papaparse: Bulk CSV ke liye
- react-pdf: Bill PDF dekhne ke liye, Left side me
- DO NOT install: langchain, @langchain/openai, @langchain/mistralai, openrouter, mistral ai, gemini, gpt. LLM is NOT required.
- Check package.json first, if already present do NOT reinstall.
- Commands:
  - Install: pnpm add <package>
  - Dev: pnpm dev
  - Prisma: pnpm dlx prisma migrate dev --name <name>, pnpm dlx prisma generate
  - Inngest Dev: pnpm dlx inngest-cli@latest dev

## 13. Env Variables
- DATABASE_URL
- INNGEST_EVENT_KEY=xxxx
- INNGEST_SIGNING_KEY=xxxx
- APP_URL=http://localhost:3000, on Vercel https://teri-app.vercel.app
- NO OPENROUTER_API_KEY, NO MISTRAL_API_KEY, LLM is NOT used.

## 14. Security and Shop Isolation + Migration vs Workflow
- Migration = DB table creation, one time, Developer does via pnpm dlx prisma migrate. Workflow = Daily bill processing, Admin does via Upload -> Extract -> Review -> Insert.
- Every new API must check shopId from session, user of one shop cannot see other shop data. Add where: { shopId } in every Prisma query.
- Every new Page must use existing Layout and existing RBAC check. Do NOT create new Layout.
- Reuse existing UI components, do NOT create duplicate Button, Input, Table.
- New Prisma models must be ADDITIVE only, use pnpm dlx prisma migrate dev --name add_inventory, do NOT use db push force reset, do NOT use migrate reset. Do NOT change existing Auth, Shop, Staff logic.

## 15. Agent Rules
- Follow existing code structure strictly, maintain security, handle edge cases, follow DRY.
- Get permission before creating/updating/deleting any file.
- Every claim with exact file and line number verified by reading code, not training memory.
- No em-dash, use comma or period.
- Tone chill like friend, but content 100% technical and precise, with real examples.
- Order: FIRST Backend, THEN Frontend. First read codebase, then create INVENTORY_AUDIT.md, then ask permission, then start Backend only. Do NOT start Frontend before Backend is verified.
- Package Manager: pnpm ONLY.
- NO LLM, NO LangChain, NO Mistral, NO OpenRouter. Extraction via Tesseract.js + Regex, Review via Admin, Insert via Approve.

