"use client";

// Whether the page is still as the server drew it: true on the server and in the browser's first
// draw, false from then on. What the browser may know by that first draw and the server did not
// (the window's width, Clerk's library loaded before the page's own script) is said only after
// it: a first draw unlike the server's makes React draw the whole page anew, and what was typed
// into it by then is gone.
import { useSyncExternalStore } from "react";

const never = () => () => undefined;

export const useServed = (): boolean =>
  useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
