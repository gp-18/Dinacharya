import type { Metadata } from "next";
import { Suspense } from "react";

import { NotesView } from "@/components/notes/notes-view";

export const metadata: Metadata = { title: "Notes" };

/** Notes (SPEC 3.11). The open page is in the URL (?page=), hence Suspense. */
export default function NotesPage() {
  return (
    <Suspense fallback={<h1 className="heading text-4xl md:text-[44px]">Notes</h1>}>
      <NotesView />
    </Suspense>
  );
}
