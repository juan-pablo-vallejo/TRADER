// How old the answer on a screen is, and Check now: one button, heard as one, which asks
// again. While the answer is read Checking… stands in Check now's place and the age stays,
// true still; before the first answer the age's place is held, empty, or the whole line's
// where the screen's chip says Checking… itself. So neither a read nor its answer moves
// anything around it.
import { useEffect, useState } from "react";
import { type StyleProp, StyleSheet, type TextStyle, View } from "react-native";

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
  awaited = false,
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
  // The first answer is awaited, and the chip says so: the line that will come with it is held
  // in its place, neither seen nor heard, and takes no press.
  awaited?: boolean;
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
  const old = awaited
    ? t.week.updated(t.age.justNow)
    : at === null
      ? (never ?? null)
      : t.week.updated(age(now - at, t.age));
  const asking = !awaited && (reading || old === null);
  const act = asking ? t.sync.checking : t.sync.check;
  // In two lines it breaks after its first word, always, so its height is one whatever the
  // age (layout.ts, ageLines).
  const broken = band && ageLines === 2;
  const target = [
    styles.target,
    band ? styles.end : ageLines > 0 && styles.line,
    band && !broken && styles.within,
  ];
  // The words, and round them the ground of a press: there while the finger is down, and gone
  // as soon as the answer is asked for. Its view stays the same one either way, so the finger
  // never loses what it is on.
  const words = (down: boolean) => (
    <View
      collapsable={false}
      style={[
        styles.words,
        band ? styles.right : ageLines === 0 ? styles.stacked : styles.row,
        down && !asking && (band ? styles.pressedOnNavy : styles.pressed),
      ]}
    >
      <Text
        testID={awaited ? undefined : `${name}-age`}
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
    </View>
  );
  if (awaited)
    return (
      <View aria-hidden style={[target, styles.unseen]}>
        {words(false)}
      </View>
    );
  return (
    <Press
      testID={`${name}-refresh`}
      accessibilityRole="button"
      accessibilityLabel={old === null ? act : `${old} ${act}`}
      disabled={asking}
      onPress={onRefresh}
      ring={band ? "white" : "navy"}
      style={() => target}
    >
      {({ pressed }) => words(pressed)}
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
  target: { marginHorizontal: -space[2], borderRadius: size.radiusCard },
  // As wide as the title leaves it, so its size is one whatever it says; the words and their
  // ground stand at its end.
  end: { flex: 1, alignItems: "flex-end" },
  // An age that does not fit its one line takes a second out of the band's own margins.
  within: { marginVertical: -space[2] },
  line: { marginVertical: -space[3] },
  unseen: { opacity: 0 },
  words: {
    minHeight: size.target,
    justifyContent: "center",
    paddingHorizontal: space[2],
    borderRadius: size.radiusCard,
  },
  right: { alignItems: "flex-end" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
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
