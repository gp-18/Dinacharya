"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { toast } from "@/components/ui/toast";
import { useFinishGoogle } from "@/lib/api/google";

/** Where Google sends the browser back to: finishes connecting, then returns to Settings. */
export function GoogleReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const code = params.get("code");
  const state = params.get("state");
  const { mutate, error } = useFinishGoogle(() => {
    toast("Google Calendar connected");
    router.replace("/settings#google-calendar");
  });
  const started = useRef(false); // a code works once
  useEffect(() => {
    if (started.current || !code || !state) return;
    started.current = true;
    mutate({ code, state });
  }, [code, state, mutate]);

  const problem = error?.message ?? (code && state ? null : "Google Calendar wasn’t connected. Nothing has changed.");
  return (
    <section className="card mx-auto flex w-full max-w-[560px] flex-col gap-3">
      <h1 className="heading text-[30px]">{problem ? "Not connected" : "Connecting Google Calendar"}</h1>
      {problem ? (
        <>
          <p role="alert" className="text-sm text-ink-2">
            {problem}
          </p>
          <Link href="/settings#google-calendar" className="btn btn-primary self-start">
            Back to Settings
          </Link>
        </>
      ) : (
        <>
          <p role="status" className="text-sm text-ink-2">
            Bringing your events together. The first time can take a little while.
          </p>
          <div className="h-2 animate-pulse rounded-full bg-tint-sky" aria-hidden />
        </>
      )}
    </section>
  );
}
