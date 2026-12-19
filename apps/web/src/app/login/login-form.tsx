"use client";

import { Mail } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";

import { safeNextPath } from "@/lib/supabase/config";
import { getSupabase } from "@/lib/supabase/browser";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent"; email: string } | { kind: "error"; message: string };

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>(
    params.get("error") ? { kind: "error", message: "That link has expired or was already used. Send a new one." } : { kind: "idle" },
  );

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus({ kind: "sending" });
    const callback = new URL("/auth/callback", window.location.origin);
    callback.searchParams.set("next", safeNextPath(params.get("next")));
    const { error } = await getSupabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callback.toString() },
    });
    setStatus(error ? { kind: "error", message: error.message } : { kind: "sent", email: email.trim() });
  }

  if (status.kind === "sent") {
    return (
      <div className="card text-center" role="status">
        <span className="pop mx-auto mb-3 grid size-14 place-items-center rounded-full bg-tint-sage text-green">
          <Mail size={24} aria-hidden />
        </span>
        <h2 className="heading text-2xl">Check your email</h2>
        <p className="mt-2 text-sm text-ink-2">
          We sent a sign-in link to <strong className="text-ink">{status.email}</strong>. Open it on this device.
        </p>
        <button type="button" className="btn btn-ghost mt-4" onClick={() => setStatus({ kind: "idle" })}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4">
      <h2 className="heading text-2xl">Sign in</h2>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium text-ink-2">Email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="field"
          placeholder="you@example.com"
        />
      </label>
      {status.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {status.message}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={status.kind === "sending"}>
        {status.kind === "sending" ? "Sending…" : "Email me a magic link"}
      </button>
    </form>
  );
}
