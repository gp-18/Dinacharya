"use client";

import { Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { AuthField, FormError } from "@/components/auth/auth-shell";
import { authMessage, callbackUrl } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase/browser";
import { safeNextPath } from "@/lib/supabase/config";

type Mode = "password" | "link";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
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
      <div className="card text-center" role="status">
        <span className="pop mx-auto mb-3 grid size-14 place-items-center rounded-full bg-tint-sage text-green">
          <Mail size={24} aria-hidden />
        </span>
        <h2 className="heading text-2xl">Check your email</h2>
        <p className="mt-2 text-sm text-ink-2">
          We sent a sign-in link to <strong className="text-ink">{sentTo}</strong>. Open it on this device.
        </p>
        <button type="button" className="btn btn-ghost mt-4" onClick={() => setSentTo(null)}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4">
      <h2 className="heading text-2xl">Sign in</h2>
      {notice && (
        <p role="status" className="rounded-[12px] bg-tint-sage px-3 py-2 text-sm text-green-ink">
          {notice}
        </p>
      )}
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
      {mode === "password" && (
        <div className="flex flex-col gap-1.5">
          <AuthField
            label="Password"
            type="password"
            name="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Link href="/forgot-password" className="self-end py-1 text-[13px] text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
      )}
      <FormError message={error} />
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "One moment…" : mode === "password" ? "Sign in" : "Email me a sign-in link"}
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          setMode(mode === "password" ? "link" : "password");
          setError(null);
        }}
      >
        {mode === "password" ? "Email me a link instead" : "Use my password"}
      </button>
      <p className="text-center text-sm text-ink-2">
        New here?{" "}
        <Link href={`/signup${next !== "/today" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
