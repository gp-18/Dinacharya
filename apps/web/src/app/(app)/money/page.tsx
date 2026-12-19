import type { Metadata } from "next";
import { Suspense } from "react";

import { MoneyView } from "@/components/money/money-view";

export const metadata: Metadata = { title: "Money" };

/** Money (SPEC 3.10). The month and view are in the URL, hence Suspense. */
export default function MoneyPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[44px]">Money</h1>}>
      <MoneyView />
    </Suspense>
  );
}
