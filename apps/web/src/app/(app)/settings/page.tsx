import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { DataCard } from "@/components/settings/data-card";
import { GoogleCard } from "@/components/settings/google-card";
import { LocationCard } from "@/components/settings/location-card";
import { NotificationsCard } from "@/components/settings/notifications-card";
import { TelegramCard } from "@/components/settings/telegram-card";
import { TodayLayoutCard } from "@/components/settings/today-layout-card";
import { SignOutButton } from "@/components/sign-out-button";

import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" subtitle="Your profile, targets and how the app behaves." />
      <SettingsForm />
      <div className="grid gap-[18px] md:grid-cols-2">
        <LocationCard />
        <NotificationsCard />
        <GoogleCard />
        <TelegramCard />
        <DataCard />
        <TodayLayoutCard />
      </div>
      <SignOutButton />
    </>
  );
}
