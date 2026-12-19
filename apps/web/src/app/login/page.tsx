import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-navy px-4">
      <div className="rise w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="heading text-5xl text-white">Dinacharya</h1>
          <p className="mt-2 text-sm text-nav-muted">Your day on one calm screen</p>
        </div>
        <Suspense fallback={<div className="card h-[244px]" aria-busy="true" />}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
