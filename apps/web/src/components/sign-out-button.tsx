"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { getSupabase } from "@/lib/supabase/browser";

export function SignOutButton() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    // Drop the offline copies of pages and data on this device.
    navigator.serviceWorker?.controller?.postMessage({ type: "clear-cache" });
    await getSupabase().auth.signOut();
    queryClient.clear();
    router.replace("/login");
    router.refresh();
  }

  return (
    <button type="button" onClick={signOut} disabled={pending} className="btn btn-ghost self-start">
      <LogOut size={16} aria-hidden />
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
