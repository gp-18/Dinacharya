import type { components } from "@/lib/api/schema";
import { formatAmount, formatMinutes, formatNumber } from "@/lib/format";

type Area = components["schemas"]["AreaRow"];

/** Minutes as hours with one decimal: 1100 -> "18.3 h", 45 -> "45 m". */
export function hours(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} m`;
  return `${formatNumber(Math.round((minutes / 60) * 10) / 10)} h`;
}

/** "18.3 h of 27.5 h", "₹4,210 of ₹6,000", "9 of 14". */
export function areaText(area: Area): { done: string; planned: string } {
  if (area.unit === "min") return { done: hours(area.done), planned: hours(area.planned) };
  if (area.unit === "to-dos") return { done: formatNumber(area.done), planned: formatNumber(area.planned) };
  return { done: formatAmount(area.done, area.unit), planned: formatAmount(area.planned, area.unit) };
}

/** Spending is good when under plan; everything else when at or over it. */
export function areaTone(area: Area): string {
  if (area.lower_is_better) return (area.percent ?? 0) > 100 ? "bg-coral" : "bg-amber";
  const p = area.percent ?? 0;
  return p >= 100 ? "bg-green" : p >= 60 ? "bg-primary" : "bg-violet";
}

/** 9 -> "9a", 12 -> "12p", 0 -> "12a". */
export function hourLabel(hour: number): string {
  const h = hour % 12 || 12;
  return `${h}${hour < 12 ? "a" : "p"}`;
}

/** "+40%", "−8%", "0%". */
export function signedPercent(n: number): string {
  return n > 0 ? `+${n}%` : n < 0 ? `−${-n}%` : "0%";
}

/** The areas whose future estimates are scaled, e.g. "DSA problems +40%". */
export function adjustedAreas(areas: { area: string; scale: number }[]): string[] {
  return areas.filter((a) => a.scale !== 1).map((a) => `${a.area} ${signedPercent(Math.round((a.scale - 1) * 100))}`);
}

type Pattern = components["schemas"]["Pattern"];

/** One plain sentence for a pattern: "On days you slept 7.5 h or more, your mood averaged 4.1 out of 5, against 3.2 on other days." */
export function patternText(p: Pattern): string {
  const value = (n: number) =>
    p.measure === "mood" ? formatNumber(n) : p.measure === "focus" ? formatMinutes(Math.round(n)) : formatNumber(Math.round(n));
  const what =
    p.measure === "mood"
      ? `your mood averaged ${value(p.with_value)} out of 5`
      : p.measure === "focus"
        ? `you focused ${value(p.with_value)} on average`
        : `you finished ${value(p.with_value)} to-dos on average`;
  return `On days you ${p.condition}, ${what}, against ${value(p.without_value)} on other days.`;
}
