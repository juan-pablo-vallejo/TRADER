// The phone app's controls: a primary button 56 pt tall and full width, one a screen; a
// secondary one 48 pt. A label too long for one line, as Spanish often is, takes a second and
// the button grows with it: it is never cut short. Every control carries a `testID`: a Maestro
// flow selects by it, never by text, which is in two languages.
import { ScrollView, StyleSheet, type TextStyle, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ComponentProps, ReactNode } from "react";

import { useLayout } from "../layout";
import { border, color, size, space, type } from "../theme";
import { BandFrame, useBandFrame } from "./band-frame";
import { Press } from "./press";
import { Text } from "./text";

export function Button({
  label,
  testID,
  onPress,
  disabled = false,
  kind = "primary",
  mark,
  spoken,
  tall = false,
  close = false,
  whole = false,
}: {
  label: string;
  testID: string;
  onPress: () => void;
  disabled?: boolean;
  // `primary`: an action, in D'Sierra's red.
  // `text`: underlined words with no edge, for what is seldom done and never the next step.
  kind?: "primary" | "secondary" | "text";
  // A mark drawn before the words, a vendor's own where its rules ask for one.
  mark?: ReactNode;
  // What a screen reader says, where the words shown are not the whole of it.
  spoken?: string;
  // A secondary button as tall as the main one it stands beside or over, and closer about
  // its words.
  tall?: boolean;
  // Closer about its words, where two stand side by side on a page.
  close?: boolean;
  // Its words hold an address, which takes the lines it needs.
  whole?: boolean;
}) {
  const primary = kind === "primary";
  const words = kind === "text";
  const layout = useLayout();
  // At a large text size a mark sits above the words, which then have the button's width.
  const markAbove = mark !== undefined && layout.text !== "default";
  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : words ? styles.words : styles.secondary,
        tall && styles.tall,
        close && styles.closer,
        pressed &&
          !disabled &&
          (primary ? styles.primaryPressed : styles.secondaryPressed),
        disabled && !words && (primary ? styles.disabled : styles.secondaryDisabled),
        mark !== undefined && !markAbove && styles.withMark,
        markAbove && styles.markAbove,
      ]}
    >
      {mark}
      <Text
        // Beside a mark the words have less width: never cut short, they take a third line.
        // At a larger text no count is kept: the button grows with its words.
        numberOfLines={
          whole || layout.text !== "default" ? undefined : mark === undefined ? 2 : 3
        }
        style={[
          styles.buttonLabel,
          mark !== undefined && !markAbove && styles.labelBesideMark,
          words && styles.underlined,
          {
            color: primary
              ? color.onPrimary
              : disabled
                ? color.muted
                : words
                  ? color.action
                  : color.ink,
          },
        ]}
      >
        {label}
      </Text>
    </Press>
  );
}

// One of two, as one control: its two halves joined in one frame, the chosen one filled; at
// the largest text one above the other, so a word is never broken inside itself. A radio
// group, each half's selected state said. The frame would cut a ring around a half, so the
// ring stands within it.
export function Pair({
  sides,
}: {
  sides: readonly {
    testID: string;
    label: string;
    selected: boolean;
    onPress: () => void;
  }[];
}) {
  const huge = useLayout().text === "huge";
  const ends = huge ? [styles.top, styles.bottom] : [styles.left, styles.right];
  return (
    <View accessibilityRole="radiogroup" style={[styles.pair, !huge && styles.abreast]}>
      {sides.map(({ testID, label, selected, onPress }, i) => (
        <Press
          key={testID}
          testID={testID}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
          ring={selected ? "withinWhite" : "within"}
          onPress={onPress}
          style={({ pressed }) => [
            styles.half,
            !huge && styles.even,
            ends[i],
            selected && styles.chosen,
            pressed && (selected ? styles.chosenPressed : styles.secondaryPressed),
          ]}
        >
          <Text style={[styles.buttonLabel, selected ? styles.onChosen : styles.onHalf]}>
            {label}
          </Text>
        </Press>
      ))}
    </View>
  );
}

// A label and what it names, closer to each other than to the next group.
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.labelled}>
      <Text style={text.label}>{label}</Text>
      <View style={styles.stack}>{children}</View>
    </View>
  );
}

// A part of a page under its heading, which a screen reader can go to: a group inside the
// page by the label, a part of the page's own by the heading.
export function Part({
  title,
  rank = "label",
  children,
}: {
  title: string;
  rank?: "label" | "heading";
  children: ReactNode;
}) {
  return (
    <View style={styles.stack}>
      <Text style={text[rank]} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function Screen({
  children,
  testID,
  band,
  foot,
  alone,
  tall,
}: {
  children: ReactNode;
  testID: string;
  // A navy head (ui/band.tsx) that runs up under the clock, over the page (ui/band-frame.tsx).
  band?: ReactNode;
  // Under a band: what stands still at the page's foot (ui/foot.tsx), the screen's buttons.
  // Not on a page with a field: the keyboard would cover it.
  foot?: ReactNode;
  // No tabs under the page.
  alone?: boolean;
  // The band takes the height the page's words leave, up to this much (ui/disclosure.tsx).
  tall?: number;
}) {
  if (band === undefined) {
    return (
      // Inside the safe area: nothing of a screen sits under the clock or the home bar.
      <SafeAreaView
        testID={testID}
        style={styles.screen}
        edges={["top", "left", "right"]}
      >
        {/* Dark on the pale page: a band (ui/band.tsx) leaves the bar's words white. */}
        <StatusBar style="dark" />
        {children}
      </SafeAreaView>
    );
  }
  return (
    <BandFrame testID={testID} band={band} foot={foot} alone={alone} tall={tall}>
      {children}
    </BandFrame>
  );
}

// The page under a band, which begins behind it (ui/band-frame.tsx). It scrolls, and its
// margins with it: outside them the sides of a card's lift and of a focus ring (ui/press.tsx)
// would be cut.
export function Page({
  children,
  ...props
}: Omit<
  ComponentProps<typeof ScrollView>,
  "contentContainerStyle" | "style" | "onScroll" | "onLayout" | "onContentSizeChange"
>) {
  const { over, low, handlers } = useBandFrame();
  return (
    <ScrollView
      {...props}
      {...handlers}
      style={low && styles.low}
      scrollIndicatorInsets={{ top: over }}
      contentContainerStyle={[styles.page, { paddingTop: space[4] + over }]}
    >
      {children}
    </ScrollView>
  );
}

export const text = StyleSheet.create({
  title: { ...(type.title as TextStyle), color: color.ink },
  heading: { ...(type.heading as TextStyle), color: color.ink },
  body: { ...(type.body as TextStyle), color: color.ink },
  bodyStrong: { ...(type.bodyStrong as TextStyle), color: color.ink },
  secondary: { ...(type.secondary as TextStyle), color: color.inkSecondary },
  label: { ...(type.label as TextStyle), color: color.brandNavy },
  // A sentence that asks to be read (ui/notice.tsx).
  said: { ...(type.secondary as TextStyle), color: color.ink },
});

const CORNER = size.radiusPrimary - border.hairline;

const styles = StyleSheet.create({
  // The page is their navy's palest tint, under a navy band where a screen has one.
  screen: {
    flex: 1,
    backgroundColor: color.brandNavyTint,
    padding: space[4],
    gap: space[4],
  },
  page: { padding: space[4], paddingBottom: space[6], gap: space[4] },
  low: { flexGrow: 0 },
  button: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
    paddingHorizontal: space[4],
    paddingVertical: space[2],
  },
  primary: { minHeight: size.primary, backgroundColor: color.primary },
  primaryPressed: { backgroundColor: color.primaryPressed },
  secondaryPressed: { backgroundColor: color.actionTint },
  secondary: {
    minHeight: size.target,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  words: { alignSelf: "flex-start", minHeight: size.target, paddingHorizontal: 0 },
  underlined: { textAlign: "left", textDecorationLine: "underline" },
  tall: { flexGrow: 1, minHeight: size.primary, paddingHorizontal: space[3] },
  closer: { paddingHorizontal: space[3] },
  disabled: { backgroundColor: color.muted },
  // A secondary button that cannot be pressed: a grey hairline in place of the navy edge,
  // and muted words (4.8:1 on white), so it does not read as ready.
  secondaryDisabled: { borderColor: color.border },
  buttonLabel: { ...(type.bodyStrong as TextStyle), textAlign: "center" },
  withMark: { flexDirection: "row", gap: space[3] },
  markAbove: { gap: space[2] },
  // Beside a mark the words give way, wrapping, so the mark keeps its place instead of
  // being pushed against the edge.
  labelBesideMark: { flexShrink: 1 },
  pair: {
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
  },
  abreast: { flexDirection: "row" },
  half: { alignItems: "center", justifyContent: "center", padding: space[2] },
  even: { flex: 1 },
  // A half's outer corners follow the frame's inner edge.
  left: { borderTopLeftRadius: CORNER, borderBottomLeftRadius: CORNER },
  right: { borderTopRightRadius: CORNER, borderBottomRightRadius: CORNER },
  top: { borderTopLeftRadius: CORNER, borderTopRightRadius: CORNER },
  bottom: { borderBottomLeftRadius: CORNER, borderBottomRightRadius: CORNER },
  chosen: { backgroundColor: color.action },
  chosenPressed: { backgroundColor: color.actionPressed },
  onChosen: { color: color.onAction },
  onHalf: { color: color.ink },
  stack: { gap: space[2] },
  labelled: { gap: space[1] },
});
