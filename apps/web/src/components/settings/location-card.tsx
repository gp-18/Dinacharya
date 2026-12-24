"use client";

import { MapPin } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { toast } from "@/components/ui/toast";
import { useMoveProfile, useProfile } from "@/lib/api/profile";
import { autoLocationOn, markChecked, onAutoLocationChange, readPosition, setAutoLocation } from "@/lib/location";

/** Per-device opt-in: weather, sunrise and reminder times follow the phone. */
export function LocationCard() {
  const { data: profile } = useProfile();
  const move = useMoveProfile();
  // null on the server: the switch lives in this device's storage.
  const on = useSyncExternalStore<boolean | null>(onAutoLocationChange, autoLocationOn, () => null);
  const [busy, setBusy] = useState(false);

  const update = async (turnOn: boolean) => {
    setBusy(true);
    try {
      const spot = await readPosition(); // asks for permission the first time
      const saved = await move.mutateAsync(spot);
      if (turnOn) {
        setAutoLocation(true); // clears the throttle, so mark the check after it
      }
      markChecked(Date.now());
      toast(`Location set to ${saved.city}`);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Couldn't find your location", "error");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = () => {
    setAutoLocation(false);
    toast("Location stays where it is now");
  };

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="location-heading">
      <h2 id="location-heading" className="heading text-[25px]">
        Location
      </h2>
      <p className="text-sm text-ink-2">
        {profile ? (
          <>
            Now: <strong className="font-medium text-ink">{profile.city}</strong> · {profile.timezone}.
          </>
        ) : (
          "Loading…"
        )}{" "}
        Weather, sunrise and sunset, the greeting and reminder times use it.
      </p>
      <p className="text-sm text-muted">
        {on
          ? "On for this device: when you open the app somewhere new (10 km or more away, or a new time zone), it moves here by itself."
          : "Turn it on and the app follows you when you travel. Your position goes only to your own Dinacharya, never to anyone else."}
      </p>
      <div className="flex flex-wrap gap-2">
        {on ? (
          <>
            <button type="button" className="btn btn-ghost" onClick={() => update(false)} disabled={busy}>
              <MapPin className="size-4" aria-hidden /> Update now
            </button>
            <button type="button" className="btn btn-ghost" onClick={turnOff} disabled={busy}>
              Turn off
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => update(true)} disabled={busy || on === null}>
            <MapPin className="size-4" aria-hidden /> Use my location
          </button>
        )}
      </div>
      <p className="text-xs text-muted">
        City names from{" "}
        <a className="underline" href="https://www.geonames.org" target="_blank" rel="noreferrer">
          GeoNames
        </a>{" "}
        (CC BY 4.0).
      </p>
    </section>
  );
}
