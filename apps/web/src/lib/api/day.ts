"use client";

import { useMemo } from "react";

import { allDayItems, dayEntries, nextFree } from "@/lib/day";
import { minutesOf, nowMinutes } from "@/lib/sky";
import { useNow } from "@/lib/use-now";
import { useToday } from "@/lib/use-today";

import { useCalendar } from "./calendar";
import { useProfile } from "./profile";
import { useTimeBlocks } from "./today";
import { useTodos } from "./todos";

/** A day as "Your day" shows it: everything with a time, and what lasts all day. */
export function useDay(date: string | null) {
  const blocks = useTimeBlocks(date);
  const todos = useTodos(date);
  const calendar = useCalendar(date, date);
  const items = calendar.isPlaceholderData ? undefined : calendar.data;
  const entries = useMemo(() => dayEntries(blocks.data ?? [], todos.data?.items ?? [], items ?? []), [blocks.data, todos.data, items]);
  return {
    entries,
    allDay: useMemo(() => allDayItems(items ?? []), [items]),
    isPending: !blocks.data || !todos.data || !items,
    isError: blocks.isError || todos.isError || calendar.isError,
  };
}

/** Finds the next free time that day for something `length` minutes long; null when it's full, over or still loading. */
export function useNextFree(date: string | null): (length: number) => number | null {
  const now = useNow();
  const today = useToday();
  const { data: profile } = useProfile();
  const { entries, isPending } = useDay(date);
  return (length) =>
    now && today && date && date >= today && profile && !isPending
      ? nextFree(entries, date === today ? nowMinutes(profile.timezone, now) : -Infinity, length, minutesOf(profile.targets.wake_time), minutesOf(profile.targets.bedtime))
      : null;
}
