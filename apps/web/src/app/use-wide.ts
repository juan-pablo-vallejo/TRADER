"use client";

// Whether the window has the room for a list and the record open beside it (side-panel.tsx).
// The server draws the page without knowing, and the browser's first draw is the server's.
import { useSyncExternalStore } from "react";

const WIDE = "(min-width: 1024px)";
export const wideNow = (): boolean => window.matchMedia(WIDE).matches;
function changes(changed: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}
export const useWide = (): boolean => useSyncExternalStore(changes, wideNow, () => false);
