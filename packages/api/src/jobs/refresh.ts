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
import { and, eq, isNotNull, isNull, lte, or } from "drizzle-orm";

import { daysBefore, KEEP_DAYS, REFRESH_AFTER_DAYS } from "../contract/places";
import type { Context, Tx } from "../core/context";
import { isClosed } from "../core/demo-door";
import type { AppUser } from "../core/resolve-user";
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
  // Due: read 25 days ago or more, or with coordinates and no time read at all (never
  // served, servedPlace), so it is read again or cleared. In the ids' order, so two
  // refreshes write their rows in one order and never wait on each other in a circle.
  const rows = await run((tx) =>
    tx
      .select({
        id: jobs.id,
        placeId: jobs.placeId,
        locatedAt: jobs.locatedAt,
        status: jobs.status,
      })
      .from(jobs)
      .where(
        and(
          eq(jobs.locationSource, "google"),
          isNotNull(jobs.locationLat),
          or(isNull(jobs.locatedAt), lte(jobs.locatedAt, due)),
        ),
      )
      .orderBy(jobs.id),
  );
  if (rows.length === 0) return { refreshed: 0, cleared: 0 };
  // One at a time: a company has a handful of jobsites, and Google is asked no faster. An
  // archived job is not asked about: its place is left to age and is cleared at 30 days.
  const answers: ((typeof rows)[number] & { found: Found | null })[] = [];
  for (const row of rows) {
    const found =
      row.placeId === null || row.status === "archived"
        ? null
        : await geocoder.byPlaceId(row.placeId).catch(() => null);
    answers.push({ ...row, found });
  }
  return run(async (tx) => {
    let refreshed = 0;
    let cleared = 0;
    for (const a of answers) {
      // Untouched since it was read: still Google's, still read at that time. This is what
      // keeps a save made while Google was asked, and a clearing, as they are.
      const unchanged = and(
        eq(jobs.id, a.id),
        eq(jobs.locationSource, "google"),
        a.locatedAt === null ? isNull(jobs.locatedAt) : eq(jobs.locatedAt, a.locatedAt),
        isNotNull(jobs.locationLat),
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
      } else if (a.locatedAt === null || a.locatedAt.getTime() < expired.getTime()) {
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
// Never for the Demo company (core/demo-door.ts): its code is shared, so its reads would
// spend the owner's lookups. What fails is reported and changes no answer.
//
// Knowingly left: a company whose office nobody opens for a month keeps aged coordinates in
// its rows until someone does; they are not served or used meanwhile. A daily run for every
// company would need a way across the wall, which is the owner's to decide.
const ONCE_PER_MS = 60 * 60_000;
// Sign-in to the time its last refresh was scheduled. An entry whose hour is over says
// nothing more, so each scheduling drops those, and the map holds an hour's sign-ins at most.
const lastRun = new Map<string, number>();

// How many sign-ins are held back now, for the tests of the map's bound.
export const throttledSignIns = (): number => lastRun.size;

export function refreshAfter(ctx: Context, user: AppUser): void {
  const { db, identity, geocoder, reporter, requestId } = ctx;
  if (identity === null || isClosed(ctx.closed, user.companyId)) return;
  const now = Date.now();
  const last = lastRun.get(identity.subject);
  if (last !== undefined && now - last < ONCE_PER_MS) return;
  for (const [subject, at] of lastRun) {
    if (now - at >= ONCE_PER_MS) lastRun.delete(subject);
  }
  lastRun.set(identity.subject, now);
  const asCaller: AsCaller = (body) =>
    inCallerTransaction(db, identity, body, ctx.waits ?? PROTECTED_TIMEOUTS);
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
