/**
 * Every number the Investments page shows (SPEC 3.17), from the brief's calc.mjs, plus the
 * expected gain per application and the listing-day selling plan. Pure functions.
 */

import type { Ipo, IpoApplication, IpoQuote } from "@/lib/api";

export const STALE_HOURS = 36;
export const OLD_QUOTE_DAYS = 2;
export const DISAGREE_SHARE = 0.05;
const DAY_MS = 86_400_000;

export type Stage = "Upcoming" | "Open" | "Closed" | "Listed";
export type Segment = Ipo["segment"];

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Today's date in India, YYYY-MM-DD. IPO dates are Indian dates. */
export const todayIST = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** 'YYYY-MM-DD HH:MM' in IST as a Date. */
export const istTime = (at: string) => new Date(`${at.replace(" ", "T")}:00+05:30`);

export function stage(ipo: Pick<Ipo, "open" | "close" | "listing">, today: string): Stage {
  if (ipo.listing && ipo.listing <= today) return "Listed";
  if (today < ipo.open) return "Upcoming";
  return today > ipo.close ? "Closed" : "Open";
}

/** The smallest retail bid: 1 lot on the mainboard, 2 lots for SME. */
export const minLots = (ipo: Pick<Ipo, "segment">) => (ipo.segment === "SME" ? 2 : 1);

export type Chance = {
  /** Applicants per person who can get shares. */
  x: number;
  /** From application counts (true) or from times subscribed (false). */
  fromApplications: boolean;
  oneIn: number;
  text: string;
  /** 0..1, the share of applicants who get shares. */
  share: number;
};

export function odds(ipo: Pick<Ipo, "sub">): Chance | null {
  const s = ipo.sub;
  if (!s) return null;
  const fromApplications = Boolean(s.lots && s.apps);
  const x = fromApplications ? (s.apps as number) / (s.lots as number) : s.retail;
  if (x == null || !(x >= 0)) return null;
  const base = x <= 10 ? 10 : x <= 100 ? 100 : 1000;
  return {
    x,
    fromApplications,
    oneIn: x <= 1 ? 1 : x < 10 ? +x.toFixed(1) : Math.round(x),
    text: x <= 1 ? "Almost everyone who applies" : `About ${Math.max(1, Math.round(base / x))} in ${base} people`,
    share: x <= 1 ? 1 : 1 / x,
  };
}

export type Summary = Ipo & {
  stage: Stage;
  gmp: number | null;
  gmpPercent: number | null;
  listingPrice: number | null;
  sitesDisagree: boolean;
  gmpLow: number | null;
  gmpHigh: number | null;
  shares: number | null;
  invest: number | null;
  mayGet: number | null;
  profit: number | null;
  chance: Chance | null;
  /** chance x profit: what one application is worth on average. */
  expected: number | null;
  /** GMP change since the previous day's check. */
  change: number | null;
};

export function summarise(ipo: Ipo, today = todayIST()): Summary {
  const g = ipo.quotes.map((q) => q.gmp);
  const gmp = median(g);
  const low = g.length ? Math.min(...g) : null;
  const high = g.length ? Math.max(...g) : null;
  const shares = ipo.lot ? ipo.lot * minLots(ipo) : null;
  const profit = shares && gmp != null ? Math.round(gmp * shares) : null;
  const chance = odds(ipo);
  const history = [...ipo.history].sort((a, b) => a.date.localeCompare(b.date));
  const previous = history.filter((h) => h.date < today).at(-1);
  return {
    ...ipo,
    stage: stage(ipo, today),
    gmp,
    gmpPercent: gmp == null ? null : (gmp / ipo.high) * 100,
    listingPrice: gmp == null ? null : ipo.high + gmp,
    sitesDisagree: g.length > 1 && ((high as number) - (low as number)) / ipo.high > DISAGREE_SHARE,
    gmpLow: low,
    gmpHigh: high,
    shares,
    invest: shares ? ipo.high * shares : null,
    mayGet: shares && gmp != null ? Math.round((ipo.high + gmp) * shares) : null,
    profit,
    chance,
    expected: chance && profit != null ? Math.round(chance.share * profit) : null,
    change: gmp != null && previous ? +(gmp - previous.gmp).toFixed(2) : null,
  };
}

/** The label on a card: Opens 28 Dec, Open, Closes today, Allotment today, Closed or Listed. */
export function statusLabel(s: Pick<Summary, "stage" | "open" | "close" | "allot">, today: string): string {
  if (s.stage === "Upcoming") return `Opens ${shortDay(s.open)}`;
  if (s.stage === "Open") return s.close === today ? "Closes today" : "Open";
  if (s.stage === "Closed") return s.allot === today ? "Allotment today" : "Closed";
  return "Listed";
}

/** "22 Dec" from an ISO date. */
export const shortDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** "22 – 24 Dec", or "30 Dec – 1 Jan" across months. */
export function dayRange(from: string, to: string): string {
  const [a, b] = [shortDay(from), shortDay(to)];
  return from.slice(0, 7) === to.slice(0, 7) ? `${a.split(" ")[0]} – ${b}` : `${a} – ${b}`;
}

/** How old a site's figure is, and whether it's old enough to flag. */
export function quoteAge(q: Pick<IpoQuote, "at">, now = new Date()): { text: string; old: boolean } {
  const at = istTime(q.at);
  if (Number.isNaN(at.getTime())) return { text: "time unknown", old: false };
  const days = Math.floor((Date.parse(todayIST(now)) - Date.parse(todayIST(at))) / DAY_MS);
  const time = at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const text = days <= 0 ? `Today, ${time}` : days === 1 ? `Yesterday, ${time}` : `${days} days old`;
  return { text, old: days >= OLD_QUOTE_DAYS };
}

/** True when the last update is over 36 hours old (or there has never been one). */
export const isStale = (updated: string | null, now = new Date()) => !updated || now.getTime() - Date.parse(updated) > STALE_HOURS * 3_600_000;

export type SortKey = "expected" | "gmp" | "chance" | "closing";
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "expected", label: "Best expected gain" },
  { key: "gmp", label: "Highest GMP" },
  { key: "chance", label: "Best allotment chance" },
  { key: "closing", label: "Latest closing" },
];

/** Ties (often: no figures yet) put what you can still bid on first. */
const STAGE_ORDER: Record<Stage, number> = { Open: 0, Upcoming: 1, Closed: 2, Listed: 3 };

const last = (v: number | null | undefined, dir: 1 | -1) => (v == null ? Infinity : dir * v);

export function sortIpos(list: Summary[], key: SortKey): Summary[] {
  const by: Record<SortKey, (s: Summary) => number> = {
    expected: (s) => last(s.expected, -1),
    gmp: (s) => last(s.gmpPercent, -1),
    chance: (s) => last(s.chance?.x, 1),
    closing: (s) => -Date.parse(s.close),
  };
  return [...list].sort((a, b) => by[key](a) - by[key](b) || STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || a.name.localeCompare(b.name));
}

// ---------- your applications ----------

/** Money held by UPI mandates for bids still waiting on allotment. */
export function blockedMoney(applications: IpoApplication[]): number {
  return applications.filter((a) => a.status === "applied").reduce((sum, a) => sum + a.amount, 0);
}

export function track(applications: IpoApplication[]) {
  const decided = applications.filter((a) => a.status !== "applied");
  const got = decided.filter((a) => a.status === "allotted" || a.status === "sold");
  return {
    applied: applications.length,
    decided: decided.length,
    got: got.length,
    profit: applications.reduce((sum, a) => sum + (a.profit ?? 0), 0),
  };
}

// ---------- listing day ----------

/** Prices move in steps of 5 paise. */
export const tick = (price: number) => Math.round(price * 20) / 20;

/**
 * The most a new listing may move on its first day, from its opening price: 5% for SME
 * and for issues up to ₹250 crore, 20% for bigger ones. Null when the size isn't known.
 */
export function listingBand(ipo: Pick<Ipo, "segment" | "size">): number | null {
  if (ipo.segment === "SME") return 0.05;
  if (ipo.size == null) return null;
  return ipo.size <= 250 ? 0.05 : 0.2;
}

/** SME listings may not open more than 90% above the IPO price. */
export const smeOpenCap = (price: number) => tick(price * 1.9);

export type PlanStep = { text: string; price: number; profit: number };
export type SellPlan = {
  /** The listing price the grey market points to, and the sites' range. */
  expected: number | null;
  range: [number, number] | null;
  band: number | null;
  openCap: number | null;
  opened: null | {
    mood: "strong" | "soft" | "below";
    upper: number | null;
    lower: number | null;
    steps: PlanStep[];
    /** Profit if every share sold at today's upper limit: the most possible today. */
    best: number | null;
  };
};

type PlanIpo = Pick<Ipo, "segment" | "size" | "lot"> & Pick<Summary, "listingPrice" | "gmpLow" | "gmpHigh">;

/**
 * A listing-day selling plan for allotted shares. Nobody can know the day's top: the plan
 * locks in part of the gain at the open, protects the rest with a stop-loss, and aims the
 * rest at the highest price the exchange allows today.
 */
export function sellPlan(ipo: PlanIpo, price: number, shares: number, openPrice: number | null): SellPlan {
  const band = listingBand(ipo);
  const expected = ipo.listingPrice;
  const range: [number, number] | null = ipo.gmpLow != null && ipo.gmpHigh != null ? [price + ipo.gmpLow, price + ipo.gmpHigh] : null;
  const plan: SellPlan = { expected, range, band, openCap: ipo.segment === "SME" ? smeOpenCap(price) : null, opened: null };
  if (openPrice == null || shares <= 0) return plan;

  const o = openPrice;
  const gain = (at: number, n: number) => Math.round((at - price) * n);
  const upper = band == null ? null : tick(o * (1 + band));
  const lower = band == null ? null : tick(o * (1 - band));
  // SME shares trade in whole lots, so "half" means half the lots.
  const unit = ipo.segment === "SME" && ipo.lot ? ipo.lot : 1;
  const half = Math.floor(shares / unit / 2) * unit;
  const rest = shares - half;
  const steps: PlanStep[] = [];
  let mood: "strong" | "soft" | "below";

  if (o > price && (expected == null || o >= expected)) {
    mood = "strong";
    if (half > 0) steps.push({ text: `Sell ${half.toLocaleString("en-IN")} shares at the open`, price: o, profit: gain(o, half) });
    steps.push({ text: `Stop-loss for the other ${rest.toLocaleString("en-IN")} at the opening price`, price: o, profit: gain(o, rest) });
    if (upper != null) steps.push({ text: `Sell order for those ${rest.toLocaleString("en-IN")} at today’s upper limit`, price: upper, profit: gain(upper, rest) });
  } else if (o > price) {
    mood = "soft";
    steps.push({ text: `Sell all ${shares.toLocaleString("en-IN")} at the open`, price: o, profit: gain(o, shares) });
    const floor = Math.max(price, lower ?? price);
    steps.push({ text: "Or hold, with a stop-loss here", price: floor, profit: gain(floor, shares) });
  } else {
    mood = "below";
    steps.push({ text: `Sell all ${shares.toLocaleString("en-IN")} at the open`, price: o, profit: gain(o, shares) });
    if (lower != null) steps.push({ text: "If you hold, the lowest it can go today", price: lower, profit: gain(lower, shares) });
  }
  plan.opened = { mood, upper, lower, steps, best: upper == null ? null : gain(upper, shares) };
  return plan;
}
