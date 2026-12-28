"use client";

// Hours: a week of every person's hours, people by days, read through `labor.hours`. Every
// active worker has a row, with or without hours, and a blank day up to the company's today
// opens that person's day as a figure does: it is where hours nobody recorded are added.
// Sessions still open stand in a line above, each name opening that person's day too: none
// of their time is in any figure. Every figure is the server's (labor/day-hours.ts),
// formatted here and never added or rounded in the browser. The dates (use-url-filters.ts)
// and the open day panel (day-panel.tsx) live in the address, so a reload or a pasted link
// shows the same thing. Two arrows beside the dates go a week back and a week on, no further
// than this one; dates that are no week have none.
//
// A day opens beside its week. In a wide window it has a column of its own, which holds the
// days that ask for a look while none is open (day-pane.tsx). Narrower, its panel covers the
// table's right part, and the days change place at once so that the opened one stands beside
// the panel (column-order.ts); on a phone it is the whole window. The server knows no width: the
// second column's room and ground are the styles', there from the first draw, and where the days
// are to change place no figure is drawn until the page has measured how many fit
// (`data-unsettled`).
//
// Other dates show with the press, in the band and in the columns' names, and the figures of
// the dates before go with it: a figure never stands under dates it is not of.
// Until its own come the names keep their rows, empty, and nothing in them opens. The same
// dates with a filter keep their rows until the filtered ones come.
//
// That line reads the same answer as the table, so with Flagged only on it lists only the
// open sessions whose cell is flagged. A `location` flag reads "No location" or "Off-site"
// in the day panel, where each entry says whether a stamp was recorded; in the week table a
// day's mark names it "Location", since a day's flags are a sum over entries and
// `labor.hours` does not say which kind. A day that was only sent later has no mark there:
// the line under the table counts those days. Flagged only is every flag, that one too, and
// with it on such a day has the mark in grey, without a number, and nothing is counted.
import {
  keepPreviousData,
  useIsMutating,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { dayIn } from "@trader/api/contract";
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field } from "../../field";
import { FootBar } from "../../foot-bar";
import { hours, zoneName } from "../../format";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { SidePanel } from "../../side-panel";
import { FlagCount, FlagWords, ToneIcon } from "../../status-badge";
import { toHeading } from "../../toast";
import { useTRPC } from "../../trpc";
import { useInstant } from "../../now";
import { useCompanyZone } from "../../use-company-zone";
import { useAsked, usePanel, useUrlFilters } from "../../use-url-filters";
import { comesIn } from "../../use-wait";
import { paneNow, wideNow } from "../../use-wide";
import { Arrow } from "./arrow";
import { daysBeside, daysInOrder } from "./column-order";
import { DayPane } from "./day-pane";
import { DayPanel, type Told } from "./day-panel";
import {
  DAY_FILTERS,
  dayKey,
  csvFile,
  daysIn,
  daysSentLater,
  FORM_FILTER,
  HOURS_FILTERS,
  isWeek,
  listRows,
  opensDay,
  panelOf,
  rangeOf,
  stepWeek,
  stillOpen,
  weekOf,
  weekRows,
  weekTotals,
  type Cell,
  type Day,
  type Hours,
  type Range,
  type WeekRow,
} from "./hours-view";
import styles from "./hours.module.css";

// What a set of figures is of: which dates, which rows, and whose.
type Question = {
  range: Range;
  flagged: boolean;
  // One person's hours alone, or everyone's.
  person: string | null;
};

export function HoursScreen({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  // Today's calendar day: the company's, as the request was answered, while the page is the
  // server's and at its first render in the browser, then the browser's own (now.tsx).
  const { day } = useInstant();
  const today = () => day;
  const [filters, setFilters] = useUrlFilters(HOURS_FILTERS);
  const opened = usePanel(DAY_FILTERS);
  const panel = panelOf(opened.values);
  const key = panel === null ? null : dayKey(panel.workerId, panel.day);
  // What the day was opened by, where that is no cell of the table: the focus goes back
  // there (`data-opens`), to the same kind of control for a day the arrows led to.
  const [by, setBy] = useState<string | null>(null);
  // The form open in the day's place, and whether the address asks for the open visit's.
  const [form, setForm] = useState<{ of: string; editor: string } | null>(null);
  if (form !== null && form.of !== key) setForm(null);
  const [once, setOnce] = useUrlFilters(FORM_FILTER);
  const [starts, setStarts] = useState(once.open === "1" ? key : null);
  useEffect(() => {
    if (once.open !== "") setOnce({ open: "" });
  }, [once.open, setOnce]);
  const range = rangeOf(filters, today());
  const flagged = filters.flagged === "1";
  // The dates in the form: the range asked for until someone types others.
  const shown = range ?? weekOf(today());
  const person = /^[0-9a-f-]{36}$/.test(filters.person) ? filters.person : null;
  const trpc = useTRPC();
  const read = useQuery(
    trpc.labor.hours.queryOptions(
      {
        ...shown,
        ...(flagged && { flagged: true }),
        ...(person !== null && { workerId: person }),
      },
      { placeholderData: keepPreviousData, enabled: range !== null },
    ),
  );
  // What the answer on hand is of is kept with it (query-client.ts). Under a filter it is
  // drawn as it was until the new one comes; for other dates only its names are.
  const asking: Question = { range: shown, flagged, person };
  const [answered, setAnswered] = useState(asking);
  const arrived = read.data !== undefined && !read.isPlaceholderData;
  if (arrived && JSON.stringify(answered) !== JSON.stringify(asking)) setAnswered(asking);
  const held = read.isPlaceholderData ? answered : asking;
  const emptied = held.range.from !== shown.from || held.range.to !== shown.to;
  const on = emptied ? asking : held;
  const failed = range !== null && blocking([read]) !== undefined;
  // Export's panel: its button's, and the command menu's Export hours.
  const asked = useAsked("export");
  const exporting = asked.open;
  // What came of a correction whose day was closed before the answer: a line for each day,
  // until that day is opened again. Drawn once no panel covers the page, a day's or
  // Export's, and the closing one has given the focus back, two frames on (side-panel.tsx):
  // behind a panel a line is neither seen nor heard, and the focus going back scrolls the
  // page away from it.
  const [told, setTold] = useState<Told[]>([]);
  const [drawn, setDrawn] = useState(told);
  const covered = panel !== null || exporting;
  useEffect(() => {
    if (covered) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setDrawn(told));
    });
    return () => cancelAnimationFrame(frame);
  }, [covered, told]);
  const openDay = (workerId: string, day: string) => {
    setTold((lines) => lines.filter((line) => line.key !== dayKey(workerId, day)));
    opened.show({ who: workerId, day });
  };
  const openFrom = (from: string | null) => (workerId: string, day: string) => {
    setBy(from);
    openDay(workerId, day);
  };
  const [draft, setDraft] = useState<Range | null>(null);
  const typed = draft ?? shown;
  // The two fields keep their own values, as sign-in's does: React empties a field it holds
  // as it takes the page over, and dates typed before then were put back to the range
  // shown. Typed before then: a field's value is not the one its markup came with
  // (`defaultValue`), and those dates are the draft. After that, the fields follow the
  // range shown whenever nothing typed is waiting.
  const fromField = useRef<HTMLInputElement>(null);
  const toField = useRef<HTMLInputElement>(null);
  const tookOver = useRef(false);
  // Dates typed before the take-over, held until they are the draft: a development double
  // mount runs this again before the draft arrives, and would put them back.
  const early = useRef<Range | null>(null);
  useEffect(() => {
    const from = fromField.current;
    const to = toField.current;
    if (from === null || to === null) return;
    if (!tookOver.current) {
      tookOver.current = true;
      if (from.value !== from.defaultValue || to.value !== to.defaultValue) {
        early.current = { from: from.value, to: to.value };
        setDraft(early.current);
        return;
      }
    }
    if (draft !== null) {
      early.current = null;
      return;
    }
    if (early.current !== null) return;
    from.value = shown.from;
    to.value = shown.to;
  }, [draft, shown.from, shown.to]);
  // Whether the dates in the form, typed or shown, are a range the rule refuses: said under
  // the field as they are typed, and cleared as soon as they are a range again.
  const refused =
    draft === null
      ? range === null
      : rangeOf({ ...filters, range: "dates", ...draft }, today()) === null;
  // Under 1,024 px the two dates stand behind a button. Refused, they are in sight.
  const [dates, setDates] = useState(false);
  const datesOpen = dates || refused;

  const [before, after] = [
    range === null ? null : stepWeek(range, "before", today()),
    range === null ? null : stepWeek(range, "after", today()),
  ];
  const thisWeek = useRef<HTMLButtonElement>(null);
  const choose = (next: NonNullable<ReturnType<typeof stepWeek>>) => {
    setDraft(null);
    setFilters(next);
    // The arrow on goes with the last step it makes: the focus stays beside the dates.
    if (next.range === "this") thisWeek.current?.focus();
  };
  // The dates typed become the range. A range the rule refuses keeps what was typed in
  // its fields, under the reason, rather than falling back to this week.
  const apply = () => {
    const asked = { ...filters, range: "dates", from: typed.from, to: typed.to };
    setFilters({ range: "dates", from: typed.from, to: typed.to });
    if (rangeOf(asked, today()) !== null) setDraft(null);
    return rangeOf(asked, today());
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    apply();
  };
  const said = (r: Range) => f.range(r.from, r.to);
  // This year, where the dates end with it: a narrow band has no room to say it.
  const yearOf = (r: Range) => {
    const bare = f.range(r.from, r.to, false);
    return r.to.slice(0, 4) === today().slice(0, 4) && said(r).startsWith(bare)
      ? said(r).slice(bare.length)
      : "";
  };

  return (
    <>
      <PageHeader
        title={t.hoursTitle}
        beside={
          <div
            className={`${controls.presets} ${styles.steps}`}
            role="group"
            aria-label={t.hoursTitle}
          >
            {before !== null && (
              <button
                type="button"
                className={`${controls.secondary} ${styles.step}`}
                aria-label={t.schedule.previousWeek}
                onClick={() => choose(before)}
              >
                <Arrow to="before" />
              </button>
            )}
            {/* On the page before its words change, and said when they do. */}
            <p className={`name ${styles.dates}`} aria-live="polite">
              {range !== null && (
                <span>
                  {said(range).slice(0, said(range).length - yearOf(range).length)}
                  <span className={styles.year}>{yearOf(range)}</span>
                </span>
              )}
            </p>
            {after !== null && (
              <button
                type="button"
                className={`${controls.secondary} ${styles.step}`}
                aria-label={t.schedule.nextWeek}
                onClick={() => choose(after)}
              >
                <Arrow to="after" />
              </button>
            )}
            <button
              ref={thisWeek}
              type="button"
              className={`${controls.secondary} ${styles.step}`}
              onClick={() => choose({ range: "this", from: "", to: "" })}
            >
              {t.week.thisWeek}
            </button>
          </div>
        }
        fact={
          range === null || (read.data === undefined && !read.isPending)
            ? undefined
            : {
                label: t.week.recorded,
                value:
                  read.data === undefined || emptied
                    ? "\u00a0"
                    : t.hoursValue(hours(read.data.totals.hundredths)),
                live: true,
                awaited: read.isPending || emptied,
              }
        }
        actions={
          <>
            <button
              type="button"
              className={`${controls.secondary} ${styles.otherDates}`}
              aria-expanded={datesOpen}
              aria-controls="hours-dates"
              onClick={() => setDates(!datesOpen)}
            >
              {t.week.otherDates}
            </button>
            {/* The two dates are on the page while they are out of sight: what is typed in
                them is kept, and Export takes it. */}
            <form
              id="hours-dates"
              aria-label={t.week.dates}
              className={`${styles.lookup} ${datesOpen ? styles.unfolded : ""}`}
              onSubmit={submit}
            >
              <Field id="hours-from" label={t.planFrom}>
                <input
                  ref={fromField}
                  id="hours-from"
                  className={controls.input}
                  type="date"
                  required
                  defaultValue={typed.from}
                  onChange={(e) => setDraft({ ...typed, from: e.target.value })}
                />
              </Field>
              <Field
                id="hours-to"
                label={t.planThrough}
                error={refused ? t.hoursRange : null}
              >
                <input
                  ref={toField}
                  id="hours-to"
                  className={controls.input}
                  type="date"
                  required
                  defaultValue={typed.to}
                  onChange={(e) => setDraft({ ...typed, to: e.target.value })}
                />
              </Field>
              <button type="submit" className={controls.secondary}>
                {t.week.show}
              </button>
            </form>
            <label className={`${controls.check} ${styles.flagged}`}>
              <input
                type="checkbox"
                checked={flagged}
                onChange={(e) => setFilters({ flagged: e.target.checked ? "1" : "" })}
              />
              <span>{t.week.flaggedOnly}</span>
            </label>
            <FootBar>
              <button
                type="button"
                // One red button in view: an open form has it.
                className={form === null ? controls.primary : controls.secondary}
                data-opens="export"
                disabled={refused}
                onClick={() => {
                  // Export takes the dates just typed, as Show would.
                  if (draft === null || apply() !== null) asked.show();
                }}
              >
                {t.week.export}
              </button>
            </FootBar>
          </>
        }
      />
      {/* A load that failed is said where the hours would be. */}
      {failed && (
        <Failure
          error={read.error}
          signInHref={signInHref}
          onRetry={() => void read.refetch()}
        />
      )}
      {/* One place more than there are lines: it is on the page before its words are, as a
          screen reader needs it to be (note.tsx). */}
      {[...drawn, null].map((line, place) => (
        <Note key={place} text={line?.text ?? null} tone={line?.tone} />
      ))}
      {exporting && range !== null && (
        <ExportDialog
          range={range}
          said={said(range)}
          signInHref={signInHref}
          keys={asked.keys}
          onClose={asked.close}
        />
      )}
      {range !== null && (
        <Shown
          read={read}
          on={on}
          emptied={emptied}
          said={said(on.range)}
          failed={failed}
          opened={panel}
          onEveryone={() => setFilters({ person: "" })}
          onOpen={openFrom(null)}
          onOpenRunning={openFrom("running")}
        />
      )}
      {range !== null && (
        <DayPane
          answer={emptied || failed ? undefined : read.data}
          range={on.range}
          covered={panel !== null}
          onOpen={openFrom("list")}
        />
      )}
      {panel !== null && key !== null && (
        <DayPanel
          workerId={panel.workerId}
          day={panel.day}
          answer={emptied ? undefined : read.data}
          range={on.range}
          editor={form?.of === key ? form.editor : null}
          onEdit={(editor) => setForm(editor === null ? null : { of: key, editor })}
          starts={starts === key}
          onStarted={() => setStarts(null)}
          opensFrom={by === null ? undefined : `${by}-${key}`}
          signInHref={signInHref}
          keys={opened.keys}
          onClose={opened.close}
          onTold={(line) =>
            setTold((lines) => [...lines.filter((l) => l.key !== line.key), line])
          }
          onOpen={openDay}
        />
      )}
    </>
  );
}

// How many days stand whole between the names and a day's panel, as the table is drawn now:
// null until it is measured, and as many as there are where no panel covers the table.
function useDaysBeside(box: RefObject<HTMLElement | null>): number | null {
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    if (box.current === null) return;
    const within = box.current;
    const sized = new ResizeObserver(() => {
      const [names, day] = [...within.querySelectorAll("thead th")].map((th) =>
        th.getBoundingClientRect(),
      );
      if (!wideNow() || paneNow() || names === undefined || day === undefined)
        return setRoom(Infinity);
      const root = document.documentElement;
      const look = getComputedStyle(root);
      const panel =
        parseFloat(look.getPropertyValue("--panel")) * parseFloat(look.fontSize);
      setRoom(daysBeside(names.right, root.clientWidth - panel, day.width));
    });
    sized.observe(within);
    return () => sized.disconnect();
  }, [box]);
  return room;
}

function Shown({
  read,
  on: { range, flagged, person },
  emptied,
  said,
  failed,
  opened,
  onEveryone,
  onOpen,
  onOpenRunning,
}: {
  read: UseQueryResult<Hours, unknown>;
  // What is drawn: the dates asked for, and the rows on hand.
  on: Question;
  // The figures on hand are of other dates: only their names are drawn.
  emptied: boolean;
  said: string;
  // Said under the band (HoursScreen): the table then shows nothing in its place.
  failed: boolean;
  // The day whose panel is open.
  opened: { workerId: string; day: string } | null;
  onEveryone: () => void;
  onOpen: (workerId: string, day: string) => void;
  onOpenRunning: (workerId: string, day: string) => void;
}) {
  const { t, f, language } = useStrings();
  const { at } = useInstant();
  // Known before the hours are, so the sentence under them is whole from the first draw.
  const zone = useCompanyZone();
  const answer = emptied ? undefined : read.data;
  const inTable = failed ? <></> : undefined;
  const days = daysIn(range);
  const box = useRef<HTMLDivElement>(null);
  const room = useDaysBeside(box);
  const chosen = opened === null ? undefined : dayKey(opened.workerId, opened.day);
  const inPlace = isWeek(range)
    ? daysInOrder(days, days.indexOf(opened?.day ?? ""), room ?? Infinity)
    : days;
  // The names stay and the figures under them come in anew, where the days changed place.
  const first = days.indexOf(inPlace[0] ?? "");
  const stood = useRef(first);
  useLayoutEffect(() => {
    if (stood.current === first) return;
    stood.current = first;
    const table = box.current?.querySelector("table");
    if (table != null) comesIn(table, "cells");
  }, [first]);
  // The company's day, by its own zone: a blank day after it is still to come, and a clock
  // running since a day before it asks for a correction.
  const today = answer === undefined ? "" : dayIn(new Date(at), answer.timezone);

  const week = read.data === undefined ? [] : weekRows(read.data, days, flagged);
  const weekColumns: Column<WeekRow>[] = [
    { key: "person", header: t.person, cell: (row) => row.worker.name, total: undefined },
    ...inPlace.map((day): Column<WeekRow> => {
      const index = days.indexOf(day);
      const total =
        answer === undefined ? null : (weekTotals(answer, days)[index] ?? null);
      return {
        key: day,
        // A phone's column is as wide as one word of it, and takes the two on two lines.
        header: f.weekColumn(day).replace("\u00a0", " "),
        number: true,
        empty: (row) => row.days[index] === null,
        cell: (row) => {
          const d = row.days[index] ?? null;
          return d === null ? "" : <DayFigure day={d} flagged={flagged} />;
        },
        open: (row) => {
          const recorded = row.days[index] !== null;
          if (!opensDay({ recorded, day, today, flagged })) return null;
          const label = recorded ? t.week.openDay : t.week.openBlank;
          return {
            label: label(row.worker.name, f.weekDay(day)),
            onOpen: () => onOpen(row.worker.id, day),
            key: dayKey(row.worker.id, day),
          };
        },
        // A day nobody has hours on adds up to none, as a person without hours does.
        total: answer === undefined ? undefined : hours(total?.hundredths ?? 0),
      };
    }),
    {
      key: "total",
      header: t.week.total,
      number: true,
      cell: (row) => <span className="body-strong">{hours(row.hundredths)}</span>,
      // Beside the name, where the column's own, with the unit in it, is not seen.
      narrow: { at: "right", cell: (row) => t.hoursValue(hours(row.hundredths)) },
    },
  ];

  const listColumns: Column<Cell>[] = [
    { key: "date", header: t.date, cell: (c) => f.weekDay(c.workDate) },
    {
      key: "job",
      header: t.job,
      cell: (c) => <Link href={`/jobs/${c.job.id}`}>{c.job.name}</Link>,
    },
    {
      key: "hours",
      header: t.hours,
      number: true,
      cell: (c) => hours(c.hundredths),
      open: (c) => ({
        label: t.week.openDay(c.worker.name, f.weekDay(c.workDate)),
        onOpen: () => onOpen(c.worker.id, c.workDate),
        key: dayKey(c.worker.id, c.workDate),
      }),
      narrow: { at: "right" },
    },
    {
      key: "flags",
      header: t.flags,
      empty: (c) => c.flags.length === 0,
      cell: (c) => <FlagWords flags={c.flags} />,
    },
  ];
  const listed = answer === undefined ? [] : listRows(answer);
  const rowOf = (c: Cell) => `${c.worker.id}-${c.workDate}-${c.job.id}`;
  const current = listed.find((c) => dayKey(c.worker.id, c.workDate) === chosen);
  const rows = isWeek(range) ? week.length : listed.length;
  const sumOf = (answer: Hours, id: string) =>
    answer.workers.find((w) => w.worker.id === id)?.hundredths ?? 0;
  const named = read.data?.people.find((p) => p.id === person);

  // What has the focus here may go with the figures it was about: the line of a clock-out
  // that has come, the row of a voided time, Show everyone once everyone shows. The page's
  // heading takes it then, never nowhere (a node removed from the page fires no blur).
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (focused.current === null || focused.current.isConnected) return;
    focused.current = null;
    toHeading();
  });

  return (
    <div
      ref={box}
      className={styles.shown}
      data-columns
      data-unsettled={opened !== null && room === null ? "" : undefined}
      onFocus={(e) => {
        focused.current = e.target;
      }}
      onBlur={() => {
        focused.current = null;
      }}
    >
      {person !== null && (
        <p className={`body ${styles.only}`}>
          {named !== undefined && <span>{t.onlyPerson(named.name)}</span>}
          <button type="button" className={controls.textAction} onClick={onEveryone}>
            {t.showEveryone}
          </button>
        </p>
      )}
      <RefreshFailed reads={[read]} />
      {answer !== undefined && (
        <OpenStrip cells={stillOpen(answer)} onOpen={onOpenRunning} />
      )}
      {isWeek(range) ? (
        <DataTable
          caption={t.week.caption(said)}
          columns={weekColumns}
          rows={week}
          rowKey={(row) => row.worker.id}
          loading={read.isPending}
          awaits={emptied ? said : undefined}
          busy={read.isPlaceholderData && !emptied}
          failed={inTable}
          // A week has a row for every active worker: with no row, there is none.
          empty={flagged ? t.week.emptyFlagged : t.week.noCrew}
          emptyAction={
            flagged ? undefined : (
              <Link className={controls.secondary} href="/people">
                {t.todayScreen.addPeople}
              </Link>
            )
          }
          totalLabel={t.week.allPeople}
          chosen={chosen}
          lines
        />
      ) : (
        <DataTable
          caption={t.week.listCaption(said)}
          columns={listColumns}
          rows={listed}
          rowKey={rowOf}
          // The day's first line, where it has one for each of its jobs.
          current={current === undefined ? undefined : rowOf(current)}
          // Its rows are days: other dates have none of them.
          loading={read.isPending || emptied}
          awaits={emptied ? said : undefined}
          busy={read.isPlaceholderData && !emptied}
          failed={inTable}
          empty={
            answer !== undefined && answer.cells.length > 0
              ? t.noHoursYet
              : flagged
                ? t.week.emptyFlagged
                : t.emptyReconciliation
          }
          groupOf={(c) => ({
            key: c.worker.id,
            heading: c.worker.name,
            // The person's sum, in the hours' own column.
            total: {
              column: "hours",
              cell: answer === undefined ? "" : hours(sumOf(answer, c.worker.id)),
            },
          })}
        />
      )}
      {/* What the figures are and what a mark asks, under them. */}
      {!failed && (answer === undefined || rows > 0) && (
        <p className={`secondary ${styles.under}`}>
          {[
            // The zone as a person says it, its id beside it (format.ts, zoneName).
            t.workDatesIn(zoneName(answer?.timezone ?? zone, language)),
            t.week.flagsLine(answer === undefined || flagged ? 0 : daysSentLater(answer)),
            t.reconRules,
          ].join(" ")}
        </p>
      )}
    </div>
  );
}

// A day's cell in the week: its figure, with its flags and a clock still running on a line
// over it. A day whose only clock is running has no figure yet: words stand in its place,
// and where the column has no room for them the clock says it alone, its words then in the
// line over the table and for a screen reader (hours.module.css).
function DayFigure({ day, flagged }: { day: Day; flagged: boolean }) {
  const { t } = useStrings();
  const open = day.openSessions > 0;
  const unread = open && day.hundredths === 0;
  return (
    <>
      <span className={unread ? styles.onClock : undefined}>
        {unread ? t.week.stillOpenBadge : hours(day.hundredths)}
      </span>
      <span className={styles.marks}>
        <FlagCount flags={day.flags} quiet={flagged} />
        {open && (
          <span className={styles.clock}>
            <ToneIcon tone="active" />
            {!unread && (
              <span className="visually-hidden">{`, ${t.week.stillOpenBadge}`}</span>
            )}
          </span>
        )}
      </span>
    </>
  );
}

// Sessions with no clock-out yet, each with the day it was left open: their time is in no
// figure until it arrives. A name opens that day, which has no row of its own on dates that
// are not a week.
function OpenStrip({
  cells,
  onOpen,
}: {
  cells: Cell[];
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f } = useStrings();
  if (cells.length === 0) return null;
  return (
    <section className={styles.strip} aria-labelledby="hours-open">
      <ToneIcon tone="attention" size={16} />
      <div>
        <h2 id="hours-open" className="body-strong">
          {t.week.openHeading}
        </h2>
        <ul>
          {cells.map((c) => (
            <li key={`${c.workDate}-${c.worker.id}-${c.job.id}`}>
              <button
                type="button"
                data-open={dayKey(c.worker.id, c.workDate)}
                data-opens={`running-${dayKey(c.worker.id, c.workDate)}`}
                onClick={() => onOpen(c.worker.id, c.workDate)}
              >
                {t.week.openSince(c.worker.name, c.job.name, f.weekDay(c.workDate))}
              </button>
            </li>
          ))}
        </ul>
        <p className="secondary">{t.week.openExplain}</p>
      </div>
    </section>
  );
}

// One line of what the file holds, with attention's mark where it holds any of it.
function Holds({ of, children }: { of: number; children: string }) {
  return (
    <li className={of > 0 ? styles.asks : undefined}>
      {of > 0 && <ToneIcon tone="attention" />}
      <span>{children}</span>
    </li>
  );
}

// Export asks first: what the file will hold for these dates, then Download. The file is
// built once, from the ledger as it stands (api labor/export.ts): when the dialog opens, or
// when a correction still on its way has come back. Download saves that same file, so what
// the dialog says is what the file adds up to.
function ExportDialog({
  range,
  said,
  signInHref,
  keys,
  onClose,
}: {
  range: Range;
  said: string;
  signInHref: string;
  keys: readonly string[];
  onClose: () => void;
}) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  type File = Awaited<ReturnType<typeof ask>>;
  const ask = () =>
    queryClient.fetchQuery(
      trpc.labor.export.queryOptions(range, { staleTime: 0, gcTime: 0 }),
    );
  const [file, setFile] = useState<File | null>(null);
  // Why it could not be built, and how many times that was tried again.
  const [failed, setFailed] = useState<unknown>(null);
  const [retries, setRetries] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  // A correction whose day was closed before its answer is on its way still: the file is
  // asked for once it has come, or is given up, so that it never holds the hours before it.
  const correcting = useIsMutating({ mutationKey: trpc.labor.correct.mutationKey() }) > 0;
  useEffect(() => {
    if (correcting) return;
    let current = true;
    ask().then(
      (answer) => current && setFile(answer),
      (error: unknown) => current && setFailed(error),
    );
    return () => {
      current = false;
    };
    // The range is fixed for the life of the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [correcting, retries]);
  const download = () => {
    if (file === null) return;
    const url = URL.createObjectURL(csvFile(file.csv));
    const link = document.createElement("a");
    link.href = url;
    link.download = file.filename;
    link.click();
    URL.revokeObjectURL(url);
    setNote(t.week.downloaded(file.filename));
  };
  // The side panel every other form opens in (side-panel.tsx), with its own Close.
  return (
    <SidePanel
      title={t.week.exportTitle}
      sub={said}
      opensFrom="export"
      keys={keys}
      onClose={onClose}
      opensAt="top"
    >
      {failed !== null ? (
        <Failure
          error={failed}
          signInHref={signInHref}
          said={t.week.exportFailed}
          onRetry={() => {
            setFailed(null);
            setRetries((n) => n + 1);
          }}
        />
      ) : file === null ? (
        // While it counts: the three lines' shape, never the word "Loading".
        <LoadingRows rows={3} />
      ) : (
        <ul className={styles.holds}>
          <li className="title">{t.week.exportTotal(hours(file.hundredths))}</li>
          <Holds of={file.askingEntries}>
            {t.week.exportFlagged(file.askingEntries)}
          </Holds>
          <Holds of={file.openSessions}>{t.week.exportOpen(file.openSessions)}</Holds>
        </ul>
      )}
      <p className="secondary">{t.week.exportHolds}</p>
      {/* A file of its header alone is nothing to download: said, with no button for it. */}
      {file !== null && file.csv.trim().split("\n").length <= 1 ? (
        <p className="body">{t.week.exportNothing}</p>
      ) : (
        <PanelFoot note={<Note text={note} tone="saved" />}>
          <button
            type="button"
            className={controls.primary}
            disabled={file === null}
            onClick={download}
          >
            {t.week.download}
          </button>
        </PanelFoot>
      )}
    </SidePanel>
  );
}
