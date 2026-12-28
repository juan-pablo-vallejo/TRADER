// The step a side panel takes in the browser's history. Opening one adds a step of the
// office's own, marked in the entry's state, so Back closes the panel and Forward opens it
// again; closing it takes that step out. A panel the office did not open here (a pasted
// address, a link from another page) has no step of its own to take: closing it changes the
// address where it stands, and one Back returns to the page before.
//
// One opened by the command menu over the same page is a step of the same kind.
//
// The entry a panel was opened over is marked too. Landed on from the panel above it, its
// address becomes the panel's own without the panel: a filter changed while the panel was
// open stays changed.
import { browserNavigation, holding, mayLeave, otherPage } from "./leave-guard";
import { uuidv7 } from "./uuidv7";

type Step = { id: string; keys: readonly string[]; linked?: true };
// `step`: the panel opened by this entry, and the names it stands under in the address.
// `under`: the panel opened over it, by its step's id; a `linked` step's is not marked, and
// is the entry before it.
type Marks = { step?: Step; under?: string };
type Place = { href: string; marks: Marks; index: number | null };

const MARKS = "panels";
const marksNow = (): Marks =>
  (window.history.state as Record<string, Marks | undefined> | null)?.[MARKS] ?? {};
const here = (): Place => ({
  href: window.location.href,
  marks: marksNow(),
  index: browserNavigation()?.currentEntry?.index ?? null,
});

// The address a panel's closing leaves: what it was opened over, by the names it stands
// under, and everything else as the panel's own address has it.
export function landed(panel: string, under: string, keys: readonly string[]): string {
  const [url, was] = [new URL(panel), new URL(under).searchParams];
  for (const key of keys) {
    const value = was.get(key);
    if (value === null) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  return `${url.pathname}${url.search}`;
}

// The entry the browser stands on, as it was last left: a Back is told by what it came from.
let last: Place | null = null;
// A move of the office's own through the history, on its way: it is not asked about, and
// what is changed in the address meanwhile waits for it to land.
let waiting: (() => void)[] | null = null;
let late: ReturnType<typeof setTimeout> | undefined;
// A Back over something not saved, put back: what is asked once the panel's entry stands.
let putBack: (() => void) | null = null;

// What the screens show ahead of the address (use-url-filters.ts), given up once the browser
// itself goes to another entry: the address there is the truth, and it may be the one that
// was last drawn, where a Back came before the step was.
const drops = new Set<() => void>();
export function onTravel(drop: () => void): () => void {
  drops.add(drop);
  return () => drops.delete(drop);
}

function arrived(): void {
  clearTimeout(late);
  const held = waiting ?? [];
  waiting = null;
  // Once Next has drawn the address landed on.
  setTimeout(() => held.forEach(soon));
}
function travel(by: number): void {
  waiting = [];
  // A browser that goes nowhere keeps nobody waiting.
  late = setTimeout(arrived, 1000);
  window.history.go(by);
}

// Heard before Next's own listener, which draws the address landed on.
function onPop(e: PopStateEvent): void {
  const from = last;
  const to = here();
  if (putBack !== null && to.href === from?.href) {
    const ask = putBack;
    putBack = null;
    last = to;
    // The page never left the panel, so there is nothing for it to draw.
    e.stopImmediatePropagation();
    return ask();
  }
  if (waiting === null && from !== null && holding(to.href, from.href)) {
    const by = to.index === null || from.index === null ? -1 : to.index - from.index;
    if (by !== 0) {
      e.stopImmediatePropagation();
      const go = () => travel(by);
      putBack = () => {
        if (mayLeave(to.href, from.href, go)) go();
      };
      window.history.go(-by);
      return;
    }
  }
  last = to;
  if (waiting === null) drops.forEach((drop) => drop());
  const step = from?.marks.step;
  const beneath =
    step?.linked === true
      ? to.index !== null && to.index + 1 === from?.index
      : to.marks.under === step?.id;
  if (from !== null && step !== undefined && beneath) {
    // Once the browser is done with this landing, whose scroll stays where it is.
    setTimeout(() => {
      window.history.scrollRestoration = "auto";
    });
    const address = landed(from.href, to.href, step.keys);
    if (address !== `${window.location.pathname}${window.location.search}`) {
      e.stopImmediatePropagation();
      put(address);
    }
  }
  arrived();
}

// The entry before the one the browser stands on, where a link of the same page led here.
let before: Place | null = null;
let listening = false;
// The entry as it stands now: told by the hooks that read the address, after each draw.
export function remember(): void {
  const from = last;
  last = here();
  if (from !== null && from.index !== last.index) {
    const onward = from.index !== null && from.index + 1 === last.index;
    before = onward && !otherPage(last.href, from.href) ? from : null;
  }
  if (listening) return;
  listening = true;
  window.addEventListener("popstate", onPop, true);
}

// A panel that the entry's own address opened. Led to by a link of the same page, as from
// the command menu, the entry is that panel's step.
export function claim(keys: readonly string[]): void {
  if (before === null || marksNow().step !== undefined) return;
  const [was, now] = [before.href, window.location.href].map(
    (href) => new URL(href).searchParams,
  ) as [URLSearchParams, URLSearchParams];
  if (keys.every((key) => was.get(key) === now.get(key))) return;
  const changed = [...was.keys(), ...now.keys()].filter(
    (key) => was.get(key) !== now.get(key),
  );
  const step: Step = {
    id: uuidv7(),
    keys: [...new Set([...keys, ...changed])],
    linked: true,
  };
  window.history.replaceState({ [MARKS]: { ...marksNow(), step } }, "");
  last = here();
}

// Makes a change to the address: at the end of this turn, or once a move on its way has
// landed. Next's router follows the history from its own effects on, which run after a
// screen's: a change a screen makes as the page loads waits for them.
export function soon(run: () => void): void {
  queueMicrotask(() => {
    if (waiting !== null) waiting.push(run);
    else run();
  });
}

// The address changed where it stands, its marks kept.
export function put(address: string): void {
  window.history.replaceState({ [MARKS]: marksNow() }, "", address);
  last = here();
}

// A panel opened at `address`: a step over the page as it stands.
export function open(address: string, keys: readonly string[]): void {
  const id = uuidv7();
  // The page keeps its scroll when the panel closes: the list may have moved under it.
  window.history.scrollRestoration = "manual";
  window.history.replaceState({ [MARKS]: { ...marksNow(), under: id } }, "");
  window.history.pushState({ [MARKS]: { step: { id, keys } } }, "", address);
  window.history.scrollRestoration = "auto";
  before = null;
  last = here();
}

// Whether the entry the browser stands on is the step of the panel that stands under `keys`.
export const isStep = (keys: readonly string[]): boolean => {
  const { step } = marksNow();
  return step !== undefined && keys.every((key) => step.keys.includes(key));
};
export const stepBack = (): void => travel(-1);
