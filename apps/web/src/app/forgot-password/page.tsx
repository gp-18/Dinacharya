"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";

import { AuthField, AuthShell, FormError } from "@/components/auth/auth-shell";
import { authMessage, callbackUrl } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/browser";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: callbackUrl(window.location.origin, "/reset-password"),
    });
    setPending(false);
    if (error) setError(authMessage(error.message));
    else setSent(true);
  }

  return (
    <AuthShell>
      {sent ? (
        <div className="card text-center" role="status">
          <h2 className="heading text-2xl">Check your email</h2>
          <p className="mt-2 text-sm text-ink-2">
            If there’s an account for <strong className="text-ink">{email.trim()}</strong>, a link to set a new password is on its way.
          </p>
          <Link href="/login" className="btn btn-ghost mt-4">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="card flex flex-col gap-4">
          <h2 className="heading text-2xl">Reset your password</h2>
          <p className="text-sm text-ink-2">We’ll email you a link to choose a new one.</p>
          <AuthField label="Email" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <FormError message={error} />
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? "Sending…" : "Send reset link"}
          </button>
          <Link href="/login" className="text-center text-sm text-primary hover:underline">
            Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
