import { ApiError } from "@/lib/client";

/** Pages that are open to people without a session. A 401 there is a normal answer (wrong password, wrong code). */
const PUBLIC_PAGES = ["/signin", "/forgotpassword", "/otpverify", "/set-password"];

const isPublicPage = (pathname: string) => PUBLIC_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));

/**
 * True when a failed request means the session has ended and the user must sign in again:
 * the server said 401 while the person is on a page that needs a session.
 */
export function shouldRedirectToSignIn(error: unknown, pathname: string): boolean {
  return error instanceof ApiError && error.status === 401 && !isPublicPage(pathname);
}
