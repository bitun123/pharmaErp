import { NonRetriableError } from "inngest";
import { inngest } from "./client.js";
import { processBillLogic } from "../jobs/process-bill-logic.js";

export const processBill = inngest.createFunction(
  {
    id: "process-bill-image",
    retries: 2,
    triggers: [{ event: "bill/image.uploaded" }],
  },
  async ({ event }) => {
    const { invoiceId, shopId } = (event.data ?? {}) as {
      invoiceId?: string;
      shopId?: string;
    };

    if (!invoiceId?.trim() || !shopId?.trim()) {
      throw new NonRetriableError("Missing invoiceId or shopId in bill/image.uploaded event payload.");
    }

    return await processBillLogic(invoiceId.trim(), shopId.trim());
  }
);
