// One sentence that asks to be read, led by its mark. What was refused or did not go
// through: the exclamation, and the first words where they stand apart from the reason, in
// the problem ink; the sentence itself in ink. `flag`: nothing failed, or nothing is known
// to have, and the person can set it right; its mark is the amber flag of all that asks for
// a look. How it is spoken is its screen's to say.
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";

import { color, grows, icon, space } from "../theme";
import { text } from "./controls";
import { Text } from "./text";

export function Notice({
  first,
  flag = false,
  children,
  ...spoken
}: Pick<
  ComponentProps<typeof Text>,
  "testID" | "accessibilityRole" | "accessibilityLiveRegion"
> & {
  first?: string;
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
        {first !== undefined && <Text style={styles.first}>{`${first} `}</Text>}
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  words: { flex: 1 },
  first: { color: color.problemInk },
});
