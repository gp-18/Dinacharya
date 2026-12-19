"use client";

import { Copy, Send } from "lucide-react";

import { toast } from "@/components/ui/toast";
import { useTelegramLinkCode, useTelegramStatus, useUnlinkTelegram } from "@/lib/api/notifications";

/** Link a Telegram chat: reminders arrive there and messages to the bot become to-dos (SPEC 3.15). */
export function TelegramCard() {
  const status = useTelegramStatus();
  const link = useTelegramLinkCode();
  const unlink = useUnlinkTelegram();
  const code = link.data;
  const bot = status.data?.bot_username;

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="telegram-heading">
      <h2 id="telegram-heading" className="heading text-[25px]">
        Telegram
      </h2>
      <p className="text-sm text-ink-2">
        Get reminders in Telegram and add things by messaging the bot: &ldquo;Call Rahul 7pm&rdquo;, /today, /done 2.
      </p>
      {!status.data ? (
        <div className="h-11 animate-pulse rounded-[12px] bg-surface-2" aria-hidden />
      ) : !status.data.configured ? (
        <p className="text-sm text-muted">The bot isn&apos;t set up on the server yet (TELEGRAM_BOT_TOKEN).</p>
      ) : status.data.linked ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="chip bg-tint-sage text-green-ink">Linked</span>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={unlink.isPending}
            onClick={() => unlink.mutate(undefined, { onSuccess: () => toast("Telegram unlinked") })}
          >
            Unlink
          </button>
        </div>
      ) : code ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink">
            Send this to {bot ? <strong>@{bot}</strong> : "the bot"} within 15 minutes:
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-[10px] bg-surface-2 px-3 py-2 font-mono text-[15px]">/start {code.code}</code>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => navigator.clipboard.writeText(`/start ${code.code}`).then(() => toast("Copied"))}
            >
              <Copy size={16} aria-hidden /> Copy
            </button>
            {bot && (
              <a className="btn btn-primary" href={`https://t.me/${bot}?start=${code.code}`} target="_blank" rel="noreferrer">
                <Send size={16} aria-hidden /> Open Telegram
              </a>
            )}
          </div>
          <button type="button" className="self-start text-[13px] font-medium text-primary" onClick={() => status.refetch()}>
            I&apos;ve sent it. Check again
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary self-start"
          disabled={link.isPending}
          onClick={() => link.mutate(undefined, { onError: (e) => toast(e.message, "error") })}
        >
          <Send size={16} aria-hidden /> Link Telegram
        </button>
      )}
    </section>
  );
}
