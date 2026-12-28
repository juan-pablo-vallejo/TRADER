// How a side panel and a message come and go (side-panel.tsx, toast.tsx). Nothing waits for
// the movement: what goes is off the page at once, with its focus and its listeners, and what
// is seen leaving is a picture of it, put where it stood, that nobody can press or read. The
// times are in theme.css, the movements in the two stylesheets (`data-enter`,
// `data-leaving`).
//
// A movement turned round half-way goes on from where the eye is: `--from`, `--off` and
// `--shade` carry how strongly the text stood, how far from its place, and how dark the shade
// was. A panel that is the whole window (side-panel.tsx, `data-whole`) fades in and does not
// travel, and leaves no picture: going back is at once. Under reduced motion there is none
// either, and what comes is simply there.
import { toWindow } from "./beside";

type Kind = "panel" | "message";
// Its box, and what is written in it, which is what moves. A message is one and the same.
type Drawn = { box: HTMLElement; text: HTMLElement };
type Picture = Drawn & { of: HTMLElement; modal: boolean };

// The one of each kind that is leaving now.
const leaving = new Map<Kind, Picture>();
// The panel that went in the draw React is still making, and the panels that came in one:
// they took its place.
let gone: Picture | null = null;
const instead = new WeakMap<HTMLElement, { modal: boolean }>();
const came = new WeakSet<HTMLElement>();

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const drop = (kind: Kind) => {
  leaving.get(kind)?.box.remove();
  leaving.delete(kind);
};
const settled = (el: HTMLElement) =>
  Promise.allSettled(el.getAnimations().map((a) => a.finished));

const CARRIED = ["--from", "--off", "--shade"] as const;
const carry = (to: HTMLElement, { text }: Drawn, shade: number) => {
  const { opacity, translate } = getComputedStyle(text);
  [opacity, translate, String(shade)].forEach((value, i) =>
    to.style.setProperty(CARRIED[i]!, value),
  );
};

function play({ box, text }: Drawn, how: "open" | "swap"): void {
  box.dataset.enter = how;
  // Taken off once it is over, so nothing written later in the panel plays it again. One that
  // began meanwhile still needs it.
  void settled(text).then(() => {
    if (text.getAnimations().length === 0) delete box.dataset.enter;
  });
}

// It was put on the page: called in the layout effect of its mount, before anything is seen.
export function placed(kind: Kind, box: HTMLElement): void {
  // Mounted twice in development: it never left.
  if (leaving.get(kind)?.of === box) drop(kind);
  else if (kind === "panel" && gone !== null) instead.set(box, gone);
}

// It is open, or about to be drawn open. Once for each box.
export function comes(kind: Kind, now: Drawn): void {
  const { box } = now;
  if (came.has(box)) return;
  came.add(box);
  if (still()) return;
  const before = leaving.get(kind);
  const over = instead.get(box);
  if (before !== undefined && over === undefined)
    carry(
      box,
      before,
      Number(before.box.style.getPropertyValue("--shade")) *
        Number(getComputedStyle(before.box).opacity),
    );
  drop(kind);
  play(now, over?.modal === box.matches(":modal") ? "swap" : "open");
}

// The panel stays and holds another record: its text alone comes in again.
export function swaps(now: Drawn): void {
  const { box } = now;
  if (!came.has(box) || still()) return;
  for (const name of CARRIED) box.style.removeProperty(name);
  delete box.dataset.enter;
  // Drawn once without it, or the browser sees no change and plays nothing.
  void box.offsetWidth;
  play(now, "swap");
}

const NAMES = new Set(["id", "name", "for", "role", "href", "autofocus"]);
// No name, address, role or state is left in it: a page, a test or a screen reader that looks
// for the real one does not find this.
function strip(el: Element): void {
  for (const name of el.getAttributeNames())
    if (NAMES.has(name) || /^(aria|data)-/.test(name)) el.removeAttribute(name);
}

// It is about to be taken off the page: called in a layout effect's cleanup, where it still
// stands there.
export function goes(kind: Kind, { box, text }: Drawn): void {
  if (still() || box.matches("[data-whole]") || box.getClientRects().length === 0) return;
  const modal = kind === "panel" && box.matches(":modal");
  const picture = document.createElement("div");
  picture.className = box.className;
  // What the script measured for it: where its list starts, how tall its foot is.
  for (const name of box.style)
    picture.style.setProperty(name, box.style.getPropertyValue(name));
  picture.append(...box.cloneNode(true).childNodes);
  const was = [box, ...box.querySelectorAll<HTMLElement>("*")];
  const is = [picture, ...picture.querySelectorAll<HTMLElement>("*")];
  is.forEach(strip);
  // What is typed or chosen is no attribute, so a clone does not have it.
  was.forEach((el, i) => {
    const to = is[i]!;
    if (el instanceof HTMLInputElement) {
      (to as HTMLInputElement).value = el.value;
      (to as HTMLInputElement).checked = el.checked;
    } else if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)
      (to as HTMLTextAreaElement | HTMLSelectElement).value = el.value;
  });
  picture.inert = true;
  picture.ariaHidden = "true";
  picture.dataset.leaving = modal ? "modal" : "";
  carry(
    picture,
    { box, text },
    modal ? Number(getComputedStyle(box, "::backdrop").opacity) : 0,
  );
  drop(kind);
  box.after(picture);
  toWindow(picture);
  was.forEach((el, i) => {
    if (el.scrollTop !== 0) is[i]!.scrollTop = el.scrollTop;
    // A message drawn in the panel goes on by itself, on the page.
    if (el !== box && el.matches("[data-toast], [data-leaving]")) is[i]!.remove();
  });
  const made = { box: picture, text: is[was.indexOf(text)]!, of: box, modal };
  leaving.set(kind, made);
  if (kind === "panel") {
    gone = made;
    queueMicrotask(() => {
      gone = null;
    });
  }
  void settled(picture).then(() => {
    if (leaving.get(kind) === made) drop(kind);
  });
}
