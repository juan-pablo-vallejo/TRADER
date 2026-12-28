// A person of the company's today, as an admin opens them from Today and from Crew alike: how
// they stand, their hours and shifts, WhatsApp, and what can be done for them, a shift added
// today or a move to another job. Both screens read the same answer (admin/kept.ts); this is
// the minute it is read at, a person's row over it, and the pages of the one sheet the row
// opens (`PeopleSheet`), which closed leaves the screen where it was. Every write is the
// office's own procedure, made with a connection, and reads again what it changed; what it
// came to is said in the toast. The move form always carries an end time: `shift.moveToday`
// answers `end_required` without one when no shift covers the minute. A form whose sign-in
// ended opens again once its admin is back (admin/left-form.ts).
import {
  compareNames,
  crewStatus,
  type CrewStatus,
  wallClock,
  whatsAppLink,
} from "@trader/api/contract";
import * as Crypto from "expo-crypto";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { greyedWhy, type Kept, type Write } from "../admin/kept";
import { type FormTab, type LeftAdd, leftForm, type LeftMove } from "../admin/left-form";
import { useAdminApi, useWrote } from "../admin/kept-provider";
import { announce, felt } from "../feedback";
import { dayName, DOT, duration, parted, wallTime } from "../format";
import { useStrings } from "../i18n";
import { createMinter } from "../ids";
import { useLayout } from "../layout";
import { changed } from "../sheet-rules";
import {
  answered,
  clockSince,
  coveringShift,
  type Crew,
  type CrewPerson,
  heldWrite,
  type HeldWrite,
  moveFrom,
  nextSend,
  noVerdict,
  offeredEnd,
  personLine,
  type Refusal,
  refusalOf,
} from "../sync/crew";
import { useSync } from "../sync/provider";
import { space } from "../theme";
import { AddShiftForm } from "./add-shift";
import { Choice, Choices, Pill, TimeStepper } from "./choice";
import { Button, Labelled, text } from "./controls";
import { Notice } from "./notice";
import { PersonRow, statusBadge } from "./person-row";
import { Sheet, SheetPage } from "./sheet";
import { useSignInAct } from "./sign-in-act";
import { Text } from "./text";
import { Toast, type ToastState } from "./toast";
import { WhatsAppButton } from "./whatsapp-button";

const mint = createMinter((count) => Crypto.getRandomBytes(count));

type Open =
  | null
  | { kind: "person"; id: string }
  // `person` null: opened from the screen itself, and the form asks who.
  | { kind: "add"; person: LeftAdd["person"]; back?: LeftAdd }
  // `end`: where the move's end started, which is no choice of the admin's.
  | { kind: "move"; personId: string; end: string };

type Problem = Refusal | "unknown" | "pickJob";

export function usePeople(
  kept: Pick<Kept<Crew>, "value" | "failed">,
  // The tab whose people these are.
  tab: FormTab,
  // A person was opened: what else the screen's sheet showed gives way.
  onOpen?: () => void,
) {
  const { t, language } = useStrings();
  const { snapshot, refused, online, heard } = useSync();
  const layout = useLayout();
  // From a large text size a sentence goes under its badge: beside it, it is pressed to a
  // syllable a line (layout.ts).
  const stacked = layout.text !== "default";
  const huge = layout.text === "huge";
  const api = useAdminApi();
  const wrote = useWrote();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const [open, setOpen] = useState<Open>(null);
  // What a write came to (Moved, Shift added): a toast, as Schedule's is.
  const [toast, setToast] = useState<ToastState | null>(null);
  const toasts = useRef(0);
  const dismiss = useCallback(() => setToast(null), []);
  // The move form's fields; adding a shift is Schedule's form (ui/add-shift.tsx).
  const [jobId, setJobId] = useState<string | null>(null);
  const [end, setEnd] = useState("15:30");
  const [problem, setProblem] = useState<Problem | null>(null);
  // The move's last try got no answer: it may have been made, whatever is changed since.
  const [unsure, setUnsure] = useState(false);
  const [saving, setSaving] = useState(false);
  // The open sheet's write: its id, minted as the sheet opens, kept across tries with what
  // it sent (sync/crew.ts, nextSend).
  const held = useRef<HeldWrite | null>(null);

  const crew = kept.value;
  const zone = crew?.timezone ?? snapshot?.data.company.timezone ?? "UTC";
  const wall = wallClock(new Date(now), zone);
  const minute = wall.minute;
  const today = crew?.today ?? wall.day;

  // What this tab's form held as its sign-in ended, once its admin is back.
  const me = snapshot?.data.me.id;
  useEffect(() => {
    const left = me === undefined ? null : leftForm.take(me, tab);
    if (left?.form === "add") setOpen({ kind: "add", person: left.person, back: left });
    if (left?.form === "move" && left.day === today) {
      setJobId(left.jobId);
      setEnd(left.end);
      held.current = left.held;
      setOpen({ kind: "move", personId: left.personId, end: left.from });
    }
  }, [me, tab, today]);

  const jobName = new Map<string, string>([
    ...(snapshot?.data.jobs ?? []).map((j) => [j.id, j.name] as const),
    ...(crew?.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);
  const nameOf = (id: string) => jobName.get(id) ?? "";
  // Every jobsite a shift may name: the pull's, open ones only.
  const openJobs = (snapshot?.data.jobs ?? [])
    .filter((j) => j.status === "open")
    .sort((a, b) => compareNames(a.name, b.name));
  // A shift's hours as Today and Week write them: the catalog's one range, which breaks only
  // between its two times.
  const timeRange = (from: string, to: string): string =>
    t.today.shiftHours(wallTime(from, language), wallTime(to, language));

  const personOf = (id: string) => crew?.people.find((p) => p.person.id === id) ?? null;
  const opened =
    open?.kind === "person"
      ? personOf(open.id)
      : open?.kind === "move"
        ? personOf(open.personId)
        : null;
  const covering = opened === null ? null : coveringShift(opened, minute);
  // The day the add form is for: today, or the one it was opened on, kept past its midnight.
  const addDay = (open?.kind === "add" ? open.back?.day : undefined) ?? today;
  const close = () => {
    setOpen(null);
    setProblem(null);
  };
  const workedNow = (person: CrewPerson) =>
    person.workedMs +
    (crew !== null && person.clock.status === "working"
      ? Math.max(0, now - crew.asOf.getTime())
      : 0);

  const show = (next: Exclude<Open, null>) => {
    setProblem(null);
    setUnsure(false);
    setToast(null);
    onOpen?.();
    setOpen(next);
  };
  const add = (person: LeftAdd["person"]) => show({ kind: "add", person });
  const openMove = (person: CrewPerson) => {
    const until = coveringShift(person, minute)?.end ?? offeredEnd(minute);
    setJobId(null);
    setEnd(until);
    held.current = heldWrite(mint(Date.now()));
    show({ kind: "move", personId: person.person.id, end: until });
  };

  // A write's verdict, seen, felt and said. What it changed is read again behind it (the add
  // form marks its own): no other form waits for that.
  const written = (said: string, write: Write | null) => {
    close();
    toasts.current += 1;
    setToast({ id: toasts.current, text: said });
    felt("success");
    announce(said);
    if (write !== null) void wrote(write);
  };
  const problemText = (p: Problem): string =>
    p === "pickJob"
      ? t.crew.form.pickJob
      : p === "sign_in"
        ? `${t.crew.refusal.sign_in} ${t.sheet.kept}`
        : t.crew.refusal[p];
  // A form's refusal: shown over its button until something in the form is changed or it is
  // sent again, felt and said. One of the sign-in tells nothing of a try before it.
  const refuse = (p: Problem) => {
    setProblem(p);
    if (p !== "sign_in") setUnsure(p === "unknown");
    felt("error");
    announce(problemText(p));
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
    setProblem(null);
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
      written(t.crew.form.moved, "move");
    } catch (error) {
      // No answer came: it may have been made, so what it would change is read again. A
      // refused sign-in wrote nothing, and says so instead.
      void wrote("move");
      refuse(noVerdict(error, "unknown"));
    } finally {
      setSaving(false);
    }
  };

  // A person's row, on a list of either screen: their status where the list does not say it.
  // `at`: in the sheet of that job, which is named only for one who is at another.
  const row = (
    person: CrewPerson,
    testID: string,
    { says = true, under, at }: { says?: boolean; under?: ReactNode; at?: string } = {},
  ) => {
    const status = crewStatus(person, minute);
    const line = personLine(person, zone, language, t);
    return (
      <PersonRow
        key={testID}
        testID={testID}
        name={person.person.name}
        hours={line?.hours}
        job={
          line === null
            ? t.crew.noShift
            : line.jobId === at
              ? undefined
              : nameOf(line.jobId)
        }
        stacked={at !== undefined}
        badges={says ? [statusBadge(status, t.crew.status, `${testID}-${status}`)] : []}
        onPress={() => show({ kind: "person", id: person.person.id })}
      >
        {under}
      </PersonRow>
    );
  };
  const chat = (person: CrewPerson["person"]) => {
    const link = whatsAppLink(person.phone);
    return link === null
      ? null
      : {
          spoken: t.crew.person.whatsAppSpoken(person.name),
          label: t.crew.person.whatsApp,
          onPress: () => void Linking.openURL(link).catch(() => undefined),
        };
  };

  const personPage = (person: CrewPerson) => {
    const status: CrewStatus = crewStatus(person, minute);
    const write = chat(person.person);
    return (
      <SheetPage testID="person-sheet" title={person.person.name} closeID="person-close">
        <View style={styles.standing}>
          <View style={stacked ? styles.stacked : styles.beside}>
            <Pill {...statusBadge(status, t.crew.status, `person-status-${status}`)} />
            <Text testID="person-hours" style={text.secondary}>
              {t.today.hoursToday(duration(workedNow(person)))}
            </Text>
          </View>
          {person.clock.status !== "off" && (
            <Text
              style={text.secondary}
              {...parted(
                `${t.crew.person.at(nameOf(person.clock.jobId))}${DOT}${clockSince(person.clock, zone, language, t)}`,
                huge,
              )}
            />
          )}
        </View>
        <Labelled label={t.crew.person.shifts}>
          {person.shifts.length === 0 ? (
            <Text testID="person-no-shifts" style={text.secondary}>
              {t.crew.person.noShifts}
            </Text>
          ) : (
            person.shifts.map((s, i) => (
              <Text key={s.id} testID={`person-shift-${i}`} style={text.body}>
                {`${nameOf(s.jobId)}\n${timeRange(s.start, s.end)}`}
              </Text>
            ))
          )}
        </Labelled>
        <View style={styles.acts}>
          {write === null ? (
            <Text testID="person-no-phone" style={text.secondary}>
              {t.crew.person.noPhone}
            </Text>
          ) : (
            <WhatsAppButton testID="person-whatsapp" {...write} />
          )}
          {/* Their day could not be read again, and nothing can be changed: said why. */}
          {kept.failed && (
            <Text testID="person-needs-connection" style={text.secondary}>
              {greyedWhy({ refused, online }, t)}
            </Text>
          )}
          <Button
            testID="person-add"
            kind="secondary"
            label={t.crew.addToday}
            disabled={kept.failed}
            onPress={() => add({ id: person.person.id, name: person.person.name })}
          />
          <Button
            testID="person-move"
            kind="secondary"
            label={t.crew.person.move}
            disabled={kept.failed}
            onPress={() => openMove(person)}
          />
        </View>
      </SheetPage>
    );
  };

  const ended = useSignInAct(tab, (): LeftMove | null =>
    open?.kind !== "move"
      ? null
      : {
          form: "move",
          day: today,
          personId: open.personId,
          jobId,
          end,
          from: open.end,
          held: held.current,
        },
  );
  const movePage = (person: CrewPerson, from: string) => {
    const { jobId: present, to } = moveFrom(person, openJobs, minute);
    // The job they are on is under the title, with its hours: it is not among the choices.
    const standing =
      covering !== null
        ? timeRange(covering.start, covering.end)
        : person.clock.status === "off"
          ? null
          : clockSince(person.clock, zone, language, t);
    const moved = (job: string) =>
      `${person.person.name}${DOT}${job}\n${timeRange(minute, covering?.end ?? end)}`;
    const names = to.map((j) => j.name).sort((a, b) => b.length - a.length);
    return (
      <SheetPage
        testID="move-sheet"
        title={t.crew.form.moveTitle(person.person.name)}
        about={
          present === null || standing === null
            ? undefined
            : `${nameOf(present)}\n${standing}`
        }
        closeID="form-close"
        form={{
          cancel: { testID: "form-cancel" },
          act: {
            testID: "form-save",
            label: saving ? t.saving : t.crew.form.moveSave,
            disabled: saving,
            onPress: () => void saveMove(),
          },
          // What it would write, or that a job is still to choose; in the room of the longest
          // from the start, so that a choice moves nothing under the finger.
          says:
            jobId !== null
              ? moved(nameOf(jobId))
              : to.length === 0
                ? null
                : t.crew.form.pickJob,
          room: names[0] === undefined ? undefined : moved(names[0]),
          problem: problem !== null && (
            <Notice
              flag={problem === "unknown"}
              testID="crew-problem"
              accessibilityRole="alert"
            >
              {problemText(problem)}
            </Notice>
          ),
          busy: saving,
          changed: changed({ jobId: null, end: from }, { jobId, end }),
          unknown: unsure,
          ...ended,
        }}
      >
        <Text testID="move-from" style={text.body}>
          {t.crew.form.moveFrom(wallTime(minute, language))}
        </Text>
        <Labelled label={t.crew.form.job}>
          {to.length === 0 ? (
            <Text testID="move-none" style={text.secondary}>
              {openJobs.length === 0 ? t.crew.form.noJobs : t.crew.form.noOtherJob}
            </Text>
          ) : (
            <Choices>
              {to.map((j, i) => (
                <Choice
                  key={j.id}
                  testID={`form-job-${i}`}
                  label={j.name}
                  chosen={jobId === j.id}
                  onPress={() => {
                    setJobId(j.id);
                    setProblem(null);
                  }}
                />
              ))}
            </Choices>
          )}
        </Labelled>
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
            kept={(next) => (next > minute ? next : end)}
            onChange={(next) => {
              setEnd(next);
              setProblem(null);
            }}
          />
        )}
        <Text style={text.secondary}>{t.crew.form.moveTell}</Text>
      </SheetPage>
    );
  };

  // The sheet's page; none, and the sheet closes, when its person has left the answer.
  const page: ReactNode =
    open?.kind === "add" ? (
      // Schedule's own form, for today (ui/add-shift.tsx), or the day its title then names.
      <AddShiftForm
        title={
          addDay === today ? t.crew.addToday : t.schedule.addOn(dayName(addDay, language))
        }
        day={addDay}
        now={{ day: today, minute }}
        person={open.person}
        jobs={openJobs}
        tab={tab}
        back={open.back}
        onAdded={() => written(t.crew.form.added, null)}
      />
    ) : opened === null ? null : open?.kind === "move" ? (
      movePage(opened, open.end)
    ) : (
      personPage(opened)
    );

  return {
    zone,
    minute,
    nameOf,
    row,
    chat,
    add,
    page,
    close,
    written,
    // Pressed on, the screen's last toast has been read.
    dismiss,
    toast: <Toast toast={toast} onClose={dismiss} />,
  };
}

// The one sheet of a screen with people, and the toast of what a write came to under it. Two
// modals trading places do not both show: a sheet of the screen's own is a page of this one.
export function PeopleSheet({
  people,
  other = null,
  onClose = people.close,
}: {
  people: ReturnType<typeof usePeople>;
  other?: ReactNode;
  onClose?: () => void;
}) {
  const page = people.page ?? other;
  return (
    <>
      {people.toast}
      <Sheet visible={page !== null} onClose={onClose}>
        {page}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  standing: { gap: space[2] },
  acts: { gap: space[2] },
  beside: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  stacked: { alignItems: "flex-start", gap: space[2] },
});
