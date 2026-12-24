"use client";

// Hours: a week of every person's hours, people by days, read through `labor.hours`. Every
// active worker has a row, with or without hours, and a blank day up to the company's today
// opens that person's day as a figure does: it is where hours nobody recorded are added.
// Sessions still open stand in a strip above: none of their time is in any figure. Every
// figure is the server's (labor/day-hours.ts), formatted here and never added or rounded
// in the browser. The dates, the presets (use-url-filters.ts) and the open day panel
// (day-panel.tsx) live in the address, so a reload or a pasted link shows the same thing.
//
// The strip reads the same answer as the table, so with Flagged only on it lists only the
// open sessions whose cell is flagged. A `location` flag reads "No location" or "Off-site"
// in the day panel, where each entry says whether a stamp was recorded; in the week table a
// day's badge reads "location", since a day's flags are a sum over entries and
// `labor.hours` does not say which kind.
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { dayIn } from "@trader/api/contract";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

import controls from "../../controls.module.css";
import { DataTable, type Column } from "../../data-table";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field } from "../../field";
import { hours, zoneName } from "../../format";
import { useStrings } from "../../i18n";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { SidePanel } from "../../side-panel";
import { FlagBadges, FlagCount, StatusBadge } from "../../status-badge";
import { useTRPC } from "../../trpc";
import { useInstant } from "../../now";
import { useAsked, useUrlFilters } from "../../use-url-filters";
import { DayPanel } from "./day-panel";
import {
  DAY_FILTERS,
  csvFile,
  daysIn,
  HOURS_FILTERS,
  isWeek,
  listRows,
  opensDay,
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

export function HoursScreen({ signInHref }: { signInHref: string }) {
  const { t, f } = useStrings();
  // Today's calendar day: the company's, as the request was answered, while the page is the
  // server's and at its first render in the browser, then the browser's own (now.tsx).
  const { day } = useInstant();
  const today = () => day;
  const [filters, setFilters] = useUrlFilters(HOURS_FILTERS);
  const [dayFilters, setDay] = useUrlFilters(DAY_FILTERS);
  const panel = panelOf(dayFilters);
  const [noteSlot, setNoteSlot] = useState<HTMLDivElement | null>(null);
  const range = rangeOf(filters, today());
  const flagged = filters.flagged === "1";
  // The dates in the form: the range on screen until someone types others.
  const shown = range ?? weekOf(today());
  const person = /^[0-9a-f-]{36}$/.test(filters.person) ? filters.person : null;
  // The band's main fact: the total for the dates shown. The same read the table makes
  // (Shown, below), so one request answers both.
  const trpc = useTRPC();
  const total = useQuery(
    trpc.labor.hours.queryOptions(
      {
        ...shown,
        ...(flagged && { flagged: true }),
        ...(person !== null && { workerId: person }),
      },
      { placeholderData: keepPreviousData, enabled: range !== null },
    ),
  );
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
  const [exportingHere, setExporting] = useState(false);
  // The command menu's Export hours asks for the same dialog by the address.
  const [asked, clearAsked] = useAsked("export");
  const exporting = exportingHere || asked;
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
              aria-pressed={preset === "this"}
              onClick={() => choose("this")}
            >
              {t.week.thisWeek}
            </button>
            <button
              type="button"
              className={controls.secondary}
              aria-pressed={preset === "last"}
              onClick={() => choose("last")}
            >
              {t.week.lastWeek}
            </button>
          </div>
        }
        factPending={range !== null && total.isPending}
        fact={
          range === null || total.data === undefined
            ? undefined
            : {
                label: said(range),
                value: t.hoursValue(hours(total.data.totals.hundredths)),
              }
        }
      />
      {/* Where a load that failed is said: under the band, as on every other screen, not
          beneath the dates. The week's body, which makes the read, puts its note here. */}
      <div ref={setNoteSlot} />
      {/* One row from 768 up: the dates, Show, Flagged only, and the screen's main button,
          Export for payroll, at its end. What stands beside a field starts a label's
          height down, so every control is on the inputs' line. */}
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
            disabled={refused}
            onClick={() => {
              // Export takes the dates just typed, as Show would.
              if (draft === null || apply() !== null) setExporting(true);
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
          onClose={() => {
            setExporting(false);
            clearAsked();
          }}
        />
      )}
      {range !== null && (
        <Shown
          range={range}
          said={said(range)}
          flagged={flagged}
          person={person}
          onEveryone={() => setFilters({ person: "" })}
          signInHref={signInHref}
          noteSlot={noteSlot}
          onOpen={(workerId, day) => setDay({ who: workerId, day })}
        />
      )}
      {panel !== null && (
        <DayPanel
          // Another person or day is another panel, with its own editors.
          key={`${panel.workerId}-${panel.day}`}
          workerId={panel.workerId}
          day={panel.day}
          signInHref={signInHref}
          onClose={() => setDay({ who: "", day: "" })}
        />
      )}
    </>
  );
}

function Shown({
  range,
  said,
  flagged,
  person,
  onEveryone,
  signInHref,
  noteSlot,
  onOpen,
}: {
  range: Range;
  said: string;
  flagged: boolean;
  // One person's hours alone, or everyone's.
  person: string | null;
  onEveryone: () => void;
  signInHref: string;
  // The place under the band where a failed load is said (HoursScreen).
  noteSlot: HTMLElement | null;
  onOpen: (workerId: string, day: string) => void;
}) {
  const { t, f, language } = useStrings();
  const trpc = useTRPC();
  const { at } = useInstant();
  // Other dates keep the rows on screen until their own arrive (query-client.ts).
  const read = useQuery(
    trpc.labor.hours.queryOptions(
      {
        ...range,
        ...(flagged && { flagged: true }),
        ...(person !== null && { workerId: person }),
      },
      { placeholderData: keepPreviousData },
    ),
  );
  const answer = read.data;
  const failed =
    blocking([read]) !== undefined ? (
      <Failure
        error={read.error}
        signInHref={signInHref}
        onRetry={() => void read.refetch()}
      />
    ) : undefined;
  // Said under the band once its place is there; the table then shows nothing in its own.
  const moved = failed !== undefined && noteSlot !== null;
  const inTable = moved ? <></> : failed;
  const days = daysIn(range);
  // The company's day, by its own zone: a blank day after it is still to come. None while the
  // figures are still other dates': a day is not blank until its own answer says so.
  const today =
    answer === undefined || read.isPlaceholderData
      ? ""
      : dayIn(new Date(at), answer.timezone);

  // A day's figure: the hours, the flags as badges, and a mark for a session still open.
  const figure = (d: { hundredths: number; openSessions: number } | null) =>
    d === null
      ? ""
      : d.hundredths === 0 && d.openSessions > 0
        ? ""
        : t.hoursValue(hours(d.hundredths));

  const week = answer === undefined ? [] : weekRows(answer, days, flagged);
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
              <FlagCount flags={d.flags} />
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
      cell: (row) => t.hoursValue(hours(row.hundredths)),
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
      cell: (c) => <FlagBadges flags={c.flags} />,
    },
  ];
  const sumOf = (answer: Hours, id: string) =>
    answer.workers.find((w) => w.worker.id === id)?.hundredths ?? 0;
  const named = answer?.people.find((p) => p.id === person);

  return (
    <>
      <p className={`secondary ${styles.line}`}>
        {said}
        {" · "}
        {/* The zone as a person says it, its id beside it (format.ts, zoneName). */}
        {answer !== undefined && `${t.workDatesIn(zoneName(answer.timezone, language))} `}
        {t.reconRules}
      </p>
      {person !== null && (
        <p className={`body ${styles.only}`}>
          {named !== undefined && <span>{t.onlyPerson(named.name)}</span>}
          <button type="button" className={controls.textAction} onClick={onEveryone}>
            {t.showEveryone}
          </button>
        </p>
      )}
      <RefreshFailed reads={[read]} />
      {moved && createPortal(failed, noteSlot)}
      {answer !== undefined && <OpenStrip cells={stillOpen(answer)} />}
      {answer !== undefined && answer.cells.length > 0 && (
        <p className={`body-strong ${styles.total}`}>
          {t.reconTotal(hours(answer.totals.hundredths))}
        </p>
      )}
      {isWeek(range) ? (
        <DataTable
          caption={t.week.caption(said)}
          columns={weekColumns}
          rows={week}
          rowKey={(row) => row.worker.id}
          loading={read.isPending}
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
          loading={read.isPending}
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
    </>
  );
}

// Sessions with no clock-out yet, each with the day it was left open: their time is in no
// figure until it arrives.
function OpenStrip({ cells }: { cells: Cell[] }) {
  const { t, f } = useStrings();
  if (cells.length === 0) return null;
  return (
    <section className={styles.strip} aria-labelledby="hours-open">
      <h2 id="hours-open" className="body-strong">
        {t.week.openHeading}
      </h2>
      <ul>
        {cells.map((c) => (
          <li key={`${c.workDate}-${c.worker.id}-${c.job.id}`}>
            {t.week.openSince(c.worker.name, c.job.name, f.weekDay(c.workDate))}
          </li>
        ))}
      </ul>
      <p className="secondary">{t.week.openExplain}</p>
    </section>
  );
}

// Export asks first: what the file will hold for these dates, then Download. The file is
// built once, when the dialog opens, from the ledger as it stands (api labor/export.ts);
// Download saves that same file, so what the dialog says is what the file adds up to.
function ExportDialog({
  range,
  said,
  onClose,
}: {
  range: Range;
  said: string;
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
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    ask().then(
      (answer) => current && setFile(answer),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
    // The range is fixed for the life of the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
    <SidePanel title={t.week.exportTitle} onClose={onClose} opensAt="top">
      <p className="body-strong">{said}</p>
      {failed ? (
        <p className={`secondary ${controls.error}`} role="alert">
          {t.requestFailed}
        </p>
      ) : file === null ? (
        // While it counts: the three lines' shape, never the word "Loading".
        <LoadingRows rows={3} />
      ) : (
        <ul className={styles.holds}>
          <li className="body-strong">{t.week.exportTotal(hours(file.hundredths))}</li>
          <li>{t.week.exportFlagged(file.flaggedEntries)}</li>
          <li>{t.week.exportOpen(file.openSessions)}</li>
        </ul>
      )}
      <p className="secondary">{t.week.exportHolds}</p>
      <Note text={note} tone="saved" />
      <div className={controls.actions}>
        {/* A file of its header alone is nothing to download: said, in the button's place. */}
        {file !== null && file.csv.trim().split("\n").length <= 1 ? (
          <p className="body">{t.week.exportNothing}</p>
        ) : (
          <button
            type="button"
            className={controls.primary}
            disabled={file === null}
            onClick={download}
          >
            {t.week.download}
          </button>
        )}
      </div>
    </SidePanel>
  );
}
