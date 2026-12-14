// The app's one Pressable: spoken in the app's language, never under the 48-point target
// (theme.ts), whatever the screen draws inside it, and showing a press: while a finger is
// on it, it takes their navy's lightest tint, as a pressed secondary button does. Screens
// take it, not React Native's; a test holds them to it (test/styles.test.ts).
import type { ComponentProps } from "react";
import { Pressable, type PressableStateCallbackType, StyleSheet } from "react-native";

import { useSpeech } from "../i18n";
import { color, size } from "../theme";

type Props = ComponentProps<typeof Pressable>;

export function Press({ style, ...props }: Props) {
  const speech = useSpeech();
  return (
    <Pressable
      accessibilityLanguage={speech}
      {...props}
      style={(state: PressableStateCallbackType) => [
        styles.target,
        typeof style === "function" ? style(state) : style,
        state.pressed && !props.disabled && styles.pressed,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  target: { minHeight: size.target, minWidth: size.target },
  pressed: { backgroundColor: color.actionTint },
});
