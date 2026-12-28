// Schedule, admins only: the crew's week a day at a time, as the office's Schedule keeps it.
// A shift nobody has started is edited (its person, its job, its day and its hours, as the
// office's is) or removed with no question; a started one can only end early. Undo
// sends the opposite change, the removed shift planned again under its own id
// (admin/schedule.ts, restoreOf). A shift goes to any week: the arrows over its sheet's seven
// days take the day chosen with them. The week is a kept read (admin/kept.ts). Every write is
// the office's own procedure, made with a connection; the server's refusal is said in the
// sheet from its own code, and a write with no answer is said as one that may have been
// made. A save over what somebody else changed since the sheet opened stops: the sheet
// stays, with what was chosen and, at each field both changed, what is stored now.
import {
  addDays,
  compareNames,
  editedShift,
  mondayOf,
  planOf,
  type ShiftPlan,
  wallClock,
} from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import { Redirect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { READS } from "../../admin/kept";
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
  stripColumns,
  stripGap,
  weekDays,
  writeRefusal,
  type Week,
  type WeekShift,
} from "../../admin/schedule";
import { announce, felt } from "../../feedback";
import { dayName, dayParts, wallTime } from "../../format";
import { useStrings } from "../../i18n";
import { createMinter } from "../../ids";
import { useLayout } from "../../layout";
import { changed } from "../../sheet-rules";
import { CYCLE_MS } from "../../sync/clock";
import { noVerdict, offeredEnd, schedulable } from "../../sync/crew";
import { useSync } from "../../sync/provider";
import { border, color, icon, size, space } from "../../theme";
import { AddShiftForm } from "../../ui/add-shift";
import { AdminBand, AdminFact, AdminHead } from "../../ui/admin-band";
import { Choice, Pill, TimeStepper } from "../../ui/choice";
import { Button, Labelled, Page, Screen, text } from "../../ui/controls";
import { Notice } from "../../ui/notice";
import { Press } from "../../ui/press";
import { Card, Chevron, Row } from "../../ui/rows";
import { Sheet, SheetAct, SheetPage } from "../../ui/sheet";
import { Text } from "../../ui/text";
import { Toast, type ToastState } from "../../ui/toast";
import * as Crypto from "expo-crypto";

const mint = createMinter((count) => Crypto.getRandomBytes(count));

type Field = keyof ShiftPlan;
type Open =
  | null
  | { kind: "add" }
  // The shift as the sheet was opened on it, the fields somebody else changed too, and where
  // "End early at" started.
  | { kind: "shift"; shift: WeekShift; conflicts: Field[]; endAt: string };
type Problem = SeenRefusal | "unknown" | "not_after_start";

export default function Schedule() {
  const { t, language } = useStrings();
  const s = t.schedule;
  const { width, fontScale } = useWindowDimensions();
  const layout = useLayout();
  const huge = layout.text === "huge";
  // A shift's name and hours share a line, and its job and its badge the next, where both
  // fit; else they stand one under the other, the badge beside the name while it fits there.
  const under = layout.narrow || layout.text !== "default";
  const { snapshot, refused, heard } = useSync();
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
  // Whom a shift can be given to: the active workers, from the kept people.
  const listed = useKept(admin ? READS.people : null, (a) => a.people.list.query());

  const [open, setOpen] = useState<Open>(null);
  const [workDate, setWorkDate] = useState(day);
  const [start, setStart] = useState("07:00");
  const [end, setEnd] = useState("15:30");
  const [userId, setUserId] = useState("");
  const [jobId, setJobId] = useState("");
  const [endAt, setEndAt] = useState("15:30");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toasts = useRef(0);
  const dismiss = useCallback(() => setToast(null), []);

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
  const count = (d: string) => week?.shifts.filter((x) => x.workDate === d).length ?? 0;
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

  const close = () => {
    setOpen(null);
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
    felt("error");
    announce(why);
  };
  const refuse = (p: Problem) => stop(problemText(p));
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
          put({ id, text, undo: lost ? undo : undefined, stays: true });
          felt("error");
          announce(text);
        });
    };
    return undo;
  };

  const form: ShiftPlan = {
    userId,
    jobId,
    workDate,
    expectedStart: start,
    expectedEnd: end,
  };
  const openShift = (x: WeekShift, chosen = planOf(x), conflicts: Field[] = []) => {
    setWorkDate(chosen.workDate);
    setStart(chosen.expectedStart);
    setEnd(chosen.expectedEnd);
    setUserId(chosen.userId);
    setJobId(chosen.jobId);
    const offered = endEarlyOffered(x, wall);
    setEndAt(offered);
    setProblem(null);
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
    if (before !== null) return refuse(before);
    setSaving(true);
    try {
      const answer = await heard(api.shift.update.mutate(to));
      if (answer.result === "rejected" && answer.code === "stale") {
        return meanwhile(x, answer.stored);
      }
      const refusal = writeRefusal(answer);
      if (refusal !== null) return refuse(refusal);
      close();
      void wrote("edit");
      // The shift as it then stands: what was changed here, on the newest copy read.
      const newest = week?.shifts.find((y) => y.id === x.id) ?? x;
      const { plan } = editedShift(planOf(x), form, planOf(newest));
      const name =
        whom(newest).find((p) => p.id === plan.userId)?.name ?? newest.worker.name;
      const id = toasts.current + 1;
      say(
        {
          text:
            to.workDate !== x.workDate
              ? s.did.moved(name, dayName(plan.workDate, language))
              : s.did.changed(name, hours(plan)),
          undo: undoing(id, () => api.shift.update.mutate(back), s.undoneChange, "edit"),
        },
        "success",
      );
    } catch (error) {
      unanswered(error, "edit");
    } finally {
      setSaving(false);
    }
  };

  // One press, no question: the toast's Undo is the way back, as in the office.
  const remove = async (x: WeekShift) => {
    if (api === null) return refuse("failed");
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
    const before = endEarlyProblem(x, endAt);
    if (before !== null) return refuse(before);
    if (api === null) return refuse("failed");
    setSaving(true);
    try {
      const answer = await heard(
        api.shift.endEarly.mutate({ shiftId: x.id, expectedEnd: endAt }),
      );
      const refusal = writeRefusal(answer);
      if (refusal !== null) return refuse(refusal);
      close();
      void wrote("endEarly");
      say(
        { text: answer.result === "unchanged" ? s.unchanged : s.endedEarly },
        "success",
      );
    } catch (error) {
      unanswered(error, "endEarly");
    } finally {
      setSaving(false);
    }
  };

  const columns = stripColumns(width, fontScale);
  const strip: (string | null)[][] = [];
  for (let i = 0; i < days.length; i += columns) {
    const row: (string | null)[] = days.slice(i, i + columns);
    // A short last row keeps the grid: each day the width of the ones above it.
    while (row.length < columns) row.push(null);
    strip.push(row);
  }

  // With no connection nothing can be changed; what was tried can always be tried again.
  const held = saving || (kept.failed && problem === null);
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
  // What Save would store, over it.
  const saysOf = (x: WeekShift) => {
    const who = whom(x).find((p) => p.id === userId)?.name ?? x.worker.name;
    const at = where(x).find((j) => j.id === jobId)?.name ?? x.job.name;
    return `${who} · ${at}\n${dayName(workDate, language)} · ${hours(form)}`;
  };
  const head = { name: "schedule", kept, onRefresh: () => void kept.refresh() };
  const chosenDay = `${day === today ? `${s.today} · ` : ""}${dayName(day, language)}`;
  // The screen's main button, at its foot; at the largest text after the day's shifts. With no
  // connection, or a sign-in the server refuses, nothing can be changed: greyed, and said why.
  const add = (
    <>
      {kept.failed && (
        <Text
          testID="schedule-needs-connection"
          style={[text.secondary, !huge && styles.why]}
        >
          {refused ? t.today.nothingLoaded.signIn : t.kept.needsConnection}
        </Text>
      )}
      <Button
        testID="schedule-add"
        label={s.add}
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
          <AdminFact testID="schedule-day">{chosenDay}</AdminFact>
        </AdminBand>
      }
      foot={!huge && add}
    >
      <Page>
        <AdminHead {...head} timeZone={zone} nothing={s.offline} />

        {/* The week, with the ones before and after. */}
        <WeekSteps
          testID="schedule-week"
          days={days}
          onStep={(by) => {
            setAsked(addDays(weekStart, by));
            setPicked(null);
          }}
        />

        {/* The days: a radio group, the chosen day in their navy, today ringed. */}
        <View accessibilityRole="radiogroup" style={styles.strip}>
          {strip.map((row, r) => (
            <View key={r} style={[styles.stripRow, { gap: stripGap(width, columns) }]}>
              {row.map((d, c) => {
                if (d === null) return <View key={`gap-${c}`} style={styles.fill} />;
                const chosen = d === day;
                const parts = dayParts(d, language);
                const shifts = count(d);
                return (
                  <Press
                    key={d}
                    testID={`schedule-day-${days.indexOf(d)}`}
                    accessibilityRole="radio"
                    accessibilityLabel={(d === today ? s.todaySpoken : s.daySpoken)(
                      dayName(d, language),
                      shifts,
                    )}
                    accessibilityState={{ selected: chosen }}
                    onPress={() => setPicked(d)}
                    style={[
                      styles.day,
                      d === today && styles.today,
                      chosen && styles.chosen,
                    ]}
                  >
                    <Text
                      style={[text.secondary, chosen && styles.onChosen]}
                      numberOfLines={huge ? undefined : 1}
                    >
                      {parts.weekday}
                    </Text>
                    <Text style={[text.bodyStrong, chosen && styles.onChosen]}>
                      {parts.date}
                    </Text>
                  </Press>
                );
              })}
            </View>
          ))}
        </View>

        {/* The day chosen, over its shifts where the band has no room for it. */}
        {huge && (
          <Text testID="schedule-day" style={text.heading} accessibilityRole="header">
            {chosenDay}
          </Text>
        )}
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
              const badges = (
                <>
                  {x.locked && (
                    <Pill
                      testID={`schedule-shift-${i}-started`}
                      ink={color.activeInk}
                      tint={color.activeTint}
                      name="time"
                      label={s.started}
                    />
                  )}
                  {!x.worker.active && (
                    <Pill
                      testID={`schedule-shift-${i}-deactivated`}
                      ink={color.neutralInk}
                      tint={color.neutralTint}
                      name="ellipse-outline"
                      label={s.deactivated}
                    />
                  )}
                </>
              );
              const when = <Text style={[text.said, styles.figures]}>{hours(x)}</Text>;
              return (
                <Row
                  key={x.id}
                  testID={`schedule-shift-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={[
                    x.worker.name,
                    x.job.name,
                    hours(x),
                    ...(x.locked ? [s.started] : []),
                    ...(x.worker.active ? [] : [s.deactivated]),
                  ].join(", ")}
                  onPress={() => openShift(x)}
                >
                  <View style={styles.fill}>
                    <View
                      style={[
                        styles.line,
                        !under && styles.words,
                        huge && styles.oneUnderTheOther,
                      ]}
                    >
                      {/* The name's own id: a flow taps it, never a tall row's middle. */}
                      <Text testID={`schedule-shift-${i}-name`} style={text.bodyStrong}>
                        {x.worker.name}
                      </Text>
                      {under ? badges : when}
                    </View>
                    {under && when}
                    <View style={styles.line}>
                      <Text style={text.secondary}>{x.job.name}</Text>
                      {!under && badges}
                    </View>
                  </View>
                  <Chevron />
                </Row>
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
            title={day === today ? t.crew.form.addTitle : s.addOn(dayName(day, language))}
            day={day}
            now={wall}
            person={null}
            jobs={openJobs}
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
            }}
          >
            <View style={styles.group}>
              <Text testID="shift-job" style={text.bodyStrong}>
                {opened.job.name}
              </Text>
              <Text style={[text.body, styles.figures]}>
                {`${dayName(opened.workDate, language)} · ${hours(opened)}`}
              </Text>
              {/* A pill its own width, under the words it belongs to. */}
              <View style={styles.line}>
                <Pill
                  testID="shift-started"
                  ink={color.activeInk}
                  tint={color.activeTint}
                  name="time"
                  label={s.started}
                />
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
              onChange={setEndAt}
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
              cancel: { testID: "shift-cancel", label: t.crew.form.cancel },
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
            }}
          >
            <Labelled label={t.crew.form.who}>
              {theirs("userId")}
              <View accessibilityRole="radiogroup" style={styles.group}>
                {whom(opened).map((p, i) => (
                  <Choice
                    key={p.id}
                    testID={`shift-person-${i}`}
                    label={p.name}
                    chosen={userId === p.id}
                    onPress={() => setUserId(p.id)}
                  />
                ))}
              </View>
            </Labelled>
            <Labelled label={t.crew.form.job}>
              {theirs("jobId")}
              <View accessibilityRole="radiogroup" style={styles.group}>
                {where(opened).map((j, i) => (
                  <Choice
                    key={j.id}
                    testID={`shift-job-${i}`}
                    label={j.name}
                    chosen={jobId === j.id}
                    onPress={() => setJobId(j.id)}
                  />
                ))}
              </View>
            </Labelled>
            <Labelled label={s.day}>
              {theirs("workDate")}
              {/* Another week: the day chosen goes with it, so one is always chosen. */}
              <WeekSteps
                testID="shift-week"
                days={weekDays(mondayOf(workDate))}
                onStep={(by) => {
                  const next = addDays(workDate, by);
                  setWorkDate(next);
                  announce(`${s.day}: ${dayName(next, language)}`);
                }}
              />
              <View accessibilityRole="radiogroup" style={styles.group}>
                {weekDays(mondayOf(workDate)).map((d, i) => (
                  <Choice
                    key={d}
                    testID={`shift-day-${i}`}
                    label={dayName(d, language)}
                    chosen={workDate === d}
                    onPress={() => setWorkDate(d)}
                  />
                ))}
              </View>
            </Labelled>
            <View style={styles.group}>
              <TimeStepper
                testID="shift-start"
                label={t.crew.form.start}
                value={start}
                language={language}
                earlier={t.crew.form.earlier(t.crew.form.start)}
                later={t.crew.form.later(t.crew.form.start)}
                onChange={(next) => {
                  setStart(next);
                  if (end <= next) setEnd(offeredEnd(next));
                }}
              />
              {theirs("expectedStart")}
            </View>
            <View style={styles.group}>
              <TimeStepper
                testID="shift-end"
                label={t.crew.form.end}
                value={end}
                language={language}
                earlier={t.crew.form.earlier(t.crew.form.end)}
                later={t.crew.form.later(t.crew.form.end)}
                onChange={(next) => setEnd(steppedEnd(start, end, next))}
              />
              {theirs("expectedEnd")}
            </View>
            {/* Never beside Save: the last of what scrolls. */}
            <SheetAct
              testID="shift-remove"
              kind="secondary"
              label={s.remove}
              disabled={held}
              onPress={() => void remove(opened)}
            />
          </SheetPage>
        )}
      </Sheet>
    </Screen>
  );
}

// A week by its first and last days, between the arrows to the one before and the next.
function WeekSteps({
  testID,
  days,
  onStep,
}: {
  testID: string;
  days: readonly string[];
  onStep: (by: -7 | 7) => void;
}) {
  const { t, language } = useStrings();
  return (
    <View style={styles.weekHead}>
      <Press
        testID={`${testID}-previous`}
        accessibilityRole="button"
        accessibilityLabel={t.schedule.previousWeek}
        onPress={() => onStep(-7)}
        style={styles.arrow}
      >
        <Ionicons name="chevron-back" size={icon.control} color={color.action} />
      </Press>
      <Text
        testID={testID}
        style={[text.bodyStrong, styles.weekName]}
        accessibilityRole="header"
      >
        {`${dayName(days[0]!, language)} – ${dayName(days[6]!, language)}`}
      </Text>
      <Press
        testID={`${testID}-next`}
        accessibilityRole="button"
        accessibilityLabel={t.schedule.nextWeek}
        onPress={() => onStep(7)}
        style={styles.arrow}
      >
        <Ionicons name="chevron-forward" size={icon.control} color={color.action} />
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  weekHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  weekName: { flex: 1, textAlign: "center" },
  arrow: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
  strip: { gap: space[2] },
  stripRow: { flexDirection: "row" },
  day: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: space[1],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
  // Today: a navy ring, as wide as a focus ring; chosen: their navy, as a chosen side is.
  today: { borderWidth: border.focus, borderColor: color.action },
  chosen: { backgroundColor: color.action, borderColor: color.action },
  onChosen: { color: color.onAction },
  // Two facts of a shift at the two ends of a line, the second under the first where it
  // does not fit. Two of words stand on one baseline; a badge, taller, on the middle.
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space[3],
  },
  words: { alignItems: "baseline" },
  why: { textAlign: "center" },
  oneUnderTheOther: { flexDirection: "column", alignItems: "flex-start" },
  figures: { fontVariant: ["tabular-nums"] },
  group: { gap: space[2] },
});
