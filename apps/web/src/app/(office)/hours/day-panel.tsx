"use client";

// A person's day, in the side panel a cell of the Hours week opens: each session of that
// work date as the server derives it, and under it each entry with its time, who recorded
// it and its flags; the clock-out also says what its stretch is marked for. A correction
// stands beside the entry it replaced, both values shown: nothing here is erased. Times are
// in the zone the work dates were judged in, never the browser's.
//
// On a phone it is the whole window, and its way back names the dates it was opened from.
//
// Its head has the person, the day and, where the day asks for a look, its place among those
// that do; two arrows go to the one before and the one after. An arrow approves nothing and
// stores nothing. A form takes the day's place, one at a time, and the arrows are gone while
// one is open.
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
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";

import type { AppRouter } from "@trader/api";
import type { inferRouterOutputs } from "@trpc/server";

import controls from "../../controls.module.css";
import { heldHours, hours as figure, jobOption, zoneName } from "../../format";
import {
  askAgain,
  blocking,
  codeOf,
  EmptyState,
  Failure,
  RefreshFailed,
} from "../../failure";
import { swaps } from "../../leaving";
import { LoadingRows } from "../../loading-rows";
import { Field, focusFirstRefused } from "../../field";
import { Note } from "../../note";
import { PanelFoot } from "../../panel-foot";
import { writeFailed } from "../../refusal";
import { DestructiveAction } from "../../row-editor";
import { useStrings } from "../../i18n";
import { useInstant } from "../../now";
import { SidePanel } from "../../side-panel";
import { FlagWords, ToneIcon } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useOnScreen } from "../../use-on-screen";
import { useNarrow, usePane } from "../../use-wide";
import { WriteButton } from "../../write-button";
import { Parts } from "../parts";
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
  workedOf,
  type AddedType,
  type LedgerEvent,
  type LedgerSession,
  type Preview,
  type SessionDraft,
  type Unminted,
} from "./correction-set";
import { Arrow } from "../../arrow";
import {
  aroundDay,
  askingDays,
  dayInSchedule,
  dayKey,
  missingDraft,
  missingForm,
  plannedFor,
  visitHundredths,
  wasLeft,
  type AskingDay,
  type Hours,
  type Range,
} from "./hours-view";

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
// What came of a correction whose day was left first: the page says it, a line for each day
// (hours-view.ts, dayKey), with `whose` it was, the person and the day.
export type Told = {
  key: string;
  whose: string;
  text: string;
  tone: "saved" | "error";
};

export function DayPanel({
  workerId,
  day,
  answer,
  whole,
  range,
  editor,
  onEdit,
  starts,
  onStarted,
  opensFrom,
  keys,
  onClose,
  onTold,
  onOpen,
}: {
  workerId: string;
  day: string;
  // What the page shows, for the person's name and the days that ask for a look; undefined
  // until it is read.
  answer: Hours | undefined;
  // The same dates with every day of this person's, for the figures their day says: undefined
  // until it is read, and while the page asks for another person alone.
  whole: Hours | undefined;
  range: Range;
  // The form open in the day's place: a visit's, by its root entry, or the missing hours'.
  editor: string | null;
  onEdit: (editor: string | null) => void;
  // The open visit's form opens with the day, once.
  starts: boolean;
  onStarted: () => void;
  opensFrom?: string;
  keys: readonly string[];
  onClose: () => void;
  onTold: (told: Told) => void;
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f } = useStrings();
  const trpc = useTRPC();
  const asked: Lookup = { workerId, from: day, to: day };
  // The same read the ledger below makes: here only for what the head says.
  const ledger = useQuery(
    trpc.labor.ledger.queryOptions(asked, {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
  );
  // An address can name somebody the company does not have, whose day the server refuses: it
  // goes out of the address, and the hours stand alone.
  const gone = ledger.data === undefined && codeOf(ledger.error) === "FORBIDDEN";
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  // Known from the page it was opened on, so the title stands from the start.
  const name =
    answer?.people.find((p) => p.id === workerId)?.name ?? ledger.data?.worker.name;
  const asking = answer === undefined ? [] : askingDays(answer);
  const around = answer === undefined ? null : aroundDay(answer, asking, workerId, day);
  const corrected = ledger.data?.sessions.find((s) => s.rootEventId === editor);
  const about =
    editor === MISSING
      ? t.addMissingHours
      : ledger.data !== undefined && corrected !== undefined
        ? t.week.correctFrom(f.clock(corrected.startedAt, ledger.data.timezone))
        : around === null || around.at === null
          ? null
          : t.week.flaggedDay(around.at + 1, asking.length);
  // At the first and the last an arrow stays, and says that it goes nowhere: the focus on it
  // is never lost.
  const arrow = (to: AskingDay | null, which: "before" | "after") => (
    <button
      type="button"
      className={`${controls.secondary} ${styles.arrow}`}
      aria-label={which === "before" ? t.week.previousFlagged : t.week.nextFlagged}
      aria-disabled={to === null || undefined}
      onClick={() => {
        if (to !== null) onOpen(to.worker.id, to.day.workDate);
      }}
    >
      <Arrow to={which} />
    </button>
  );
  const weekDay = f.weekDay(day);
  if (gone) return null;
  return (
    <SidePanel
      title={name ?? weekDay}
      says={name === undefined ? weekDay : t.dayOf(name, weekDay)}
      sub={about === null ? weekDay : `${weekDay} · ${about}`}
      tools={
        around !== null && editor === null && asking.length > 0 ? (
          <>
            {arrow(around.before, "before")}
            {arrow(around.after, "after")}
          </>
        ) : undefined
      }
      keys={keys}
      returnTo={dayKey(workerId, day)}
      opensFrom={opensFrom}
      place={`${t.nav.hours}, ${f.range(range.from, range.to, false)}`}
      onClose={onClose}
      opensAt="top"
      pane
    >
      <Ledger
        // Another person or day is another body, with its own answers on their way.
        key={dayKey(workerId, day)}
        asked={asked}
        answer={whole}
        range={range}
        open={editor}
        setOpen={onEdit}
        starts={starts}
        onStarted={onStarted}
        onTold={onTold}
        onOpen={onOpen}
      />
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
    <span className={`secondary ${styles.said}`}>
      <FlagWords
        flags={held}
        said={{ location: entry.hasLocation ? t.offSite : t.noLocation }}
        asks={counts}
      />
    </span>
  );
}

// A session's entries down a line of points: one per entry in effect, in the order they
// happened, its time at the right; under it who recorded it and when it came in, its flags,
// and the entries a correction replaced, with what they said. The session's marks are on its
// clock-out, the entry to correct. A void is a point of its own, last.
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
  const by = (e: LedgerEvent) => [
    t.entryBy(e.initiator.name),
    t.entryReceived(f.stamp(e.serverTimestamp, zone)),
  ];
  return (
    <ul className={styles.entries}>
      {rows.map(({ now, before }) => (
        <li key={now.id}>
          <p className={styles.entry}>
            <span className="body-strong">{t.entryTypes[now.type]}</span>
            <span className={styles.time}>{f.stamp(now.clientTimestamp, zone)}</span>
          </p>
          {/* Who recorded the value that stands, directly under it; then each value it
              replaced, newest first, with who recorded that one in the same sentence, so
              no recorder is read against another's time. */}
          <p className="secondary">
            <Parts of={by(now)} />
          </p>
          <EntryFlags
            entry={now}
            marks={now.type === "ended" ? session.marks : []}
            counts={session.accounting === "eligible"}
          />
          {[...before]
            .sort((a, b) => b.serverTimestamp.getTime() - a.serverTimestamp.getTime())
            .map((was) => (
              <p key={was.id} className={`secondary ${styles.was}`}>
                <Parts
                  of={[
                    t.entryWas(f.stamp(was.clientTimestamp, zone)),
                    was.job.id === now.job.id ? null : was.job.name,
                    ...by(was),
                  ]}
                />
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

// The hours a draft would give, said beneath its times as they are typed. `more`: what those
// hours leave out.
function PreviewLine({ preview, more }: { preview: Preview; more?: string }) {
  const { t, f } = useStrings();
  return (
    <p className={styles.preview} role="status">
      <strong className="body-strong">
        {preview === null
          ? t.previewNone
          : preview.open
            ? t.previewOpen(f.duration(preview.workedMs))
            : t.previewWorked(f.duration(preview.workedMs))}
      </strong>
      {more !== undefined && ` ${more}`}
    </p>
  );
}

// One visit of the day: its job and the server's hours for it, when, what of it was worked
// and what was break, whether it counts, what was planned, and its entries.
function Visit({
  session: s,
  hundredths,
  planned,
  zone,
  correct,
}: {
  session: LedgerSession;
  hundredths: number | null;
  planned: ReactNode;
  zone: string;
  // The way into its form, and what came of the last one; none beside another's form.
  correct?: ReactNode;
}) {
  const { t, f } = useStrings();
  const { at: now } = useInstant();
  return (
    <div className={styles.session}>
      <div className={styles.job}>
        <h3 className="heading">{s.job.name}</h3>
        {hundredths !== null && (
          <span className="heading">{t.hoursValue(figure(hundredths))}</span>
        )}
      </div>
      <p className={`secondary ${styles.times}`}>
        <Parts
          of={[
            s.endedAt === null
              ? `${f.clock(s.startedAt, zone)} · ${t.stillOpen}`
              : heldHours(f.stretch(s.startedAt, s.endedAt, zone)),
            `${t.worked}\u00a0${f.duration(workedOf(s, now))}`,
          ]}
        />
      </p>
      <div className={styles.facts}>
        <div>
          <p className="secondary">
            <Parts
              of={[
                s.breakMs === 0 ? null : `${t.breaks}\u00a0${f.duration(s.breakMs)}`,
                s.job.status === "archived" ? t.jobStatus.archived : null,
                t.sessionCounts[s.accounting],
              ]}
            />
          </p>
          {planned}
        </div>
        {correct}
      </div>
      <Entries session={s} zone={zone} />
    </div>
  );
}

function Ledger({
  asked,
  answer,
  range,
  open,
  setOpen,
  starts,
  onStarted,
  onTold,
  onOpen,
}: {
  asked: Lookup;
  answer: Hours | undefined;
  range: Range;
  open: string | null;
  setOpen: (editor: string | null) => void;
  starts: boolean;
  onStarted: () => void;
  onTold: (told: Told) => void;
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f, language } = useStrings();
  const { at, day: today } = useInstant();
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
  const key = dayKey(asked.workerId, asked.from);
  const [notice, setNotice] = useState<Notice | null>(null);
  const panelOpen = useOnScreen();
  // An editor that closes hands the focus back to what opened it, once that is drawn: Add
  // missing hours is in the foot only while no editor is open.
  const [back, setBack] = useState<string | null>(null);
  useEffect(() => {
    if (open === null && back !== null) document.getElementById(toggleId(back))?.focus();
  }, [open, back]);
  // A correction written: the day comes in where its form stood, as another record's text does.
  const day = useRef<HTMLElement>(null);
  const written = useRef(false);
  useLayoutEffect(() => {
    if (open !== null || !written.current) return;
    written.current = false;
    const [text, box] = [day.current?.parentElement, day.current?.closest("dialog")];
    if (text && box) swaps({ box, text });
  }, [open]);
  // The form of the visit left open, as Today's Correct asks: once the day is read as it
  // is, and with it one clock out to type. Ended meanwhile, the day alone.
  const [stopping, setStopping] = useState<string | null>(null);
  const start = useRef({ setOpen, onStarted });
  useEffect(() => {
    start.current = { setOpen, onStarted };
  });
  const running = ledger.data?.sessions.find((s) => !s.complete)?.rootEventId;
  const ready = starts && ledger.data !== undefined && !ledger.isFetching;
  useEffect(() => {
    if (!ready) return;
    start.current.onStarted();
    if (running !== undefined) start.current.setOpen(running);
  }, [ready, running]);
  if (ready && running !== undefined && stopping !== running) setStopping(running);
  const schedule = (
    // In a box of its own: a foot's link by itself is one of two ways to do the same.
    <span className={styles.schedule}>
      <Link
        className={controls.linkTarget}
        href={dayInSchedule(asked.workerId, asked.from, today)}
      >
        {t.todayScreen.seeSchedule}
      </Link>
    </span>
  );
  if (ledger.isPending)
    return (
      <>
        <LoadingRows rows={3} />
        {/* The foot stands from the first frame, and its button waits for the day. */}
        <PanelFoot onCancel={null}>
          <button
            type="button"
            className={`${controls.secondary} ${styles.missing}`}
            disabled
          >
            {t.addMissingHours}
          </button>
          {schedule}
        </PanelFoot>
      </>
    );
  if (blocking([ledger]) !== undefined || ledger.data === undefined) {
    // With it the jobs a correction chooses from, and the day's shift.
    return (
      <Failure error={ledger.error} onRetry={() => askAgain([ledger, jobs, planned])} />
    );
  }
  const r = ledger.data;
  const zone = r.timezone;
  // A clock of theirs left open: on this day, or on another, which a press opens. One that
  // runs since today asks for nothing, on any day of theirs.
  const left =
    r.openSession !== null && wasLeft(r.openSession, dayIn(new Date(at), zone))
      ? r.openSession
      : null;
  const [beforeDay, afterDay] = t.hoursOpenSince("\n").split("\n");
  // The person's sum for the dates on the page, the server's.
  const total =
    answer === undefined
      ? null
      : (answer.workers.find((w) => w.worker.id === r.worker.id)?.hundredths ?? 0);
  const jobOptions: JobOption[] = (jobs.data ?? []).map((j) => ({
    id: j.id,
    name: j.name,
    status: j.status,
  }));

  // One editor at a time, its buttons in the foot. Closed, the focus goes back to what
  // opened it.
  const close = (key: string) => {
    setBack(key);
    setStopping(null);
    setOpen(null);
  };
  const edit = (key: string) => {
    setNotice(null);
    setStopping(null);
    setOpen(key);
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
  const settle = (form: string) => (outcome: Outcome, inEditor: boolean) => {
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
        key,
        whose: t.dayOf(r.worker.name, f.weekDay(asked.from)),
        text,
        tone: saved ? "saved" : "error",
      });
      return;
    }
    const at = elsewhere === null ? form : MISSING;
    setNotice({ key: at, text, ok: saved });
    if (!saved || !inEditor) return;
    written.current = true;
    close(at);
  };
  const noteFor = (form: string) => (
    <Note
      text={notice?.key === form ? notice.text : null}
      tone={notice?.ok === true ? "saved" : "error"}
    />
  );
  // What the ledger moved under is said beside Save, over the entries as they are now.
  const moved = notice !== null && notice.key === open && !notice.ok ? notice.text : null;
  // What the schedule held for a visit, or for a day without one: read a moment after the
  // day, so its line is there before its words.
  const plan = (jobId: string | null) => {
    const shifts = plannedFor(planned.data, r.worker.id, asked.from, jobId);
    return (
      <p className="secondary">
        {shifts === null ? (
          "\u00a0"
        ) : shifts.length === 0 ? (
          t.week.plannedNone
        ) : (
          <Parts
            of={shifts.map((s, i) => {
              const hours = heldHours(f.span(s.expectedStart, s.expectedEnd));
              const said = s.job.id === jobId ? hours : `${hours}, ${s.job.name}`;
              return i === 0 ? t.week.planned(said) : said;
            })}
          />
        )}
      </p>
    );
  };
  const visits = (corrects: boolean) =>
    r.sessions.length === 0 ? (
      <div className={styles.nothing}>
        <EmptyState text={t.emptyHours} />
        {plan(null)}
      </div>
    ) : (
      r.sessions.map((s) => (
        <Visit
          key={s.rootEventId}
          session={s}
          hundredths={
            answer === undefined
              ? null
              : visitHundredths(answer, r.worker.id, asked.from, s, r.sessions)
          }
          planned={plan(s.job.id)}
          zone={zone}
          correct={
            corrects ? (
              <div className={styles.actions}>
                <button
                  id={toggleId(s.rootEventId)}
                  type="button"
                  className={controls.secondary}
                  onClick={() => edit(s.rootEventId)}
                >
                  {t.correct}
                  <span className="visually-hidden">{`: ${s.job.name}, ${f.stamp(s.startedAt, zone)}`}</span>
                </button>
                {noteFor(s.rootEventId)}
              </div>
            ) : undefined
          }
        />
      ))
    );
  const corrected = r.sessions.find((s) => s.rootEventId === open);

  return (
    <section
      ref={day}
      aria-label={r.worker.name}
      className={open === null ? styles.day : undefined}
    >
      <RefreshFailed reads={[ledger]} />
      <p className={`secondary ${styles.line}`}>
        <span>
          {[t.roles[r.worker.role], r.worker.active ? null : t.deactivated]
            .filter((part) => part !== null)
            .join(" · ")}
          {total !== null && (
            <span className={styles.sum}>
              {` · ${t.week.totalOn(f.range(range.from, range.to, false))} `}
              <strong className="body-strong">{t.hoursValue(figure(total))}</strong>
            </span>
          )}
        </span>
        <span>{t.timesIn(zoneName(zone, language))}</span>
      </p>
      {left !== null && (
        <p className={`secondary ${styles.running}`} role="status">
          <ToneIcon tone="attention" />
          <span>
            {r.sessions.some((s) => s.rootEventId === left.rootEventId) ? (
              <>
                <strong className="body-strong">{t.stillOpen}</strong>
                {`. ${t.hoursOpenHere}`}
              </>
            ) : (
              <>
                {beforeDay}
                <button type="button" onClick={() => onOpen(r.worker.id, left.workDate)}>
                  {f.weekDay(left.workDate)}
                </button>
                {afterDay}
              </>
            )}
          </span>
        </p>
      )}
      {corrected !== undefined ? (
        <SessionCorrection
          // Entries written since are a new draft: the ones in effect may differ. The ledger
          // read again as it was keeps what is typed.
          key={[zone, ...corrected.events.map((e) => e.id)].join(" ")}
          session={corrected}
          workerId={r.worker.id}
          zone={zone}
          jobs={jobOptions}
          stopping={!corrected.complete && stopping === corrected.rootEventId}
          moved={moved}
          onDone={settle(corrected.rootEventId)}
          onCancel={() => close(corrected.rootEventId)}
        />
      ) : open === MISSING ? (
        <>
          <MissingHours
            workerId={r.worker.id}
            zone={zone}
            jobs={jobOptions}
            from={missingDraft(planned.data, r.worker.id, asked.from, jobOptions)}
            moved={moved}
            onDone={settle(MISSING)}
            onCancel={() => close(MISSING)}
          />
          <div className={styles.after}>{visits(false)}</div>
        </>
      ) : (
        <>
          {visits(true)}
          <PanelFoot onCancel={null} note={noteFor(MISSING)}>
            <button
              id={toggleId(MISSING)}
              type="button"
              className={`${controls.secondary} ${styles.missing}`}
              onClick={() => edit(MISSING)}
            >
              {t.addMissingHours}
            </button>
            {schedule}
          </PanelFoot>
        </>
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
        if (editorOpen())
          return setRefusal(
            denied ? t.notPermitted : writeFailed(t, error, t.correctionUnsent),
          );
        const text = denied
          ? t.correctionNotSaved(t.notPermitted)
          : writeFailed(t, error, t.correctionUnknown);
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

// An editor as it opens, in the place of the day's times: the panel stands at its top again,
// where it says whose day it is and what is wrong with it, and the first field has the focus,
// brought into view only where it is out of it.
function useRevealed() {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = ref.current;
    if (form === null) return;
    form.closest("dialog")?.scrollTo(0, 0);
    const first =
      form.querySelector<HTMLElement>("[data-autofocus]") ??
      form.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea");
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: "nearest" });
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
  first = false,
  refused = null,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  required: boolean;
  bad: boolean;
  // The one its form was opened for: it takes the focus.
  first?: boolean;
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
        data-autofocus={first || undefined}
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
  stopping,
  moved,
  onDone,
  onCancel,
}: {
  session: LedgerSession;
  workerId: string;
  zone: string;
  jobs: JobOption[];
  // Opened to say when they stopped: a clock out stands among the times, empty.
  stopping: boolean;
  // What was sent was refused because the ledger had moved: said until something is changed.
  moved: string | null;
  onDone: (outcome: Outcome, inEditor: boolean) => void;
  onCancel: () => void;
}) {
  const { t, f } = useStrings();
  const { at: now } = useInstant();
  const id = session.rootEventId;
  const [draft, setDraft] = useState<SessionDraft>(() => {
    const as = draftOf(session, zone);
    return stopping ? { ...as, added: [{ type: "ended", at: "" }] } : as;
  });
  const [changed, setChanged] = useState(false);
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
  // The act that removes: at the foot's end, or, where that is narrower, in the pane and on a
  // phone, last in the form.
  const [pane, phone] = [usePane(), useNarrow()];
  const narrow = pane || phone;
  const act = voided ? undefined : (
    <DestructiveAction
      quiet
      label={t.voidSession}
      effect={t.voidSessionEffect}
      disabled={sending}
      onConfirm={() => send(voidOperation(session))}
    />
  );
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
    setChanged(true);
    setDraft(next);
  };
  const setAdded = (i: number, patch: Partial<SessionDraft["added"][number]>) =>
    change({
      ...draft,
      added: draft.added.map((a, n) => (n === i ? { ...a, ...patch } : a)),
    });
  // With the clock out still to type, the hours are the ones so far.
  const typed =
    stopping && draft.added[0]?.at === ""
      ? { ...draft, added: draft.added.slice(1) }
      : draft;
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
      className={styles.editor}
      aria-label={t.correctionOf(session.job.name, f.stamp(session.startedAt, zone))}
      noValidate
      onSubmit={save}
    >
      <JobSelect
        id={`correct-${id}-job`}
        value={draft.jobId}
        jobs={options}
        refused={refusalOf("job")}
        onChange={(jobId) => change({ ...draft, jobId })}
      />
      {inEffect(session).map((e) => (
        <TimeField
          key={e.id}
          id={`correct-${id}-${e.id}`}
          label={t.entryTypes[e.type]}
          value={draft.times[e.id] ?? ""}
          required
          bad={badField === e.id}
          refused={refusalOf(e.id)}
          onChange={(at) => change({ ...draft, times: { ...draft.times, [e.id]: at } })}
        />
      ))}
      {stopping && (
        <TimeField
          id={`correct-${id}-added-0`}
          label={t.entryTypes.ended}
          value={draft.added[0]?.at ?? ""}
          required
          first
          bad={badField === "added-0"}
          refused={refusalOf("added-0")}
          onChange={(at) => setAdded(0, { at })}
        />
      )}
      <PreviewLine preview={sessionPreview(session, typed, zone, now)} />
      {stopping && <p className="secondary">{t.correctionStop}</p>}
      <p className="secondary">{t.correctionExplain}</p>
      {draft.added.map((added, i) => {
        if (stopping && i === 0) return null;
        const n = stopping ? i : i + 1;
        return (
          // By position: the rows have no identity of their own until they are saved.
          <div key={i} className={styles.added}>
            <Field id={`correct-${id}-added-${i}-type`} label={t.addedEntryType(n)}>
              <select
                id={`correct-${id}-added-${i}-type`}
                className={controls.select}
                value={added.type}
                onChange={(e) => setAdded(i, { type: e.target.value as AddedType })}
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
              label={t.addedEntryTime(n)}
              value={added.at}
              required
              bad={badField === `added-${i}`}
              refused={refusalOf(`added-${i}`)}
              onChange={(at) => setAdded(i, { at })}
            />
            <button
              type="button"
              className={controls.quiet}
              onClick={() =>
                change({ ...draft, added: draft.added.filter((_, at) => at !== i) })
              }
            >
              {t.remove}
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className={controls.textAction}
        onClick={() =>
          change({ ...draft, added: [...draft.added, { type: "ended", at: "" }] })
        }
      >
        {t.addEntry}
      </button>
      <div className={styles.after}>
        <Entries session={session} zone={zone} />
      </div>
      {narrow && act !== undefined && <div className={styles.after}>{act}</div>}
      <PanelFoot
        onCancel={onCancel}
        note={<Refusal text={refusal ?? (changed ? null : moved)} />}
        end={narrow ? undefined : act}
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
  moved,
  onDone,
  onCancel,
}: {
  workerId: string;
  zone: string;
  jobs: JobOption[];
  // The shift the form starts from (hours-view.ts, missingDraft), or null: none that day,
  // or the schedule not read yet.
  from: { jobId: string; start: string; end: string } | null;
  moved: string | null;
  onDone: (outcome: Outcome, inEditor: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useStrings();
  const { at: now } = useInstant();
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
      className={styles.editor}
      aria-label={t.addMissingHours}
      noValidate
      onSubmit={save}
    >
      <p className="body">{t.missingHoursExplain}</p>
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
      <PreviewLine preview={missingPreview(draft, zone, now)} more={t.missingNoBreak} />
      {filled && <p className="secondary">{t.missingFromShift}</p>}
      <PanelFoot onCancel={onCancel} note={<Refusal text={refusal ?? moved} />}>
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
