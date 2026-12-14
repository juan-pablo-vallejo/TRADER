// What stands in for a screen that could not be shown: a link to no screen (app/+not-found),
// or a screen that threw (the ErrorBoundary of app/_layout and app/(tabs)/_layout). It opens
// as every screen does, under the navy head with its heading in the display face; below it
// a short label, one sentence, the way on, and a reference for support: the address asked
// for, or the error's own words. The page scrolls, so at the largest text nothing runs off
// its foot, and it starts under the head, never under the clock.
import { ScrollView, StyleSheet } from "react-native";

import { color, space } from "../theme";
import { Band } from "./band";
import { Button, Screen, text } from "./controls";
import { Text } from "./text";

export function Fallback({
  testID,
  code,
  title,
  body,
  action,
  reference,
}: {
  testID: string;
  code: string;
  title: string;
  body: string;
  action: { label: string; onPress: () => void };
  // Shown after its label, which the caller writes in: "Reference: /crew/x".
  reference: string | null;
}) {
  return (
    <Screen testID={testID} band={<Band title={title} />}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={text.label}>{code}</Text>
        <Text style={text.body}>{body}</Text>
        <Button
          testID={`${testID}-action`}
          label={action.label}
          onPress={action.onPress}
        />
        {reference !== null && (
          <Text style={[text.secondary, styles.reference]} selectable>
            {reference}
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[3], paddingBottom: space[6] },
  reference: {
    marginTop: space[6],
    paddingTop: space[3],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.border,
  },
});
