// What the Crew tab works out from `overview.today`'s answer and the minute. Pure: the
// screen draws what these answer. A person's status is the shared function's
// (`@trader/api/contract`, crewStatus) and is never decided here.
import {
  compareNames,
  crewStatus,
  type CrewStatus,
  type Role,
} from "@trader/api/contract";

import type { Api } from "../api";
import { timeOfDay, wallTime } from "../format";
import type { Catalog, Language } from "../i18n/catalog";
import { signInRefused } from "./failures";

export type Crew = Awaited<ReturnType<Api["overview"]["today"]["query"]>>;
export type CrewPerson = Crew["people"][number];
type CrewJob = Crew["jobs"][number];

export const QUARTER = 15;
// The last quarter hour of a day, and its last minute: a shift ends the day it starts.
const LAST_QUARTER = 23 * 60 + 45;
const LAST_MINUTE = 23 * 60 + 59;

// A wall time as minutes of its day, and back.
export const minutes = (wall: string) =>
  Number(wall.slice(0, 2)) * 60 + Number(wall.slice(3, 5));
export const wall = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

// The quarter hour at or after a minute: where a shift added now starts.
export function quarterAfter(minute: string): string {
  return wall(Math.min(LAST_QUARTER, Math.ceil(minutes(minute) / QUARTER) * QUARTER));
}

// A time moved by quarter hours, kept inside the day and on the quarter-hour grid; the
// day's last minute is the one end off the grid, so a shift can run to midnight.
export function stepTime(time: string, quarters: number): string {
  const from = time === wall(LAST_MINUTE) ? LAST_QUARTER + QUARTER : minutes(time);
  const next = Math.round(from / QUARTER) * QUARTER + quarters * QUARTER;
  if (next > LAST_QUARTER) return wall(LAST_MINUTE);
  return wall(Math.max(0, next));
}

// The end a new shift is offered: the usual end of a day when it starts before that, else
// two hours on, and always after the start.
export function offeredEnd(start: string, usual = "15:30"): string {
  if (start < usual) return usual;
  return wall(Math.min(LAST_MINUTE, minutes(start) + 120));
}

// The shift a minute falls in, start included and end excluded, as the server reads it.
export function coveringShift(
  person: Pick<CrewPerson, "shifts">,
  minute: string,
): CrewPerson["shifts"][number] | null {
  return person.shifts.find((s) => s.start <= minute && minute < s.end) ?? null;
}

// Since when a person is on the clock, beside the word for their status. The server gives the
// clock-in's time alone, so beside On a break it is said to be the clock's, never the break's.
export const clockSince = (
  clock: Exclude<CrewPerson["clock"], { status: "off" }>,
  zone: string,
  language: Language,
  t: Pick<Catalog, "crew">,
): string =>
  (clock.status === "paused" ? t.crew.clockSince : t.crew.since)(
    timeOfDay(clock.since, zone, language),
  );

// What a person's row says beside their name and their status (ui/person-row.tsx): on the
// clock, the job they are on and since when; else the job and the hours of the first shift
// nobody has clocked in on, which is the one a late person is late for, or of the day's last
// one once all are met. With no shift: neither.
export function personLine(
  person: Pick<CrewPerson, "clock" | "shifts">,
  zone: string,
  language: Language,
  t: Pick<Catalog, "crew" | "today">,
): { jobId: string; hours: string } | null {
  const { clock, shifts } = person;
  if (clock.status !== "off") {
    return { jobId: clock.jobId, hours: clockSince(clock, zone, language, t) };
  }
  const shift = shifts.find((s) => !s.clockedIn) ?? shifts.at(-1);
  if (shift === undefined) return null;
  const hours = t.today.shiftHours(
    wallTime(shift.start, language),
    wallTime(shift.end, language),
  );
  return { jobId: shift.jobId, hours };
}

// The shifts of today that somebody is late for, so Schedule calls a person late exactly when
// Today and Crew do: by the contract's rule, one shift at a time. None while their answer is
// not read, or is a day's that is over.
export const lateShifts = (
  crew: Pick<Crew, "people" | "today"> | null,
  now: { day: string; minute: string },
): Set<string> =>
  new Set(
    (crew?.today === now.day ? crew.people : []).flatMap(({ clock, shifts }) =>
      shifts
        .filter((s) => crewStatus({ clock, shifts: [s] }, now.minute) === "late")
        .map((s) => s.id),
    ),
  );

type Placed = { person: CrewPerson; status: CrewStatus };

// Crew's order: who is late first, then who is on the clock, on a break, expected and done,
// by name inside each. The list by person and each job's own people stand in it.
const ORDER: readonly CrewStatus[] = ["late", "working", "break", "expected", "done"];
export const lateFirst = (people: readonly Placed[]): Placed[] =>
  [...people].sort(
    (a, b) =>
      ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
      compareNames(a.person.person.name, b.person.person.name),
  );

// Moving a person: the job they are on, which the server takes from the shift the minute
// falls in (`same_job`), else from their clock; and the open jobs they can be moved to, that
// one left out.
export function moveFrom<J extends { id: string }>(
  person: Pick<CrewPerson, "clock" | "shifts">,
  openJobs: readonly J[],
  minute: string,
): { jobId: string | null; to: J[] } {
  const { clock } = person;
  const jobId =
    coveringShift(person, minute)?.jobId ?? (clock.status === "off" ? null : clock.jobId);
  return { jobId, to: openJobs.filter((j) => j.id !== jobId) };
}

type JobGroup = {
  job: CrewJob;
  // On the clock or on a break at this job now.
  here: Placed[];
  // A shift here today, or time worked here today, and not here now.
  scheduled: Placed[];
};

// Today's crew by job: every job somebody is at or has a shift on, in the answer's order
// (by name). A person on the clock elsewhere still shows under the job their shift is on,
// and one who worked somewhere with no shift shows there.
export function byJob(crew: Crew, minute: string): JobGroup[] {
  return crew.jobs
    .map((job) => {
      const here: JobGroup["here"] = [];
      const scheduled: JobGroup["scheduled"] = [];
      for (const person of crew.people) {
        const status = crewStatus(person, minute);
        if (person.clock.status !== "off" && person.clock.jobId === job.id) {
          here.push({ person, status });
        } else if (
          person.shifts.some((s) => s.jobId === job.id) ||
          person.workedJobIds.includes(job.id)
        ) {
          scheduled.push({ person, status });
        }
      }
      return { job, here, scheduled };
    })
    .filter((g) => g.here.length > 0 || g.scheduled.length > 0);
}

// Why a shift was not written: the server's own code, which names the sentence said.
// Anything else is `failed`. `locked`, `stale` and `not_earlier` are Schedule's writes'
// (shift.update, remove, endEarly); `clocked` is Schedule's word for `started`, which there
// means a clock-in that day stands in the way, not a move's (admin/schedule.ts).
const REFUSALS = [
  "schedule",
  "user_inactive",
  "user_admin",
  "job_archived",
  "same_job",
  "started",
  "locked",
  "stale",
  "not_earlier",
] as const;
export type Refusal = (typeof REFUSALS)[number] | "clocked" | "failed" | "sign_in";

type Answer =
  { result: string; code?: string; issues?: readonly { code: string }[] } | undefined;

export function refusalOf(answer: Answer): Refusal | null {
  if (answer === undefined) return "failed";
  if (answer.result !== "rejected") return null;
  return (REFUSALS as readonly string[]).includes(answer.code ?? "")
    ? (answer.code as Refusal)
    : "failed";
}

// A write that got no verdict: the server refused the sign-in, and wrote nothing; else what
// the caller says of one with no answer.
export const noVerdict = <P extends string>(error: unknown, otherwise: P) =>
  signInRefused(error) ? "sign_in" : otherwise;

// A write from one of the tab's sheets (add a shift, move a person), as it is sent and sent
// again. Its id is minted when the sheet opens and kept with what it sent, the minute of a
// move among it: a try again with nothing changed is the same write, which the server
// answers `duplicate`, read as done (refusalOf), even when the first answer was lost. The
// server compares the contents under an id, so anything changed between tries is a new
// write, under a new id and read at its own minute.
export type HeldWrite = { id: string; sent: string | null; at: string | null };
type Send = { id: string; sent: string; at: string };

export const heldWrite = (id: string): HeldWrite => ({ id, sent: null, at: null });

// What is held after a send: once the server refused it, a try again is a new write, at its
// own minute (the refusal may have been for that minute, as a move after the company's
// midnight is); with no answer, the same write, which the server answers as done.
export const answered = (
  sent: HeldWrite,
  refused: boolean,
  mint: () => string,
): HeldWrite => (refused ? heldWrite(mint()) : sent);

export function nextSend(
  held: HeldWrite,
  form: readonly string[],
  minute: string,
  mint: () => string,
): Send {
  const sent = JSON.stringify(form);
  if (held.sent === sent && held.at !== null) return { id: held.id, sent, at: held.at };
  return { id: held.sent === null ? held.id : mint(), sent, at: minute };
}

// Whom the add-a-shift form offers: active workers, by name. An admin is never scheduled
// (the server refuses it, `user_admin`).
export function schedulable(
  people: readonly {
    id: string;
    name: string;
    role: Role;
    deactivatedAt: Date | null;
  }[],
): { id: string; name: string }[] {
  return people
    .filter((p) => p.deactivatedAt === null && p.role === "worker")
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => compareNames(a.name, b.name));
}
