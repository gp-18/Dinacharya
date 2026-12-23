"use client";

import { ArrowRight, KeyRound, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { useAuthGreeting } from "@/components/auth/auth-scene";
import { AuthField, AuthHeading, EmailSent, FormError, PasswordField } from "@/components/auth/auth-shell";
import { authMessage, callbackUrl } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/supabase/config";

type Mode = "password" | "link";

const MODES: { value: Mode; label: string; icon: typeof Lock }[] = [
  { value: "password", label: "Password", icon: KeyRound },
  { value: "link", label: "Email link", icon: Mail },
];

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const greeting = useAuthGreeting();
  const next = safeNextPath(params.get("next"));
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    params.get("error") ? "That link has expired or was already used. Try again." : null,
  );
  const notice = params.get("notice") === "password-updated" ? "Password changed. Sign in with the new one." : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const supabase = getSupabase();
    if (mode === "password") {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setError(authMessage(error.message));
        setPending(false);
        return;
      }
      router.replace(next);
      router.refresh();
      return;
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callbackUrl(window.location.origin, next), shouldCreateUser: false },
    });
    setPending(false);
    if (error) setError(authMessage(error.message));
    else setSentTo(email.trim());
  }

  if (sentTo) {
    return (
      <EmailSent
        title="Check your email"
        actions={
          <button type="button" className="btn btn-ghost" onClick={() => setSentTo(null)}>
            Use a different email
          </button>
        }
      >
        We sent a sign-in link to <strong className="text-ink">{sentTo}</strong>. Open it on this device and you’re in.
      </EmailSent>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4 p-6 shadow-float sm:p-8">
      <AuthHeading eyebrow={greeting} title="Welcome back" text="Sign in to pick up your day where you left it." />

      <div role="group" aria-label="How to sign in" className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1">
        {MODES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => {
              setMode(value);
              setError(null);
            }}
            className={`flex min-h-10 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-medium transition-all ${
              mode === value ? "bg-segment text-ink shadow-card" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={15} aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <p role="status" className="rounded-[12px] bg-tint-sage px-3 py-2 text-sm text-green-ink">
          {notice}
        </p>
      )}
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
      {mode === "password" ? (
        <div className="flex flex-col gap-1">
          <PasswordField
            label="Password"
            icon={Lock}
            name="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Link href="/forgot-password" className="self-end py-2 text-[13px] font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
      ) : (
        <p className="-mt-1 text-[13px] text-muted">We’ll email you a one-tap link. No password needed.</p>
      )}
      <FormError message={error} />
      <button type="submit" className="btn btn-primary group h-12 text-[15px]" disabled={pending}>
        {pending ? "One moment…" : mode === "password" ? "Sign in" : "Email me a sign-in link"}
        {!pending && <ArrowRight size={17} aria-hidden className="transition-transform group-hover:translate-x-1" />}
      </button>
      <p className="border-t border-border pt-4 text-center text-sm text-ink-2">
        New here?{" "}
        <Link
          href={`/signup${next !== "/today" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="font-medium text-primary hover:underline"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
