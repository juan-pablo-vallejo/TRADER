// One component drawn with no phone and no renderer beneath it, for what it does from one draw
// to the next. React's hooks are stood in for (`hooks`, in a test's vi.mock of "react"), so its
// state is kept, and what it returns is read as it is: each part, by its testID, with what it
// was handed. The app's own pieces are names there (vi.mock again); a function a screen's file
// keeps to itself is drawn too. Nothing here knows how high or how wide a thing is.
import type { EffectCallback, ReactElement, ReactNode } from "react";

type Cell = {
  value?: unknown;
  deps?: readonly unknown[];
  undo?: ReturnType<EffectCallback>;
};
// Each component's hooks, by where it stands in the tree.
const kept = new Map<string, Cell[]>();
let cells: Cell[] = [];
let at = 0;
let effects: (() => void)[] = [];
let stale = false;

const cell = (): Cell => (cells[at++] ??= {});
const same = (was?: readonly unknown[], now?: readonly unknown[]): boolean =>
  was !== undefined &&
  now !== undefined &&
  was.length === now.length &&
  was.every((value, i) => Object.is(value, now[i]));

function useState<T>(first: T | (() => T)) {
  const mine = cell();
  if (!("value" in mine))
    mine.value = typeof first === "function" ? (first as () => T)() : first;
  const set = (next: T | ((was: T) => T)) => {
    const value =
      typeof next === "function" ? (next as (was: T) => T)(mine.value as T) : next;
    if (Object.is(value, mine.value)) return;
    mine.value = value;
    stale = true;
  };
  return [mine.value as T, set] as const;
}
function useMemo<T>(make: () => T, deps: readonly unknown[]): T {
  const mine = cell();
  if (!same(mine.deps, deps)) Object.assign(mine, { value: make(), deps });
  return mine.value as T;
}
function useEffect(run: EffectCallback, deps?: readonly unknown[]): void {
  const mine = cell();
  if (same(mine.deps, deps)) return;
  mine.deps = deps;
  effects.push(() => {
    if (typeof mine.undo === "function") mine.undo();
    mine.undo = run();
  });
}
export const hooks = {
  useState,
  useMemo,
  useEffect,
  useLayoutEffect: useEffect,
  useCallback: <T>(act: T, deps: readonly unknown[]): T => useMemo(() => act, deps),
  useRef: <T>(first: T): { current: T } => useMemo(() => ({ current: first }), []),
};

// A part as it was drawn: `over` are the parts it stands in, the outermost first.
export type Part = {
  type: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each test knows what its part was handed
  props: Record<string, any>;
  over: readonly Part[];
};

export function drawn<P>(component: (props: P) => ReactNode, props: P) {
  kept.clear();
  effects = [];
  let parts: Part[] = [];
  let standing = new Set<string>();

  const see = (node: unknown, path: string, over: readonly Part[]): void => {
    if (Array.isArray(node)) {
      node.forEach((one, i) => see(one, `${path}/${String(i)}`, over));
      return;
    }
    if (typeof node !== "object" || node === null || !("props" in node)) return;
    const { type, key, props } = node as ReactElement<Record<string, unknown>>;
    const here = `${path}/${key ?? ""}`;
    if (typeof type === "function") {
      const [outer, stood] = [cells, at];
      const own = `${here}${type.name}`;
      standing.add(own);
      cells = kept.get(own) ?? [];
      kept.set(own, cells);
      at = 0;
      const within = (type as (props: unknown) => ReactNode)(props);
      [cells, at] = [outer, stood];
      see(within, own, over);
      return;
    }
    const part = { type, props, over };
    parts.push(part);
    for (const [name, value] of Object.entries(props))
      see(value, `${here}.${name}`, [...over, part]);
  };
  const draw = () => {
    stale = false;
    parts = [];
    standing = new Set();
    see({ type: component, key: null, props }, "", []);
    // One that is gone takes its state with it, and undoes what it had set going.
    for (const [path, gone] of kept) {
      if (standing.has(path)) continue;
      gone.forEach(({ undo }) => undo?.());
      kept.delete(path);
    }
  };
  draw();

  return {
    // The first draw's, until it has settled.
    parts: () => parts,
    // The one part of that name; none is an error, so a test never presses nothing.
    part: (testID: string): Part => {
      const found = parts.filter((part) => part.props.testID === testID);
      if (found.length !== 1) throw new Error(`${testID}: ${String(found.length)} parts`);
      return found[0]!;
    },
    has: (testID: string): boolean => parts.some((part) => part.props.testID === testID),
    // What was asked for has been answered, and drawn.
    settle: async (): Promise<void> => {
      do {
        const due = effects;
        effects = [];
        due.forEach((run) => run());
        for (let i = 0; i < 50; i++) await Promise.resolve();
        if (stale) draw();
      } while (effects.length > 0);
    },
  };
}
