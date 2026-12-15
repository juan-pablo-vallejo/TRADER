// A page said before one of the phone's own prompts (app/location-page.tsx,
// app/arrival-page.tsx): under the navy band, its title in the display face as every screen's
// is, the owner's approved words, one main button that leads to the prompt, and a quiet way
// out. It scrolls, so the button is reached at the phone's largest text.
import { ScrollView, StyleSheet, View } from "react-native";

import { space } from "../theme";
import { Band } from "./band";
import { Button, Screen, text } from "./controls";
import { Text } from "./text";

export function Disclosure({
  testID,
  title,
  body,
  action,
  busy,
  other,
  refused,
}: {
  testID: string;
  title: string;
  body: string;
  action: { label: string; onPress: () => void };
  busy: boolean;
  other: { label: string; onPress: () => void };
  // Said when the phone did not allow what the page asked for.
  refused: string | null;
}) {
  return (
    <Screen testID={testID} band={<Band title={title} />}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text testID={`${testID}-body`} style={text.body}>
          {body}
        </Text>
        <View style={styles.actions}>
          <Button
            testID={`${testID}-continue`}
            label={action.label}
            disabled={busy}
            onPress={action.onPress}
          />
          <Button
            testID={`${testID}-not-now`}
            kind="secondary"
            label={other.label}
            disabled={busy}
            onPress={other.onPress}
          />
        </View>
        {refused !== null && (
          <Text
            testID={`${testID}-refused`}
            style={text.attention}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {refused}
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4], paddingBottom: space[6] },
  actions: { gap: space[3] },
});
