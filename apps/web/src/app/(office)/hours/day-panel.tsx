"use client";

// A person's day, in the side panel a cell of the Hours week opens: each session of that
// work date as the server derives it, and under it each entry with its time, who recorded
// it and its flags; the clock-out also says what its stretch is marked for. A correction
// stands beside the entry it replaced, both values shown: nothing here is erased. Times are
// in the zone the work dates were judged in, never the browser's.
//
// It is also where the office fixes a mistake, and the action is named Correct, never
// Edit: nothing is edited. The hours shown while times are typed are a preview only
// (correction-set.ts). Each save is one `labor.correct` set, written all or nothing; what
// it wrote is read back from the server, so the panel never shows a correction the server
// has not confirmed, and the week behind it is read again. An answer that comes once its
// editor, or the whole panel, is closed is said all the same, where the person then is.
//
// Which person and day is the address's to say (hours-view.ts, DAY_FILTERS), so a panel
// can be linked.
import { dayIn, mondayOf } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";

import type { AppRouter } from "@trader/api";
import type { inferRouterOutputs } from "@trpc/server";

import controls from "../../controls.module.css";
import { jobOption, zoneName } from "../../format";
import { blocking, codeOf, EmptyState, Failure, RefreshFailed } from "../../failure";
import { LoadingRows } from "../../loading-rows";
import { Field, focusFirstRefused } from "../../field";
import { Note } from "../../note";
import { PanelContext, PanelFoot } from "../../panel-foot";
import { DestructiveAction, EditorSection } from "../../row-editor";
import { useStrings } from "../../i18n";
import { useInstant } from "../../now";
import { SidePanel } from "../../side-panel";
import { FlagWords, StatusBadge, ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { WriteButton } from "../../write-button";
import styles from "./day-panel.module.css";
import {
  createMinter,
  draftOf,
  inEffect,
  missingHours,
  missingPreview,
  refusedField,
  savedDay,
  sessionOperations,
  sessionPreview,
  voidOperation,
  type AddedType,
  type LedgerEvent,
  type LedgerSession,
  type Preview,
  type SessionDraft,
  type Unminted,
} from "./correction-set";
import { missingDraft, missingForm, openTone } from "./hours-view";

type Lookup = { workerId: string; from: string; to: string };

// Every answer `labor.correct` refuses with has a sentence: a code added on the server fails
// to compile here until it has one.
type CorrectionCode = Extract<
  inferRouterOutputs<AppRouter>["labor"]["correct"],
  { result: "rejected" }
>["code"];
// Held to the catalog: `correctionRejected` must have a sentence for each.
type Rejected = Record<CorrectionCode, string>;

// The server's refusal of a correction that is about no one control (one about a control
// stands under it, useCorrection): beside Save, and the sentence itself takes the focus (read at once, scrolled to), and the focus stays in the
// editor rather than falling to the page.
function Refusal({ text }: { text: string | null }) {
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (text !== null) at.current?.focus();
  }, [text]);
  return (
    <div ref={at} tabIndex={-1} className={styles.refusal}>
      <Note text={text} />
    </div>
  );
}

// The editor for hours nobody recorded has no session to hang from.
const MISSING = "missing";

// The button that opens an editor: focus goes back to it when its correction is written.
const toggleId = (key: string) => `correct-toggle-${key}`;

type JobOption = {
  id: string;
  name: string;
  status: "open" | "complete" | "archived";
};
// What a correction did, said beneath the control that opened its editor.
type Notice = { key: string; text: string; ok: boolean };
// Written, and on which work date when the set wrote a clock in (correction-set.ts,
// savedDay); or not, because the ledger had moved; or, for an editor closed by the time the
// answer came, whatever else it was, in words that stand without the editor.
type Outcome =
  | { result: "saved"; day: string | null }
  | { result: "changed" }
  | { result: "failed"; text: string };
// What came of a correction whose panel was closed first: the page says it.
export type Told = { text: string; tone: "saved" | "error" };

// Whether the piece that asked is still on screen when an answer comes.
function useOnScreen(): () => boolean {
  const on = useRef(false);
  useEffect(() => {
    on.current = true;
    return () => {
      on.current = false;
    };
  }, []);
  return () => on.current;
}

export function DayPanel({
  workerId,
  day,
  signInHref,
  keys,
  onClose,
  onTold,
}: {
  workerId: string;
  day: string;
  signInHref: string;
  keys: readonly string[];
  onClose: () => void;
  onTold: (told: Told) => void;
}) {
  const { t, f } = useStrings();
  const trpc = useTRPC();
  const asked: Lookup = { workerId, from: day, to: day };
  // The same read the ledger below makes: here only for the person's name in the title.
  const ledger = useQuery(
    trpc.labor.ledger.queryOptions(asked, {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
  );
  const title =
    ledger.data === undefined
      ? f.weekDay(day)
      : t.dayOf(ledger.data.worker.name, f.weekDay(day));
  return (
    <SidePanel title={title} keys={keys} onClose={onClose}>
      <Ledger asked={asked} signInHref={signInHref} onTold={onTold} />
    </SidePanel>
  );
}

// An entry's flags and the marks it is shown with, in one line of words. A `location` flag
// says which it is: no stamp was recorded, or one was and it is off the jobsite. An entry
// that no longer `counts`, replaced or voided, still says them and asks for nothing.
function EntryFlags({
  entry,
  marks = [],
  counts,
}: {
  entry: LedgerEvent;
  marks?: LedgerSession["marks"];
  counts: boolean;
}) {
  const { t } = useStrings();
  const held = [...entry.flags, ...marks];
  if (held.length === 0) return null;
  return (
    <span className={styles.said}>
      <FlagWords
        flags={held}
        said={{ location: entry.hasLocation ? t.offSite : t.noLocation }}
        asks={counts}
      />
    </span>
  );
}

// A session's entries: one line per entry in effect, in the order they happened, and
// under each the entries a correction replaced, with what they said. The session's marks are
// on its clock-out, the entry to correct. A void is a line of its own, last.
function Entries({ session, zone }: { session: LedgerSession; zone: string }) {
  const { t, f } = useStrings();
  const byRoot = new Map<string, LedgerEvent[]>();
  const voids: LedgerEvent[] = [];
  for (const e of session.events) {
    if (e.type === "voided") voids.push(e);
    else {
      const root = e.correctsEventId ?? e.id;
      byRoot.set(root, [...(byRoot.get(root) ?? []), e]);
    }
  }
  const rows = [...byRoot.values()]
    .map((list) => ({
      now: list.find((e) => e.effect === "in_effect") ?? list.at(-1)!,
      before: list.filter((e) => e.effect === "superseded"),
    }))
    .sort((a, b) => a.now.clientTimestamp.getTime() - b.now.clientTimestamp.getTime());
  const by = (e: LedgerEvent) =>
    `${t.entryBy(e.initiator.name)} · ${t.entryReceived(f.stamp(e.serverTimestamp, zone))}`;
  return (
    <ul className={styles.entries}>
      {rows.map(({ now, before }) => (
        <li key={now.id}>
          <p className={styles.entry}>
            <span className="body-strong">{t.entryTypes[now.type]}</span>
            <span className={styles.time}>{f.stamp(now.clientTimestamp, zone)}</span>
            <EntryFlags
              entry={now}
              marks={now.type === "ended" ? session.marks : []}
              counts={session.accounting === "eligible"}
            />
          </p>
          {/* Who recorded the value that stands, directly under it; then each value it
              replaced, newest first, with who recorded that one in the same sentence, so
              no recorder is read against another's time. */}
          <p className="secondary">{by(now)}</p>
          {[...before]
            .sort((a, b) => b.serverTimestamp.getTime() - a.serverTimestamp.getTime())
            .map((was) => (
              <p key={was.id} className={`secondary ${styles.was}`}>
                <span>
                  {t.entryWas(f.stamp(was.clientTimestamp, zone))}
                  {was.job.id !== now.job.id && ` · ${was.job.name}`}
                  {` · ${by(was)}`}
                </span>
                <EntryFlags entry={was} counts={false} />
              </p>
            ))}
        </li>
      ))}
      {voids.map((e) => (
        <li key={e.id}>
          <p className={styles.entry}>
            <span className="body-strong">{t.entryVoids}</span>
            <span className={styles.time}>{f.stamp(e.serverTimestamp, zone)}</span>
          </p>
          <p className="secondary">{t.entryBy(e.initiator.name)}</p>
        </li>
      ))}
    </ul>
  );
}

// The hours a draft would give, said beneath its times as they are typed.
function PreviewLine({ preview }: { preview: Preview }) {
  const { t, f } = useStrings();
  return (
    <p className={`secondary ${styles.preview}`} role="status">
      {preview === null
        ? t.previewNone
        : preview.open
          ? t.previewOpen(f.duration(preview.workedMs))
          : t.previewWorked(f.duration(preview.workedMs))}
    </p>
  );
}

function Ledger({
  asked,
  signInHref,
  onTold,
}: {
  asked: Lookup;
  signInHref: string;
  onTold: (told: Told) => void;
}) {
  const { t, f, language } = useStrings();
  const { at: now } = useInstant();
  const trpc = useTRPC();
  // Not refetched behind an open editor, on focus or on reconnect: an answer with other
  // entries would remount the editor and lose what is typed, and a correction is built from
  // what is on screen; the server refuses one built from an entry no longer in effect.
  const ledger = useQuery(
    trpc.labor.ledger.queryOptions(asked, {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
  );
  const jobs = useQuery(trpc.job.list.queryOptions());
  // That week's schedule: missing hours start from the person's shift of the day.
  const planned = useQuery(
    trpc.shift.week.queryOptions({ weekStart: mondayOf(asked.from) }),
  );
  const queryClient = useQueryClient();
  const panel = useContext(PanelContext);
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const panelOpen = useOnScreen();
  // An editor that closes hands the focus back to what opened it, once that is drawn: Add
  // missing hours is in the foot only while no editor is open.
  const [back, setBack] = useState<string | null>(null);
  useEffect(() => {
    if (open === null && back !== null) document.getElementById(toggleId(back))?.focus();
  }, [open, back]);
  if (ledger.isPending)
    return (
      <>
        <LoadingRows rows={3} />
        {/* The foot's button stands from the first frame, and waits for the day. */}
        <PanelFoot onCancel={null}>
          <button type="button" className={controls.secondary} disabled>
            {t.addMissingHours}
          </button>
        </PanelFoot>
      </>
    );
  if (blocking([ledger]) !== undefined || ledger.data === undefined) {
    return (
      <Failure
        error={ledger.error}
        signInHref={signInHref}
        onRetry={() => void ledger.refetch()}
      />
    );
  }
  const r = ledger.data;
  const zone = r.timezone;
  // The company's day: a clock running since a day before it asks for a correction.
  const today = dayIn(new Date(now), zone);
  // The day a clock of theirs is running since, when that is not one of this day's sessions.
  const openElsewhere =
    r.openSession !== null &&
    !r.sessions.some((s) => s.rootEventId === r.openSession?.rootEventId)
      ? { day: r.openSession.workDate, tone: openTone(r.openSession.workDate, today) }
      : null;
  const jobOptions: JobOption[] = (jobs.data ?? []).map((j) => ({
    id: j.id,
    name: j.name,
    status: j.status,
  }));

  // One editor at a time, its buttons in the foot. Closed, the focus goes back to what
  // opened it.
  const close = (key: string) => {
    setBack(key);
    setOpen(null);
  };
  const toggle = (key: string) => {
    setNotice(null);
    if (open === key) close(key);
    else setOpen(key);
  };
  // A correction that was written closes its editor and hands focus back to what opened it; one
  // the ledger had moved under stays open on the ledger as it is now. Either way the ledger
  // is read again: what is shown is the server's. Hours that went to another day are not in
  // this panel once it is: the note says which day, and stands with the focus at the control
  // that is always here.
  //
  // With its editor closed before the answer, nothing is moved or closed: it is said under
  // the control that opened the editor. With the panel closed too, the page says it, but for
  // a plain save, which the week shows by itself.
  const settle = (key: string) => (outcome: Outcome, inEditor: boolean) => {
    const saved = outcome.result === "saved";
    const elsewhere = saved && outcome.day !== asked.from ? outcome.day : null;
    const text =
      outcome.result === "failed"
        ? outcome.text
        : outcome.result === "changed"
          ? t.correctionChanged
          : elsewhere === null
            ? t.correctionSaved
            : t.correctionSavedOn(f.day(elsewhere));
    void queryClient.invalidateQueries(trpc.labor.ledger.queryFilter(asked));
    if (!panelOpen()) {
      if (saved && elsewhere === null) return;
      onTold({
        text: `${t.dayOf(r.worker.name, f.weekDay(asked.from))}: ${text}`,
        tone: saved ? "saved" : "error",
      });
      return;
    }
    const at = elsewhere === null ? key : MISSING;
    setNotice({ key: at, text, ok: saved });
    if (!saved || !inEditor) return;
    close(at);
  };
  const noteFor = (key: string) => (
    <Note
      text={notice?.key === key ? notice.text : null}
      tone={notice?.ok === true ? "saved" : "error"}
    />
  );

  return (
    <section aria-label={r.worker.name}>
      <RefreshFailed reads={[ledger]} />
      <p className={`secondary ${styles.line}`}>
        {[
          t.roles[r.worker.role],
          r.worker.active ? null : t.deactivated,
          t.timesIn(zoneName(zone, language)),
        ]
          .filter((part) => part !== null)
          .join(" · ")}
      </p>
      {openElsewhere !== null && (
        <div className={`${styles.running} ${styles[openElsewhere.tone]}`} role="status">
          <ToneIcon tone={openElsewhere.tone} />
          <p className="body-strong">{t.hoursOpenSince(f.day(openElsewhere.day))}</p>
        </div>
      )}
      {/* While an editor has the foot, what is said of missing hours stands here. */}
      {open === null ? (
        <PanelFoot onCancel={null} note={noteFor(MISSING)}>
          <button
            id={toggleId(MISSING)}
            type="button"
            className={controls.secondary}
            onClick={() => toggle(MISSING)}
          >
            {t.addMissingHours}
          </button>
        </PanelFoot>
      ) : (
        noteFor(MISSING)
      )}
      {open === MISSING && (
        <MissingHours
          workerId={r.worker.id}
          zone={zone}
          jobs={jobOptions}
          from={missingDraft(planned.data, r.worker.id, asked.from, jobOptions)}
          onDone={settle(MISSING)}
          onCancel={() => toggle(MISSING)}
        />
      )}
      {r.sessions.length === 0 ? (
        <EmptyState text={t.emptyHours} />
      ) : (
        r.sessions.map((s) => (
          <div key={s.rootEventId} className={styles.session}>
            <h3 className="body-strong">
              {s.job.name} ·{" "}
              {s.endedAt === null
                ? `${f.clock(s.startedAt, zone)}–`
                : f.stretch(s.startedAt, s.endedAt, zone)}
            </h3>
            <p className={`secondary ${styles.line} ${styles.flags}`}>
              <span>
                {[
                  `${t.worked} ${f.duration(s.structuralWorkedMs)}`,
                  s.breakMs === 0 ? null : `${t.breaks} ${f.duration(s.breakMs)}`,
                  s.job.status === "archived" ? t.jobStatus.archived : null,
                  s.corrected ? t.timeCorrected : null,
                  t.sessionCounts[s.accounting],
                ]
                  .filter((part) => part !== null)
                  .join(" · ")}
              </span>
              {!s.complete && (
                <StatusBadge tone={openTone(asked.from, today)} label={t.stillOpen} />
              )}
            </p>
            <Entries session={s} zone={zone} />
            <div className={styles.actions}>
              <button
                id={toggleId(s.rootEventId)}
                type="button"
                className={controls.textAction}
                aria-expanded={open === s.rootEventId}
                aria-controls={`correct-${s.rootEventId}`}
                onClick={() => panel?.leave(() => toggle(s.rootEventId))}
              >
                {t.correct}
                <span className="visually-hidden">{`: ${s.job.name}, ${f.stamp(s.startedAt, zone)}`}</span>
              </button>
              {noteFor(s.rootEventId)}
            </div>
            {open === s.rootEventId && (
              <SessionCorrection
                // Entries written since are a new draft: the ones in effect may differ. The
                // ledger read again as it was keeps what is typed.
                key={[zone, ...s.events.map((e) => e.id)].join(" ")}
                session={s}
                workerId={r.worker.id}
                zone={zone}
                jobs={jobOptions}
                onDone={settle(s.rootEventId)}
                onCancel={() => toggle(s.rootEventId)}
              />
            )}
          </div>
        ))
      )}
    </section>
  );
}

// Sends one correction set and sorts its answer. `accepted` and `duplicate` are both the set as
// written; `correction_stale` is a ledger that moved, and the screen reads it again; any other
// refusal wrote nothing and is said in the editor, which stays as the office left it: under
// the control it is about when the server names one operation that came from one control
// (refusedField), else beside Save. The set keeps its ids for as long as it is unchanged
// (correction-set.ts), so sending again after no answer cannot record it twice.
//
// The write hears its own answer (`mutationOptions`), so the week is read again and the
// outcome handed on whether or not the editor is still open. A closed one took its set's
// ids with it: what is said then never offers to send the same one again.
function useCorrection(
  workerId: string,
  zone: string,
  // The session the editor corrects; null for the missing hours' form.
  session: LedgerSession | null,
  form: RefObject<HTMLFormElement | null>,
  onDone: (outcome: Outcome, inEditor: boolean) => void,
) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const editorOpen = useOnScreen();
  const [mint, setMint] = useState(() => createMinter());
  const [said, setSaid] = useState<{ text: string; field: string | null } | null>(null);
  // A refusal under a control takes the focus to that control, as every form's does.
  useEffect(() => {
    if (said?.field != null) focusFirstRefused(form.current);
  }, [said, form]);
  const setRefusal = (text: string | null) =>
    setSaid(text === null ? null : { text, field: null });
  const correct = useMutation(
    trpc.labor.correct.mutationOptions({
      onSuccess: (answer, input) => {
        if (answer.result !== "rejected") {
          const day = savedDay(input.operations, zone);
          return onDone({ result: "saved", day }, editorOpen());
        }
        const why = (t.correctionRejected satisfies Rejected)[answer.code];
        if (!editorOpen())
          return onDone({ result: "failed", text: t.correctionNotSaved(why) }, false);
        if (answer.code === "correction_stale")
          return onDone({ result: "changed" }, true);
        // The ids are taken: the same set goes again under new ones.
        if (answer.code === "id_conflict") setMint(() => createMinter());
        setSaid({ text: why, field: refusedField(input, answer.eventId, session) });
      },
      onError: (error) => {
        const denied = codeOf(error) === "FORBIDDEN";
        if (editorOpen()) return setRefusal(denied ? t.notPermitted : t.correctionUnsent);
        const text = denied ? t.correctionNotSaved(t.notPermitted) : t.correctionUnknown;
        onDone({ result: "failed", text }, false);
      },
      // Whatever the answer, and with none: it may have been written all the same.
      onSettled: () => void queryClient.invalidateQueries(trpc.labor.hours.queryFilter()),
    }),
  );
  const send = (operations: Unminted[]) => {
    setSaid(null);
    correct.mutate(mint(workerId, operations));
  };
  return {
    send,
    sending: correct.isPending,
    // Beside Save: a refusal about no one control.
    refusal: said !== null && said.field === null ? said.text : null,
    // Under a control: the server's refusal of what it holds.
    refusalOf: (field: string) => (said?.field === field ? said.text : null),
    setRefusal,
  };
}

// An editor as it opens: brought into view inside the panel, which at phone width opens it
// below the screen, and its first field given the focus.
function useRevealed() {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = ref.current;
    if (form === null) return;
    form.scrollIntoView({ block: "nearest" });
    form
      .querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")
      ?.focus({ preventScroll: true });
  }, []);
  return ref;
}

// A date and time as the company's clock read it. The control has no zone of its own; the
// screen says which one above the days.
function TimeField({
  id,
  label,
  value,
  required,
  bad,
  refused = null,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  required: boolean;
  bad: boolean;
  // The server's refusal of this time.
  refused?: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useStrings();
  return (
    <Field id={id} label={label} error={bad ? t.correctionBadTime : refused}>
      <input
        id={id}
        className={controls.input}
        type="datetime-local"
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function JobSelect({
  id,
  value,
  jobs,
  refused = null,
  onChange,
}: {
  id: string;
  value: string;
  jobs: JobOption[];
  // The server's refusal of this job.
  refused?: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useStrings();
  return (
    <Field id={id} label={t.job} error={refused}>
      <select
        id={id}
        className={controls.select}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {value === "" && <option value="">{t.chooseJob}</option>}
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {jobOption(j.name, j.status, t)}
          </option>
        ))}
      </select>
    </Field>
  );
}

const ADDED_TYPES: AddedType[] = ["paused", "resumed", "ended"];

// One session's correction: every entry in effect with its time, the clock in's job, entries to
// add, and — last and alone — the void. One Save is one set, because some corrections are only
// legal together: a break is its start and its end, and a session moved later is its clock
// in and its clock out.
function SessionCorrection({
  session,
  workerId,
  zone,
  jobs,
  onDone,
  onCancel,
}: {
  session: LedgerSession;
  workerId: string;
  zone: string;
  jobs: JobOption[];
  onDone: (outcome: Outcome, inEditor: boolean) => void;
  onCancel: () => void;
}) {
  const { t, f } = useStrings();
  const id = session.rootEventId;
  const [draft, setDraft] = useState<SessionDraft>(() => draftOf(session, zone));
  const [badField, setBadField] = useState<string | null>(null);
  const revealed = useRevealed();
  const { send, sending, refusal, refusalOf, setRefusal } = useCorrection(
    workerId,
    zone,
    session,
    revealed,
    onDone,
  );
  const voided = session.events.some((e) => e.effect === "void");
  // The session's own job is always offered, listed or not.
  const options = jobs.some((j) => j.id === session.job.id)
    ? jobs
    : [
        {
          id: session.job.id,
          name: session.job.name,
          status: session.job.status,
        },
        ...jobs,
      ];
  const change = (next: SessionDraft) => {
    setBadField(null);
    setRefusal(null);
    setDraft(next);
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    setBadField(null);
    const built = sessionOperations(session, draft, zone);
    if (!built.ok) {
      if (built.problem === "bad_time") {
        setRefusal(null);
        setBadField(built.field);
        focusFirstRefused(revealed.current);
      } else setRefusal(t.correctionTooMany);
      return;
    }
    if (built.operations.length === 0) return setRefusal(t.unchanged);
    send(built.operations);
  };

  return (
    <form
      ref={revealed}
      id={`correct-${id}`}
      className={`${controls.card} ${styles.editor}`}
      aria-label={t.correctionOf(session.job.name, f.stamp(session.startedAt, zone))}
      noValidate
      onSubmit={save}
    >
      <p className="secondary">{t.correctionExplain}</p>
      <EditorSection heading={t.correctionTimes}>
        <div className={styles.fields}>
          {inEffect(session).map((e) => (
            <TimeField
              key={e.id}
              id={`correct-${id}-${e.id}`}
              label={t.entryTypes[e.type]}
              value={draft.times[e.id] ?? ""}
              required
              bad={badField === e.id}
              refused={refusalOf(e.id)}
              onChange={(at) =>
                change({ ...draft, times: { ...draft.times, [e.id]: at } })
              }
            />
          ))}
          <JobSelect
            id={`correct-${id}-job`}
            value={draft.jobId}
            jobs={options}
            refused={refusalOf("job")}
            onChange={(jobId) => change({ ...draft, jobId })}
          />
        </div>
      </EditorSection>
      <PreviewLine preview={sessionPreview(session, draft, zone)} />
      <EditorSection heading={t.correctionAdded}>
        {draft.added.map((added, i) => {
          const set = (patch: Partial<SessionDraft["added"][number]>) =>
            change({
              ...draft,
              added: draft.added.map((a, n) => (n === i ? { ...a, ...patch } : a)),
            });
          return (
            // By position: the rows have no identity of their own until they are saved.
            <div key={i} className={styles.added}>
              <Field id={`correct-${id}-added-${i}-type`} label={t.addedEntryType(i + 1)}>
                <select
                  id={`correct-${id}-added-${i}-type`}
                  className={controls.select}
                  value={added.type}
                  onChange={(e) => set({ type: e.target.value as AddedType })}
                >
                  {ADDED_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t.entryTypes[type]}
                    </option>
                  ))}
                </select>
              </Field>
              <TimeField
                id={`correct-${id}-added-${i}`}
                label={t.addedEntryTime(i + 1)}
                value={added.at}
                required
                bad={badField === `added-${i}`}
                refused={refusalOf(`added-${i}`)}
                onChange={(at) => set({ at })}
              />
              <button
                type="button"
                className={controls.quiet}
                onClick={() =>
                  change({ ...draft, added: draft.added.filter((_, n) => n !== i) })
                }
              >
                {t.remove}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className={controls.secondary}
          onClick={() =>
            change({ ...draft, added: [...draft.added, { type: "ended", at: "" }] })
          }
        >
          {t.addEntry}
        </button>
      </EditorSection>
      <PanelFoot
        onCancel={onCancel}
        note={<Refusal text={refusal} />}
        end={
          voided ? undefined : (
            <DestructiveAction
              quiet
              label={t.voidSession}
              effect={t.voidSessionEffect}
              disabled={sending}
              onConfirm={() => send(voidOperation(session))}
            />
          )
        }
      >
        <WriteButton
          type="submit"
          form={`correct-${id}`}
          className={controls.primary}
          pending={sending}
        >
          {t.saveCorrection}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

// Hours nobody recorded — a phone that never sent them, or an entry the server refused as
// timed in the future: a clock in and, when known, the clock out, as one set. It opens on
// the person's shift of that day where the schedule holds one, and says so; every field
// stays the admin's to change, and what is saved is an entry entered by hand as before.
function MissingHours({
  workerId,
  zone,
  jobs,
  from,
  onDone,
  onCancel,
}: {
  workerId: string;
  zone: string;
  jobs: JobOption[];
  // The shift the form starts from (hours-view.ts, missingDraft), or null: none that day,
  // or the schedule not read yet.
  from: { jobId: string; start: string; end: string } | null;
  onDone: (outcome: Outcome, inEditor: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useStrings();
  const [held, setHeld] = useState(() => missingForm(null, from));
  // The week's schedule may come after the form was opened.
  const form = missingForm(held, from);
  if (form !== held) setHeld(form);
  const { draft, filled } = form;
  const [badField, setBadField] = useState<string | null>(null);
  const revealed = useRevealed();
  const { send, sending, refusal, refusalOf, setRefusal } = useCorrection(
    workerId,
    zone,
    null,
    revealed,
    onDone,
  );
  const change = (patch: Partial<typeof draft>) => {
    setBadField(null);
    setRefusal(null);
    setHeld({ ...form, draft: { ...draft, ...patch }, touched: true });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    setBadField(null);
    if (draft.jobId === "") return;
    const built = missingHours(draft, zone);
    if (!built.ok) {
      setRefusal(null);
      setBadField(built.problem === "bad_time" ? built.field : null);
      return focusFirstRefused(revealed.current);
    }
    send(built.operations);
  };
  return (
    <form
      ref={revealed}
      id={`correct-${MISSING}`}
      className={`${controls.card} ${styles.editor}`}
      aria-label={t.addMissingHours}
      noValidate
      onSubmit={save}
    >
      <p className="secondary">{t.missingHoursExplain}</p>
      {filled && <p className="secondary">{t.missingFromShift}</p>}
      <div className={styles.fields}>
        <JobSelect
          id="missing-job"
          value={draft.jobId}
          jobs={jobs}
          onChange={(jobId) => change({ jobId })}
        />
        <TimeField
          id="missing-start"
          label={t.missingClockIn}
          value={draft.start}
          required
          bad={badField === "start"}
          refused={refusalOf("start")}
          onChange={(start) => change({ start })}
        />
        <TimeField
          id="missing-end"
          label={t.missingClockOut}
          value={draft.end}
          required={false}
          bad={badField === "end"}
          refused={refusalOf("end")}
          onChange={(end) => change({ end })}
        />
      </div>
      <PreviewLine preview={missingPreview(draft, zone)} />
      <PanelFoot onCancel={onCancel} note={<Refusal text={refusal} />}>
        <WriteButton
          type="submit"
          form={`correct-${MISSING}`}
          className={controls.primary}
          pending={sending}
          disabled={draft.jobId === ""}
        >
          {t.addHours}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}
