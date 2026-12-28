// The office's table, as one piece: columns, rows, a caption, and what stands in its place
// while it loads, when it is empty and when it failed. Rows may be grouped under a
// heading, a closing row may hold totals, and a cell may open something. Still a native
// `<table>`, so a screen reader reads rows and columns, and still table.module.css, whose
// container query stacks a row into a card when the column is narrow: a cell's
// `data-label` is what names it there. Between the two, in a window under 1,024 px, a second
// fact may stand under a first (`under`): it is drawn in both places, and the styles show
// one, so nothing here waits to learn how wide the window is.
// A row the person's own write just added fades in (use-fresh-rows.ts).
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";

import { firstCovered } from "./beside";
import { EmptyState } from "./empty-state";
import { LoadingRows } from "./loading-rows";
import table from "./table.module.css";
import { useFreshRows } from "./use-fresh-rows";

// The columns that the panel beside the list would cover or cut, marked, each whole
// (table.module.css, `data-covered`): the others stand where they stood. Marked on the page
// itself after each draw, and again as the window changes.
function useCovered(list: RefObject<HTMLTableElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const held = list.current;
    if (held === null) return;
    const mark = () => {
      const panel = on ? document.querySelector<HTMLElement>("main dialog[open]") : null;
      const heads = [...held.querySelectorAll("thead th")];
      const from =
        panel === null
          ? heads.length
          : firstCovered(
              heads.map((th) => th.getBoundingClientRect().right),
              document.documentElement.clientWidth - panel.offsetWidth,
            );
      for (const row of held.rows)
        for (const [at, cell] of [...row.cells].entries())
          cell.toggleAttribute("data-covered", at >= from);
    };
    mark();
    if (!on) return;
    const sized = new ResizeObserver(mark);
    sized.observe(held);
    window.addEventListener("resize", mark);
    return () => {
      sized.disconnect();
      window.removeEventListener("resize", mark);
    };
  });
}

export type Column<Row> = {
  key: string;
  header: string;
  // What names the cell in a narrow row; the header when not given.
  label?: string;
  // Figures: right aligned, tabular, and labeled in a narrow row.
  number?: boolean;
  cell: (row: Row) => ReactNode;
  // A cell with nothing to say is left out of a narrow row, unless it opens something.
  empty?: (row: Row) => boolean;
  // What the cell opens, and the name of that for a screen reader; null when it opens
  // nothing for this row. A cell with no words in it (`cell` gives "") that opens all the same
  // is drawn as a plus.
  open?: (row: Row) => { label: string; onOpen: () => void } | null;
  // Where this fact stands in a window under 1,024 px, which has no room for a column of its
  // own: under another column's, which is then named for both. `cell` is what is drawn there,
  // where it must say more than under its own name ("Due Dec 24, 2026").
  under?: { column: string; named: string; cell?: (row: Row) => ReactNode };
  // A fact the table does without in such a window (the day an invoice was issued, the
  // status of jobs that all have the one asked for).
  wideOnly?: boolean;
  // A row's act (its Edit): on a line of its own, a full target tall, in a narrow row.
  action?: boolean;
  // Named by its column in a narrow row, as a figure is: "WhatsApp (401) 555-0104".
  labeled?: boolean;
  // A header read by a screen reader only, over cells that name themselves (Jobs' Edit,
  // "Edit, <job>"): its column is as narrow as its cells.
  hiddenHeader?: boolean;
  // The closing row's cell for this column.
  total?: ReactNode;
};

export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  loading = false,
  busy = false,
  failed,
  empty,
  emptyAction,
  groupOf,
  totalLabel,
  lines = false,
  current,
  className,
}: {
  // Names the table; read by a screen reader, not drawn.
  caption: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  loading?: boolean;
  // The rows drawn are the ones before, and the ones asked for are on their way: said to a
  // screen reader, and none of them counts as just added.
  busy?: boolean;
  // What to draw when the read failed (failure.tsx's banner).
  failed?: ReactNode;
  // The sentence for no rows, and the way on from there.
  empty: string;
  emptyAction?: ReactNode;
  // Rows that share a group's key stand under its heading, in the order the rows came.
  groupOf?: (row: Row) => { key: string; heading: ReactNode };
  // The closing row's name, when any column has a total.
  totalLabel?: string;
  // A table of figures by column: a narrow row gives each cell its own line.
  lines?: boolean;
  // The row whose record stands open beside the list (side-panel.tsx), by its key.
  current?: string;
  // A screen's own class on the table: its stacked rows' lines (job-screen.tsx).
  className?: string;
}) {
  const list = useRef<HTMLTableElement>(null);
  // The empty state is a drawn list with no rows: the first row added to it is new.
  useFreshRows(list, failed !== undefined || loading || busy ? null : rows.map(rowKey));
  useCovered(list, current !== undefined);
  if (failed !== undefined) return <>{failed}</>;
  if (loading) return <LoadingRows names />;
  if (rows.length === 0) return <EmptyState text={empty} action={emptyAction} />;

  const groups: { key: string; heading: ReactNode | null; rows: Row[] }[] = [];
  for (const row of rows) {
    const group = groupOf?.(row);
    const last = groups.at(-1);
    if (last !== undefined && last.key === (group?.key ?? "")) last.rows.push(row);
    else
      groups.push({
        key: group?.key ?? "",
        heading: group?.heading ?? null,
        rows: [row],
      });
  }
  const hasTotals = columns.some((c) => c.total !== undefined);
  const twoFacts = columns.some((c) => c.under !== undefined);
  // The column whose fact stands under this one's.
  const secondOf = (key: string) => columns.find((c) => c.under?.column === key);
  const leaves = (c: Column<Row>) =>
    c.under !== undefined || c.wideOnly === true ? table.leaves : "";

  const drawn = (
    // `data-keys`: the arrow keys and J and K move through these rows (keyboard-rows.tsx).
    <table
      ref={list}
      className={[
        table.table,
        lines ? table.lines : "",
        twoFacts ? table.two : "",
        className ?? "",
      ]
        .join(" ")
        .trim()}
      aria-busy={busy || undefined}
      data-keys
    >
      <caption className="visually-hidden">{caption}</caption>
      <thead>
        <tr>
          {columns.map((c) => {
            const both = secondOf(c.key)?.under?.named;
            return (
              <th
                key={c.key}
                scope="col"
                data-key={c.key}
                className={[c.number ? table.number : "", leaves(c)].join(" ").trim()}
              >
                {c.hiddenHeader ? (
                  <span className="visually-hidden">{c.header}</span>
                ) : both === undefined ? (
                  c.header
                ) : (
                  <>
                    <span className={table.forOne}>{c.header}</span>
                    <span className={table.forBoth}>{both}</span>
                  </>
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.key}>
          {group.heading !== null && (
            <tr className={table.group}>
              <th scope="rowgroup" colSpan={columns.length}>
                {group.heading}
              </th>
            </tr>
          )}
          {group.rows.map((row) => (
            <tr
              key={rowKey(row)}
              data-row={rowKey(row)}
              aria-current={rowKey(row) === current || undefined}
            >
              {columns.map((c, index) => {
                const opens = c.open?.(row) ?? null;
                const content = c.cell(row);
                const second = secondOf(c.key);
                return (
                  <td
                    key={c.key}
                    // The row's first cell names the row, for a screen reader's table
                    // reading; a cell kept as td, so the stacked layout's rules hold.
                    role={index === 0 ? "rowheader" : undefined}
                    data-label={c.label ?? c.header}
                    data-key={c.key}
                    data-empty={opens === null && c.empty?.(row) ? "" : undefined}
                    className={[
                      c.number ? table.number : "",
                      c.action ? table.action : "",
                      c.labeled ? table.labeled : "",
                      leaves(c),
                      index === 0 ? "body-strong" : "",
                    ]
                      .join(" ")
                      .trim()}
                  >
                    {opens === null ? (
                      content
                    ) : (
                      // Its name is what it shows, then the row and the act: a person who
                      // says the figure they see reaches it.
                      <button
                        type="button"
                        className={table.cellOpen}
                        data-open={rowKey(row)}
                        onClick={opens.onOpen}
                        // A hidden span is read after a space ("Edit , name"): where what
                        // shows is plain words, the name is said whole.
                        // A label that already holds what shows ("Open Ana Ruiz" over
                        // "Ana Ruiz") is the whole name: the words are said once.
                        aria-label={
                          typeof content !== "string"
                            ? undefined
                            : opens.label.includes(content)
                              ? opens.label
                              : `${content}, ${opens.label}`
                        }
                      >
                        {/* Plain words in an element of their own: the drawing of an
                            opener (table.module.css) is on its first child. */}
                        {content === "" ? (
                          <span className={table.plus} aria-hidden="true">
                            +
                          </span>
                        ) : typeof content === "string" ? (
                          <span>{content}</span>
                        ) : (
                          content
                        )}
                        {!(
                          typeof content === "string" && opens.label.includes(content)
                        ) && (
                          <span className="visually-hidden">{`, ${opens.label}`}</span>
                        )}
                      </button>
                    )}
                    {/* Beside what opens the row, never in it: its name stays the row's. */}
                    {second !== undefined && second.empty?.(row) !== true && (
                      <div
                        className={`${table.second} ${c.empty?.(row) ? table.alone : ""}`}
                      >
                        {(second.under?.cell ?? second.cell)(row)}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      ))}
      {hasTotals && (
        <tfoot>
          <tr className={table.totals}>
            {columns.map((c, index) => (
              <td
                key={c.key}
                role={index === 0 ? "rowheader" : undefined}
                data-label={c.label ?? c.header}
                data-empty={index !== 0 && c.total === undefined ? "" : undefined}
                className={[c.number ? table.number : "", "body-strong"].join(" ").trim()}
              >
                {index === 0 ? totalLabel : c.total}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
  return lines ? <Box label={caption}>{drawn}</Box> : drawn;
}

// Many columns of figures can be wider than the column they stand in before the row stacks:
// then the table scrolls inside its own box, reachable by keyboard, and the page itself never
// scrolls sideways. `data-over` says that it is wider: only then is it a box that scrolls,
// and its columns' names go with it (table.module.css, .scroll).
function Box({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const room = box.current;
    const held = room?.querySelector("table");
    if (room === null || held === null || held === undefined) return;
    const sized = new ResizeObserver(() =>
      room.toggleAttribute("data-over", held.offsetWidth > room.clientWidth),
    );
    sized.observe(room);
    sized.observe(held);
    return () => sized.disconnect();
  }, []);
  return (
    <div ref={box} className={table.scroll} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
