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
// Where a location comes from (jobs.location_source): a pasted pair is `pasted`; the phone's
// setLocation is `phone`; with none pasted and an address typed, the server asks Google
// before the transaction opens (lookUp, below; routers/job.ts) and keeps what it found as
// `google`, with the place's id. An update that sends back the stored pair unchanged keeps
// its source, id and time: the office's form shows the stored pair and sends it again.
import { invoices, jobStatus, jobs } from "@trader/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { JOBSITE_RADIUS_M } from "../contract/limits";
import { isClosed } from "../core/demo-door";
import { lockActiveSelf } from "../core/locks";
import type { Context, Tx } from "../core/context";
import { lockCustomerShare, optionalText } from "../customers/write";
import type { AppUser } from "../core/resolve-user";
import { forbidden } from "../core/trpc";
import {
  job,
  locationInput,
  officeLocationInput,
  officeRadius,
  readJob,
  type Job,
} from "./list";
import type { Found } from "./places";

// The new job's id is the office's, made when the form opens and kept on a retry: a resend
// whose answer was lost finds its own row and writes nothing. `radiusM` is the circle a
// location Google finds is given; a pasted one carries its own.
export const createInput = z.strictObject({
  id: z.uuid({ version: "v7" }),
  customerId: z.uuid(),
  name: z.string().trim().min(1).max(200),
  address: optionalText(500),
  notes: optionalText(2000),
  location: officeLocationInput.nullable().default(null),
  radiusM: officeRadius.default(JOBSITE_RADIUS_M),
});

export type CreateInput = z.infer<typeof createInput>;

// A whole-record replace of the facts; the status has its own procedure. The location may be
// left out, and the stored place, wherever it came from, is then kept: a form open since
// before the phone marked the jobsite does not write back the place it read.
export const updateInput = z.strictObject({
  jobId: z.uuid(),
  customerId: z.uuid(),
  name: z.string().trim().min(1).max(200),
  address: optionalText(500),
  notes: optionalText(2000),
  location: officeLocationInput.nullable().optional(),
  radiusM: officeRadius.default(JOBSITE_RADIUS_M),
});

export type UpdateInput = z.infer<typeof updateInput>;

// What a save tells the office of its lookup: null when none was asked (a location was
// pasted or kept, or there is no address); else the address as Google wrote it, whether
// the match is exact, and the pair for a link to check the pin; or that it was not found,
// and the office pastes a link or sets the place from the phone.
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
  ])
  .nullable();

// What the lookup before the transaction did: not asked, or asked and found or not.
export type Asked = { asked: false } | { asked: true; found: Found | null };

// Before the transaction: ask Google for a typed address when no location was sent. The
// caller is admitted first (a question costs money); with no key nothing is asked and
// nothing is found, and the same for the Demo company (core/demo-door.ts), whose code is
// shared and whose saves would otherwise spend the owner's lookups.
export async function lookUp(
  input: { address: string | null; location?: unknown },
  ctx: Pick<Context, "geocoder" | "closed">,
  admitted: () => Promise<AppUser>,
): Promise<Asked> {
  if (input.location !== null || input.address === null) return { asked: false };
  if (!ctx.geocoder.configured) return { asked: true, found: null };
  const user = await admitted();
  if (isClosed(ctx.closed, user.companyId)) return { asked: true, found: null };
  return { asked: true, found: await ctx.geocoder.byAddress(input.address) };
}

const lookupOf = (asked: Asked): z.infer<typeof lookup> => {
  if (!asked.asked) return null;
  if (asked.found === null) return { outcome: "not_found" };
  const { address, exact, lat, lng } = asked.found;
  return { outcome: "found", address, exact, lat, lng };
};

// The phone's own write: a jobsite's place, set where the admin stands, and nothing
// else. job.update is a whole-record replace, so a phone sending it would write back
// whatever facts it last read over what the office typed since.
export const setLocationInput = z.strictObject({
  jobId: z.uuid(),
  location: locationInput,
});

export type SetLocationInput = z.infer<typeof setLocationInput>;

export const setLocationOutput = z.strictObject({ result: z.literal("updated"), job });

export const setStatusInput = z.strictObject({
  jobId: z.uuid(),
  status: z.enum(jobStatus.enumValues),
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
export const updateOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), job, lookup }),
  // `has_invoices`: the job's customer is immutable once an invoice exists (jobs.ts).
  z.strictObject({
    result: z.literal("rejected"),
    code: z.enum(["customer_inactive", "has_invoices"]),
  }),
]);
export const setStatusOutput = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("updated"), job }),
  z.strictObject({ result: z.literal("unchanged"), job }),
  // Leaving `archived` under a deactivated customer. Nothing is written.
  z.strictObject({ result: z.literal("rejected"), code: z.literal("customer_inactive") }),
]);

type LockedJob = {
  id: string;
  customerId: string;
  status: Job["status"];
  // The stored place, so an update that sends its pair back keeps where it came from.
  place: Stored;
};

type Stored = {
  lat: number | null;
  lng: number | null;
  source: Job["locationSource"];
  locatedAt: Date | null;
  placeId: string | null;
};

// The job row, held to commit. A missing id and another tenant's (invisible under RLS) are one
// answer.
async function lockJob(
  tx: Tx,
  id: string,
  mode: "no key update" | "update",
): Promise<LockedJob> {
  const [row] = await tx
    .select({
      id: jobs.id,
      customerId: jobs.customerId,
      status: jobs.status,
      lat: jobs.locationLat,
      lng: jobs.locationLng,
      source: jobs.locationSource,
      locatedAt: jobs.locatedAt,
      placeId: jobs.placeId,
    })
    .from(jobs)
    .where(eq(jobs.id, id))
    .for(mode);
  if (row === undefined) throw forbidden();
  const { lat, lng, source, locatedAt, placeId, ...rest } = row;
  return { ...rest, place: { lat, lng, source, locatedAt, placeId } };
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

// The location columns a save writes: the pair sent (kept as it was when it is the stored
// one, else pasted), or what Google found for the address, or none.
function placed(
  input: { location: z.infer<typeof locationInput> | null; radiusM: number },
  asked: Asked,
  now: Date,
  stored?: Stored,
) {
  const l = input.location;
  if (l !== null) {
    const same = stored !== undefined && stored.lat === l.lat && stored.lng === l.lng;
    return {
      locationLat: l.lat,
      locationLng: l.lng,
      locationRadiusM: l.radiusM,
      ...(same && stored.source !== null
        ? {
            locationSource: stored.source,
            locatedAt: stored.locatedAt,
            placeId: stored.placeId,
          }
        : { locationSource: "pasted" as const, locatedAt: now, placeId: null }),
    };
  }
  if (asked.asked && asked.found !== null) {
    return {
      locationLat: asked.found.lat,
      locationLng: asked.found.lng,
      locationRadiusM: input.radiusM,
      locationSource: "google" as const,
      locatedAt: now,
      placeId: asked.found.placeId,
    };
  }
  return NOWHERE;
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
  asked: Asked = { asked: false },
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
      ...placed(input, asked, now),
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

export async function updateJob(
  tx: Tx,
  user: AppUser,
  input: UpdateInput,
  asked: Asked = { asked: false },
  now: Date = new Date(),
) {
  // FOR UPDATE: see the header.
  const target = await lockJob(tx, input.jobId, "update");
  if (target.customerId !== input.customerId) {
    if (!(await customerActive(tx, input.customerId))) {
      return refusal("customer_inactive" as const);
    }
    const invoiced = await tx.$count(invoices, eq(invoices.jobId, target.id));
    if (invoiced > 0) return refusal("has_invoices" as const);
  }
  await lockActiveSelf(tx, user, "admin");
  await tx
    .update(jobs)
    .set({
      customerId: input.customerId,
      name: input.name,
      address: input.address,
      notes: input.notes,
      ...(input.location === undefined
        ? {}
        : placed(
            { location: input.location, radiusM: input.radiusM },
            asked,
            now,
            target.place,
          )),
    })
    .where(eq(jobs.id, target.id));
  return {
    ...(await answerWith(tx, "updated" as const, target.id)),
    lookup: lookupOf(asked),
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
