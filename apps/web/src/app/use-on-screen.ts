// Whether the piece that asked is still on screen when an answer comes: a write goes on after
// the form that sent it was left.
import { useEffect, useRef } from "react";

export function useOnScreen(): () => boolean {
  const on = useRef(false);
  useEffect(() => {
    on.current = true;
    return () => {
      on.current = false;
    };
  }, []);
  return () => on.current;
}
