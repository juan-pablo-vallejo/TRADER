// A control that opens a WhatsApp chat, drawn with WhatsApp's own inline logo (glyph and
// wordmark) from its brand resources, the official file scaled and otherwise unchanged:
// "You may scale the size of WhatsApp Brand Resources", and no logo or portion of one is
// combined with other words (Meta's WhatsApp brand page, read 2026-12-14). So the action's
// own words are never inside the button. Where the sentence over it does not already say
// them, `label` draws a line of ours above it: those words, or shorter ones of its own. The
// button around the logo is ours: white, the control's navy edge, a full target tall. The
// logo grows with the phone's text size as a heading does. A screen reader hears the
// control's words once, on the button.
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";

import { border, color, grows, size, space } from "../theme";
import { text } from "./controls";
import { Press } from "./press";
import { Text } from "./text";

// The logo's own proportions: 1487 by 346.
const HEIGHT = 22;
const RATIO = 1487.13 / 346;
// eslint-disable-next-line @typescript-eslint/no-require-imports -- React Native's way to name a bundled image
const LOGO = require("../../assets/whatsapp-inline-green.png") as number;

export function WhatsAppButton({
  testID,
  spoken,
  label = false,
  onPress,
}: {
  testID: string;
  spoken: string;
  // Words above the button, for a place whose own text does not say what it does: true, the
  // spoken ones; else these, where the place already names the person.
  label?: boolean | string;
  onPress: () => void;
}) {
  const grown = Math.max(1, Math.min(useWindowDimensions().fontScale, grows.heading));
  const height = Math.round(HEIGHT * grown);
  const button = (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      onPress={onPress}
      style={styles.button}
    >
      <Image
        source={LOGO}
        style={{ width: Math.round(height * RATIO), height }}
        resizeMode="contain"
        // There with its button: Android fades in an image read from a file, over 300 ms,
        // unless told not to.
        fadeDuration={0}
      />
    </Press>
  );
  if (label === false) return button;
  return (
    <View style={styles.labelled}>
      <Text
        testID={`${testID}-label`}
        style={text.secondary}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {label === true ? spoken : label}
      </Text>
      {button}
    </View>
  );
}

const styles = StyleSheet.create({
  labelled: { gap: space[2] },
  button: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: size.radiusPrimary,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
});
