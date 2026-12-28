"use client";

// The bar at the foot of a narrow window (below 768 px): what a page is for, its one main
// button with what shares its row, always in view and in reach of a thumb. What stands in it
// is written once, where the page has it from 768 px up, and is one and the same on the page
// whatever the width: as the window narrows it is carried to the bar's place, the last thing
// of the page's main part, so the keyboard and a screen reader come to it after the content
// it acts on, and carried back as it widens. What is focused keeps the focus. A low window (under
// 480 px) has no room for a bar: there it stands where the page has it, over what it acts on.
//
// Its buttons stand side by side while they fit, or one under the other; anything that is no
// button (a total, a note, a refusal, a question with its own buttons) takes a line over or
// under them, in the order written (foot-bar.module.css). A form's button in it names its
// form (`form`): the bar is not inside it.
//
// Two parts of one page may each have a button for it (an invoice's steps): both are carried
// to the one bar and stand in it as if written together, the one that is `first` before the
// other, for the eye and for the keyboard.
import { type ReactNode, useLayoutEffect, useRef } from "react";

import styles from "./foot-bar.module.css";
import { footNow, onFoot } from "./use-wide";

const PLACE_ID = "office-foot";

// Whether a press on the bar has still to end. Let go of, a button is `:active` no longer and
// its click is still to come: the release itself may be what wakes the page.
const pressed = (bar: HTMLElement): boolean =>
  bar.matches(":active") || /^(pointer|mouse)(down|up)$/.test(window.event?.type ?? "");

// Where the bar stands, once, at the end of the office's main part ((office)/layout.tsx).
export const FootPlace = () => <div id={PLACE_ID} className={styles.place} data-foot />;

export function FootBar({
  first = false,
  children,
}: {
  first?: boolean;
  children: ReactNode;
}) {
  const home = useRef<HTMLDivElement>(null);
  const held = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [own, bar, place] = [
      home.current,
      held.current,
      document.getElementById(PLACE_ID),
    ];
    if (own === null || bar === null || place === null) return;
    const root = document.documentElement;
    const carry = (to: HTMLElement) => {
      if (bar.parentElement === to) return;
      const active = document.activeElement;
      if (first) to.prepend(bar);
      else to.append(bar);
      if (active instanceof HTMLElement && bar.contains(active))
        active.focus({ preventScroll: true });
    };
    // How tall it stands: what comes into view stops over it, and so does a message
    // (theme.css, `--at-foot`).
    const measure = () => root.style.setProperty("--bar-now", `${place.offsetHeight}px`);
    // Under a press it stays until the press has ended: the first press on it may be what
    // wakes the page, and a button carried from under it is not pressed.
    let later = 0;
    const stand = () => {
      if (pressed(bar)) {
        later = requestAnimationFrame(stand);
        return;
      }
      carry(footNow() ? place : own);
      measure();
    };
    stand();
    const lift = onFoot(stand);
    const sized = new ResizeObserver(measure);
    sized.observe(place);
    return () => {
      cancelAnimationFrame(later);
      lift();
      sized.disconnect();
      // Back in its own place, for React to take off the page.
      carry(own);
      if (place.childElementCount === 0) root.style.removeProperty("--bar-now");
      else measure();
    };
  }, [first]);
  return (
    <div ref={home} className={styles.home} data-foot-home>
      <div ref={held} className={`${styles.held} ${first ? styles.first : ""}`.trim()}>
        {children}
      </div>
    </div>
  );
}
