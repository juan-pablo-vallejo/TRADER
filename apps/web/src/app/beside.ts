// A list and the record open beside it (side-panel.tsx, data-table.tsx): where the panel
// starts, which of the list's columns it leaves in sight, and how the focus goes between
// the two. Where nothing is beside anything, only what is in sight and a row's control.

// What takes the focus in a list, and in a panel.
export const STOP = "a[href], button:not(:disabled)";
const FIELD = ":is(input:not([type=hidden]), select, textarea):not(:disabled)";
const STOPS = `${STOP}, ${FIELD}, summary, [tabindex="0"]`;

// Whether it is in sight: drawn, and not in a column the panel covers.
export const isShown = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  el.offsetParent !== null &&
  getComputedStyle(el).visibility !== "hidden";

// The first of a table's columns that the panel would cover or cut, by where each column
// ends and where the panel starts; as many as there are when it reaches none. The first
// column names the row, and stays.
export function firstCovered(ends: readonly number[], panel: number): number {
  const at = ends.findIndex((end, index) => index > 0 && end > panel);
  return at === -1 ? ends.length : at;
}

const rowsNow = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>("main tr[data-row]"),
];
// The row a key names: its own, or, in a table whose cells each open a thing (Hours' week), the
// one that holds that cell.
const openerIn = (row: HTMLElement, key: string): Element | null =>
  row.querySelector(`[data-open="${CSS.escape(key)}"]`);
const isRowOf = (key: string) => (row: HTMLElement) =>
  row.dataset.row === key || openerIn(row, key) !== null;
const rowOf = (key: string): HTMLElement | undefined => rowsNow().find(isRowOf(key));
const stopsIn = (el: Element, stops: string): HTMLElement[] =>
  [...el.querySelectorAll(stops)].filter(isShown);

// Where a record's row stands in its list, from the top; -1 when it is not there.
export const rowIndex = (key: string): number => rowsNow().findIndex(isRowOf(key));
// The control of a row that stands for its record: what opens it (data-table.tsx,
// `data-open`), or, with that one covered, the row's first.
const controlOf = (row: HTMLElement | undefined, key?: string): HTMLElement | null => {
  if (row === undefined) return null;
  const opener =
    (key === undefined ? null : openerIn(row, key)) ?? row.querySelector("[data-open]");
  return isShown(opener) ? opener : (stopsIn(row, STOP)[0] ?? null);
};
export const rowControl = (key: string): HTMLElement | null => controlOf(rowOf(key), key);
// The row that took the place of one that left the list: the last, where it was the last.
export function controlAt(index: number): HTMLElement | null {
  const rows = rowsNow();
  return index === -1 ? null : controlOf(rows[Math.min(index, rows.length - 1)]);
}

// Where the focus goes in a panel: the field a form marks `data-autofocus`, else its first
// field, else the top, its Close. A record read before it is changed marks its Close, so its
// title and what it says come first.
export const startOf = (panel: HTMLElement): HTMLElement | null =>
  panel.querySelector<HTMLElement>("[data-autofocus]") ??
  panel.querySelector<HTMLElement>(FIELD) ??
  panel.querySelector<HTMLElement>("[data-close]");

// A record chosen in the search (command-menu.tsx), by its key: its panel takes the focus,
// where one opened from its row leaves it on the row. One that stands already takes it once
// the search is gone; else the next record to come is told, once.
let chosen: string | null = null;
export function choose(key: string): void {
  chosen = key;
  requestAnimationFrame(() => {
    const open = document.querySelector<HTMLElement>(
      `dialog[data-record="${CSS.escape(key)}"]`,
    );
    if (open !== null && wasChosen(key)) startOf(open)?.focus({ preventScroll: true });
  });
}
export function wasChosen(key: string): boolean {
  const is = chosen === key;
  chosen = null;
  return is;
}

// The top of the list as it stands in the window: under the header and the strip of
// filters, which stay in view, and never over what stands between them and the list.
// Where a page has a second column (`data-columns`), that one starts as the first does, and
// keeps the 4 px the strip leaves under itself as the first goes under it.
export function listTop(second: boolean): number {
  const [header, strip, list] = [
    "header",
    "main > [data-strip]",
    second ? "main [data-columns]" : "main [data-keys]",
  ].map((at) => document.querySelector(at)?.getBoundingClientRect());
  const over = Math.max(0, header?.bottom ?? 0, strip?.bottom ?? 0);
  return Math.max(second ? over + 4 : over, list?.top ?? 0);
}

// What is fixed over a page stands by the window's edges. Safari before 18.4, Chrome before 129
// and Firefox before 133 hold it to the page's column, a size container (shell.module.css;
// floating-ui/floating-ui#3570, read 2026-12-26): there it is told how far those edges are from
// the column's (`--out-top`, `--out-right`, `--out-bottom`). A browser seen not to is not
// asked again.
let free = false;
export function toWindow(box: HTMLElement): void {
  const page = box.closest("main")?.getBoundingClientRect();
  if (free || page === undefined) return;
  // Where the top it is given counts from, in the window.
  const from =
    box.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(box).top);
  if (Math.abs(from) < 1) {
    free = Math.abs(page.top) >= 1;
    return;
  }
  const { clientWidth } = document.documentElement;
  box.style.setProperty("--out-top", `${-page.top}px`);
  box.style.setProperty("--out-right", `${page.right - clientWidth}px`);
  box.style.setProperty("--out-bottom", `${page.bottom - window.innerHeight}px`);
}

// Where Tab goes, with a record's panel beside its list: from the record's row into the
// panel, from the panel's last control on to the next row, and the same way back. Null
// leaves it to the browser; "past" too, with the panel, which stands after the whole list
// on the page, stepped over.
export function tabFrom(
  panel: HTMLElement,
  key: string,
  back: boolean,
): HTMLElement | "past" | null {
  const active = document.activeElement;
  const inside = stopsIn(panel, STOPS);
  const [first, last] = [inside[0] ?? null, inside.at(-1) ?? null];
  // Another control may open the same one (Hours' line of who is still on the clock): the one
  // with the focus is the one meant.
  const opens = (el: Element | null): el is HTMLElement =>
    el instanceof HTMLElement && el.dataset.open === key;
  const control = opens(active) ? active : rowControl(key);
  // After a row's record comes the next row; after a cell's, whatever stands after the cell.
  const row = control?.closest<HTMLElement>("tr[data-row]");
  const page = document.querySelector("main");
  const after =
    opens(control) && row?.dataset.row !== key && page !== null
      ? stopsIn(page, STOPS).filter((el) => !panel.contains(el))
      : null;
  const next =
    (after !== null && control !== null
      ? after[after.indexOf(control) + 1]
      : rowsNow()
          .slice(rowIndex(key) + 1)
          .flatMap((row) => stopsIn(row, STOP))[0]) ?? null;
  if (control !== null) {
    if (!back && active === control) return first;
    if (back && active === first) return control;
    if (!back && active === last) return next;
    if (back && next !== null && active === next) return last;
  }
  return panel.contains(active) ? null : "past";
}
