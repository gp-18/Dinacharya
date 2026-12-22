"use client";

import { ArrowLeft, Mail } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { AuthField, AuthHeading, AuthShell, EmailSent, FormError } from "@/components/auth/auth-shell";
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
        <EmailSent
          title="Check your email"
          actions={
            <Link href="/login" className="btn btn-ghost">
              Back to sign in
            </Link>
          }
        >
          If there’s an account for <strong className="text-ink">{email.trim()}</strong>, a link to set a new password is on its way.
        </EmailSent>
      ) : (
        <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-6 shadow-float sm:p-8">
          <AuthHeading eyebrow="No problem" title="Reset your password" text="We’ll email you a link to choose a new one." />
          <AuthField
            label="Email"
            icon={Mail}
            type="email"
            name="email"
            required
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          <FormError message={error} />
          <button type="submit" className="btn btn-primary h-12 text-[15px]" disabled={pending}>
            {pending ? "Sending…" : "Send reset link"}
          </button>
          <Link href="/login" className="inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-medium text-primary hover:underline">
            <ArrowLeft size={15} aria-hidden />
            Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
