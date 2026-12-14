// A control that opens a WhatsApp chat, drawn with WhatsApp's own inline logo (glyph and
// wordmark) from its brand resources, the official file scaled and otherwise unchanged:
// "You may scale the size of WhatsApp Brand Resources", and no logo or portion of one is
// combined with other words (Meta's WhatsApp brand page, read 2026-12-14). So the action's
// own words are never inside the button. Where the sentence over it does not already say
// them, `label` draws them as a line of ours above it. The button around the logo is ours:
// white, the control's navy edge, a full target tall. The logo grows with the phone's text
// size as a heading does. A screen reader hears the control's words once, on the button.
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { useSpeech } from "../i18n";
import { border, color, grows, size, space } from "../theme";
import { text } from "./controls";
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
  // Draw the spoken words above the button: for a place whose own text does not say them.
  label?: boolean;
  onPress: () => void;
}) {
  const speech = useSpeech();
  const grown = Math.max(1, Math.min(useWindowDimensions().fontScale, grows.heading));
  const height = Math.round(HEIGHT * grown);
  const button = (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityLanguage={speech}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Image
        source={LOGO}
        style={{ width: Math.round(height * RATIO), height }}
        resizeMode="contain"
      />
    </Pressable>
  );
  if (!label) return button;
  return (
    <View style={styles.labelled}>
      <Text
        testID={`${testID}-label`}
        style={text.secondary}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {spoken}
      </Text>
      {button}
    </View>
  );
}

const styles = StyleSheet.create({
  labelled: { gap: space[2] },
  button: {
    minHeight: size.target,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
  pressed: { backgroundColor: color.actionTint },
});
