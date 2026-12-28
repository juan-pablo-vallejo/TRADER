// The app's one Pressable: spoken in the app's language, never under the 48-point target
// (theme.ts), whatever the screen draws inside it, and showing a press and the focus. While
// a finger is on it, it takes their navy's lightest tint, as a pressed secondary button
// does, unless its style is a function and answers the press itself. Reached by a keyboard,
// a switch or Android's focus, it wears a ring, so the focus never rests on the system's
// square highlight alone: navy, around its corners, as wide as the gap between the two;
// white on the navy band; inside its own edge in a card, whose corners would cut it, and in a
// band no higher than the control; further in where two controls share one frame. Every control is one, the app's buttons
// too; a test holds them to it (test/styles.test.ts).
import { type ComponentProps, useState } from "react";
import { Pressable, type PressableStateCallbackType, StyleSheet } from "react-native";

import { useSpeech } from "../i18n";
import { border, color, size } from "../theme";

type Props = Omit<ComponentProps<typeof Pressable>, "onFocus" | "onBlur"> & {
  ring?: keyof typeof RING;
};

export function Press({ style, ring = "navy", ...props }: Props) {
  const speech = useSpeech();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityLanguage={speech}
      {...props}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={(state: PressableStateCallbackType) => [
        styles.target,
        typeof style === "function"
          ? style(state)
          : [style, state.pressed && !props.disabled && styles.pressed],
        focused && RING[ring],
      ]}
    />
  );
}

const styles = StyleSheet.create({
  target: { minHeight: size.target, minWidth: size.target },
  pressed: { backgroundColor: color.actionTint },
});

// The ring around a control in use; a field being typed in wears it too (ui/field.tsx).
export const around = {
  outlineWidth: border.focus,
  outlineOffset: border.focus,
  outlineColor: color.controlBorder,
  outlineStyle: "solid",
} as const;
const within = { ...around, outlineOffset: -2 * border.focus } as const;
const RING = StyleSheet.create({
  navy: around,
  white: { ...around, outlineColor: color.onAction },
  insideWhite: {
    ...around,
    outlineOffset: -border.focus,
    outlineColor: color.onAction,
  },
  inside: { ...around, outlineOffset: -border.focus, borderRadius: size.radiusCard },
  within,
  withinWhite: { ...within, outlineColor: color.onAction },
});
