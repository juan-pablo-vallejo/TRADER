// Today: the clock, around one button. What it shows comes from the phone's own store (the
// last pull and the entries captured since), so it opens and works with no signal. A tap
// writes to the store and returns; sending is the sync layer's. The server decides what
// counts: of the entries it refused, the newest nobody has answered is said here with its
// reason, and opens the chip's list of them all. A tap on a notification's offer
// (arrival.tsx) lands here answered as a tap on the button is. Clock out asks once; nothing
// else asks. The timer is spoken as hours and minutes, and its size grows with the phone's
// text only as far as the screen's width.
import { wallClock, whatsAppLink } from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, ScrollView, StyleSheet, type TextStyle, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useArrival } from "../../arrival";
import { announce, felt } from "../../feedback";
import { duration, wallTime } from "../../format";
import { useSpeech, useStrings } from "../../i18n";
import { lastReading } from "../../location";
import type { Captured } from "../../sync/capture";
import { offerAt, type Tap } from "../../sync/clock";
import { entryWhen, whyRefused } from "../../sync/entry";
import { useSync } from "../../sync/provider";
import {
  clockWords,
  jobOffered,
  jobsToStart,
  noShiftWords,
  nothingLoaded,
  oneTapSwitch,
  sessionWorkedMs,
  spokenTimer,
  tapHold,
  timer,
  unanswered,
  workedOn,
} from "../../sync/today";
import { border, color, icon, lift, size, space, type } from "../../theme";
import { useLayout } from "../../layout";
import { AdminToday } from "../../ui/admin-today";
import { Band } from "../../ui/band";
import { Button, Pair, Screen, Side, text } from "../../ui/controls";
import { JobSheet, type JobFacts } from "../../ui/job-sheet";
import { Sheet } from "../../ui/sheet";
import { SignInAgain } from "../../ui/sign-in-again";
import { SyncChip } from "../../ui/sync-chip";
import { Press } from "../../ui/press";
import { Text } from "../../ui/text";
import { WhatsAppButton } from "../../ui/whatsapp-button";

// How long the check mark stays after a tap was saved.
const CAPTURED_MS = 1600;
// How far the timer grows with the phone's text size.
const TIMER_GROWS = 1.25;

export default function Today() {
  const { t, language } = useStrings();
  const speech = useSpeech();
  // At the largest text the clock leaves the band for the page, and the foot's buttons
  // scroll with it (layout.ts).
  const huge = useLayout().text === "huge";
  const { snapshot, records, clock, last, refused, tap, sync } = useSync();
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState<"clock-out" | "switch" | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  // The chip's sheet, which the line on a refused entry opens too.
  const [listed, setListed] = useState(false);
  const [captured, setCaptured] = useState(false);
  // A tap the store would not write: said until the next tap.
  const [notSaved, setNotSaved] = useState(false);
  const capturedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // For a second after a tap is saved the clock's buttons do nothing (today.ts, tapHold).
  const [hold] = useState(() => tapHold(() => Date.now()));
  // The second moves the timer while the clock runs; the minute moves the offer and the
  // hours otherwise. Nothing else on the screen needs a clock.
  const [now, setNow] = useState(() => Date.now());
  const running = clock.status === "working";
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), running ? 1000 : 20_000);
    return () => clearInterval(tick);
  }, [running]);
  useEffect(
    () => () => {
      if (capturedTimer.current !== null) clearTimeout(capturedTimer.current);
    },
    [],
  );

  // What a capture answered: "Saved on this phone", a short haptic and the same words
  // spoken; or the store's refusal, said, felt as an error and spoken. A tap here and a tap
  // on an offer (arrival.tsx) are answered alike.
  const after = (done: Captured) => {
    setNotSaved(done === "failed");
    if (done === "failed") {
      setCaptured(false);
      felt("error");
      announce(t.today.notSaved);
      return;
    }
    if (done !== "saved") return;
    hold.saved();
    setCaptured(true);
    if (capturedTimer.current !== null) clearTimeout(capturedTimer.current);
    capturedTimer.current = setTimeout(() => setCaptured(false), CAPTURED_MS);
    felt("success");
    // Spoken on both phones: a live region alone is Android's, and the iPhone says nothing.
    announce(t.today.captured);
  };
  // A tap on an offer: the same answer as the button's, or one line on why nothing was
  // recorded, said until the next tap.
  const arrival = useArrival();
  const [nothingWhy, setNothingWhy] = useState<string | null>(null);
  const note = arrival.note;
  useEffect(() => {
    if (note === null) return;
    arrival.clearNote();
    if (note.kind === "nothing") {
      const said = t.arrival.nothing[note.reason];
      setNothingWhy(said);
      announce(said);
      return;
    }
    setNothingWhy(null);
    after(note.kind === "saved" ? "saved" : "failed");
    // `after` and `t` are read as they are when the note lands.
  }, [note]);

  const data = snapshot?.data ?? null;
  const zone = data?.company.timezone ?? "UTC";
  const at = useMemo(() => wallClock(new Date(now), zone), [now, zone]);

  if (snapshot === null || data === null) {
    const reason = nothingLoaded(last, refused);
    const said = {
      offline: t.today.nothingLoaded.offline,
      failed: t.today.nothingLoaded.failed,
      update: t.today.nothingLoaded.update,
      paused: t.today.nothingLoaded.paused,
      sign_in: t.today.nothingLoaded.signIn,
    };
    return (
      <Screen testID="today">
        <View style={styles.head}>
          <Text style={text.title} accessibilityRole="header">
            {t.today.title}
          </Text>
          <SyncChip />
        </View>
        {reason === null ? (
          <Text testID="today-loading" style={text.body}>
            {t.loading}
          </Text>
        ) : (
          <>
            <Text
              testID={`today-failed-${reason}`}
              style={text.attention}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {said[reason]}
            </Text>
            {/* Trying again cannot update the app, nor have a refused sign-in taken. */}
            {reason === "sign_in" ? (
              <SignInAgain testID="today-sign-in-again" />
            ) : (
              reason !== "update" && (
                <Button
                  testID="today-retry"
                  kind="secondary"
                  label={t.retry}
                  onPress={() => void sync()}
                />
              )
            )}
          </>
        )}
      </Screen>
    );
  }

  // Every job the last pull named, a shift's own included: what a card and a sheet show.
  const facts = new Map<string, JobFacts>();
  for (const s of data.shifts) facts.set(s.job.id, s.job);
  for (const j of data.jobs) facts.set(j.id, j);
  const nameOf = (jobId: string) => facts.get(jobId)?.name ?? "—";

  const jobs = jobsToStart(data);
  const offer = data.scheduleEnforced ? offerAt(data.shifts, at.day, at.minute) : null;

  // Where a start or a switch would go: the eligible shift's jobsite under the schedule,
  // the picked jobsite without it (the only one, when there is only one).
  const current = clock.status === "off" ? null : clock.jobId;
  const choices = jobs.filter((job) => job.id !== current);
  // Without the schedule a clock-in names the shift's job, else the jobsite the phone stands
  // in, else the only one (today.ts, jobOffered); the person can still pick another.
  const offered =
    offer !== null
      ? null
      : jobOffered({
          choices,
          shifts: data.shifts,
          day: at.day,
          minute: at.minute,
          picked,
          reading: clock.status === "off" ? lastReading(now) : null,
          clockOff: clock.status === "off",
        });
  const target =
    offer !== null
      ? offer.kind === "eligible" && offer.shift.job.id !== current
        ? offer.shift.job.id
        : null
      : (offered?.jobId ?? null);
  // Under the schedule a switch has one place to go, and one tap names it and makes it;
  // without it, the person chooses.
  const switchTo: string[] =
    offer !== null ? (target === null ? [] : [target]) : choices.map((job) => job.id);
  const switchOne = oneTapSwitch(switchTo, offer !== null);

  // The day's hours count the running clock from the same marks as the timer (today.ts).
  const workedToday = workedOn(data, records, at.day, now);
  const session = sessionWorkedMs(data, records, clock, now);
  // What is said of a clock that is on, its running break and an earlier day's included.
  const words =
    clock.status === "off"
      ? null
      : clockWords(
          { data, records, clock, job: nameOf(clock.jobId), now },
          language,
          t.today,
        );
  const earlier = words?.earlier ?? null;

  // One capture: written to the store, answered with "Saved on this phone", a short haptic
  // and the same words spoken.
  // Neither waits on the network, and a phone with no haptics simply stays quiet. A write
  // the store refused is said, felt as an error and spoken; it was reported (capture.ts).
  const capture = async (what: Tap) => {
    setNothingWhy(null);
    after(await tap(what));
  };
  // A press on one of the clock's buttons, those of its two sheets included. A tap on an
  // offer is confirmed by a face or a finger, and is never held (arrival.tsx).
  const press = (act: () => void) => () => hold.press(act);

  // The card's job: the one the clock is on; else the one a start would go to.
  const cardJob = current ?? target;
  const card = cardJob === null ? null : (facts.get(cardJob) ?? null);
  const shift =
    offer?.kind === "eligible" && offer.shift.job.id === cardJob ? offer.shift : null;
  // The way to the office, where it has set a number: under a sentence that names WhatsApp the
  // logo alone, under any other its words too.
  const officeChat = whatsAppLink(data.company.phone);
  const askOffice = (testID: string, label: boolean) =>
    officeChat !== null && (
      <WhatsAppButton
        testID={testID}
        label={label}
        spoken={t.today.whatsAppSpoken}
        onPress={() => void Linking.openURL(officeChat).catch(() => undefined)}
      />
    );
  const spoken = spokenTimer(session);
  // What is said in place of a clock-in, where the schedule gives none.
  const noShift =
    offer !== null && offer.kind !== "eligible" && clock.status === "off"
      ? noShiftWords(offer, { pulledAt: snapshot.pulledAt, now, refused }, language, t)
      : null;
  const sheetJob = opened === null ? null : (facts.get(opened) ?? null);
  const refusal = unanswered(data, records);
  // As the list writes it, less the job.
  const refusedWhen = refusal === null ? [] : entryWhen(refusal, zone, language, t.entry);
  const refusedWhy = refusal === null ? "" : whyRefused(refusal, clock, t.entry);

  // The clock's state and its timer, on the navy band.
  const clockPart = (onNavy: boolean) =>
    clock.status === "off" ? (
      <Text testID="clock-off" style={[text.body, onNavy && styles.onNavy]}>
        {t.today.off}
      </Text>
    ) : (
      <>
        <View style={styles.statusLine}>
          {/* Crew's marks and tones for the same two states: a break is the pause mark in
              the neutral ink, on the clock the clock in the active ink. */}
          <Ionicons
            name={clock.status === "paused" ? "pause-circle" : "time"}
            size={icon.line}
            color={
              onNavy
                ? color.onAction
                : clock.status === "paused"
                  ? color.neutralInk
                  : color.activeInk
            }
          />
          <Text
            testID={`clock-${clock.status}`}
            style={[text.bodyStrong, onNavy && styles.onNavy]}
          >
            {clock.status === "paused" ? t.today.onBreak : t.today.onTheClock}
          </Text>
          {words !== null && words.since !== null && (
            <Text
              testID="clock-since"
              style={[text.secondary, onNavy && styles.onNavySoft]}
            >
              {words.since}
            </Text>
          )}
        </View>
        <Text
          testID="clock-timer"
          accessibilityRole="timer"
          accessibilityLabel={t.today.timerSpoken(spoken.hours, spoken.minutes)}
          // At the phone's largest text "10:00:00" at 56 pt grown with it would run past
          // the screen: it grows a quarter at most, and shrinks to its one line.
          maxFontSizeMultiplier={TIMER_GROWS}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[
            styles.timer,
            clock.status === "paused" && styles.timerPaused,
            onNavy && styles.onNavy,
          ]}
        >
          {timer(session)}
        </Text>
      </>
    );

  // Under the band: the clock's state at the largest text, the day's hours, and the mark
  // after a tap. The mark looks as the chip's Saved on phone does, never as Sent: a tap is
  // saved on this phone, and sending is the chip's to say.
  const statusPart = (
    <View style={styles.status}>
      {huge && clockPart(false)}
      <View style={styles.statusLine}>
        <Text testID="today-hours" style={text.secondary}>
          {t.today.hoursToday(duration(workedToday))}
        </Text>
        {captured && (
          <View
            testID="capture-saved"
            accessibilityLabel={t.today.captured}
            style={styles.statusLine}
          >
            <Ionicons
              name="phone-portrait-outline"
              size={icon.line}
              color={color.neutralInk}
            />
            <Text style={[text.secondary, { color: color.neutralInk }]}>
              {t.today.captured}
            </Text>
          </View>
        )}
      </View>
      {notSaved && (
        <Text testID="capture-not-saved" style={text.attention} accessibilityRole="alert">
          {t.today.notSaved}
        </Text>
      )}
      {nothingWhy !== null && (
        <Text testID="arrival-nothing" style={text.attention} accessibilityRole="alert">
          {nothingWhy}
        </Text>
      )}
    </View>
  );

  // The foot of the screen: the one button, and what goes beneath it.
  const foot = (
    <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, space[2]) }]}>
      {clock.status === "off" && noShift === null && (
        <Button
          testID="clock-in"
          label={target === null ? t.today.clockIn : t.today.clockInAt(nameOf(target))}
          disabled={target === null}
          onPress={press(() => {
            if (target !== null) void capture({ action: "start", jobId: target });
          })}
        />
      )}
      {/* Chosen because the phone stands in it: said, with the way to change it. */}
      {clock.status === "off" &&
        noShift === null &&
        target !== null &&
        offered?.by === "place" && (
          <Text testID="clock-in-place" style={[text.secondary, styles.why]}>
            {t.today.atPlace(nameOf(target))}
          </Text>
        )}
      {/* A disabled button says why: no job is chosen yet. */}
      {clock.status === "off" &&
        noShift === null &&
        target === null &&
        jobs.length > 0 && (
          <Text testID="clock-in-why" style={[text.secondary, styles.why]}>
            {t.today.pickToClockIn}
          </Text>
        )}
      {noShift !== null && askOffice("whatsapp-office", false)}
      {/* On the clock or on a break, Clock out keeps its place and its look: the main
          button, last at the foot. Above it the break's button changes, Start break to End
          break, beside Switch job while working. */}
      {clock.status === "working" && (
        <Pair choice={false}>
          <Side>
            <Button
              testID="clock-pause"
              kind="secondary"
              label={t.today.pause}
              onPress={press(() => void capture({ action: "pause" }))}
            />
          </Side>
          {switchTo.length > 0 && (
            <Side>
              <Button
                testID="clock-switch"
                kind="secondary"
                label={
                  switchOne === null
                    ? t.today.switchJob
                    : t.today.switchTo(nameOf(switchOne))
                }
                onPress={press(() =>
                  switchOne === null
                    ? setAsking("switch")
                    : void capture({ action: "switch", jobId: switchOne }),
                )}
              />
            </Side>
          )}
        </Pair>
      )}
      {clock.status === "paused" && (
        <Button
          testID="clock-resume"
          kind="secondary"
          label={t.today.resume}
          onPress={press(() => void capture({ action: "resume" }))}
        />
      )}
      {clock.status !== "off" && (
        <Button
          testID="clock-out"
          label={earlier === null ? t.today.clockOut : t.today.clockOutNow}
          onPress={press(() => setAsking("clock-out"))}
        />
      )}
    </View>
  );

  // An admin's Today is the office's at a glance: what needs attention, never a clock-in.
  if (data?.me.role === "admin") return <AdminToday />;

  return (
    <Screen
      testID="today"
      band={
        <Band
          title={t.today.title}
          beside={<SyncChip sheet={{ open: listed, setOpen: setListed }} />}
        >
          {!huge && <View style={styles.status}>{clockPart(true)}</View>}
        </Band>
      }
    >
      <ScrollView style={styles.fill} contentContainerStyle={styles.page}>
        {refusal !== null && (
          <Press
            testID="today-refused"
            accessibilityRole="button"
            accessibilityLabel={`${refusedWhen.join(", ")}: ${refusedWhy}`}
            onPress={() => setListed(true)}
            style={[styles.said, styles.refused]}
          >
            <Ionicons name="alert-circle" size={icon.line} color={color.problemInk} />
            <View style={styles.fill}>
              <Text style={text.bodyStrong}>{refusedWhen.join(" · ")}</Text>
              <Text style={text.attention}>{refusedWhy}</Text>
            </View>
            <Ionicons name="chevron-forward" size={icon.line} color={color.problemInk} />
          </Press>
        )}

        {earlier !== null && (
          <View testID="today-earlier" style={styles.said} accessibilityRole="alert">
            <Ionicons name="alert-circle" size={icon.line} color={color.attentionInk} />
            <View style={styles.earlier}>
              <Text testID="today-earlier-text" style={[text.body, styles.earlierText]}>
                {earlier}
              </Text>
              {askOffice("today-earlier-whatsapp", true)}
            </View>
          </View>
        )}

        {/* At the largest text the band holds only its title: the status and the clock
            open the page, before the job's card. */}
        {huge && statusPart}

        {card !== null && (
          <Press
            testID="job-card"
            accessibilityRole="button"
            accessibilityLanguage={speech}
            accessibilityLabel={[
              card.name,
              card.address,
              shift !== null && clock.status === "off"
                ? t.today.shiftHours(
                    wallTime(shift.start, language),
                    wallTime(shift.end, language),
                  )
                : null,
            ]
              .filter((part) => part !== null)
              .join(", ")}
            onPress={() => setOpened(card.id)}
            style={styles.card}
          >
            <View style={styles.cardHead}>
              <Text style={[text.heading, styles.fill]}>{card.name}</Text>
              <Ionicons
                name="chevron-forward"
                size={icon.line}
                color={color.inkSecondary}
              />
            </View>
            {card.address !== null && <Text style={text.secondary}>{card.address}</Text>}
            {shift !== null && clock.status === "off" && (
              <Text testID="offer-eligible" style={text.bodyStrong}>
                {t.today.shiftHours(
                  wallTime(shift.start, language),
                  wallTime(shift.end, language),
                )}
              </Text>
            )}
          </Press>
        )}

        {!huge && statusPart}

        {noShift !== null && (
          <View>
            <Text testID={`offer-${noShift.kind}`} style={text.body}>
              {noShift.said}
            </Text>
            {noShift.old !== null && (
              <Text testID="today-stale" style={text.attention} accessibilityRole="alert">
                {noShift.old}
              </Text>
            )}
          </View>
        )}

        {offer === null && clock.status === "off" && (
          <>
            <Text style={text.label}>{t.today.jobs}</Text>
            {jobs.length === 0 ? (
              <Text testID="today-empty" style={text.body}>
                {t.today.noJobs}
              </Text>
            ) : (
              <View testID="job-list" accessibilityRole="radiogroup" style={styles.list}>
                {jobs.map((job, index) => {
                  const chosen = job.id === target;
                  return (
                    <Press
                      key={job.id}
                      testID={`job-row-${index}`}
                      accessibilityRole="radio"
                      accessibilityLanguage={speech}
                      accessibilityLabel={[job.name, job.address]
                        .filter((part) => part !== null)
                        .join(", ")}
                      accessibilityState={{ selected: chosen }}
                      onPress={() => setPicked(job.id)}
                      style={[styles.row, chosen && styles.chosen]}
                    >
                      <Ionicons
                        name={chosen ? "radio-button-on" : "radio-button-off"}
                        size={icon.row}
                        color={chosen ? color.action : color.controlBorder}
                      />
                      <View style={styles.fill}>
                        <Text style={text.bodyStrong}>{job.name}</Text>
                        {job.address !== null && (
                          <Text style={text.secondary}>{job.address}</Text>
                        )}
                      </View>
                    </Press>
                  );
                })}
              </View>
            )}
          </>
        )}
        {huge && foot}
      </ScrollView>
      {!huge && foot}

      {/* Clock out asks once, naming the job, the time worked and a running break. A session
          from an earlier day has the way to the office here too, after the clock-out as its
          words put it. */}
      <Sheet
        visible={asking === "clock-out" && clock.status !== "off"}
        onClose={() => setAsking(null)}
        title={t.today.clockOutTitle}
        testID="clock-out-sheet"
      >
        {words !== null && (
          <Text testID="clock-out-body" style={text.body}>
            {words.clockOut}
          </Text>
        )}
        <Button
          testID="clock-out-confirm"
          label={t.today.clockOut}
          onPress={press(() => {
            setAsking(null);
            void capture({ action: "end" });
          })}
        />
        {earlier !== null && askOffice("clock-out-whatsapp", true)}
        <Button
          testID="clock-out-cancel"
          kind="secondary"
          label={t.today.keepWorking}
          onPress={() => setAsking(null)}
        />
      </Sheet>

      {/* Switch job: the choosing is the question; the tap on a jobsite is the answer. */}
      <Sheet
        visible={asking === "switch" && clock.status === "working"}
        onClose={() => setAsking(null)}
        title={t.today.switchTitle}
        testID="switch-sheet"
      >
        {switchTo.map((jobId, index) => (
          <Button
            key={jobId}
            testID={`switch-row-${index}`}
            kind="secondary"
            label={nameOf(jobId)}
            onPress={press(() => {
              setAsking(null);
              setPicked(null);
              void capture({ action: "switch", jobId });
            })}
          />
        ))}
        <Button
          testID="switch-cancel"
          kind="secondary"
          label={t.today.job.close}
          onPress={() => setAsking(null)}
        />
      </Sheet>

      <JobSheet job={sheetJob} onClose={() => setOpened(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { gap: space[2] },
  page: { gap: space[4], paddingBottom: space[4] },
  // What a person must act on, at the head of the page: a session left open, in the
  // attention tone; a refused entry, in the chip's tone for it.
  said: {
    flexDirection: "row",
    gap: space[2],
    padding: space[3],
    borderRadius: size.radiusCard,
    backgroundColor: color.attentionTint,
  },
  refused: { alignItems: "center", backgroundColor: color.problemTint },
  earlier: { flex: 1, gap: space[2] },
  earlierText: { color: color.attentionInk },
  card: {
    ...lift,
    gap: space[1],
    padding: space[4],
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  status: { gap: space[1] },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    flexWrap: "wrap",
  },
  timer: {
    ...(type.timer as TextStyle),
    color: color.ink,
    fontVariant: ["tabular-nums"],
  },
  timerPaused: { color: color.inkSecondary },
  onNavy: { color: color.onAction },
  onNavySoft: { color: color.onBrandNavySoft },
  list: { gap: space[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    ...lift,
    minHeight: size.target,
    padding: space[3],
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  chosen: { borderColor: color.action, backgroundColor: color.actionTint },
  foot: { gap: space[2] },
  why: { textAlign: "center" },
});
