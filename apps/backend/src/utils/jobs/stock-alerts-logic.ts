import { prisma } from "../../module/auth/config/database.js";
import { mailTransporter } from "../../module/auth/config/mail.js";
import { logger } from "../../config/logger.js";

const EXPIRING_SOON_DAYS = 5;
const LOW_STOCK_THRESHOLD = 10;

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const mailFrom = (): string => process.env.SMTP_FROM || "Pharma ERP <no-reply@pharmaerp.local>";

/**
 * Checks all active, non-deleted shops for expired or expiring-soon (<= 5 days)
 * stock batches (with quantity > 0) and emails each affected shop's admin.
 */
export async function runExpiryStockAlertLogic() {
  const now = new Date();
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const endOfSoonWindow = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + EXPIRING_SOON_DAYS, 23, 59, 59, 999),
  );

  const shops = await prisma.shop.findMany({
    where: { isActive: true, deletedAt: null },
    select: {
      id: true,
      name: true,
      admin: { select: { email: true, name: true } },
    },
  });

  let shopsAlerted = 0;
  let totalExpiredBatches = 0;
  let totalExpiringSoonBatches = 0;

  for (const shop of shops) {
    const batches = await prisma.medicineStock.findMany({
      where: {
        ShopId: shop.id,
        quantity: { gt: 0 },
        expiryDate: { lte: endOfSoonWindow },
        medicine: { isActive: true, deletedAt: null },
      },
      orderBy: { expiryDate: "asc" },
      include: {
        medicine: { select: { name: true, baseUnit: true } },
      },
    });

    if (batches.length === 0) continue;

    const expired = batches.filter((b) => b.expiryDate < startOfToday);
    const expiringSoon = batches.filter((b) => b.expiryDate >= startOfToday);
    totalExpiredBatches += expired.length;
    totalExpiringSoonBatches += expiringSoon.length;

    if (!shop.admin?.email) {
      logger.warn({ shopId: shop.id, expired: expired.length, expiringSoon: expiringSoon.length }, "Expiry alert skipped: no shop admin email");
      continue;
    }

    const rowsHtml = batches
      .slice(0, 50)
      .map((b) => {
        const isExpired = b.expiryDate < startOfToday;
        const statusLabel = isExpired ? "EXPIRED" : "EXPIRING SOON";
        const dateStr = b.expiryDate.toISOString().slice(0, 10);
        return `<tr>
          <td>${escapeHtml(b.medicine.name)}</td>
          <td>${escapeHtml(b.batchNumber || b.normalizedBatch || "NO-BATCH")}</td>
          <td>${b.quantity} ${escapeHtml(b.medicine.baseUnit)}</td>
          <td>${dateStr}</td>
          <td><strong>${statusLabel}</strong></td>
        </tr>`;
      })
      .join("");

    try {
      await mailTransporter.sendMail({
        from: mailFrom(),
        to: shop.admin.email,
        subject: `[${shop.name}] Expiry Stock Alert: ${expired.length} expired, ${expiringSoon.length} expiring soon`,
        html: `
          <p>Hello ${escapeHtml(shop.admin.name || "Admin")},</p>
          <p>Daily expiry check for <strong>${escapeHtml(shop.name)}</strong> found
          <strong>${expired.length}</strong> expired batch(es) and
          <strong>${expiringSoon.length}</strong> batch(es) expiring within ${EXPIRING_SOON_DAYS} days.</p>
          <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;">
            <thead><tr><th>Medicine</th><th>Batch</th><th>Qty</th><th>Expiry</th><th>Status</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        `,
      });
      shopsAlerted++;
    } catch (err) {
      logger.error({ err, shopId: shop.id }, "Failed to send expiry stock alert email");
    }
  }

  return {
    shopsChecked: shops.length,
    shopsAlerted,
    totalExpiredBatches,
    totalExpiringSoonBatches,
  };
}

/**
 * Checks all active, non-deleted shops for low-stock batches (quantity < 10)
 * and emails each affected shop's admin.
 */
export async function runLowStockAlertLogic() {
  const shops = await prisma.shop.findMany({
    where: { isActive: true, deletedAt: null },
    select: {
      id: true,
      name: true,
      admin: { select: { email: true, name: true } },
    },
  });

  let shopsAlerted = 0;
  let totalLowStockBatches = 0;

  for (const shop of shops) {
    const lowBatches = await prisma.medicineStock.findMany({
      where: {
        ShopId: shop.id,
        quantity: { lt: LOW_STOCK_THRESHOLD },
        medicine: { isActive: true, deletedAt: null },
      },
      orderBy: { quantity: "asc" },
      include: {
        medicine: { select: { name: true, baseUnit: true } },
      },
    });

    if (lowBatches.length === 0) continue;
    totalLowStockBatches += lowBatches.length;

    if (!shop.admin?.email) {
      logger.warn({ shopId: shop.id, count: lowBatches.length }, "Low-stock alert skipped: no shop admin email");
      continue;
    }

    const rowsHtml = lowBatches
      .slice(0, 50)
      .map(
        (b) => `<tr>
          <td>${escapeHtml(b.medicine.name)}</td>
          <td>${escapeHtml(b.batchNumber || b.normalizedBatch || "NO-BATCH")}</td>
          <td><strong>${b.quantity}</strong> ${escapeHtml(b.medicine.baseUnit)}</td>
          <td>${b.expiryDate.toISOString().slice(0, 10)}</td>
        </tr>`,
      )
      .join("");

    try {
      await mailTransporter.sendMail({
        from: mailFrom(),
        to: shop.admin.email,
        subject: `[${shop.name}] Low Stock Alert: ${lowBatches.length} batch(es) below ${LOW_STOCK_THRESHOLD}`,
        html: `
          <p>Hello ${escapeHtml(shop.admin.name || "Admin")},</p>
          <p>Daily low-stock check for <strong>${escapeHtml(shop.name)}</strong> found
          <strong>${lowBatches.length}</strong> batch(es) with quantity below ${LOW_STOCK_THRESHOLD}.</p>
          <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;">
            <thead><tr><th>Medicine</th><th>Batch</th><th>Remaining Qty</th><th>Expiry</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        `,
      });
      shopsAlerted++;
    } catch (err) {
      logger.error({ err, shopId: shop.id }, "Failed to send low-stock alert email");
    }
  }

  return {
    shopsChecked: shops.length,
    shopsAlerted,
    totalLowStockBatches,
  };
}
