/** Small helpers shared by the auth forms (kept pure so they can be tested). */

export const MIN_PASSWORD = 8;

/** A reason the password can't be used, or null when it's fine. */
export function passwordProblem(password: string, confirm?: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters`;
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return "Mix letters and numbers";
  if (confirm !== undefined && password !== confirm) return "The two passwords don't match";
  return null;
}

/** Supabase's error messages, worded for people. */
export function authMessage(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "That email and password don't match. Try again or reset your password.";
  if (m.includes("email not confirmed")) return "Confirm your email first: open the link we sent you.";
  if (m.includes("already registered")) return "There's already an account with this email. Sign in instead.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many tries. Wait a minute and try again.";
  return message;
}

/** Where an email link should land: /auth/callback, then `next`. */
export function callbackUrl(origin: string, next: string): string {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", next);
  return url.toString();
}
