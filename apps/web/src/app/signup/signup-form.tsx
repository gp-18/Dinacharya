"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { AuthField, FormError } from "@/components/auth/auth-shell";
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
    return (
      <div className="card text-center" role="status">
        <span className="pop mx-auto mb-3 grid size-14 place-items-center rounded-full bg-tint-sage text-green">
          <MailCheck size={24} aria-hidden />
        </span>
        <h2 className="heading text-2xl">Confirm your email</h2>
        <p className="mt-2 text-sm text-ink-2">
          We sent a link to <strong className="text-ink">{confirmTo}</strong>. Open it to finish creating your account.
        </p>
        <Link href="/login" className="btn btn-ghost mt-4">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4">
      <h2 className="heading text-2xl">Create an account</h2>
      <AuthField label="Your name" name="name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Parth" />
      <AuthField
        label="Email"
        type="email"
        name="email"
        required
        autoComplete="email"
        inputMode="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
      />
      <AuthField
        label="Password"
        type="password"
        name="new-password"
        required
        minLength={MIN_PASSWORD}
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        hint={`At least ${MIN_PASSWORD} characters, letters and numbers`}
      />
      <AuthField
        label="Confirm password"
        type="password"
        name="confirm-password"
        required
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <FormError message={error} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create account"}
      </button>
      <p className="text-center text-sm text-ink-2">
        Already have one?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
