"use client";

import { ChevronDown, Trash2 } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";

import { CheckButton } from "@/components/ui/check-button";
import { DateField } from "@/components/ui/date-field";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { ProgressBar } from "@/components/ui/progress-bar";
import { toast } from "@/components/ui/toast";
import type { MockInterview, PrepBoard, PrepItem, PrepTrack } from "@/lib/api";
import { useAddMock, useDeleteMock, useReview, useUpdatePrepItem } from "@/lib/api/prep";
import { formatDay, formatMinutes, type IsoDate } from "@/lib/format";
import { groupBy, percentOf, scoreTone, solvedText, TRACKS } from "@/lib/prep";

import { AddItem, TopicList } from "./topic-list";

export function Card({ id, title, aside, children, className = "" }: { id: string; title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`} aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="heading text-[25px] text-ink">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const Aside = ({ children }: { children: ReactNode }) => <span className="text-xs text-muted">{children}</span>;

/** Revise today: problems back on day 1, 3, 7 or 21, with Solved it / Struggled. */
export function ReviseCard({ board, today }: { board: PrepBoard; today: IsoDate }) {
  const review = useReview();
  return (
    <Card id="revise-h" title="Revise today" aside={<Aside>Problems come back 1, 3, 7 and 21 days after you solve them</Aside>}>
      {board.revise.length === 0 ? (
        <p className="py-4 text-sm text-muted">Nothing to revise today. Solve a problem and it comes back tomorrow.</p>
      ) : (
        <ul className="flex flex-col">
          {board.revise.map((r) => (
            <li key={r.item_id} className="flex flex-wrap items-center gap-2 border-b border-border py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-ink">
                  {r.url ? (
                    <a href={r.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
                      {r.title}
                    </a>
                  ) : (
                    r.title
                  )}
                </p>
                <p className="text-xs text-muted">
                  {[r.pattern, solvedText(r.solved_on, today, formatDay), r.struggled_before ? "struggled last time" : ""].filter(Boolean).join(" · ")}
                </p>
              </div>
              <span className="chip bg-tint-sky text-blue-ink">{r.label}</span>
              <button
                type="button"
                className="btn min-h-11 bg-tint-sage px-3 text-green-ink md:min-h-9"
                disabled={review.isPending}
                onClick={() => review.mutate({ id: r.item_id, result: "solved" })}
              >
                Solved it
              </button>
              <button
                type="button"
                className="btn min-h-11 bg-tint-peach px-3 text-danger md:min-h-9"
                disabled={review.isPending}
                onClick={() => review.mutate({ id: r.item_id, result: "struggled" })}
              >
                Struggled
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** DSA by pattern: solved / total bars; open a pattern to tick its problems. */
export function PatternsCard({ items }: { items: PrepItem[] }) {
  const groups = groupBy(items, "dsa");
  return (
    <Card id="patterns-h" title="DSA by pattern" aside={<Aside>Learn the pattern, not the answer</Aside>}>
      {groups.length === 0 ? (
        <p className="py-2 text-sm text-muted">Import your problem list (title, pattern, link, difficulty) or add problems one by one.</p>
      ) : (
        <div className="grid gap-x-6 md:grid-cols-2">
          {groups.map((g) => (
            <details key={g.name} className="group border-b border-border">
              <summary className="flex min-h-11 cursor-pointer list-none flex-col justify-center gap-1.5 py-2 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="flex items-center gap-1 font-medium text-ink">
                    <ChevronDown size={14} className="text-muted transition-transform group-open:rotate-180" aria-hidden />
                    {g.name}
                  </span>
                  <span className="font-mono text-xs text-ink-2">
                    {g.done} / {g.items.length}
                  </span>
                </span>
                <ProgressBar percent={percentOf(g.done, g.items.length)} fill={g.done === g.items.length ? "bg-green" : "bg-primary"} label={`${g.name}: ${g.done} of ${g.items.length}`} />
              </summary>
              <TopicList items={g.items} notes={false} />
              <AddItem track="dsa" pattern={g.name === "Other" ? "" : g.name} placeholder={`Add a ${g.name.toLowerCase()} problem`} />
            </details>
          ))}
        </div>
      )}
      <AddItem track="dsa" placeholder="Add a problem" />
    </Card>
  );
}

/** Today's prep, built from what's left in each track. */
export function TodayPrepCard({ board }: { board: PrepBoard }) {
  const update = useUpdatePrepItem();
  const t = board.today;
  const toggle = (item: PrepItem) => update.mutate({ id: item.id, body: { status: item.status === "done" ? "todo" : "done" } });
  return (
    <Card id="today-prep-h" title="Today's prep" className="bg-tint-lavender">
      <ul className="flex flex-col">
        {t.hld && <PrepRow item={t.hld} prefix={`System design (${formatMinutes(t.hld_minutes)})`} onToggle={toggle} />}
        {t.dsa.map((item) => (
          <PrepRow key={item.id} item={item} prefix={item.pattern || "DSA"} onToggle={toggle} />
        ))}
        <li className="flex items-center gap-1">
          <CheckButton checked={t.reviews_due === 0} label="Revisions due" onToggle={() => document.getElementById("revise-h")?.scrollIntoView({ behavior: "smooth" })} />
          <span className={`text-[13.5px] ${t.reviews_due === 0 ? "text-muted line-through" : "text-ink"}`}>
            {t.reviews_due === 0 ? "No revisions due" : `${t.reviews_due} revision${t.reviews_due === 1 ? "" : "s"} due`}
          </span>
        </li>
        {t.lld && <PrepRow item={t.lld} prefix="LLD" onToggle={toggle} />}
      </ul>
      {!t.hld && t.dsa.length === 0 && !t.lld && <p className="mt-2 text-xs text-ink-2">Add topics or import problems and today&apos;s prep builds itself.</p>}
      <p className="mt-2 text-xs text-ink-2">
        {t.dsa_target} DSA problem{t.dsa_target === 1 ? "" : "s"} a day and {formatMinutes(t.hld_minutes)} of system design, from Settings → Targets.
      </p>
    </Card>
  );
}

function PrepRow({ item, prefix, onToggle }: { item: PrepItem; prefix: string; onToggle: (item: PrepItem) => void }) {
  const done = item.status === "done";
  return (
    <li className="flex items-center gap-1">
      <CheckButton checked={done} label={`${prefix}: ${item.title}`} onToggle={() => onToggle(item)} />
      <span className={`text-[13.5px] ${done ? "text-muted line-through" : "text-ink"}`}>
        {prefix} · {item.title}
      </span>
    </li>
  );
}

/** A track as a checklist, e.g. system design topics. */
export function ChecklistCard({ board, track }: { board: PrepBoard; track: PrepTrack }) {
  const stats = board.tracks.find((t) => t.track === track);
  const items = board.items.filter((i) => i.track === track);
  return (
    <Card id={`${track}-h`} title={TRACKS[track].label} aside={stats && <Aside>{stats.done} of {stats.total}</Aside>}>
      <TopicList items={items} />
      <AddItem track={track} placeholder="Add a topic" />
    </Card>
  );
}

/** Core CS groups, Python OOP and LLD as bars; open one to tick its topics. */
export function CoreCard({ board }: { board: PrepBoard }) {
  const rows: { key: string; name: string; track: PrepTrack; items: PrepItem[]; done: number }[] = [
    ...groupBy(board.items, "core", "Core CS").map((g) => ({ key: `core-${g.name}`, track: "core" as const, ...g })),
    ...(["oop", "lld"] as const).map((track) => {
      const items = board.items.filter((i) => i.track === track);
      return { key: track, name: TRACKS[track].label, track, items, done: items.filter((i) => i.status === "done").length };
    }),
  ];
  return (
    <Card id="core-h" title="Core CS and LLD">
      {rows.map((row) => {
        const pct = percentOf(row.done, row.items.length);
        return (
          <details key={row.key} className="group border-b border-border last:border-b-0">
            <summary className="flex min-h-11 cursor-pointer list-none flex-col justify-center gap-1.5 py-2 [&::-webkit-details-marker]:hidden">
              <span className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-1 font-medium text-ink">
                  <ChevronDown size={14} className="text-muted transition-transform group-open:rotate-180" aria-hidden />
                  {row.name}
                </span>
                <span className="font-mono text-xs text-ink-2">{row.items.length ? `${pct}%` : "–"}</span>
              </span>
              <ProgressBar percent={pct} fill={pct === 100 ? "bg-green" : TRACKS[row.track].fill} label={`${row.name}: ${pct}%`} />
            </summary>
            <TopicList items={row.items} />
            <AddItem track={row.track} pattern={row.track === "core" ? row.name : undefined} placeholder="Add a topic" />
          </details>
        );
      })}
    </Card>
  );
}

/** Mock interviews with score and notes. */
export function MocksCard({ mocks, onLog }: { mocks: MockInterview[]; onLog: () => void }) {
  const remove = useDeleteMock();
  return (
    <Card
      id="mocks-h"
      title="Mock interviews"
      aside={
        <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={onLog}>
          Log one
        </button>
      }
    >
      {mocks.length === 0 ? (
        <p className="text-sm text-muted">After a mock, log the score and what to work on.</p>
      ) : (
        <ul className="flex flex-col">
          {mocks.map((m) => (
            <li key={m.id} className="group flex items-start gap-2 border-b border-border py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-ink">{m.kind}</p>
                <p className="text-xs text-muted">{[formatDay(m.date), m.notes].filter(Boolean).join(" · ")}</p>
              </div>
              <span className={`chip font-mono ${scoreTone(m.score)}`}>{m.score} / 5</span>
              <button
                type="button"
                onClick={() => remove.mutate(m.id)}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-danger md:size-8 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100"
                aria-label={`Delete mock: ${m.kind}`}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function MockDialog({ open, onClose, today }: { open: boolean; onClose: () => void; today: IsoDate }) {
  const add = useAddMock();
  const [kind, setKind] = useState("");
  const [score, setScore] = useState(3);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(today);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(
      { date, kind: kind.trim(), score, notes: notes.trim() },
      {
        onSuccess: () => {
          setKind("");
          setNotes("");
          onClose();
          toast("Mock interview saved");
        },
        onError: (err) => toast(err.message),
      },
    );
  };
  return (
    <Dialog open={open} onClose={onClose} title="Log a mock interview">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="What was it">
          <input className="field" required maxLength={80} placeholder="System design · URL shortener" value={kind} onChange={(e) => setKind(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <DateField max={today} required value={date} onChange={setDate} />
          </Field>
          <Field label="Score (1–5)">
            <input className="field" type="number" min={1} max={5} required value={score} onChange={(e) => setScore(Number(e.target.value))} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="field min-h-24" maxLength={5000} placeholder="What went well, what to work on" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={add.isPending || !kind.trim()}>
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}
