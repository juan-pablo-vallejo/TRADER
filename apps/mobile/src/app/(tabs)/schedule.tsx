// Schedule, admins only: the crew's week a day at a time, as the office's Schedule keeps it.
// A shift nobody has started is edited (its person, its job, its day and its hours, as the
// office's is) or removed with no question; a started one can only end early. Undo
// sends the opposite change, the removed shift planned again under its own id
// (admin/schedule.ts, restoreOf). A shift goes to any week: the arrows over its sheet's seven
// days take the day chosen with them. The week is a kept read (admin/kept.ts), and so is who
// is late today, the answer Today and Crew show. Every write is the office's own procedure,
// made with a connection; the server's refusal is said in the sheet from its own code, and a
// write with no answer is said as one that may have been made. A save over what somebody else
// changed since the sheet opened stops: the sheet stays, with what was chosen and, at each
// field both changed, what is stored now. A form whose sign-in ended opens again once its
// admin is back (admin/left-form.ts).
import {
  addDays,
  compareNames,
  editedShift,
  mondayOf,
  planOf,
  type ShiftPlan,
  wallClock,
} from "@trader/api/contract";
import { Redirect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { greyedWhy, READS } from "../../admin/kept";
import { useAdminApi, useKept, useWrote } from "../../admin/kept-provider";
import {
  carriedOn,
  editOf,
  editProblem,
  endEarlyOffered,
  endEarlyProblem,
  removalOf,
  restoreOf,
  seenRefusal,
  type SeenRefusal,
  sheetShift,
  shiftsOn,
  steppedEnd,
  type Stored,
  storedNow,
  stripColumns,
  stripGap,
  weekDays,
  writeRefusal,
  type Week,
  type WeekShift,
} from "../../admin/schedule";
import { type LeftAdd, leftForm, type LeftShift } from "../../admin/left-form";
import { announce, felt } from "../../feedback";
import { dayName, dayParts, daySpan, DOT, NBSP, parted, wallTime } from "../../format";
import { useStrings } from "../../i18n";
import { createMinter } from "../../ids";
import { useLayout } from "../../layout";
import { changed } from "../../sheet-rules";
import { CYCLE_MS } from "../../sync/clock";
import { lateShifts, noVerdict, offeredEnd, schedulable } from "../../sync/crew";
import { useSync } from "../../sync/provider";
import { border, color, icon, size, space } from "../../theme";
import { AddShiftForm } from "../../ui/add-shift";
import { AdminBand, AdminFact, AdminHead } from "../../ui/admin-band";
import { Choice, Choices, Pill, PickRow, TimeStepper } from "../../ui/choice";
import { Button, Labelled, Page, Screen, text } from "../../ui/controls";
import { Icon } from "../../ui/icon";
import { Notice } from "../../ui/notice";
import { PersonRow, statusBadge } from "../../ui/person-row";
import { Press } from "../../ui/press";
import { Card, Row } from "../../ui/rows";
import { Sheet, SheetAct, SheetPage } from "../../ui/sheet";
import { useSignInAct } from "../../ui/sign-in-act";
import { StillCard } from "../../ui/still";
import { Text } from "../../ui/text";
import { Toast, type ToastState } from "../../ui/toast";
import * as Crypto from "expo-crypto";

const mint = createMinter((count) => Crypto.getRandomBytes(count));

// A shift somebody has clocked in on, and one of a person who can no longer sign in.
const STARTED = { ink: color.activeInk, tint: color.activeTint, name: "time" } as const;
const DEACTIVATED = {
  ink: color.neutralInk,
  tint: color.neutralTint,
  name: "ellipse-outline",
} as const;

type Field = keyof ShiftPlan;
type Open =
  | null
  // `back`: what the form held as its sign-in ended (admin/left-form.ts).
  | { kind: "add"; back?: LeftAdd }
  // The shift as the sheet was opened on it, the fields somebody else changed too, and where
  // "End early at" started.
  | { kind: "shift"; shift: WeekShift; conflicts: Field[]; endAt: string };
type Problem = SeenRefusal | "unknown" | "not_after_start";

export default function Schedule() {
  const { t, language } = useStrings();
  const s = t.schedule;
  const huge = useLayout().text === "huge";
  const { snapshot, refused, online, heard } = useSync();
  const api = useAdminApi();
  const wrote = useWrote();
  const admin = snapshot?.data.me.role === "admin";

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const zone = snapshot?.data.company.timezone ?? "UTC";
  const wall = wallClock(new Date(now), zone);
  const today = wall.day;
  const thisWeek = mondayOf(today);

  // Where the admin is: kept while the tab is mounted, so a tab change comes back to it.
  const [asked, setAsked] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const weekStart = asked ?? thisWeek;
  const days = weekDays(weekStart);
  const day =
    picked !== null && days.includes(picked)
      ? picked
      : days.includes(today)
        ? today
        : weekStart;

  const kept = useKept<Week>(
    admin ? READS.week(weekStart) : null,
    (a) => a.shift.week.query({ weekStart }),
    { every: CYCLE_MS },
  );
  const week = kept.value;
  // Who is late today, from the answer Today and Crew read, so all three say the same.
  const crew = useKept(admin ? READS.today : null, (a) => a.overview.today.query(), {
    every: CYCLE_MS,
  });
  // Whom a shift can be given to: the active workers, from the kept people.
  const listed = useKept(admin ? READS.people : null, (a) => a.people.list.query());

  const [open, setOpen] = useState<Open>(null);
  const [workDate, setWorkDate] = useState(day);
  const [start, setStart] = useState("07:00");
  const [end, setEnd] = useState("15:30");
  const [userId, setUserId] = useState("");
  const [jobId, setJobId] = useState("");
  const [endAt, setEndAt] = useState("15:30");
  // Why what the open sheet asked for was not done: said until something in the sheet is
  // changed, or it is sent again.
  const [problem, setProblem] = useState<string | null>(null);
  // Whatever is changed since: it was tried, and the last try got no answer, so it may have
  // been made.
  const [tried, setTried] = useState(false);
  const [unsure, setUnsure] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toasts = useRef(0);
  // The toast as it stands when what it waits for is read.
  const shown = useRef(toast);
  shown.current = toast;
  const dismiss = useCallback(() => setToast(null), []);

  // What this tab's form held as its sign-in ended, once its admin is back: on its own day.
  const me = snapshot?.data.me.id;
  useEffect(() => {
    const left = me === undefined ? null : leftForm.take(me, "/schedule");
    if (left?.form !== "add" && left?.form !== "shift") return;
    const on = left.form === "add" ? left.day : left.shift.workDate;
    setAsked(mondayOf(on));
    setPicked(on);
    if (left.form === "add") return setOpen({ kind: "add", back: left });
    const { shift, conflicts, plan, endAt: at, from } = left;
    fillIn(plan);
    setEndAt(at);
    setOpen({ kind: "shift", shift, conflicts, endAt: from });
  }, [me]);
  const fillIn = (plan: ShiftPlan) => {
    setWorkDate(plan.workDate);
    setStart(plan.expectedStart);
    setEnd(plan.expectedEnd);
    setUserId(plan.userId);
    setJobId(plan.jobId);
  };
  const form: ShiftPlan = {
    userId,
    jobId,
    workDate,
    expectedStart: start,
    expectedEnd: end,
  };
  const ended = useSignInAct("/schedule", (): LeftShift | null =>
    open?.kind !== "shift"
      ? null
      : {
          form: "shift",
          shift: open.shift,
          conflicts: open.conflicts,
          plan: form,
          endAt,
          from: open.endAt,
        },
  );

  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const openJobs = (snapshot?.data.jobs ?? [])
    .filter((j) => j.status === "open")
    .sort((a, b) => compareNames(a.name, b.name));
  // The shift's own person and job stay in their lists whatever has become of them since:
  // keeping them is always allowed (api shifts/write.ts).
  const workers = schedulable(listed.value ?? []);
  const whom = (x: WeekShift) =>
    workers.some((p) => p.id === x.worker.id) ? workers : [x.worker, ...workers];
  const where = (x: WeekShift) =>
    openJobs.some((j) => j.id === x.job.id) ? openJobs : [x.job, ...openJobs];
  const rows = week === null ? [] : shiftsOn(week, day);
  // Null while the week has not been read: no number is drawn or spoken then.
  const count = (d: string) =>
    week === null ? null : week.shifts.filter((x) => x.workDate === d).length;
  const late = lateShifts(crew.value, wall);
  const hours = (x: { expectedStart: string; expectedEnd: string }) =>
    t.today.shiftHours(
      wallTime(x.expectedStart, language),
      wallTime(x.expectedEnd, language),
    );
  const opened = open?.kind === "shift" ? sheetShift(open.shift, week) : null;
  // What a shift is stored as, field by field, under the sheet's own labels.
  const stored = (x: WeekShift): Record<Field, { label: string; value: string }> => ({
    userId: { label: t.crew.form.who, value: x.worker.name },
    jobId: { label: t.crew.form.job, value: x.job.name },
    workDate: { label: s.day, value: dayName(x.workDate, language) },
    expectedStart: {
      label: t.crew.form.start,
      value: wallTime(x.expectedStart, language),
    },
    expectedEnd: { label: t.crew.form.end, value: wallTime(x.expectedEnd, language) },
  });

  const untried = () => {
    setProblem(null);
    setTried(false);
    setUnsure(false);
  };
  const close = () => {
    setOpen(null);
    untried();
  };
  // A field of the open sheet, changed by hand.
  const change =
    <T,>(set: (to: T) => void) =>
    (to: T) => {
      set(to);
      setProblem(null);
    };
  const problemText = (p: Problem) =>
    p === "not_after_start"
      ? s.notAfterStart
      : p === "sign_in"
        ? `${t.crew.refusal.sign_in} ${t.sheet.kept}`
        : t.crew.refusal[p];
  const stop = (why: string) => {
    setProblem(why);
    setTried(true);
    felt("error");
    announce(why);
  };
  // What a try came to. A refused sign-in tells nothing of the one before it.
  const refuse = (p: Problem) => {
    stop(problemText(p));
    if (p !== "sign_in") setUnsure(p === "unknown");
  };
  // No answer came: it may have been made, so the week is read again. A refused sign-in
  // wrote nothing, and says so instead.
  const unanswered = (error: unknown, write: "edit" | "remove" | "endEarly") => {
    void wrote(write);
    refuse(noVerdict(error, "unknown"));
  };
  // A verdict the server gave: seen in the toast, felt and said. Nothing written (no
  // change to send) is seen and said, and not felt: the success haptic is a write's.
  const say = (next: Omit<ToastState, "id">, verdict: "success" | null) => {
    const id = (toasts.current += 1);
    setToast({ id, ...next });
    if (verdict !== null) felt(verdict);
    announce(next.text);
    return id;
  };
  // Undo: the opposite write, its outcome said where the toast was. With no answer it may
  // have been undone, and is offered again: undone twice is undone once.
  const undoing = (
    id: number,
    back: () => Promise<Parameters<typeof seenRefusal>[0]>,
    done: string,
    write: "add" | "edit" | "remove",
  ) => {
    const undo = () => {
      setToast((was) => (was?.id === id ? { ...was, busy: true } : was));
      void heard(back())
        .then((answer) => seenRefusal(answer))
        .catch((error: unknown) => noVerdict(error, "unknown"))
        .then((refusal) => {
          // Said where its toast was, unless a newer one has taken its place.
          const put = (next: ToastState) =>
            setToast((was) => (was?.id === id ? next : was));
          // Not done, the week this phone has read may not be the newest either.
          void wrote(write);
          if (refusal === null) {
            put({ id, text: done });
            felt("success");
            announce(done);
            return;
          }
          const lost = refusal === "unknown";
          const why = t.crew.refusal[refusal];
          const text = lost ? why : s.notUndone(why);
          put({ id, text, undo: lost ? undo : undefined, stays: true, flag: lost });
          felt("error");
          announce(text);
        });
    };
    return undo;
  };

  const openShift = (x: WeekShift, chosen = planOf(x), conflicts: Field[] = []) => {
    fillIn(chosen);
    const offered = endEarlyOffered(x, wall);
    setEndAt(offered);
    untried();
    setOpen({ kind: "shift", shift: x, conflicts, endAt: offered });
  };
  // Stopped: somebody else changed the shift since the sheet opened, or removed it (nothing
  // is stored). The sheet stays, over what is stored now.
  const meanwhile = (x: WeekShift, now: Stored | undefined) => {
    void wrote("edit");
    if (now === undefined) return stop(s.notSaved(t.crew.refusal.gone));
    const on = carriedOn(x, form, now);
    openShift(on.shift, on.form, on.conflicts);
    const fields = stored(on.shift);
    // Beside the button too: the field itself may be up the sheet, out of sight.
    stop(
      [
        s.notSaved(t.crew.refusal.changed),
        ...on.conflicts.map((field) => `${fields[field].label}: ${fields[field].value}`),
      ].join("\n"),
    );
  };

  const saveEdit = async (x: WeekShift) => {
    if (api === null) return refuse("failed");
    const { same, to, back } = editOf(x, form);
    if (same) {
      close();
      say({ text: s.unchanged }, null);
      return;
    }
    const before = editProblem(form);
    if (before !== null) return stop(problemText(before));
    setProblem(null);
    setSaving(true);
    try {
      const answer = await heard(api.shift.update.mutate(to));
      if (answer.result === "rejected" && answer.code === "stale") {
        return meanwhile(x, answer.stored);
      }
      const refusal = writeRefusal(answer);
      if (refusal !== null) return refuse(refusal);
      close();
      const again = wrote("edit");
      // Whose it is: as changed here, on the newest copy read.
      const newest = week?.shifts.find((y) => y.id === x.id) ?? x;
      const { plan } = editedShift(planOf(x), form, planOf(newest));
      const name =
        whom(newest).find((p) => p.id === plan.userId)?.name ?? newest.worker.name;
      const id = toasts.current + 1;
      const moved = to.workDate !== x.workDate;
      const text = moved
        ? s.did.moved(name, dayName(plan.workDate, language))
        : s.did.edited(name);
      say(
        {
          text,
          undo: undoing(id, () => api.shift.update.mutate(back), s.undoneChange, "edit"),
        },
        "success",
      );
      if (moved) return;
      // Its hours are said as the office holds them, once they are read again: one left alone
      // here may have been changed by somebody else meanwhile, and the answer names none.
      void again.then(() => {
        const now = storedNow(kept.latest(), x.id);
        const was = shown.current;
        if (now === null || was?.id !== id || was.text !== text || was.busy) return;
        const words = s.did.changed(now.worker.name, hours(now));
        setToast({ ...was, text: words });
        announce(words);
      });
    } catch (error) {
      unanswered(error, "edit");
    } finally {
      setSaving(false);
    }
  };

  // One press, no question: the toast's Undo is the way back, as in the office.
  const remove = async (x: WeekShift) => {
    if (api === null) return refuse("failed");
    setProblem(null);
    setSaving(true);
    try {
      const answer = await heard(api.shift.remove.mutate(removalOf(x)));
      if (answer.result === "rejected" && answer.code === "stale") {
        return meanwhile(x, answer.stored);
      }
      const refusal = writeRefusal(answer);
      if (refusal !== null) return refuse(refusal);
      close();
      void wrote("remove");
      const id = toasts.current + 1;
      const again = restoreOf(x, () => mint(Date.now()));
      say(
        {
          text: s.did.removed(x.worker.name, dayName(x.workDate, language)),
          undo: undoing(id, () => api.shift.create.mutate(again), s.undoneChange, "add"),
        },
        "success",
      );
    } catch (error) {
      unanswered(error, "remove");
    } finally {
      setSaving(false);
    }
  };

  const endEarly = async (x: WeekShift) => {
    // Nothing to send, and no success: the sheet stays, and says so.
    if (endAt === x.expectedEnd) return stop(s.unchanged);
    const before = endEarlyProblem(x, endAt);
    if (before !== null) return stop(problemText(before));
    if (api === null) return refuse("failed");
    setProblem(null);
    setSaving(true);
    try {
      const answer = await heard(
        api.shift.endEarly.mutate({ shiftId: x.id, expectedEnd: endAt }),
      );
      const refusal = writeRefusal(answer);
      if (refusal !== null) return refuse(refusal);
      close();
      void wrote("endEarly");
      if (answer.result === "unchanged") say({ text: s.unchanged }, null);
      else say({ text: s.endedEarly }, "success");
    } catch (error) {
      unanswered(error, "endEarly");
    } finally {
      setSaving(false);
    }
  };

  // With no connection nothing can be changed; what was tried can always be tried again.
  const held = saving || (kept.failed && !tried);
  const said = problem !== null && (
    <Notice
      flag={problem === t.crew.refusal.unknown}
      testID="schedule-problem"
      accessibilityRole="alert"
    >
      {problem}
    </Notice>
  );
  // At a field somebody else changed too: what it is stored as now.
  const theirs = (field: Field) =>
    open?.kind === "shift" &&
    open.conflicts.includes(field) && (
      <Notice flag testID={`shift-changed-${field}`}>
        {s.changedTo(stored(open.shift)[field].value)}
      </Notice>
    );
  const nameIn = (of: readonly { id: string; name: string }[], id: string) =>
    of.find((one) => one.id === id)?.name;
  // What Save would store, over it.
  const saysOf = (x: WeekShift) => {
    const who = nameIn(whom(x), userId) ?? x.worker.name;
    const at = nameIn(where(x), jobId) ?? x.job.name;
    return `${who}${DOT}${at}\n${dayName(workDate, language)}${DOT}${hours(form)}`;
  };
  const head = { name: "schedule", kept, onRefresh: () => void kept.refresh() };
  const chosenDay = `${day === today ? `${s.today}${DOT}` : ""}${dayName(day, language)}`;
  // The screen's main button, at its foot; at the largest text after the day's shifts.
  // Where the week could not be read nothing can be changed: greyed, and said why.
  const add = (
    <>
      {kept.failed && (
        <Text
          testID="schedule-needs-connection"
          style={[text.secondary, !huge && styles.centre]}
        >
          {greyedWhy({ refused, online }, t)}
        </Text>
      )}
      <Button
        testID="schedule-add"
        label={day === today ? t.crew.addToday : s.addOn(dayName(day, language))}
        disabled={kept.failed}
        onPress={() => {
          setProblem(null);
          setOpen({ kind: "add" });
        }}
      />
    </>
  );

  return (
    <Screen
      testID="schedule"
      band={
        <AdminBand {...head} title={s.title}>
          <AdminFact
            testID="schedule-day"
            shorter={[
              ...(day === today ? [dayName(day, language)] : []),
              daySpan(day, day, language),
            ]}
          >
            {chosenDay}
          </AdminFact>
        </AdminBand>
      }
      foot={!huge && add}
    >
      <Page>
        <AdminHead {...head} timeZone={zone} nothing={s.offline} />

        {/* The week, with the ones before and after. */}
        <WeekSteps
          testID="schedule-week"
          monday={weekStart}
          shifts={week?.shifts.length ?? null}
          onStep={(by) => {
            setAsked(addDays(weekStart, by));
            setPicked(null);
          }}
        />

        <DayStrip
          testID="schedule-day"
          monday={weekStart}
          day={day}
          today={today}
          shiftsOf={count}
          onPick={setPicked}
        />

        {/* The day chosen, over its shifts where the band has no room for it. */}
        {huge && (
          <Text
            testID="schedule-day"
            style={text.heading}
            accessibilityRole="header"
            {...parted(chosenDay, huge)}
          />
        )}
        {/* Each week waits its own while: what the last one drew is gone with it. */}
        {week === null && !kept.failed && <StillCard key={weekStart} />}
        {week !== null && rows.length === 0 && (
          <Card>
            <Row>
              <Text testID="schedule-empty" style={[text.body, styles.fill]}>
                {s.empty(dayName(day, language))}
              </Text>
            </Row>
          </Card>
        )}
        {rows.length > 0 && (
          <Card>
            {rows.map((x, i) => {
              const id = `schedule-shift-${i}`;
              return (
                <PersonRow
                  key={x.id}
                  testID={id}
                  name={x.worker.name}
                  hours={hours(x)}
                  job={x.job.name}
                  badges={[
                    ...(late.has(x.id)
                      ? [statusBadge("late", t.crew.status, `${id}-late`)]
                      : []),
                    ...(x.locked
                      ? [{ ...STARTED, label: s.started, testID: `${id}-started` }]
                      : []),
                    ...(x.worker.active
                      ? []
                      : [
                          {
                            ...DEACTIVATED,
                            label: s.deactivated,
                            testID: `${id}-deactivated`,
                          },
                        ]),
                  ]}
                  onPress={() => openShift(x)}
                />
              );
            })}
          </Card>
        )}
        {huge && add}
      </Page>
      <Toast toast={toast} onClose={dismiss} />

      {/* One sheet, whose content changes: two modals trading places do not both show. */}
      <Sheet visible={open?.kind === "add" || opened !== null} onClose={close}>
        {open?.kind === "add" && (
          <AddShiftForm
            title={day === today ? t.crew.addToday : s.addOn(dayName(day, language))}
            day={day}
            now={wall}
            person={null}
            jobs={openJobs}
            tab="/schedule"
            back={open.back}
            onAdded={(added) => {
              close();
              const id = toasts.current + 1;
              say(
                {
                  text: s.did.added(added.personName, dayName(added.workDate, language)),
                  undo:
                    api === null
                      ? undefined
                      : undoing(
                          id,
                          () => api.shift.remove.mutate(added.undo),
                          s.undoneAdd,
                          "remove",
                        ),
                },
                "success",
              );
            }}
          />
        )}
        {opened !== null && opened.locked && (
          <SheetPage
            testID="shift-sheet"
            title={s.shiftOf(opened.worker.name)}
            closeID="shift-close"
            form={{
              cancel: { testID: "shift-cancel", label: t.sheet.close },
              act: {
                testID: "end-early-save",
                label: saving ? t.saving : s.endEarly,
                disabled: held,
                onPress: () => void endEarly(opened),
              },
              problem: said,
              busy: saving,
              changed:
                open?.kind === "shift" && changed({ endAt: open.endAt }, { endAt }),
              unknown: unsure,
              ...ended,
            }}
          >
            <View style={styles.group}>
              <Text testID="shift-job" style={text.bodyStrong}>
                {opened.job.name}
              </Text>
              <Text
                style={[text.body, styles.figures]}
                {...parted(
                  `${dayName(opened.workDate, language)}${DOT}${hours(opened)}`,
                  huge,
                )}
              />
              {/* A pill its own width, under the words it belongs to. */}
              <View style={styles.row}>
                <Pill {...STARTED} testID="shift-started" label={s.started} />
              </View>
              <Text style={text.secondary}>{s.lockedExplain}</Text>
            </View>
            <TimeStepper
              testID="end-early-at"
              label={s.endEarlyAt}
              value={endAt}
              language={language}
              earlier={t.crew.form.earlier(s.endEarlyAt)}
              later={t.crew.form.later(s.endEarlyAt)}
              onChange={change(setEndAt)}
            />
          </SheetPage>
        )}
        {opened !== null && !opened.locked && (
          <SheetPage
            testID="shift-sheet"
            title={s.shiftOf(opened.worker.name)}
            closeID="shift-close"
            tall
            form={{
              cancel: { testID: "shift-cancel" },
              act: {
                testID: "shift-save",
                label: saving ? t.saving : s.save,
                disabled: held,
                onPress: () => void saveEdit(opened),
              },
              says: saysOf(opened),
              problem: said,
              busy: saving,
              changed: changed(planOf(opened), form),
              unknown: unsure,
              ...ended,
            }}
          >
            <Labelled label={t.crew.form.hours}>
              <TimeStepper
                testID="shift-start"
                label={t.crew.form.start}
                value={start}
                language={language}
                earlier={t.crew.form.earlier(t.crew.form.start)}
                later={t.crew.form.later(t.crew.form.start)}
                onChange={(next) => {
                  change(setStart)(next);
                  if (end > next) return undefined;
                  const moved = offeredEnd(next);
                  setEnd(moved);
                  return `${t.crew.form.end}: ${wallTime(moved, language)}`;
                }}
              />
              {theirs("expectedStart")}
              <TimeStepper
                testID="shift-end"
                label={t.crew.form.end}
                value={end}
                language={language}
                earlier={t.crew.form.earlier(t.crew.form.end)}
                later={t.crew.form.later(t.crew.form.end)}
                kept={(next) => steppedEnd(start, end, next)}
                onChange={change(setEnd)}
              />
              {theirs("expectedEnd")}
            </Labelled>
            <Labelled label={s.day}>
              {theirs("workDate")}
              {/* Another week: the day chosen goes with it, so one is always chosen. */}
              <WeekSteps
                testID="shift-week"
                monday={mondayOf(workDate)}
                onStep={(by) => {
                  const next = addDays(workDate, by);
                  change(setWorkDate)(next);
                  announce(`${s.day}: ${dayName(next, language)}`);
                }}
              />
              <DayStrip
                testID="shift-day"
                monday={mondayOf(workDate)}
                day={workDate}
                today={today}
                onPick={change(setWorkDate)}
              />
            </Labelled>
            {/* Seldom changed: each says what it is, and opens its list under itself. */}
            <Card flat>
              <PickRow
                testID="shift-person-change"
                label={t.crew.form.who}
                value={nameIn(whom(opened), userId) ?? opened.worker.name}
                note={theirs("userId")}
              >
                <Choices two>
                  {whom(opened).map((p, i) => (
                    <Choice
                      key={p.id}
                      testID={`shift-person-${i}`}
                      label={p.name}
                      chosen={userId === p.id}
                      onPress={() => change(setUserId)(p.id)}
                    />
                  ))}
                </Choices>
              </PickRow>
              <PickRow
                testID="shift-job-change"
                label={t.crew.form.job}
                value={nameIn(where(opened), jobId) ?? opened.job.name}
                note={theirs("jobId")}
              >
                <Choices>
                  {where(opened).map((j, i) => (
                    <Choice
                      key={j.id}
                      testID={`shift-job-${i}`}
                      label={j.name}
                      chosen={jobId === j.id}
                      onPress={() => change(setJobId)(j.id)}
                    />
                  ))}
                </Choices>
              </PickRow>
            </Card>
            {/* Never beside Save: the last of what scrolls. */}
            <SheetAct
              testID="shift-remove"
              kind="text"
              label={s.remove}
              disabled={held || refused}
              stopped={problem !== null && !saving}
              onPress={() => void remove(opened)}
            />
          </SheetPage>
        )}
      </Sheet>
    </Screen>
  );
}

// A week by its first and last days, over how many shifts it has where that is asked, between
// the arrows to the one before and the next. Not known yet (null), the number's line is held,
// so nothing under a finger moves. Spoken as one.
function WeekSteps({
  testID,
  monday,
  shifts,
  onStep,
}: {
  testID: string;
  monday: string;
  shifts?: number | null;
  onStep: (by: -7 | 7) => void;
}) {
  const { t, language } = useStrings();
  const span = daySpan(monday, addDays(monday, 6), language);
  const many = shifts == null ? null : t.schedule.shifts(shifts);
  return (
    <View style={styles.weekHead}>
      <Press
        testID={`${testID}-previous`}
        accessibilityRole="button"
        accessibilityLabel={t.schedule.previousWeek}
        onPress={() => onStep(-7)}
        style={styles.arrow}
      >
        <Icon name="chevron-back" size={icon.control} color={color.action} />
      </Press>
      <View
        testID={testID}
        style={styles.fill}
        accessible
        accessibilityRole="header"
        accessibilityLabel={many === null ? span : `${span}, ${many}`}
      >
        <Text style={[text.bodyStrong, styles.centre]}>{span}</Text>
        {shifts !== undefined && (
          <Text style={[text.secondary, styles.centre]}>{many ?? NBSP}</Text>
        )}
      </View>
      <Press
        testID={`${testID}-next`}
        accessibilityRole="button"
        accessibilityLabel={t.schedule.nextWeek}
        onPress={() => onStep(7)}
        style={styles.arrow}
      >
        <Icon name="chevron-forward" size={icon.control} color={color.action} />
      </Press>
    </View>
  );
}

// The days of a week: a radio group, the chosen day in their navy, today ringed. `shiftsOf`
// puts a day's number of shifts under it, and in what a screen reader says of it; null, not
// known yet.
function DayStrip({
  testID,
  monday,
  day,
  today,
  shiftsOf,
  onPick,
}: {
  testID: string;
  monday: string;
  day: string;
  today: string;
  shiftsOf?: (day: string) => number | null;
  onPick: (day: string) => void;
}) {
  const { t, language } = useStrings();
  const s = t.schedule;
  const { width, fontScale } = useWindowDimensions();
  const days = weekDays(monday);
  const columns = stripColumns(width, fontScale);
  const gap = stripGap(width, fontScale);
  const strip: (string | null)[][] = [];
  for (let i = 0; i < days.length; i += columns) {
    const row: (string | null)[] = days.slice(i, i + columns);
    // A short last row keeps the grid: each day the width of the ones above it.
    while (row.length < columns) row.push(null);
    strip.push(row);
  }
  return (
    <View accessibilityRole="radiogroup" style={{ gap }}>
      {strip.map((row, r) => (
        <View key={r} style={[styles.row, { gap }]}>
          {row.map((d, c) => {
            if (d === null) return <View key={`gap-${c}`} style={styles.noDay} />;
            const chosen = d === day;
            const parts = dayParts(d, language);
            const shifts = shiftsOf?.(d) ?? null;
            return (
              <Press
                key={d}
                testID={`${testID}-${days.indexOf(d)}`}
                accessibilityRole="radio"
                accessibilityLabel={[
                  ...(d === today ? [s.today] : []),
                  dayName(d, language),
                  ...(shifts === null ? [] : [s.shifts(shifts)]),
                ].join(", ")}
                accessibilityState={{ selected: chosen }}
                onPress={() => onPick(d)}
                style={[styles.day, d === today && styles.today, chosen && styles.chosen]}
              >
                {/* At the largest text "Wed" may be a hair wider than its day: it is fitted. */}
                <Text
                  style={[
                    text.secondary,
                    d === today && styles.weekdayNow,
                    chosen && styles.onChosen,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {parts.weekday}
                </Text>
                <Text style={[text.bodyStrong, chosen && styles.onChosen]}>
                  {parts.date}
                </Text>
                {/* A day with none, or not read, keeps the place empty. A count that comes is a view of
                    its own: Android gives a tint added to an unpainted one square corners. */}
                {shiftsOf !== undefined && (
                  <View
                    key={shifts ? "count" : "none"}
                    style={[styles.count, Boolean(shifts) && styles.counted]}
                  >
                    <Text style={[text.secondary, styles.number]}>
                      {shifts ? String(shifts) : NBSP}
                    </Text>
                  </View>
                )}
              </Press>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  weekHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  centre: { textAlign: "center" },
  arrow: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
  row: { flexDirection: "row" },
  day: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: space[1],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
  // As wide as a day: a row shares out what its days' least width (ui/press.tsx) leaves.
  noDay: { flex: 1, minWidth: size.target },
  // Today: an edge as wide as a focus ring, in the room of the plain one, so its week is no
  // higher than another; its weekday in ink. Chosen: their navy, as a chosen side is.
  today: {
    borderWidth: border.focus,
    paddingVertical: space[1] - (border.focus - border.hairline),
  },
  weekdayNow: { color: color.ink, fontWeight: "600" },
  chosen: { backgroundColor: color.action, borderColor: color.action },
  onChosen: { color: color.onAction },
  // A day's shifts: a number on their navy's tint, which reads on a chosen day's navy too.
  count: {
    minWidth: space[6],
    paddingHorizontal: space[1],
    borderRadius: size.radiusPill,
  },
  counted: { backgroundColor: color.actionTint },
  number: {
    color: color.action,
    fontWeight: "600",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  figures: { fontVariant: ["tabular-nums"] },
  group: { gap: space[2] },
});
