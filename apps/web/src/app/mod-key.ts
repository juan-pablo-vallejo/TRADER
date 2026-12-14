"use client";

// The key a person holds with K or Z, by the name on their own keyboard: Command on a Mac,
// Control elsewhere. Both are read on every machine (command-menu.tsx, toast.tsx); this is
// only which one a hint names. The server cannot know, so the first paint says Control and
// a Mac's browser corrects it.
import { useSyncExternalStore } from "react";

const never = () => () => {};
const onApple = () => /Mac|iPhone|iPad/.test(navigator.platform);

// "Ctrl K" or "⌘K": a chord as its cap reads.
export function useChord(): (key: string) => string {
  const apple = useSyncExternalStore(never, onApple, () => false);
  return (key) => (apple ? `⌘${key}` : `Ctrl ${key}`);
}
