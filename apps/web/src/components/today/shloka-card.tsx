"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { toast } from "@/components/ui/toast";
import { useMarkShloka, useShloka } from "@/lib/api/today";
import { addDays, formatDay, type IsoDate } from "@/lib/format";

/** Shloka of the day (SPEC 3.1): a new verse at midnight, earlier days with the arrows, Mark as read. */
export function ShlokaCard({ today }: { today: IsoDate | null }) {
  const [picked, setPicked] = useState<IsoDate | null>(null);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const day = picked ?? today;
  const { data: shloka, isError } = useShloka(day);
  const mark = useMarkShloka();

  const hindi = lang === "hi" && shloka?.meaning_hi;
  const canGoBack = !!shloka && !!day && day > shloka.first_date;
  const canGoForward = !!day && !!today && day < today;

  return (
    <section
      aria-labelledby="gita-heading"
      className="min-w-0 flex-[3_1_520px] rounded-[22px] border border-paper-border bg-paper px-5 py-5 text-paper-ink shadow-card md:px-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <p className="eyebrow text-paper-accent">
            Shloka of the day{day && ` · ${day === today ? "Today" : formatDay(day)}`}
          </p>
          <h2 id="gita-heading" className="heading mt-0.5 text-[22px] text-ink">
            Bhagavad Gita{shloka && ` · Chapter ${shloka.chapter}, Verse ${shloka.verse}`}
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <div role="group" aria-label="Meaning language" className="flex gap-1 rounded-full bg-paper-pill p-1">
            {(["en", "hi"] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
                className="min-h-9 rounded-full px-3 text-[12.5px] font-medium text-paper-muted aria-pressed:bg-surface aria-pressed:text-ink"
              >
                {code === "en" ? "English" : <span lang="hi" className="font-deva">हिंदी</span>}
              </button>
            ))}
          </div>
          <ArrowButton label="Earlier day’s shloka" disabled={!canGoBack} onClick={() => day && setPicked(addDays(day, -1))}>
            <ChevronLeft size={16} aria-hidden />
          </ArrowButton>
          <ArrowButton
            label="Later day’s shloka"
            disabled={!canGoForward}
            onClick={() => day && today && setPicked(addDays(day, 1) === today ? null : addDays(day, 1))}
          >
            <ChevronRight size={16} aria-hidden />
          </ArrowButton>
        </div>
      </div>

      {isError ? (
        <p className="mt-4 text-sm text-danger">Couldn’t load the shloka. Try reloading.</p>
      ) : !shloka ? (
        <div className="mt-4 flex flex-col gap-3" aria-hidden>
          <div className="h-16 animate-pulse rounded-[12px] bg-paper-pill" />
          <div className="h-24 animate-pulse rounded-[16px] bg-surface/60" />
        </div>
      ) : (
        <>
          <p lang="sa" className="mt-4 mb-1.5 font-deva text-[19px] leading-[1.7] whitespace-pre-line md:text-[21px]">
            {shloka.sanskrit}
          </p>
          <p lang="sa-Latn" className="mb-3.5 font-iast text-[13.5px] whitespace-pre-line text-paper-muted italic">{shloka.transliteration}</p>
          <div className="rounded-[16px] bg-surface px-4 py-3.5 text-ink">
            <p className="mb-1 text-xs font-semibold text-paper-accent">
              {hindi ? "सरल अर्थ" : "Meaning in plain English"}
              {lang === "hi" && !shloka.meaning_hi && " (Hindi coming soon for this verse)"}
            </p>
            <p lang={hindi ? "hi" : "en"} className={`text-[15px] leading-relaxed ${hindi ? "font-deva" : ""}`}>
              {hindi ? shloka.meaning_hi : shloka.meaning_en}
            </p>
            {shloka.apply_en && (
              <p className="mt-2.5 text-[13px] text-ink-2">
                <b className="text-ink">For today:</b> {shloka.apply_en}
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs text-paper-muted">
              Shloka {shloka.number} of {shloka.total}
              {shloka.streak > 0 && ` · read ${shloka.streak} ${shloka.streak === 1 ? "day" : "days"} in a row`}
            </span>
            <button
              type="button"
              aria-pressed={shloka.read}
              disabled={mark.isPending}
              onClick={() =>
                mark.mutate(
                  { date: shloka.date, read: !shloka.read },
                  { onError: (error) => toast(error.message, "error") },
                )
              }
              className="btn min-h-10 border-paper-border bg-surface px-4 text-[13px] text-ink aria-pressed:border-green aria-pressed:bg-tint-sage aria-pressed:text-green-ink"
            >
              {shloka.read ? "Read ✓" : "Mark as read"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ArrowButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full border border-paper-border bg-surface text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}
