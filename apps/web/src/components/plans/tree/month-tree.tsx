"use client";

import { Check } from "lucide-react";
import { type MouseEvent, type ReactNode } from "react";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { MonthDay, MonthPlan, MonthWeek } from "@/lib/api";
import { formatMonth, formatRange, formatSlash, formatWeekday, type IsoDate, parseDate } from "@/lib/format";
import { dayLine, monthGoals, monthProgress, openWeek, type Selection, weekLines } from "@/lib/goal-tree";
import { useMedia, WIDE } from "@/lib/use-media";

const MAX_GOALS = 6;
const MAX_LINES = 3;

type Props = { plan: MonthPlan; today: IsoDate; selection: Selection; onSelect: (selection: Selection) => void; children: ReactNode };

/**
 * The goals tree (SPEC 3.4): the month, its weeks below it, and the open week's days below
 * that. Wide screens draw it top to bottom with what's open (`children`) under it; phones run
 * it down the side, with what's open right after its box.
 */
export function MonthTree({ plan, today, selection, onSelect, children }: Props) {
  const wide = useMedia(WIDE);
  const open = openWeek(plan, selection);
  const openIndex = open ? plan.weeks.indexOf(open) : -1;
  const dayIndex = open && selection.at === "day" ? open.days.findIndex((d) => d.date === selection.date) : -1;

  // Opening a week closes the one above it: keep the box that was tapped in sight.
  const pick = (e: MouseEvent<HTMLElement>, next: Selection) => {
    const box = e.currentTarget;
    onSelect(next);
    requestAnimationFrame(() => box.scrollIntoView({ block: "nearest" }));
  };

  const month = <MonthBox plan={plan} selected={selection.at === "month"} onClick={(e) => pick(e, { at: "month" })} />;
  const weekBox = (week: MonthWeek) => (
    <WeekBox
      plan={plan}
      week={week}
      today={today}
      open={week === open}
      selected={week === open && selection.at === "week"}
      onClick={(e) => pick(e, week === open && selection.at === "week" ? { at: "month" } : { at: "week", date: week.start })}
    />
  );
  const days = open && (
    <ul className="grid grid-cols-7 gap-1 lg:gap-3" aria-label={`Days of ${formatRange(open.start, open.end)}`}>
      {open.days.map((day, i) => (
        <li key={day.date} className="rise min-w-0" style={{ animationDelay: `${i * 30}ms` }}>
          <DayBox day={day} today={today} selected={i === dayIndex} onClick={(e) => pick(e, { at: "day", date: day.date })} />
        </li>
      ))}
    </ul>
  );
  const panel = (
    <section key={selection.at === "month" ? "month" : `${selection.at}${selection.date}`} id="plan-panel" className="card rise scroll-mt-4 max-lg:p-4" aria-labelledby="plan-panel-heading">
      {children}
    </section>
  );

  if (wide) {
    const count = plan.weeks.length;
    return (
      <div className="flex flex-col gap-5">
        <div className="tree-canvas card px-6 pt-6 pb-7">
          <div className="mx-auto max-w-[600px]">{month}</div>
          <Branches from={0.5} count={count} active={openIndex} />
          <ul className="grid gap-3" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }} aria-label="Weeks">
            {plan.weeks.map((week) => (
              <li key={week.start} className="min-w-0">
                {weekBox(week)}
              </li>
            ))}
          </ul>
          {open && <Branches key={open.start} from={(openIndex + 0.5) / count} count={7} active={dayIndex} />}
          {days}
        </div>
        {panel}
      </div>
    );
  }

  return (
    <div>
      {month}
      {selection.at === "month" && <div className="mt-3">{panel}</div>}
      <ul className="ml-3" aria-label="Weeks">
        {plan.weeks.map((week, i) => {
          const last = i === plan.weeks.length - 1;
          return (
            <li key={week.start} className="relative pt-3 pl-5">
              {/* The branch: down past this week to the next, and across to its box. */}
              {!last && <span aria-hidden className={`absolute top-0 bottom-0 left-0 w-0.5 ${i < openIndex ? "z-[1] bg-primary" : "bg-border-strong"}`} />}
              <span
                aria-hidden
                className={`absolute top-0 left-0 h-10 w-5 rounded-bl-[14px] border-b-2 border-l-2 ${i === openIndex ? "border-primary" : "border-border-strong"}`}
              />
              <div className="relative">{weekBox(week)}</div>
              {week === open && (
                <>
                  <Branches from={0.5} count={7} active={dayIndex} low />
                  {days}
                  <div className="mt-3">{panel}</div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Curved lines from one box down to `count` equal columns, the open one on top in blue. The
 * drawing reaches half a gap past both sides, so each column's middle is an even fraction of it.
 */
function Branches({ from, count, active, low = false }: { from: number; count: number; active: number; low?: boolean }) {
  const height = low ? 22 : 44;
  const x = from * 1000;
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => Number(a === active) - Number(b === active));
  return (
    <svg
      aria-hidden
      viewBox={`0 0 1000 ${height}`}
      preserveAspectRatio="none"
      className="-mx-0.5 block w-[calc(100%+4px)] lg:-mx-1.5 lg:w-[calc(100%+12px)]"
      style={{ height }}
      fill="none"
    >
      {order.map((i) => {
        const to = ((i + 0.5) / count) * 1000;
        return (
          <path
            key={i}
            d={`M${x} 0 C${x} ${height * 0.62} ${to} ${height * 0.38} ${to} ${height}`}
            vectorEffect="non-scaling-stroke"
            className={i === active ? "stroke-primary" : "stroke-border-strong"}
            strokeWidth={i === active ? 2.5 : 1.75}
          />
        );
      })}
    </svg>
  );
}

const BOX = "tree-box relative flex w-full flex-col text-left";
const picked = (on: boolean) => (on ? "is-selected" : "");

type Click = (e: MouseEvent<HTMLElement>) => void;

function MonthBox({ plan, selected, onClick }: { plan: MonthPlan; selected: boolean; onClick: Click }) {
  const goals = monthGoals(plan);
  return (
    <button type="button" onClick={onClick} aria-current={selected || undefined} className={`${BOX} on-path rounded-[22px] bg-tint-lavender px-4 py-3.5 lg:px-6 lg:py-4 ${picked(selected)}`}>
      <span className="heading text-[26px] leading-tight text-violet-ink lg:text-[30px]">{formatMonth(plan.month)}</span>
      {goals.length ? (
        <span className="mt-2 flex w-full flex-col gap-2">
          {goals.slice(0, MAX_GOALS).map((g) => (
            <span key={g.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 lg:grid-cols-[minmax(0,1fr)_110px_minmax(118px,auto)]">
              <span className="truncate text-[14.5px] font-medium text-ink">{g.title}</span>
              <span className="max-lg:order-last max-lg:col-span-2">
                <ProgressBar percent={g.progress.percent} fill="bg-violet" label={`${g.title} progress`} />
              </span>
              <span className="text-right text-[13px] whitespace-nowrap text-ink-2 tabular-nums">{monthProgress(g)}</span>
            </span>
          ))}
          {goals.length > MAX_GOALS && <span className="text-[13px] text-ink-2">+{goals.length - MAX_GOALS} more</span>}
        </span>
      ) : (
        <span className="mt-1 text-[14.5px] text-ink-2">What do you want to achieve?</span>
      )}
    </button>
  );
}

type WeekProps = { plan: MonthPlan; week: MonthWeek; today: IsoDate; open: boolean; selected: boolean; onClick: Click };

function WeekBox({ plan, week, today, open, selected, onClick }: WeekProps) {
  const lines = weekLines(plan, week);
  const now = week.start <= today && today <= week.end;
  const past = week.end < today;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-current={selected || undefined}
      className={`${BOX} h-full rounded-[18px] px-3.5 py-3 lg:min-h-[124px] ${past ? "bg-surface-2" : "bg-tint-sky"} ${open ? "on-path" : ""} ${picked(selected)}`}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className={`text-[15.5px] font-semibold whitespace-nowrap lg:max-xl:text-[13px] lg:max-xl:leading-6 lg:max-xl:tracking-tight ${past ? "text-ink-2" : "text-blue-ink"}`}>{formatRange(week.start, week.end)}</span>
        {now && (
          <span className="flex lg:absolute lg:-top-2.5 lg:right-3">
            <Now>This week</Now>
          </span>
        )}
      </span>
      <span className="mt-1 flex w-full flex-col gap-0.5 text-[13.5px] leading-snug">
        {lines.slice(0, MAX_LINES).map((line) => (
          <span key={line.key} className={`flex items-start gap-1.5 ${line.done ? "text-green-ink" : past ? "text-ink-2" : "text-ink"}`}>
            {line.done && <Check size={14} strokeWidth={3} className="mt-0.5 shrink-0" aria-label="Done:" />}
            <span className="line-clamp-2 min-w-0">{line.text}</span>
          </span>
        ))}
        {lines.length > MAX_LINES && <span className="text-ink-2">+{lines.length - MAX_LINES} more</span>}
        {lines.length === 0 && <span className="text-ink-2">{past ? "No goal" : "No goal yet"}</span>}
      </span>
    </button>
  );
}

function DayBox({ day, today, selected, onClick }: { day: MonthDay; today: IsoDate; selected: boolean; onClick: Click }) {
  const line = dayLine(day, today);
  const past = day.date < today;
  const now = day.date === today;
  const count = day.offered + day.picked;
  const tone = past ? "text-ink-2" : "text-green-ink";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected || undefined}
      className={`${BOX} h-full items-center rounded-[14px] px-1 py-2 lg:min-h-[100px] lg:items-start lg:rounded-[16px] lg:px-3 lg:py-2.5 ${past ? "bg-surface-2" : "bg-tint-sage"} ${selected ? "on-path" : ""} ${picked(selected)}`}
    >
      <span className={`flex w-full items-center justify-center gap-1.5 text-[12px] lg:justify-between lg:text-[13px] ${now ? "font-semibold" : ""} ${tone}`}>
        {formatWeekday(day.date, "short")}
        {now && (
          <span className="max-xl:hidden">
            <Now green>Today</Now>
          </span>
        )}
      </span>
      <span className={`text-[17px] leading-tight font-semibold tabular-nums xl:hidden ${now ? "text-green-ink underline decoration-2 underline-offset-4" : past ? "text-ink-2" : "text-ink"}`}>
        {parseDate(day.date).getUTCDate()}
      </span>
      <span className={`text-[15px] font-semibold tracking-tight whitespace-nowrap tabular-nums max-xl:hidden ${past ? "text-ink-2" : "text-ink"}`}>{formatSlash(day.date)}</span>
      {now && <span className="sr-only xl:hidden">Today</span>}
      <span className="sr-only lg:hidden">{line.text}</span>
      <span aria-hidden className="mt-1 text-[12px] leading-tight text-ink-2 lg:hidden">
        {line.done ? <Check size={14} strokeWidth={3} className="text-green-ink" /> : day.done > 0 ? `${day.done}/${count}` : count || "·"}
      </span>
      <span className={`mt-1 flex items-start gap-1 text-[13px] leading-snug max-lg:hidden ${line.done ? "text-green-ink" : "text-ink-2"}`}>
        {line.done && <Check size={14} strokeWidth={3} className="mt-0.5 shrink-0" aria-hidden />}
        {line.text}
      </span>
    </button>
  );
}

function Now({ children, green = false }: { children: string; green?: boolean }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap text-on-primary ${green ? "bg-green-ink" : "bg-primary"}`}>
      {children}
    </span>
  );
}
