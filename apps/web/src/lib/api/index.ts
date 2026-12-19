"use client";

import { getSupabase } from "@/lib/supabase/browser";

import { createApiClient } from "./client";
import type { components } from "./schema";

export { ApiError } from "./client";

export type Profile = components["schemas"]["Profile"];
/** The editable part of a profile, complete (what the Settings form holds and PUTs). */
export type ProfileSettings = Omit<Profile, "id" | "created_at" | "updated_at">;

/** The browser's API client. Calls go to /api/... on this origin (rewritten to the API). */
export const api = createApiClient({
  getToken: async () => (await getSupabase().auth.getSession()).data.session?.access_token ?? null,
  onUnauthorized: () => {
    if (!window.location.pathname.startsWith("/login")) {
      // A full reload on purpose: drops all cached data once the session is gone.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
  },
});
