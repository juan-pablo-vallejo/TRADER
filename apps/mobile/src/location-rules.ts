// When the phone reads or asks for the location a tap is stamped with. Pure: the screens and
// location.ts ask this. The phone's prompt never comes before the page that says what a
// stamp is (app/location-page.tsx), and the app never asks on its own: the page's button
// asks, and so does an admin's own "Set the jobsite's location here" on Crew (location.ts,
// currentFix), a reading asked for on purpose that stamps no tap. A person who already
// allowed or refused never sees the page; one who closed it is not asked again, and their
// entries carry no location, as a refusal's do, until they open it again from Me.
import type { Role } from "@trader/api/contract";

export type Permission = {
  status: "granted" | "denied" | "undetermined";
  canAskAgain: boolean;
};

// Where the page was seen on this phone (the device's key-value table).
export const LOCATION_PAGE_SEEN = "location-page-seen";

export function locationStep(
  permission: Permission,
  seen: boolean,
): "read" | "page" | "none" {
  if (permission.status === "granted") return "read";
  if (permission.status === "undetermined" && permission.canAskAgain && !seen) {
    return "page";
  }
  return "none";
}

// Me's row "Location at the clock": the way back to the page for a worker whose taps are
// stamped and who closed it before the phone was ever asked.
export const locationRow = (input: {
  permission: Permission;
  seen: boolean;
  role: Role;
  stamps: boolean;
}): boolean =>
  input.role === "worker" &&
  input.stamps &&
  input.seen &&
  input.permission.status === "undetermined" &&
  input.permission.canAskAgain;
