"use client";

import { BellRing, Sparkles, Wallet } from "lucide-react";

import type { IpoApplication } from "@/lib/api";
import { blockedMoney, shortDay, type Summary } from "@/lib/ipo";
import { rupees } from "@/lib/money";

type Props = { ipos: Summary[]; applications: IpoApplication[]; today: string };

/** Beside the list: the best bets by expected gain, money held by bids, and what's coming. */
export function IpoRail({ ipos, applications, today }: Props) {
  const bets = ipos
    .filter((i) => (i.stage === "Open" || i.stage === "Upcoming") && i.expected != null)
    .sort((a, b) => (b.expected as number) - (a.expected as number))
    .slice(0, 5);
  const blocked = blockedMoney(applications);
  const waiting = applications.filter((a) => a.status === "applied");
  const coming = upcoming(ipos, applications, today);

  return (
    <aside aria-label="My IPO plan" className="flex min-w-0 flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-[var(--radius-card)] bg-navy p-5 text-on-navy shadow-card">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Sparkles size={16} aria-hidden className="text-on-navy-amber" /> Best bets now
        </h2>
        <p className="text-[13px] leading-relaxed text-nav-muted">Ranked by chance × profit: what one application is worth on average.</p>
        {bets.length ? (
          <ol className="flex flex-col gap-2.5 text-sm">
            {bets.map((b, i) => (
              <li key={b.name} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {i + 1}. {b.name}
                </span>
                <b className={(b.expected as number) >= 0 ? "text-on-navy-green" : "text-on-navy-coral"}>≈ {rupees(b.expected as number)}</b>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-nav-ink">Needs a GMP and subscription figures; open IPOs get them during bidding.</p>
        )}
      </section>

      <section className="card flex flex-col gap-2.5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Wallet size={16} aria-hidden className="text-primary" /> Money blocked by my bids
        </h2>
        <p className="text-[28px] leading-none font-bold tracking-tight">{rupees(blocked)}</p>
        <p className="text-[13px] leading-relaxed text-ink-2">
          {waiting.length
            ? waiting.map((a) => `${a.ipo_name} ${rupees(a.amount)}`).join(" · ")
            : "Nothing blocked. Tap “I applied” on an IPO to track it."}
        </p>
      </section>

      <section className="card flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <BellRing size={16} aria-hidden className="text-primary" /> Coming up
        </h2>
        {coming.length ? (
          <ul className="flex flex-col gap-2.5">
            {coming.map((c) => (
              <li key={`${c.when}-${c.text}`} className="flex gap-3 text-[13px]">
                <span className="w-24 shrink-0 font-semibold text-blue-ink">{c.when}</span>
                <span className="leading-snug text-ink-2">{c.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-ink-2">Reminders for the IPOs you apply to show here.</p>
        )}
        <p className="text-xs text-muted">Sent by push and Telegram, like your other reminders.</p>
      </section>
    </aside>
  );
}

type Coming = { date: string; when: string; text: string };

/** The next dates that matter for your bids, soonest first. */
function upcoming(ipos: Summary[], applications: IpoApplication[], today: string): Coming[] {
  const out: Coming[] = [];
  const day = (d: string, time: string) => `${d === today ? "Today" : shortDay(d)} ${time}`;
  for (const a of applications) {
    const ipo = ipos.find((i) => i.name === a.ipo_name);
    if (!ipo) continue;
    if (a.status === "applied" && ipo.close >= today) out.push({ date: `${ipo.close} 15:30`, when: day(ipo.close, "3:30 pm"), text: `Approve the UPI mandate for ${ipo.name} by 5 pm.` });
    if (a.status === "applied" && ipo.allot && ipo.allot >= today) out.push({ date: `${ipo.allot} 18:00`, when: day(ipo.allot, "6 pm"), text: `${ipo.name} allotment is out: check it.` });
    if ((a.status === "applied" || a.status === "allotted") && ipo.listing && ipo.listing >= today)
      out.push({ date: `${ipo.listing} 09:30`, when: day(ipo.listing, "9:30 am"), text: `${ipo.name} lists at 10 am. Your selling plan will be ready.` });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
}
