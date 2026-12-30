"use client";

import { Repeat, X } from "lucide-react";

import { toast } from "@/components/ui/toast";
import { useSaveBill, useSubscriptions } from "@/lib/api/money";
import { formatDay } from "@/lib/format";
import { rupees } from "@/lib/money";
import { useDismissed } from "@/lib/use-dismissed";

/** Payments that come every month but aren't a bill yet: add one in a tap (SPEC 3.10). */
export function SubscriptionTips() {
  const { data } = useSubscriptions();
  const save = useSaveBill();
  const { dismissed, dismiss } = useDismissed("dina.subscriptions-dismissed");
  const found = (data ?? []).filter((s) => !dismissed.includes(s.key));
  if (!found.length) return null;
  return (
    <div className="mb-2 rounded-tile bg-surface-2 px-3 py-2.5">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <Repeat size={15} aria-hidden className="text-primary" /> Looks like a subscription
      </h3>
      <ul>
        {found.map((s) => (
          <li key={s.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
            <p className="min-w-0 flex-1 basis-44 text-[13.5px] text-ink-2">
              <span className="font-medium break-words text-ink">{s.merchant}</span> {rupees(s.amount)}
              <span className="block text-xs text-muted">
                {s.months} months in a row · next around {formatDay(s.next_due)}
              </span>
            </p>
            <button
              type="button"
              className="btn btn-ghost max-sm:order-2"
              disabled={save.isPending}
              onClick={() =>
                save.mutate(
                  {
                    body: {
                      title: s.merchant,
                      amount: s.amount,
                      account_id: s.account_id,
                      category_id: s.category_id,
                      start_date: s.next_due,
                      rrule: "FREQ=MONTHLY",
                    },
                  },
                  { onSuccess: () => toast(`${s.merchant} is a monthly bill now`), onError: (e) => toast(e.message, "error") },
                )
              }
            >
              Add as bill
            </button>
            <button
              type="button"
              aria-label={`${s.merchant} isn’t a subscription`}
              onClick={() => dismiss(s.key)}
              className="grid size-11 place-items-center rounded-full text-muted hover:text-ink"
            >
              <X size={16} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
