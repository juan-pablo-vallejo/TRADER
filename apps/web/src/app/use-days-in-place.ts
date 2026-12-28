"use client";

// The days of a week's table as they stand while something is open in one of them
// (column-order.ts): measured on the page, since the server knows no width.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { daysBeside, daysInOrder } from "./column-order";
import { comesIn } from "./use-wait";
import { paneNow, wideNow } from "./use-wide";

const tableIn = (box: HTMLElement | null) =>
  box instanceof HTMLTableElement ? box : (box?.querySelector("table") ?? null);

export function useDaysInPlace(
  // The table, or what holds it.
  box: RefObject<HTMLElement | null>,
  days: readonly string[],
  // The day of what is open; undefined with nothing open in this week.
  opened: string | undefined,
  // Whether a wide window has a second column for the panel, which then covers no day.
  hasPane = false,
): {
  days: string[];
  // False until the page has measured which day stands where: nothing is then to be seen
  // under a day it leaves in a moment.
  settled: boolean;
} {
  // How many days stand whole between the names and the panel, as the table is drawn now:
  // null until it is measured, and as many as there are where no panel covers the table.
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    if (box.current === null) return;
    const within = box.current;
    const sized = new ResizeObserver(() => {
      const [names, day] = [...within.querySelectorAll("thead th")].map((th) =>
        th.getBoundingClientRect(),
      );
      if (
        !wideNow() ||
        (hasPane && paneNow()) ||
        names === undefined ||
        day === undefined
      )
        return setRoom(Infinity);
      const root = document.documentElement;
      const look = getComputedStyle(root);
      const panel =
        parseFloat(look.getPropertyValue("--panel")) * parseFloat(look.fontSize);
      setRoom(daysBeside(names.right, root.clientWidth - panel, day.width));
    });
    sized.observe(within);
    return () => sized.disconnect();
  }, [box, hasPane]);
  const inPlace = daysInOrder(days, days.indexOf(opened ?? ""), room ?? Infinity);
  // The names stay and what stands beside them comes in anew, where the days changed place.
  const first = days.indexOf(inPlace[0] ?? "");
  const stood = useRef(first);
  useLayoutEffect(() => {
    if (stood.current === first) return;
    stood.current = first;
    const table = tableIn(box.current);
    if (table !== null) comesIn(table, "cells");
  }, [box, first]);
  return { days: inPlace, settled: opened === undefined || room !== null };
}
