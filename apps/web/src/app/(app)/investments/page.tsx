import type { Metadata } from "next";
import { Suspense } from "react";

import { InvestmentsView } from "@/components/investments/investments-view";

export const metadata: Metadata = { title: "Investments", robots: { index: false, follow: false } };

/** Investments: IPOs and the grey market (SPEC 3.17). The view is in the URL, hence Suspense. */
export default function InvestmentsPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[44px]">IPOs and grey market</h1>}>
      <InvestmentsView />
    </Suspense>
  );
}
