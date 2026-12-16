// A page said before one of the phone's own prompts (app/location-page.tsx,
// app/arrival-page.tsx): under the navy band, its title in the display face as every screen's
// is, the page's fixed words (i18n/catalog.ts), what the phone will ask for where the page
// leads to more than one prompt, one main button that leads to the prompt, and a quiet way
// out; after a refusal, why and the way to the phone's settings. It scrolls, so the button is reached at
// the phone's largest text.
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
  asks,
  settings,
}: {
  testID: string;
  title: string;
  body: string;
  action: { label: string; onPress: () => void };
  busy: boolean;
  other: { label: string; onPress: () => void };
  // Said when the phone did not allow what the page asked for.
  refused: string | null;
  // What the phone will ask for, in order, each with where it stands in a word (null: not
  // its turn yet). Read as one line a row.
  asks?: {
    heading: string;
    rows: { key: string; label: string; state: string | null; next: boolean }[];
  } | null;
  // After a refusal: the way to the phone's own settings, where it is allowed.
  settings?: { label: string; onPress: () => void } | null;
}) {
  return (
    <Screen testID={testID} band={<Band title={title} />}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text testID={`${testID}-body`} style={text.body}>
          {body}
        </Text>
        {asks != null && asks.rows.length > 0 && (
          <View testID={`${testID}-asks`} style={styles.asks}>
            <Text style={text.label}>{asks.heading}</Text>
            {asks.rows.map((row) => (
              <View
                key={row.key}
                testID={`${testID}-ask-${row.key}`}
                accessible
                accessibilityLabel={
                  row.state === null ? row.label : `${row.label}, ${row.state}`
                }
                style={styles.ask}
              >
                <Text style={[row.next ? text.bodyStrong : text.body, styles.asked]}>
                  {row.label}
                </Text>
                {row.state !== null && (
                  <Text style={row.next ? text.bodyStrong : text.secondary}>
                    {row.state}
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}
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
        {refused !== null && settings != null && (
          <Button
            testID={`${testID}-settings`}
            kind="secondary"
            label={settings.label}
            disabled={busy}
            onPress={settings.onPress}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4], paddingBottom: space[6] },
  actions: { gap: space[3] },
  asks: { gap: space[2] },
  // A row wraps at a large text size: the word that says where it stands goes under.
  ask: { flexDirection: "row", flexWrap: "wrap", columnGap: space[3] },
  asked: { flexGrow: 1, flexShrink: 1 },
});
