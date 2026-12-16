// The signed-in app over the sync layer they all read, and an admin's kept reads
// (admin/kept-provider.tsx). A worker's tabs are Today, Week and Me; an admin's are Today,
// Schedule, Invoices, Crew and Me. Which exist is the last pull's to say: before it, a
// person is shown a worker's. It opens on Today for everyone. Nobody signed in is sent to
// sign in.
import { Ionicons } from "@expo/vector-icons";
import { type ErrorBoundaryProps, Redirect, Tabs } from "expo-router";
import { useState } from "react";
import { type ColorValue, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KeptProvider } from "../../admin/kept-provider";
import { ArrivalProvider } from "../../arrival";
import { useStrings } from "../../i18n";
import { failureReference, reportScreenFailure } from "../../report";
import { Fallback } from "../../ui/fallback";
import { Text } from "../../ui/text";
import { RemindersProvider } from "../../reminders";
import { useSession } from "../../session";
import { SyncProvider, useSync } from "../../sync/provider";
import { updateScreen } from "../../sync/today";
import { UpdateRequired } from "../../ui/update-required";
import { color, grows, size, type } from "../../theme";

// An icon beside each word: the word stays, so the tab is never an icon alone.
const icon =
  (name: keyof typeof Ionicons.glyphMap) =>
  ({ color: tint, size }: { color: ColorValue; size: number }) => (
    <Ionicons
      name={name}
      size={size}
      color={typeof tint === "string" ? tint : undefined}
    />
  );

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
  const { snapshot, last, records } = useSync();
  const admin = snapshot?.data.me.role === "admin";
  // A worker's "Keep clocking on this phone": until the app next opens.
  const [kept, setKept] = useState(false);
  const update = updateScreen({
    last,
    role: admin ? "admin" : "worker",
    kept,
    unsent: records.filter((r) => r.standing === "pending" || r.standing === "syncing")
      .length,
  });
  const insets = useSafeAreaInsets();
  // How far the tab's word has grown with the phone's text, to its cap.
  const grown = Math.max(1, Math.min(useWindowDimensions().fontScale, grows.tab));

  // The server asks for a newer build: its screen stands over the tabs (sync/today.ts,
  // updateScreen). The sync layer above stays, so a worker's taps are still saved.
  if (update !== null) {
    return <UpdateRequired update={update} onKeep={() => setKept(true)} />;
  }
  return (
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
          title: t.tabs.today,
          tabBarButtonTestID: "tab-today",
          tabBarIcon: icon("time-outline"),
        }}
      />
      <Tabs.Screen
        name="week"
        options={{
          title: t.tabs.week,
          tabBarButtonTestID: "tab-week",
          tabBarIcon: icon("calendar-outline"),
          // A worker's own week: an admin is never scheduled, and has Schedule.
          href: admin ? null : "/week",
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: t.tabs.schedule,
          tabBarButtonTestID: "tab-schedule",
          tabBarIcon: icon("calendar-outline"),
          href: admin ? "/schedule" : null,
        }}
      />
      <Tabs.Screen
        name="invoices"
        options={{
          title: t.tabs.invoices,
          tabBarButtonTestID: "tab-invoices",
          tabBarIcon: icon("document-text-outline"),
          href: admin ? "/invoices" : null,
        }}
      />
      <Tabs.Screen
        name="crew"
        options={{
          title: t.tabs.crew,
          tabBarButtonTestID: "tab-crew",
          tabBarIcon: icon("people-outline"),
          // Admins only: for anyone else the tab does not exist.
          href: admin ? "/crew" : null,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: t.tabs.me,
          tabBarButtonTestID: "tab-me",
          tabBarIcon: icon("person-outline"),
        }}
      />
    </Tabs>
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
      action={{ label: t.fallback.tryAgain, onPress: () => void retry() }}
      reference={`${t.fallback.reference}: ${failureReference(reported, error)}`}
    />
  );
}

// 15 pt on its 20 pt line, as `type.label` is (theme.ts): Inter's own line is too short for
// a "y" on a phone with a short tab bar.
const styles = StyleSheet.create({
  tabLabel: {
    fontSize: type.label.fontSize,
    lineHeight: type.label.lineHeight,
    fontWeight: "600",
    textAlign: "center",
  },
});
