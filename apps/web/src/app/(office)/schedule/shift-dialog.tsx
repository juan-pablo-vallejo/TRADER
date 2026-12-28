"use client";

// The shift drawer of the Weekly Schedule: one shift opened to change its person, its
// jobsite, its day, in any week, and its hours, or remove it, or a new shift for one
// employee at one jobsite on several days of the week. A shift that would overlap another
// of that person's day cannot be saved: the hours both cover are shown, and the server
// refuses it again (api shifts/write.ts). That person's week, the one on screen, stands
// beside the form, so an overlap is seen before saving; on a day outside it, the server's
// answer alone says so.
//
// A shift someone has clocked in on is started: its day and start are fixed, and it is
// not read-only. It can end early, and the person can be moved to another jobsite from
// the time now (api shifts/move.ts); each says what it will do before it does it.
import { addDays, type ShiftPlan, WORK_DAYS } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { uuidv7 } from "../../uuidv7";
import controls from "../../controls.module.css";
import { Field } from "../../field";
import { Note } from "../../note";
import { useInstant } from "../../now";
import { DestructiveAction } from "../../row-editor";
import { useStrings } from "../../i18n";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { Drawer } from "./drawer";
import styles from "./schedule.module.css";
import {
  correctHref,
  dayText,
  hoursOf,
  nowIn,
  offeredShift,
  overlapsWith,
  personWeek,
  refusalText,
  type Refusal,
  type Week,
  type WeekShift,
} from "./schedule-view";
import { askedOf, type Change, type Removal, type Reopened } from "./optimistic";
import { WriteButton } from "../../write-button";
import { jobOption, type Formatters } from "../../format";

function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.shift.pathFilter());
}

const labelOf = (shift: WeekShift, f: Pick<Formatters, "span">) =>
  `${shift.job.name} ${hoursOf(shift, f)}`;

type Overlap = ReturnType<typeof overlapsWith>[number];

// That person's week, beside the form: every shift of theirs, day by day, with the one
// being changed marked. Read-only: it is there to be looked at while the hours are typed.
function PersonWeek({
  week,
  userId,
  name,
  current,
}: {
  week: Week;
  userId: string;
  name: string;
  current?: string;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const days = personWeek(week, userId);
  return (
    <aside className={styles.personWeek} aria-label={s.personWeek(name)}>
      <h3 className="label">{s.personWeek(name)}</h3>
      {days.every((d) => d.shifts.length === 0) ? (
        <p className="secondary">{s.personWeekEmpty}</p>
      ) : (
        <dl>
          {days
            .filter((d) => d.shifts.length > 0)
            .map(({ day, shifts }) => (
              <div key={day}>
                <dt className="secondary">{f.weekDay(day)}</dt>
                {shifts.map((shift) => (
                  <dd
                    key={shift.id}
                    className={shift.id === current ? "body-strong" : "body"}
                    aria-current={shift.id === current ? "true" : undefined}
                  >
                    <span className={styles.hours}>{hoursOf(shift, f)}</span>{" "}
                    {shift.job.name}
                    {shift.locked && <StatusBadge tone="active" label={s.locked} />}
                  </dd>
                ))}
              </div>
            ))}
        </dl>
      )}
    </aside>
  );
}

// A started shift: what can still be done with it. Ending it early trims its end and
// nothing else; moving the person ends it at the time now and starts a shift on the other
// jobsite that runs to the end this one had. Neither writes a clock entry: the person
// clocks out, or switches, on their own phone.
function Started({
  shift,
  week,
  jobs,
  onClose,
}: {
  shift: WeekShift;
  week: Week;
  jobs: { id: string; name: string; status?: "open" | "complete" | "archived" }[];
  onClose: (note: string | null) => void;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const formId = useId();
  // The instant the page shares with the server's render (now.tsx): a panel opened by the
  // address is drawn by both.
  const now = nowIn(week.timezone, new Date(useInstant().at));
  // Under way: today, and the time now inside its hours. Only then can someone be moved.
  const underWay =
    shift.workDate === now.day &&
    shift.expectedStart <= now.minute &&
    now.minute < shift.expectedEnd;
  const [endAt, setEndAt] = useState(underWay ? now.minute : shift.expectedEnd);
  const [jobId, setJobId] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // The new shift's id, kept while the drawer is open: a move sent again is the same move.
  const [moveId] = useState(uuidv7);
  const label = (id: string) => {
    const other = week.shifts.find((x) => x.id === id);
    return other === undefined || id === shift.id ? s.thisShift : labelOf(other, f);
  };
  const said = (answer: { result: string; code?: string }): string =>
    answer.code === "not_earlier"
      ? s.notEarlier
      : answer.code === "same_job"
        ? s.sameJob
        : answer.code === "schedule" || answer.code === "started"
          ? refusalText(s, answer as Refusal, label, f)
          : answer.code === "user_inactive" ||
              answer.code === "user_admin" ||
              answer.code === "job_archived"
            ? refusalText(s, answer as Refusal, label, f)
            : s.refused.stale;

  const endEarly = useMutation(
    trpc.shift.endEarly.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") return setNote(said(answer));
        await refresh();
        onClose(answer.result === "unchanged" ? t.unchanged : s.endedEarly);
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const move = useMutation(
    trpc.shift.moveToday.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") return setNote(said(answer));
        await refresh();
        onClose(s.moved);
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const busy = endEarly.isPending || move.isPending;
  const endProblem =
    endAt === ""
      ? s.notEarlier
      : endAt >= shift.expectedEnd
        ? s.notEarlier
        : endAt <= shift.expectedStart
          ? s.notAfterStart
          : null;
  const others = jobs.filter((j) => j.id !== shift.job.id);
  const target = others.find((j) => j.id === jobId);

  return (
    <>
      <p className="secondary">{s.lockedExplain}</p>
      <section className={styles.started} aria-label={s.endEarly}>
        <Field
          id={`${formId}-end`}
          label={s.endEarlyAt}
          error={endAt === shift.expectedEnd ? null : endProblem}
        >
          <input
            id={`${formId}-end`}
            className={controls.input}
            type="time"
            required
            value={endAt}
            max={shift.expectedEnd}
            onChange={(e) => {
              setNote(null);
              setEndAt(e.target.value);
            }}
          />
        </Field>
        <DestructiveAction
          label={s.endEarly}
          effect={s.endEarlyEffect(
            shift.worker.name,
            shift.job.name,
            f.wall(shift.expectedEnd),
            f.wall(endAt),
          )}
          disabled={busy || endProblem !== null}
          onConfirm={() => {
            setNote(null);
            endEarly.mutate({ shiftId: shift.id, expectedEnd: endAt });
          }}
        />
      </section>
      <section className={styles.started} aria-label={s.move}>
        <h3 className="body-strong">{s.move}</h3>
        {!underWay ? (
          <p className="secondary">{s.moveNotNow}</p>
        ) : (
          <>
            <p className="secondary">{s.moveNow(f.wall(now.minute))}</p>
            <Field id={`${formId}-job`} label={s.moveTo}>
              <select
                id={`${formId}-job`}
                className={controls.select}
                value={jobId}
                onChange={(e) => {
                  setNote(null);
                  setJobId(e.target.value);
                }}
              >
                <option value="" />
                {others.map((j) => (
                  <option key={j.id} value={j.id}>
                    {jobOption(j.name, j.status, t)}
                  </option>
                ))}
              </select>
            </Field>
            <DestructiveAction
              label={s.move}
              effect={s.moveEffect(
                shift.worker.name,
                shift.job.name,
                target?.name ?? "",
                f.wall(now.minute),
                f.wall(shift.expectedEnd),
              )}
              disabled={busy || target === undefined}
              onConfirm={() => {
                setNote(null);
                // The minute is read at the press, and the end always goes with it: the
                // shift under way gives its own, and with none covering that minute by
                // then the server still has one to use (`end_required` otherwise).
                const at = nowIn(week.timezone).minute;
                move.mutate({
                  id: moveId,
                  userId: shift.worker.id,
                  jobId,
                  at,
                  expectedEnd: shift.expectedEnd > at ? shift.expectedEnd : "23:59",
                });
              }}
            />
          </>
        )}
      </section>
      <Note text={note} />
      <p className={styles.link}>
        <Link href={correctHref(shift)}>{s.correctInLabor}</Link>
      </p>
    </>
  );
}

// The shifts this one would overlap, and why it cannot be saved while it does.
function Overlaps({ overlaps }: { overlaps: Overlap[] }) {
  const { t, f } = useStrings();
  const s = t.schedule;
  if (overlaps.length === 0) return null;
  return (
    <section className={styles.overlaps} aria-label={s.overlapsHeading}>
      {overlaps.map(({ other, start, end }) => (
        <p key={other.id} className="body">
          {s.overlap(labelOf(other, f), f.span(start, end))}
        </p>
      ))}
      {/* Why the save is disabled, said where a screen reader hears it change. */}
      <p className={`secondary ${controls.note} ${controls.error}`} role="status">
        <ToneIcon tone="problem" />
        {s.cannotSave} {s.overlapRefused}
      </p>
    </section>
  );
}

// A change that was not made, opened again: what was chosen, and why it was not made.
export type Again = Omit<Reopened, "shift"> & { id: number; note: string };

// A list to choose from, with what the form already holds in it whatever has become of that
// since.
const holding = <T extends { id: string }>(list: T[], ...held: T[]): T[] =>
  held.reduce(
    (all, own) => (all.some((x) => x.id === own.id) ? all : [own, ...all]),
    list,
  );

export function EditShift({
  shift,
  again,
  week,
  people,
  jobs,
  onClose,
  onChange,
}: {
  // As it was when the panel opened: what is saved is worked out from it.
  shift: WeekShift;
  again?: Again;
  week: Week;
  // Whom a shift nobody has started can be given to: the active workers.
  people: { id: string; name: string }[];
  // The jobsites the shift can be put on, and a started shift's person moved to.
  jobs: {
    id: string;
    name: string;
    status: "open" | "complete" | "archived";
    located: boolean;
  }[];
  onClose: (note: string | null) => void;
  // A change to a shift nobody has started: the screen draws it at once, sends it and
  // offers Undo (optimistic.ts). This dialog only says what is wanted, and closes.
  onChange: (change: Change) => void;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const formId = useId();
  const from = again?.form ?? shift;
  const [workDate, setWorkDate] = useState(from.workDate);
  const [start, setStart] = useState(from.expectedStart);
  const [end, setEnd] = useState(from.expectedEnd);
  // Whom and where the form holds, whole and not by their ids: the lists are read again
  // while it is open, and one that has left them stays chosen. The server says why it cannot
  // be saved.
  const [person, setPerson] = useState<(typeof people)[number]>(from.worker);
  const [job, setJob] = useState<(typeof jobs)[number]>(from.job);
  const [note, setNote] = useState<string | null>(again?.note ?? null);
  // The fields somebody else changed too: each says what it is stored as now, until it is
  // changed here again.
  const [conflicts, setConflicts] = useState(again?.conflicts ?? []);
  const theirs = (field: keyof ShiftPlan, stored: string) =>
    conflicts.includes(field) ? t.changedElsewhere.now(stored) : null;
  const first = (field: keyof ShiftPlan) => (conflicts[0] === field ? "" : undefined);
  const settle = (field: keyof ShiftPlan) =>
    setConflicts((now) => now.filter((x) => x !== field));
  // Keeping the shift's own person and jobsite is always allowed (api shifts/write.ts).
  const whom = holding(people, shift.worker, from.worker, person);
  const where = holding(jobs, shift.job, from.job, job);

  const dayShifts = week.shifts.filter(
    (other) => other.worker.id === person.id && other.workDate === workDate,
  );
  const overlaps =
    end > start ? overlapsWith({ id: shift.id, start, end }, dayShifts) : [];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    if (end <= start) {
      setNote(s.endAfterStart);
      return;
    }
    const to = askedOf(shift, {
      workDate,
      expectedStart: start,
      expectedEnd: end,
      worker: { id: person.id, name: person.name, active: true },
      job: { id: job.id, name: job.name, status: job.status, located: job.located },
    });
    if (Object.keys(to).length === 0) return onClose(t.unchanged);
    onChange({ kind: "update", shift, to });
  };
  const title = s.shiftOf(shift.worker.name);

  if (shift.locked) {
    return (
      <Drawer title={title} onClose={() => onClose(null)} wide>
        <div className={styles.beside}>
          <div>
            <p className="body-strong">
              <Link className={controls.linkTarget} href={`/jobs/${shift.job.id}`}>
                {shift.job.name}
              </Link>
            </p>
            <p className={`body ${styles.hours}`}>
              {f.weekDay(shift.workDate)} · {hoursOf(shift, f)}{" "}
              <StatusBadge tone="active" label={s.locked} />
            </p>
            <Started shift={shift} week={week} jobs={jobs} onClose={onClose} />
          </div>
          <PersonWeek
            week={week}
            userId={shift.worker.id}
            name={shift.worker.name}
            current={shift.id}
          />
        </div>
      </Drawer>
    );
  }
  return (
    <Drawer title={title} onClose={() => onClose(null)} wide>
      <div className={styles.beside}>
        <div>
          <p className="body-strong">
            <Link className={controls.linkTarget} href={`/jobs/${shift.job.id}`}>
              {shift.job.name}
            </Link>
          </p>
          <form onSubmit={submit} className={styles.form}>
            <Field
              id={`${formId}-person`}
              label={s.person}
              error={theirs("userId", shift.worker.name)}
            >
              <select
                id={`${formId}-person`}
                className={controls.select}
                data-autofocus={first("userId")}
                value={person.id}
                onChange={(e) => {
                  settle("userId");
                  setPerson(whom.find((p) => p.id === e.target.value) ?? person);
                }}
              >
                {whom.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id={`${formId}-job`}
              label={s.jobsite}
              error={theirs("jobId", shift.job.name)}
            >
              <select
                id={`${formId}-job`}
                className={controls.select}
                data-autofocus={first("jobId")}
                value={job.id}
                onChange={(e) => {
                  settle("jobId");
                  setJob(where.find((j) => j.id === e.target.value) ?? job);
                }}
              >
                {where.map((j) => (
                  <option key={j.id} value={j.id}>
                    {jobOption(j.name, j.status, t, j.located)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id={`${formId}-day`}
              label={s.day}
              error={theirs("workDate", dayText(shift.workDate, week, f))}
              // The weekday, which a date typed or picked does not say.
              hint={workDate < WORK_DAYS.first ? undefined : f.weekDay(workDate)}
            >
              <input
                id={`${formId}-day`}
                className={controls.input}
                type="date"
                required
                min={WORK_DAYS.first}
                max={WORK_DAYS.last}
                data-autofocus={first("workDate")}
                value={workDate}
                onChange={(e) => {
                  settle("workDate");
                  setWorkDate(e.target.value);
                }}
              />
            </Field>
            <div className={styles.times}>
              <Field
                id={`${formId}-start`}
                label={s.start}
                error={theirs("expectedStart", f.wall(shift.expectedStart))}
              >
                <input
                  id={`${formId}-start`}
                  className={controls.input}
                  type="time"
                  required
                  data-autofocus={first("expectedStart")}
                  value={start}
                  onChange={(e) => {
                    settle("expectedStart");
                    setStart(e.target.value);
                  }}
                />
              </Field>
              <Field
                id={`${formId}-end`}
                label={s.end}
                error={theirs("expectedEnd", f.wall(shift.expectedEnd))}
              >
                <input
                  id={`${formId}-end`}
                  className={controls.input}
                  type="time"
                  required
                  data-autofocus={first("expectedEnd")}
                  value={end}
                  onChange={(e) => {
                    settle("expectedEnd");
                    setEnd(e.target.value);
                  }}
                />
              </Field>
            </div>
            <Overlaps overlaps={overlaps} />
            <div className={controls.actions}>
              <button
                type="submit"
                className={controls.primary}
                disabled={overlaps.length > 0}
              >
                {s.save}
              </button>
            </div>
            <Note text={note} />
          </form>
          <div className={styles.remove}>
            {/* One press, no question: the toast's Undo is the way back (optimistic.ts).
                Every other removal in the office still asks first. */}
            <button
              type="button"
              className={controls.destructive}
              onClick={() => onChange({ kind: "remove", shift })}
            >
              {s.remove}
            </button>
          </div>
        </div>
        {/* The week of whoever the form now names: an overlap there is seen before saving. */}
        <PersonWeek
          week={week}
          userId={person.id}
          name={person.name}
          current={shift.id}
        />
      </div>
    </Drawer>
  );
}

export function AddShift({
  week,
  people,
  jobs,
  first,
  onClose,
  onAdded,
}: {
  week: Week;
  people: { id: string; name: string }[];
  // `located`: false for a jobsite with no location, which its option then says: the
  // clock cannot find it.
  jobs: {
    id: string;
    name: string;
    status?: "open" | "complete" | "archived";
    located?: boolean;
  }[];
  // The employee and the day the form opens on, when a cell's own button opened it.
  first: { userId?: string; day?: string };
  onClose: (note: string | null) => void;
  // Every day asked for was added: what to say, and what takes the new shifts back as they
  // were made, which the screen offers.
  onAdded: (note: string, made: Removal[]) => void;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const formId = useId();
  const queryClient = useQueryClient();
  // A shift opened from today's column starts from the time now, not from this morning.
  // The instant the page shares with the server's render (now.tsx): the panel the command
  // menu's New shift opens by the address is drawn by both.
  const instant = useInstant();
  // What the form opens with for a person: the job and hours of their latest shift in the
  // weeks this screen has loaded, this one among them (schedule-view.ts, offeredShift).
  const offeredFor = (person: string) =>
    offeredShift(
      [
        week,
        ...queryClient
          .getQueriesData<Week>({ queryKey: trpc.shift.week.pathKey() })
          .map(([, loaded]) => loaded),
      ],
      person,
      jobs,
      first.day ?? "",
      nowIn(week.timezone, new Date(instant.at)),
    );
  const [offered] = useState(() => offeredFor(first.userId ?? ""));
  const [userId, setUserId] = useState(first.userId ?? "");
  const [jobId, setJobId] = useState(offered.jobId ?? "");
  const [days, setDays] = useState<string[]>(first.day === undefined ? [] : [first.day]);
  const [start, setStart] = useState(offered.start);
  const [end, setEnd] = useState(offered.end);
  // Whether what stands in the job and the hours is still what was offered: a person
  // chosen after that fills them again, and what the admin typed is never written over.
  const [filled, setFilled] = useState(offered.filled);
  const [typed, setTyped] = useState({ job: false, hours: false });
  const choose = (person: string) => {
    setUserId(person);
    const next = offeredFor(person);
    if (!typed.job) setJobId(next.jobId ?? "");
    if (!typed.hours) {
      setStart(next.start);
      setEnd(next.end);
    }
    setFilled(next.filled && !(typed.job && typed.hours));
  };
  // The week before, which the screen reads behind its own: come after the person was
  // chosen, it is offered then, where nothing was.
  const before = useQuery(
    trpc.shift.week.queryOptions({ weekStart: addDays(week.days[0] ?? "", -7) }),
  ).data;
  const [offeredFrom, setOfferedFrom] = useState(before);
  if (before !== offeredFrom) {
    setOfferedFrom(before);
    if (!filled && userId !== "") choose(userId);
  }
  const [note, setNote] = useState<string | null>(null);
  // What was added reads as done; anything else in the note is a refusal.
  const [noteTone, setNoteTone] = useState<"saved" | "error">("error");
  // A refusal for one day, said beside that day's choice; a field's own problem beside it.
  const [refusals, setRefusals] = useState<Map<string, string>>(new Map());
  const [fieldError, setFieldError] = useState<{
    field: "days" | "end";
    text: string;
  } | null>(null);
  // One id per day of the week, minted when the form opens and kept while it is open: a
  // save sent again is the same shifts.
  const [ids] = useState(() => new Map(week.days.map((day) => [day, uuidv7()])));
  const idFor = (day: string) => ids.get(day) ?? "";

  const perDay = [...days].sort().map((day) => {
    const dayShifts = week.shifts.filter(
      (other) => other.worker.id === userId && other.workDate === day,
    );
    return {
      day,
      id: idFor(day),
      overlaps:
        end > start ? overlapsWith({ id: idFor(day), start, end }, dayShifts) : [],
    };
  });
  const label = (id: string) => {
    const other = week.shifts.find((x) => x.id === id);
    return other === undefined ? s.thisShift : labelOf(other, f);
  };

  const create = useMutation(
    trpc.shift.create.mutationOptions({
      onSuccess: async (answer, { userId, jobId, expectedStart, expectedEnd }) => {
        if (answer.result === "rejected") {
          setNote(refusalText(s, answer, label, f));
          return;
        }
        await refresh();
        const count = (result: string) =>
          answer.days.filter((d) => d.result === result).length;
        const refused = new Map(
          answer.days.flatMap((d) =>
            d.result === "rejected"
              ? [[d.workDate, refusalText(s, d as Refusal, label, f)] as const]
              : [],
          ),
        );
        const done =
          s.added(count("created")) +
          (count("duplicate") === 0 ? "" : s.alreadyThere(count("duplicate")));
        if (refused.size === 0) {
          onAdded(
            done,
            answer.days
              .filter((d) => d.result === "created")
              .map(({ id, workDate }) => ({
                shiftId: id,
                seen: { userId, jobId, workDate, expectedStart, expectedEnd },
              })),
          );
          return;
        }
        // The days that were added are done with; the refused ones stay to be decided.
        const added = new Set(
          answer.days.filter((d) => d.result !== "rejected").map((d) => d.workDate),
        );
        setDays((current) => current.filter((day) => !added.has(day)));
        setRefusals(refused);
        setNoteTone("saved");
        setNote(count("created") + count("duplicate") === 0 ? null : done);
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    setNoteTone("error");
    setRefusals(new Map());
    setFieldError(null);
    // A refused submit puts the focus, and so the view, on the field with the problem.
    const form = e.currentTarget as HTMLFormElement;
    if (days.length === 0) {
      setFieldError({ field: "days", text: s.pickDay });
      form.querySelector<HTMLElement>('input[type="checkbox"]')?.focus();
      return;
    }
    if (end <= start) {
      setFieldError({ field: "end", text: s.endAfterStart });
      document.getElementById(`${formId}-end`)?.focus();
      return;
    }
    create.mutate({
      userId,
      jobId,
      expectedStart: start,
      expectedEnd: end,
      days: perDay.map(({ day, id }) => ({ id, workDate: day })),
    });
  };
  const cannot = perDay.some(({ overlaps }) => overlaps.length > 0);
  return (
    <Drawer title={s.addShift} onClose={() => onClose(null)} wide={userId !== ""}>
      <div className={userId === "" ? undefined : styles.beside}>
        <form onSubmit={submit} className={styles.form}>
          <Field
            id={`${formId}-person`}
            label={s.person}
            hint={filled && userId !== "" ? s.lastFilled : undefined}
          >
            <select
              id={`${formId}-person`}
              className={controls.select}
              required
              value={userId}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="" />
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field id={`${formId}-job`} label={s.jobsite}>
            <select
              id={`${formId}-job`}
              className={controls.select}
              required
              // Opened from a person's cell, the person and the day are already said: the
              // jobsite is the one thing left to choose.
              data-autofocus={first.userId !== undefined ? "" : undefined}
              value={jobId}
              onChange={(e) => {
                setTyped((was) => ({ ...was, job: true }));
                setJobId(e.target.value);
              }}
            >
              <option value="" />
              {jobs.map((j) => (
                // A complete job still takes a shift (a touch-up), and says it is complete;
                // one with no location says that too.
                <option key={j.id} value={j.id}>
                  {jobOption(j.name, j.status, t, j.located ?? true)}
                </option>
              ))}
            </select>
          </Field>
          <fieldset
            className={styles.days}
            aria-describedby={
              fieldError?.field === "days" ? `${formId}-days-error` : undefined
            }
          >
            <legend className={`label ${controls.caption}`}>{s.days}</legend>
            {fieldError?.field === "days" && (
              <p
                id={`${formId}-days-error`}
                className={`secondary ${controls.error}`}
                role="alert"
              >
                <ToneIcon tone="problem" />
                {fieldError.text}
              </p>
            )}
            {week.days.map((day) => (
              <label key={day} className={controls.check}>
                <input
                  type="checkbox"
                  aria-invalid={refusals.has(day) || undefined}
                  aria-describedby={
                    refusals.has(day) ? `${formId}-${day}-refused` : undefined
                  }
                  checked={days.includes(day)}
                  onChange={(e) =>
                    setDays((current) =>
                      e.target.checked
                        ? [...current, day]
                        : current.filter((d) => d !== day),
                    )
                  }
                  onInput={() => {
                    if (fieldError?.field === "days") setFieldError(null);
                  }}
                />
                <span>{f.weekDay(day)}</span>
                {refusals.has(day) && (
                  <span
                    id={`${formId}-${day}-refused`}
                    className={`secondary ${controls.error}`}
                    role="alert"
                  >
                    <ToneIcon tone="problem" />
                    {s.notAdded(f.weekDay(day), refusals.get(day)!)}
                  </span>
                )}
              </label>
            ))}
          </fieldset>
          <div className={styles.times}>
            <Field id={`${formId}-start`} label={s.start}>
              <input
                id={`${formId}-start`}
                className={controls.input}
                type="time"
                required
                value={start}
                onChange={(e) => {
                  setTyped((was) => ({ ...was, hours: true }));
                  setStart(e.target.value);
                  // The End sentence follows the pair: a start moved before the end clears it.
                  if (fieldError?.field === "end" && end > e.target.value)
                    setFieldError(null);
                }}
              />
            </Field>
            <Field id={`${formId}-end`} label={s.end}>
              <input
                id={`${formId}-end`}
                className={controls.input}
                type="time"
                required
                aria-invalid={fieldError?.field === "end" || undefined}
                aria-describedby={
                  fieldError?.field === "end" ? `${formId}-end-error` : undefined
                }
                value={end}
                onChange={(e) => {
                  setTyped((was) => ({ ...was, hours: true }));
                  setEnd(e.target.value);
                  if (fieldError?.field === "end") setFieldError(null);
                }}
              />
              {fieldError?.field === "end" && (
                <p
                  id={`${formId}-end-error`}
                  className={`secondary ${controls.error}`}
                  role="alert"
                >
                  <ToneIcon tone="problem" />
                  {fieldError.text}
                </p>
              )}
            </Field>
          </div>
          {perDay
            .filter(({ overlaps }) => overlaps.length > 0)
            .map(({ day, overlaps }) => (
              <div key={day}>
                <p className="label">{f.weekDay(day)}</p>
                <Overlaps overlaps={overlaps} />
              </div>
            ))}
          <div className={controls.actions}>
            <WriteButton
              type="submit"
              className={controls.primary}
              pending={create.isPending}
              disabled={cannot}
            >
              {days.length === 0 ? s.add : s.addShifts(days.length)}
            </WriteButton>
          </div>
          <Note text={note} tone={noteTone} />
        </form>
        {userId !== "" && (
          <PersonWeek
            week={week}
            userId={userId}
            name={people.find((p) => p.id === userId)?.name ?? ""}
          />
        )}
      </div>
    </Drawer>
  );
}
