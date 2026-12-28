"use client";

// The shift panels of the Weekly Schedule: one shift opened to change its person, its
// jobsite, its day, in any week, and its hours, or remove it, or a new shift for one
// employee at one jobsite on several days of the week. An open shift is a record beside its
// week; a new one is a form over it. A shift that would overlap another of that person's day
// cannot be saved: the hours both cover are shown, and the server refuses it again (api
// shifts/write.ts). That person's week, the one the form's day is in, stands under the form,
// so an overlap is seen before saving; on a day outside the week on screen, the server's
// answer alone stops it.
//
// A shift someone has clocked in on is started: its day and start are fixed, and it is
// not read-only. It can end early, and the person can be moved to another jobsite from
// the time now (api shifts/move.ts); each says what it will do before it does it.
import {
  addDays,
  isDay,
  isWorkDay,
  mondayOf,
  type ShiftPlan,
  WORK_DAYS,
} from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { uuidv7 } from "../../uuidv7";
import controls from "../../controls.module.css";
import { Field } from "../../field";
import { useSayNo } from "../../late-words";
import { Note } from "../../note";
import { useInstant } from "../../now";
import { PanelFoot } from "../../panel-foot";
import { writeFailed } from "../../refusal";
import { DestructiveAction } from "../../row-editor";
import { useStrings } from "../../i18n";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useOnScreen } from "../../use-on-screen";
import { useNarrow } from "../../use-wide";
import { SidePanel } from "../../side-panel";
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
import { heldHours, jobOption, type Formatters } from "../../format";

function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.shift.pathFilter());
}

const labelOf = (shift: WeekShift, f: Pick<Formatters, "span">) =>
  `${shift.job.name} ${hoursOf(shift, f)}`;

type Overlap = ReturnType<typeof overlapsWith>[number];

// A job as `job.list` has it: what a form can choose, and what stands under its choice.
type PlannedJob = {
  id: string;
  name: string;
  status: "open" | "complete" | "archived";
  located: boolean;
  address: string | null;
  notes: string | null;
};

// Under the job a form names, when it has no location: the clock cannot find it.
function Nowhere() {
  const { t } = useStrings();
  return (
    <span className={styles.jobNowhere}>
      <ToneIcon tone="attention" />
      {t.schedule.jobNowhere}
    </span>
  );
}

// The office's notes on their own lines, a few of them in view and the rest a scroll away,
// by the keyboard too.
function Notes({ text }: { text: string }) {
  const { t } = useStrings();
  const box = useRef<HTMLDivElement>(null);
  const [longer, setLonger] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const sized = new ResizeObserver(() =>
      setLonger(el.scrollHeight > el.clientHeight + 1),
    );
    sized.observe(el);
    return () => sized.disconnect();
  }, []);
  return (
    <div
      ref={box}
      className={styles.notes}
      {...(longer && { tabIndex: 0, role: "group", "aria-label": t.jobForm.notes })}
    >
      {text}
    </div>
  );
}

// What a planner would open the job's page for: where it is, and what the crew was told.
function JobFacts({ job }: { job: Pick<PlannedJob, "address" | "notes"> }) {
  const { t } = useStrings();
  return (
    <dl className={`secondary ${styles.facts}`}>
      <dt>{t.address}</dt>
      <dd>{job.address ?? t.jobPage.none}</dd>
      <dt>{t.jobForm.notes}</dt>
      <dd>
        {job.notes === null ? t.jobPage.none : <Notes key={job.notes} text={job.notes} />}
      </dd>
    </dl>
  );
}

// That person's week, under the form: every shift of theirs, day by day, with the one
// being changed marked. Read-only: it is there to be looked at while the hours are typed.
// It is the week `day` is in, whatever week the page shows: until it is here only its name
// stands, and one that cannot be read is left out.
function PersonWeek({
  week,
  day,
  userId,
  name,
  current,
}: {
  week: Week;
  day: string;
  userId: string;
  name: string;
  current?: string;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const trpc = useTRPC();
  // The page itself reads the week it shows; of another, this asks.
  const read = useQuery(
    trpc.shift.week.queryOptions(
      { weekStart: mondayOf(day) },
      { enabled: !week.days.includes(day) },
    ),
  );
  if (read.data === undefined && read.isError) return null;
  const days = read.data && personWeek(read.data, userId);
  return (
    <aside className={styles.personWeek} aria-label={s.personWeek(name)}>
      <h3 className="body-strong">{s.personWeek(name)}</h3>
      {days === undefined ? null : days.every((d) => d.shifts.length === 0) ? (
        <p className="secondary">{s.personWeekEmpty}</p>
      ) : (
        <dl>
          {days
            .filter((d) => d.shifts.length > 0)
            .map(({ day, shifts }) => (
              <div key={day}>
                <dt
                  className={
                    shifts.some((x) => x.id === current)
                      ? "body-strong"
                      : `body ${styles.dayOf}`
                  }
                >
                  {f.weekDay(day)}
                </dt>
                {shifts.map((shift) => (
                  <dd
                    key={shift.id}
                    className={shift.id === current ? "body-strong" : "body"}
                    aria-current={shift.id === current ? "true" : undefined}
                  >
                    <span className={styles.hours}>{hoursOf(shift, f)}</span>{" "}
                    <span className={styles.on}>{shift.job.name}</span>
                    {shift.locked && (
                      <>
                        {" "}
                        <StatusBadge tone="active" label={s.locked} />
                      </>
                    )}
                  </dd>
                ))}
              </div>
            ))}
        </dl>
      )}
    </aside>
  );
}

// A panel is done: what the page says of it, if anything, and whether that came once the
// panel had been left (`late`), which closes nothing that was opened since.
export type Close = (note: string | null, late?: boolean) => void;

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
  jobs: PlannedJob[];
  onClose: Close;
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
  // Each act's refusal stands over its own button.
  type Act = "end" | "move";
  const [refused, setRefused] = useState<{ act: Act; text: string } | null>(null);
  const onScreen = useOnScreen();
  const sayNo = useSayNo();
  const refuse = (act: Act, why: string) =>
    sayNo(t.dayOf(shift.worker.name, f.weekDay(shift.workDate)), why, (text) =>
      setRefused({ act, text }),
    );
  const refusal = (act: Act) => (
    <Note text={refused?.act === act ? refused.text : null} />
  );
  // The new shift's id, kept while the panel is open: a move sent again is the same move.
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
        if (answer.result === "rejected") return refuse("end", said(answer));
        await refresh();
        onClose(answer.result === "unchanged" ? t.unchanged : s.endedEarly, !onScreen());
      },
      onError: (error) => refuse("end", writeFailed(t, error)),
    }),
  );
  const move = useMutation(
    trpc.shift.moveToday.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") return refuse("move", said(answer));
        await refresh();
        onClose(s.moved, !onScreen());
      },
      onError: (error) => refuse("move", writeFailed(t, error)),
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
      <h3 className={`body-strong ${styles.startedTitle}`}>
        <ToneIcon tone="active" size={16} />
        {s.locked}
      </h3>
      <p className={`secondary ${styles.explain}`}>{s.lockedExplain}</p>
      <dl className={`body ${styles.facts} ${styles.fixed}`}>
        <dt className="secondary">{s.jobsite}</dt>
        <dd>{shift.job.name}</dd>
        <dt className="secondary">{s.day}</dt>
        <dd>{f.weekDay(shift.workDate)}</dd>
        <dt className="secondary">{s.start}</dt>
        <dd className={styles.hours}>{f.wall(shift.expectedStart)}</dd>
        <dt className="secondary">{s.end}</dt>
        <dd className={styles.hours}>{f.wall(shift.expectedEnd)}</dd>
      </dl>
      <section className={styles.started} aria-label={s.endEarly}>
        <h3 className="body-strong">{s.endEarly}</h3>
        {refusal("end")}
        <div className={styles.act}>
          <Field
            id={`${formId}-end`}
            label={s.endEarlyAt}
            className={styles.endAt}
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
                setRefused(null);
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
              setRefused(null);
              endEarly.mutate({ shiftId: shift.id, expectedEnd: endAt });
            }}
          />
        </div>
      </section>
      <section className={styles.started} aria-label={s.move}>
        <h3 className="body-strong">{s.move}</h3>
        {!underWay ? (
          <p className="secondary">{s.moveNotNow}</p>
        ) : (
          <>
            <p className="secondary">{s.moveNow(f.wall(now.minute))}</p>
            {refusal("move")}
            <div className={styles.act}>
              <Field
                id={`${formId}-job`}
                label={s.moveTo}
                hint={target?.located === false ? <Nowhere /> : undefined}
              >
                <select
                  id={`${formId}-job`}
                  className={controls.select}
                  value={jobId}
                  onChange={(e) => {
                    setRefused(null);
                    setJobId(e.target.value);
                  }}
                >
                  <option value="">{t.chooseJob}</option>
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
                  setRefused(null);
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
            </div>
          </>
        )}
      </section>
      <p className={styles.link}>
        <Link className={controls.linkTarget} href={correctHref(shift)}>
          {s.correctInLabor}
        </Link>
      </p>
      <PersonWeek
        week={week}
        day={shift.workDate}
        userId={shift.worker.id}
        name={shift.worker.name}
        current={shift.id}
      />
    </>
  );
}

// The shifts this one would overlap; of several days, each has its own, by name.
function Overlaps({ overlaps, day }: { overlaps: Overlap[]; day?: string }) {
  const { t, f } = useStrings();
  const s = t.schedule;
  if (overlaps.length === 0) return null;
  return (
    <section
      className={styles.overlaps}
      aria-label={
        day === undefined ? s.overlapsHeading : `${s.overlapsHeading}: ${f.weekDay(day)}`
      }
    >
      {day !== undefined && <p className="label">{f.weekDay(day)}</p>}
      {overlaps.map(({ other, start, end }) => (
        <p key={other.id} className="body">
          {heldHours(s.overlap(labelOf(other, f), f.span(start, end)))}
        </p>
      ))}
    </section>
  );
}

// Why the save waits, over its button, where a screen reader hears it change.
function CannotSave() {
  const { t } = useStrings();
  return (
    <p className={`secondary ${controls.note} ${controls.error}`} role="status">
      <ToneIcon tone="problem" />
      {t.schedule.overlapRefused}
    </p>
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

type Edited = {
  // As it was when the panel opened: what is saved is worked out from it.
  shift: WeekShift;
  again?: Again;
  week: Week;
  // Whom a shift nobody has started can be given to: the active workers.
  people: { id: string; name: string }[];
  // Every job, an archived one too: a shift can be put on those that are not, and a started
  // shift's person moved to them.
  jobs: PlannedJob[];
  onClose: Close;
  // A change to a shift nobody has started: the screen draws it at once, sends it and
  // offers Undo (optimistic.ts). This form only says what is wanted, and closes.
  onChange: (change: Change) => void;
};

// One shift, beside its week where the window has the room: another one takes its place in the
// same panel.
export function EditShift({
  keys,
  onChange,
  ...held
}: Edited & { keys: readonly string[] }) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const { shift, again, week, jobs, onClose } = held;
  return (
    <SidePanel
      title={shift.worker.name}
      says={`${shift.worker.name}, ${f.weekDay(shift.workDate)}, ${hoursOf(shift, f)}`}
      sub={
        <>
          {s.shift} · {f.weekDay(shift.workDate)} ·{" "}
          <Link href={`/jobs/${shift.job.id}`}>{s.openJob}</Link>
        </>
      }
      keys={keys}
      returnTo={shift.id}
      refused={again !== undefined}
      onClose={() => onClose(null)}
    >
      {shift.locked ? (
        <Started
          key={shift.id}
          shift={shift}
          week={week}
          jobs={jobs.filter((j) => j.status !== "archived")}
          onClose={onClose}
        />
      ) : (
        <EditForm key={`${shift.id} ${again?.id ?? ""}`} {...held} onChange={onChange} />
      )}
    </SidePanel>
  );
}

function EditForm({ shift, again, week, people, jobs, onClose, onChange }: Edited) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const formId = useId();
  // Opened again on a change that was not made, the focus goes to what stopped it: beside its
  // week a panel leaves the focus on the shift's card.
  const form = useRef<HTMLFormElement>(null);
  const reopened = again !== undefined;
  useEffect(() => {
    if (!reopened) return;
    const frame = requestAnimationFrame(() =>
      (
        form.current?.querySelector<HTMLElement>("[data-autofocus]") ??
        form.current?.querySelector<HTMLElement>("select")
      )?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [reopened]);
  const from = again?.form ?? shift;
  const [workDate, setWorkDate] = useState(from.workDate);
  const [start, setStart] = useState(from.expectedStart);
  const [end, setEnd] = useState(from.expectedEnd);
  // Whom and where the form holds, whole and not by their ids: the lists are read again
  // while it is open, and one that has left them stays chosen. The server says why it cannot
  // be saved.
  const [person, setPerson] = useState<(typeof people)[number]>(from.worker);
  const [job, setJob] = useState<WeekShift["job"]>(from.job);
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
  const where = holding<WeekShift["job"]>(
    jobs.filter((j) => j.status !== "archived"),
    shift.job,
    from.job,
    job,
  );
  // What stands under the job, as the list has it now.
  const facts = jobs.find((j) => j.id === job.id);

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
  // One press, no question: the toast's Undo is the way back (optimistic.ts). Every other
  // removal in the office still asks first. On a phone it is the form's last line.
  const narrow = useNarrow();
  const remove = (
    <button
      type="button"
      className={controls.quiet}
      onClick={() => onChange({ kind: "remove", shift })}
    >
      {s.remove}
    </button>
  );
  return (
    <>
      <form ref={form} id={formId} onSubmit={submit} className={styles.form}>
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
        <div className={styles.job}>
          <Field
            id={`${formId}-job`}
            label={s.jobsite}
            error={theirs("jobId", shift.job.name)}
            hint={(facts ?? job).located ? undefined : <Nowhere />}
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
          {facts !== undefined && <JobFacts job={facts} />}
        </div>
        <div className={`${styles.times} ${styles.when}`}>
          <Field
            id={`${formId}-day`}
            label={s.day}
            error={theirs("workDate", dayText(shift.workDate, week, f))}
            // The weekday, which a date typed or picked does not say; of the shift's own day the
            // line under the title does.
            hint={
              workDate === shift.workDate || workDate < WORK_DAYS.first
                ? undefined
                : f.weekDay(workDate)
            }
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
      </form>
      {narrow && <div className={styles.last}>{remove}</div>}
      <PanelFoot
        over={overlaps.length > 0 ? <CannotSave /> : undefined}
        note={<Note text={note} />}
        end={narrow ? undefined : remove}
      >
        <button
          type="submit"
          form={formId}
          className={controls.primary}
          disabled={overlaps.length > 0}
        >
          {s.save}
        </button>
      </PanelFoot>
      {/* The week of whoever the form now names, by the day it holds, or the shift's own while
          it holds none: an overlap there is seen before saving. */}
      <PersonWeek
        week={week}
        day={isDay(workDate) && isWorkDay(workDate) ? workDate : shift.workDate}
        userId={person.id}
        name={person.name}
        current={shift.id}
      />
    </>
  );
}

export function AddShift({
  week,
  people,
  jobs,
  first,
  keys,
  onClose,
  onAdded,
}: {
  week: Week;
  people: { id: string; name: string }[];
  // The jobsites a shift can be put on.
  jobs: PlannedJob[];
  // The employee and the day the form opens on, when a cell's own button opened it.
  first: { userId?: string; day?: string };
  keys: readonly string[];
  onClose: Close;
  // Every day asked for was added: what to say, what takes the new shifts back as they were
  // made, which the screen offers, and whether the form had been left by then.
  onAdded: (note: string, made: Removal[], late: boolean) => void;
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
  // A change to what was refused: what was said of the days is no longer about it.
  const changed = () => {
    if (refusals.size > 0) setRefusals(new Map());
  };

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
  // A shift the server names, by the week as it was read again after its answer.
  const label = (id: string) => {
    if ([...ids.values()].includes(id)) return s.thisShift;
    const now = queryClient.getQueryData(
      trpc.shift.week.queryKey({ weekStart: week.weekStart }),
    );
    const other = (now ?? week).shifts.find((x) => x.id === id);
    return other === undefined ? s.anotherShift : labelOf(other, f);
  };

  const onScreen = useOnScreen();
  const sayNo = useSayNo();
  const create = useMutation(
    trpc.shift.create.mutationOptions({
      onSuccess: async (answer, { userId, jobId, expectedStart, expectedEnd }) => {
        if (answer.result === "rejected") {
          sayNo(s.addShift, refusalText(s, answer, label, f), setNote);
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
            !onScreen(),
          );
          return;
        }
        // The days that were added are done with; the refused ones stay to be decided.
        const added = new Set(
          answer.days.filter((d) => d.result !== "rejected").map((d) => d.workDate),
        );
        const each = [...refused].map(
          ([day, why]) => `${s.notAdded(f.weekDay(day))} ${why}`,
        );
        sayNo(s.addShift, each.join(" "), () => {
          setDays((current) => current.filter((day) => !added.has(day)));
          setRefusals(refused);
          setNoteTone("saved");
          setNote(count("created") + count("duplicate") === 0 ? null : done);
        });
      },
      onError: (error) => sayNo(s.addShift, writeFailed(t, error), setNote),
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
  // Under the hours it speaks of.
  const offers = filled && userId !== "";
  return (
    <SidePanel
      title={s.addShift}
      sub={f.range(week.days[0] ?? "", week.days.at(-1) ?? "")}
      opensFrom="shift"
      keys={keys}
      onClose={() => onClose(null)}
    >
      <form id={formId} onSubmit={submit} className={styles.form}>
        <Field id={`${formId}-person`} label={s.person}>
          <select
            id={`${formId}-person`}
            className={controls.select}
            required
            value={userId}
            onChange={(e) => {
              changed();
              choose(e.target.value);
            }}
          >
            <option value="">{s.choosePerson}</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id={`${formId}-job`}
          label={s.jobsite}
          hint={
            jobs.find((j) => j.id === jobId)?.located === false ? <Nowhere /> : undefined
          }
        >
          <select
            id={`${formId}-job`}
            className={controls.select}
            required
            // Opened from a person's cell, the person and the day are already said: the
            // jobsite is the one thing left to choose.
            data-autofocus={first.userId !== undefined ? "" : undefined}
            value={jobId}
            onChange={(e) => {
              changed();
              setTyped((was) => ({ ...was, job: true }));
              setJobId(e.target.value);
            }}
          >
            <option value="">{t.chooseJob}</option>
            {jobs.map((j) => (
              // A complete job still takes a shift (a touch-up), and says it is complete;
              // one with no location says that too.
              <option key={j.id} value={j.id}>
                {jobOption(j.name, j.status, t, j.located)}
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
          {/* Each a checkbox, drawn as the day it chooses and named with its whole date. */}
          <div className={styles.chips}>
            {week.days.map((day) => {
              const [weekday, date] = f.weekColumn(day).split(/\s/);
              const chosen = days.includes(day);
              const refused = refusals.has(day);
              return (
                <label key={day} className={`${styles.chip} ${controls.press}`}>
                  <span className="visually-hidden">{f.weekDay(day)}</span>
                  <span aria-hidden="true" className="secondary">
                    {weekday}
                  </span>
                  <span aria-hidden="true" className={styles.date}>
                    <span className="body-strong">{date}</span>
                    {chosen && <ToneIcon tone="done" />}
                  </span>
                  {/* Last, so that it lies over the words. */}
                  <input
                    type="checkbox"
                    aria-invalid={refused || undefined}
                    aria-describedby={refused ? `${formId}-${day}-refused` : undefined}
                    checked={chosen}
                    onChange={(e) => {
                      // A day no longer asked for takes what was said of it along.
                      if (refused)
                        setRefusals(new Map([...refusals].filter(([d]) => d !== day)));
                      setDays((current) =>
                        e.target.checked
                          ? [...current, day]
                          : current.filter((d) => d !== day),
                      );
                    }}
                    onInput={() => {
                      if (fieldError?.field === "days") setFieldError(null);
                    }}
                  />
                </label>
              );
            })}
          </div>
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
          {week.days.map(
            (day) =>
              refusals.has(day) && (
                <p
                  key={day}
                  id={`${formId}-${day}-refused`}
                  className={`body ${controls.error}`}
                  role="alert"
                >
                  <ToneIcon tone="problem" />
                  <span>
                    <strong className="body-strong">{s.notAdded(f.weekDay(day))}</strong>{" "}
                    {refusals.get(day)}
                  </span>
                </p>
              ),
          )}
        </fieldset>
        <div className={styles.times}>
          <Field id={`${formId}-start`} label={s.start}>
            <input
              id={`${formId}-start`}
              className={controls.input}
              type="time"
              required
              aria-describedby={offers ? `${formId}-offered` : undefined}
              value={start}
              onChange={(e) => {
                changed();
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
                changed();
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
        {offers && (
          <p id={`${formId}-offered`} className={`secondary ${styles.offered}`}>
            {s.lastFilled}
          </p>
        )}
        {/* A day just refused has said it already. */}
        {perDay
          .filter(({ day }) => !refusals.has(day))
          .map(({ day, overlaps }) => (
            <Overlaps key={day} day={day} overlaps={overlaps} />
          ))}
      </form>
      <PanelFoot
        over={cannot ? <CannotSave /> : undefined}
        note={<Note text={note} tone={noteTone} />}
      >
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={create.isPending}
          disabled={cannot}
        >
          {days.length === 0 ? s.add : s.addShifts(days.length)}
        </WriteButton>
      </PanelFoot>
      {userId !== "" && (
        <PersonWeek
          week={week}
          day={week.weekStart}
          userId={userId}
          name={people.find((p) => p.id === userId)?.name ?? ""}
        />
      )}
    </SidePanel>
  );
}
