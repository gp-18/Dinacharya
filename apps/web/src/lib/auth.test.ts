import { describe, expect, it } from "vitest";

import { authMessage, callbackUrl, passwordProblem } from "./auth";

describe("auth helpers", () => {
  it("checks passwords", () => {
    expect(passwordProblem("short1")).toMatch(/at least 8/);
    expect(passwordProblem("onlyletters")).toMatch(/letters and numbers/);
    expect(passwordProblem("letters123", "letters124")).toMatch(/don't match/);
    expect(passwordProblem("letters123", "letters123")).toBeNull();
  });

  it("rewords known errors", () => {
    expect(authMessage("Invalid login credentials")).toMatch(/don't match/);
    expect(authMessage("Something else")).toBe("Something else");
  });

  it("builds the email link target", () => {
    expect(callbackUrl("https://x.app", "/reset-password")).toBe("https://x.app/auth/callback?next=%2Freset-password");
  });
});
