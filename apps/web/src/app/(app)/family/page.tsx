import type { Metadata } from "next";

import { FamilyView } from "@/components/family/family-view";

export const metadata: Metadata = { title: "Family" };

/** Family (SPEC 3.13). */
export default function FamilyPage() {
  return <FamilyView />;
}
