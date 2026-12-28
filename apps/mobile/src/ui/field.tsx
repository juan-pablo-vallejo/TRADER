// The app's one text field: in the app's own font (fonts.ts), never the phone's, and spoken
// in the app's language. Screens take it, not React Native's TextInput; a test holds them
// to it (test/styles.test.ts). It grows with the phone's text size as body text does
// (theme.ts, grows): further, a long address breaks inside itself. While it is typed in, the
// frame it stands in wears the ring of a control in use (ui/press.tsx).
import { type ComponentProps, type ReactNode, useState } from "react";
import {
  type StyleProp,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";

import { fontFile } from "../fonts";
import { breakable } from "../format";
import { useSpeech } from "../i18n";
import { useLayout } from "../layout";
import { grows, size } from "../theme";
import { text } from "./controls";
import { around } from "./press";
import { Text } from "./text";

export function Field({
  style,
  lead,
  frame,
  onFocus,
  onBlur,
  ...props
}: ComponentProps<typeof TextInput> & {
  // Fixed before what is typed, and no part of it: the frame then has the field's edge.
  lead?: ReactNode;
  // The field's place among its neighbours, and what of its look the frame has.
  frame?: StyleProp<ViewStyle>;
}) {
  const speech = useSpeech();
  const [focused, setFocused] = useState(false);
  return (
    <View collapsable={false} style={[styles.frame, frame, focused && around]}>
      {lead}
      <TextInput
        accessibilityLanguage={speech}
        maxFontSizeMultiplier={grows.body}
        {...props}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[style, styles.font, lead === undefined && styles.whole]}
      />
    </View>
  );
}

// An address, whole, under the field that cuts it: a small phone's, or in a large text. A
// screen reader has it from the field. `points`: the size of the field's letters.
export function Whole({ typed, points }: { typed: string; points?: number }) {
  if (useLayout().wholeInField(typed, points)) return null;
  return (
    <Text
      style={text.secondary}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {breakable(typed)}
    </Text>
  );
}

const styles = StyleSheet.create({
  // It wears the ring, never the field. Android draws a field's own ring in its background,
  // with the margins and the underline of the phone's own field: one that came with the focus
  // would bring those margins back, and move what is typed to the edge; one that was there
  // before is hidden with the underline. A view of its own from the start (`collapsable`):
  // one made for the ring alone would take the field out of its place, and its focus with it.
  frame: { borderRadius: size.radiusCard },
  // As high as the frame, which a row stretches to its neighbour's height.
  whole: { flexGrow: 1 },
  font: { fontFamily: fontFile("400") },
});
