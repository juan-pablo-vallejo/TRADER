// What moves, and the phone's Reduce Motion setting (iOS's, Android's Remove animations),
// followed as it changes: a sheet then appears in place instead of sliding up (ui/sheet.tsx),
// and nothing fades.
import { useEffect, useReducer, useState } from "react";
import { AccessibilityInfo, Animated, Platform } from "react-native";

import { time } from "./theme";

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (live) setReduce(on);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

// How one page gives way to another: as the phone does it. An iPhone's own movement heeds the
// setting by itself; Android's pages go on sliding with its animations removed, which its own
// apps' do not.
export const usePageMove = (): "none" | "default" =>
  useReduceMotion() && Platform.OS === "android" ? "none" : "default";

// Something that fades is drawn a moment longer than it is wanted: `closing`, until its fade
// is over (`gone`). Opened again while it closes, it is simply open, and the end of the fade
// it left behind changes nothing.
export type Presence = "closed" | "open" | "closing";
export function presence(was: Presence, event: "open" | "close" | "gone"): Presence {
  if (event === "open") return "open";
  if (event === "close") return was === "closed" ? "closed" : "closing";
  return was === "closing" ? "closed" : was;
}

// Fades in place, from where it stands when it is turned round. Under Reduce Motion it is
// there, or not, at once.
export function useFade(shown: boolean): { is: Presence; opacity: Animated.Value } {
  const still = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(0));
  const [was, step] = useReducer(presence, "closed");
  useEffect(() => {
    step(shown ? "open" : "close");
    const fade = Animated.timing(opacity, {
      toValue: shown ? 1 : 0,
      duration: still ? 0 : shown ? time.in : time.out,
      useNativeDriver: true,
    });
    fade.start(({ finished }) => {
      if (finished && !shown) step("gone");
    });
    return () => fade.stop();
  }, [shown, still, opacity]);
  // Read with what is wanted, so what leaves is leaving from the very render that says so.
  return { is: presence(was, shown ? "open" : "close"), opacity };
}
