// What stands in for a screen that could not be shown: a link to no screen (app/+not-found),
// or a screen that threw (the ErrorBoundary of app/_layout and app/(tabs)/_layout). It opens
// as every screen does, under the navy head with its heading in the display face; below it
// a short label, one sentence, the way on, and a reference for support: the address asked
// for, or the error's own words. The page scrolls, so at the largest text nothing runs off
// its foot, and it starts under the head, never under the clock.
import { StyleSheet } from "react-native";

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
  return (
    <Screen testID={testID} band={<Band title={title} />}>
      <Page>
        <Labelled label={code}>
          <Text style={text.body}>{body}</Text>
        </Labelled>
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
