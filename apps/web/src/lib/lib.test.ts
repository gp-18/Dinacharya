import { describe, expect, it } from "vitest";

import { BUILT_PAGES, findPage, isActive, placeholderSlugs, SECTIONS, TAB_BAR } from "./nav";
import { isPublicPath, safeNextPath } from "./supabase/config";
import { isTheme, resolveTheme } from "./theme";

describe("nav", () => {
  it("has the 13 side-menu pages with unique slugs", () => {
    expect(SECTIONS).toHaveLength(13);
    expect(new Set(placeholderSlugs).size).toBe(placeholderSlugs.length);
  });

  it("gives built pages their own route instead of the placeholder", () => {
    for (const slug of BUILT_PAGES) {
      expect(findPage(slug), slug).toBeDefined();
      expect(placeholderSlugs).not.toContain(slug);
    }
  });

  it("has a page for every tab except More", () => {
    for (const tab of TAB_BAR.filter((t) => t.href !== "/more")) {
      expect(findPage(tab.href.slice(1)), tab.href).toBeDefined();
    }
  });

  it("matches the active item by path prefix only on segment boundaries", () => {
    expect(isActive("/money", "/money")).toBe(true);
    expect(isActive("/money/accounts", "/money")).toBe(true);
    expect(isActive("/moneybags", "/money")).toBe(false);
  });
});

describe("theme", () => {
  it("resolves system from the OS preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });

  it("validates stored values", () => {
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("neon")).toBe(false);
    expect(isTheme(null)).toBe(false);
  });
});

describe("auth redirects", () => {
  it("only allows same-site relative next paths", () => {
    expect(safeNextPath("/money?tab=bills")).toBe("/money?tab=bills");
    expect(safeNextPath("//evil.com")).toBe("/today");
    expect(safeNextPath("/\\evil.com")).toBe("/today");
    expect(safeNextPath("https://evil.com")).toBe("/today");
    expect(safeNextPath(null)).toBe("/today");
  });

  it("knows which paths are public", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/authors")).toBe(false);
    expect(isPublicPath("/today")).toBe(false);
  });
});
