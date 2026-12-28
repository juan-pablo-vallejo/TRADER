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
//
// A Back or Forward that leaves something not saved, a panel's or a page's form's, is put back
// here and asked about (leave-guard.ts); a yes makes the same move again. One pressed while the
// question stands is no answer to it: it is put back too, and the question is said again.
import { asks, askedAgain, browserNavigation, mayLeave, otherPage } from "./leave-guard";
import { uuidv7 } from "./uuidv7";

type Step = { id: string; keys: readonly string[]; linked?: true };
// The link that led from an entry to another page (way-back.tsx), and the key of the list's
// row it stands in.
export type Left = { href: string; row?: string };
// `step`: the panel opened by this entry, and the names it stands under in the address.
// `under`: the panel opened over it, by its step's id; a `linked` step's is not marked, and
// is the entry before it.
type Marks = { step?: Step; under?: string; left?: Left };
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
// Whether a move of the office's own through the history is on its way: it is not asked about.
let own = false;
let late: ReturnType<typeof setTimeout> | undefined;
// A Back or Forward over something not saved, being put back: where it led, how far that is
// from the entry it left, as counted on the way back (`steps`), on which side of that entry the
// browser stands (`by`), and the entry landed on last. It goes a step at a time until the entry
// it left stands, and is asked about there: the first press alone, however many came before it
// stood. The browser is not asked how far it was: Safari counts one too many once the page's
// own address was opened again.
type Move = { href: string; by: 1 | -1; steps: number; index: number | null };
let putBack: Move | null = null;
// What waits for either of them to land: a change of the address, and the move that answers a
// question.
let waiting: (() => void)[] = [];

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
  own = false;
  const held = waiting;
  waiting = [];
  // Once Next has drawn the address landed on.
  setTimeout(() => held.forEach(soon));
}
function travel(by: number): void {
  if (putBack !== null) return void waiting.push(() => travel(by));
  own = true;
  // A browser that goes nowhere keeps nobody waiting.
  late = setTimeout(arrived, 1000);
  window.history.go(by);
}

// One step more towards the entry that was left, once every press that has landed is heard: a
// step asked for while one is landing is lost. A browser that does not tell its place in the
// list is taken to have gone back: with nothing ahead to step to, it had gone forward.
function stepOn(move: Move): void {
  clearTimeout(late);
  late = setTimeout(() => {
    window.history.go(-move.by);
    late = setTimeout(() => {
      if (move.index === null) move.steps = move.by = 1;
      stepOn(move);
    }, 1000);
  });
}

// Heard before Next's own listener, which draws the address landed on: the office's shell puts
// it on first (panel-steps.tsx).
function onPop(e: PopStateEvent): void {
  const from = last;
  const to = here();
  const was = putBack === null ? from?.index : putBack.index;
  const way = to.index === null || was == null || to.index < was ? -1 : 1;
  // Pressed again while it is being put back, it went further.
  const further = to.index !== null && way === putBack?.by;
  if (putBack !== null && !further && to.href === from?.href) {
    const { href, steps } = putBack;
    putBack = null;
    last = to;
    // The page still shows what the Back left, so there is nothing for it to draw.
    e.stopImmediatePropagation();
    // The question that stood before it was answered while it was on its way back.
    const answered = waiting.length > 0;
    arrived();
    const go = () => travel(steps);
    if (!answered && !askedAgain() && mayLeave(href, from.href, go)) go();
    return;
  }
  if (!own && from !== null && (putBack !== null || asks(to.href, from.href))) {
    e.stopImmediatePropagation();
    // Two presses the other way that land as one may carry it past the entry it left.
    const beyond =
      to.index === null || from.index === null ? 0 : Math.sign(to.index - from.index);
    const by = beyond === 1 || beyond === -1 ? beyond : (putBack?.by ?? way);
    // Counted from the page it was pressed for, each time that one is passed, and on its side
    // alone.
    if (putBack === null || to.href === putBack.href)
      putBack = { href: to.href, by, steps: by, index: null };
    else if (by === putBack.by && !further && by * putBack.steps > 0) putBack.steps += by;
    putBack.by = by;
    putBack.index = to.index;
    stepOn(putBack);
    return;
  }
  last = to;
  if (!own) drops.forEach((drop) => drop());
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
// The entry as it stands now: told by the shell and by the hooks that read the address, after
// each draw.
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
    if (own || putBack !== null) waiting.push(run);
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

// The link the entry the browser stands on was left by, and the same noted, or taken away.
export const leftBy = (): Left | undefined => marksNow().left;
export function leaveBy(left?: Left): void {
  window.history.replaceState({ [MARKS]: { ...marksNow(), left } }, "");
}
