"use client";

// The widths of a window a script asks, as the styles do (theme.css). Wide: it has the room
// for a list and the record open beside it (side-panel.tsx), over the list's right part; wider
// still, for a second column, the pane. Narrow: the office is one column, where a record is
// the whole window and the main button stands at its foot (foot-bar.tsx), but in a low window,
// where nothing is pinned. The server draws the page without knowing, and the browser's first
// draw is the server's.
import { useSyncExternalStore } from "react";

type Changes = (changed: () => void) => () => void;

function windowOf(asks: string): [now: () => boolean, use: () => boolean, on: Changes] {
  const now = () => window.matchMedia(asks).matches;
  const on: Changes = (changed) => {
    const query = window.matchMedia(asks);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  };
  return [now, () => useSyncExternalStore(on, now, () => false), on];
}

export const [wideNow, useWide] = windowOf("(min-width: 1024px)");
export const [paneNow, usePane] = windowOf("(min-width: 1200px)");
export const [narrowNow, useNarrow] = windowOf("(width < 768px)");
export const [footNow, , onFoot] = windowOf("(width < 768px) and (height > 479px)");
