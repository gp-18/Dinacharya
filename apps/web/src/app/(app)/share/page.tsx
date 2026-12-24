import type { Metadata } from "next";
import { Suspense } from "react";

import { ShareView } from "@/components/share/share-view";

export const metadata: Metadata = { title: "Shared" };

export default function SharePage() {
  return (
    <Suspense fallback={<div className="card h-64 animate-pulse" aria-hidden />}>
      <ShareView />
    </Suspense>
  );
}
