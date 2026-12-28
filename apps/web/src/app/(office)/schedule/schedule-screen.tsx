"use client";

// The Weekly Schedule: one week, Monday to Sunday, of planned shifts only; nothing here
// is hours, a total or a status of work. Every write goes through the drawers
// (shift-dialog.tsx, copy-dialog.tsx), which the server judges (api shifts/).
//
// Another week shows with the press, in the band and in the days' names, and the shifts of the
// week before go with it. Until its own come the rows stand empty under their names, as tall
// as they were, and nothing opens or adds.
//
// Moving, changing or removing a shift nobody has started is drawn at once and sent at
// once (optimistic.ts). Until the answer its card has a dashed edge and takes no press, and
// after a moment a toast says that it is being saved: that it was moved, changed or removed
// is said, with Undo, once the server says yes. A refusal puts the shift back and is said in
// words from the answer's own code; no answer puts it back too, is said as one that may have
// been made, and the week is read again. Either way the panel opens again with what was
// chosen in it. Everything else here waits for the server.
import { addDays, mondayOf } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import controls from "../../controls.module.css";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field } from "../../field";
import { FootBar } from "../../foot-bar";
import { PageHeader } from "../../page-header";
import { useStrings } from "../../i18n";
import { StatusBadge } from "../../status-badge";
import { Toast } from "../../toast";
import { useTRPC } from "../../trpc";
import { useInstant } from "../../now";
import { useCompanyZone } from "../../use-company-zone";
import { useFreshRows } from "../../use-fresh-rows";
import { useHeldRows, useWait, WAIT_MS } from "../../use-wait";
import { useAsked, usePanel, useUrlFilters } from "../../use-url-filters";
import { CopyWeek } from "./copy-dialog";
import styles from "./schedule.module.css";
import {
  byEmployee,
  byJobsite,
  dayText,
  hoursOf,
  nowIn,
  peopleOn,
  refusalText,
  SCHEDULE_FILTERS,
  scheduleOf,
  SHIFT_PANEL,
  undoOfAdd,
  weekFilter,
  type Refusal,
  type Row,
  type View,
  type Week,
  type WeekShift,
} from "./schedule-view";
import {
  attempt,
  inverse,
  removalOf,
  reopened,
  said,
  updateOf,
  type Change,
  type Outcome,
  type Removal,
  type WeekCache,
} from "./optimistic";
import { AddShift, EditShift, type Again } from "./shift-dialog";

// The shift as its panel was opened on it: what its form asks is worked out from this copy,
// whatever the week behind it reads meanwhile. `again` is a change that was not made.
type Editing = { shift: WeekShift; again?: Again };

function ShiftCard({
  shift,
  view,
  saving,
  chosen,
  onOpen,
}: {
  shift: WeekShift;
  view: View;
  // Drawn as it was just made, before the server's answer.
  saving: boolean;
  // Its panel is open: the card is drawn as the one chosen, as a pressed filter is.
  chosen: boolean;
  onOpen: () => void;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  return (
    <button
      type="button"
      className={`${styles.card} ${controls.press}`}
      data-shift={shift.id}
      data-row={shift.id}
      aria-current={chosen || undefined}
      // Not `disabled`, which would drop the focus that its panel gives back to it.
      aria-busy={saving || undefined}
      aria-disabled={saving || undefined}
      onClick={() => {
        if (!saving) onOpen();
      }}
    >
      {/* Its name is what it shows, then whose shift and which day. */}
      <span className={`compact ${styles.cardName}`}>
        {view === "employee" ? shift.job.name : shift.worker.name}
      </span>
      <span className={`secondary ${styles.hours}`}>{hoursOf(shift, f)}</span>
      <span className="visually-hidden">
        {`, ${view === "employee" ? shift.worker.name : shift.job.name}, ${f.weekDay(shift.workDate)}`}
      </span>
      {shift.locked && <StatusBadge tone="active" label={s.locked} />}
      {/* By person, the row's head says it. */}
      {view === "jobsite" && !shift.worker.active && (
        <StatusBadge tone="neutral" label={t.deactivated} />
      )}
      {/* A jobsite with no location: the clock cannot find it. */}
      {!shift.job.located && <StatusBadge tone="attention" label={t.noLocation} />}
    </button>
  );
}

// How many placeholder rows stand for a first load.
const PLACES = 6;

function Grid({
  days,
  rows,
  view,
  selected,
  today: todayDay,
  awaits,
  saving,
  editing,
  onOpen,
  onAdd,
}: {
  days: readonly string[];
  // None on a first load, whose rows are on their way too.
  rows: Row[] | undefined;
  view: View;
  // The shift whose panel is open, when one is.
  editing: string | undefined;
  // The one day shown when narrow.
  selected: string;
  // Today on the company's clock: its column's head says so.
  today: string;
  // The week asked for, while its shifts are on their way: the rows stand empty.
  awaits: string | undefined;
  // The shifts whose change has no answer yet.
  saving: ReadonlySet<string>;
  onOpen: (shift: WeekShift) => void;
  onAdd: (userId: string, day: string) => void;
}) {
  const { t, f } = useStrings();
  const s = t.schedule;
  // A shift the person just added, or brought back by Undo, fades in; another week's shifts
  // come in all together (use-wait.ts).
  const grid = useRef<HTMLTableElement>(null);
  const first = rows === undefined;
  useFreshRows(
    grid,
    first || awaits !== undefined
      ? null
      : rows.flatMap((row) => [...row.days.values()].flat().map((x) => x.id)),
  );
  useHeldRows(grid, !first && awaits !== undefined);
  useWait(grid, first ? "rows" : awaits === undefined ? null : "cells", awaits);
  const bar = (
    <span key={awaits} className={styles.awaited} aria-hidden="true">
      <span data-bar />
    </span>
  );
  const dayCell = (day: string) => ({
    "data-day": "",
    "data-selected": day === selected ? "" : undefined,
  });
  return (
    // `data-keys`: the keys move through the grid's cards and cells (keyboard-rows.tsx).
    <table
      ref={grid}
      className={styles.grid}
      data-keys
      aria-busy={(!first && awaits !== undefined) || undefined}
      // Names over no rows are nothing to read yet: one word says so (ScheduleScreen).
      aria-hidden={first || undefined}
    >
      <thead>
        <tr>
          <th scope="col" className="label">
            {view === "employee" ? s.person : s.jobsite}
          </th>
          {days.map((day) => (
            <th
              key={day}
              scope="col"
              className="label"
              {...dayCell(day)}
              // A grid's column is "Mon 16": the range above says the month.
            >
              {f.weekColumn(day)}
              {/* Today's column says so in a word: every cell's add is the same control. */}
              {day === todayDay && (
                <span className={styles.todayWord}>{t.nav.today}</span>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {first &&
          Array.from({ length: PLACES }, (_, i) => (
            <tr key={i}>
              <th scope="row">{bar}</th>
              {days.map((day) => (
                <td key={day} {...dayCell(day)}>
                  {bar}
                </td>
              ))}
            </tr>
          ))}
        {rows?.map((row) => (
          <tr key={row.id}>
            <th scope="row" className="body-strong">
              {row.name}
              {/* No add on a deactivated person's or an admin's row: the badge says why. */}
              {view === "employee" && row.active === false && (
                <>
                  {" "}
                  <StatusBadge
                    tone="neutral"
                    label={row.admin === true ? t.roles.admin : t.deactivated}
                  />
                </>
              )}
            </th>
            {days.map((day) => {
              const shifts = row.days.get(day) ?? [];
              if (awaits !== undefined)
                return (
                  <td key={day} {...dayCell(day)}>
                    {bar}
                  </td>
                );
              return (
                <td key={day} {...dayCell(day)}>
                  {view === "jobsite" && shifts.length > 0 && (
                    <p className={`secondary ${styles.count}`}>
                      {s.people(peopleOn(row, day))}
                    </p>
                  )}
                  {shifts.map((shift) => (
                    <ShiftCard
                      key={shift.id}
                      shift={shift}
                      view={view}
                      saving={saving.has(shift.id)}
                      chosen={shift.id === editing}
                      onOpen={() => onOpen(shift)}
                    />
                  ))}
                  {view === "employee" && row.active !== false && (
                    <button
                      type="button"
                      className={`${styles.addCell} ${controls.press}`}
                      aria-label={s.addShiftFor(row.name, f.weekDay(day))}
                      onClick={() => onAdd(row.id, day)}
                    >
                      +
                    </button>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Whether the focus is still where closing a shift's panel left it: on the page, on its
// heading or on that shift's card, with no key and no pointer used since. Watched from the
// call until it is asked, once.
function watchFocus(shiftId: string): () => boolean {
  let used = false;
  const use = (e: Event) => {
    // The key that pressed Save, still held, is no other.
    if (!(e instanceof KeyboardEvent && e.repeat)) used = true;
  };
  const kinds = ["keydown", "pointerdown"] as const;
  for (const kind of kinds) document.addEventListener(kind, use, true);
  return () => {
    for (const kind of kinds) document.removeEventListener(kind, use, true);
    const at = document.activeElement;
    return (
      !used &&
      (at === null ||
        at === document.body ||
        at.matches(`main h1, [data-shift="${CSS.escape(shiftId)}"]`))
    );
  };
}

export function ScheduleScreen({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  const s = t.schedule;
  const trpc = useTRPC();
  // The week, the day shown when narrow, the view and the person live in the address.
  const [filters, setFilters] = useUrlFilters(SCHEDULE_FILTERS);
  // Its panels: Add shift, by its buttons, a day's own (`who` and `day`) and the command
  // menu's New shift; Copy last week; and a shift's, by its id.
  const adding = useAsked("shift");
  const copying = useAsked("copy");
  const chosen = usePanel(SHIFT_PANEL);
  // Add shift says in the address whom and which day it is for, by the names the grid's own
  // filters have there: while it stands, the grid stays by the filters it was opened over.
  const adds = adding.open || adding.address.do === "shift";
  const [behind, setBehind] = useState({
    who: adds ? "" : filters.who,
    day: filters.day,
  });
  if (!adds && (behind.who !== filters.who || behind.day !== filters.day))
    setBehind({ who: filters.who, day: filters.day });
  // Today's calendar day, where the screen opens (no rule reads it), and the instant
  // today's column is found by: the request's, on the company's day, while the page is the
  // server's and at its first render in the browser, then the browser's own (now.tsx).
  const instant = useInstant();
  const zone = useCompanyZone();
  const today = () => instant.day;
  const { weekStart, selected, view, only } = scheduleOf(
    adds ? { ...filters, ...behind } : filters,
    today(),
  );

  const listed = useQuery(trpc.people.list.queryOptions());
  const jobs = useQuery(trpc.job.list.queryOptions());
  const week = useQuery(
    trpc.shift.week.queryOptions(
      { weekStart },
      // The week before lends its rows' names while the next one loads.
      { placeholderData: (previous) => previous },
    ),
  );
  const queryClient = useQueryClient();
  // Held from the first draw that has the week the address names, until it is closed.
  const [held, setHeld] = useState<Editing | null>(null);
  const wanted = chosen.values.shift;
  const editing = held?.shift.id === wanted ? held : undefined;
  // The shifts whose change has no answer yet: none of them opens.
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  if (wanted === "" && held !== null) setHeld(null);
  else if (
    wanted !== "" &&
    editing === undefined &&
    !week.isPlaceholderData &&
    !saving.has(wanted)
  ) {
    const shift = week.data?.shifts.find((x) => x.id === wanted);
    if (shift !== undefined) setHeld({ shift });
  }
  // The week before the one shown, read once that one stands: Add shift offers a person's
  // last job and hours from both (shift-dialog.tsx), and early in a week the last ones are
  // there. Never waited for, and a failure is only an offer not made.
  const before =
    week.isSuccess && !week.isPlaceholderData ? addDays(weekStart, -7) : null;
  useEffect(() => {
    if (before === null) return;
    void queryClient.prefetchQuery(trpc.shift.week.queryOptions({ weekStart: before }));
  }, [before, queryClient, trpc]);
  const update = useMutation(trpc.shift.update.mutationOptions());
  const remove = useMutation(trpc.shift.remove.mutationOptions());
  const create = useMutation(trpc.shift.create.mutationOptions());
  // What a change came to: its Undo, or why it was refused; or that it is being saved.
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    // None once the undo has its answer: the toast then says what came of it.
    undo?: () => void;
    // A change that was not made, or got no answer: its panel, as it was sent.
    again?: () => void;
    // No answer yet: to the change, or to its Undo, pressed.
    busy?: boolean;
    // Nobody has moved the focus since the change was sent: its button takes it.
    takes?: boolean;
    // The change or its undo was refused: said where the toast was, until closed.
    refused?: boolean;
  } | null>(null);
  const toasts = useRef(0);
  const dismiss = useCallback(() => setToast(null), []);

  // One change, sent: every answer in one shape, a refusal carrying the server's code.
  type Sent = { result: string } & Partial<Refusal>;
  const send = async (change: Change): Promise<Sent> => {
    if (change.kind === "update") return update.mutateAsync(updateOf(change));
    if (change.kind === "remove") return remove.mutateAsync(removalOf(change.shift));
    // Planned again under its own id: the same shift, not a new one.
    const { shift } = change;
    const answer = await create.mutateAsync({
      userId: shift.worker.id,
      jobId: shift.job.id,
      expectedStart: shift.expectedStart,
      expectedEnd: shift.expectedEnd,
      days: [{ id: shift.id, workDate: shift.workDate }],
    });
    if (answer.result === "rejected") return answer;
    const day = answer.days[0];
    return day === undefined || day.result === "rejected"
      ? { ...day, result: "rejected" }
      : { result: day.result };
  };
  // The change drawn and sent, its shift marked until the answer.
  const sending = async (cache: WeekCache, one: Change) => {
    setSaving((ids) => new Set(ids).add(one.shift.id));
    try {
      return await attempt(cache, one, () => send(one));
    } finally {
      setSaving((ids) => new Set([...ids].filter((id) => id !== one.shift.id)));
    }
  };
  const change = (asked: Change, shown: Week) => {
    const key = trpc.shift.week.queryKey({ weekStart });
    const cache: WeekCache = {
      read: () => queryClient.getQueryData(key),
      write: (next) => queryClient.setQueryData(key, next),
      hold: () => queryClient.cancelQueries({ queryKey: key }),
      refresh: () => queryClient.invalidateQueries(trpc.shift.pathFilter()),
    };
    const label = (id: string) => {
      if (id === asked.shift.id) return s.thisShift;
      const shift = shown.shifts.find((x) => x.id === id);
      return shift === undefined
        ? s.anotherShift
        : `${shift.job.name} ${hoursOf(shift, f)}`;
    };
    // Why it was not made, or that nobody can tell: no answer is not a no.
    const noteOf = (result: Outcome<Sent>, no: (why: string) => string) =>
      result.outcome === "refused"
        ? no(refusalText(s, result.answer as Refusal, label, f))
        : s.unknownOutcome;
    // The shift once the change is made, as the week now draws it.
    const now = shown.shifts.find((x) => x.id === asked.shift.id) ?? asked.shift;
    const after = asked.kind === "update" ? { ...now, ...asked.to } : now;
    const name = after.worker.name;
    const what = said(asked);
    const id = (toasts.current += 1);
    chosen.close();
    setToast(null);
    const untouched = watchFocus(asked.shift.id);
    const late = setTimeout(
      () =>
        setToast((now) =>
          now === null || now.id < id ? { id, text: s.saving, busy: true } : now,
        ),
      WAIT_MS,
    );
    // The toast stays, busy, until the undo's answer, and then says it where it was. One
    // that got no answer is offered again: undone twice is undone once.
    const undo = () => {
      setToast((now) => (now?.id === id ? { ...now, busy: true } : now));
      const back = inverse(asked);
      void sending(cache, back).then((undone) => {
        if (undone.outcome === "done") {
          setToast({ id, text: s.undoneChange });
          // The focus on the shift that came back.
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLElement>(`[data-shift="${asked.shift.id}"]`)
              ?.focus(),
          );
        } else {
          const text = noteOf(undone, s.notUndone);
          const again = undone.outcome === "failed" ? undo : undefined;
          setToast({ id, text, refused: true, undo: again });
        }
      });
    };
    const made =
      asked.kind === "update"
        ? what === "moved"
          ? s.did.moved(name, dayText(after.workDate, shown, f))
          : s.did.changed(name, hoursOf(after, f))
        : s.did.removed(name, f.weekDay(after.workDate));
    void sending(cache, asked).then((first) => {
      clearTimeout(late);
      const takes = untouched();
      if (first.outcome === "done") {
        // What a later change came to is not talked over.
        setToast((now) =>
          now === null || now.id <= id ? { id, text: made, undo, takes } : now,
        );
        return;
      }
      // The shift is already back as it was; why is said where its toast was, and stays until
      // closed. The panel opens again with what was chosen in it, over the shift as it was
      // last read: in the answer, else in the week. A shift removed elsewhere has nothing to
      // open: saved again, it would only be answered the same.
      const refusal = first.outcome === "refused" ? (first.answer as Refusal) : null;
      const answered = refusal?.code === "stale" ? refusal.stored : undefined;
      const gone = refusal?.code === "stale" && answered === undefined;
      const note = noteOf(first, s.notDone);
      const again = () => {
        const { shift, ...rest } = reopened(
          asked,
          answered ?? cache.read()?.shifts.find((x) => x.id === asked.shift.id),
        );
        dismiss();
        // Its card is what the panel gives the focus back to.
        document.querySelector<HTMLElement>(`[data-shift="${shift.id}"]`)?.focus();
        setHeld({ shift, again: { id, note, ...rest } });
        chosen.show({ shift: shift.id });
      };
      setToast({ id, text: note, refused: true, again: gone ? undefined : again, takes });
    });
  };

  // Another week's shifts are on their way: nothing opens or adds, from the header either.
  const stale = week.isPlaceholderData;
  const first = listed.isPending || jobs.isPending || week.isPending;
  // A refresh that fails keeps the rows (and an open drawer) under one line; only a read
  // with nothing to show, or a refused session, replaces the screen.
  const failed = blocking([listed, jobs, week]);
  const unread =
    !first &&
    (failed !== undefined ||
      listed.data === undefined ||
      jobs.data === undefined ||
      week.data === undefined);
  const none = !first && !unread && !stale && week.data?.shifts.length === 0;

  const show = (monday: string) => {
    setFilters({ week: weekFilter(monday, today()), day: "" });
  };
  // A drawer closed: what it did is said in the toast, as every other edit of the week
  // is, so nothing opens a line above the grid and pushes it down.
  const closed = (panel: { close: () => void }) => (result: string | null) => {
    panel.close();
    if (result !== null) setToast({ id: (toasts.current += 1), text: result });
  };
  // Shifts added: said in the toast with Undo, as a change or a removal is. Undo removes
  // exactly the shifts this add made, as it made them; when one stays, why is said where the
  // toast was (someone has clocked in on it since, or changed it), until closed.
  const added = (text: string, made: Removal[]) => {
    adding.close();
    const id = (toasts.current += 1);
    const refresh = () => queryClient.invalidateQueries(trpc.shift.pathFilter());
    const undo = () => {
      setToast((now) => (now?.id === id ? { ...now, busy: true } : now));
      void Promise.allSettled(made.map((shift) => remove.mutateAsync(shift))).then(
        async (answers) => {
          await refresh();
          const { outcome, text } = undoOfAdd(answers, s, () => s.thisShift, f);
          setToast({
            id,
            text,
            refused: outcome !== "done",
            undo: outcome === "failed" ? undo : undefined,
          });
        },
      );
    };
    setToast({ id, text, undo: made.length === 0 ? undefined : undo });
  };

  const header = (
    <PageHeader
      title={s.title}
      lead={s.explain}
      // The band's fact, as Today's count and Hours' total are: the week asked for. It needs
      // the address alone, so it stands while the week is still on its way.
      fact={{
        label: s.week,
        value: s.weekOf(f.day(weekStart), f.day(addDays(weekStart, 6))),
        live: true,
        words: true,
        awaited: first || stale,
      }}
      beside={
        <div className={controls.presets}>
          <button
            type="button"
            className={controls.secondary}
            aria-label={s.previousWeek}
            onClick={() => show(addDays(weekStart, -7))}
          >
            {s.previous}
          </button>
          <button
            type="button"
            className={controls.secondary}
            disabled={weekStart === mondayOf(today())}
            onClick={() => show(mondayOf(today()))}
          >
            {s.thisWeek}
          </button>
          <button
            type="button"
            className={controls.secondary}
            aria-label={s.nextWeek}
            onClick={() => show(addDays(weekStart, 7))}
          >
            {s.next}
          </button>
        </div>
      }
      actions={
        // They stand in every week, an empty one too, and while a first read is on its
        // way: pressed then, a drawer opens as soon as it can. A week that could not be
        // read keeps their room, unseen and out of reach.
        <div
          className={`${styles.barActions} ${unread ? controls.held : ""}`}
          aria-hidden={unread || undefined}
          inert={unread}
        >
          <button
            type="button"
            className={controls.secondary}
            data-opens="copy"
            disabled={stale}
            onClick={() => copying.show()}
          >
            {s.copyLastWeek}
          </button>
          <FootBar>
            <button
              type="button"
              className={controls.primary}
              data-opens="shift"
              inert={unread}
              disabled={stale}
              onClick={() => adding.show()}
            >
              {s.addShift}
            </button>
          </FootBar>
        </div>
      }
    />
  );
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  // The head under the band: the week's dates, View and Show, and, narrow, the day's tabs.
  // It needs the address alone, so it is drawn while the week is still on its way too, and
  // the table does not drop when the week comes.
  const head = (choices: readonly { id: string; name: string }[], who: string) => (
    <div className={styles.bar}>
      <div className={styles.choices}>
        {/* The pressed pair every filter group is (controls.module.css, .presets). */}
        <div className={styles.view}>
          <span className={`label ${controls.caption}`} id="schedule-view">
            {s.view}
          </span>
          <div
            className={`${controls.presets} ${styles.viewPair}`}
            role="group"
            aria-labelledby="schedule-view"
          >
            {(["employee", "jobsite"] as const).map((v) => (
              <button
                key={v}
                type="button"
                className={controls.secondary}
                data-word={v === "employee" ? s.byPerson : s.byJobsite}
                aria-pressed={view === v}
                onClick={() => setFilters({ view: v })}
              >
                {v === "employee" ? s.byPerson : s.byJobsite}
              </button>
            ))}
          </div>
        </div>
        {view === "employee" && (
          <Field id="schedule-only" label={s.showPerson}>
            <select
              id="schedule-only"
              className={`${controls.select} ${styles.only}`}
              value={who}
              onChange={(e) => setFilters({ who: e.target.value })}
            >
              <option value="">{s.everyone}</option>
              {choices.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {/* Narrow only: the day the grid shows. */}
      <div className={styles.dayTabs} role="group" aria-label={s.day}>
        {days.map((day) => (
          <button
            key={day}
            type="button"
            className={`${styles.dayTab} ${controls.pressed}`}
            aria-pressed={day === selected}
            onClick={() => setFilters({ day })}
          >
            {f.weekColumn(day)}
          </button>
        ))}
      </div>
    </div>
  );
  if (unread) {
    return (
      <>
        {header}
        <Failure
          error={failed?.error}
          signInHref={signInHref}
          onRetry={() => void failed?.refetch()}
        />
      </>
    );
  }

  // The week drawn: the one asked for, with no shift in it until its own have come. None on a
  // first load.
  const drawn: Week | undefined =
    first || week.data === undefined
      ? undefined
      : stale
        ? { ...week.data, weekStart, days, shifts: [] }
        : week.data;
  const people = (listed.data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    active: p.deactivatedAt === null,
    role: p.role,
  }));
  // Active workers alone: an admin is never scheduled.
  const workers = people.filter((p) => p.active && p.role === "worker");
  // The rows' names are the week before's until then.
  const named = drawn === undefined ? [] : (week.data?.shifts ?? []);
  const all =
    drawn === undefined
      ? []
      : view === "employee"
        ? byEmployee(named, people)
        : byJobsite(named);
  // A person the address names but the week does not list is no filter: the Show choice
  // would say everyone while every row was hidden.
  const person = all.some((row) => row.id === only) ? only : "";
  const rows =
    view === "employee" && person !== "" ? all.filter((row) => row.id === person) : all;
  // Someone has clocked in on it while its panel is open: shown as it is now, since what
  // the form asks can no longer be done.
  const started = drawn?.shifts.find(
    (shift) => shift.id === editing?.shift.id && shift.locked,
  );
  // Offered while no panel is open: it would close the one that is, with what it holds.
  const again =
    adding.open || copying.open || editing !== undefined ? undefined : toast?.again;
  // Its rows are places until it can name them: on a first load, and where the week before
  // had none to lend.
  const placeholder = drawn === undefined || (stale && rows.length === 0);
  const offered = (jobs.data ?? [])
    .filter((j) => j.status !== "archived")
    .map((j) => ({ ...j, located: j.location !== null }));
  return (
    <>
      {header}
      <RefreshFailed reads={[listed, jobs, week]} />
      {head(all, person)}
      {!placeholder && rows.length === 0 ? null : (
        <Grid
          days={drawn?.days ?? days}
          rows={placeholder ? undefined : rows}
          view={view}
          selected={selected}
          today={nowIn(week.data?.timezone ?? zone, new Date(instant.at)).day}
          awaits={stale ? weekStart : undefined}
          saving={saving}
          editing={editing?.shift.id}
          onOpen={(shift) => chosen.show({ shift: shift.id })}
          onAdd={(who, day) => adding.show({ who, day })}
        />
      )}
      {/* A week with no shift says so under its grid, which its answer does not move. */}
      {none && <p className={`body ${styles.none}`}>{s.noShifts}</p>}
      {placeholder && (
        <span className="visually-hidden" role="status" aria-label={t.loadingRows} />
      )}
      {adding.open && drawn !== undefined && (
        <AddShift
          key={`${adding.values.who} ${adding.values.day}`}
          week={drawn}
          people={workers}
          jobs={offered}
          // Only whom and which day the form can offer: an address may name any.
          first={{
            userId: workers.find((p) => p.id === adding.values.who)?.id,
            day: drawn.days.find((day) => day === adding.values.day),
          }}
          keys={adding.keys}
          onClose={closed(adding)}
          onAdded={added}
        />
      )}
      {editing !== undefined && drawn !== undefined && (
        <EditShift
          key={`${editing.shift.id} ${editing.again?.id ?? ""}`}
          shift={started ?? editing.shift}
          again={editing.again}
          week={drawn}
          people={workers}
          jobs={offered}
          keys={chosen.keys}
          onClose={closed(chosen)}
          onChange={(asked) => change(asked, drawn)}
        />
      )}
      {toast !== null && (
        <Toast
          key={toast.id}
          text={toast.text}
          action={
            again !== undefined
              ? s.openAgain
              : toast.undo !== undefined
                ? s.undo
                : undefined
          }
          onAction={again ?? toast.undo}
          busy={toast.busy}
          takes={toast.takes}
          stays={toast.refused}
          onDone={dismiss}
        />
      )}
      {copying.open && drawn !== undefined && (
        <CopyWeek
          week={drawn}
          signInHref={signInHref}
          keys={copying.keys}
          onClose={closed(copying)}
        />
      )}
    </>
  );
}
