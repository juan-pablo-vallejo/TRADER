"use client";

import { useEffect, useState } from "react";

// The time a worker's screen counts the running clock to. Until the page is the browser's,
// the pull's own `serverNow`: the server's drawing and the browser's first one then show
// the same minute, and nothing differs as the page is taken over. Then the browser's clock,
// moved on every half minute.
export function useNow(start: number | undefined): number | undefined {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return now ?? start;
}
