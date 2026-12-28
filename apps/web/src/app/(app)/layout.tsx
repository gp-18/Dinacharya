import { CommandsProvider } from "@/components/shell/commands";
import { LocationSync } from "@/components/shell/location-sync";
import { OfflineBanner } from "@/components/shell/offline-banner";
import { OutboxSync } from "@/components/shell/outbox-sync";
import { PullRefresh } from "@/components/shell/pull-refresh";
import { RemindersBanner } from "@/components/shell/reminders-banner";
import { Sidebar } from "@/components/shell/sidebar";
import { TabBar } from "@/components/shell/tab-bar";
import { ThemeSync } from "@/components/shell/theme-sync";

/** Signed-in shell: side menu on desktop, bottom tab bar on phones, quick add and search everywhere. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <CommandsProvider>
      <div className="flex min-h-dvh">
        <Sidebar />
        <main
          id="main"
          className="stagger mx-auto flex w-full max-w-[1200px] min-w-0 flex-1 flex-col gap-5 px-4 pt-6 pb-40 md:px-8 md:pt-8 md:pb-10"
        >
          <div className="contents">
            <OfflineBanner />
            <RemindersBanner />
          </div>
          {children}
        </main>
        <TabBar />
        <ThemeSync />
        <LocationSync />
        <OutboxSync />
        <PullRefresh />
      </div>
    </CommandsProvider>
  );
}
