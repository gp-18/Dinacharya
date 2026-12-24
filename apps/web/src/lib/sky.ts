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

/**
 * How high the sun (or moon) stands on its arc: 0 on the horizon at either end, 1 at the top.
 * The hero turns progress and lift into a position per screen size, always in the right part
 * of the sky so it stays clear of the greeting.
 */
export function arcLift(progress: number): number {
  return Math.sin(Math.max(0, Math.min(1, progress)) * Math.PI);
}

/** Where the moon sits: progress through the night, sunset to the next sunrise. */
export function nightProgress(now: number, sunrise: number, sunset: number): number {
  const length = 1440 - (sunset - sunrise);
  const since = now >= sunset ? now - sunset : now + 1440 - sunset;
  return Math.max(0, Math.min(1, since / length));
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

/** The phone's one-liner under the clock: what the sun does next and how soon. */
export function daylightShort(now: number, sunrise: number | null, sunset: number | null): { next: "sunrise" | "sunset"; text: string } | null {
  if (sunrise === null || sunset === null) return null;
  if (now < sunrise) return { next: "sunrise", text: `Sunrise in ${spanText(sunrise - now)}` };
  if (now < sunset) return { next: "sunset", text: `${spanText(sunset - now)} of light` };
  return { next: "sunset", text: `Set ${spanText(now - sunset)} ago` };
}

/** "13:21" */
export function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export type Greeting = "Good morning" | "Good noon" | "Good afternoon" | "Good evening" | "Good night";

const NOON = 12 * 60;
const AFTERNOON = 13 * 60;
const EVENING = 17 * 60;
const WIND_DOWN = 15; // "Good night" starts this many minutes before bedtime

/**
 * The hero's greeting from the clock and my day: morning from waking until 12, noon until 1,
 * afternoon until 5, evening until 15 minutes before bed, then night until I wake.
 * A bedtime after midnight keeps the evening going past 12 am.
 */
export function greetingAt(now: number, wake: number, bed: number): Greeting {
  const night = (bed - WIND_DOWN + 1440) % 1440;
  const awake = wake < night ? now >= wake && now < night : now >= wake || now < night;
  if (!awake) return "Good night";
  if (now < wake) return "Good evening"; // after midnight, before a late bedtime
  if (now < NOON) return "Good morning";
  if (now < AFTERNOON) return "Good noon";
  if (now < EVENING) return "Good afternoon";
  return "Good evening";
}
