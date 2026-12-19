/** The hero's sky and the day dial (SPEC 3.1). Times are minutes since local midnight. */

export type Phase = "sunrise" | "day" | "sunset" | "night";

const GOLDEN = 60; // minutes either side of sunrise and sunset that count as "sunrise"/"sunset"

export function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes since midnight now, in a timezone. */
export function nowMinutes(timeZone?: string, now: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    return get("hour") * 60 + get("minute");
  } catch {
    return now.getHours() * 60 + now.getMinutes();
  }
}

export function phaseAt(now: number, sunrise: number | null, sunset: number | null): Phase {
  if (sunrise === null || sunset === null) return now >= 6 * 60 && now < 18 * 60 ? "day" : "night";
  if (Math.abs(now - sunrise) <= GOLDEN) return "sunrise";
  if (Math.abs(now - sunset) <= GOLDEN) return "sunset";
  return now > sunrise && now < sunset ? "day" : "night";
}

/** How far through the daylight we are, 0 at sunrise and 1 at sunset (clamped). */
export function dayProgress(now: number, sunrise: number, sunset: number): number {
  return Math.max(0, Math.min(1, (now - sunrise) / (sunset - sunrise)));
}

/** The sun (or moon) on an arc over the 1200 x 300 scene. At night the moon crosses the sky instead. */
export function skyPosition(progress: number): { x: number; y: number } {
  return { x: 120 + progress * 960, y: 175 - Math.sin(progress * Math.PI) * 115 };
}

/** Where the moon sits: progress through the night, sunset to the next sunrise. */
export function nightProgress(now: number, sunrise: number, sunset: number): number {
  const length = 1440 - (sunset - sunrise);
  const since = now >= sunset ? now - sunset : now + 1440 - sunset;
  return Math.max(0, Math.min(1, since / length));
}

/** A point on the dial's half circle (centre 94,92, radius 80), 0 = left end, 1 = right end. */
export function dialPoint(progress: number): { x: number; y: number } {
  const angle = Math.PI * (1 - progress);
  return { x: 94 + 80 * Math.cos(angle), y: 92 - 80 * Math.sin(angle) };
}

export function spanText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h} h ${m} m` : `${m} m`;
}

/** "4 h 39 m of daylight left", or what's next once the sun is down. */
export function daylightText(now: number, sunrise: number | null, sunset: number | null): string {
  if (sunrise === null || sunset === null) return "No sunrise or sunset today";
  if (now < sunrise) return `${spanText(sunrise - now)} until sunrise`;
  if (now < sunset) return `${spanText(sunset - now)} of daylight left`;
  return `The sun set ${spanText(now - sunset)} ago`;
}

/** "13:21" */
export function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
