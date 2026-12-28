"use client";

// A screen's filters, kept in the address: a reload, the back button or a pasted link
// shows the same thing. Each filter is a string with a default; a filter at its default is
// left out of the address, so the plain address is the plain screen. Setting one replaces
// the history entry (a filter is not a page to go back through) and keeps the scroll. The
// address alone changes: the browser reads what the filter asks for, and the page is not
// asked of the server again.
//
// The side panel a screen has open is in the address too, and is a step to go back through:
// `usePanel` for a record's, `useAsked` for one that a button or the command menu opens.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { mayLeave } from "./leave-guard";
import {
  claim,
  isStep,
  onTravel,
  open,
  put,
  remember,
  soon,
  stepBack,
} from "./panel-step";
import { readFilters, writeFilters } from "./url-filters";

export { readFilters, writeFilters };

type Change<K extends string> = Partial<Record<K, string>>;

function useAddress<K extends string>(defaults: Record<K, string>) {
  const path = usePathname();
  const params = useSearchParams();
  const fromAddress = useMemo(() => readFilters(defaults, params), [defaults, params]);
  // A change shows at once, before the address has followed: a checkbox must not wait to
  // look checked. When the address changes (the change landing, or the back button) it is
  // the truth again.
  const address = params.toString();
  const [ahead, setAhead] = useState<{ at: string; change: Change<K> } | null>(null);
  if (ahead !== null && ahead.at !== address) setAhead(null);
  const filters = useMemo(
    () =>
      ahead !== null && ahead.at === address
        ? { ...fromAddress, ...ahead.change }
        : fromAddress,
    [ahead, address, fromAddress],
  );
  // By the address drawn last: a toast's button may hold on to a screen drawn before it.
  const drawn = useRef(address);
  useEffect(() => {
    drawn.current = address;
  }, [address]);
  const foresee = useCallback((change: Change<K>) => {
    const at = drawn.current;
    setAhead((held) => ({
      at,
      change: held?.at === at ? { ...held.change, ...change } : change,
    }));
  }, []);
  useEffect(() => onTravel(() => setAhead(null)), []);
  // The address with a change made to it as it stands then, not as it was last drawn: a
  // second change may come before the first is drawn. Null once the screen was left: the
  // address is another's.
  const changed = useCallback(
    (change: Change<K>) =>
      window.location.pathname === path
        ? `${path}${writeFilters(defaults, change, window.location.search)}`
        : null,
    [defaults, path],
  );
  useEffect(remember);
  return { filters, fromAddress, foresee, changed };
}

export function useUrlFilters<K extends string>(
  defaults: Record<K, string>,
): [Record<K, string>, (change: Change<K>) => void] {
  const { filters, foresee, changed } = useAddress(defaults);
  const set = useCallback(
    (change: Change<K>) => {
      foresee(change);
      soon(() => {
        const to = changed(change);
        if (to !== null) put(to);
      });
    },
    [foresee, changed],
  );
  return [filters, set];
}

// A side panel by its names in the address. It is open while the first of them is there.
// `show` opens it, or opens another record in its place: the names it is not given go. It
// asks first where that leaves something not saved (leave-guard.ts). `close` takes the step
// it added out again (panel-step.ts), and `goOn` gives that step to another page, so Back
// from there returns to the list. `keys` are the names, for the panel (side-panel.tsx).
// `address`: the names as the address itself has them, which follows a moment later.
export function usePanel<K extends string>(defaults: Record<K, string>) {
  const router = useRouter();
  const { filters: values, fromAddress, foresee, changed } = useAddress(defaults);
  const keys = useMemo(() => Object.keys(defaults) as K[], [defaults]);
  const isOpen = values[keys[0]!] !== defaults[keys[0]!];
  useEffect(() => {
    if (isOpen) claim(keys);
  }, [isOpen, keys]);
  const show = useCallback(
    (change: Change<K>) => {
      const next = { ...defaults, ...change };
      const go = () => {
        foresee(next);
        soon(() => {
          const to = changed(next);
          if (to === null) return;
          const there = new URLSearchParams(window.location.search).has(keys[0]!);
          if (there) put(to);
          else open(to, keys);
        });
      };
      const to = changed(next);
      if (to !== null && mayLeave(to, window.location.href, go)) go();
    },
    [changed, defaults, foresee, keys],
  );
  const close = useCallback(() => {
    foresee(defaults);
    soon(() => {
      const to = changed(defaults);
      if (to === null || !new URLSearchParams(window.location.search).has(keys[0]!))
        return;
      if (isStep(keys)) stepBack();
      else put(to);
    });
  }, [changed, defaults, foresee, keys]);
  const goOn = useCallback(
    (href: string) => {
      if (isStep(keys)) return router.replace(href);
      const to = changed(defaults);
      if (to !== null) put(to);
      router.push(href);
    },
    [changed, defaults, keys, router],
  );
  return { values, address: fromAddress, open: isOpen, show, close, goOn, keys };
}

// What a screen was asked to open, named in the address as `?do=`: by its own button or by
// the command menu (New shift, New invoice, Invite a person, Export hours). A new shift may
// be for one person on one day.
const ASKED: Record<string, string> = { do: "" };
const PLANNED: Record<string, string> = { do: "", who: "", day: "" };
export function useAsked(name: string) {
  const panel = usePanel(name === "shift" ? PLANNED : ASKED);
  const { show: showPanel } = panel;
  const show = useCallback(
    (of: { who?: string; day?: string } = {}) => showPanel({ do: name, ...of }),
    [name, showPanel],
  );
  return { ...panel, open: panel.values.do === name, show };
}
