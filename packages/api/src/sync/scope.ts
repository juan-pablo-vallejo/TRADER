// Who may push a record, judged at receipt from rows read in the record's own transaction: a
// person records their own labor and nobody else's. The job is held FOR SHARE, then the
// caller's users row FOR SHARE, so an archival or a deactivation in flight waits for this
// push and a later push sees it. A caller deactivated meanwhile is UNAUTHORIZED, as at
// resolution; every other refusal is one `not_permitted` that says nothing of which check
// failed. The same rows say whether this person's taps are stamped with a location: their
// own setting, else the company's.
import { companies, jobs, users } from "@trader/db/schema";
import { eq } from "drizzle-orm";

import type { Tx } from "../core/context";
import type { Role } from "../contract/enums";
import type { AppUser } from "../core/resolve-user";
import { unauthorized } from "../core/trpc";
import type { StoredPlace } from "../contract/places";

type PushScope = {
  // The caller's role as locked now, never the resolved one: a change committed since the
  // record's resolution is seen.
  role: Role;
  jobArchived: boolean;
  // The job's place as stored: whether it may still be used is judged at the record's
  // receipt (servedPlace, contract/places.ts), in sync/labor.ts.
  place: StoredPlace;
  // Off: the event is stored with no location even if one was sent, and never flagged for it.
  stamps: boolean;
};

// A person's own setting wins where it is set; NULL is "as the company".
export const stampsOn = (person: boolean | null, company: boolean): boolean =>
  person ?? company;

// The clock by notification is on for a person an admin turned it on for (people/arrival.ts),
// while they are a worker and their taps are stamped: it reads the phone's location, so the
// office's location switch turns it off too.
export const arrivalOn = (offered: boolean, role: Role, stamps: boolean): boolean =>
  offered && role === "worker" && stamps;

export async function lockPushScope(
  tx: Tx,
  user: AppUser,
  jobId: string,
): Promise<PushScope | null> {
  const [job] = await tx
    .select({
      status: jobs.status,
      lat: jobs.locationLat,
      lng: jobs.locationLng,
      radiusM: jobs.locationRadiusM,
      locationSource: jobs.locationSource,
      locatedAt: jobs.locatedAt,
    })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .for("share");
  const [self] = await tx
    .select({
      role: users.role,
      deactivatedAt: users.deactivatedAt,
      locationStamps: users.locationStamps,
    })
    .from(users)
    .where(eq(users.id, user.id))
    .for("share");
  if (self === undefined || self.deactivatedAt !== null) throw unauthorized();
  // Invisible (another tenant's, under RLS) or missing: nothing to say about it.
  if (job === undefined) return null;
  // The company's switch, read with no lock in this record's transaction: a change counts
  // for the records after it (company/settings.ts).
  const [company] = await tx
    .select({ locationStamps: companies.locationStamps })
    .from(companies)
    .where(eq(companies.id, user.companyId));
  if (company === undefined) throw new Error("the caller's company is not visible");
  const { status, ...place } = job;
  return {
    role: self.role,
    jobArchived: status === "archived",
    place,
    stamps: stampsOn(self.locationStamps, company.locationStamps),
  };
}

// A person's own event, on a job of their company. An admin never starts a session, however
// it was captured: the role is the one locked now, so a person made admin since resolution is
// refused too. Pause, resume and end are not the role's to refuse: validation refuses them
// with no session open (no_open_session), and a person is made admin only with none open
// (people/role.ts). So an admin opens nothing: what is left to them is a pause, a resume or
// an end inside a session they opened as a worker, as any worker's late push. A start needs a job that is not archived; whether the
// schedule admits it is asked next (sync/labor.ts). Pause, resume and end are held to their
// session's job by validation (job_id_mismatch): an archival never strands an open session.
export function mayRecordLabor(
  scope: PushScope | null,
  user: AppUser,
  workerId: string,
  type: "started" | "paused" | "resumed" | "ended",
): boolean {
  if (scope === null || workerId !== user.id) return false;
  if (type !== "started") return true;
  return scope.role !== "admin" && !scope.jobArchived;
}
