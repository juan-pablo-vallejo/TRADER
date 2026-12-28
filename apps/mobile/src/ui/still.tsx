// What stands where an answer will, while a screen awaits its first one: its card with the room
// of its rows, and grey bars in it, still, and only once the wait is long enough to be noticed
// (theme.ts, time). What is known stands from the start: a heading over its still card, the
// band's line under its still figures. No screen reader stops here: the line that says how old
// the answer is, or the chip, says that it is being read.
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { NBSP } from "../format";
import { useLayout } from "../layout";
import { useFade } from "../motion";
import { color, space, stillOnNavy, time } from "../theme";
import { text } from "./controls";
import { Card, Row } from "./rows";
import { Text } from "./text";

// Whether something has been awaited that long.
export function useWaited(awaited: boolean): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!awaited) return undefined;
    const timer = setTimeout(() => setWaited(true), time.wait);
    return () => {
      clearTimeout(timer);
      setWaited(false);
    };
  }, [awaited]);
  return awaited && waited;
}

function Still({
  style,
  children,
}: Pick<ComponentProps<typeof View>, "style" | "children">) {
  const { opacity } = useFade(useWaited(true));
  return (
    <Animated.View
      style={[style, { opacity }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </Animated.View>
  );
}

// Blank lines, as high as words of either size at any text size, and as a badge
// (ui/choice.tsx, Pill).
export const blank = {
  body: <Text style={text.body}>{NBSP}</Text>,
  secondary: <Text style={text.secondary}>{NBSP}</Text>,
  badge: (
    <View style={{ paddingVertical: space[1] }}>
      <Text style={text.secondary}>{NBSP}</Text>
    </View>
  ),
};

// The card that comes, standing with its heading, so that nothing under it moves once it is
// there: `rows` rows, each with the parts it has a space between, and in each part its lines,
// blank or as far as they are known already. They hold their room unseen, and a bar stands
// over each. Not told, it is a person's row (ui/person-row.tsx). `flat`: on a sheet
// (ui/rows.tsx).
export function StillCard({
  flat = false,
  rows = 1,
  parts,
}: {
  flat?: boolean;
  rows?: number;
  parts?: readonly (readonly ReactNode[])[];
}) {
  const { shared, text: size } = useLayout();
  const { opacity } = useFade(useWaited(true));
  const { body, secondary, badge } = blank;
  const person = shared
    ? [body, badge]
    : [...(size === "huge" ? [body] : []), badge, secondary, secondary];
  return (
    <Card
      flat={flat}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: rows }, (_, row) => (
        <Row key={row} style={styles.parts}>
          {(parts ?? [person]).map((lines, part) => (
            <View key={part}>
              {lines.map((line, i) => (
                <View key={i}>
                  <View style={styles.unseen}>{line}</View>
                  <View style={styles.over}>
                    <Animated.View
                      style={[
                        styles.bar,
                        (part + i) % 2 === 0 ? styles.name : styles.job,
                        { opacity },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
          ))}
        </Row>
      ))}
    </Card>
  );
}

// One line of a card whose other rows are known.
export function StillRow({ style }: Pick<ComponentProps<typeof Row>, "style">) {
  return (
    <Row style={[styles.row, style]}>
      <Still>
        <View style={[styles.bar, styles.job]} />
      </Still>
    </Row>
  );
}

// A band's figures, over the line held for them.
const FIGURES = ["29%", "20%", "27%"] as const;
export function StillFigures({ count }: { count: number }) {
  return (
    <Still style={styles.figures}>
      {FIGURES.slice(0, count).map((width) => (
        <View key={width} style={[styles.figure, { width }]} />
      ))}
    </Still>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "column", alignItems: "stretch", gap: 0 },
  parts: { flexDirection: "column", alignItems: "stretch", justifyContent: "center" },
  unseen: { opacity: 0 },
  over: { ...StyleSheet.absoluteFill, justifyContent: "center" },
  bar: { height: space[3], borderRadius: space[1], backgroundColor: color.border },
  name: { width: "45%" },
  job: { width: "65%" },
  figures: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    columnGap: space[4],
  },
  figure: { height: space[4], borderRadius: space[1], backgroundColor: stillOnNavy },
});
