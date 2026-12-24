"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/api/client";
import { flushOutbox, readOutbox, resultOf } from "@/lib/outbox";

const EVERY_MS = 60_000;

/** Sends what was saved offline once the connection is back (on load, on "online", every minute). */
export function OutboxSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let busy = false;
    const run = async () => {
      if (busy || !navigator.onLine || readOutbox().length === 0) return;
      busy = true;
      try {
        const { sent, dropped } = await flushOutbox(async (entry) => {
          try {
            const response = await api.raw(entry.method, entry.url, entry.body);
            return resultOf(response.status, response.ok ? "" : await errorMessage(response));
          } catch {
            return { status: "retry" };
          }
        });
        if (sent) {
          toast(`Sent ${sent} ${sent === 1 ? "change" : "changes"} saved offline`);
          await queryClient.invalidateQueries();
        }
        for (const d of dropped) toast(`Couldn’t save “${d.label}”: ${d.message}`, "error");
      } finally {
        busy = false;
      }
    };
    void run();
    window.addEventListener("online", run);
    const timer = window.setInterval(run, EVERY_MS);
    return () => {
      window.removeEventListener("online", run);
      window.clearInterval(timer);
    };
  }, [queryClient]);

  return null;
}
