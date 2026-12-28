// What stands in for a screen that could not be shown: a link to no screen (app/+not-found),
// or a screen that threw (the ErrorBoundary of app/_layout and app/(tabs)/_layout). It opens
// as every screen does, under the navy head with its heading in the display face; below it
// a short label, one sentence and a reference for support: the address asked for, or the
// error's own words. The way on stands at the foot of the screen, within the thumb's reach at
// every text size; what is over it scrolls, and starts under the head, never under the clock.
import { useLayoutEffect } from "react";
import { StyleSheet } from "react-native";

import { clockHold } from "../sync/today";
import { border, color, space } from "../theme";
import { Band } from "./band";
import { Button, Labelled, Page, Screen, text } from "./controls";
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
  // A page in front, whatever the address says: its way on stands where Clock in does, and a
  // second quick press is no clock-in (sync/today.ts, tapHold).
  useLayoutEffect(() => clockHold.front("page"), []);
  return (
    <Screen
      testID={testID}
      band={<Band title={title} />}
      alone
      foot={
        <Button
          testID={`${testID}-action`}
          label={action.label}
          onPress={action.onPress}
        />
      }
    >
      <Page>
        <Labelled label={code}>
          <Text style={text.body}>{body}</Text>
        </Labelled>
        {reference !== null && (
          <Text style={[text.secondary, styles.reference]} selectable>
            {reference}
          </Text>
        )}
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  reference: {
    marginTop: space[6],
    paddingTop: space[3],
    borderTopWidth: border.hairline,
    borderTopColor: color.border,
  },
});
