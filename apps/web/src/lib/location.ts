/**
 * "Use my location": a per-device opt-in. When on, the app reads the phone's position when it
 * opens and moves the profile (city, lat/lng, time zone) only after a real move, so weather,
 * sunrise and reminder times follow you. The position goes to our own API only.
 */

export const AUTO_LOCATION_KEY = "dina.auto-location";
const LAST_CHECK_KEY = "dina.location-checked";
export const MOVE_KM = 10; // smaller moves (across town) don't change weather or sun times
export const CHECK_EVERY_MS = 30 * 60_000;

export type Spot = { lat: number; lng: number; timezone: string };

/** Great-circle distance in km (haversine). */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Worth telling the API: moved far enough, or the phone's time zone changed. */
export function hasMoved(saved: Spot, now: Spot): boolean {
  return now.timezone !== saved.timezone || kmBetween(saved, now) >= MOVE_KM;
}

/** Throttle: at most one position read per half hour per device. */
export function dueForCheck(lastCheck: number | null, now: number): boolean {
  return lastCheck === null || now - lastCheck >= CHECK_EVERY_MS;
}

// ---------- device (browser only) ----------

export function autoLocationOn(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(AUTO_LOCATION_KEY) === "on";
}

const CHANGED = "dina:auto-location";

export function setAutoLocation(on: boolean): void {
  if (on) localStorage.setItem(AUTO_LOCATION_KEY, "on");
  else localStorage.removeItem(AUTO_LOCATION_KEY);
  localStorage.removeItem(LAST_CHECK_KEY);
  window.dispatchEvent(new Event(CHANGED));
}

/** For useSyncExternalStore: the switch can change in this tab or another. */
export function onAutoLocationChange(callback: () => void): () => void {
  window.addEventListener(CHANGED, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGED, callback);
    window.removeEventListener("storage", callback);
  };
}

export function lastCheck(): number | null {
  const v = Number(localStorage.getItem(LAST_CHECK_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function markChecked(at: number): void {
  localStorage.setItem(LAST_CHECK_KEY, String(at));
}

export function deviceTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The phone's position, coarse is fine (city level), cached up to 10 minutes. */
export function readPosition(): Promise<Spot> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("This browser can't share its location."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, timezone: deviceTimezone() }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Location is off for Dinacharya. In Chrome: ⋮ → Settings → Site settings → Location → allow this site (and keep phone Location on)."
              : "Couldn't find your location. Turn on the phone's Location and try again.",
          ),
        ),
      { enableHighAccuracy: false, maximumAge: 10 * 60_000, timeout: 15_000 },
    );
  });
}
