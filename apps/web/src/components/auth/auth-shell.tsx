import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Suspense } from "react";

import { AuthScene } from "./auth-scene";

export { AuthField, FormError, PasswordChecks, PasswordField } from "./fields";

/**
 * The page behind sign in, sign up and password reset: the paper-art landscape on the left
 * (a banner on phones) and the form on the right.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-bg lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-0 lg:h-dvh lg:p-3">
        <AuthScene />
      </div>
      <div className="relative -mt-12 flex justify-center px-4 pb-10 sm:-mt-16 lg:mt-0 lg:items-center lg:px-10 lg:py-12">
        <div className="rise w-full max-w-[420px]">
          {/* The forms read search params (?next=, ?error=), hence Suspense. */}
          <Suspense fallback={<div className="card h-[420px]" aria-busy="true" />}>{children}</Suspense>
          <p className="mt-5 flex items-center justify-center gap-1.5 text-[12.5px] text-muted">
            <ShieldCheck size={14} aria-hidden />
            Private by design: only you can see your planner.
          </p>
        </div>
      </div>
    </main>
  );
}

/** The heading block at the top of each auth card. */
export function AuthHeading({ eyebrow, title, text }: { eyebrow?: string; title: string; text?: string }) {
  return (
    <div className="mb-1">
      {eyebrow && <p className="eyebrow mb-1.5 text-primary">{eyebrow}</p>}
      <h2 className="heading text-[34px] leading-[1.05] text-ink">{title}</h2>
      {text && <p className="mt-1.5 text-sm text-ink-2">{text}</p>}
    </div>
  );
}

/** "Check your email": shown after sign-up, a sign-in link or a reset request. */
export function EmailSent({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="card p-6 text-center shadow-float sm:p-8" role="status">
      <svg width="132" height="104" viewBox="0 0 132 104" aria-hidden className="pop mx-auto mb-4">
        <circle cx="66" cy="56" r="46" fill="var(--tint-sky)" />
        <g className="float-soft">
          <rect x="40" y="22" width="52" height="40" rx="6" fill="var(--surface)" stroke="var(--border-strong)" />
          <rect x="48" y="31" width="28" height="4" rx="2" fill="var(--primary)" />
          <rect x="48" y="40" width="36" height="3" rx="1.5" fill="var(--border-strong)" />
          <rect x="48" y="47" width="22" height="3" rx="1.5" fill="var(--border-strong)" />
        </g>
        <path d="M30 50 L66 74 L102 50 V86 a6 6 0 0 1 -6 6 H36 a6 6 0 0 1 -6 -6Z" fill="var(--primary)" />
        <path d="M30 86 L58 66 M102 86 L74 66" stroke="var(--primary-hover)" strokeWidth="2" />
        <path d="M108 26 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" fill="var(--accent-amber)" className="scene-twinkle" />
        <path d="M22 34 l1.8 4.2 4.2 1.8 -4.2 1.8 -1.8 4.2 -1.8 -4.2 -4.2 -1.8 4.2 -1.8z" fill="var(--accent-violet)" className="scene-twinkle" />
      </svg>
      <h2 className="heading text-[32px] leading-[1.05] text-ink">{title}</h2>
      <div className="mt-2 text-sm text-ink-2">{children}</div>
      <p className="mt-4 rounded-[12px] bg-surface-2 px-3 py-2 text-[12.5px] text-muted">
        Not there in a minute? Check spam or promotions, and open the newest email.
      </p>
      <div className="mt-5 flex flex-col gap-2">{actions}</div>
    </div>
  );
}
