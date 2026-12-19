import { describe, expect, it } from "vitest";

import { barShare, entryAmount, entryMeta, parseAmount, rupees } from "./money";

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
