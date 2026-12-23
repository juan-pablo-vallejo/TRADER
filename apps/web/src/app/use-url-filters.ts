"use client";

// A screen's filters, kept in the address: a reload, the back button or a pasted link
// shows the same thing. Each filter is a string with a default; a filter at its default is
// left out of the address, so the plain address is the plain screen. Setting one replaces
// the history entry (a filter is not a page to go back through) and keeps the scroll. The
// address alone changes: the browser reads what the filter asks for, and the page is not
// asked of the server again.
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { readFilters, writeFilters } from "./url-filters";

export { readFilters, writeFilters };

// What a screen was asked to open by the command menu, named in the address as `?do=`:
// New shift, New invoice, Invite a person, Export hours. The screen opens its own form
// while it is asked, and clears the asking when that form closes.
const ASKED = { do: "" };
export function useAsked(name: string): [boolean, () => void] {
  const [filters, set] = useUrlFilters(ASKED);
  const asked = filters.do === name;
  const clear = useCallback(() => {
    if (asked) set({ do: "" });
  }, [asked, set]);
  return [asked, clear];
}

export function useUrlFilters<K extends string>(
  defaults: Record<K, string>,
): [Record<K, string>, (change: Partial<Record<K, string>>) => void] {
  const path = usePathname();
  const params = useSearchParams();
  const fromAddress = useMemo(() => readFilters(defaults, params), [defaults, params]);
  // A change shows at once, before the address has followed: a checkbox must not wait to
  // look checked. When the address changes (the change landing, or the back button) it is
  // the truth again.
  const address = params.toString();
  const [ahead, setAhead] = useState<{
    at: string;
    change: Partial<Record<K, string>>;
  } | null>(null);
  if (ahead !== null && ahead.at !== address) setAhead(null);
  const filters = useMemo(
    () =>
      ahead !== null && ahead.at === address
        ? { ...fromAddress, ...ahead.change }
        : fromAddress,
    [ahead, address, fromAddress],
  );
  const set = useCallback(
    (change: Partial<Record<K, string>>) => {
      setAhead((held) => ({
        at: address,
        change: held?.at === address ? { ...held.change, ...change } : change,
      }));
      // Made on the address as it stands then, not as it was last drawn: a second change
      // may come before the first is drawn. Next's router follows `replaceState` from its
      // own effects on, which run after a screen's: a change a screen makes as the page
      // loads waits for them.
      queueMicrotask(() => {
        // The screen was left meanwhile: the address is another's.
        if (window.location.pathname !== path) return;
        const query = writeFilters(defaults, change, window.location.search);
        window.history.replaceState(null, "", `${path}${query}`);
      });
    },
    [address, defaults, path],
  );
  return [filters, set];
}
