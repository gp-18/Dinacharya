import { describe, expect, it } from "vitest";

import { CHECK_EVERY_MS, dueForCheck, hasMoved, kmBetween } from "./location";

const ahmedabad = { lat: 23.0225, lng: 72.5714, timezone: "Asia/Kolkata" };

describe("location", () => {
  it("measures distance in km", () => {
    const mumbai = { lat: 19.076, lng: 72.8777 };
    expect(Math.round(kmBetween(ahmedabad, mumbai))).toBeGreaterThan(430);
    expect(Math.round(kmBetween(ahmedabad, mumbai))).toBeLessThan(450);
    expect(kmBetween(ahmedabad, ahmedabad)).toBe(0);
  });

  it("only counts a real move or a new time zone", () => {
    expect(hasMoved(ahmedabad, { ...ahmedabad, lat: 23.05 })).toBe(false); // ~3 km, across town
    expect(hasMoved(ahmedabad, { ...ahmedabad, lat: 23.2 })).toBe(true); // ~20 km
    expect(hasMoved(ahmedabad, { ...ahmedabad, timezone: "Asia/Dubai" })).toBe(true);
  });

  it("checks at most every half hour", () => {
    expect(dueForCheck(null, 1000)).toBe(true);
    expect(dueForCheck(1000, 1000 + CHECK_EVERY_MS - 1)).toBe(false);
    expect(dueForCheck(1000, 1000 + CHECK_EVERY_MS)).toBe(true);
  });
});
