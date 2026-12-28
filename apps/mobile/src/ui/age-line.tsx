// How old the answer on a screen is, and Check now: one button, heard as one, which asks
// again. While the answer is read Checking… stands in Check now's place and the age stays,
// true still; before the first answer the age's place is held, empty. So neither a read nor
// its answer moves anything around it.
import { useEffect, useState } from "react";
import { type StyleProp, StyleSheet, type TextStyle } from "react-native";

import { age, NBSP } from "../format";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { color, size, space, type } from "../theme";
import { text } from "./controls";
import { Press } from "./press";
import { Text } from "./text";

export function AgeLine({
  name,
  at,
  reading,
  onRefresh,
  never,
  band = false,
}: {
  // The screen's, as its ids begin: `week-age`, `week-refresh`.
  name: string;
  // When the answer shown arrived; null before the first.
  at: number | null;
  reading: boolean;
  onRefresh: () => void;
  // Said in the age's place where a screen can stand with no answer and none being read.
  never?: string;
  // At the right end of a band's title, white on the navy, the age over Check now. Else a
  // line of the page, over its list: side by side, and one over the other where a small
  // phone or a large text leaves no room for both.
  band?: boolean;
}) {
  const { t } = useStrings();
  const { ageLines } = useLayout();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const old = at === null ? (never ?? null) : t.week.updated(age(now - at, t.age));
  const asking = reading || old === null;
  const act = asking ? t.sync.checking : t.sync.check;
  // In two lines it breaks after its first word, always, so its height is one whatever the
  // age (layout.ts, ageLines).
  const broken = band && ageLines === 2;
  return (
    <Press
      testID={`${name}-refresh`}
      accessibilityRole="button"
      accessibilityLabel={old === null ? act : `${old} ${act}`}
      disabled={asking}
      onPress={onRefresh}
      ring={band ? "white" : "navy"}
      style={({ pressed }) => [
        styles.press,
        band ? styles.end : ageLines === 0 ? styles.stacked : styles.line,
        band && !broken && styles.within,
        pressed && (band ? styles.pressedOnNavy : styles.pressed),
      ]}
    >
      <Text
        testID={`${name}-age`}
        aria-hidden={old === null}
        style={[text.secondary, styles.age, band && styles.ageOnNavy]}
      >
        {old === null
          ? broken
            ? `${NBSP}\n${NBSP}`
            : NBSP
          : broken
            ? old.replace(" ", "\n")
            : old}
      </Text>
      <CheckNow asking={asking} style={band && styles.actOnNavy} />
    </Press>
  );
}

// The words that ask again, inside the button that does: the card over a screen that could
// not be read has them too (ui/kept-offline.tsx).
export function CheckNow({
  asking,
  style,
}: {
  asking: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const { t } = useStrings();
  return (
    <Text style={[styles.act, style, !asking && styles.link]}>
      {asking ? t.sync.checking : t.sync.check}
    </Text>
  );
}

const styles = StyleSheet.create({
  // Its room around the words reaches into the margins, so the words keep to them.
  press: {
    justifyContent: "center",
    marginHorizontal: -space[2],
    paddingHorizontal: space[2],
    borderRadius: size.radiusCard,
  },
  // As wide as the title leaves it, so its size is one whatever it says.
  end: { flex: 1, alignItems: "flex-end" },
  // An age that does not fit its one line takes a second out of the band's own margins.
  within: { marginVertical: -space[2] },
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
    marginVertical: -space[3],
  },
  stacked: { alignItems: "flex-start" },
  pressed: { backgroundColor: color.actionTint },
  pressedOnNavy: { backgroundColor: color.actionPressed },
  age: { flexShrink: 1 },
  ageOnNavy: { color: color.onBrandNavySoft, textAlign: "right" },
  act: { ...(type.bodyStrong as TextStyle), color: color.action },
  actOnNavy: {
    ...(type.secondary as TextStyle),
    fontWeight: "600",
    color: color.onAction,
  },
  link: { textDecorationLine: "underline" },
});
