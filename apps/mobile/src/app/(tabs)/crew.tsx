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
import { Linking, Platform, StyleSheet, View } from "react-native";

import { bandCounts, READS, type Write } from "../../admin/kept";
import { useAdminApi, useKept, useWrote } from "../../admin/kept-provider";
import { announce, felt } from "../../feedback";
import { dayName, duration, wallTime } from "../../format";
import { useStrings } from "../../i18n";
import { createMinter } from "../../ids";
import { currentFix } from "../../location";
import {
  byJob,
  clockSince,
  coveringShift,
  answered,
  heldWrite,
  type HeldWrite,
  nextSend,
  noVerdict,
  offeredEnd,
  refusalOf,
  type CrewPerson,
  type Refusal,
} from "../../sync/crew";
import { CYCLE_MS } from "../../sync/clock";
import { useSync } from "../../sync/provider";
import { mapsLink } from "../../sync/today";
import { useLayout } from "../../layout";
import { color, icon, space } from "../../theme";
import { AddShiftForm } from "../../ui/add-shift";
import { AdminBand, AdminHead, Figures } from "../../ui/admin-band";
import { Choice, Pill, TimeStepper } from "../../ui/choice";
import { Button, Labelled, Page, Pair, Screen, Side, text } from "../../ui/controls";
import { Notice } from "../../ui/notice";
import { Card, Chevron, Row } from "../../ui/rows";
import { Sheet } from "../../ui/sheet";
import { Toast, type ToastState } from "../../ui/toast";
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

type Problem = Refusal | "unknown" | "pickPerson" | "pickJob" | "noFix";

// A tone and an icon per status: never color alone, the word is always beside them.
const TONE: Record<
  CrewStatus,
  { ink: string; tint: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  working: { ink: color.activeInk, tint: color.activeTint, icon: "time" },
  // A break: the pause mark and the neutral tone, as a worker's Today draws it.
  break: { ink: color.neutralInk, tint: color.neutralTint, icon: "pause-circle" },
  late: { ink: color.attentionInk, tint: color.attentionTint, icon: "flag" },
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
  // From a large text size a status goes under the name it belongs to: beside it, the
  // pill takes the row and the name is pressed to a letter a line (layout.ts).
  const stacked = useLayout().text !== "default";
  // A shift's hours as Today and Week write them, on a line of their own under the job's
  // name: the catalog's one range, which breaks only between its two times.
  const timeRange = (start: string, end: string): string =>
    t.today.shiftHours(wallTime(start, language), wallTime(end, language));
  const { snapshot, refused, heard } = useSync();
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
      return `${nameOf(person.clock.jobId)}\n${clockSince(person.clock, zone, language, t)}`;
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
  // No answer came: it may have been made, so what it would change is read again. A refused
  // sign-in wrote nothing, and says so instead.
  const unanswered = (error: unknown, write: Write) => {
    void wrote(write);
    refuse(noVerdict(error, "unknown"));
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
      const answer = await heard(
        api.shift.moveToday.mutate({
          id: send.id,
          userId: open.personId,
          jobId,
          at,
          // Always: with no shift covering the minute the server has no end to inherit.
          expectedEnd: end > at ? end : offeredEnd(at),
        }),
      );
      const refusal = refusalOf(answer);
      if (refusal !== null) {
        held.current = answered(send, true, () => mint(Date.now()));
        return refuse(refusal);
      }
      await written(t.crew.form.moved, "move");
    } catch (error) {
      unanswered(error, "move");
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
      const answer = await heard(
        api.job.setLocation.mutate({
          jobId: id,
          location: { ...fix, radiusM: SET_RADIUS_M },
        }),
      );
      if (answer.result !== "updated") return refuse("failed");
      await written(t.crew.job.set, "locate");
    } catch (error) {
      unanswered(error, "locate");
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
    <Notice flag={problem === "unknown"} testID="crew-problem" accessibilityRole="alert">
      {problemText(problem)}
    </Notice>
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
    <Row
      key={`${prefix}-${person.person.id}`}
      testID={`${prefix}-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`${person.person.name}, ${statusLabel(status)}, ${line(person)}`}
      onPress={() => {
        setNote(null);
        setOpen({ kind: "person", id: person.person.id });
      }}
    >
      <View style={[styles.fill, stacked && styles.stacked]}>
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
      <Chevron />
    </Row>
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

  const head = { name: "crew", kept, onRefresh: () => void kept.refresh() };
  const figures = <Figures name="crew" figures={bandCounts(counts, t.crew.status)} />;

  return (
    <Screen
      testID="crew"
      band={
        <AdminBand {...head} title={t.crew.title}>
          {figures}
        </AdminBand>
      }
    >
      <Page>
        <AdminHead {...head} timeZone={zone} nothing={t.crew.offline}>
          {figures}
        </AdminHead>
        {crew !== null && (
          <>
            {crew.earlier.length > 0 && (
              <View testID="crew-earlier" style={styles.earlier}>
                <View style={styles.earlierHead}>
                  <Ionicons name="flag" size={icon.status} color={color.attentionInk} />
                  <Text style={[text.label, styles.fill, styles.attention]}>
                    {t.crew.earlierTitle}
                  </Text>
                </View>
                <Card>
                  {crew.earlier.map((e, i) => {
                    const chat = whatsAppLink(e.person.phone);
                    return (
                      <Row key={e.person.id} style={styles.wraps}>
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
                      </Row>
                    );
                  })}
                </Card>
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
              <Card>
                <Row>
                  <Text testID="crew-empty" style={[text.body, styles.fill]}>
                    {t.crew.empty}
                  </Text>
                </Row>
              </Card>
            )}

            {view === "person" && crew.people.length > 0 && (
              <Card>
                {crew.people.map((p, i) =>
                  personRow(p, crewStatus(p, minute), i, "crew-person"),
                )}
              </Card>
            )}

            {view === "job" &&
              groups.map((g, i) => (
                <Card key={g.job.id}>
                  <Row
                    testID={`crew-job-${i}`}
                    accessibilityRole="button"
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
                    style={styles.job}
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
                      <Chevron />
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
                  </Row>
                </Card>
              ))}

            {/* The screen's main button. With no connection, or a sign-in the server
                refuses, nothing can be changed: greyed, and said why. */}
            <Button
              testID="crew-add"
              label={t.crew.addAny}
              disabled={kept.failed}
              onPress={() => openAdd(null)}
            />
            {kept.failed && (
              <Text testID="crew-needs-connection" style={text.secondary}>
                {refused ? t.today.nothingLoaded.signIn : t.kept.needsConnection}
              </Text>
            )}
          </>
        )}
      </Page>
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
                      {clockSince(opened.clock, zone, language, t)}
                    </Text>
                  )}
                </View>
                <Text testID="person-hours" style={text.body}>
                  {t.today.hoursToday(duration(workedNow(opened)))}
                </Text>
                <Labelled label={t.crew.person.shifts}>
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
                </Labelled>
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
                <Labelled label={t.crew.form.job}>{jobChoices}</Labelled>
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
                <Labelled label={t.crew.job.here}>
                  {openedJob.here.length === 0 ? (
                    <Text testID="job-nobody" style={text.secondary}>
                      {t.crew.job.nobodyHere}
                    </Text>
                  ) : (
                    <Card flat>
                      {openedJob.here.map(({ person, status }, i) =>
                        personRow(person, status, i, "job-here"),
                      )}
                    </Card>
                  )}
                </Labelled>
                {openedJob.scheduled.length > 0 && (
                  <Labelled label={t.crew.job.scheduled}>
                    <Card flat>
                      {openedJob.scheduled.map(({ person, status }, i) =>
                        personRow(person, status, i, "job-scheduled"),
                      )}
                    </Card>
                  </Labelled>
                )}
                <Labelled label={t.today.job.address}>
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
                </Labelled>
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
  // A status under the name is as wide as its words, never the row.
  stacked: { alignItems: "flex-start" },
  attention: { color: color.attentionInk },
  earlier: { gap: space[2] },
  earlierHead: { flexDirection: "row", gap: space[2] },
  // The button's logo grows with the text: where it no longer fits beside the name it goes
  // under it.
  wraps: { flexWrap: "wrap" },
  // A job's own line, then a line a person.
  job: { flexDirection: "column", alignItems: "stretch" },
  jobHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  jobPerson: { flexDirection: "row", alignItems: "center", gap: space[2] },
  jobPersonStacked: { alignItems: "flex-start", gap: space[1] },
  sheetStatus: { flexDirection: "row", alignItems: "center", gap: space[2] },
  sheetStatusStacked: { alignItems: "flex-start", gap: space[2] },
  choices: { gap: space[2] },
});
