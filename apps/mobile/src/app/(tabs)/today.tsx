// Today: the clock, around one button. What it shows comes from the phone's own store (the
// last pull and the entries captured since), so it opens and works with no signal. A tap
// writes to the store and returns; sending is the sync layer's. The server decides what
// counts: of the entries it refused, the newest nobody has answered is said here first, with
// its reason and the way to the office. Under the job stand the day's entries, each with
// where it stands (sync/day-entries.ts). A tap on a notification's offer (arrival.tsx) lands
// here answered as a tap on the button is. Clock out asks once; nothing else asks. The timer
// is spoken as hours and minutes, and its size grows with the phone's text only as far as the
// screen's width.
import { wallClock, whatsAppLink } from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, type TextStyle, View } from "react-native";

import { useArrival } from "../../arrival";
import { announce, felt, useScreenReader } from "../../feedback";
import { dayName, duration, wallTime } from "../../format";
import { useStrings } from "../../i18n";
import { lastReading } from "../../location";
import type { Captured } from "../../sync/capture";
import { offerAt, type Tap } from "../../sync/clock";
import { clockEntry, dayEntries, entryState } from "../../sync/day-entries";
import { whyRefused } from "../../sync/entry";
import { useSync } from "../../sync/provider";
import {
  type Asking,
  askStands,
  clockWords,
  dayHours,
  jobOffered,
  jobsToStart,
  noShiftWords,
  nothingLoaded,
  oneTapSwitch,
  sendingNow,
  sessionWorkedMs,
  spokenTimer,
  tapHold,
  timer,
  unanswered,
} from "../../sync/today";
import { tomorrowShift } from "../../sync/week";
import { border, color, icon, size, space, type } from "../../theme";
import { useLayout } from "../../layout";
import { AdminToday } from "../../ui/admin-today";
import { AskOffice } from "../../ui/ask-office";
import { Band, Fact } from "../../ui/band";
import { ChoiceMark } from "../../ui/choice";
import { Button, Labelled, Page, Screen, text } from "../../ui/controls";
import { DayEntries, EntryRow } from "../../ui/day-entries";
import { JobSheet, type JobFacts } from "../../ui/job-sheet";
import { Notice } from "../../ui/notice";
import { Press } from "../../ui/press";
import { Card, Chevron, Row } from "../../ui/rows";
import { Sheet, SheetAct, SheetPage, SheetRow } from "../../ui/sheet";
import { ShiftCard } from "../../ui/shift-card";
import { SignInAgain } from "../../ui/sign-in-again";
import { SyncChip } from "../../ui/sync-chip";
import { Text } from "../../ui/text";

// How long the check mark stays after a tap was saved.
const CAPTURED_MS = 1600;
// How far the timer grows with the phone's text size.
const TIMER_GROWS = 1.25;

export default function Today() {
  const { t, language } = useStrings();
  // At the largest text the clock leaves the band for the page, and so do the foot's buttons
  // but the main one (layout.ts).
  const layout = useLayout();
  const huge = layout.text === "huge";
  const reader = useScreenReader();
  const { snapshot, records, clock, last, where, syncing, refused, tap, sync } =
    useSync();
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  // Clocked out from the notification while a sheet asks: the sheet goes, for good.
  const asks = askStands(asking, clock.status);
  if (asks !== asking) setAsking(asks);
  const [opened, setOpened] = useState<string | null>(null);
  // Whether the entry the clock's line is about stands whole in the page as it opens.
  const [aboutWhole, setAboutWhole] = useState(true);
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
      <Screen
        testID="today"
        band={
          <Band title={t.today.title} beside={<SyncChip />}>
            <Fact>{null}</Fact>
          </Band>
        }
      >
        <Page>
          {reason === null ? (
            <Text testID="today-loading" style={text.body}>
              {t.loading}
            </Text>
          ) : (
            <>
              <Notice
                flag={reason !== "failed"}
                testID={`today-failed-${reason}`}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
              >
                {said[reason]}
              </Notice>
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
        </Page>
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

  // The card's job: the one the clock is on; else, under the schedule, the one a start would go
  // to. Without the schedule that one is chosen in the list, which says it.
  const cardJob = current ?? (offer === null ? null : target);
  const card = cardJob === null ? null : (facts.get(cardJob) ?? null);
  const shift =
    offer?.kind === "eligible" && offer.shift.job.id === cardJob ? offer.shift : null;
  const shiftHours =
    shift === null || clock.status !== "off"
      ? null
      : t.today.shiftHours(
          wallTime(shift.start, language),
          wallTime(shift.end, language),
        );
  const spoken = spokenTimer(session);
  // What is said in place of a clock-in, where the schedule gives none.
  const noShift =
    offer !== null && offer.kind !== "eligible" && clock.status === "off"
      ? noShiftWords(offer, { pulledAt: snapshot.pulledAt, now, refused }, language, t)
      : null;
  // No shift left today, and with the schedule off no job open: nothing to clock in to.
  const nothing = noShift !== null || (offer === null && jobs.length === 0);
  const tomorrow =
    noShift === null ? null : tomorrowShift(data, at, clock.status === "off");
  const sheetJob = opened === null ? null : (facts.get(opened) ?? null);
  const refusal = unanswered(data, records);
  // The day's entries, but the one that stands over them with its reason.
  const entries = dayEntries({
    data,
    records,
    clock,
    now,
    sending: sendingNow(syncing, where.held),
  }).filter((entry) => entry.id !== refusal?.id);
  const about = clockEntry(entries, clock);
  // The day's hours, where they say more than the timer (today.ts).
  const hours = dayHours(data, records, at.day, now);
  // The entry says when the clock began. The clock's line says it too where that entry is not
  // whole in the page's first view.
  const since =
    huge || refusal !== null || about === null || !aboutWhole
      ? (words?.since ?? null)
      : null;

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
          {since !== null && (
            <Text
              testID="clock-since"
              style={[text.secondary, onNavy && styles.onNavySoft]}
            >
              {since}
            </Text>
          )}
        </View>
        <View style={styles.timerLine}>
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
              onNavy && styles.onNavy,
              clock.status === "paused" &&
                (onNavy ? styles.onNavySoft : styles.timerPaused),
            ]}
          >
            {timer(session)}
          </Text>
          {/* It stands still: these are the hours before the break. Beside it on two lines,
              under it on a small phone and at a larger text. */}
          {clock.status === "paused" && (
            <Text
              style={[
                text.secondary,
                onNavy && styles.onNavySoft,
                layout.text === "default" && !layout.narrow && styles.besideTimer,
              ]}
            >
              {t.today.beforeBreak}
            </Text>
          )}
        </View>
      </>
    );

  // The mark after a tap. It looks as the chip's Saved on phone does, never as Sent: a tap is
  // saved on this phone, and sending is the chip's to say. It stands for its moment where the
  // day's hours do, so the entries under it hold still; at the largest text, under the clock.
  const savedMark = captured && (
    <View
      testID="capture-saved"
      accessibilityLabel={t.today.captured}
      style={styles.statusLine}
    >
      <Ionicons name="phone-portrait-outline" size={icon.line} color={color.neutralInk} />
      <Text style={[text.secondary, { color: color.neutralInk }]}>
        {t.today.captured}
      </Text>
    </View>
  );

  // Under the band: the clock's state at the largest text, and what a tap could not do.
  const statusPart = (huge || notSaved || nothingWhy !== null) && (
    <View style={styles.status}>
      {huge && clockPart(false)}
      {huge && savedMark}
      {notSaved && (
        <Notice testID="capture-not-saved" accessibilityRole="alert">
          {t.today.notSaved}
        </Notice>
      )}
      {nothingWhy !== null && (
        <Notice testID="arrival-nothing" accessibilityRole="alert">
          {nothingWhy}
        </Notice>
      )}
    </View>
  );

  // The foot of the screen: its one main button, lowest, and over it what else can be done or
  // why the button cannot. With nothing to clock in to it is the way to the office. At the
  // largest text the main button alone stands at the foot, and the rest follows the job on the
  // page.
  const toClockIn = clock.status === "off" && !nothing;
  const main = toClockIn ? (
    <Button
      testID="clock-in"
      // At the largest text a job's name would take the foot for itself: it is chosen on the
      // page, and spoken.
      label={
        target === null || huge ? t.today.clockIn : t.today.clockInAt(nameOf(target))
      }
      spoken={target === null ? undefined : t.today.clockInAt(nameOf(target))}
      disabled={target === null}
      onPress={press(() => {
        if (target !== null) void capture({ action: "start", jobId: target });
      })}
    />
  ) : clock.status === "off" ? (
    whatsAppLink(data.company.phone) === null ? null : (
      <AskOffice testID="whatsapp-office" label />
    )
  ) : (
    <Button
      testID="clock-out"
      label={earlier === null ? t.today.clockOut : t.today.clockOutNow}
      onPress={press(() => setAsking("clock-out"))}
    />
  );
  const rest = (
    <>
      {/* Chosen because the phone stands in it: said, with the way to change it. */}
      {toClockIn && target !== null && offered?.by === "place" && (
        <Text testID="clock-in-place" style={[text.secondary, !huge && styles.why]}>
          {t.today.atPlace(nameOf(target))}
        </Text>
      )}
      {/* A disabled button says why: no job is chosen yet. */}
      {toClockIn && target === null && (
        <Text testID="clock-in-why" style={[text.secondary, !huge && styles.why]}>
          {t.today.pickToClockIn}
        </Text>
      )}
      {/* On the clock or on a break, Clock out keeps its place and its look. Above it the
          break's button changes, Start break to End break. */}
      {clock.status === "working" && (
        <Button
          testID="clock-pause"
          kind="secondary"
          label={t.today.pause}
          onPress={press(() => void capture({ action: "pause" }))}
        />
      )}
      {clock.status === "paused" && (
        <Button
          testID="clock-resume"
          kind="secondary"
          label={t.today.resume}
          onPress={press(() => void capture({ action: "resume" }))}
        />
      )}
    </>
  );
  // Nothing to clock in to and no way to write to the office: nothing stands there.
  const foot =
    huge || main === null ? (
      main
    ) : (
      <>
        {rest}
        {main}
      </>
    );
  // Another job to go to while working: in the job's card, under what opens it. One is named,
  // and the press makes the switch; of several, the press asks which.
  const swap = <Ionicons name="swap-horizontal" size={icon.line} color={color.action} />;
  const mayGo = clock.status === "working" && switchTo.length > 0;

  // The entries, and for a screen reader the foot's buttons right over them: it reads a page
  // from its top down, and a day's list would stand between the clock and its buttons.
  const list = (
    <>
      {reader && foot !== null && <View style={styles.list}>{foot}</View>}
      {entries.length > 0 && (
        <DayEntries
          entries={entries}
          zone={zone}
          today={at.day}
          jobName={nameOf}
          end={
            (!huge && savedMark) ||
            (hours !== null && (
              <Text testID="today-hours" style={text.secondary}>
                {t.today.hoursToday(duration(hours))}
              </Text>
            ))
          }
          about={about?.id ?? null}
          onAbout={setAboutWhole}
        />
      )}
    </>
  );

  // An admin's Today is the office's at a glance: what needs attention, never a clock-in.
  if (data.me.role === "admin") return <AdminToday />;

  return (
    <Screen
      testID="today"
      band={
        <Band title={t.today.title} beside={<SyncChip />}>
          <View>{clockPart(true)}</View>
        </Band>
      }
      foot={reader ? null : foot}
    >
      <Page>
        {refusal !== null && (
          <Card>
            <EntryRow
              testID="today-refused"
              entry={{
                type: refusal.payload.type,
                at: refusal.payload.clientTimestamp,
                day: wallClock(refusal.payload.clientTimestamp, zone).day,
                state: entryState(refusal, false),
              }}
              zone={zone}
              day="job"
              job={nameOf(refusal.payload.jobId)}
              note={whyRefused(refusal, clock, t.entry)}
            >
              <AskOffice testID="today-refused-whatsapp" />
            </EntryRow>
          </Card>
        )}

        {earlier !== null && (
          <View testID="today-earlier" style={styles.said} accessibilityRole="alert">
            <Ionicons name="flag" size={icon.line} color={color.attentionInk} />
            <View style={styles.earlier}>
              <Text testID="today-earlier-text" style={[text.body, styles.earlierText]}>
                {earlier}
              </Text>
              <AskOffice testID="today-earlier-whatsapp" label />
            </View>
          </View>
        )}

        {earlier !== null && list}

        {/* At the largest text the band holds only its title: the status and the clock
            open the page, before the job's card. */}
        {huge && statusPart}

        {card !== null && (
          <Card>
            <View>
              <Row
                testID="job-card"
                accessibilityRole="button"
                accessibilityLabel={[card.name, shiftHours, card.address]
                  .filter((part) => part !== null)
                  .join(", ")}
                onPress={() => setOpened(card.id)}
              >
                <View style={[styles.fill, styles.job]}>
                  <Text style={text.heading}>{card.name}</Text>
                  {shiftHours !== null && (
                    <Text testID="offer-eligible" style={text.bodyStrong}>
                      {shiftHours}
                    </Text>
                  )}
                  {card.address !== null && (
                    <Text style={text.secondary}>{card.address}</Text>
                  )}
                </View>
                <Chevron />
              </Row>
              {mayGo && switchOne !== null && (
                <View style={styles.switchOne}>
                  <Button
                    testID="clock-switch"
                    kind="secondary"
                    mark={swap}
                    label={t.today.switchTo(nameOf(switchOne))}
                    onPress={press(
                      () => void capture({ action: "switch", jobId: switchOne }),
                    )}
                  />
                </View>
              )}
            </View>
            {mayGo && switchOne === null && (
              <Row
                testID="clock-switch"
                accessibilityRole="button"
                accessibilityLabel={t.today.switchJob}
                onPress={press(() => setAsking("switch"))}
                style={styles.switchRow}
              >
                {swap}
                <Text style={[text.bodyStrong, styles.fill]}>{t.today.switchJob}</Text>
              </Row>
            )}
          </Card>
        )}

        {huge && clock.status !== "off" && rest}
        {!huge && statusPart}

        {noShift !== null && (
          <View>
            <Text testID={`offer-${noShift.kind}`} style={text.body}>
              {noShift.said}
            </Text>
            {noShift.old !== null && (
              <Notice flag testID="today-stale" accessibilityRole="alert">
                {noShift.old}
              </Notice>
            )}
          </View>
        )}

        {offer === null && clock.status === "off" && (
          <Labelled label={t.today.jobs}>
            {jobs.length === 0 ? (
              <Text testID="today-empty" style={text.body}>
                {t.today.noJobs}
              </Text>
            ) : (
              <Card testID="job-list" accessibilityRole="radiogroup">
                {jobs.map((job, index) => {
                  const chosen = job.id === target;
                  return (
                    // Two controls side by side: the row chooses the job, and at its end
                    // an arrow opens the chosen one. The others keep its room, so no name
                    // moves as another row is chosen.
                    <View key={job.id} style={[styles.pick, chosen && styles.chosen]}>
                      <View style={styles.fill}>
                        <Row
                          testID={`job-row-${index}`}
                          accessibilityRole="radio"
                          accessibilityLabel={[job.name, job.address]
                            .filter((part) => part !== null)
                            .join(", ")}
                          accessibilityState={{ selected: chosen }}
                          onPress={() => setPicked(job.id)}
                          style={styles.pickRow}
                        >
                          <ChoiceMark chosen={chosen} />
                          <View style={styles.fill}>
                            <Text style={text.bodyStrong}>{job.name}</Text>
                            {job.address !== null && (
                              <Text style={text.secondary}>{job.address}</Text>
                            )}
                          </View>
                        </Row>
                      </View>
                      <View style={[styles.open, chosen && styles.openEdge]}>
                        {chosen && (
                          <Press
                            testID="job-open"
                            accessibilityRole="button"
                            accessibilityLabel={t.today.aboutJob(job.name)}
                            onPress={() => setOpened(job.id)}
                            ring="inside"
                            style={styles.openArrow}
                          >
                            <Ionicons
                              name="chevron-forward"
                              size={icon.line}
                              color={color.inkSecondary}
                            />
                          </Press>
                        )}
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </Labelled>
        )}
        {huge && clock.status === "off" && rest}
        {earlier === null && list}

        {tomorrow !== null && (
          <ShiftCard
            testID="today-tomorrow"
            day={t.today.tomorrow(dayName(tomorrow.workDate, language))}
            shift={tomorrow}
            onPress={() => setOpened(tomorrow.job.id)}
          />
        )}
      </Page>

      {/* Clock out asks once, naming the job, the time worked and a running break: its two
          answers are the ways out, the one that changes nothing first. A session from an
          earlier day has the way to the office here too. */}
      <Sheet visible={asks === "clock-out"} onClose={() => setAsking(null)}>
        <SheetPage
          testID="clock-out-sheet"
          title={t.today.clockOutTitle}
          foot={
            <>
              <Button
                testID="clock-out-cancel"
                kind="secondary"
                tall
                label={t.today.keepWorking}
                onPress={() => setAsking(null)}
              />
              <SheetAct
                testID="clock-out-confirm"
                label={t.today.clockOut}
                onPress={press(() => {
                  setAsking(null);
                  void capture({ action: "end" });
                })}
              />
            </>
          }
        >
          {words !== null && (
            <Text testID="clock-out-body" style={text.body}>
              {words.clockOut}
            </Text>
          )}
          {earlier !== null && <AskOffice testID="clock-out-whatsapp" label />}
        </SheetPage>
      </Sheet>

      {/* Switch job: the choosing is the question; the tap on a jobsite is the answer. */}
      <Sheet visible={asks === "switch"} onClose={() => setAsking(null)}>
        <SheetPage
          testID="switch-sheet"
          title={t.today.switchTitle}
          about={t.today.switchNow}
          closeID="switch-close"
        >
          <Card flat>
            {switchTo.map((jobId, index) => {
              const address = facts.get(jobId)?.address ?? null;
              return (
                <SheetRow
                  key={jobId}
                  testID={`switch-row-${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={[nameOf(jobId), address]
                    .filter((part) => part !== null)
                    .join(", ")}
                  onPress={press(() => {
                    setAsking(null);
                    setPicked(null);
                    void capture({ action: "switch", jobId });
                  })}
                  style={styles.row}
                >
                  <Ionicons name="swap-horizontal" size={icon.row} color={color.action} />
                  <View style={styles.fill}>
                    <Text style={text.bodyStrong}>{nameOf(jobId)}</Text>
                    {address !== null && <Text style={text.secondary}>{address}</Text>}
                  </View>
                </SheetRow>
              );
            })}
          </Card>
        </SheetPage>
      </Sheet>

      <JobSheet job={sheetJob} onClose={() => setOpened(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // What a person must act on, at the head of the page: a session left open.
  said: {
    flexDirection: "row",
    gap: space[2],
    padding: space[3],
    borderRadius: size.radiusCard,
    backgroundColor: color.attentionTint,
  },
  earlier: { flex: 1, gap: space[2] },
  earlierText: { color: color.attentionInk },
  job: { gap: space[1] },
  status: { gap: space[1] },
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    flexWrap: "wrap",
  },
  timerLine: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: space[3],
    flexWrap: "wrap",
  },
  besideTimer: { maxWidth: size.besideTimer },
  timer: {
    ...(type.timer as TextStyle),
    color: color.ink,
    fontVariant: ["tabular-nums"],
  },
  timerPaused: { color: color.inkSecondary },
  onNavy: { color: color.onAction },
  onNavySoft: { color: color.onBrandNavySoft },
  list: { gap: space[2] },
  // Rows of a name over its address.
  row: { paddingVertical: space[2] },
  pick: { flexDirection: "row" },
  pickRow: { flexGrow: 1, paddingVertical: space[2], paddingRight: space[2] },
  chosen: { backgroundColor: color.actionTint },
  open: { width: size.target },
  openEdge: { borderLeftWidth: border.hairline, borderLeftColor: color.border },
  openArrow: { flex: 1, alignItems: "center", justifyContent: "center" },
  switchOne: { paddingHorizontal: space[4], paddingBottom: space[4] },
  switchRow: { minHeight: size.target, paddingVertical: space[2] },
  why: { textAlign: "center" },
});
