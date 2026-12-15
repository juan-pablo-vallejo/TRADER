// job.list: every job of the caller's company with its customer and its location, archived jobs included: the office filters by status. Ordered by status (open,
// complete, archived — the enum's order) then name. A plain read under RLS, no locks. Consumed
// by routers/job.ts and by write.ts for the row each writer answers with.
import { customers, jobStatus, jobs, locationSource } from "@trader/db/schema";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";

import type { Tx } from "../core/context";
import { MAX_JOBSITE_RADIUS_M, MIN_JOBSITE_RADIUS_M } from "../contract/limits";
import { servedPlace, type StoredPlace } from "../contract/places";
import { byName } from "../core/order";

export const location = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusM: z.number().int().min(1),
});

// What the phone's writer accepts (job.setLocation): the stored shape, with the radius
// bounded. The column is a 32-bit integer, and 100 km is already no jobsite. Only inputs
// carry the bound, so a stored row beyond it still reads back. Its floor is the one it
// shipped with: a phone's input never narrows.
export const locationInput = location.extend({
  radiusM: z.number().int().min(1).max(MAX_JOBSITE_RADIUS_M),
});

// The radius the office types, on a pasted location or on one Google finds.
export const officeRadius = z
  .number()
  .int()
  .min(MIN_JOBSITE_RADIUS_M)
  .max(MAX_JOBSITE_RADIUS_M);

// What the office's writers accept (job.create, job.update): the floor applies.
export const officeLocationInput = location.extend({ radiusM: officeRadius });

export const job = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  address: z.string().nullable(),
  // The office's notes for the crew: the phone shows them on the job.
  notes: z.string().nullable(),
  // All three or none (jobs.ts): a job without a location can only flag a missing stamp.
  // A `google` one read more than 30 days ago is none (contract/places.ts).
  location: location.nullable(),
  // Where the location came from: Google from the address, pasted by the office, or set
  // from the phone. Null when it was never set. A `google` one past 30 days keeps its
  // source with no location.
  locationSource: z.enum(locationSource.enumValues).nullable(),
  status: z.enum(jobStatus.enumValues),
  customer: z.strictObject({ id: z.uuid(), name: z.string() }),
});

export type Job = z.infer<typeof job>;

export const listOutput = z.array(job);

const columns = {
  id: jobs.id,
  name: jobs.name,
  address: jobs.address,
  notes: jobs.notes,
  lat: jobs.locationLat,
  lng: jobs.locationLng,
  radiusM: jobs.locationRadiusM,
  locationSource: jobs.locationSource,
  locatedAt: jobs.locatedAt,
  status: jobs.status,
  customerId: customers.id,
  customerName: customers.name,
};

type Row = StoredPlace & {
  id: string;
  name: string;
  address: string | null;
  notes: string | null;
  status: Job["status"];
  customerId: string;
  customerName: string;
};

const toJob = (row: Row, now: Date): Job => ({
  id: row.id,
  name: row.name,
  address: row.address,
  notes: row.notes,
  location: servedPlace(row, now),
  locationSource: row.locationSource,
  status: row.status,
  customer: { id: row.customerId, name: row.customerName },
});

const select = (tx: Tx) =>
  tx.select(columns).from(jobs).innerJoin(customers, eq(customers.id, jobs.customerId));

// `now` is the instant a `google` location's age is judged at.
export async function listJobs(tx: Tx, now: Date = new Date()): Promise<Job[]> {
  const rows = await select(tx).orderBy(
    asc(jobs.status),
    asc(byName(jobs.name)),
    asc(jobs.id),
  );
  return rows.map((row) => toJob(row, now));
}

// One visible job, or undefined: another tenant's row is invisible under RLS.
export async function readJob(
  tx: Tx,
  id: string,
  now: Date = new Date(),
): Promise<Job | undefined> {
  const [row] = await select(tx).where(eq(jobs.id, id));
  return row === undefined ? undefined : toJob(row, now);
}
