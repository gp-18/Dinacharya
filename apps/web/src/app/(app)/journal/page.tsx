import type { Metadata } from "next";
import { Suspense } from "react";

import { JournalView } from "@/components/journal/journal-view";

export const metadata: Metadata = { title: "Journal" };

/** Journal (SPEC 3.12). The day being read is in the URL, hence Suspense. */
export default function JournalPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[42px]">Journal</h1>}>
      <JournalView />
    </Suspense>
  );
}
