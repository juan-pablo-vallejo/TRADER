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
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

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
import { age, dayName, dayParts, wallTime } from "../../format";
import { useSpeech, useStrings } from "../../i18n";
import { createMinter } from "../../ids";
import { useLayout } from "../../layout";
import { CYCLE_MS } from "../../sync/clock";
import { noVerdict, offeredEnd, schedulable } from "../../sync/crew";
import { useSync } from "../../sync/provider";
import { border, color, icon, size, space } from "../../theme";
import { AddShiftForm } from "../../ui/add-shift";
import { AdminBand } from "../../ui/admin-band";
import { Choice, Pill, TimeStepper } from "../../ui/choice";
import { Button, Screen, text } from "../../ui/controls";
import { KeptOffline } from "../../ui/kept-offline";
import { Press } from "../../ui/press";
import { Sheet } from "../../ui/sheet";
import { Text } from "../../ui/text";
import { Toast, type ToastState } from "../../ui/toast";
import * as Crypto from "expo-crypto";

const mint = createMinter((count) => Crypto.getRandomBytes(count));

type Field = keyof ShiftPlan;
type Open =
  | null
  | { kind: "add" }
  // The shift as the sheet was opened on it, and the fields somebody else changed too.
  | { kind: "shift"; shift: WeekShift; conflicts: Field[] };
type Problem = SeenRefusal | "unknown" | "not_after_start";

export default function Schedule() {
  const { t, language } = useStrings();
  const s = t.schedule;
  const speech = useSpeech();
  const { width, fontScale } = useWindowDimensions();
  const huge = useLayout().text === "huge";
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
    p === "not_after_start" ? s.notAfterStart : t.crew.refusal[p];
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
    setEndAt(endEarlyOffered(x, wall));
    setProblem(null);
    setOpen({ kind: "shift", shift: x, conflicts });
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
    <Text testID="schedule-problem" style={text.attention} accessibilityRole="alert">
      {problem}
    </Text>
  );
  // At a field somebody else changed too: what it is stored as now.
  const theirs = (field: Field) =>
    open?.kind === "shift" &&
    open.conflicts.includes(field) && (
      <Text testID={`shift-changed-${field}`} style={text.attention}>
        {s.changedTo(stored(open.shift)[field].value)}
      </Text>
    );
  const sheetTitle =
    open?.kind === "add"
      ? day === today
        ? t.crew.form.addTitle
        : s.addOn(dayName(day, language))
      : opened !== null
        ? s.shiftOf(opened.worker.name)
        : "";

  return (
    <Screen testID="schedule" band={<AdminBand title={s.title} />}>
      <ScrollView contentContainerStyle={styles.page}>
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
                    accessibilityLanguage={speech}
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

        {/* How fresh the week is, with Check now beside it, as Crew has. */}
        <View style={huge ? styles.ageStack : styles.age}>
          <Text testID="schedule-age" style={[text.secondary, !huge && styles.fill]}>
            {kept.at !== null
              ? t.week.updated(age(Math.max(0, now - kept.at), t.age))
              : kept.failed
                ? ""
                : t.loading}
          </Text>
          <Button
            testID="schedule-refresh"
            kind="secondary"
            label={kept.reading ? t.sync.checking : t.crew.refresh}
            disabled={kept.reading}
            onPress={() => void kept.refresh()}
          />
        </View>
        {kept.failed && (
          <KeptOffline
            testID="schedule-offline"
            at={kept.at}
            timeZone={zone}
            nothing={s.offline}
          />
        )}

        <Text testID="schedule-day" style={text.heading} accessibilityRole="header">
          {day === today ? `${s.today} · ` : ""}
          {dayName(day, language)}
        </Text>
        {week !== null && rows.length === 0 && (
          <Text testID="schedule-empty" style={text.body}>
            {s.empty(dayName(day, language))}
          </Text>
        )}
        {rows.length > 0 && (
          <View style={styles.list}>
            {rows.map((x, i) => (
              <Press
                key={x.id}
                testID={`schedule-shift-${i}`}
                accessibilityRole="button"
                accessibilityLanguage={speech}
                accessibilityLabel={[
                  x.worker.name,
                  x.job.name,
                  hours(x),
                  ...(x.locked ? [s.started] : []),
                  ...(x.worker.active ? [] : [s.deactivated]),
                ].join(", ")}
                onPress={() => openShift(x)}
                style={styles.row}
              >
                <View style={styles.fill}>
                  {/* The name's own id: a flow taps it, never a tall row's middle. */}
                  <Text testID={`schedule-shift-${i}-name`} style={text.bodyStrong}>
                    {x.worker.name}
                  </Text>
                  <Text style={text.body}>{x.job.name}</Text>
                  <Text style={[text.secondary, styles.figures]}>{hours(x)}</Text>
                  {x.locked && (
                    <View style={styles.mark}>
                      <Pill
                        testID={`schedule-shift-${i}-started`}
                        ink={color.activeInk}
                        tint={color.activeTint}
                        name="time"
                        label={s.started}
                      />
                    </View>
                  )}
                  {!x.worker.active && (
                    <View style={styles.mark}>
                      <Pill
                        testID={`schedule-shift-${i}-deactivated`}
                        ink={color.neutralInk}
                        tint={color.neutralTint}
                        name="ellipse-outline"
                        label={s.deactivated}
                      />
                    </View>
                  )}
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={icon.line}
                  color={color.inkSecondary}
                />
              </Press>
            ))}
          </View>
        )}
        {/* With no connection, or a sign-in the server refuses, nothing can be changed:
            greyed, and said why. */}
        <Button
          testID="schedule-add"
          label={s.add}
          disabled={kept.failed}
          onPress={() => {
            setProblem(null);
            setOpen({ kind: "add" });
          }}
        />
        {kept.failed && (
          <Text testID="schedule-needs-connection" style={text.secondary}>
            {refused ? t.today.nothingLoaded.signIn : t.kept.needsConnection}
          </Text>
        )}
      </ScrollView>
      <Toast toast={toast} onClose={dismiss} />

      {/* One sheet, whose content changes: two modals trading places do not both show. */}
      <Sheet
        visible={open?.kind === "add" || opened !== null}
        onClose={close}
        title={sheetTitle}
        testID={open?.kind === "add" ? "add-sheet" : "shift-sheet"}
      >
        {open?.kind === "add" && (
          <AddShiftForm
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
            onCancel={close}
          />
        )}
        {opened !== null && (
          <>
            {opened.locked ? (
              <>
                <Text testID="shift-job" style={text.bodyStrong}>
                  {opened.job.name}
                </Text>
                <Text style={[text.body, styles.figures]}>
                  {`${dayName(opened.workDate, language)} · ${hours(opened)}`}
                </Text>
                <View style={styles.mark}>
                  <Pill
                    testID="shift-started"
                    ink={color.activeInk}
                    tint={color.activeTint}
                    name="time"
                    label={s.started}
                  />
                </View>
                <Text style={text.secondary}>{s.lockedExplain}</Text>
                <TimeStepper
                  testID="end-early-at"
                  label={s.endEarlyAt}
                  value={endAt}
                  language={language}
                  earlier={t.crew.form.earlier(s.endEarlyAt)}
                  later={t.crew.form.later(s.endEarlyAt)}
                  onChange={setEndAt}
                />
                {said}
                <Button
                  testID="end-early-save"
                  label={saving ? t.saving : s.endEarly}
                  disabled={held}
                  onPress={() => void endEarly(opened)}
                />
                <Button
                  testID="shift-close"
                  kind="secondary"
                  label={s.close}
                  onPress={close}
                />
              </>
            ) : (
              <>
                <Text style={text.label}>{t.crew.form.who}</Text>
                {theirs("userId")}
                <View accessibilityRole="radiogroup" style={styles.choices}>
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
                <Text style={text.label}>{t.crew.form.job}</Text>
                {theirs("jobId")}
                <View accessibilityRole="radiogroup" style={styles.choices}>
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
                <Text style={text.label}>{s.day}</Text>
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
                <View accessibilityRole="radiogroup" style={styles.choices}>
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
                {said}
                <Button
                  testID="shift-save"
                  label={saving ? t.saving : s.save}
                  disabled={held}
                  onPress={() => void saveEdit(opened)}
                />
                <Button
                  testID="shift-remove"
                  kind="secondary"
                  label={s.remove}
                  disabled={held}
                  onPress={() => void remove(opened)}
                />
                <Button
                  // The sheet's one way out, started or not: the sweep closes it by this id.
                  testID="shift-close"
                  kind="secondary"
                  label={t.crew.form.cancel}
                  onPress={close}
                />
              </>
            )}
          </>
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
  const speech = useSpeech();
  return (
    <View style={styles.weekHead}>
      <Press
        testID={`${testID}-previous`}
        accessibilityRole="button"
        accessibilityLanguage={speech}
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
        accessibilityLanguage={speech}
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
  page: { gap: space[4], paddingBottom: space[6] },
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
  age: { flexDirection: "row", alignItems: "center", gap: space[3] },
  ageStack: { gap: space[3] },
  list: { gap: space[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.primary,
    padding: space[3],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  figures: { fontVariant: ["tabular-nums"] },
  // A pill its own width, under the words it belongs to.
  mark: { flexDirection: "row", paddingTop: space[1] },
  choices: { gap: space[2] },
});
