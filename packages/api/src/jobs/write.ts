// job.create, update, setStatus and setLocation. A job is created under an active customer, held FOR SHARE
// so a deactivation in flight waits (customers/write.ts). The job row is held FOR NO KEY
// UPDATE, which conflicts with the FOR SHARE every push takes on it (sync/scope.ts): a status
// change commits only after the push that read the job, and a later push sees it. `update`
// holds it FOR UPDATE instead: a customer change must exclude an invoice's KEY SHARE, since
// invoices reference (company_id, customer_id, id). `setStatus` writes any of the three
// statuses, `archived` reversible and reading no ledger: an open session on an archived job
// still ends through push; leaving `archived` re-judges the customer, so a deactivated one
// never regains a live job. Lock order: jobs, customers, then the caller (lockActiveSelf).
//
// `update` writes the facts it is given and no others, and stops where one changed since the
// caller's form opened; so does `setStatus` where the status did (core/seen.ts).
//
// Where a location comes from (jobs.location_source): a pasted pair is `pasted`; the phone's
// setLocation is `phone`; with none pasted and an address typed, the server asks Google
// before the transaction opens (lookUp and lookUpAgain, below; routers/job.ts) and keeps what
// it found as `google`, with the place's id. An update that sends back the stored pair
// unchanged keeps its source, id and time. One that names no location keeps the stored place,
// unless Google found it for an address that the update changes; and a job it leaves with an
// address and no location is looked up again, whatever it changes, unless it is archived.
import { invoices, jobStatus, jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { JOBSITE_RADIUS_M } from "../contract/limits";
import { servedPlace, type StoredPlace } from "../contract/places";
import { isClosed } from "../core/demo-door";
import { lockActiveSelf } from "../core/locks";
import type { Context, Tx } from "../core/context";
import { lockCustomerShare, text } from "../customers/write";
import type { AppUser } from "../core/resolve-user";
import { staleFields } from "../core/seen";
import { forbidden, type Admitted } from "../core/trpc";
import {
  job,
  location,
  locationInput,
  officeLocationInput,
  officeRadius,
  readJob,
  type Job,
} from "./list";
import { isFound, type Answer } from "./places";

// The new job's id is the office's, made when the form opens and kept on a retry: a resend
// whose answer was lost finds its own row and writes nothing. `radiusM` is the circle a
// location Google finds is given; a pasted one carries its own.
export const createInput = z.strictObject({
  id: z.uuid({ version: "v7" }),
  customerId: z.uuid(),
  name: z.string().trim().min(1).max(200),
  address: text(500).default(null),
  notes: text(2000).default(null),
  location: officeLocationInput.nullable().default(null),
  radiusM: officeRadius.default(JOBSITE_RADIUS_M),
});

export type CreateInput = z.infer<typeof createInput>;

// The facts to change, each left alone when it is not sent; the status has its own
// procedure. A place is two facts, a pair and the circle around it: `location` alone keeps the
// circle stored, null looks the address up instead, and `radiusM` alone is the circle of
// whatever place the save leaves. `seen` is what each held when the caller's form opened, as
// job.list served it: a job with no location has no circle.
const facts = z.strictObject({
  customerId: z.uuid(),
  name: z.string().trim().min(1).max(200),
  address: text(500),
  notes: text(2000),
  location: officeLocationInput.partial({ radiusM: true }).nullable(),
  radiusM: officeRadius,
});
const FACTS = facts.keyof();
export const updateInput = facts.partial().extend({
  jobId: z.uuid(),
  seen: job
    .pick({ name: true, address: true, notes: true })
    .extend({
      customerId: z.uuid(),
      location: location.omit({ radiusM: true }).nullable(),
      radiusM: location.shape.radiusM.nullable(),
    })
    .partial()
    .optional(),
});

export type UpdateInput = z.infer<typeof updateInput>;

// What a save tells the office of its lookup: null when none was asked (a location was
// pasted or kept, or there is no address); else the address as Google wrote it, whether
// the match is exact, and the pair for a link to check the pin; or that it was not found,
// and the office pastes a link or sets the place from the phone; or that Google did not
// answer, which says nothing of the address: a later save asks again.
export const lookup = z
  .discriminatedUnion("outcome", [
    z.strictObject({
      outcome: z.literal("found"),
      address: z.string(),
      exact: z.boolean(),
      lat: z.number(),
      lng: z.number(),
    }),
    z.strictObject({ outcome: z.literal("not_found") }),
    z.strictObject({ outcome: z.literal("no_answer") }),
  ])
  .nullable();

// What the lookup before the transaction did: the address asked about and the answer. The
// address is null where a stored job, as it was read, needed no lookup. All of it is null
// where a new job needs none, and where nobody asks about a stored one (no key, the Demo
// company).
export type Asked = { address: string | null; found: Answer } | null;

// Before the transaction: ask Google for a typed address when no location was sent. The
// caller is admitted first (a question costs money); with no key nothing is asked and
// nothing is found, and the same for the Demo company (core/demo-door.ts), whose code is
// shared and whose saves would otherwise spend the owner's lookups.
export async function lookUp(
  { address, location }: { address: string | null; location: unknown },
  ctx: Pick<Context, "geocoder" | "closed">,
  admitted: Admitted,
): Promise<Asked> {
  if (location !== null || address === null) return null;
  if (!ctx.geocoder.configured) return { address, found: null };
  const demo = await admitted(async (_tx, user) => isClosed(ctx.closed, user.companyId));
  return { address, found: demo ? null : await ctx.geocoder.byAddress(address) };
}

// The same for an update, which may not name the address or that its place goes with it: the
// job is read first, as the caller, with no lock. What it answers is judged again under the
// lock (placeAfter), where the job may be another by then.
export async function lookUpAgain(
  input: UpdateInput,
  ctx: Pick<Context, "geocoder" | "closed">,
  admitted: Admitted,
): Promise<Asked> {
  if (!ctx.geocoder.configured) return null;
  const asks = await admitted(async (tx, user) => {
    if (isClosed(ctx.closed, user.companyId)) return null;
    const [held] = await selectJob(tx, input.jobId);
    return {
      address: held === undefined ? null : addressToAsk(held, input, new Date()),
    };
  });
  if (asks === null) return null;
  const { address } = asks;
  return {
    address,
    found: address === null ? null : await ctx.geocoder.byAddress(address),
  };
}

const lookupOf = (asked: Asked): z.infer<typeof lookup> => {
  if (asked === null) return null;
  if (asked.found === null) return { outcome: "not_found" };
  if (asked.found === "no_answer") return { outcome: "no_answer" };
  const { address, exact, lat, lng } = asked.found;
  return { outcome: "found", address, exact, lat, lng };
};

// The phone's own write: a jobsite's place, set where the admin stands, and nothing else.
export const setLocationInput = z.strictObject({
  jobId: z.uuid(),
  location: locationInput,
});

export type SetLocationInput = z.infer<typeof setLocationInput>;

export const setLocationOutput = z.strictObject({ result: z.literal("updated"), job });

const statusOnly = z.strictObject({ status: z.enum(jobStatus.enumValues) });

export const setStatusInput = statusOnly.extend({
  jobId: z.uuid(),
  seen: statusOnly.optional(),
});

type SetStatusInput = z.infer<typeof setStatusInput>;

export const createOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("created"), job, lookup }),
  // This id is already this job, as sent: a resend. Nothing is written.
  z.strictObject({ result: z.literal("duplicate"), job }),
  // The customer named is deactivated, or the id is held by other contents or by a row this
  // caller cannot see. Nothing is written.
  z.strictObject({
    result: z.literal("rejected"),
    code: z.enum(["customer_inactive", "id_conflict"]),
  }),
]);
export const updateOutput = z.union([
  z.strictObject({ result: z.literal("updated"), job, lookup }),
  // `has_invoices`: the job's customer is immutable once an invoice exists (jobs.ts).
  z.strictObject({
    result: z.literal("rejected"),
    code: z.enum(["customer_inactive", "has_invoices"]),
  }),
  // These facts changed since the caller's form opened (core/seen.ts). Nothing is written,
  // and the job is answered as stored.
  z.strictObject({
    result: z.literal("rejected"),
    code: z.literal("stale"),
    fields: z.array(FACTS),
    job,
  }),
]);
export const setStatusOutput = z.union([
  z.strictObject({ result: z.literal("updated"), job }),
  z.strictObject({ result: z.literal("unchanged"), job }),
  // Leaving `archived` under a deactivated customer. Nothing is written.
  z.strictObject({ result: z.literal("rejected"), code: z.literal("customer_inactive") }),
  // Set to something else since the caller saw it, as an update's. Nothing is written.
  z.strictObject({ result: z.literal("rejected"), code: z.literal("stale"), job }),
]);

// A job as an update judges it: its facts, and its place as the row stores it.
type HeldJob = StoredPlace & {
  id: string;
  customerId: string;
  status: Job["status"];
  name: string;
  address: string | null;
  notes: string | null;
  placeId: string | null;
};

const selectJob = (tx: Tx, id: string) =>
  tx
    .select({
      id: jobs.id,
      customerId: jobs.customerId,
      status: jobs.status,
      name: jobs.name,
      address: jobs.address,
      notes: jobs.notes,
      lat: jobs.locationLat,
      lng: jobs.locationLng,
      radiusM: jobs.locationRadiusM,
      locationSource: jobs.locationSource,
      locatedAt: jobs.locatedAt,
      placeId: jobs.placeId,
    })
    .from(jobs)
    .where(eq(jobs.id, id));

// The job row, held to commit. A missing id and another tenant's (invisible under RLS) are one
// answer.
async function lockJob(
  tx: Tx,
  id: string,
  mode: "no key update" | "update",
): Promise<HeldJob> {
  const [row] = await selectJob(tx, id).for(mode);
  if (row === undefined) throw forbidden();
  return row;
}

async function answerWith<R extends string>(
  tx: Tx,
  result: R,
  id: string,
): Promise<{ result: R; job: Job }> {
  const row = await readJob(tx, id);
  if (row === undefined) throw new Error("a locked jobs row is not visible");
  return { result, job: row };
}

const NOWHERE = {
  locationLat: null,
  locationLng: null,
  locationRadiusM: null,
  locationSource: null,
  locatedAt: null,
  placeId: null,
};

// The location columns of a place: the pair sent (its source, id and time kept when it is the
// stored one, else pasted), or what Google found for the address, or none.
function placed(
  pair: { lat: number; lng: number } | null,
  radiusM: number,
  asked: Asked,
  now: Date,
  stored?: HeldJob,
) {
  if (pair !== null) {
    const same =
      stored !== undefined && stored.lat === pair.lat && stored.lng === pair.lng;
    return {
      locationLat: pair.lat,
      locationLng: pair.lng,
      locationRadiusM: radiusM,
      ...(same && stored.locationSource !== null
        ? {
            locationSource: stored.locationSource,
            locatedAt: stored.locatedAt,
            placeId: stored.placeId,
          }
        : { locationSource: "pasted" as const, locatedAt: now, placeId: null }),
    };
  }
  if (asked !== null && isFound(asked.found)) {
    return {
      locationLat: asked.found.lat,
      locationLng: asked.found.lng,
      locationRadiusM: radiusM,
      locationSource: "google" as const,
      locatedAt: now,
      placeId: asked.found.placeId,
    };
  }
  return NOWHERE;
}

const addressAfter = (held: HeldJob, input: UpdateInput): string | null =>
  input.address === undefined ? held.address : input.address;

// Whether an update takes the stored place away, for its address to be looked up: its field
// was emptied, or the address is another and the place was the one Google found for the
// address before, or none. A place the office pasted or the phone set is its own, and stays
// whatever the address says.
const losesPlace = (held: HeldJob, input: UpdateInput): boolean =>
  input.location === undefined
    ? addressAfter(held, input) !== held.address &&
      (held.locationSource === "google" || held.lat === null)
    : input.location === null;

// The address an update has looked up: that of a job it leaves with no place to serve, one
// past Google's 30 days included. An archived job is not looked up.
const addressToAsk = (held: HeldJob, input: UpdateInput, now: Date): string | null =>
  !input.location &&
  held.status !== "archived" &&
  (losesPlace(held, input) || servedPlace(held, now) === null)
    ? addressAfter(held, input)
    : null;

// What an update leaves of a job's place, judged under its lock: the columns to write, none
// where the place stays as it is, and what to say of the lookup. Google's answer counts only
// for the address that is stored in the end, and only while the job still needs one: a place
// set meanwhile, by hand or from the phone, stands.
function placeAfter(held: HeldJob, input: UpdateInput, asked: Asked, now: Date) {
  const { location, radiusM } = input;
  const circle = location?.radiusM ?? radiusM ?? held.radiusM ?? JOBSITE_RADIUS_M;
  if (location) {
    return { columns: placed(location, circle, null, now, held), lookup: null };
  }
  const lost = losesPlace(held, input);
  const address = addressToAsk(held, input, now);
  // Where nobody asks, an address that takes the place away is not found, and any other
  // save says nothing of it.
  const about = asked ?? (lost ? { address, found: null } : null);
  const mine = address !== null && about?.address === address ? about : null;
  if (lost || (mine !== null && isFound(mine.found))) {
    return { columns: placed(null, circle, mine, now), lookup: lookupOf(mine) };
  }
  return {
    columns: held.lat === null ? {} : { locationRadiusM: radiusM },
    lookup: lookupOf(mine),
  };
}

// The customer FOR SHARE, refused when deactivated.
async function customerActive(tx: Tx, customerId: string): Promise<boolean> {
  return (await lockCustomerShare(tx, customerId)).deactivatedAt === null;
}

const refusal = <C extends string>(code: C) => ({ result: "rejected" as const, code });

export async function createJob(
  tx: Tx,
  user: AppUser,
  input: CreateInput,
  asked: Asked = null,
  now: Date = new Date(),
) {
  // A resend is answered first, whatever has happened to its customer since: the job it
  // made is this one, as sent, location included; any other job under the id is a conflict.
  const held = await readJob(tx, input.id);
  if (held !== undefined) {
    return sameJob(held, input)
      ? { result: "duplicate" as const, job: held }
      : refusal("id_conflict" as const);
  }
  if (!(await customerActive(tx, input.customerId)))
    return refusal("customer_inactive" as const);
  await lockActiveSelf(tx, user, "admin");
  const [row] = await tx
    .insert(jobs)
    .values({
      id: input.id,
      companyId: user.companyId,
      customerId: input.customerId,
      name: input.name,
      address: input.address,
      notes: input.notes,
      ...placed(input.location, input.location?.radiusM ?? input.radiusM, asked, now),
    })
    .onConflictDoNothing({ target: jobs.id })
    .returning({ id: jobs.id });
  if (row !== undefined) {
    return {
      ...(await answerWith(tx, "created" as const, row.id)),
      lookup: lookupOf(asked),
    };
  }
  // Taken meanwhile, or by a row this caller cannot see: either way, no job of this send.
  const raced = await readJob(tx, input.id);
  if (raced !== undefined && sameJob(raced, input)) {
    return { result: "duplicate" as const, job: raced };
  }
  return refusal("id_conflict" as const);
}

// A resend's location: the pair it sent, or, when it sent none, whatever its own lookup
// kept (Google's answer may differ from one asking to the next, or be gone).
const sameJob = (held: Job, input: CreateInput) =>
  held.customer.id === input.customerId &&
  held.name === input.name &&
  held.address === input.address &&
  held.notes === input.notes &&
  (input.location === null
    ? held.location === null || held.locationSource === "google"
    : JSON.stringify(held.location) === JSON.stringify(input.location));

const pairOf = (l: { lat: number; lng: number } | null) =>
  l === null ? null : { lat: l.lat, lng: l.lng };

export async function updateJob(
  tx: Tx,
  user: AppUser,
  input: UpdateInput,
  asked: Asked = null,
  now: Date = new Date(),
) {
  // FOR UPDATE: see the header.
  const target = await lockJob(tx, input.jobId, "update");
  const { jobId: _jobId, seen, location: pair, radiusM, ...change } = input;
  const served = servedPlace(target, now);
  const stale = staleFields(
    FACTS.options,
    {
      ...change,
      location: pair === undefined ? undefined : pairOf(pair),
      radiusM: pair?.radiusM ?? radiusM,
    },
    seen,
    { ...target, location: pairOf(served), radiusM: served?.radiusM ?? null },
  );
  if (stale.length > 0) {
    await lockActiveSelf(tx, user, "admin");
    const stored = await answerWith(tx, "rejected" as const, target.id);
    return { ...stored, code: "stale" as const, fields: stale };
  }
  const { customerId } = change;
  if (customerId !== undefined && customerId !== target.customerId) {
    if (!(await customerActive(tx, customerId))) {
      return refusal("customer_inactive" as const);
    }
    const invoiced = await tx.$count(invoices, eq(invoices.jobId, target.id));
    if (invoiced > 0) return refusal("has_invoices" as const);
  }
  await lockActiveSelf(tx, user, "admin");
  const place = placeAfter(target, input, asked, now);
  // Only what is given: `undefined` is a column drizzle leaves out of the SET, and with
  // nothing to set there is nothing to write.
  const columns = { ...change, ...place.columns };
  if (Object.values(columns).some((v) => v !== undefined)) {
    await tx.update(jobs).set(columns).where(eq(jobs.id, target.id));
  }
  return {
    ...(await answerWith(tx, "updated" as const, target.id)),
    lookup: place.lookup,
  };
}

// FOR NO KEY UPDATE, as setStatus: the location is no key, and a push reading the job's
// place waits for it (sync/scope.ts). Where the admin stands is the phone's own location.
export async function setJobLocation(
  tx: Tx,
  user: AppUser,
  input: SetLocationInput,
  now: Date = new Date(),
) {
  const target = await lockJob(tx, input.jobId, "no key update");
  await lockActiveSelf(tx, user, "admin");
  await tx
    .update(jobs)
    .set({
      locationLat: input.location.lat,
      locationLng: input.location.lng,
      locationRadiusM: input.location.radiusM,
      locationSource: "phone",
      locatedAt: now,
      placeId: null,
    })
    .where(eq(jobs.id, target.id));
  return answerWith(tx, "updated" as const, target.id);
}

export async function setJobStatus(tx: Tx, user: AppUser, input: SetStatusInput) {
  const target = await lockJob(tx, input.jobId, "no key update");
  if (staleFields(["status"], input, input.seen, target).length > 0) {
    await lockActiveSelf(tx, user, "admin");
    const stored = await answerWith(tx, "rejected" as const, target.id);
    return { ...stored, code: "stale" as const };
  }
  if (target.status === "archived" && input.status !== "archived") {
    // Leaving `archived`: the customer re-judged under FOR SHARE, so a
    // deactivation (which counts non-archived jobs under its own lock) either committed first
    // and is seen, or waits for this transaction.
    if (!(await customerActive(tx, target.customerId))) {
      return refusal("customer_inactive" as const);
    }
  }
  await lockActiveSelf(tx, user, "admin");
  if (target.status === input.status)
    return answerWith(tx, "unchanged" as const, target.id);
  await tx.update(jobs).set({ status: input.status }).where(eq(jobs.id, target.id));
  return answerWith(tx, "updated" as const, target.id);
}
