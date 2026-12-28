"use client";

// Hours: a week of every person's hours, people by days, read through `labor.hours`. Every
// active worker has a row, with or without hours, and a blank day up to the company's today
// opens that person's day as a figure does: it is where hours nobody recorded are added.
// Sessions still open stand in a strip above, each line opening that person's day too: none
// of their time is in any figure. Every figure is the server's (labor/day-hours.ts),
// formatted here and never added or rounded in the browser. The dates, the presets
// (use-url-filters.ts) and the open day panel (day-panel.tsx) live in the address, so a
// reload or a pasted link shows the same thing.
//
// Other dates show with the press, in the band, over the table and in its columns' names, and
// the figures of the dates before go with it: a figure never stands under dates it is not of.
// Until its own come the names keep their rows, empty, and nothing in them opens. The same
// dates with a filter keep their rows until the filtered ones come.
//
// The strip reads the same answer as the table, so with Flagged only on it lists only the
// open sessions whose cell is flagged. A `location` flag reads "No location" or "Off-site"
// in the day panel, where each entry says whether a stamp was recorded; in the week table a
// day's mark names it "Location", since a day's flags are a sum over entries and
// `labor.hours` does not say which kind. A day that was only sent later has no mark there:
// the line under the table counts those days. Flagged only is every flag, that one too, and
// with it on such a day has the mark in grey, without a number.
import {
  keepPreviousData,
  useIsMutating,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { dayIn } from "@trader/api/contract";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field } from "../../field";
import { hours, zoneName } from "../../format";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { SidePanel } from "../../side-panel";
import { FlagCount, FlagWords, StatusBadge, ToneIcon } from "../../status-badge";
import { toHeading } from "../../toast";
import { useTRPC } from "../../trpc";
import { useInstant } from "../../now";
import { useCompanyZone } from "../../use-company-zone";
import { useAsked, usePanel, useUrlFilters } from "../../use-url-filters";
import { DayPanel, type Told } from "./day-panel";
import {
  DAY_FILTERS,
  csvFile,
  daysIn,
  daysSentLater,
  HOURS_FILTERS,
  isWeek,
  listRows,
  opensDay,
  openTone,
  panelOf,
  rangeOf,
  stillOpen,
  weekOf,
  weekRows,
  weekTotals,
  type Cell,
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

// A person's day as one thing: its panel, and what the page still has to say of it.
const dayKey = (workerId: string, day: string) => `${workerId}-${day}`;

export function HoursScreen({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  // Today's calendar day: the company's, as the request was answered, while the page is the
  // server's and at its first render in the browser, then the browser's own (now.tsx).
  const { day } = useInstant();
  const today = () => day;
  const [filters, setFilters] = useUrlFilters(HOURS_FILTERS);
  const opened = usePanel(DAY_FILTERS);
  const panel = panelOf(opened.values);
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
  const before = read.isPlaceholderData ? answered : asking;
  const emptied = before.range.from !== shown.from || before.range.to !== shown.to;
  const on = emptied ? asking : before;
  const failed = range !== null && blocking([read]) !== undefined;
  // Export's panel: its button's, and the command menu's Export hours.
  const asked = useAsked("export");
  const exporting = asked.open;
  // What came of a correction whose day was closed before the answer: a line for each day,
  // until that day is opened again. Drawn once no panel covers the page, a day's or
  // Export's, and the closing one has given the focus back, two frames on (side-panel.tsx):
  // behind a panel a line is neither seen nor heard, and the focus going back scrolls the
  // page away from it.
  const [told, setTold] = useState<(Told & { key: string })[]>([]);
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
  const preset =
    filters.range === "dates" ? null : filters.range === "last" ? "last" : "this";

  const choose = (name: "this" | "last") => {
    setDraft(null);
    setFilters({ range: name, from: "", to: "" });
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
  const said = (r: Range) => `${f.day(r.from)} – ${f.day(r.to)}`;

  return (
    <>
      <PageHeader
        title={t.hoursTitle}
        lead={t.reconExplain}
        beside={
          <div className={controls.presets} role="group" aria-label={t.hoursTitle}>
            <button
              type="button"
              className={controls.secondary}
              data-word={t.week.thisWeek}
              aria-pressed={preset === "this"}
              onClick={() => choose("this")}
            >
              {t.week.thisWeek}
            </button>
            <button
              type="button"
              className={controls.secondary}
              data-word={t.week.lastWeek}
              aria-pressed={preset === "last"}
              onClick={() => choose("last")}
            >
              {t.week.lastWeek}
            </button>
          </div>
        }
        fact={
          range === null || (read.data === undefined && !read.isPending)
            ? undefined
            : {
                label: said(on.range),
                value:
                  read.data === undefined || emptied
                    ? "\u00a0"
                    : t.hoursValue(hours(read.data.totals.hundredths)),
                live: true,
                awaited: read.isPending || emptied,
              }
        }
      />
      {/* A load that failed is said under the band, as on every other screen, not beneath
          the dates. */}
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
      {/* One row from 1,024 px up, two from 768: the dates, Show, Flagged only, and the
          screen's main button, Export for payroll, at its end. What stands beside a field
          starts a label's height down, so every control is on the inputs' line. */}
      <form
        aria-label={t.week.dates}
        className={`${controls.card} ${styles.lookup}`}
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
        <Field id="hours-to" label={t.planThrough} error={refused ? t.hoursRange : null}>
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
        <div className={styles.beside}>
          <span className={`label ${styles.spacer}`} aria-hidden="true">
            {"\u00a0"}
          </span>
          <button type="submit" className={controls.secondary}>
            {t.week.show}
          </button>
        </div>
        <div className={styles.beside}>
          <span className={`label ${styles.spacer}`} aria-hidden="true">
            {"\u00a0"}
          </span>
          <label className={controls.check}>
            <input
              type="checkbox"
              checked={flagged}
              onChange={(e) => setFilters({ flagged: e.target.checked ? "1" : "" })}
            />
            <span>{t.week.flaggedOnly}</span>
          </label>
        </div>
        <div className={styles.beside}>
          <span className={`label ${styles.spacer}`} aria-hidden="true">
            {"\u00a0"}
          </span>
          <button
            type="button"
            className={controls.primary}
            data-opens="export"
            disabled={refused}
            onClick={() => {
              // Export takes the dates just typed, as Show would.
              if (draft === null || apply() !== null) asked.show();
            }}
          >
            {t.week.export}
          </button>
        </div>
      </form>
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
          onEveryone={() => setFilters({ person: "" })}
          onOpen={openDay}
        />
      )}
      {panel !== null && (
        <DayPanel
          // Another person or day is another panel, with its own editors.
          key={dayKey(panel.workerId, panel.day)}
          workerId={panel.workerId}
          day={panel.day}
          signInHref={signInHref}
          keys={opened.keys}
          onClose={opened.close}
          onTold={(line) => {
            const key = dayKey(panel.workerId, panel.day);
            setTold((lines) => [...lines.filter((l) => l.key !== key), { ...line, key }]);
          }}
        />
      )}
    </>
  );
}

function Shown({
  read,
  on: { range, flagged, person },
  emptied,
  said,
  failed,
  onEveryone,
  onOpen,
}: {
  read: UseQueryResult<Hours, unknown>;
  // What is drawn: the dates asked for, and the rows on hand.
  on: Question;
  // The figures on hand are of other dates: only their names are drawn.
  emptied: boolean;
  said: string;
  // Said under the band (HoursScreen): the table then shows nothing in its place.
  failed: boolean;
  onEveryone: () => void;
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f, language } = useStrings();
  const { at } = useInstant();
  // Known before the hours are, so the sentence over them is whole from the first draw.
  const zone = useCompanyZone();
  const answer = emptied ? undefined : read.data;
  const inTable = failed ? <></> : undefined;
  const days = daysIn(range);
  // The company's day, by its own zone: a blank day after it is still to come, and a clock
  // running since a day before it asks for a correction.
  const today = answer === undefined ? "" : dayIn(new Date(at), answer.timezone);

  // A day's figure: its hours, and nothing where the only session is still open.
  const figure = (d: { hundredths: number; openSessions: number } | null) =>
    d === null
      ? ""
      : d.hundredths === 0 && d.openSessions > 0
        ? ""
        : t.hoursValue(hours(d.hundredths));

  const week = read.data === undefined ? [] : weekRows(read.data, days, flagged);
  const weekColumns: Column<WeekRow>[] = [
    { key: "person", header: t.person, cell: (row) => row.worker.name, total: undefined },
    ...days.map((day, index): Column<WeekRow> => {
      const total =
        answer === undefined ? null : (weekTotals(answer, days)[index] ?? null);
      return {
        key: day,
        header: f.weekColumn(day),
        number: true,
        empty: (row) => row.days[index] === null,
        cell: (row) => {
          const d = row.days[index] ?? null;
          if (d === null) return "";
          return (
            <>
              <span>{figure(d)}</span>
              {d.openSessions > 0 && (
                <StatusBadge tone="active" label={t.week.stillOpenBadge} />
              )}
              <FlagCount flags={d.flags} quiet={flagged} />
            </>
          );
        },
        open: (row) => {
          const recorded = row.days[index] !== null;
          if (!opensDay({ recorded, day, today, flagged })) return null;
          const label = recorded ? t.week.openDay : t.week.openBlank;
          return {
            label: label(row.worker.name, f.weekDay(day)),
            onOpen: () => onOpen(row.worker.id, day),
          };
        },
        total: total === null ? undefined : t.hoursValue(hours(total.hundredths)),
      };
    }),
    {
      key: "total",
      header: t.week.total,
      number: true,
      cell: (row) => <span>{t.hoursValue(hours(row.hundredths))}</span>,
      total:
        answer === undefined ? undefined : t.hoursValue(hours(answer.totals.hundredths)),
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
      cell: (c) => t.hoursValue(hours(c.hundredths)),
      open: (c) => ({
        label: t.week.openDay(c.worker.name, f.weekDay(c.workDate)),
        onOpen: () => onOpen(c.worker.id, c.workDate),
      }),
    },
    {
      key: "flags",
      header: t.flags,
      empty: (c) => c.flags.length === 0,
      cell: (c) => <FlagWords flags={c.flags} />,
    },
  ];
  const sumOf = (answer: Hours, id: string) =>
    answer.workers.find((w) => w.worker.id === id)?.hundredths ?? 0;
  const named = read.data?.people.find((p) => p.id === person);
  const sum =
    answer === undefined || answer.cells.length === 0
      ? null
      : t.reconTotal(hours(answer.totals.hundredths));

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
      onFocus={(e) => {
        focused.current = e.target;
      }}
      onBlur={() => {
        focused.current = null;
      }}
    >
      <div className={styles.over}>
        <p className={`secondary ${styles.line}`}>
          {said}
          {" · "}
          {/* The zone as a person says it, its id beside it (format.ts, zoneName). */}
          {t.workDatesIn(zoneName(answer?.timezone ?? zone, language))}{" "}
          {!isWeek(range) && `${t.reconFlags} `}
          {t.reconRules}
        </p>
        <p
          className={`body-strong ${styles.total}`}
          aria-hidden={sum === null || undefined}
        >
          {sum ?? "\u00a0"}
        </p>
      </div>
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
        <OpenStrip cells={stillOpen(answer)} today={today} onOpen={onOpen} />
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
          lines
        />
      ) : (
        <DataTable
          caption={t.week.listCaption(said)}
          columns={listColumns}
          rows={answer === undefined ? [] : listRows(answer)}
          rowKey={(c) => `${c.worker.id}-${c.workDate}-${c.job.id}`}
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
            heading: (
              <span className={styles.groupHead}>
                <span>{c.worker.name}</span>
                <span>
                  {answer === undefined
                    ? ""
                    : t.hoursValue(hours(sumOf(answer, c.worker.id)))}
                </span>
              </span>
            ),
          })}
        />
      )}
      {isWeek(range) && answer !== undefined && week.length > 0 && !failed && (
        <p className={`secondary ${styles.under}`}>
          {t.week.flagsLine(daysSentLater(answer))}
        </p>
      )}
    </div>
  );
}

// Sessions with no clock-out yet, each with the day it was left open: their time is in no
// figure until it arrives. A line opens that day, which has no row of its own on dates that
// are not a week. One left open on a day before today is marked as asking for a look.
function OpenStrip({
  cells,
  today,
  onOpen,
}: {
  cells: Cell[];
  today: string;
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f } = useStrings();
  if (cells.length === 0) return null;
  return (
    <section className={styles.strip} aria-labelledby="hours-open">
      <h2 id="hours-open" className="body-strong">
        {t.week.openHeading}
      </h2>
      <ul>
        {cells.map((c) => {
          const tone = openTone(c.workDate, today);
          return (
            <li
              key={`${c.workDate}-${c.worker.id}-${c.job.id}`}
              className={tone === "attention" ? styles.earlier : undefined}
            >
              <ToneIcon tone={tone} />
              <button
                type="button"
                className={controls.textAction}
                onClick={() => onOpen(c.worker.id, c.workDate)}
              >
                {t.week.openSince(c.worker.name, c.job.name, f.weekDay(c.workDate))}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="secondary">{t.week.openExplain}</p>
    </section>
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
          <li className="body-strong">{t.week.exportTotal(hours(file.hundredths))}</li>
          <li>{t.week.exportFlagged(file.askingEntries)}</li>
          <li>{t.week.exportOpen(file.openSessions)}</li>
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
