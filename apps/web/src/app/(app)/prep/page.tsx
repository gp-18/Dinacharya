import type { Metadata } from "next";

import { PrepView } from "@/components/prep/prep-view";

export const metadata: Metadata = { title: "Interview prep" };

/** Interview prep (SPEC 3.7). */
export default function PrepPage() {
  return <PrepView />;
}
