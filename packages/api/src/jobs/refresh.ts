// Keeping to Google's 30 days (contract/places.ts): a `google` location read 25 days ago or
// more is asked again by its place's id, or by the job's address where that id is known no
// longer, and its coordinates and time replaced; one older than 30 days that could not be
// read again loses its coordinates and radius. The place's id and the address stay, and the
// job reads as having no location until it is found again. Pasted and phone locations are
// the office's own and never expire. Every read and the `location` flag already treat an
// aged one as no location (servedPlace), so this only clears what is no longer served.
//
// A job with an address and no location is asked about in the same way, whether its place
// was dropped or never found, and gets the circle every jobsite starts with. Where Google
// knows no such place, or is not sure of it, `located_at` keeps when it was asked, and it is
// asked again 25 days later; where it did not answer nothing is written, and the next run
// asks. An archived job is never asked about; a finished one is, since it can still be
// clocked into.
//
// Two transactions, Google asked between them, so no lock is held while it answers: one
// reads what is due, one writes. Each write names what it read of the job's place and its
// address, so a save that changed either meanwhile is left as it is. Run under the wall, as
// the admin whose job.list, overview.today or shift.week has just answered (refreshAfter,
// below).
import { jobs } from "@trader/db/schema";
import { and, eq, isNotNull, isNull, lte, ne, or } from "drizzle-orm";

import { JOBSITE_RADIUS_M } from "../contract/limits";
import { daysBefore, KEEP_DAYS, REFRESH_AFTER_DAYS } from "../contract/places";
import type { Context, Tx } from "../core/context";
import { isClosed } from "../core/demo-door";
import type { AppUser } from "../core/resolve-user";
import { reportFailure } from "../core/report";
import { inCallerTransaction, PROTECTED_TIMEOUTS } from "../core/trpc";
import { isFound, type Answer, type Geocoder } from "./places";

// A transaction as the caller, under the wall.
export type AsCaller = <T>(body: (tx: Tx) => Promise<T>) => Promise<T>;

// What a run may ask. Google charges by the question (Geocoding: 10,000 a month free, then
// $5.00 a thousand; developers.google.com/maps/billing-and-pricing/pricing, read
// 2026-12-23), and a run the host cuts short has written nothing and would ask it all again.
// So once it has asked this many it goes on to no other job, which waits for the next run as
// it is; and after three in a row without an answer it asks no more: Google refuses, or
// cannot be reached.
export const MAX_QUESTIONS = 50;
const MAX_UNANSWERED = 3;

// What a run did: the questions it asked, and the places it read or found, and cleared.
type Counts = { asked: number; refreshed: number; cleared: number };

export async function refreshPlaces(
  run: AsCaller,
  geocoder: Geocoder,
  now: Date,
): Promise<Counts> {
  const due = daysBefore(now, REFRESH_AFTER_DAYS);
  const expired = daysBefore(now, KEEP_DAYS);
  // Due: last asked about 25 days ago or more, or at no time at all. A place with
  // coordinates and no time is never served (servedPlace), so it is read again or cleared.
  // In the ids' order, so two refreshes write their rows in one order and never wait on each
  // other in a circle.
  const rows = await run((tx) =>
    tx
      .select({
        id: jobs.id,
        address: jobs.address,
        lat: jobs.locationLat,
        source: jobs.locationSource,
        locatedAt: jobs.locatedAt,
        placeId: jobs.placeId,
        status: jobs.status,
      })
      .from(jobs)
      .where(
        and(
          or(isNull(jobs.locatedAt), lte(jobs.locatedAt, due)),
          or(
            and(isNotNull(jobs.locationLat), eq(jobs.locationSource, "google")),
            and(
              isNull(jobs.locationLat),
              isNotNull(jobs.address),
              ne(jobs.status, "archived"),
            ),
          ),
        ),
      )
      .orderBy(jobs.id),
  );
  if (rows.length === 0) return { asked: 0, refreshed: 0, cleared: 0 };
  let asked = 0;
  let unanswered = 0;
  const ask = async (question: () => Promise<Answer>): Promise<Answer> => {
    if (!geocoder.configured || unanswered === MAX_UNANSWERED) return "no_answer";
    asked += 1;
    const answer = await question().catch((): Answer => "no_answer");
    unanswered = answer === "no_answer" ? unanswered + 1 : 0;
    return answer;
  };
  // One at a time: a company has a handful of jobsites, and Google is asked no faster. An
  // archived job's place is left to age and is cleared at 30 days.
  const answers: ((typeof rows)[number] & { answer: Answer })[] = [];
  for (const row of rows) {
    if (asked >= MAX_QUESTIONS) break;
    const { placeId, address } = row;
    let answer: Answer = row.status === "archived" ? "no_answer" : null;
    if (answer === null && placeId !== null) {
      answer = await ask(() => geocoder.byPlaceId(placeId));
    }
    if (answer === null && address !== null) {
      const match = await ask(() => geocoder.byAddress(address));
      // Nobody is here to look at a match that is approximate, or one of several: it is left
      // to a save, which says what Google found.
      const doubtful = isFound(match) && (!match.exact || match.ambiguous);
      answer = doubtful ? null : match;
    }
    answers.push({ ...row, answer });
  }
  return run(async (tx) => {
    let refreshed = 0;
    let cleared = 0;
    for (const { answer, ...was } of answers) {
      // Untouched since it was read. This is what keeps a save made while Google was asked,
      // and a clearing, as they are, and an answer from another address.
      const unchanged = and(
        eq(jobs.id, was.id),
        was.address === null ? isNull(jobs.address) : eq(jobs.address, was.address),
        was.lat === null ? isNull(jobs.locationLat) : isNotNull(jobs.locationLat),
        was.source === null
          ? isNull(jobs.locationSource)
          : eq(jobs.locationSource, was.source),
        was.locatedAt === null
          ? isNull(jobs.locatedAt)
          : eq(jobs.locatedAt, was.locatedAt),
      );
      const write = async (columns: Partial<typeof jobs.$inferInsert>) =>
        (await tx.update(jobs).set(columns).where(unchanged).returning({ id: jobs.id }))
          .length;
      if (isFound(answer)) {
        refreshed += await write({
          locationLat: answer.lat,
          locationLng: answer.lng,
          // A place keeps its circle: only one that had none is given one.
          ...(was.lat === null && {
            locationRadiusM: JOBSITE_RADIUS_M,
            locationSource: "google",
          }),
          placeId: answer.placeId,
          locatedAt: now,
        });
      } else if (was.lat === null) {
        if (answer === null) await write({ locatedAt: now });
      } else if (was.locatedAt === null || was.locatedAt < expired) {
        cleared += await write({
          locationLat: null,
          locationLng: null,
          locationRadiusM: null,
          locatedAt: null,
        });
      }
    }
    return { asked, refreshed, cleared };
  });
}

// After an admin's read has answered: as that admin, under the wall, at most once an hour
// per sign-in on a server instance, so a screen read again and again asks nothing more.
// Never for the Demo company (core/demo-door.ts): its code is shared, so its reads would
// spend the owner's lookups. What a run did is one line of the log, by its counts; what
// fails is reported. Neither changes an answer.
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
      (counts) =>
        console.log(JSON.stringify({ trader_places: { requestId, ...counts } })),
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
