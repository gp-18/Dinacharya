import type { Metadata } from "next";
import { Suspense } from "react";

import { ProgressView } from "@/components/progress/progress-view";

export const metadata: Metadata = { title: "Progress" };

/** Planned vs achieved (SPEC 3.5). Period and date are in the URL, hence Suspense. */
export default function ProgressPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[44px]">Planned vs achieved</h1>}>
      <ProgressView />
    </Suspense>
  );
}
