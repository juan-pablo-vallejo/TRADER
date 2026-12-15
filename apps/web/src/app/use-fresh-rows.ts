"use client";

// A list's new rows fade in (fresh-rows.ts says which): each row carries `data-row` with its
// key, and a new one gets `data-fresh` before the browser paints it, which theme.css
// animates and reduced motion leaves still. The attribute is set on the element and not
// through React, so marking a row costs no second render. The person's latest write is
// read from the mutation cache when the rows change, so an optimistic row added by the
// write's own onMutate counts as the write's.
import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, type RefObject } from "react";

import { freshKeys } from "./fresh-rows";

export function useFreshRows(
  list: RefObject<HTMLElement | null>,
  // The keys drawn, in order; null while the list is not drawn (loading, failed).
  keys: readonly string[] | null,
  // A list whose rows only the person adds, with no write behind them (a draft's lines):
  // every new key is theirs.
  local = false,
) {
  const client = useQueryClient();
  const previous = useRef<readonly string[] | null>(null);
  const signature = keys === null ? null : keys.join("\n");
  useLayoutEffect(() => {
    const next =
      signature === null ? null : signature === "" ? [] : signature.split("\n");
    const now = Date.now();
    const lastWrite = local
      ? now
      : client
          .getMutationCache()
          .getAll()
          .reduce<number | null>((latest, m) => {
            const at = m.state.submittedAt;
            return at > 0 && (latest === null || at > latest) ? at : latest;
          }, null);
    const fresh = next === null ? [] : freshKeys(previous.current, next, lastWrite, now);
    previous.current = next;
    for (const key of fresh) {
      const row = list.current?.querySelector<HTMLElement>(
        `[data-row="${CSS.escape(key)}"]`,
      );
      if (row === null || row === undefined) continue;
      row.setAttribute("data-fresh", "");
      // Taken off once it has played, so a row React moves later does not play it again.
      row.addEventListener("animationend", () => row.removeAttribute("data-fresh"), {
        once: true,
      });
    }
  }, [signature, client, list, local]);
}
