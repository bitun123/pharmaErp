import { logger } from "../../config/logger.js";
import { prisma } from "../../module/auth/config/database.js";
import { InvoiceStatus } from "../../generated/prisma/enums.js";

// A bill takes seconds to read. Anything still PROCESSING after this long lost its job (worker died, event dropped).
const STALE_AFTER_MS = 20 * 60 * 1000;

/** Moves invoices stuck in PROCESSING to FAILED so the user can retry the scan instead of waiting forever. */
export async function failStaleProcessingInvoices(now = new Date()) {
  const cutoff = new Date(now.getTime() - STALE_AFTER_MS);
  const result = await prisma.purchaseInvoice.updateMany({
    where: { status: InvoiceStatus.PROCESSING, updatedAt: { lt: cutoff } },
    data: { status: InvoiceStatus.FAILED },
  });
  if (result.count > 0) logger.warn({ count: result.count }, "Stale PROCESSING invoices marked FAILED");
  return { count: result.count };
}
