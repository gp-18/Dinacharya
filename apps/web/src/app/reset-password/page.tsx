"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { AuthField, AuthShell, FormError } from "@/components/auth/auth-shell";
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
      <form onSubmit={onSubmit} className="card flex flex-col gap-4">
        <h2 className="heading text-2xl">Choose a new password</h2>
        <AuthField
          label="New password"
          type="password"
          required
          minLength={MIN_PASSWORD}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={`At least ${MIN_PASSWORD} characters, letters and numbers`}
        />
        <AuthField label="Confirm password" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <FormError message={error} />
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save password"}
        </button>
      </form>
    </AuthShell>
  );
}
