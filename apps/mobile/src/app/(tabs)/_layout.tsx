// The signed-in app over the sync layer they all read, and an admin's kept reads
// (admin/kept-provider.tsx). A worker's tabs are Today, Week and Me; an admin's are Today,
// Schedule, Invoices, Crew and Me. Which exist is the last pull's to say: before it, a
// person is shown a worker's. It opens on Today for everyone. Nobody signed in is sent to
// sign in.
import { type ErrorBoundaryProps, Redirect, Tabs, useSegments } from "expo-router";
import { useLayoutEffect, useState } from "react";
import { type ColorValue, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KeptProvider } from "../../admin/kept-provider";
import { ArrivalProvider } from "../../arrival";
import { useStrings } from "../../i18n";
import { failureReference, reportScreenFailure } from "../../report";
import { Fallback } from "../../ui/fallback";
import { Icon } from "../../ui/icon";
import { Text } from "../../ui/text";
import { RemindersProvider } from "../../reminders";
import { useSession } from "../../session";
import { SyncProvider, useSync } from "../../sync/provider";
import { clockHold, frontOf, updateScreen, updateStands } from "../../sync/today";
import { UpdateRequired } from "../../ui/update-required";
import { color, grows, size, type } from "../../theme";

// An icon beside each word: the word stays, so the tab is never an icon alone. The open tab
// draws the filled one of its pair, the others the outline: told by shape as well as by ink.
const icon =
  (name: "time" | "calendar" | "document-text" | "people" | "person") =>
  ({
    focused,
    color: tint,
    size,
  }: {
    focused: boolean;
    color: ColorValue;
    size: number;
  }) => (
    <Icon
      name={focused ? name : `${name}-outline`}
      size={size}
      color={typeof tint === "string" ? tint : undefined}
      most={null}
    />
  );

// A tab's word is its name for a screen reader too: an iPhone's would else be named in
// English, "Week, tab, 2 of 3", whatever the app's language.
const named = (word: string) => ({ title: word, tabBarAccessibilityLabel: word });

export default function TabsLayout() {
  const { session } = useSession();
  if (session === undefined) return null;
  if (session === null) return <Redirect href="/sign-in" />;
  return (
    <SyncProvider>
      <ArrivalProvider>
        <RemindersProvider>
          <KeptProvider>
            <AppTabs />
          </KeptProvider>
        </RemindersProvider>
      </ArrivalProvider>
    </SyncProvider>
  );
}

// The tabs, inside the sync layer: which of them exist is the last pull's to say.
function AppTabs() {
  const { t } = useStrings();
  const { snapshot, last, where } = useSync();
  const admin = snapshot?.data.me.role === "admin";
  // Whether the server is asking for a newer build, carried across the cycles that did not
  // reach it (sync/today.ts, updateStands): worked out as each cycle's outcome arrives.
  const [stands, setStands] = useState(false);
  const standsNow = updateStands(stands, last);
  if (standsNow !== stands) setStands(standsNow);
  // A worker's "Keep clocking on this phone": until the app next opens.
  const [kept, setKept] = useState(false);
  const update = updateScreen({
    stands: standsNow,
    role: admin ? "admin" : "worker",
    kept,
    // The chip's own count, so the two never disagree.
    unsent: where.unsent,
    loaded: snapshot !== null,
  });
  // What is in front, the update's screen included: Today's clock buttons take no press for a
  // second after a page gives way to them (sync/today.ts, tapHold).
  const tab = frontOf(useSegments());
  const front = update === null ? tab : "page";
  useLayoutEffect(() => clockHold.front(front), [front]);
  const insets = useSafeAreaInsets();
  // How far the tab's word has grown with the phone's text, to its cap.
  const grown = Math.max(1, Math.min(useWindowDimensions().fontScale, grows.tab));

  // The server asks for a newer build: its screen stands over the tabs (sync/today.ts,
  // updateScreen), which stay mounted under it. So a sheet open on Today is still there
  // after Keep clocking, a notification's tap still finds Today to go to, and what Today
  // says of a tap is said. Under the screen the tabs are hidden from a screen reader.
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        // Always a view of its own: left to be flattened away while nothing is hidden, the
        // tabs would be taken out and put back as the screen comes and goes, and on Android
        // that closes an open sheet for good.
        collapsable={false}
        accessibilityElementsHidden={update !== null}
        importantForAccessibility={update !== null ? "no-hide-descendants" : "auto"}
      >
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: color.action,
            tabBarInactiveTintColor: color.inkSecondary,
            // The library's bar is 49 pt above the home bar: an icon and a 20 pt line do not fit
            // it, and on a phone with no home bar (an iPhone SE) the label's foot is cut by the
            // screen's edge. The primary button's height gives them room, and the bar grows by
            // as much as the word's line grows with the phone's text: with no room the word is
            // squeezed to nothing and the tab is an icon alone.
            tabBarStyle: {
              height: size.primary + type.label.lineHeight * (grown - 1) + insets.bottom,
            },
            // The word, in the app's Text, on one line that shrinks to the tab's width: with an
            // admin's five tabs on a 320 pt phone each has 64 pt, which "Schedule", "Invoices" and
            // "Facturas" just fill at the default size and no longer fill at the largest; the
            // library's own label would end them in "...". The bar's height still grows by the
            // line's growth, so a word fitted down is never cut under its icon.
            tabBarLabel: ({ color: ink, children }) => (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={grows.tab}
                style={[styles.tabLabel, { color: ink }]}
              >
                {children}
              </Text>
            ),
          }}
        >
          <Tabs.Screen
            name="today"
            options={{
              ...named(t.tabs.today),
              tabBarButtonTestID: "tab-today",
              tabBarIcon: icon("time"),
            }}
          />
          <Tabs.Screen
            name="week"
            options={{
              ...named(t.tabs.week),
              tabBarButtonTestID: "tab-week",
              tabBarIcon: icon("calendar"),
              // A worker's own week: an admin is never scheduled, and has Schedule.
              href: admin ? null : "/week",
            }}
          />
          <Tabs.Screen
            name="schedule"
            options={{
              ...named(t.tabs.schedule),
              tabBarButtonTestID: "tab-schedule",
              tabBarIcon: icon("calendar"),
              href: admin ? "/schedule" : null,
            }}
          />
          <Tabs.Screen
            name="invoices"
            options={{
              ...named(t.tabs.invoices),
              tabBarButtonTestID: "tab-invoices",
              tabBarIcon: icon("document-text"),
              href: admin ? "/invoices" : null,
            }}
          />
          <Tabs.Screen
            name="crew"
            options={{
              ...named(t.tabs.crew),
              tabBarButtonTestID: "tab-crew",
              tabBarIcon: icon("people"),
              // Admins only: for anyone else the tab does not exist.
              href: admin ? "/crew" : null,
            }}
          />
          <Tabs.Screen
            name="me"
            options={{
              ...named(t.tabs.me),
              tabBarButtonTestID: "tab-me",
              tabBarIcon: icon("person"),
            }}
          />
        </Tabs>
      </View>
      {update !== null && (
        <View style={StyleSheet.absoluteFill}>
          <UpdateRequired update={update} onKeep={() => setKept(true)} />
        </View>
      )}
    </View>
  );
}

// A tab that threw: said in the person's language, reported, and tried again on a tap.
// The tabs, the session and the phone's record are untouched.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useStrings();
  // Reported once, as the fallback is first drawn: its id is the reference shown.
  const [reported] = useState(() => reportScreenFailure(error));
  return (
    <Fallback
      testID="screen-failed"
      code={t.fallback.errorCode}
      title={t.fallback.errorTitle}
      body={t.fallback.errorBody}
      action={{ label: t.retry, onPress: () => void retry() }}
      reference={`${t.fallback.reference}: ${failureReference(reported, error)}`}
    />
  );
}

// 15 pt on its 20 pt line, as `type.label` is (theme.ts): Inter's own line is too short for
// a "y" on a phone with a short tab bar.
const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabLabel: {
    fontSize: type.label.fontSize,
    lineHeight: type.label.lineHeight,
    fontWeight: "600",
    textAlign: "center",
  },
});
