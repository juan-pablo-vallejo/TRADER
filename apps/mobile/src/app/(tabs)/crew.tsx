// Crew: the company's today, for an admin on a jobsite. It is other people's day, read from
// the server when the tab is in front and every minute after (admin/kept.ts), kept only
// while the app runs; unreachable, the last answer stays under a card that says how old it
// is, never as current. Every write is the office's own procedure, made with a connection,
// and reads again what it changed. A status is named by the one function the office shares
// (`@trader/api/contract`, crewStatus). The move form always carries an end time:
// `shift.moveToday` answers `end_required` without one when no shift covers the minute.
import { Ionicons } from "@expo/vector-icons";
import {
  compareNames,
  CREW_STATUSES,
  crewCounts,
  crewStatus,
  type CrewStatus,
  JOBSITE_RADIUS_M,
  wallClock,
  whatsAppLink,
} from "@trader/api/contract";
import * as Crypto from "expo-crypto";
import { Redirect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, ScrollView, StyleSheet, View } from "react-native";

import { READS, type Write } from "../../admin/kept";
import { useAdminApi, useKept, useWrote } from "../../admin/kept-provider";
import { announce, felt } from "../../feedback";
import { age, dayName, duration, timeOfDay, wallTime } from "../../format";
import { useSpeech, useStrings } from "../../i18n";
import { createMinter } from "../../ids";
import { currentFix } from "../../location";
import {
  byJob,
  coveringShift,
  answered,
  heldWrite,
  type HeldWrite,
  nextSend,
  offeredEnd,
  refusalOf,
  type CrewPerson,
  type Refusal,
} from "../../sync/crew";
import { CYCLE_MS } from "../../sync/clock";
import { useSync } from "../../sync/provider";
import { mapsLink } from "../../sync/today";
import { border, color, size, space, icon } from "../../theme";
import { AddShiftForm } from "../../ui/add-shift";
import { Choice, Pill, TimeStepper } from "../../ui/choice";
import { Button, Pair, Screen, Side, text } from "../../ui/controls";
import { KeptOffline } from "../../ui/kept-offline";
import { Sheet } from "../../ui/sheet";
import { Band } from "../../ui/band";
import { Toast, type ToastState } from "../../ui/toast";
import { useLayout } from "../../layout";
import { Press } from "../../ui/press";
import { Text } from "../../ui/text";
import { WhatsAppButton } from "../../ui/whatsapp-button";

// The radius a jobsite gets when its location is set from the phone: the server's default.
const SET_RADIUS_M = JOBSITE_RADIUS_M;

const mint = createMinter((count) => Crypto.getRandomBytes(count));

type Open =
  | null
  | { kind: "person"; id: string }
  // `personId` null: opened from the tab itself, and the form asks who.
  | { kind: "add"; personId: string | null }
  | { kind: "move"; personId: string }
  | { kind: "job"; id: string }
  | { kind: "locate"; id: string };

type Problem = Refusal | "pickPerson" | "pickJob" | "noFix";

// A tone and an icon per status: never color alone, the word is always beside them.
const TONE: Record<
  CrewStatus,
  { ink: string; tint: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  working: { ink: color.activeInk, tint: color.activeTint, icon: "time" },
  // A break: the pause mark and the neutral tone, as a worker's Today draws it.
  break: { ink: color.neutralInk, tint: color.neutralTint, icon: "pause-circle" },
  late: {
    ink: color.attentionInk,
    tint: color.attentionTint,
    icon: "alert-circle-outline",
  },
  expected: { ink: color.neutralInk, tint: color.neutralTint, icon: "hourglass-outline" },
  done: { ink: color.doneInk, tint: color.doneTint, icon: "checkmark-circle-outline" },
};

function StatusPill({
  status,
  label,
  testID,
}: {
  status: CrewStatus;
  label: string;
  testID: string;
}) {
  const tone = TONE[status];
  return (
    <Pill
      ink={tone.ink}
      tint={tone.tint}
      name={tone.icon}
      label={label}
      testID={testID}
    />
  );
}

export default function CrewTab() {
  const { t, language } = useStrings();
  const speech = useSpeech();
  // From a large text size a status goes under the name it belongs to: beside it, the
  // pill takes the row and the name is pressed to a letter a line (layout.ts).
  const layout = useLayout();
  const stacked = layout.text !== "default";
  const huge = layout.text === "huge";
  // A shift's hours as Today and Week write them, on a line of their own under the job's
  // name: the catalog's one range, which breaks only between its two times.
  const timeRange = (start: string, end: string): string =>
    t.today.shiftHours(wallTime(start, language), wallTime(end, language));
  const { snapshot } = useSync();
  const [view, setView] = useState<"person" | "job">("person");
  const [open, setOpen] = useState<Open>(null);
  const [now, setNow] = useState(() => Date.now());
  // What a write came to (Moved, Location set, Shift added): a toast, as Schedule's is.
  const [toast, setToast] = useState<ToastState | null>(null);
  const toasts = useRef(0);
  const dismiss = useCallback(() => setToast(null), []);
  const setNote = (text: string | null) => {
    toasts.current += 1;
    setToast(text === null ? null : { id: toasts.current, text });
  };
  // The move form's fields; adding a shift is Schedule's form (ui/add-shift.tsx).
  const [jobId, setJobId] = useState<string | null>(null);
  const [end, setEnd] = useState("15:30");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  // The open sheet's write: its id, minted as the sheet opens, kept across tries with what
  // it sent (sync/crew.ts, nextSend).
  const held = useRef<HeldWrite | null>(null);

  const api = useAdminApi();
  const wrote = useWrote();
  const admin = snapshot?.data.me.role === "admin";
  // Today's answer, the one Today shows too, read again every minute while Crew is in front.
  const kept = useKept(admin ? READS.today : null, (a) => a.overview.today.query(), {
    every: CYCLE_MS,
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const crew = kept.value;
  const zone = crew?.timezone ?? snapshot?.data.company.timezone ?? "UTC";
  const wall = wallClock(new Date(now), zone);
  const minute = wall.minute;
  const today = crew?.today ?? wall.day;
  const counts = crew === null ? null : crewCounts(crew.people, minute);
  const jobName = new Map<string, string>([
    ...(snapshot?.data.jobs ?? []).map((j) => [j.id, j.name] as const),
    ...(crew?.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);
  const nameOf = (id: string) => jobName.get(id) ?? "";
  // Every jobsite a shift may name: the pull's, open ones only.
  const openJobs = (snapshot?.data.jobs ?? [])
    .filter((j) => j.status === "open")
    .sort((a, b) => compareNames(a.name, b.name));
  const groups = crew === null ? [] : byJob(crew, minute);

  const opened =
    open !== null && (open.kind === "person" || open.kind === "move")
      ? (crew?.people.find(
          (p) => p.person.id === (open.kind === "person" ? open.id : open.personId),
        ) ?? null)
      : null;
  const openedJob =
    open !== null && (open.kind === "job" || open.kind === "locate")
      ? (groups.find((g) => g.job.id === open.id) ?? null)
      : null;
  const covering = opened === null ? null : coveringShift(opened, minute);
  const close = () => {
    setOpen(null);
    setProblem(null);
  };

  const statusLabel = (status: CrewStatus) => t.crew.status[status];
  const line = (person: CrewPerson): string => {
    if (person.clock.status !== "off") {
      return `${nameOf(person.clock.jobId)}\n${t.today.since(
        timeOfDay(person.clock.since, zone, language),
      )}`;
    }
    const next = person.shifts.find((s) => !s.clockedIn) ?? person.shifts.at(-1);
    return next === undefined
      ? t.crew.noShift
      : `${nameOf(next.jobId)}\n${timeRange(next.start, next.end)}`;
  };
  const workedNow = (person: CrewPerson) =>
    person.workedMs +
    (crew !== null && person.clock.status === "working"
      ? Math.max(0, now - crew.asOf.getTime())
      : 0);

  const openAdd = (forPerson: string | null) => {
    setProblem(null);
    setNote(null);
    setOpen({ kind: "add", personId: forPerson });
  };
  const openMove = (person: CrewPerson) => {
    setJobId(null);
    setEnd(coveringShift(person, minute)?.end ?? offeredEnd(minute));
    setProblem(null);
    setNote(null);
    held.current = heldWrite(mint(Date.now()));
    setOpen({ kind: "move", personId: person.person.id });
  };

  // A write's verdict, seen, felt and said; then what it changed is read again (the add
  // form marks its own).
  const written = async (said: string, write: Write | null) => {
    setOpen(null);
    setProblem(null);
    setNote(said);
    felt("success");
    announce(said);
    if (write !== null) await wrote(write);
  };

  const saveMove = async () => {
    if (api === null || open?.kind !== "move") return refuse("failed");
    if (jobId === null) return refuse("pickJob");
    // The minute is read at the first tap, not when the form opened; a try again with
    // nothing changed sends that same minute under the same id.
    const send = nextSend(
      held.current ?? heldWrite(mint(Date.now())),
      [open.personId, jobId, end],
      wallClock(new Date(), zone).minute,
      () => mint(Date.now()),
    );
    held.current = send;
    const at = send.at;
    setSaving(true);
    try {
      const answer = await api.shift.moveToday.mutate({
        id: send.id,
        userId: open.personId,
        jobId,
        at,
        // Always: with no shift covering the minute the server has no end to inherit.
        expectedEnd: end > at ? end : offeredEnd(at),
      });
      const refusal = refusalOf(answer);
      if (refusal !== null) {
        held.current = answered(send, true, () => mint(Date.now()));
        return refuse(refusal);
      }
      await written(t.crew.form.moved, "move");
    } catch {
      refuse("failed");
    } finally {
      setSaving(false);
    }
  };

  const setLocation = async (id: string) => {
    if (api === null) return refuse("failed");
    setSaving(true);
    setProblem(null);
    try {
      const fix = await currentFix();
      if (fix === null) return refuse("noFix");
      // The place alone: job.setLocation writes nothing the office typed.
      const answer = await api.job.setLocation.mutate({
        jobId: id,
        location: { ...fix, radiusM: SET_RADIUS_M },
      });
      if (answer.result !== "updated") return refuse("failed");
      await written(t.crew.job.set, "locate");
    } catch {
      refuse("failed");
    } finally {
      setSaving(false);
    }
  };

  const problemText = (p: Problem): string =>
    p === "pickPerson"
      ? t.crew.form.pickPerson
      : p === "pickJob"
        ? t.crew.form.pickJob
        : p === "noFix"
          ? t.crew.job.noFix
          : t.crew.refusal[p];
  // A form's refusal: shown under it, felt and said.
  const refuse = (p: Problem) => {
    setProblem(p);
    felt("error");
    announce(problemText(p));
  };
  const said = problem !== null && (
    <Text testID="crew-problem" style={text.attention} accessibilityRole="alert">
      {problemText(problem)}
    </Text>
  );
  const jobChoices =
    openJobs.length === 0 ? (
      <Text style={text.secondary}>{t.crew.form.noJobs}</Text>
    ) : (
      <View accessibilityRole="radiogroup" style={styles.choices}>
        {openJobs.map((j, i) => (
          <Choice
            key={j.id}
            testID={`form-job-${i}`}
            label={j.name}
            chosen={jobId === j.id}
            onPress={() => setJobId(j.id)}
          />
        ))}
      </View>
    );

  const personRow = (
    person: CrewPerson,
    status: CrewStatus,
    index: number,
    prefix: string,
  ) => (
    <Press
      key={`${prefix}-${person.person.id}`}
      testID={`${prefix}-${index}`}
      accessibilityRole="button"
      accessibilityLanguage={speech}
      accessibilityLabel={`${person.person.name}, ${statusLabel(status)}, ${line(person)}`}
      onPress={() => {
        setNote(null);
        setOpen({ kind: "person", id: person.person.id });
      }}
      style={styles.row}
    >
      <View style={styles.fill}>
        {/* The name's own id: at the largest text a row can be taller than the screen, and
            a flow taps the name, which is always in view, not the row's middle. */}
        <Text testID={`${prefix}-${index}-name`} style={text.bodyStrong}>
          {person.person.name}
        </Text>
        <Text style={text.secondary}>{line(person)}</Text>
        {stacked && (
          <StatusPill
            status={status}
            label={statusLabel(status)}
            testID={`${prefix}-${index}-${status}`}
          />
        )}
      </View>
      {!stacked && (
        <StatusPill
          status={status}
          label={statusLabel(status)}
          testID={`${prefix}-${index}-${status}`}
        />
      )}
      <Ionicons name="chevron-forward" size={icon.line} color={color.inkSecondary} />
    </Press>
  );

  // What the one sheet is showing: nothing when its person or jobsite left the answer.
  const sheets = {
    person:
      opened !== null ? { title: opened.person.name, testID: "person-sheet" } : null,
    add: { title: t.crew.form.addTitle, testID: "add-sheet" },
    move:
      opened !== null
        ? {
            title: t.crew.form.moveTitle(opened.person.name),
            testID: "move-sheet",
          }
        : null,
    job:
      openedJob !== null ? { title: openedJob.job.name, testID: "crew-job-sheet" } : null,
    locate:
      openedJob !== null
        ? { title: t.crew.job.confirmTitle, testID: "locate-sheet" }
        : null,
  };
  const sheet = open === null ? null : sheets[open.kind];

  return (
    // The counts stand right under the band, each with its mark: the band carries the
    // title alone here.
    <Screen testID="crew" band={<Band title={t.crew.title} />}>
      <ScrollView contentContainerStyle={styles.page}>
        {/* The counts first, the main fact; then how fresh they are with a small Check now
            beside it, as Week has. "On the clock" counts a person on a break too, as the
            office's Today counts it; the break is also counted on its own. */}
        {crew !== null && counts !== null && (
          <View style={styles.counts}>
            {CREW_STATUSES.map((status) => (
              <StatusPill
                key={status}
                status={status}
                testID={`crew-count-${status}`}
                label={`${status === "working" ? counts.working + counts.break : counts[status]} ${statusLabel(status)}`}
              />
            ))}
          </View>
        )}
        {/* At the largest text the button goes under its line, as on Week (layout.ts). */}
        <View style={huge ? styles.ageStack : styles.age}>
          {/* With no connection the card below says how old the answer kept is. */}
          <Text testID="crew-age" style={[text.secondary, !huge && styles.fill]}>
            {crew !== null
              ? t.week.updated(age(Math.max(0, now - crew.asOf.getTime()), t.age))
              : kept.failed
                ? ""
                : t.loading}
          </Text>
          <Button
            testID="crew-refresh"
            kind="secondary"
            label={kept.reading ? t.sync.checking : t.crew.refresh}
            disabled={kept.reading}
            onPress={() => void kept.refresh()}
          />
        </View>
        {kept.failed && (
          <KeptOffline
            testID="crew-offline"
            at={kept.at}
            timeZone={zone}
            nothing={t.crew.offline}
          />
        )}
        {crew !== null && (
          <>
            {crew.earlier.length > 0 && (
              <View testID="crew-earlier" style={[styles.card, styles.attention]}>
                <Text style={text.bodyStrong}>{t.crew.earlierTitle}</Text>
                {crew.earlier.map((e, i) => {
                  const chat = whatsAppLink(e.person.phone);
                  return (
                    <View key={e.person.id} style={styles.earlier}>
                      <View style={styles.fill}>
                        <Text style={text.bodyStrong}>{e.person.name}</Text>
                        <Text style={text.secondary}>
                          {t.crew.earlierRow(
                            nameOf(e.jobId),
                            dayName(e.sinceDay, language),
                          )}
                        </Text>
                      </View>
                      {chat !== null && (
                        <WhatsAppButton
                          testID={`crew-earlier-whatsapp-${i}`}
                          spoken={t.crew.person.whatsAppSpoken(e.person.name)}
                          onPress={() =>
                            void Linking.openURL(chat).catch(() => undefined)
                          }
                        />
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {/* The shared pair: side by side, and one above the other at the largest text,
                so "Por persona" is never broken inside itself. */}
            <Pair>
              {(["person", "job"] as const).map((which) => (
                <Side key={which}>
                  <Button
                    testID={`crew-view-${which}`}
                    kind={view === which ? "primary" : "secondary"}
                    selected={view === which}
                    label={which === "person" ? t.crew.byPerson : t.crew.byJob}
                    onPress={() => setView(which)}
                  />
                </Side>
              ))}
            </Pair>

            {crew.people.length === 0 && (
              <Text testID="crew-empty" style={text.secondary}>
                {t.crew.empty}
              </Text>
            )}

            {view === "person" && crew.people.length > 0 && (
              <View style={styles.list}>
                {crew.people.map((p, i) =>
                  personRow(p, crewStatus(p, minute), i, "crew-person"),
                )}
              </View>
            )}

            {view === "job" &&
              groups.map((g, i) => (
                <Press
                  key={g.job.id}
                  testID={`crew-job-${i}`}
                  accessibilityRole="button"
                  accessibilityLanguage={speech}
                  accessibilityLabel={[
                    g.job.name,
                    ...[...g.here, ...g.scheduled].map(
                      ({ person, status }) =>
                        `${person.person.name}, ${statusLabel(status)}`,
                    ),
                  ].join(", ")}
                  onPress={() => {
                    setNote(null);
                    setOpen({ kind: "job", id: g.job.id });
                  }}
                  style={styles.card}
                >
                  <View style={styles.jobHead}>
                    {/* Its own id, as a person row's name has: a flow taps it, never the
                        middle of a card that can be taller than the screen. */}
                    <Text
                      testID={`crew-job-${i}-name`}
                      style={[text.bodyStrong, styles.fill]}
                    >
                      {g.job.name}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={icon.line}
                      color={color.inkSecondary}
                    />
                  </View>
                  {[...g.here, ...g.scheduled].map(({ person, status }) => (
                    <View
                      key={person.person.id}
                      style={stacked ? styles.jobPersonStacked : styles.jobPerson}
                    >
                      <Text style={[text.body, !stacked && styles.fill]}>
                        {person.person.name}
                      </Text>
                      <StatusPill
                        status={status}
                        label={statusLabel(status)}
                        testID={`crew-job-${i}-${status}`}
                      />
                    </View>
                  ))}
                </Press>
              ))}

            {/* The screen's main button. With no connection nothing can be changed:
                greyed, and said why. */}
            <Button
              testID="crew-add"
              label={t.crew.addAny}
              disabled={kept.failed}
              onPress={() => openAdd(null)}
            />
            {kept.failed && (
              <Text testID="crew-needs-connection" style={text.secondary}>
                {t.kept.needsConnection}
              </Text>
            )}
          </>
        )}
      </ScrollView>
      <Toast toast={toast} onClose={dismiss} />

      {/* One sheet, whose content changes: two modals trading places do not both show. */}
      <Sheet
        visible={sheet !== null}
        onClose={close}
        title={sheet?.title ?? ""}
        testID={sheet?.testID ?? "crew-sheet"}
      >
        {open?.kind === "person" && (
          <>
            {opened !== null && open?.kind === "person" && (
              <>
                {/* From the large text class the sentence goes under its pill: beside it,
                    it is pressed to a syllable a line. */}
                <View style={stacked ? styles.sheetStatusStacked : styles.sheetStatus}>
                  <StatusPill
                    status={crewStatus(opened, minute)}
                    label={statusLabel(crewStatus(opened, minute))}
                    testID={`person-status-${crewStatus(opened, minute)}`}
                  />
                  {opened.clock.status !== "off" && (
                    <Text style={[text.secondary, !stacked && styles.fill]}>
                      {t.crew.person.at(nameOf(opened.clock.jobId))} ·{" "}
                      {t.today.since(timeOfDay(opened.clock.since, zone, language))}
                    </Text>
                  )}
                </View>
                <Text testID="person-hours" style={text.body}>
                  {t.today.hoursToday(duration(workedNow(opened)))}
                </Text>
                <Text style={text.label}>{t.crew.person.shifts}</Text>
                {opened.shifts.length === 0 ? (
                  <Text testID="person-no-shifts" style={text.secondary}>
                    {t.crew.person.noShifts}
                  </Text>
                ) : (
                  opened.shifts.map((s, i) => (
                    <Text key={s.id} testID={`person-shift-${i}`} style={text.body}>
                      {`${nameOf(s.jobId)}\n${timeRange(s.start, s.end)}`}
                    </Text>
                  ))
                )}
                {whatsAppLink(opened.person.phone) === null ? (
                  <Text testID="person-no-phone" style={text.secondary}>
                    {t.crew.person.noPhone}
                  </Text>
                ) : (
                  <WhatsAppButton
                    testID="person-whatsapp"
                    label
                    spoken={t.crew.person.whatsAppSpoken(opened.person.name)}
                    onPress={() =>
                      void Linking.openURL(whatsAppLink(opened.person.phone)!).catch(
                        () => undefined,
                      )
                    }
                  />
                )}
                <Button
                  testID="person-add"
                  kind="secondary"
                  label={t.crew.person.add}
                  disabled={kept.failed}
                  onPress={() => openAdd(opened.person.id)}
                />
                <Button
                  testID="person-move"
                  kind="secondary"
                  label={t.crew.person.move}
                  disabled={kept.failed}
                  onPress={() => openMove(opened)}
                />
              </>
            )}
            <Button
              testID="person-close"
              kind="secondary"
              label={t.crew.person.close}
              onPress={close}
            />
          </>
        )}
        {open?.kind === "add" && (
          // Schedule's own form, for today (ui/add-shift.tsx).
          <AddShiftForm
            day={today}
            now={{ day: today, minute }}
            person={
              open.personId === null
                ? null
                : {
                    id: open.personId,
                    name:
                      crew?.people.find((p) => p.person.id === open.personId)?.person
                        .name ?? "",
                  }
            }
            jobs={openJobs}
            onAdded={() => void written(t.crew.form.added, null)}
            onCancel={close}
          />
        )}
        {open?.kind === "move" && (
          <>
            {open?.kind === "move" && opened !== null && (
              <>
                <Text testID="move-from" style={text.body}>
                  {t.crew.form.moveFrom(wallTime(minute, language))}
                </Text>
                <Text style={text.label}>{t.crew.form.job}</Text>
                {jobChoices}
                {covering !== null ? (
                  // The new shift takes the end of the one they are on: said, not asked.
                  <Text testID="move-end-kept" style={text.body}>
                    {t.crew.form.moveEndKept(wallTime(covering.end, language))}
                  </Text>
                ) : (
                  <TimeStepper
                    testID="form-end"
                    label={t.crew.form.end}
                    value={end}
                    language={language}
                    earlier={t.crew.form.earlier(t.crew.form.end)}
                    later={t.crew.form.later(t.crew.form.end)}
                    onChange={(next) => setEnd(next > minute ? next : end)}
                  />
                )}
                <Text style={text.secondary}>{t.crew.form.moveTell}</Text>
                {said}
                <Button
                  testID="form-save"
                  label={saving ? t.saving : t.crew.form.moveSave}
                  disabled={saving}
                  onPress={() => void saveMove()}
                />
              </>
            )}
            <Button
              testID="form-cancel"
              kind="secondary"
              label={t.crew.form.cancel}
              onPress={close}
            />
          </>
        )}
        {open?.kind === "job" && (
          <>
            {open?.kind === "job" && openedJob !== null && (
              <>
                <Text style={text.label}>{t.crew.job.here}</Text>
                {openedJob.here.length === 0 ? (
                  <Text testID="job-nobody" style={text.secondary}>
                    {t.crew.job.nobodyHere}
                  </Text>
                ) : (
                  openedJob.here.map(({ person, status }, i) =>
                    personRow(person, status, i, "job-here"),
                  )
                )}
                {openedJob.scheduled.length > 0 && (
                  <>
                    <Text style={text.label}>{t.crew.job.scheduled}</Text>
                    {openedJob.scheduled.map(({ person, status }, i) =>
                      personRow(person, status, i, "job-scheduled"),
                    )}
                  </>
                )}
                <Text style={text.label}>{t.today.job.address}</Text>
                {openedJob.job.address === null ? (
                  <Text style={text.secondary}>{t.today.job.noAddress}</Text>
                ) : (
                  <>
                    <Text testID="crew-job-address" style={text.body} selectable>
                      {openedJob.job.address}
                    </Text>
                    <Button
                      testID="crew-job-maps"
                      kind="secondary"
                      label={t.today.job.openMaps}
                      onPress={() =>
                        void Linking.openURL(
                          mapsLink(openedJob.job.address!, Platform.OS),
                        ).catch(() => undefined)
                      }
                    />
                  </>
                )}
                <Text
                  testID={
                    openedJob.job.location === null ? "job-not-located" : "job-located"
                  }
                  style={text.secondary}
                >
                  {openedJob.job.location === null
                    ? t.crew.job.notLocated
                    : t.crew.job.located}
                </Text>
                <Button
                  testID="job-set-location"
                  kind="secondary"
                  label={t.crew.job.setLocation}
                  disabled={kept.failed}
                  onPress={() => {
                    setProblem(null);
                    setOpen({ kind: "locate", id: openedJob.job.id });
                  }}
                />
              </>
            )}
            <Button
              testID="crew-job-close"
              kind="secondary"
              label={t.crew.person.close}
              onPress={close}
            />
          </>
        )}
        {open?.kind === "locate" && (
          <>
            {open?.kind === "locate" && openedJob !== null && (
              <>
                <Text testID="locate-body" style={text.body}>
                  {t.crew.job.confirmBody(openedJob.job.name, SET_RADIUS_M)}
                </Text>
                {said}
                <Button
                  testID="locate-confirm"
                  label={saving ? t.crew.job.locating : t.crew.job.confirm}
                  disabled={saving}
                  onPress={() => void setLocation(openedJob.job.id)}
                />
              </>
            )}
            <Button
              testID="locate-cancel"
              kind="secondary"
              label={t.crew.form.cancel}
              onPress={close}
            />
          </>
        )}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { gap: space[4], paddingBottom: space[6] },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  // A count never runs past the screen: at the largest text its words wrap inside it.
  pill: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: size.radiusPill,
  },
  pillText: { fontWeight: "600", flexShrink: 1 },
  card: {
    gap: space[2],
    padding: space[4],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  attention: { borderColor: color.attentionInk },
  // The button's logo grows with the text: where it no longer fits beside the name it goes
  // under it.
  earlier: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[3],
  },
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
  jobHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  jobPerson: { flexDirection: "row", alignItems: "center", gap: space[2] },
  jobPersonStacked: { alignItems: "flex-start", gap: space[1] },
  sheetStatus: { flexDirection: "row", alignItems: "center", gap: space[2] },
  sheetStatusStacked: { alignItems: "flex-start", gap: space[2] },
  choices: { gap: space[2] },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.target,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  chosen: { borderColor: color.action, backgroundColor: color.actionTint },
  stepper: { gap: space[1] },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  step: {
    width: size.primary,
    height: size.target,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  time: { flex: 1, textAlign: "center", fontVariant: ["tabular-nums"] },
});
