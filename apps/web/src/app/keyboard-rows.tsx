"use client";

// The keys of the office's tables and grids, in one listener for the whole office. Every
// `DataTable` and the schedule's grid mark themselves `data-keys`; the arrow keys, or J
// and K, move the real focus through what their rows already offer (row-keys.ts), so the
// focus ring is the browser's own and Enter or Space opens what a click would. Escape
// closing a panel and handing the focus back is the panel's own doing (side-panel.tsx).
//
// A key never acts while a field has the focus, nor with a modifier held. The arrows act
// only once the focus is in a table: elsewhere an arrow scrolls the page. J and K also
// start a table from the page, when the focus is on no control and the screen has one. While
// a panel covers the page the keys stay inside it; beside a record's panel they move through
// its list. `?` in a table lists the keys, and so does the account menu, from anywhere. After
// a press they go on from what was pressed (press.ts). Mounted by the office's layout.
import { useEffect, useState } from "react";

import { isShown, STOP } from "./beside";
import { useStrings } from "./i18n";
import { MAIN_ID } from "./main-id";
import { useChord } from "./mod-key";
import { pressTakesFocus } from "./press";
import { directionOf, isField, move, type Place } from "./row-keys";
import { SidePanel } from "./side-panel";
import styles from "./keyboard-rows.module.css";

// The account menu's entry asks for the list by this event.
export const KEYS_HELP_EVENT = "trader:keys-help";

// The list `?` opens: each key by the name on its cap, and which sentence says what it does.
export const KEYS = [
  [["↓", "J"], "next"],
  [["↑", "K"], "previous"],
  [["←", "→"], "along"],
  [["Enter", "Space"], "open"],
  [["Esc"], "close"],
  [["Tab"], "tab"],
  // Two that work from anywhere, held with Control, or Command on a Mac (mod-key.ts).
  [["mod K"], "menu"],
  [["mod Z"], "undo"],
  [["?"], "help"],
] as const;

// A table's stops as the page holds them now: for each row, each cell's stops.
function stopsOf(table: Element): HTMLElement[][][] {
  return [...table.querySelectorAll("tbody > tr")]
    .filter(isShown)
    .map((row) =>
      [...row.children].map((cell) =>
        isShown(cell)
          ? [...cell.querySelectorAll<HTMLElement>(STOP)].filter(isShown)
          : [],
      ),
    );
}

function placeOf(stops: HTMLElement[][][], el: Element): Place | null {
  for (const [row, cells] of stops.entries()) {
    for (const [cell, held] of cells.entries()) {
      const stop = held.findIndex((s) => s === el);
      if (stop !== -1) return { row, cell, stop };
    }
  }
  return null;
}

export function KeyboardRows() {
  const { t } = useStrings();
  const [help, setHelp] = useState(false);
  const chord = useChord();
  useEffect(pressTakesFocus, []);
  useEffect(() => {
    const open = () => setHelp(true);
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const active = document.activeElement;
      if (isField(active)) return;
      const dialog = document.querySelector("dialog:is(:modal, [data-whole])");
      const inside = active?.closest("[data-keys]") ?? null;
      if (inside === null) {
        // From the page itself, with the focus on no control: J or K starts at the first
        // row of the screen's table, where there is one table to mean (the open panel's
        // when a panel is open). The arrows are left alone there: they scroll the page.
        // Its heading, where a panel or a toast may leave the focus, is the page too.
        if (
          active !== null &&
          active !== document.body &&
          active.id !== MAIN_ID &&
          !active.matches("main h1")
        )
          return;
        if (!/^[jk]$/i.test(event.key) || directionOf(event) === null) return;
        const within = dialog ?? document;
        const tables = [...within.querySelectorAll("[data-keys]")].filter(isShown);
        const first = tables.length === 1 ? stopsOf(tables[0]!).flat(2)[0] : undefined;
        if (first === undefined) return;
        event.preventDefault();
        first.focus();
        return;
      }
      if (event.key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (dialog !== null) return;
        event.preventDefault();
        setHelp(true);
        return;
      }
      // Space opens a link as it presses a button: a row's page is a link.
      if (event.key === " " && active instanceof HTMLAnchorElement) {
        event.preventDefault();
        active.click();
        return;
      }
      const direction = directionOf(event);
      if (direction === null) return;
      const table = inside;
      if (dialog !== null && !dialog.contains(table)) return;
      const stops = stopsOf(table);
      const at = active === null ? null : placeOf(stops, active);
      const next = move(
        stops.map((row) => row.map((cell) => cell.length)),
        at,
        direction,
      );
      if (next === null) {
        // At the edge: the key is still the table's, so the page does not jump.
        if (at !== null) event.preventDefault();
        return;
      }
      event.preventDefault();
      stops[next.row]?.[next.cell]?.[next.stop]?.focus();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener(KEYS_HELP_EVENT, open);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener(KEYS_HELP_EVENT, open);
    };
  }, []);
  if (!help) return null;
  return (
    <SidePanel title={t.keys.title} onClose={() => setHelp(false)}>
      <p className="secondary">{t.keys.explain}</p>
      <dl className={styles.keys}>
        {KEYS.map(([keys, does]) => (
          <div key={does}>
            <dt>
              {keys.map((key) => (
                <kbd key={key}>
                  {key === "Space"
                    ? t.keys.space
                    : key.startsWith("mod ")
                      ? chord(key.slice(4))
                      : key}
                </kbd>
              ))}
            </dt>
            <dd className="body">{t.keys.does[does]}</dd>
          </div>
        ))}
      </dl>
    </SidePanel>
  );
}
