import { describe, expect, it } from "vitest";

import { parseShared, sharedText } from "./share";

describe("parseShared", () => {
  it("reads a bank UPI debit message", () => {
    const text = "Rs.340.00 debited from A/c XX1234 on 24-12-26 to VPA swiggy@axisbank (UPI Ref No 436512345678).";
    expect(parseShared({ text })).toEqual({ kind: "expense", amount: 340, merchant: "swiggy", text });
  });

  it("reads a payment app's 'Paid ₹ to'", () => {
    expect(parseShared({ text: "Paid ₹1,250 to Zomato Ltd on 24 Dec" })).toMatchObject({
      kind: "expense",
      amount: 1250,
      merchant: "Zomato Ltd",
    });
  });

  it("reads a card spend", () => {
    expect(parseShared({ text: "INR 2,499.50 spent on HDFC Bank Card x4321 at AMAZON on 2026-12-24." })).toMatchObject({
      kind: "expense",
      amount: 2499.5,
      merchant: "AMAZON",
    });
  });

  it("reads money coming in as income, with who sent it", () => {
    expect(parseShared({ text: "You have received ₹500 from Rahul Shah via UPI" })).toMatchObject({
      kind: "income",
      amount: 500,
      merchant: "Rahul Shah",
    });
    expect(parseShared({ text: "Rs 75 credited to your account. Ref 123" })).toMatchObject({ kind: "income", amount: 75, merchant: "" });
  });

  it("keeps anything without an amount as a note", () => {
    expect(parseShared({ title: "Rate limiter design", url: "https://example.com/rl" })).toEqual({
      kind: "note",
      text: "Rate limiter design\nhttps://example.com/rl",
    });
    expect(parseShared({ text: "Call me at 5, room 204" })).toEqual({ kind: "note", text: "Call me at 5, room 204" });
  });
});

describe("sharedText", () => {
  it("drops a link the text already carries", () => {
    expect(sharedText({ title: "", text: "Look https://x.dev/a", url: "https://x.dev/a" })).toBe("Look https://x.dev/a");
  });
});
