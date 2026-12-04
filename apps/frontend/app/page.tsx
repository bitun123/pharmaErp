import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { landingPathFor } from "@/lib/permissions";

/**
 * There is no public home page: "/" sends people to where they belong. A visitor without a session goes to
 * sign-in (requireUser), anyone else to their own area (Super Admin, shop admin or the "no access" page).
 */
async function HomeRedirect(): Promise<null> {
  const session = await requireUser();
  redirect(landingPathFor(session.membership?.permissions ?? {}));
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeRedirect />
    </Suspense>
  );
}
