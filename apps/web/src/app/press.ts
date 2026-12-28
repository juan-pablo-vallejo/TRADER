// A press that closes what it was made on, a side panel, the search, a question or an open
// menu, is over with it. What follows at the same place within half a second is the rest of
// a double press: it was meant for what has gone, and does nothing to what has come to stand
// there. Each one held back starts the half second again. A press elsewhere, a later one, a
// key and something typed are the person's next act: they pass, and end it.
//
// Told by the time and the place, never by the browser's count: Safari on a phone calls every
// tap the first.

// Two quick taps of a finger, at the most this far apart in ms.
export const DOUBLE_TAP_MS = 500;
// And at the most this far from each other: half a target of a phone's (theme.css, `--target`).
const SAME_PLACE_PX = 24;

type Place = { clientX: number; clientY: number };
let over: (Place & { at: number }) | null = null;

const HEARD = [
  "pointerdown",
  "pointerup",
  "mousedown",
  "click",
  "keydown",
  "input",
] as const;
function hold(e: Event): void {
  // A button pressed by a key is a click that no pointer made.
  if (over === null || (e.type === "click" && (e as MouseEvent).detail === 0)) return;
  const near =
    e instanceof MouseEvent &&
    Math.hypot(e.clientX - over.clientX, e.clientY - over.clientY) < SAME_PLACE_PX;
  // A press lasts until it is let go, however long it is held down.
  const lasts = e.type === "pointerup" || e.timeStamp - over.at < DOUBLE_TAP_MS;
  if (!near || !lasts) {
    over = null;
    for (const type of HEARD) window.removeEventListener(type, hold, true);
    return;
  }
  over.at = e.timeStamp;
  if (e.type === "pointerup") return;
  e.stopImmediatePropagation();
  // The focus, a list that drops down, a link: what the browser itself does with a press.
  if (e.type !== "pointerdown") e.preventDefault();
}

// The press made at this place has just closed what it was made on.
function pressIsOver({ clientX, clientY }: Place): void {
  over = { clientX, clientY, at: performance.now() };
  for (const type of HEARD) window.addEventListener(type, hold, true);
}

// A press beside an open menu of the header's closes the menu and does nothing else. The
// header itself stays in use: its other controls answer the same press.
export function closesOnly(e: Event): void {
  if (!(e instanceof PointerEvent) || !(e.target instanceof Element)) return;
  if (e.target.closest("header") === null) pressIsOver(e);
}

// What is pressed has the focus, so that what opens, closes or goes away can hand it on.
// Safari gives a pressed button or link none: what it stands in takes it, the page or the
// panel. A field that keeps the focus under a press keeps it here too. A pointer's press
// brings no ring, which Safari would draw round a tab; a key's is a click that no pointer
// made, and keeps it.
function takesFocus(e: Event): void {
  const pressed =
    e.target instanceof Element
      ? e.target.closest<HTMLElement>("button, a[href], summary")
      : null;
  if (pressed === null || document.activeElement?.contains(pressed) === false) return;
  const how: FocusOptions & { focusVisible?: boolean } = { preventScroll: true };
  if ((e as MouseEvent).detail > 0) how.focusVisible = false;
  pressed.focus(how);
}
export function pressTakesFocus(): () => void {
  document.addEventListener("click", takesFocus, true);
  return () => document.removeEventListener("click", takesFocus, true);
}

// For what stands over the page until it is closed, and a question's answers: hears whether
// the last press was in `box`, and where. What it returns is called as the box goes (as a
// `ref`, by React). What a key closes, or a press outside it, was not closed by a press in it.
export function heardIn(box: HTMLElement | null) {
  if (box === null) return;
  let last: Place | null = null;
  const pressed = (e: PointerEvent) => {
    last = box.contains(e.target as Node) ? e : null;
  };
  const keyed = () => {
    last = null;
  };
  window.addEventListener("pointerdown", pressed, true);
  window.addEventListener("keydown", keyed, true);
  return () => {
    window.removeEventListener("pointerdown", pressed, true);
    window.removeEventListener("keydown", keyed, true);
    if (last !== null) pressIsOver(last);
  };
}
