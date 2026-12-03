import { inngest } from "./client.js";
import { runExpiryStockAlertLogic, runLowStockAlertLogic } from "../jobs/stock-alerts-logic.js";

const DAILY_11PM_CRON = `TZ=${process.env.CRON_TIMEZONE || "Asia/Kolkata"} 0 23 * * *`;

/** Daily 11:00 PM cron checking expired & expiring-soon (<= 5 days) batches across active shops. */
export const expiryStockAlert = inngest.createFunction(
  {
    id: "expiry-stock-alert",
    retries: 1,
    triggers: [{ cron: DAILY_11PM_CRON }],
  },
  async () => {
    return await runExpiryStockAlertLogic();
  },
);

/** Daily 11:00 PM cron checking low-stock batches (quantity < 10) across active shops. */
export const lowStockAlert = inngest.createFunction(
  {
    id: "low-stock-alert",
    retries: 1,
    triggers: [{ cron: DAILY_11PM_CRON }],
  },
  async () => {
    return await runLowStockAlertLogic();
  },
);
