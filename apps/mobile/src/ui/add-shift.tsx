// Schedule's add form, which Crew opens too: one person, one job, one day, start to end.
// Who is an active worker from the kept `people.list` (an admin is never scheduled); the
// job is an open one, the person's last offered and chosen already (admin/schedule.ts,
// offeredShift, over the weeks this phone has kept, the day's own week read as the form
// opens), with that shift's hours. Its id is minted when the form opens and kept across tries
// with what it sent (sync/crew.ts, nextSend): a try again with nothing changed is the same
// shift. Online only: a write that gets no answer says so, and that it may have been made. Its
// button is live from the start: pressed with somebody or something still to choose, it says
// what, at the list and over the button.
//
// It is a sheet's page (ui/sheet.tsx). A refusal is said over its button, felt and spoken, until
// something in the form is changed or it is sent again; the saved verdict is the screen's.
// Where the sign-in ended it is kept while the admin signs in again, and opens with what it
// held (`back`).
import { mondayOf } from "@trader/api/contract";
import * as Crypto from "expo-crypto";
import { useRef, useState } from "react";

import type { AddFields, FormTab, LeftAdd } from "../admin/left-form";
import { isWeek, READS } from "../admin/kept";
import { useAdminApi, useKept, useKeptAll, useWrote } from "../admin/kept-provider";
import {
  filledIn,
  lacking,
  offeredShift,
  type RemoveInput,
  type Week,
  writeRefusal,
} from "../admin/schedule";
import { announce, felt } from "../feedback";
import { DOT, wallTime } from "../format";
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
import { Choice, Choices, TimeStepper } from "./choice";
import { Labelled, text } from "./controls";
import { Notice } from "./notice";
import { SheetPage } from "./sheet";
import { useSignInAct } from "./sign-in-act";
import { StillCard } from "./still";
import { Text } from "./text";

const mint = createMinter((count) => Crypto.getRandomBytes(count));

type Problem = Refusal | "unknown";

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
  tab,
  back = null,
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
  // The tab it stands on, and what it held there as the sign-in ended.
  tab: FormTab;
  back?: LeftAdd | null;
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

  // What the form opens with that nobody chose, and as a person's last shift has filled it
  // since.
  const [given, setGiven] = useState<AddFields>(() => {
    if (back !== null) return back.given;
    const { jobId, start, end } = offered(person?.id ?? null);
    return { personId: person?.id ?? null, jobId, start, end };
  });
  const opened = back?.fields ?? given;
  const [personId, setPersonId] = useState(opened.personId);
  const [jobId, setJobId] = useState(opened.jobId);
  // What stands in the job and the hours is still what the person's last shift gave: said
  // over them, as much as it gave, until the admin chooses a job or moves a time. What the
  // admin set is never written over.
  const [byLast, setByLast] = useState(
    () => back?.byLast ?? offered(person?.id ?? null).filled,
  );
  const [touched, setTouched] = useState(back?.touched ?? { job: false, hours: false });
  const [start, setStart] = useState(opened.start);
  const [end, setEnd] = useState(opened.end);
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
  const filled = byLast ? filledIn(given, touched) : null;
  const [problem, setProblem] = useState<Problem | null>(null);
  // The last try got no answer: the shift may have been made, whatever is changed since.
  const [unsure, setUnsure] = useState(false);
  // The job or the hours, set by hand.
  const touch = (what: "job" | "hours") => {
    setTouched((was) => ({ ...was, [what]: true }));
    setByLast(false);
    setProblem(null);
  };
  const [saving, setSaving] = useState(false);
  // Pressed with something still to choose: said until it is chosen.
  const [tried, setTried] = useState(false);
  // With no job open there is none to choose, and that is what is said.
  const lacks = jobs.length === 0 ? "noJobs" : lacking(personId, jobId);
  const held = useRef<HeldWrite>(back?.held ?? heldWrite(mint(Date.now())));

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
    p === "sign_in" ? `${t.crew.refusal.sign_in} ${t.sheet.kept}` : t.crew.refusal[p];
  const refuse = (p: Problem) => {
    setProblem(p);
    // A refused sign-in tells nothing of a try before it.
    if (p !== "sign_in") setUnsure(p === "unknown");
    felt("error");
    announce(problemText(p));
  };

  const name = person?.name ?? candidates.find((c) => c.id === personId)?.name ?? "";
  const save = async () => {
    if (personId === null || jobId === null) {
      setProblem(null);
      setTried(true);
      felt("error");
      announce(t.crew.form[lacks ?? "pickBoth"]);
      return;
    }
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
        setSaving(false);
        return refuse(refusal);
      }
      void wrote("add");
      // Its sheet goes as it stands, the button still saving.
      onAdded({
        undo: { shiftId: send.id, seen: { ...plan, workDate: day } },
        personName: name,
        workDate: day,
      });
    } catch (error) {
      // It may have been made: the weeks and today are read again.
      void wrote("add");
      setSaving(false);
      refuse(noVerdict(error, "unknown"));
    }
  };

  const job = jobs.find((j) => j.id === jobId);
  const hours = t.today.shiftHours(wallTime(start, language), wallTime(end, language));
  const ended = useSignInAct(tab, () => ({
    form: "add",
    day,
    person,
    fields: { personId, jobId, start, end },
    given,
    byLast,
    touched,
    held: held.current,
  }));
  // At a list that still lacks its choice, once the button was pressed without it.
  const pick = (what: "pickPerson" | "pickJob", missing: boolean) =>
    tried &&
    missing && (
      <Notice testID={`form-${what === "pickJob" ? "job" : "person"}-missing`}>
        {t.crew.form[what]}
      </Notice>
    );
  return (
    <SheetPage
      testID="add-sheet"
      title={title}
      closeID="form-close"
      tall
      form={{
        cancel: { testID: "form-cancel" },
        act: {
          testID: "form-save",
          label: saving ? t.saving : t.crew.form.addSave,
          disabled: saving,
          onPress: () => void save(),
        },
        says:
          lacks !== null
            ? t.crew.form[lacks]
            : name === "" || job === undefined
              ? null
              : `${name}${DOT}${job.name}\n${hours}`,
        problem:
          tried && lacks !== null ? (
            <Notice testID="form-missing">{t.crew.form[lacks]}</Notice>
          ) : (
            problem !== null && (
              <Notice
                flag={problem === "unknown"}
                testID="crew-problem"
                accessibilityRole="alert"
              >
                {problemText(problem)}
              </Notice>
            )
          ),
        busy: saving,
        changed: changed(given, { personId, jobId, start, end }),
        unknown: unsure,
        ...ended,
      }}
    >
      {person === null ? (
        <Labelled label={t.crew.form.who}>
          {pick("pickPerson", personId === null)}
          {people.value === null ? (
            people.failed ? (
              <Text testID="form-people" style={text.secondary}>
                {t.crew.form.noPeople}
              </Text>
            ) : (
              <StillCard flat />
            )
          ) : (
            <Choices two>
              {candidates.map((u, i) => (
                <Choice
                  key={u.id}
                  testID={`form-person-${i}`}
                  label={u.name}
                  chosen={personId === u.id}
                  onPress={() => {
                    setPersonId(u.id);
                    setProblem(null);
                    // Another person: their own last job and hours, unless the admin set
                    // them for the person before.
                    fill(u.id);
                  }}
                />
              ))}
            </Choices>
          )}
        </Labelled>
      ) : (
        <Text testID="form-for" style={text.bodyStrong}>
          {person.name}
        </Text>
      )}
      {filled !== null && (
        <Text testID="form-last-job" style={text.secondary}>
          {t.crew.form[filled]}
        </Text>
      )}
      <Labelled label={t.crew.form.job}>
        {pick("pickJob", lacks !== "noJobs" && jobId === null)}
        {jobs.length === 0 ? (
          <Text style={text.secondary}>{t.crew.form.noJobs}</Text>
        ) : (
          <Choices>
            {jobs.map((j, i) => (
              <Choice
                key={j.id}
                testID={`form-job-${i}`}
                label={j.name}
                chosen={jobId === j.id}
                onPress={() => {
                  touch("job");
                  setJobId(j.id);
                }}
              />
            ))}
          </Choices>
        )}
      </Labelled>
      <Labelled label={t.crew.form.hours}>
        <TimeStepper
          testID="form-start"
          label={t.crew.form.start}
          value={start}
          language={language}
          earlier={t.crew.form.earlier(t.crew.form.start)}
          later={t.crew.form.later(t.crew.form.start)}
          onChange={(next) => {
            touch("hours");
            setStart(next);
            if (end > next) return undefined;
            const moved = offeredEnd(next);
            setEnd(moved);
            return `${t.crew.form.end}: ${wallTime(moved, language)}`;
          }}
        />
        <TimeStepper
          testID="form-end"
          label={t.crew.form.end}
          value={end}
          language={language}
          earlier={t.crew.form.earlier(t.crew.form.end)}
          later={t.crew.form.later(t.crew.form.end)}
          kept={(next) => (next > start ? next : end)}
          onChange={(next) => {
            touch("hours");
            setEnd(next);
          }}
        />
      </Labelled>
    </SheetPage>
  );
}
