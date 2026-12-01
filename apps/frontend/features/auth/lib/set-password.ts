import { setAdminPasswordSchema } from "@repo/contracts";
import { ApiError } from "@/lib/client";
import { getErrorFriendlyMessage } from "@/lib/errorFriendlyMessage";

/**
 * Rules for the "set your password" page (the link in the shop administrator's invitation email),
 * with no React in them so every case can be tested directly. Validation comes from the shared
 * setAdminPasswordSchema, so the page and the backend always agree.
 */

export type SetPasswordLink = { email: string; token: string };

/** The email and token from the link, or null when the link is missing something or has a bad email. */
export function readSetPasswordLink(params: { get(name: string): string | null }): SetPasswordLink | null {
  const email = setAdminPasswordSchema.shape.email.safeParse(params.get("email") ?? "");
  const token = setAdminPasswordSchema.shape.token.safeParse(params.get("token") ?? "");
  return email.success && token.success ? { email: email.data, token: token.data } : null;
}

/** The message to show under the password box, or null when the password is fine. Never throws. */
export function validateNewPassword(password: string): string | null {
  const result = setAdminPasswordSchema.shape.password.safeParse(password);
  return result.success ? null : (result.error.issues[0]?.message ?? "Please check the password.");
}

/** The message under the confirm box, or null when it matches. */
export const validatePasswordMatch = (password: string, confirm: string): string | null =>
  password === confirm ? null : "Passwords do not match.";

export type SetPasswordFailure = {
  message: string;
  /** The link can never work again (used, expired or the account is gone): hide the form. */
  linkDead: boolean;
  passwordError: string | null;
};

const DEAD_LINK = "This link is invalid or has expired. Ask your administrator for a new one, or use Forgot password.";

export function mapSetPasswordError(error: unknown): SetPasswordFailure {
  if (error instanceof ApiError) {
    if (error.code === "INVALID_OR_EXPIRED_TOKEN" || error.code === "USER_NOT_FOUND") {
      return { message: DEAD_LINK, linkDead: true, passwordError: null };
    }
    if (error.code === "VALIDATION_ERROR" && Array.isArray(error.details)) {
      const password = (error.details as { field?: unknown; message?: unknown }[]).find((item) => item?.field === "password");
      if (password && typeof password.message === "string") return { message: password.message, linkDead: false, passwordError: password.message };
    }
  }
  return { message: getErrorFriendlyMessage(error), linkDead: false, passwordError: null };
}
