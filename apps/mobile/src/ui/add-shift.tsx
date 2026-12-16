// Schedule's add form, which Crew opens too: one person, one job, one day, start to end.
// Who is an active worker from the kept `people.list` (an admin is never scheduled); the
// job is an open one, the person's last offered and chosen already (admin/schedule.ts,
// lastJob, over the weeks this phone has kept, the day's own week read as the form opens);
// the hours are offeredTimes' (admin/schedule.ts). Its id is minted when the form opens
// and kept across tries with what it sent (sync/crew.ts, nextSend): a try again with
// nothing changed is the same shift. Online only: with no connection the write fails and says so.
//
// A refusal is said under the form, felt and spoken; the saved verdict is the screen's.
import { mondayOf } from "@trader/api/contract";
import * as Crypto from "expo-crypto";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { READS } from "../admin/kept";
import { useAdminApi, useKept, useKeptAll, useWrote } from "../admin/kept-provider";
import {
  lastJob,
  offeredJob,
  offeredTimes,
  writeRefusal,
  type Week,
} from "../admin/schedule";
import { announce, felt } from "../feedback";
import { useStrings } from "../i18n";
import { createMinter } from "../ids";
import {
  answered,
  heldWrite,
  type HeldWrite,
  nextSend,
  offeredEnd,
  type Refusal,
  schedulable,
} from "../sync/crew";
import { space } from "../theme";
import { Choice, TimeStepper } from "./choice";
import { Button, text } from "./controls";
import { Text } from "./text";

const mint = createMinter((count) => Crypto.getRandomBytes(count));
const isWeek = (key: string) => key.startsWith("shift.week:");

type Problem = Refusal | "pickPerson" | "pickJob";

export type Added = {
  shiftId: string;
  personName: string;
  workDate: string;
};

export function AddShiftForm({
  day,
  now,
  person,
  jobs,
  onAdded,
  onCancel,
}: {
  day: string;
  // The company's day and minute now: the hours a shift today opens with.
  now: { day: string; minute: string };
  // Fixed when opened from a person (Crew's person sheet); null and the form asks who.
  person: { id: string; name: string } | null;
  // The jobs a shift may name: open ones, by name.
  jobs: readonly { id: string; name: string }[];
  onAdded: (added: Added) => void;
  onCancel: () => void;
}) {
  const { t, language } = useStrings();
  const api = useAdminApi();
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
  const offered = (id: string) =>
    offeredJob(
      lastJob(weeks, id),
      jobs.map((j) => j.id),
    );

  const hours = offeredTimes(day, now);
  const [personId, setPersonId] = useState<string | null>(person?.id ?? null);
  const [jobId, setJobId] = useState<string | null>(() =>
    person === null ? null : offered(person.id),
  );
  // The job chosen by the person's last shift, until the admin chooses one.
  const [byLast, setByLast] = useState(jobId !== null);
  const [start, setStart] = useState(hours.start);
  const [end, setEnd] = useState(hours.end);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const held = useRef<HeldWrite>(heldWrite(mint(Date.now())));

  // The weeks arrive after the form opened: the last job is offered once known, unless the
  // admin has chosen one.
  if (personId !== null && jobId === null && !byLast) {
    const last = offered(personId);
    if (last !== null) {
      setJobId(last);
      setByLast(true);
    }
  }

  const problemText = (p: Problem): string =>
    p === "pickPerson"
      ? t.crew.form.pickPerson
      : p === "pickJob"
        ? t.crew.form.pickJob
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
    try {
      const answer = await api.shift.create.mutate({
        userId: personId,
        jobId,
        expectedStart: start,
        expectedEnd: end,
        days: [{ id: send.id, workDate: day }],
      });
      const refusal = writeRefusal(answer);
      if (refusal !== null) {
        held.current = answered(send, true, () => mint(Date.now()));
        return refuse(refusal);
      }
      void wrote("add");
      onAdded({ shiftId: send.id, personName: name, workDate: day });
    } catch {
      refuse("failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {person === null ? (
        <>
          <Text style={text.label}>{t.crew.form.who}</Text>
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
                    // Another person: their own last job, chosen already, unless the admin
                    // chose one for the person before.
                    if (byLast || jobId === null) {
                      const last = offered(u.id);
                      setJobId(last);
                      setByLast(last !== null);
                    }
                  }}
                />
              ))}
            </View>
          )}
        </>
      ) : (
        <Text testID="form-for" style={text.bodyStrong}>
          {person.name}
        </Text>
      )}
      <Text style={text.label}>{t.crew.form.job}</Text>
      {byLast && jobId !== null && (
        <Text testID="form-last-job" style={text.secondary}>
          {t.crew.form.lastJob}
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
                setJobId(j.id);
                setByLast(false);
              }}
            />
          ))}
        </View>
      )}
      <TimeStepper
        testID="form-start"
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
      <TimeStepper
        testID="form-end"
        label={t.crew.form.end}
        value={end}
        language={language}
        earlier={t.crew.form.earlier(t.crew.form.end)}
        later={t.crew.form.later(t.crew.form.end)}
        onChange={(next) => setEnd(next > start ? next : end)}
      />
      {problem !== null && (
        <Text testID="crew-problem" style={text.attention} accessibilityRole="alert">
          {problemText(problem)}
        </Text>
      )}
      <Button
        testID="form-save"
        label={saving ? t.saving : t.crew.form.addSave}
        disabled={saving}
        onPress={() => void save()}
      />
      <Button
        testID="form-cancel"
        kind="secondary"
        label={t.crew.form.cancel}
        onPress={onCancel}
      />
    </>
  );
}

const styles = StyleSheet.create({
  choices: { gap: space[2] },
});
