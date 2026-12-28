import type { Metadata } from "next";
import { Suspense } from "react";

import { GoogleReturn } from "@/components/settings/google-return";

export const metadata: Metadata = { title: "Google Calendar" };

export default function GoogleReturnPage() {
  return (
    <Suspense fallback={<div className="card h-40 animate-pulse" aria-hidden />}>
      <GoogleReturn />
    </Suspense>
  );
}
