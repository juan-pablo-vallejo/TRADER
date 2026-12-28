// The forms' pieces, shared by Crew, Schedule and an invoice's payment: one of a few as a
// radio button reads, several of them in one or two columns, a choice made that opens its list
// again, a value stepped between two arrows, a time of day by quarter hours, and a tone's pill.
import {
  Children,
  type ComponentProps,
  isValidElement,
  type ReactNode,
  useState,
} from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { announce } from "../feedback";
import { parted, wallTime } from "../format";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { stepTime } from "../sync/crew";
import { border, color, grows, icon, size, space } from "../theme";
import { text } from "./controls";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Row } from "./rows";
import { Text } from "./text";

// The mark of one of a few, chosen or not. It grows with the words beside it, as far as they
// do, so it is never higher than their first line.
export function ChoiceMark({ chosen }: { chosen: boolean }) {
  return (
    <Icon
      name={chosen ? "radio-button-on" : "radio-button-off"}
      size={icon.row}
      color={chosen ? color.action : color.controlBorder}
      most={grows.body}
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

// A group of `Choice`s, one under the other. `two`: names, short enough for two columns, read
// across; where they have no room there (layout.ts) each has the whole width.
export function Choices({
  two = false,
  children,
}: {
  two?: boolean;
  children: ReactNode;
}) {
  const layout = useLayout();
  const each = Children.toArray(children);
  const paired = two && layout.paired;
  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {paired
        ? each.map(
            (left, i) =>
              i % 2 === 0 && (
                <View key={isValidElement(left) ? left.key : i} style={styles.pair}>
                  <View style={styles.fill}>{left}</View>
                  <View style={styles.fill}>{each[i + 1]}</View>
                </View>
              ),
          )
        : each}
    </View>
  );
}

// A choice already made, a row of a card: what it is of, what is chosen, and Change, which
// opens its list under the row. The row stays where it was pressed, and so does the list once
// something in it is chosen: nothing moves under the finger. Pressed again, it closes.
export function PickRow({
  testID,
  label,
  value,
  note,
  children,
}: {
  testID: string;
  label: string;
  value: string;
  // Under the row, open or not.
  note?: ReactNode;
  // Its `Choices`.
  children: ReactNode;
}) {
  const { t } = useStrings();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Row
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}. ${t.crew.form.change}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
      >
        <View style={styles.fill}>
          <Text style={text.secondary}>{label}</Text>
          <Text style={text.bodyStrong}>{value}</Text>
        </View>
        {!open && <Text style={[text.label, styles.change]}>{t.crew.form.change}</Text>}
      </Row>
      {(open || Boolean(note)) && (
        <View style={styles.opened}>
          {note}
          {open && children}
        </View>
      )}
    </View>
  );
}

// A value moved between its two arrows, in one edge; at the largest text the value stands over
// them. `first`, `last`: there is none before it, or after it, and that arrow is greyed.
export function Stepper({
  testID,
  label,
  shown,
  style,
  earlier,
  later,
  first = false,
  last = false,
  onStep,
}: {
  testID: string;
  label: string;
  shown: string;
  style: ComponentProps<typeof Text>["style"];
  earlier: string;
  later: string;
  first?: boolean;
  last?: boolean;
  onStep: (by: -1 | 1) => void;
}) {
  const huge = useLayout().text === "huge";
  const value = (
    <Text
      testID={testID}
      style={[style, styles.shown, !huge && styles.fill]}
      {...parted(shown, huge)}
      accessibilityLabel={`${label}: ${shown}`}
    />
  );
  const arrow = (which: "earlier" | "later", spoken: string, off: boolean) => (
    <Press
      testID={`${testID}-${which}`}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: off }}
      disabled={off}
      ring="inside"
      onPress={() => onStep(which === "later" ? 1 : -1)}
      style={[styles.step, huge && styles.fill]}
    >
      <Icon
        name={which === "later" ? "add" : "remove"}
        size={icon.control}
        color={off ? color.muted : color.ink}
      />
    </Press>
  );
  return (
    <>
      {huge && value}
      <View style={styles.box}>
        {arrow("earlier", earlier, first)}
        {!huge && value}
        {arrow("later", later, last)}
      </View>
    </>
  );
}

// A time of day moved a quarter hour at a tap: no keyboard, and nothing to mistype with
// paint on a thumb. `kept`: what the form takes of a step, no more than its other time allows;
// a side with no step left is greyed. The time the form took is spoken, so a screen reader hears
// it move, and after it what moved with it (`onChange`'s answer). Its word stands before it, and over it on a phone of 360 points or less or at a large text. At
// the largest text the time has the whole width, its two buttons under it: between them
// "10:00 a. m." lost its last mark to a second line.
export function TimeStepper({
  label,
  value,
  language,
  testID,
  earlier,
  later,
  kept = (next) => next,
  onChange,
}: {
  label: string;
  value: string;
  language: string;
  testID: string;
  earlier: string;
  later: string;
  kept?: (next: string) => string;
  onChange: (next: string) => string | undefined | void;
}) {
  const beside = useLayout().paired;
  const step = (by: -1 | 1) => kept(stepTime(value, by));
  const grown = Math.max(1, useWindowDimensions().fontScale);
  return (
    <View style={beside ? styles.beside : styles.stepper}>
      <Text style={[text.label, beside && { width: size.stepLabel * grown }]}>
        {label}
      </Text>
      <View style={beside ? styles.fill : styles.stepper}>
        <Stepper
          testID={testID}
          label={label}
          shown={wallTime(value, language)}
          style={styles.time}
          earlier={earlier}
          later={later}
          first={step(-1) === value}
          last={step(1) === value}
          onStep={(by) => {
            const next = step(by);
            const also = onChange(next);
            announce(
              [`${label}: ${wallTime(next, language)}`, also].filter(Boolean).join(". "),
            );
          }}
        />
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
  name: IconName;
  label: string;
  testID: string;
}) {
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: tint }]}>
      <Icon name={name} size={icon.status} color={ink} />
      <Text style={[text.secondary, styles.pillText, { color: ink }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // As high as the one beside it, its words in the middle; and less room after them than
  // before its mark, so that a name of eleven letters is whole in a small phone's half.
  choice: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.target,
    paddingLeft: space[3],
    paddingRight: space[2],
    paddingVertical: space[2],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  chosen: { borderColor: color.action, backgroundColor: color.actionTint },
  choices: { gap: space[2] },
  pair: { flexDirection: "row", gap: space[2] },
  change: { color: color.action, textDecorationLine: "underline" },
  opened: { gap: space[2], paddingHorizontal: space[4], paddingBottom: space[3] },
  stepper: { gap: space[1] },
  beside: { flexDirection: "row", alignItems: "center", gap: space[3] },
  // One edge around the value and its two arrows.
  box: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  step: {
    width: size.primary,
    height: size.target,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
  },
  shown: { textAlign: "center" },
  time: { ...text.heading, fontVariant: ["tabular-nums"] },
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
