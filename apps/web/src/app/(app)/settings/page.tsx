import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { SignOutButton } from "@/components/sign-out-button";

import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" subtitle="Your profile, targets and how the app behaves." />
      <SettingsForm />
      <SignOutButton />
    </>
  );
}
