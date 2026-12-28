// One person on one job, the same row on an admin's Today, Schedule and Crew: the name and
// at the line's end the hours, or since when they are on the clock; under them the job and
// how they stand; and an arrow, as it opens. On a phone of 360 points or less and at a large
// text one stands under the other, the badge beside the name where it fits there: a badge
// never takes a line of its own while it has room on another.
import type { Ionicons } from "@expo/vector-icons";
import type { CrewStatus } from "@trader/api/contract";
import type { ComponentProps, ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useLayout } from "../layout";
import { color, space, type } from "../theme";
import { Pill } from "./choice";
import { text } from "./controls";
import { Chevron, Row } from "./rows";
import { Text } from "./text";

export type Badge = ComponentProps<typeof Pill>;

// A tone and an icon per status: never color alone, the word is always beside them.
const TONE: Record<
  CrewStatus,
  { ink: string; tint: string; name: keyof typeof Ionicons.glyphMap }
> = {
  working: { ink: color.activeInk, tint: color.activeTint, name: "time" },
  // A break: the pause mark and the neutral tone, as a worker's Today draws it.
  break: { ink: color.neutralInk, tint: color.neutralTint, name: "pause-circle" },
  late: { ink: color.attentionInk, tint: color.attentionTint, name: "flag" },
  expected: { ink: color.neutralInk, tint: color.neutralTint, name: "hourglass-outline" },
  done: { ink: color.doneInk, tint: color.doneTint, name: "checkmark-circle-outline" },
};

export const statusBadge = (
  status: CrewStatus,
  words: Record<CrewStatus, string>,
  testID: string,
): Badge => ({ ...TONE[status], label: words[status], testID });

export function PersonRow({
  testID,
  name,
  hours,
  job,
  badges = [],
  onPress,
  children,
}: {
  testID: string;
  name: string;
  // None for a person with no shift.
  hours?: string;
  job: string;
  badges?: readonly Badge[];
  onPress: () => void;
  // Under the row, in its place in the card and outside its press: a button of its own.
  children?: ReactNode;
}) {
  const layout = useLayout();
  const huge = layout.text === "huge";
  const under = layout.narrow || layout.text !== "default";
  const marks = badges.map((badge) => <Pill key={badge.testID} {...badge} />);
  const when = hours !== undefined && (
    <Text style={[text.said, styles.hours]}>{hours}</Text>
  );
  const row = (
    <Row
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[name, job, hours, ...badges.map((b) => b.label)]
        .filter((part) => part !== undefined)
        .join(", ")}
      onPress={onPress}
    >
      <View style={styles.words}>
        <View style={[styles.line, !under && styles.baseline, huge && styles.column]}>
          {/* The name's own id: at the largest text a row can be taller than the screen, and
              a flow taps the name, which is always in view, not the row's middle. */}
          <Text testID={`${testID}-name`} style={text.bodyStrong}>
            {name}
          </Text>
          {under ? marks : when}
        </View>
        {under && when}
        <View
          style={[styles.line, !under && styles.second, marks.length < 2 && styles.one]}
        >
          <Text style={[text.secondary, styles.job]}>{job}</Text>
          {!under && marks}
        </View>
      </View>
      <Chevron />
    </Row>
  );
  if (children === undefined) return row;
  return (
    <View>
      {row}
      <View style={styles.part}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1 },
  // Two facts at the two ends of a line, the second under the first where it does not fit.
  // Two of words stand on one baseline; a badge, taller, on the middle.
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space[3],
  },
  baseline: { alignItems: "baseline" },
  column: { flexDirection: "column", alignItems: "flex-start" },
  // As high with a badge as without one. Beside one badge a long job takes a second line.
  second: { minHeight: type.secondary.lineHeight + space[2] },
  one: { flexWrap: "nowrap" },
  job: { flexShrink: 1 },
  hours: { fontVariant: ["tabular-nums"] },
  part: { paddingHorizontal: space[4], paddingBottom: space[3] },
});
