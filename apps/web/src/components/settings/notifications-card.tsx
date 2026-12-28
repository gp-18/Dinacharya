"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";

import { toast } from "@/components/ui/toast";
import { removePushSubscription, savePushSubscription, usePushStatus, useReminderHealth, useTestPush } from "@/lib/api/notifications";
import { ago } from "@/lib/format";
import { currentSubscription, pushSupport, type PushSupport, subscribe } from "@/lib/push";
import { useNow } from "@/lib/use-now";

async function readDevice() {
  const support = pushSupport();
  const subscribed = support === "ok" && (await currentSubscription()) !== null;
  return { support, subscribed };
}

/** Reminders on this device by web push (SPEC 9). */
export function NotificationsCard() {
  const status = usePushStatus();
  const health = useReminderHealth();
  const now = useNow();
  const test = useTestPush();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Browser-only facts, read after mount.
    readDevice().then(({ support, subscribed }) => {
      setSupport(support);
      setSubscribed(subscribed);
    });
  }, []);

  const enable = async () => {
    if (!status.data?.public_key) return;
    setBusy(true);
    try {
      await savePushSubscription(await subscribe(status.data.public_key));
      setSubscribed(true);
      toast("Notifications are on for this device");
      await status.refetch();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't turn notifications on", "error");
      setSupport(pushSupport());
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const sub = await currentSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setSubscribed(false);
      toast("Notifications are off for this device");
      await status.refetch();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't turn notifications off", "error");
    } finally {
      setBusy(false);
    }
  };

  const devices = status.data?.devices ?? 0;
  return (
    <section className="card flex flex-col gap-3" aria-labelledby="notify-heading">
      <h2 id="notify-heading" className="heading text-[25px]">
        Notifications
      </h2>
      <p className="text-sm text-ink-2">
        Reminders 10 minutes before timed to-dos and habits, planning nudges, a morning brief at wake-up and a Close the day nudge before bed. Choose which kinds under What to send, above. On Android and computers, reminders have ✓ Done and Snooze 10 min buttons.
        {devices > 0 && ` On for ${devices} ${devices === 1 ? "device" : "devices"}.`}
      </p>
      {status.data && !status.data.configured ? (
        <p className="text-sm text-muted">Push isn&apos;t set up on the server yet (VAPID keys). Telegram still works.</p>
      ) : support === "ios-needs-install" ? (
        <p className="rounded-[12px] bg-tint-sand p-3 text-sm text-ink">
          On iPhone, first add Dinacharya to your Home Screen: tap Share, then <strong>Add to Home Screen</strong>. Open it from
          there and turn notifications on here.
        </p>
      ) : support === "unsupported" ? (
        <p className="text-sm text-muted">This browser can&apos;t show notifications. Try Chrome, Edge, Firefox or Safari.</p>
      ) : support === "denied" ? (
        <p className="text-sm text-muted">Notifications are blocked for this site. Allow them in the browser&apos;s site settings, then reload.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {subscribed ? (
            <button type="button" className="btn btn-ghost" onClick={disable} disabled={busy}>
              <BellOff size={16} aria-hidden /> Turn off on this device
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={enable} disabled={busy || subscribed === null || !status.data}>
              <Bell size={16} aria-hidden /> Turn on for this device
            </button>
          )}
          {devices > 0 && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={test.isPending}
              onClick={() =>
                test.mutate(undefined, {
                  onSuccess: (r) => toast(r.devices ? "Test sent. It should arrive in a few seconds." : "No devices could be reached"),
                  onError: (e) => toast(e.message, "error"),
                })
              }
            >
              Send a test
            </button>
          )}
        </div>
      )}
      {health.data && now && (
        <p className={`text-[13px] ${health.data.late ? "font-medium text-ink" : "text-muted"}`}>
          {!health.data.last_run_at
            ? "Reminders have never run. Check the cron job in Supabase (supabase/cron.sql)."
            : health.data.late
              ? `Reminders have stopped: they last ran ${ago(health.data.last_run_at, now)}. Check the cron job in Supabase (supabase/cron.sql).`
              : `Reminders are running: last checked ${ago(health.data.last_run_at, now)}.`}
        </p>
      )}
    </section>
  );
}
