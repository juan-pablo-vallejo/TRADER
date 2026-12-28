// Schedule's add form, which Crew opens too: one person, one job, one day, start to end.
// Who is an active worker from the kept `people.list` (an admin is never scheduled); the
// job is an open one, the person's last offered and chosen already (admin/schedule.ts,
// offeredShift, over the weeks this phone has kept, the day's own week read as the form
// opens), with that shift's hours. Its id is minted when the form opens
// and kept across tries with what it sent (sync/crew.ts, nextSend): a try again with
// nothing changed is the same shift. Online only: a write that gets no answer says so, and
// that it may have been made.
//
// It is a sheet's page (ui/sheet.tsx). A refusal is said over its button, felt and spoken;
// the saved verdict is the screen's.
import { mondayOf } from "@trader/api/contract";
import * as Crypto from "expo-crypto";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { READS } from "../admin/kept";
import { useAdminApi, useKept, useKeptAll, useWrote } from "../admin/kept-provider";
import {
  offeredShift,
  type RemoveInput,
  type Week,
  writeRefusal,
} from "../admin/schedule";
import { announce, felt } from "../feedback";
import { wallTime } from "../format";
import { useStrings } from "../i18n";
import { createMinter } from "../ids";
import { changed } from "../sheet-rules";
import {
  answered,
  heldWrite,
  type HeldWrite,
  nextSend,
  noVerdict,
  offeredEnd,
  type Refusal,
  schedulable,
} from "../sync/crew";
import { useSync } from "../sync/provider";
import { space } from "../theme";
import { Choice, TimeStepper } from "./choice";
import { Labelled, text } from "./controls";
import { Notice } from "./notice";
import { SheetPage } from "./sheet";
import { Text } from "./text";

const mint = createMinter((count) => Crypto.getRandomBytes(count));
const isWeek = (key: string) => key.startsWith("shift.week:");

type Problem = Refusal | "unknown" | "pickPerson" | "pickJob";

export type Added = {
  // Takes the new shift back, only as it was made.
  undo: RemoveInput;
  personName: string;
  workDate: string;
};

export function AddShiftForm({
  title,
  day,
  now,
  person,
  jobs,
  onAdded,
}: {
  title: string;
  day: string;
  // The company's day and minute now: the hours a shift today opens with.
  now: { day: string; minute: string };
  // Fixed when opened from a person (Crew's person sheet); null and the form asks who.
  person: { id: string; name: string } | null;
  // The jobs a shift may name: open ones, by name.
  jobs: readonly { id: string; name: string }[];
  onAdded: (added: Added) => void;
}) {
  const { t, language } = useStrings();
  const api = useAdminApi();
  const { heard } = useSync();
  const wrote = useWrote();
  const people = useKept(person === null ? READS.people : null, (a) =>
    a.people.list.query(),
  );
  // The day's week, so the person's last job is known even when Schedule was not opened.
  useKept(READS.week(mondayOf(day)), (a) =>
    a.shift.week.query({ weekStart: mondayOf(day) }),
  );
  const weeks = useKeptAll<Week>(isWeek);
  const candidates = schedulable(people.value ?? []);
  // What the form opens with for a person: the job and hours of their latest shift in the
  // weeks kept (admin/schedule.ts, offeredShift).
  const offered = (id: string | null) =>
    offeredShift(
      weeks,
      id,
      jobs.map((j) => j.id),
      day,
      now,
    );

  const [first] = useState(() => offered(person?.id ?? null));
  const [personId, setPersonId] = useState<string | null>(person?.id ?? null);
  const [jobId, setJobId] = useState<string | null>(first.jobId);
  // What stands in the job and the hours is still what the person's last shift gave: said
  // under the job's label, until the admin chooses a job or moves a time. What the admin
  // set is never written over.
  const [byLast, setByLast] = useState(first.filled);
  const [touched, setTouched] = useState({ job: false, hours: false });
  const [start, setStart] = useState(first.start);
  const [end, setEnd] = useState(first.end);
  // What the form holds that nobody chose: as it opened, and as a person's last shift has
  // filled it since.
  const [given, setGiven] = useState({
    personId: person?.id ?? null,
    jobId: first.jobId,
    start: first.start,
    end: first.end,
  });
  const fill = (id: string) => {
    const next = offered(id);
    setGiven((was) => ({
      ...was,
      jobId: next.jobId,
      start: next.start,
      end: next.end,
    }));
    if (!touched.job) setJobId(next.jobId);
    if (!touched.hours) {
      setStart(next.start);
      setEnd(next.end);
    }
    setByLast(next.filled && !(touched.job && touched.hours));
    return next;
  };
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const held = useRef<HeldWrite>(heldWrite(mint(Date.now())));

  // The weeks arrive after the form opened: the last shift is offered once known, unless
  // the admin has set something meanwhile.
  if (
    personId !== null &&
    !byLast &&
    !touched.job &&
    !touched.hours &&
    offered(personId).filled
  ) {
    fill(personId);
  }

  const problemText = (p: Problem): string =>
    p === "pickPerson"
      ? t.crew.form.pickPerson
      : p === "pickJob"
        ? t.crew.form.pickJob
        : p === "sign_in"
          ? `${t.crew.refusal.sign_in} ${t.sheet.kept}`
          : t.crew.refusal[p];
  const refuse = (p: Problem) => {
    setProblem(p);
    felt("error");
    announce(problemText(p));
  };

  const name = person?.name ?? candidates.find((c) => c.id === personId)?.name ?? "";
  const save = async () => {
    if (personId === null) return refuse("pickPerson");
    if (jobId === null) return refuse("pickJob");
    if (api === null) return refuse("failed");
    const send = nextSend(
      held.current,
      [personId, jobId, start, end, day],
      now.minute,
      () => mint(Date.now()),
    );
    held.current = send;
    setSaving(true);
    setProblem(null);
    const plan = { userId: personId, jobId, expectedStart: start, expectedEnd: end };
    try {
      const answer = await heard(
        api.shift.create.mutate({
          ...plan,
          days: [{ id: send.id, workDate: day }],
        }),
      );
      const refusal = writeRefusal(answer);
      if (refusal !== null) {
        held.current = answered(send, true, () => mint(Date.now()));
        return refuse(refusal);
      }
      void wrote("add");
      onAdded({
        undo: { shiftId: send.id, seen: { ...plan, workDate: day } },
        personName: name,
        workDate: day,
      });
    } catch (error) {
      // It may have been made: the weeks and today are read again.
      void wrote("add");
      refuse(noVerdict(error, "unknown"));
    } finally {
      setSaving(false);
    }
  };

  const job = jobs.find((j) => j.id === jobId);
  const hours = t.today.shiftHours(wallTime(start, language), wallTime(end, language));
  return (
    <SheetPage
      testID="add-sheet"
      title={title}
      closeID="form-close"
      tall
      form={{
        cancel: { testID: "form-cancel", label: t.crew.form.cancel },
        act: {
          testID: "form-save",
          label: saving ? t.saving : t.crew.form.addSave,
          disabled: saving,
          onPress: () => void save(),
        },
        says: name === "" || job === undefined ? null : `${name} · ${job.name}\n${hours}`,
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
        changed: changed(given, { personId, jobId, start, end }),
      }}
    >
      {person === null ? (
        <Labelled label={t.crew.form.who}>
          {people.value === null ? (
            <Text testID="form-people" style={text.secondary}>
              {people.failed ? t.crew.form.noPeople : t.loading}
            </Text>
          ) : (
            <View accessibilityRole="radiogroup" style={styles.choices}>
              {candidates.map((u, i) => (
                <Choice
                  key={u.id}
                  testID={`form-person-${i}`}
                  label={u.name}
                  chosen={personId === u.id}
                  onPress={() => {
                    setPersonId(u.id);
                    // Another person: their own last job and hours, unless the admin set
                    // them for the person before.
                    fill(u.id);
                  }}
                />
              ))}
            </View>
          )}
        </Labelled>
      ) : (
        <Text testID="form-for" style={text.bodyStrong}>
          {person.name}
        </Text>
      )}
      <Labelled label={t.crew.form.job}>
        {byLast && (
          <Text testID="form-last-job" style={text.secondary}>
            {t.crew.form.lastFilled}
          </Text>
        )}
        {jobs.length === 0 ? (
          <Text style={text.secondary}>{t.crew.form.noJobs}</Text>
        ) : (
          <View accessibilityRole="radiogroup" style={styles.choices}>
            {jobs.map((j, i) => (
              <Choice
                key={j.id}
                testID={`form-job-${i}`}
                label={j.name}
                chosen={jobId === j.id}
                onPress={() => {
                  setTouched((was) => ({ ...was, job: true }));
                  setJobId(j.id);
                  setByLast(false);
                }}
              />
            ))}
          </View>
        )}
      </Labelled>
      <TimeStepper
        testID="form-start"
        label={t.crew.form.start}
        value={start}
        language={language}
        earlier={t.crew.form.earlier(t.crew.form.start)}
        later={t.crew.form.later(t.crew.form.start)}
        onChange={(next) => {
          setTouched((was) => ({ ...was, hours: true }));
          setByLast(false);
          setStart(next);
          if (end <= next) setEnd(offeredEnd(next));
        }}
      />
      <TimeStepper
        testID="form-end"
        label={t.crew.form.end}
        value={end}
        language={language}
        earlier={t.crew.form.earlier(t.crew.form.end)}
        later={t.crew.form.later(t.crew.form.end)}
        onChange={(next) => {
          setTouched((was) => ({ ...was, hours: true }));
          setByLast(false);
          setEnd(next > start ? next : end);
        }}
      />
    </SheetPage>
  );
}

const styles = StyleSheet.create({
  choices: { gap: space[2] },
});
