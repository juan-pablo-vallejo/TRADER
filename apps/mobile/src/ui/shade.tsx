// The shade behind an open sheet: one layer over the whole app, the status bar and the tabs
// included, which fades in place while the sheet slides over it. It is drawn by the app's
// shell (app/_layout.tsx) and not by the sheet's modal, which moves whole and would carry it
// along; the modal lets it show through.
import { useEffect, useSyncExternalStore } from "react";
import { Animated, StyleSheet } from "react-native";

import { useFade } from "../motion";
import { scrim } from "../theme";

let open = 0;
const heard = new Set<() => void>();
const count = (by: number) => {
  open += by;
  for (const say of heard) say();
};

// A sheet is open until what this returns is called.
export function shade(): () => void {
  count(1);
  return () => count(-1);
}
export const shaded = (): boolean => open > 0;
const listen = (say: () => void) => {
  heard.add(say);
  return () => {
    heard.delete(say);
  };
};

// For a sheet: the shade stands while it is open, and goes with a screen that is left.
export function useShade(visible: boolean): void {
  useEffect(() => (visible ? shade() : undefined), [visible]);
}

export function Shade() {
  const { is, opacity } = useFade(useSyncExternalStore(listen, shaded));
  if (is === "closed") return null;
  // The sheet's modal takes the presses; what is left of a fade holds up nothing under it.
  return <Animated.View pointerEvents="none" style={[styles.shade, { opacity }]} />;
}

const styles = StyleSheet.create({
  shade: { ...StyleSheet.absoluteFill, backgroundColor: scrim },
});
