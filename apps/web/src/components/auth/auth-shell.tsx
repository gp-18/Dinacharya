import type { ReactNode } from "react";
import { Suspense } from "react";

/** The navy page behind sign in, sign up and password reset. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-navy px-4 py-10">
      <div className="rise w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="heading text-5xl text-white">Dinacharya</h1>
          <p className="mt-2 text-sm text-nav-muted">Your day on one calm screen</p>
        </div>
        {/* The forms read search params (?next=, ?error=), hence Suspense. */}
        <Suspense fallback={<div className="card h-[320px]" aria-busy="true" />}>{children}</Suspense>
      </div>
    </main>
  );
}

/** A labelled input for the auth forms. */
export function AuthField({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-2">{label}</span>
      <input className="field" {...input} />
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  ) : null;
}
