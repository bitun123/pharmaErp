"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { AlertCircle, ArrowRight, Loader2, Lock } from "lucide-react";
import { AuthCard } from "@/components/auth/auth-card";
import { FormInput } from "@/components/fromInput/input";
import { useSetAdminPassword } from "@/features/auth/hooks/useHooks";
import { mapSetPasswordError, readSetPasswordLink, validateNewPassword, validatePasswordMatch } from "@/features/auth/lib/set-password";

type FormValues = { password: string; confirmPassword: string };

function BadLink({ message }: { message: string }) {
  return (
    <AuthCard title="Link not valid" subtitle="We couldn't use this password link.">
      <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        <p className="flex-1">{message}</p>
      </div>
      <div className="mt-5 flex flex-col gap-2 text-center text-sm">
        <Link href="/forgotpassword" className="font-medium text-primary hover:underline">
          Forgot password
        </Link>
        <Link href="/signin" className="text-muted-foreground hover:text-primary">
          Back to sign in
        </Link>
      </div>
    </AuthCard>
  );
}

/** Where a shop administrator chooses their password, from the link in the invitation email. */
export function SetPasswordForm() {
  const searchParams = useSearchParams();
  const link = readSetPasswordLink(searchParams);
  const setPassword = useSetAdminPassword();
  const [failure, setFailure] = React.useState<ReturnType<typeof mapSetPasswordError> | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<FormValues>({ defaultValues: { password: "", confirmPassword: "" }, mode: "onTouched" });

  if (!link) return <BadLink message="This link is incomplete. Open the link from your invitation email again." />;
  if (failure?.linkDead) return <BadLink message={failure.message} />;

  const busy = setPassword.isPending || setPassword.isSuccess;

  const onSubmit = async (data: FormValues) => {
    if (busy) return;
    setFailure(null);
    try {
      await setPassword.mutateAsync({ email: link.email, token: link.token, password: data.password });
    } catch (error) {
      const mapped = mapSetPasswordError(error);
      setFailure(mapped);
      if (mapped.passwordError) {
        setError("password", { type: "server", message: mapped.passwordError });
        setFocus("password");
      }
    }
  };

  return (
    <AuthCard title="Set your password" subtitle={`Choose a password for ${link.email}.`}>
      {failure && !failure.passwordError && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <p className="flex-1">{failure.message}</p>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormInput
          label="New password"
          type="password"
          autoComplete="new-password"
          autoFocus
          maxLength={128}
          disabled={busy}
          leftIcon={<Lock className="size-4" />}
          helperText="At least 8 characters."
          error={errors.password?.message}
          {...register("password", { validate: (value) => validateNewPassword(value) ?? true })}
        />

        <FormInput
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          disabled={busy}
          leftIcon={<Lock className="size-4" />}
          error={errors.confirmPassword?.message}
          {...register("confirmPassword", { validate: (value, values) => validatePasswordMatch(values.password, value) ?? true })}
        />

        <button
          type="submit"
          disabled={busy}
          className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Saving password...</span>
            </>
          ) : (
            <>
              <span>Set password</span>
              <ArrowRight className="size-4" />
            </>
          )}
        </button>
      </form>
    </AuthCard>
  );
}
