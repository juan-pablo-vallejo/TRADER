// A screen's head: D'Sierra's navy, from under the clock down past the title, as Sign in's
// band and their homepage's header are. Two lines: the title, white, in Bodoni Moda, with
// one thing at its right end (the sync chip, or how old an admin's answer is), and under it
// the screen's main fact, as Today's clock or Week's next shift. While the page is scrolled it
// is shut to one (ui/band-frame.tsx): the title, smaller, and the chip, or where there is none
// the fact.
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { Platform, type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NBSP } from "../format";
import { useLayout } from "../layout";
import { color, grows, size, space, type } from "../theme";
import { useBandFrame } from "./band-frame";
import { Text } from "./text";

export function Band({
  title,
  beside,
  children,
}: {
  title: string;
  beside?: ReactNode;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // A status bar taller than a plain one has room of its own under its signs: the title's
  // line starts close below it. Under a plain one it keeps a margin.
  const top = insets.top + (insets.top > space[6] ? space[1] : space[3]);
  // At the largest text the band keeps only its title: the screen shows its main fact on
  // the page, where it scrolls, and the band does not fill the screen.
  const huge = useLayout().text === "huge";
  const { shut } = useBandFrame();
  return (
    // `band`: the sweep knows it stays put while the screen scrolls beneath it.
    <View
      testID="band"
      style={[styles.band, { paddingTop: shut ? insets.top : top }, shut && styles.shut]}
    >
      <StatusBar style="light" />
      <View style={styles.row}>
        <Text
          style={[styles.title, shut && styles.titleShut]}
          accessibilityRole="header"
          maxFontSizeMultiplier={grows.display}
        >
          {title}
        </Text>
        {beside || (shut && children)}
      </View>
      {!huge && !shut && children}
    </View>
  );
}

// The fact as one line of words. Not known yet (null), its line is held, empty, so nothing
// under the band moves when it comes. In a shut band it stands at the title's right.
export function Fact({
  children,
  testID = "band-fact",
  style,
}: {
  children: string | null;
  testID?: string;
  style?: StyleProp<TextStyle>;
}) {
  const { shut } = useBandFrame();
  return (
    <Text
      testID={testID}
      aria-hidden={children === null}
      style={[styles.fact, style, shut && styles.factShut]}
    >
      {children ?? NBSP}
    </Text>
  );
}

const styles = StyleSheet.create({
  band: {
    gap: space[2],
    paddingHorizontal: space[4],
    paddingBottom: space[4],
    backgroundColor: color.brandNavy,
  },
  shut: { paddingBottom: 0 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    // A title with nothing at its end stands in the line's middle all the same.
    alignContent: "center",
    justifyContent: "space-between",
    gap: space[2],
    minHeight: size.target,
  },
  title: {
    ...(type.display as TextStyle),
    color: color.onAction,
    flexShrink: 1,
    ...(Platform.OS === "android" && type.displayAndroid),
  },
  titleShut: { fontSize: type.title.fontSize, lineHeight: type.title.lineHeight },
  fact: { ...(type.body as TextStyle), color: color.onAction },
  factShut: {
    ...(type.body as TextStyle),
    flex: 1,
    textAlign: "right",
    color: color.onBrandNavySoft,
  },
});
