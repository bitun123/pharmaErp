import { Suspense } from "react";
import { SetPasswordForm } from "@/components/auth/set-password-form";

export const metadata = { title: "Set password | Pharma ERP" };

// useSearchParams (inside the form) must sit under a Suspense boundary.
export default function SetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <SetPasswordForm />
    </Suspense>
  );
}
