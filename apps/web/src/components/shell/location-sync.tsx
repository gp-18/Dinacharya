"use client";

import { useEffect, useRef } from "react";

import { useMoveProfile, useProfile } from "@/lib/api/profile";
import { autoLocationOn, dueForCheck, hasMoved, lastCheck, markChecked, readPosition } from "@/lib/location";

/**
 * With "Use my location" on for this device, check where the phone is when the app opens or comes
 * back to the front (at most every half hour) and move the profile after a real move.
 */
export function LocationSync() {
  const { data: profile } = useProfile();
  const move = useMoveProfile();
  const running = useRef(false);

  useEffect(() => {
    if (!profile) return;
    const check = async () => {
      if (running.current || document.visibilityState !== "visible" || !autoLocationOn()) return;
      if (!dueForCheck(lastCheck(), Date.now())) return;
      running.current = true;
      try {
        const now = await readPosition();
        markChecked(Date.now());
        if (hasMoved(profile, now)) move.mutate(now);
      } catch {
        markChecked(Date.now()); // blocked or no fix: try again later, quietly
      } finally {
        running.current = false;
      }
    };
    void check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- move is stable enough; re-run on profile only
  }, [profile]);

  return null;
}
