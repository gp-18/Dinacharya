import type { Metadata } from "next";

import { ManifestView } from "@/components/manifest/manifest-view";

export const metadata: Metadata = { title: "Manifestation" };

export default function ManifestPage() {
  return <ManifestView />;
}
