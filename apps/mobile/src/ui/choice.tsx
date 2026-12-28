// The shift forms' pieces, shared by Crew and Schedule: one of a few as a radio button
// reads, a time of day stepped by quarter hours, and a tone's pill.
import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { announce } from "../feedback";
import { wallTime } from "../format";
import { useLayout } from "../layout";
import { stepTime } from "../sync/crew";
import { border, color, grows, icon, size, space } from "../theme";
import { text } from "./controls";
import { Press } from "./press";
import { Text } from "./text";

// The mark of one of a few, chosen or not. It grows with the words beside it, as far as they
// do, so it is never higher than their first line.
export function ChoiceMark({ chosen }: { chosen: boolean }) {
  return (
    <Ionicons
      name={chosen ? "radio-button-on" : "radio-button-off"}
      size={icon.row}
      color={chosen ? color.action : color.controlBorder}
      allowFontScaling
      maxFontSizeMultiplier={grows.body}
    />
  );
}

// One of a few: a row that is chosen or not, as a radio button reads.
export function Choice({
  label,
  chosen,
  testID,
  onPress,
}: {
  label: string;
  chosen: boolean;
  testID: string;
  onPress: () => void;
}) {
  return (
    <Press
      testID={testID}
      accessibilityRole="radio"
      // The label alone: the icon is a glyph, and would be read out as one.
      accessibilityLabel={label}
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={[styles.choice, chosen && styles.chosen]}
    >
      <ChoiceMark chosen={chosen} />
      <Text style={[text.body, styles.fill]}>{label}</Text>
    </Press>
  );
}

// A time of day moved a quarter hour at a tap: no keyboard, and nothing to mistype with
// paint on a thumb. The time a step lands on is spoken, so a screen reader hears it move. At
// the largest text the time has the whole width, its two buttons under it: between them
// "10:00 a. m." lost its last mark to a second line.
export function TimeStepper({
  label,
  value,
  language,
  testID,
  earlier,
  later,
  onChange,
}: {
  label: string;
  value: string;
  language: string;
  testID: string;
  earlier: string;
  later: string;
  onChange: (next: string) => void;
}) {
  const huge = useLayout().text === "huge";
  const step = (quarters: number) => {
    const next = stepTime(value, quarters);
    onChange(next);
    announce(`${label}: ${wallTime(next, language)}`);
  };
  const time = (
    <Text
      testID={testID}
      style={[text.heading, styles.time, !huge && styles.fill]}
      accessibilityLabel={`${label}: ${wallTime(value, language)}`}
    >
      {wallTime(value, language)}
    </Text>
  );
  return (
    <View style={styles.stepper}>
      <Text style={text.label}>{label}</Text>
      {huge && time}
      <View style={styles.stepperRow}>
        <Press
          testID={`${testID}-earlier`}
          accessibilityRole="button"
          accessibilityLabel={earlier}
          onPress={() => step(-1)}
          style={[styles.step, huge && styles.fill]}
        >
          <Ionicons name="remove" size={icon.control} color={color.ink} />
        </Press>
        {!huge && time}
        <Press
          testID={`${testID}-later`}
          accessibilityRole="button"
          accessibilityLabel={later}
          onPress={() => step(1)}
          style={[styles.step, huge && styles.fill]}
        >
          <Ionicons name="add" size={icon.control} color={color.ink} />
        </Press>
      </View>
    </View>
  );
}

// A status in its tone: an icon and a word, never colour alone.
export function Pill({
  ink,
  tint,
  name,
  label,
  testID,
}: {
  ink: string;
  tint: string;
  name: keyof typeof Ionicons.glyphMap;
  label: string;
  testID: string;
}) {
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: tint }]}>
      <Ionicons
        name={name}
        size={icon.status}
        color={ink}
        allowFontScaling
        maxFontSizeMultiplier={grows.mark}
      />
      <Text style={[text.secondary, styles.pillText, { color: ink }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.target,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  chosen: { borderColor: color.action, backgroundColor: color.actionTint },
  stepper: { gap: space[1] },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  step: {
    width: size.primary,
    height: size.target,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  time: { textAlign: "center", fontVariant: ["tabular-nums"] },
  // A pill never runs past the screen: at the largest text its words wrap inside it.
  pill: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: size.radiusPill,
  },
  pillText: { fontWeight: "600", flexShrink: 1 },
});
