import type { Metadata } from "next";
import { Suspense } from "react";

import { PlansView } from "./plans-view";

export const metadata: Metadata = { title: "Plans and goals" };

/** Plans and goals (SPEC 3.4). The month is in the URL (?month=2026-12), so it reads search params: hence Suspense. */
export default function PlansPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[44px]">Plans and goals</h1>}>
      <PlansView />
    </Suspense>
  );
}
