import { describe, expect, it } from "vitest";

import type { Ipo, IpoApplication } from "@/lib/api";

import {
  blockedMoney,
  dayRange,
  isStale,
  listingBand,
  median,
  odds,
  quoteAge,
  sellPlan,
  sortIpos,
  stage,
  statusLabel,
  summarise,
  track,
} from "./ipo";

const TODAY = "2026-12-24";

function ipo(extra: Partial<Ipo> = {}): Ipo {
  return {
    name: "Supreet Chemicals",
    segment: "Mainboard",
    exchange: "NSE/BSE",
    open: "2026-12-22",
    close: "2026-12-24",
    allot: "2026-12-28",
    listing: "2026-12-30",
    low: 134,
    high: 142,
    lot: 105,
    size: 400,
    slug: null,
    check: null,
    sub: { total: 3.81, retail: 3.03, lots: 93896, apps: 234041, at: "2026-12-24 10:30" },
    quotes: [
      { source: "ipomaster", gmp: 12, at: "2026-12-24 08:41" },
      { source: "ipoguide", gmp: 15, at: "2026-12-23 17:38" },
    ],
    history: [
      { date: "2026-12-23", gmp: 12 },
      { date: "2026-12-24", gmp: 13.5 },
    ],
    ...extra,
  };
}

describe("the brief's numbers", () => {
  it("works out the Carlsberg example exactly", () => {
    const s = summarise(ipo({ name: "Carlsberg India", high: 425, low: 400, lot: 35, quotes: [{ source: "a", gmp: 96.5, at: "2026-12-24 09:00" }] }), TODAY);
    expect([s.invest, s.mayGet, s.profit]).toEqual([14875, 18253, 3378]);
  });

  it("matches the Supreet card", () => {
    const s = summarise(ipo(), TODAY);
    expect(s.gmp).toBe(13.5);
    expect(s.gmpPercent?.toFixed(1)).toBe("9.5");
    expect([s.listingPrice, s.invest, s.mayGet, s.profit]).toEqual([155.5, 14910, 16328, 1418]);
    expect(s.chance?.text).toBe("About 4 in 10 people");
    expect(s.chance?.oneIn).toBe(2.5);
    expect(s.sitesDisagree).toBe(false);
    expect(s.change).toBe(1.5);
    expect(s.expected).toBe(Math.round((93896 / 234041) * 1418));
  });

  it("uses 2 lots for SME and flags sites that disagree", () => {
    const s = summarise(ipo({ segment: "SME", high: 100, lot: 1200, quotes: [22, 30, 34].map((gmp) => ({ source: `s${gmp}`, gmp, at: "2026-12-24 09:00" })) }), TODAY);
    expect([s.shares, s.invest, s.gmp, s.sitesDisagree]).toEqual([2400, 240000, 30, true]);
  });

  it("never turns a missing GMP into ₹0", () => {
    const s = summarise(ipo({ quotes: [], sub: null, lot: null }), TODAY);
    expect([s.gmp, s.gmpPercent, s.listingPrice, s.mayGet, s.profit, s.expected, s.chance, s.shares]).toEqual([null, null, null, null, null, null, null, null]);
    const zero = summarise(ipo({ quotes: [{ source: "a", gmp: 0, at: "2026-12-24 09:00" }] }), TODAY);
    expect([zero.gmp, zero.profit]).toEqual([0, 0]);
  });

  it("handles negative GMP", () => {
    const s = summarise(ipo({ high: 220, lot: 68, quotes: [{ source: "a", gmp: -4, at: "2026-12-24 09:00" }] }), TODAY);
    expect([s.listingPrice, s.mayGet, s.profit]).toEqual([216, 14688, -272]);
  });

  it("falls back to times subscribed for the chance", () => {
    const c = odds({ sub: { total: 90, retail: 85.4, lots: null, apps: null, at: "x" } });
    expect([c?.fromApplications, c?.oneIn, c?.text]).toEqual([false, 85, "About 1 in 100 people"]);
    expect(odds({ sub: { total: 0.5, retail: 0.4, lots: null, apps: null, at: "x" } })?.text).toBe("Almost everyone who applies");
    expect(odds({ sub: null })).toBeNull();
    expect(median([])).toBeNull();
  });
});

describe("stages and labels", () => {
  it("labels each stage", () => {
    const label = (extra: Partial<Ipo>, today = TODAY) => statusLabel(summarise(ipo(extra), today), today);
    expect(label({ open: "2026-12-28", close: "2026-12-30" })).toBe("Opens 28 Dec");
    expect(label({ close: "2026-12-26" })).toBe("Open");
    expect(label({})).toBe("Closes today");
    expect(label({}, "2026-12-28")).toBe("Allotment today");
    expect(label({}, "2026-12-29")).toBe("Closed");
    expect(label({}, "2026-12-30")).toBe("Listed");
    expect(stage({ open: "2026-12-22", close: "2026-12-24", listing: null }, "2027-01-30")).toBe("Closed");
  });

  it("writes date ranges", () => {
    expect(dayRange("2026-12-22", "2026-12-24")).toBe("22 – 24 Dec");
    expect(dayRange("2026-12-30", "2027-01-01")).toBe("30 Dec – 1 Jan");
  });

  it("ages quotes and the feed", () => {
    const now = new Date("2026-12-24T10:00:00+05:30");
    expect(quoteAge({ at: "2026-12-24 08:41" }, now)).toEqual({ text: "Today, 8:41 am", old: false });
    expect(quoteAge({ at: "2026-12-23 17:38" }, now).text).toBe("Yesterday, 5:38 pm");
    expect(quoteAge({ at: "2026-12-22 19:32" }, now)).toEqual({ text: "2 days old", old: true });
    expect(isStale("2026-12-24T03:00:00Z", now)).toBe(false);
    expect(isStale("2026-12-22T10:00:00Z", now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });

  it("sorts with missing figures last", () => {
    const list = [ipo({ name: "A", quotes: [] }), ipo({ name: "B" }), ipo({ name: "C", quotes: [{ source: "a", gmp: 40, at: "x" }] })].map((i) => summarise(i, TODAY));
    expect(sortIpos(list, "gmp").map((s) => s.name)).toEqual(["C", "B", "A"]);
    expect(sortIpos(list, "expected").map((s) => s.name)).toEqual(["C", "B", "A"]);
    const ties = [ipo({ name: "Done", close: "2026-12-20", quotes: [] }), ipo({ name: "Live", quotes: [] })].map((i) => summarise(i, TODAY));
    expect(sortIpos(ties, "expected").map((s) => s.name)).toEqual(["Live", "Done"]);
  });
});

describe("applications", () => {
  const app = (extra: Partial<IpoApplication>): IpoApplication => ({
    id: "1",
    ipo_name: "X",
    segment: "Mainboard",
    lots: 1,
    price: 100,
    amount: 15000,
    status: "applied",
    shares: null,
    open_price: null,
    sold_price: null,
    sold_on: null,
    profit: null,
    created_at: "2026-12-24T00:00:00Z",
    ...extra,
  });

  it("adds up blocked money and the track record", () => {
    const list = [app({}), app({ amount: 240000 }), app({ status: "sold", profit: 1680 }), app({ status: "not_allotted" })];
    expect(blockedMoney(list)).toBe(255000);
    expect(track(list)).toEqual({ applied: 4, decided: 2, got: 1, profit: 1680 });
  });
});

describe("the selling plan", () => {
  const plan = (open: number | null, extra: Partial<Ipo> = {}, shares = 105) => sellPlan(summarise(ipo(extra), TODAY), 142, shares, open);

  it("knows each exchange's first-day limit", () => {
    expect(listingBand({ segment: "SME", size: 20 })).toBe(0.05);
    expect(listingBand({ segment: "Mainboard", size: 200 })).toBe(0.05);
    expect(listingBand({ segment: "Mainboard", size: 400 })).toBe(0.2);
    expect(listingBand({ segment: "Mainboard", size: null })).toBeNull();
  });

  it("before the open, shows what the grey market expects", () => {
    const p = plan(null);
    expect([p.expected, p.range, p.band, p.opened]).toEqual([155.5, [154, 157], 0.2, null]);
  });

  it("a strong open: half at the open, the rest protected and aimed at the upper limit", () => {
    const p = plan(160);
    expect(p.opened?.mood).toBe("strong");
    expect(p.opened?.upper).toBe(192);
    expect(p.opened?.steps.map((s) => [s.price, s.profit])).toEqual([
      [160, 52 * 18],
      [160, 53 * 18],
      [192, 53 * 50],
    ]);
    expect(p.opened?.best).toBe(105 * 50);
  });

  it("a soft open and an open below the IPO price", () => {
    expect(plan(150).opened?.mood).toBe("soft");
    expect(plan(150).opened?.steps[1].price).toBe(142); // never a stop-loss below your price
    const below = plan(130, { size: 200 });
    expect(below.opened?.mood).toBe("below");
    expect(below.opened?.steps.map((s) => [s.price, s.profit])).toEqual([
      [130, -1260],
      [123.5, -1942],
    ]);
  });

  it("SME: halves in whole lots and caps the open at 90% above the price", () => {
    const sme = sellPlan(summarise(ipo({ segment: "SME", lot: 1200, high: 100 }), TODAY), 100, 2400, 130);
    expect(sme.openCap).toBe(190);
    expect(sme.opened?.steps[0].text).toContain("1,200 shares");
    const oneLot = sellPlan(summarise(ipo({ segment: "SME", lot: 1200, high: 100 }), TODAY), 100, 1200, 130);
    expect(oneLot.opened?.steps[0].text).toContain("Stop-loss for the other 1,200");
  });
});
