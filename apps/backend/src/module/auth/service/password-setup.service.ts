import crypto from "node:crypto";
import type { Prisma } from "../../../generated/prisma/client.js";

/** How long an emailed password-setup link stays valid. */
const PASSWORD_SETUP_TTL_MS = 1000 * 60 * 60 * 48;

/** The `Verification.identifier` a password-setup token is stored under (also read by set-admin-password). */
export const passwordSetupIdentifier = (email: string): string => `set-admin-password:${email}`;

/**
 * Creates a one-time password-setup token for `email`, replacing any earlier one.
 * Runs inside the caller's transaction, so the token only exists if the account was created.
 */
export const createPasswordSetupToken = async (
  tx: Prisma.TransactionClient,
  email: string,
): Promise<string> => {
  const token = crypto.randomBytes(32).toString("hex");
  const identifier = passwordSetupIdentifier(email);

  await tx.verification.deleteMany({ where: { identifier } });
  await tx.verification.create({
    data: { identifier, value: token, expiresAt: new Date(Date.now() + PASSWORD_SETUP_TTL_MS) },
  });
  return token;
};

/** The frontend page where the emailed link lands. */
export const buildPasswordSetupUrl = (token: string, email: string): string => {
  const publicWebUrl = (process.env.PUBLIC_WEB_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${publicWebUrl}/set-password?token=${token}&email=${encodeURIComponent(email)}`;
};
