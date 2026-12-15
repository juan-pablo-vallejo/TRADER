// Keeping to Google's 30 days (contract/places.ts): a `google` location read 25 days ago or
// more is asked again by its place's id and its coordinates and time replaced; one older
// than 30 days that could not be read again loses its coordinates and radius. The place's
// id and the address stay, and the job reads as having no location until it is found
// again. Pasted and phone locations are the office's own and never expire. Every read and
// the `location` flag already treat an aged one as no location (servedPlace), so this only
// clears what is no longer served.
//
// Two transactions, Google asked between them, so no lock is held while it answers: one
// reads what is due, one writes. Each write names the time it read, so a save that changed
// the location meanwhile is left as it is. Run under the wall, as the admin whose job.list,
// overview.today or shift.week has just answered (refreshAfter, below).
import { jobs } from "@trader/db/schema";
import { and, eq, isNotNull, lte } from "drizzle-orm";

import { daysBefore, KEEP_DAYS, REFRESH_AFTER_DAYS } from "../contract/places";
import type { Context, Tx } from "../core/context";
import { reportFailure } from "../core/report";
import { inCallerTransaction, PROTECTED_TIMEOUTS } from "../core/trpc";
import type { Found, Geocoder } from "./places";

// A transaction as the caller, under the wall.
export type AsCaller = <T>(body: (tx: Tx) => Promise<T>) => Promise<T>;

export async function refreshPlaces(
  run: AsCaller,
  geocoder: Geocoder,
  now: Date,
): Promise<{ refreshed: number; cleared: number }> {
  const due = daysBefore(now, REFRESH_AFTER_DAYS);
  const expired = daysBefore(now, KEEP_DAYS);
  const rows = await run((tx) =>
    tx
      .select({ id: jobs.id, placeId: jobs.placeId, locatedAt: jobs.locatedAt })
      .from(jobs)
      .where(
        and(
          eq(jobs.locationSource, "google"),
          isNotNull(jobs.locationLat),
          lte(jobs.locatedAt, due),
        ),
      ),
  );
  if (rows.length === 0) return { refreshed: 0, cleared: 0 };
  // One at a time: a company has a handful of jobsites, and Google is asked no faster.
  const answers: ((typeof rows)[number] & { found: Found | null })[] = [];
  for (const row of rows) {
    const found =
      row.placeId === null
        ? null
        : await geocoder.byPlaceId(row.placeId).catch(() => null);
    answers.push({ ...row, found });
  }
  return run(async (tx) => {
    let refreshed = 0;
    let cleared = 0;
    for (const a of answers) {
      // Untouched since it was read: still Google's, still read at that time.
      const unchanged = and(
        eq(jobs.id, a.id),
        eq(jobs.locationSource, "google"),
        eq(jobs.locatedAt, a.locatedAt!),
      );
      if (a.found !== null) {
        const done = await tx
          .update(jobs)
          .set({
            locationLat: a.found.lat,
            locationLng: a.found.lng,
            placeId: a.found.placeId,
            locatedAt: now,
          })
          .where(unchanged)
          .returning({ id: jobs.id });
        refreshed += done.length;
      } else if (a.locatedAt!.getTime() < expired.getTime()) {
        const done = await tx
          .update(jobs)
          .set({
            locationLat: null,
            locationLng: null,
            locationRadiusM: null,
            locatedAt: null,
          })
          .where(unchanged)
          .returning({ id: jobs.id });
        cleared += done.length;
      }
    }
    return { refreshed, cleared };
  });
}

// After an admin's read has answered: as that admin, under the wall, at most once an hour
// per sign-in on a server instance, so a screen read again and again asks nothing more.
// What fails is reported and changes no answer.
//
// Knowingly left: a company whose office nobody opens for a month keeps aged coordinates in
// its rows until someone does; they are not served or used meanwhile. A daily run for every
// company would need a way across the wall, which is the owner's to decide.
const ONCE_PER_MS = 60 * 60_000;
const lastRun = new Map<string, number>();

export function refreshAfter(ctx: Context): void {
  const { db, identity, geocoder, reporter, requestId } = ctx;
  if (identity === null) return;
  const now = Date.now();
  const last = lastRun.get(identity.subject);
  if (last !== undefined && now - last < ONCE_PER_MS) return;
  lastRun.set(identity.subject, now);
  const asCaller: AsCaller = (body) =>
    inCallerTransaction(db, identity, (tx) => body(tx), ctx.waits ?? PROTECTED_TIMEOUTS);
  ctx.later(() =>
    refreshPlaces(asCaller, geocoder, new Date(now)).then(
      () => undefined,
      (error: unknown) =>
        reportFailure(reporter, error, {
          source: "request",
          path: "job.refreshPlaces",
          type: "unknown",
          requestId,
        }),
    ),
  );
}
