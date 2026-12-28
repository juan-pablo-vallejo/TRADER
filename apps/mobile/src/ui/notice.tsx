// One sentence that asks to be read, in ink, led by its mark. What was refused or did not go
// through: the exclamation, in the problem ink. `flag`: nothing failed, or nothing is known to
// have, and the person can set it right; its mark is the amber flag of all that asks for a
// look. How it is spoken is its screen's to say.
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { color, grows, icon, size, space } from "../theme";
import { text } from "./controls";
import { Text } from "./text";

export function Notice({
  flag = false,
  children,
  ...spoken
}: Pick<
  ComponentProps<typeof Text>,
  "testID" | "accessibilityRole" | "accessibilityLiveRegion"
> & {
  flag?: boolean;
  children: string;
}) {
  return (
    <View style={styles.row}>
      <Ionicons
        name={flag ? "flag" : "alert-circle"}
        size={icon.line}
        color={flag ? color.attentionInk : color.problemInk}
        allowFontScaling
        maxFontSizeMultiplier={grows.mark}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text {...spoken} style={[text.said, styles.words]}>
        {children}
      </Text>
    </View>
  );
}

// The same for a whole page or a part of it, in a box of its own: a clock left open, a
// permission refused, what could not be read from the office. Its words are in the amber
// ink (`noticeText`), beside the mark; `under` has the box's whole width.
export function NoticeBox({
  mark = "flag",
  children,
  under,
  ...props
}: Omit<ComponentProps<typeof View>, "style"> & {
  mark?: ComponentProps<typeof Ionicons>["name"];
  under?: ReactNode;
}) {
  return (
    <View {...props} style={styles.box}>
      <View style={[styles.row, styles.apart]}>
        <Ionicons
          name={mark}
          size={icon.line}
          color={color.attentionInk}
          allowFontScaling
          maxFontSizeMultiplier={grows.mark}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.words}>{children}</View>
      </View>
      {under}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  words: { flex: 1 },
  box: {
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderRadius: size.radiusCard,
    backgroundColor: color.attentionTint,
  },
  apart: { gap: space[3] },
});

export const noticeText = StyleSheet.create({
  words: { ...text.body, color: color.attentionInk },
  strong: { ...text.bodyStrong, color: color.attentionInk },
});
