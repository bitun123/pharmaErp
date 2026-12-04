import { toNodeHandler } from 'better-auth/node';
import express from 'express';
import cors from 'cors';
import { auth } from './module/auth/config/auth.js';
import { helmetConfig } from './config/helmet.js';
import mediaRoutes from './module/media/routes.js';
import shopRoutes from './module/shop/routes.js';
import myShopRoutes from './module/my-shop/routes.js';
import staffRoutes from './module/staff/routes.js';
import vendorRoutes from './module/vendor/routes.js';
import purchaseRoutes from './module/purchase/routes.js';
import medicineRoutes from './module/medicine/routes.js';
import inventoryRoutes from './module/inventory/routes.js';

import { errorHandler } from './middlewares/error-handler.js';
import { httpLogger } from './config/logger.js';
import { serve } from 'inngest/express';
import { inngest } from './utils/inngest/client.js';
import { processBill } from './utils/inngest/process-bill.js';
import { staleBillSweep } from './utils/inngest/stale-bills.js';
import { expiryStockAlert, lowStockAlert } from './utils/inngest/stock-alerts.js';
const app = express();

// FRONTEND_URL can hold several origins, comma-separated.
const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// CORS must come before the auth handler so preflight (OPTIONS) requests are answered.
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true, // needed for the session cookie
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// Security middleware
app.use(helmetConfig);

app.all('/api/auth/*splat', toNodeHandler(auth));
app.use(express.json());
app.use(httpLogger);
// Media routes (Upload, Delete, Image Details, Client Auth)
app.use('/api/media', mediaRoutes);

// Shop routes (Create, Read, Update, Delete, Search, Pagination) - all under /api/shop
app.use('/api/shop', shopRoutes);

// My shop (the signed-in shop admin's own shop) - all under /api/my-shop
app.use('/api/my-shop', myShopRoutes);

// Staff of the signed-in shop admin's own shop - all under /api/staff
app.use('/api/staff', staffRoutes);

// Vendors & Purchase Invoices (Bill OCR) - scoped to the signed-in user's shop
app.use('/api/vendors', vendorRoutes);
app.use('/api/purchase-invoices', purchaseRoutes);
app.use('/api/medicines', medicineRoutes);
app.use('/api/inventory', inventoryRoutes);

// Inngest background job endpoint
app.use('/api/inngest', serve({ client: inngest, functions: [processBill, staleBillSweep, expiryStockAlert, lowStockAlert] }));

// Global Error Handler
app.use(errorHandler);

export default app;
