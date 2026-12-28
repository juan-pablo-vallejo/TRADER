"use client";

// What a table shows between a question and its answer (data-table.tsx, Schedule's grid).
// Until then grey bars stand where the answer will: they start `--wait` after the press and
// come in over `--bars` (controls.module.css, `[data-bar]`), so a quick answer shows none.
import { useLayoutEffect, useRef, type RefObject } from "react";

// `--wait` of theme.css, for what a script has to know of it (theme.test.ts holds the two to
// each other).
export const WAIT_MS = 300;

// How the answer comes in, once (theme.css, `data-came`). `what`: what the table waits for,
// all its `rows`, a first load, or only the `cells` beside the names it keeps, other dates;
// null while nothing is awaited. `of`: the question; another one is another wait.
//
// The first rows take the bars' place in a fade, and are simply there if no bar was seen.
// Figures come in by a fade where the cells stood empty, and take the bars' place at once.
export function useWait(
  list: RefObject<HTMLTableElement | null>,
  what: "rows" | "cells" | null,
  of = "",
): void {
  const since = useRef<{ what: "rows" | "cells"; at: number } | null>(null);
  useLayoutEffect(() => {
    const table = list.current;
    if (what !== null) {
      // The page may have stood for a while before its script came: the bars know since when.
      const bar = table?.querySelector("[data-bar]")?.getAnimations()[0];
      since.current = { what, at: performance.now() - Number(bar?.currentTime ?? 0) };
      return;
    }
    const was = since.current;
    since.current = null;
    if (table === null || was === null) return;
    const seen = performance.now() - was.at >= WAIT_MS;
    if (seen !== (was.what === "rows")) return;
    comesIn(table, was.what);
  }, [list, what, of]);
}

// Its rows, or the figures beside its names, fade in (theme.css, `data-came`).
const playing = new WeakMap<HTMLElement, symbol>();
export function comesIn(table: HTMLElement, what: "rows" | "cells"): void {
  if (table.hasAttribute("data-came")) {
    table.removeAttribute("data-came");
    // Drawn once without it, or the browser sees no change and plays nothing.
    void table.offsetWidth;
  }
  table.setAttribute("data-came", what);
  const play = Symbol();
  playing.set(table, play);
  // Taken off once it is over: what is written in the table later does not play it again.
  void Promise.allSettled(
    table.getAnimations({ subtree: true }).map((a) => a.finished),
  ).then(() => {
    if (playing.get(table) === play) table.removeAttribute("data-came");
  });
}

// Rows whose cells are emptied keep the height they had (`--held`, theme.css): nothing under
// them moves at the press, whatever stood in them.
export function useHeldRows(
  list: RefObject<HTMLTableElement | null>,
  waits: boolean,
): void {
  const heights = useRef(new WeakMap<Element, number>());
  useLayoutEffect(() => {
    const table = list.current;
    if (table === null) return;
    const rows = [...table.querySelectorAll<HTMLElement>("tbody tr")];
    for (const row of rows) {
      const height = waits ? heights.current.get(row) : undefined;
      if (height === undefined) row.style.removeProperty("--held");
      else row.style.setProperty("--held", `${height}px`);
    }
    if (waits) return;
    // Measured after each layout, not at the press: the rows are then already drawn anew.
    const sized = new ResizeObserver(() => {
      for (const row of rows)
        heights.current.set(row, row.getBoundingClientRect().height);
    });
    sized.observe(table);
    return () => sized.disconnect();
  });
}
