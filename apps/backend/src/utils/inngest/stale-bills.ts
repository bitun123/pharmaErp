import { inngest } from "./client.js";
import { failStaleProcessingInvoices } from "../jobs/stale-bills-logic.js";

/** Every 10 minutes: fail bills whose OCR job never finished. */
export const staleBillSweep = inngest.createFunction(
  {
    id: "stale-bill-sweep",
    retries: 1,
    triggers: [{ cron: "*/10 * * * *" }],
  },
  async () => {
    return await failStaleProcessingInvoices();
  },
);
