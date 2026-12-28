// The band of a page opened over a list: the way back in it, with the name of what it goes
// back to; the page's own name with its marks at the line's end; and under them its main
// figure. Shut (ui/band-frame.tsx) it is one line, which keeps the way back. At the largest
// text it has the way back and the name alone, and the page shows the rest.
//
// The one place that draws a Back of the app's own: the system's header is hidden over such
// a page (app/(tabs)/invoices/_layout.tsx), and the swipe and Android's key stay the
// system's. Each system's own arrow leads it.
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { Platform, StyleSheet, type TextStyle, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NBSP } from "../format";
import { useLayout } from "../layout";
import { color, icon, size, space, type } from "../theme";
import { useBandFrame } from "./band-frame";
import { Press } from "./press";
import { Text } from "./text";

export function BackBand({
  name,
  back,
  onBack,
  title,
  marks,
  children,
}: {
  // The page's, as its ids begin: `invoice-back`, `invoice-title`.
  name: string;
  back: string;
  onBack: () => void;
  // Null while it is read: its line is held, empty. None where it could not be.
  title?: string | null;
  marks?: ReactNode;
  // The figure (ui/admin-band.tsx, Figures).
  children?: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  const huge = useLayout().text === "huge";
  const { shut } = useBandFrame();
  const heading = title !== undefined && (
    <Text
      testID={`${name}-title`}
      aria-hidden={title === null}
      accessibilityRole="header"
      style={shut ? styles.titleShut : styles.title}
    >
      {title ?? NBSP}
    </Text>
  );
  return (
    // `band`: the sweep knows it stays put while the screen scrolls beneath it.
    <View testID="band" style={[styles.band, { paddingTop: top }, shut && styles.shut]}>
      <StatusBar style="light" />
      <View style={styles.line}>
        <Press
          testID={`${name}-back`}
          accessibilityRole="button"
          accessibilityLabel={back}
          ring="white"
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons
            name={Platform.OS === "ios" ? "chevron-back" : "arrow-back"}
            size={icon.control}
            color={color.onAction}
          />
          {!shut && <Text style={styles.word}>{back}</Text>}
        </Press>
        {shut && heading}
        {shut && children}
      </View>
      {!shut && title !== undefined && (
        <View style={styles.name}>
          {heading}
          {!huge && marks}
        </View>
      )}
      {!shut && !huge && children}
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    paddingHorizontal: space[4],
    paddingBottom: space[4],
    backgroundColor: color.brandNavy,
  },
  shut: { paddingBottom: 0 },
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  // Its arrow stands on the page's margin, its room around it in the margin.
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    marginLeft: -space[2],
    paddingHorizontal: space[2],
    borderRadius: size.radiusCard,
  },
  pressed: { backgroundColor: color.actionPressed },
  word: { ...(type.body as TextStyle), color: color.onAction },
  // The marks go under the name where the two do not fit on a line.
  name: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space[3],
    rowGap: space[1],
    paddingBottom: space[1],
  },
  title: { ...(type.title as TextStyle), color: color.onAction },
  titleShut: { ...(type.heading as TextStyle), color: color.onAction },
});
