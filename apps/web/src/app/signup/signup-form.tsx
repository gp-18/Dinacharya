"use client";

import { ArrowRight, Lock, Mail, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { AuthField, AuthHeading, EmailSent, FormError, PasswordChecks, PasswordField } from "@/components/auth/auth-shell";
import { authMessage, callbackUrl, MIN_PASSWORD, passwordProblem } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/supabase/config";

export function SignupForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmTo, setConfirmTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) return setError(problem);
    setPending(true);
    setError(null);
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim() },
        emailRedirectTo: callbackUrl(window.location.origin, next),
      },
    });
    setPending(false);
    if (error) return setError(authMessage(error.message));
    // With email confirmation on (the default), there's no session until the link is opened.
    if (data.session) {
      router.replace(next);
      router.refresh();
    } else {
      setConfirmTo(email.trim());
    }
  }

  if (confirmTo) {
    const first = name.trim().split(/\s+/)[0];
    return (
      <EmailSent
        title={first ? `Almost there, ${first}` : "Almost there"}
        actions={
          <Link href="/login" className="btn btn-ghost">
            Back to sign in
          </Link>
        }
      >
        We sent a confirmation link to <strong className="text-ink">{confirmTo}</strong>. Open it to finish creating your account.
      </EmailSent>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-6 shadow-float sm:p-8">
      <AuthHeading eyebrow="Start here" title="Create your account" text="Two minutes now, a calmer day every day after." />
      <AuthField
        label="Your name"
        icon={User}
        name="name"
        autoComplete="name"
        required
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="What should we call you?"
      />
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
      <PasswordField
        label="Password"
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
      <button type="submit" className="btn btn-primary group h-12 text-[15px]" disabled={pending}>
        {pending ? "Creating your account…" : "Create account"}
        {!pending && <ArrowRight size={17} aria-hidden className="transition-transform group-hover:translate-x-1" />}
      </button>
      <p className="border-t border-border pt-4 text-center text-sm text-ink-2">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
