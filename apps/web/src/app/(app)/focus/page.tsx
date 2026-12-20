import type { Metadata } from "next";
import { Suspense } from "react";

import { FocusView } from "@/components/focus/focus-view";

export const metadata: Metadata = { title: "Focus" };

export default function FocusPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-50 bg-navy" aria-hidden />}>
      <FocusView />
    </Suspense>
  );
}
