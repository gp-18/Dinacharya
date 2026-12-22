"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Lock } from "lucide-react";

import { AuthHeading, AuthShell, FormError, PasswordChecks, PasswordField } from "@/components/auth/auth-shell";
import { authMessage, MIN_PASSWORD, passwordProblem } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/browser";

/** The reset email's link signs you in (via /auth/callback) and lands here. */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setPending(true);
    const supabase = getSupabase();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setPending(false);
      return setError(authMessage(error.message));
    }
    await supabase.auth.signOut();
    router.replace("/login?notice=password-updated");
  }

  return (
    <AuthShell>
      <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-6 shadow-float sm:p-8">
        <AuthHeading eyebrow="Almost done" title="Choose a new password" text="Pick one you haven't used here before." />
        <PasswordField
          label="New password"
          icon={Lock}
          name="new-password"
          required
          minLength={MIN_PASSWORD}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <PasswordField
          label="Confirm password"
          icon={Lock}
          name="confirm-password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <PasswordChecks
          checks={[
            { label: `${MIN_PASSWORD}+ characters`, ok: password.length >= MIN_PASSWORD },
            { label: "Letters and numbers", ok: /[a-zA-Z]/.test(password) && /\d/.test(password) },
            { label: "Passwords match", ok: confirm.length > 0 && password === confirm },
          ]}
        />
        <FormError message={error} />
        <button type="submit" className="btn btn-primary h-12 text-[15px]" disabled={pending}>
          {pending ? "Saving…" : "Save password"}
        </button>
      </form>
    </AuthShell>
  );
}
