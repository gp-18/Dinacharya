"use client";

import { CalendarSync, RefreshCw } from "lucide-react";

import { confirm } from "@/components/ui/confirm";
import { toast } from "@/components/ui/toast";
import { useConnectGoogle, useDisconnectGoogle, useGoogleStatus, useSyncGoogle } from "@/lib/api/google";
import { ago } from "@/lib/format";
import { useNow } from "@/lib/use-now";

const onError = (error: Error) => toast(error.message, "error");

/** Two-way Google Calendar sync: connect, see how it's going, stop (SPEC 3.3). */
export function GoogleCard() {
  const { data: status } = useGoogleStatus();
  const connect = useConnectGoogle();
  const sync = useSyncGoogle();
  const disconnect = useDisconnectGoogle();
  const now = useNow();

  const stop = async () => {
    const sure = await confirm({
      title: "Disconnect Google Calendar?",
      body: "Events stay where they are on both sides, but changes stop travelling between them.",
      action: "Disconnect",
    });
    if (sure) disconnect.mutate(undefined, { onSuccess: () => toast("Google Calendar disconnected"), onError });
  };

  const connectButton = (label: string) => (
    <button
      type="button"
      className="btn btn-primary self-start"
      disabled={connect.isPending || connect.isSuccess}
      onClick={() => connect.mutate(undefined, { onError })}
    >
      <CalendarSync size={16} aria-hidden /> {connect.isPending || connect.isSuccess ? "Opening Google…" : label}
    </button>
  );

  return (
    <section id="google-calendar" className="card flex scroll-mt-6 flex-col gap-3" aria-labelledby="google-heading">
      <h2 id="google-heading" className="heading text-[25px]">
        Google Calendar
      </h2>
      <p className="text-sm text-ink-2">
        Events, birthdays, anniversaries and reminders stay the same here and in your main Google calendar. Changes here go over in seconds; changes there
        arrive within 5 minutes.
      </p>
      {!status ? (
        <div className="h-11 animate-pulse rounded-[12px] bg-surface-2" aria-hidden />
      ) : !status.configured ? (
        <p className="text-sm text-muted">Not set up on the server yet (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).</p>
      ) : !status.connected ? (
        connectButton("Connect Google Calendar")
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className={`chip ${status.problem ? "bg-tint-sand text-paper-accent" : "bg-tint-sage text-green-ink"}`}>
              {status.signed_out ? "Signed out" : status.problem ? "Waiting" : "Connected"}
            </span>
            <span className="min-w-0 truncate text-ink">{status.account}</span>
            {status.synced_at && now && <span className="text-muted">Synced {ago(status.synced_at, now)}</span>}
          </div>
          {status.problem && (
            <p role="alert" className="text-sm text-danger">
              {status.problem}
            </p>
          )}
          {status.notice && <p className="text-sm text-ink-2">{status.notice}</p>}
          <p className="text-[13px] text-muted">
            Events with a time from Google also get a reminder here, 30 minutes before. If your phone then rings twice, turn off notifications in the Google Calendar app.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {status.signed_out ? (
              connectButton("Connect again")
            ) : (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={sync.isPending}
                onClick={() => sync.mutate(undefined, { onSuccess: (s) => !s.problem && toast("Up to date with Google Calendar"), onError })}
              >
                <RefreshCw size={16} aria-hidden className={sync.isPending ? "animate-spin" : ""} /> {sync.isPending ? "Syncing…" : "Sync now"}
              </button>
            )}
            <button type="button" className="btn btn-ghost" disabled={disconnect.isPending} onClick={stop}>
              Disconnect
            </button>
          </div>
        </>
      )}
    </section>
  );
}
