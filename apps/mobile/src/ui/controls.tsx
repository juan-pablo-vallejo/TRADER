// The phone app's controls: a primary button 56 pt tall and full
// width, one a screen; a secondary one 48 pt. A label too long for one line, as Spanish
// often is, takes a second and the button grows with it: it is never cut short. Every control carries a `testID`: a
// Maestro flow selects by it, never by text, which is in two languages.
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
  selected,
  mark,
  spoken,
  tall = false,
  whole = false,
}: {
  label: string;
  testID: string;
  onPress: () => void;
  disabled?: boolean;
  // `primary`: an action, in D'Sierra's red; the chosen side of a pair is their navy.
  // `brand`: the sign-in screen's button, the same red. `text`: underlined words with no
  // edge, for what is seldom done and never the next step.
  kind?: "primary" | "secondary" | "brand" | "text";
  // One side of a pair: read as a radio button, selected or not, inside a `Pair`.
  selected?: boolean;
  // A mark drawn before the words, a vendor's own where its rules ask for one.
  mark?: ReactNode;
  // What a screen reader says, where the words shown are not the whole of it.
  spoken?: string;
  // A secondary button as tall as the main one it stands beside or over, and closer about
  // its words.
  tall?: boolean;
  // Its words hold an address, which takes the lines it needs.
  whole?: boolean;
}) {
  const primary = kind === "primary" || kind === "brand";
  const words = kind === "text";
  // A primary button that is one side of a pair says what is chosen: navy, not the red of
  // an action.
  const chosen = primary && selected === true;
  const layout = useLayout();
  // At a large text size a mark sits above the words, which then have the button's width.
  const markAbove = mark !== undefined && layout.text !== "default";
  return (
    <Press
      testID={testID}
      accessibilityRole={selected === undefined ? "button" : "radio"}
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled, ...(selected !== undefined && { selected }) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : words ? styles.words : styles.secondary,
        tall && styles.tall,
        chosen && styles.chosen,
        pressed &&
          !disabled &&
          (chosen
            ? styles.chosenPressed
            : primary
              ? styles.primaryPressed
              : styles.secondaryPressed),
        disabled && !words && (primary ? styles.disabled : styles.secondaryDisabled),
        mark !== undefined && !markAbove && styles.withMark,
        markAbove && styles.markAbove,
      ]}
    >
      {mark}
      <Text
        // Beside a mark the words have less width: never cut short, they take a third line.
        // At the largest text sizes no count is kept: the button grows with its words.
        numberOfLines={
          whole || layout.text === "huge" ? undefined : mark === undefined ? 2 : 3
        }
        style={[
          styles.buttonLabel,
          mark !== undefined && !markAbove && styles.labelBesideMark,
          words && styles.underlined,
          {
            color: chosen
              ? color.onAction
              : primary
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

// Two buttons side by side; at the largest text one above the other, so a word is never
// broken inside itself. A choice between them is a radio group, each side's selected state
// said, as Crew's view switch is; two actions (`choice={false}`) are a plain row.
export function Pair({
  children,
  choice = true,
}: {
  children: ReactNode;
  choice?: boolean;
}) {
  const huge = useLayout().text === "huge";
  return (
    <View
      accessibilityRole={choice ? "radiogroup" : undefined}
      style={huge ? styles.stack : styles.pair}
    >
      {children}
    </View>
  );
}

// One side of a pair: half the row, or the whole width when the pair stacks.
export function Side({ children }: { children: ReactNode }) {
  const huge = useLayout().text === "huge";
  return <View style={huge ? undefined : styles.side}>{children}</View>;
}

// A label and what it names, closer to each other than to the next group.
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.labelled}>
      <Text style={text.label}>{label}</Text>
      <View style={styles.field}>{children}</View>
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
    <View style={styles.part}>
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
  tall,
}: {
  children: ReactNode;
  testID: string;
  // A navy head (ui/band.tsx) that runs up under the clock, over the page (ui/band-frame.tsx).
  band?: ReactNode;
  // Under a band: what stands still at the page's foot (ui/foot.tsx), the screen's buttons.
  // Not on a page with a field: the keyboard would cover it.
  foot?: ReactNode;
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
    <BandFrame testID={testID} band={band} foot={foot} tall={tall}>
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
  // The chosen side of a pair: the pair's own height, so its two sides line up.
  chosen: { minHeight: size.target, backgroundColor: color.action },
  chosenPressed: { backgroundColor: color.actionPressed },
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
  pair: { flexDirection: "row", gap: space[2] },
  stack: { gap: space[2] },
  side: { flex: 1 },
  labelled: { gap: space[1] },
  field: { gap: space[2] },
  part: { gap: space[2] },
});
