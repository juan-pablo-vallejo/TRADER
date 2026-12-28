// What stands still at the foot of a page (ui/controls.tsx, Screen) or of a sheet
// (ui/sheet.tsx), under what scrolls: its buttons, the main one lowest or at the right. While
// something is left to scroll a hairline and a short fade over it say so; at the end both go,
// and nothing moves, as the line keeps its place.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { border, color, fade, space } from "../theme";
import { useKeyboardUp } from "./scrolled";

// The room under a foot with nothing of the app's below it: clear of the home bar, which the
// keyboard covers while it is up.
export function useFootRoom(): number {
  const { bottom } = useSafeAreaInsets();
  const typing = useKeyboardUp();
  return typing ? space[4] : Math.max(bottom + space[2], space[4]);
}

export function Foot({
  children,
  below,
  on = "page",
  room = space[4],
}: {
  children: ReactNode;
  // Something is left to scroll under it.
  below: boolean;
  on?: "page" | "sheet";
  room?: number;
}) {
  return (
    // `foot`: the sweep knows it stays put while what is over it scrolls beneath.
    <View
      testID="foot"
      style={[styles.foot, GROUND[on], below && styles.line, { paddingBottom: room }]}
    >
      {below && (
        <View pointerEvents="none" style={[styles.fade, { backgroundImage: fade[on] }]} />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  foot: {
    gap: space[2],
    paddingTop: space[2],
    paddingHorizontal: space[4],
    borderTopWidth: border.hairline,
  },
  line: { borderTopColor: color.border },
  fade: {
    position: "absolute",
    left: 0,
    right: 0,
    top: -(fade.height + border.hairline),
    height: fade.height,
  },
});
const GROUND = StyleSheet.create({
  page: { backgroundColor: color.brandNavyTint, borderTopColor: color.brandNavyTint },
  sheet: { backgroundColor: color.surface, borderTopColor: color.surface },
});
