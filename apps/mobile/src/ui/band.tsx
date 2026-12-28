// A screen's head: D'Sierra's navy, from under the clock down past the title, as Sign in's
// band and their homepage's header are. Two lines: the title, white, in Bodoni Moda, with
// one thing at its right end (the sync chip, or how old an admin's answer is), and under it
// the screen's main fact, as Today's clock or Week's next shift. While the page is scrolled it
// is shut to one (ui/band-frame.tsx): the title, smaller, and the chip, or where there is none
// the fact; a worker's Today keeps the running clock there, in the title's place. A page that
// asks for a permission has a tall one, a sign of what it asks for in its free part and the
// title at its foot.
import { StatusBar } from "expo-status-bar";
import { type ReactNode, useState } from "react";
import { Platform, type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NBSP } from "../format";
import { signSize, useLayout } from "../layout";
import { color, grows, size, space, type } from "../theme";
import { useBandFrame } from "./band-frame";
import { Icon, type IconName } from "./icon";
import { Text } from "./text";

export type Sign = keyof typeof SIGNS;
const SIGNS = {
  face: "scan-outline",
  finger: "finger-print-outline",
  location: "location-outline",
  bell: "notifications-outline",
} as const satisfies Record<string, IconName>;
// The face inside its frame, as a part of the frame's width.
const FACE = 0.48;

// The sign of what a page asks for, in the middle of the band's free part; none where the
// page's words leave it no room. The title says it: no screen reader stops here.
function SignMark({ sign }: { sign: Sign }) {
  const [free, setFree] = useState(0);
  const side = signSize(free);
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => setFree(layout.height)}
      style={styles.sign}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {side !== null && (
        <Icon name={SIGNS[sign]} size={side} color={color.onBrandNavySoft} most={null} />
      )}
      {side !== null && sign === "face" && (
        <View style={styles.face}>
          <Icon
            name="happy-outline"
            size={side * FACE}
            color={color.onBrandNavySoft}
            most={null}
          />
        </View>
      )}
    </View>
  );
}

export function Band({
  title,
  beside,
  shutTo,
  sign,
  children,
}: {
  title: string;
  beside?: ReactNode;
  // What a shut band keeps of Today: how the clock stands, in words after its title that are
  // there whole or not at all; and a clock that runs, in the title's place, naming the page too.
  shutTo?: { words: string; clock?: ReactNode };
  // On a tall band (ui/controls.tsx, Screen's `tall`).
  sign?: Sign;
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
      style={[
        styles.band,
        { paddingTop: shut ? insets.top : top },
        shut && styles.shut,
        sign !== undefined && styles.tall,
      ]}
    >
      <StatusBar style="light" />
      {sign !== undefined && <SignMark sign={sign} />}
      <View style={[styles.row, shut && beside ? styles.one : null]}>
        {(shut && shutTo?.clock) || (
          <Text
            style={[styles.title, shut && styles.titleShut]}
            accessibilityRole="header"
            maxFontSizeMultiplier={grows.display}
          >
            {title}
          </Text>
        )}
        {shut && shutTo !== undefined && (
          <View aria-hidden={shutTo.clock !== undefined} style={styles.whole}>
            {/* As high as the line: words with no room beside it wrap out of sight below. */}
            <View style={styles.high} />
            <Text style={styles.words}>{shutTo.words}</Text>
          </View>
        )}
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
  tall: { flexGrow: 1 },
  sign: { flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  face: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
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
  // With the chip at its end the line is one: the chip's words give way (ui/sync-chip.tsx).
  one: { flexWrap: "nowrap" },
  // Clipped, and its words measured at their full width: none is broken to fit.
  whole: {
    flex: 1,
    height: size.target,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    overflow: "scroll",
  },
  high: { height: size.target },
  words: { ...(type.secondary as TextStyle), color: color.onBrandNavySoft },
  fact: { ...(type.body as TextStyle), color: color.onAction },
  factShut: {
    ...(type.body as TextStyle),
    flex: 1,
    textAlign: "right",
    color: color.onBrandNavySoft,
  },
});
