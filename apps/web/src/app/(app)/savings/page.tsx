import type { Metadata } from "next";

import { SavingsView } from "@/components/savings/savings-view";

export const metadata: Metadata = { title: "Savings" };

/** Savings: the 52-week challenge (SPEC 3.16). */
export default function SavingsPage() {
  return <SavingsView />;
}
