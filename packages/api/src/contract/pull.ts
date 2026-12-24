// What a pull answers: the caller's own snapshot. Part of the
// client-safe contract: the phone parses what it stored with the schema the server answers
// with.
import { z } from "zod";

import { ENTRY_FLAGS, JOB_STATUSES, LABOR_EVENT_TYPES, ROLES } from "./enums";
import { SYNC_PROTOCOL_VERSIONS } from "./protocol";

export const pullInput = z.strictObject({
  protocolVersion: z.literal(SYNC_PROTOCOL_VERSIONS),
});

// A time of day on the company's wall clock, `HH:MM`.
const wallTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

// Where a jobsite is: its center and the radius a stamp is judged by (the same one decides
// the `location` flag, sync/flags.ts). Null when it has none: Google found nothing, nobody
// pasted one, or Google's coordinates passed 30 days unrefreshed (jobs/refresh.ts).
const place = z
  .strictObject({ lat: z.number(), lng: z.number(), radiusM: z.number().int() })
  .nullable();

export const pullOutput = z.strictObject({
  serverNow: z.date(),
  me: z.strictObject({
    id: z.uuid(),
    role: z.enum(ROLES),
    name: z.string(),
  }),
  // The phone is the office's number: whom "Call the office" opens WhatsApp to.
  company: z.strictObject({
    name: z.string(),
    timezone: z.string(),
    phone: z.string().nullable(),
  }),
  // Whether a clock-in is judged by the weekly schedule (sync/schedule.ts). The phone shows
  // what follows from it; the server alone decides.
  scheduleEnforced: z.boolean(),
  // Whether the caller's own taps are stamped with a location: their setting, else the
  // company's. Off, the phone neither asks for a location nor sends one; the server drops
  // one sent all the same (sync/labor.ts).
  locationStamps: z.boolean(),
  // Whether the clock by notification is on for the caller: an admin turned it on for them
  // in People, they are a worker and their taps are stamped. On, the phone asks the person
  // before it starts; off, it watches nothing and offers nothing from this pull on.
  arrivalOffer: z.boolean(),
  // The caller's own shifts, from the Monday of the company's current week for fourteen days
  // each with its jobsite. Nobody else's shift.
  shifts: z.array(
    z.strictObject({
      id: z.uuid(),
      workDate: z.iso.date(),
      start: wallTime,
      end: wallTime,
      job: z.strictObject({
        id: z.uuid(),
        name: z.string(),
        address: z.string().nullable(),
        // The office's notes for the crew.
        notes: z.string().nullable(),
        place,
      }),
      locked: z.boolean(),
    }),
  ),
  // Every job a start may name, with its place; no customer. And the jobs of the sessions
  // below, archived ones by that status: their name is for the person's hours, and no start
  // may name them.
  jobs: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      address: z.string().nullable(),
      notes: z.string().nullable(),
      place,
      status: z.enum(JOB_STATUSES),
    }),
  ),
  sessions: z.array(
    z.strictObject({
      rootEventId: z.uuid(),
      jobId: z.uuid(),
      workDate: z.iso.date(),
      startedAt: z.date(),
      endedAt: z.date().nullable(),
      state: z.enum(["working", "paused", "ended"]),
      workedMs: z.number().int(),
      breakMs: z.number().int(),
      voided: z.boolean(),
    }),
  ),
  // The caller's own events of those sessions, whoever recorded them. No location.
  events: z.array(
    z.strictObject({
      id: z.uuid(),
      type: z.enum(LABOR_EVENT_TYPES),
      jobId: z.uuid(),
      clientTimestamp: z.date(),
      serverTimestamp: z.date(),
      clockSkewed: z.boolean(),
      correctsEventId: z.uuid().nullable(),
      voidsEventId: z.uuid().nullable(),
      // Why the office may look at the entry. It counts whatever it holds.
      flags: z.array(z.enum(ENTRY_FLAGS)),
    }),
  ),
});

export type PullOutput = z.infer<typeof pullOutput>;
