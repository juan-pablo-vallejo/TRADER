// The foreground location stamp. The phone's prompt comes only from the page that says
// what a stamp is, or from an admin's "Set the jobsite's location here" (currentFix below;
// location-rules.ts); with permission never asked, nothing is read. A reading
// is taken while the app is in front and kept for a short while; a capture reads the one in
// hand and never waits for another. Permission refused, a reading too old or none at all is
// a record with no location, which the server flags for the office — never a blocked clock.
import type { LaborPayload, Role } from "@trader/api/contract";
import * as Location from "expo-location";

import { LOCATION_PAGE_SEEN, locationRow, locationStep } from "./location-rules";
import { deviceStore } from "./store/device";
import { settledWithin } from "./token";

// How old a reading may be and still say where a tap happened.
const LOCATION_FRESH_MS = 2 * 60_000;

type Reading = { at: number; value: NonNullable<LaborPayload["location"]> };
let last: Reading | null = null;

export function locationStamp(now: number): LaborPayload["location"] {
  return last !== null && now >= last.at && now - last.at <= LOCATION_FRESH_MS
    ? last.value
    : null;
}

// What the phone says of the foreground permission, and whether the page before its prompt
// was seen (location-rules.ts): what the app does next.
export async function nextLocationStep(): Promise<"read" | "page" | "none"> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    const seen = (await deviceStore.read(LOCATION_PAGE_SEEN)) !== null;
    return locationStep(permission, seen);
  } catch {
    return "none";
  }
}

// Whether Me shows its way back to the page (location-rules.ts, locationRow).
export async function showsLocationRow(input: {
  role: Role;
  stamps: boolean;
}): Promise<boolean> {
  try {
    return locationRow({
      ...input,
      permission: await Location.getForegroundPermissionsAsync(),
      seen: (await deviceStore.read(LOCATION_PAGE_SEEN)) !== null,
    });
  } catch {
    return false;
  }
}

// The page's own button: the phone's prompt, while the app is in use only, then a reading.
// The page counts as seen however it ends.
export async function askLocation(): Promise<boolean> {
  await deviceStore.write(LOCATION_PAGE_SEEN, "yes");
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.granted) void refreshLocation();
    return permission.granted;
  } catch {
    return false;
  }
}

// The last reading while it is fresh, for Today's choice of job (sync/today.ts, jobOffered).
export const lastReading = (now: number): { lat: number; lng: number } | null =>
  locationStamp(now);

// Reads where the person allowed it, and never asks: only the page before the prompt does
// (app/location-page.tsx). Any failure leaves what was there. One request at a time: a fix
// that is slow to come is waited for, not asked for again, until the deadline: some phones
// never answer, and a fix that comes after it is let go.
export const FIX_DEADLINE_MS = 60_000;
let asking = false;
export async function refreshLocation(): Promise<void> {
  if (asking) return;
  asking = true;
  let over = false;
  const read = async () => {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      if (!over) last = null;
      return;
    }
    const keep = (position: Location.LocationObject) => {
      if (over) return;
      last = {
        // When the reading was taken, not when it was asked for.
        at: Math.min(Date.now(), position.timestamp),
        value: {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracyM: position.coords.accuracy,
        },
      };
    };
    // What the phone already knows comes back at once; a new fix can take a while, and on
    // some phones never comes indoors.
    const known = await Location.getLastKnownPositionAsync({ maxAge: LOCATION_FRESH_MS });
    if (known !== null) keep(known);
    // GPS-grade: it is asked to say a tap was at a jobsite, and a network-only reading
    // cannot — nor is there one at all on some devices.
    keep(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }));
  };
  try {
    await settledWithin(read(), FIX_DEADLINE_MS);
  } catch {
    // No reading: the next refresh tries again.
  } finally {
    over = true;
    asking = false;
  }
}

// Where the phone is now, asked for on purpose: the Crew tab's "Set the jobsite's location
// here". A fresh GPS-grade fix or nothing: an old or coarse reading would put the jobsite
// in the wrong place for every clock-in after. Permission is asked for if it can be.
export async function currentFix(): Promise<{ lat: number; lng: number } | null> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }
    if (!permission.granted) return null;
    const position = await settledWithin(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      FIX_DEADLINE_MS,
    );
    return { lat: position.coords.latitude, lng: position.coords.longitude };
  } catch {
    return null;
  }
}
