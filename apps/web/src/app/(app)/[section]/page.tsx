import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { findPage, placeholderSlugs } from "@/lib/nav";

/**
 * One placeholder for every page not built yet. When a phase builds a page,
 * it adds a static route (e.g. app/(app)/today/page.tsx), which takes
 * precedence over this dynamic one.
 */
export function generateStaticParams() {
  return placeholderSlugs.map((section) => ({ section }));
}

export async function generateMetadata({ params }: PageProps<"/[section]">): Promise<Metadata> {
  const page = findPage((await params).section);
  return { title: page?.label };
}

export default async function SectionPage({ params }: PageProps<"/[section]">) {
  const page = findPage((await params).section);
  if (!page) notFound();

  return (
    <>
      <PageHeader title={page.label} />
      <EmptyState icon={page.icon} title="Nothing here yet">
        {page.blurb} <span className="text-muted">Arrives in phase {page.phase}.</span>
      </EmptyState>
    </>
  );
}
