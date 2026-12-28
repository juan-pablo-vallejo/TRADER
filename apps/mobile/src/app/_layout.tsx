// The app's shell: the identity provider when this build has one, the language, the
// session, then the screens. A build that was not told
// where its API is says so and goes no further — never a guess at an address.
import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { type ErrorBoundaryProps, Stack, usePathname, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { maybeCompleteAuthSession } from "expo-web-browser";
import { useFonts } from "expo-font";
import { useEffect, useLayoutEffect, useState } from "react";
import { AppState } from "react-native";

// The clock by notification's geofencing task, defined at that module's top level: there
// when the phone wakes the app for a region event with no screen mounted.
import "../arrival-task";
import { apiUrl, clerkKey } from "../config";
import { FONTS } from "../fonts";
import {
  failureReference,
  reportScreen,
  reportScreenFailure,
  startReporting,
  withReporting,
} from "../report";
import { StringsProvider } from "../i18n";
import { startsInFront } from "../launch";
import { usePageMove } from "../motion";
import { SessionProvider } from "../session";
import { clockHold, frontOf } from "../sync/today";
import { Screen, text } from "../ui/controls";
import { Fallback } from "../ui/fallback";
import { Shade } from "../ui/shade";
import { Text } from "../ui/text";

// Before anything is drawn, so an error in the first render is reported too. With no DSN
// in the build this does nothing (report.ts).
startReporting();
// Google's sheet, closed by the redirect it was waiting for (sign-in-provider.ts).
maybeCompleteAuthSession();

function RootLayout() {
  const pathname = usePathname();
  useEffect(() => reportScreen(pathname), [pathname]);
  // A page in front, told as it is drawn: Today's clock buttons take no press for a second after
  // it gives way to them (sync/today.ts, tapHold). The tabs tell their own (app/(tabs)/_layout),
  // which can stand under one.
  const front = frontOf(useSegments());
  useLayoutEffect(() => {
    if (front === "page") clockHold.front(front);
  }, [front]);
  // The app's font, from inside the app: nothing is drawn before it, so no screen is laid
  // out in one font and shown in another. A font that will not load leaves the phone's.
  const [fontsLoaded, fontsFailed] = useFonts(FONTS);
  const animation = usePageMove();
  // Started by the phone in the background (launch.ts): no provider and no screen until a
  // person brings the app forward. Once in front it stays mounted.
  const [inFront, setInFront] = useState(() => startsInFront(AppState.currentState));
  useEffect(() => {
    if (inFront) return;
    const forward = AppState.addEventListener("change", (state) => {
      if (state === "active") setInFront(true);
    });
    return () => forward.remove();
  }, [inFront]);
  if (!inFront) return null;
  if (!fontsLoaded && fontsFailed === null) return null;
  if (apiUrl === null) {
    return (
      <Screen testID="config-missing">
        <Text style={text.body}>EXPO_PUBLIC_API_URL is not set for this build.</Text>
      </Screen>
    );
  }
  const app = (
    <StringsProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, animation }} />
        <Shade />
      </SessionProvider>
    </StringsProvider>
  );
  // The provider's session lives in the phone's secure store, not in the app's own files.
  return clerkKey === null ? (
    app
  ) : (
    <ClerkProvider publishableKey={clerkKey} tokenCache={tokenCache}>
      {app}
    </ClerkProvider>
  );
}

export default withReporting(RootLayout);

// The last fallback: the app's own shell threw, so not even the language is known. Both
// languages, reported, and tried again on a tap; what the phone holds is untouched.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // Reported once, as the fallback is first drawn: its id is the reference shown.
  const [reported] = useState(() => reportScreenFailure(error));
  return (
    <Fallback
      testID="app-failed"
      code="TRADER"
      title={"Something went wrong.\nAlgo salió mal."}
      body={
        "Nothing on this phone was lost. Try again.\nNo se perdió nada en este teléfono. Inténtalo de nuevo."
      }
      action={{ label: "Try again · Intentar de nuevo", onPress: () => void retry() }}
      reference={`Reference · Referencia: ${failureReference(reported, error)}`}
    />
  );
}
