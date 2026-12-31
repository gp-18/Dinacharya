import { describe, expect, it } from "vitest";

import { addedIn, balanceLabel, barShare, entryAmount, entryMeta, parseAmount, rupees, startedWith } from "./money";

describe("rupees", () => {
  it("uses Indian grouping and keeps paise only when present", () => {
    expect(rupees(102370)).toBe("₹1,02,370");
    expect(rupees(845.5)).toBe("₹845.50");
    expect(rupees(-340)).toBe("-₹340");
    expect(rupees(1200, { sign: true })).toBe("+₹1,200");
  });
});

describe("entries", () => {
  it("signs amounts by kind", () => {
    expect(entryAmount({ kind: "expense", amount: 340 })).toEqual({ text: "-₹340", tone: "expense" });
    expect(entryAmount({ kind: "income", amount: 52000 })).toEqual({ text: "+₹52,000", tone: "income" });
    expect(entryAmount({ kind: "transfer", amount: 2000 }).tone).toBe("transfer");
  });

  it("describes where money went", () => {
    expect(entryMeta({ kind: "transfer", account: "Union Bank", to_account: "Cash", category: null })).toBe("Union Bank → Cash");
    expect(entryMeta({ kind: "expense", account: "SBI", to_account: null, category: null })).toBe("Uncategorised · SBI");
  });
});

describe("helpers", () => {
  it("sizes bars against a limit or the largest", () => {
    expect(barShare(4920, 6000, 10000)).toEqual({ percent: 82, over: false });
    expect(barShare(7000, 6000, 10000)).toEqual({ percent: 100, over: true });
    expect(barShare(500, null, 1000)).toEqual({ percent: 50, over: false });
    expect(barShare(0, null, 0)).toEqual({ percent: 0, over: false });
  });

  it("reads typed amounts", () => {
    expect(parseAmount("1,450")).toBe(1450);
    expect(parseAmount("₹ 340.5")).toBe(340.5);
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("12abc")).toBeNull();
    expect(parseAmount("1.234")).toBeNull();
  });
});

describe("an account's month", () => {
  const account = { first_month: "2026-12-01", brought_forward: 1000 };

  it("opens in its first month and brings the balance forward after that", () => {
    expect(startedWith(account, "2026-12-01")).toBe("Opening ₹1,000");
    expect(startedWith(account, "2027-01-01")).toBe("Brought forward ₹1,000");
    expect(startedWith(account, "2026-11-01")).toBeNull();
    expect(addedIn(account)).toBe("Added in December 2026");
  });

  it("names the balance for a past, the current and a coming month", () => {
    const label = (month: string) => balanceLabel(month, "2027-01-05");
    expect([label("2026-12-01"), label("2027-01-01"), label("2027-02-01")]).toEqual(["Closing balance", "Balance now", "Balance so far"]);
  });
});
