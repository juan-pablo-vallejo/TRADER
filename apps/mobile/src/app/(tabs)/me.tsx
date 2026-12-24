// Me: the language, the person's name and sign-in addresses, Face ID or fingerprint sign-in
// on this phone, the way back to "Location at the clock" for a worker who closed it, a
// worker's line for the clock by notification, which the office turns on, with the way to set
// it up on this phone (arrival.tsx), the build they are on, and the way out. A worker's name and addresses are
// the office's, shown greyed; an admin writes their own name (`me.update`). A person whose
// login has no email may add one, proved by a code mailed to it (ui/add-email.tsx). The contact phone comes from the server alone: asked as Me comes into focus and as
// the app comes back, until it has answered once (me.ts); not loaded, it says why and
// offers Try again. A sign-in the server refuses is said as the chip's sheet says it, with
// Sign in again, and never as the connection. Saving needs a connection and says so when it
// has none. The two pairs are radio groups, each side's selected state said. A verdict is
// said aloud as it is shown (feedback.ts). Signing out never discards an entry: what has not
// been sent stays in the outbox under its owner and goes when they sign in again, and the
// screen says so before the button.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  type TextStyle,
  View,
} from "react-native";

import { READS } from "../../admin/kept";
import { useKept, useWrote } from "../../admin/kept-provider";
import { createApi } from "../../api";
import { useArrival } from "../../arrival";
import { keySwitch } from "../../biometric-rules";
import { KEY_FOR, KEY_MADE_AT, useBiometrics } from "../../biometrics";
import { apiUrl, BUILD } from "../../config";
import { announce, felt } from "../../feedback";
import { useSpeech, useStrings } from "../../i18n";
import { contactLoader, mePairs, signInRows, type SignInRow } from "../../me";
import { useReminders } from "../../reminders";
import { reportOnPurpose, reportsOnPurpose } from "../../report";
import { showsLocationRow } from "../../location";
import { headersFor, useSession } from "../../session";
import { deviceStore } from "../../store/device";
import { signInRefused } from "../../sync/failures";
import { useSync } from "../../sync/provider";
import { stampsOn } from "../../sync/today";
import { border, color, grows, size, space, type } from "../../theme";
import { Band } from "../../ui/band";
import { KeptOffline } from "../../ui/kept-offline";
import { Button, Pair, Screen, Side, text } from "../../ui/controls";
import { AddEmail } from "../../ui/add-email";
import { SignInAgain } from "../../ui/sign-in-again";
import { SyncChip } from "../../ui/sync-chip";
import { Field } from "../../ui/field";
import { Text } from "../../ui/text";

// An address with a place to break after its @ and after each dot (a zero-width space), and
// none inside a name: "luis.herrera@demo.invalid" wraps as "luis.herrera@" and
// "demo.invalid", never "luis.herrera@de" and "mo.invalid".
const ZWSP = String.fromCharCode(0x200b);
const breakable = (address: string): string => address.replace(/([@.])/g, `$1${ZWSP}`);

export default function Me() {
  const { t, language, setLanguage } = useStrings();
  const speech = useSpeech();
  const { session, signOut } = useSession();
  const { snapshot, records, refused, heard, sync } = useSync();
  const router = useRouter();
  const api = useMemo(
    () => (apiUrl === null ? null : createApi(apiUrl, () => headersFor(session))),
    [session],
  );
  // A worker's name is the office's, as both addresses are: greyed, and no Save.
  const admin = snapshot?.data.me.role === "admin";
  const pulledName = snapshot?.data.me.name ?? "";
  const [name, setName] = useState(pulledName);
  const [phone, setPhone] = useState("");
  // The addresses this person signs in with: shown, never edited here.
  const [signIn, setSignIn] = useState<SignInRow[]>([]);
  // Until the server has answered with the phone it holds, saving would blank it.
  const [contact, setContact] = useState<"loading" | "failed" | "loaded">("loading");
  const loaded = contact === "loaded";
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<"saved" | "failed" | null>(null);
  const reminders = useReminders();
  const arrival = useArrival();
  // The way back to "Location at the clock" for a worker who closed it unasked
  // (location-rules.ts, locationRow), read as Me comes into focus and as the app comes back.
  const [locationRowShown, setLocationRowShown] = useState(false);
  const role = snapshot?.data.me.role ?? null;
  const stamps = snapshot !== null && stampsOn(snapshot.data);
  useFocusEffect(
    useCallback(() => {
      const read = () => {
        if (role === null) return;
        void showsLocationRow({ role, stamps }).then(setLocationRowShown);
      };
      read();
      const forward = AppState.addEventListener("change", (state) => {
        if (state === "active") read();
      });
      return () => forward.remove();
    }, [role, stamps]),
  );
  const [reported, setReported] = useState(false);
  // The phone's key: on for this person's, off for none or another's, absent where none can
  // be (biometric-rules.ts). Sign out leaves it where it is.
  const biometrics = useBiometrics();
  const who = snapshot?.data.me.id ?? null;
  const [key, setKey] = useState<"on" | "off" | "absent">("absent");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyFailed, setKeyFailed] = useState(false);
  const readKey = useCallback(async () => {
    if (who === null) return;
    setKey(
      keySwitch(await biometrics.availability(), await deviceStore.read(KEY_FOR), who),
    );
  }, [biometrics, who]);
  useEffect(() => {
    void readKey();
  }, [readKey]);
  const setKeyOn = async (on: boolean) => {
    if (who === null || session === null || session === undefined) return;
    // The side already chosen does nothing.
    if (on === (key === "on")) return;
    setKeyBusy(true);
    setKeyFailed(false);
    if (on) {
      const made = await biometrics.enroll(session, t.biometric.prompt);
      if (made) {
        await deviceStore.write(KEY_FOR, who);
        await deviceStore.write(KEY_MADE_AT, new Date().toISOString());
      } else {
        setKeyFailed(true);
        felt("error");
        announce(t.biometric.failed);
      }
    } else {
      await biometrics.revokeHere();
      await deviceStore.write(KEY_FOR, null);
      await deviceStore.write(KEY_MADE_AT, null);
    }
    await readKey();
    // The clock by notification needs the key: it reads it again, and with the key off it
    // watches nothing.
    arrival.refresh();
    setKeyBusy(false);
  };

  // The name comes with the pull; the contact phone only from the server, when reachable.
  useEffect(() => {
    setName((typed) => (typed === "" ? pulledName : typed));
  }, [pulledName]);
  const loadContact = useMemo(
    () =>
      api === null
        ? async () => setContact("failed")
        : contactLoader(
            () => heard(api.me.get.query()),
            (state) => {
              setContact(state.phase);
              if (state.phase === "loaded") {
                setName(state.contact.name);
                setPhone(state.contact.phone ?? "");
                setSignIn(signInRows(state.contact));
              }
            },
          ),
    [api, heard],
  );
  // An admin's own details are a kept read (admin/kept.ts): when the server is not
  // reached, or refuses the sign-in, the last answer stands in the fields under the card
  // that says when it was read. Save still waits for the server's own answer, so nothing
  // kept is sent back.
  const mine = useKept(admin ? READS.me : null, (a) => a.me.get.query());
  const wrote = useWrote();
  const unread = contact === "failed" || (refused && !loaded);
  const keptContact = unread ? mine.value : null;
  useEffect(() => {
    if (keptContact === null) return;
    setName((typed) => (typed === "" ? keptContact.name : typed));
    setPhone(keptContact.phone ?? "");
    setSignIn(signInRows(keptContact));
  }, [keptContact]);
  // Asked as Me comes into focus, as the app comes back to the front, and as a sign-in the
  // server refused is taken again.
  useFocusEffect(
    useCallback(() => {
      void loadContact();
      const forward = AppState.addEventListener("change", (state) => {
        if (state === "active") void loadContact();
      });
      return () => forward.remove();
    }, [loadContact, refused]),
  );

  const save = async () => {
    if (api === null || !loaded || name.trim() === "") return;
    Keyboard.dismiss();
    setBusy(true);
    setNote(null);
    try {
      // The contact phone is not edited here: what the server holds goes back as it is.
      const saved = await heard(
        api.me.update.mutate({ name, phone: phone === "" ? null : phone }),
      );
      setName(saved.name);
      setPhone(saved.phone ?? "");
      setNote("saved");
      felt("success");
      announce(t.me.saved);
      // The pull carries the name to the rest of the app, and the kept answer is read again.
      void sync();
      if (admin) void wrote("profile");
    } catch (error) {
      // A refused sign-in is the card's to say, with the way back, and is felt and said as
      // the app hears it (sync/provider.tsx).
      if (signInRefused(error)) return;
      setNote("failed");
      felt("error");
      announce(t.me.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const hasEmail = signIn.some((row) => row.kind === "email");
  const pairs = mePairs({ language, key });
  const unsent = records.filter(
    (r) => r.standing === "pending" || r.standing === "syncing",
  ).length;
  return (
    <Screen
      testID="me"
      band={
        <Band title={t.me.title} beside={admin ? undefined : <SyncChip />}>
          {name.trim() !== "" && (
            <Text style={styles.heroName} maxFontSizeMultiplier={grows.display}>
              {name}
            </Text>
          )}
        </Band>
      }
    >
      {/* The page scrolls clear of the keyboard, so Save is never under it: on iOS by the
          scroll view's own insets; on Android, where that prop does nothing, by padding the
          keyboard's height under the page. */}
      <KeyboardAvoidingView
        style={styles.room}
        behavior={Platform.OS === "android" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={text.label}>{t.me.language}</Text>
          <Pair>
            {pairs.language.map(({ value, selected }) => (
              <Side key={value}>
                <Button
                  testID={`language-${value}`}
                  kind={selected ? "primary" : "secondary"}
                  selected={selected}
                  label={value === "en" ? t.me.english : t.me.spanish}
                  onPress={() => setLanguage(value)}
                />
              </Side>
            ))}
          </Pair>

          <Text style={text.label}>{t.me.name}</Text>
          {admin ? (
            <Field
              testID="me-name"
              accessibilityLabel={t.me.name}
              accessibilityLanguage={speech}
              style={styles.input}
              value={name}
              onChangeText={setName}
              maxLength={120}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
            />
          ) : (
            <>
              <Field
                testID="me-name"
                accessibilityLabel={t.me.name}
                accessibilityLanguage={speech}
                accessibilityState={{ disabled: true }}
                style={[styles.input, styles.readOnly]}
                value={name}
                editable={false}
                // Read, not typed: the whole value wraps, never cut short at a large text size.
                multiline
                selectTextOnFocus={false}
              />
              <Text style={text.secondary}>{t.me.nameByOffice}</Text>
            </>
          )}
          {signIn.map((row) => (
            <View key={row.kind} style={styles.field}>
              <Text style={text.label}>
                {row.kind === "phone" ? t.me.signInPhone : t.me.signInEmail}
              </Text>
              {/* Read-only: greyed, and said as not editable. Only the office (or TRADER's
                  support, for an admin) changes how a person signs in. Text, not a field:
                  at a large text size an address breaks only after its @ or at a dot, never
                  inside a name (breaks offered there, unseen, and spoken as typed). */}
              <View
                testID={`me-sign-in-${row.kind}`}
                accessible
                accessibilityLabel={`${
                  row.kind === "phone" ? t.me.signInPhone : t.me.signInEmail
                }: ${row.value}`}
                accessibilityLanguage={speech}
                accessibilityState={{ disabled: true }}
                style={[styles.input, styles.readOnly, styles.readOnlyBox]}
              >
                <Text style={[text.body, styles.readOnlyText]}>
                  {breakable(row.value)}
                </Text>
              </View>
              <Text style={text.secondary}>
                {row.changedBy === "office" ? t.me.signInByOffice : t.me.signInBySupport}
              </Text>
            </View>
          ))}
          {loaded && !hasEmail && api !== null && (
            <AddEmail
              api={api}
              // The loader asks only until its first answer: the added email is read here.
              onAdded={() =>
                void heard(api.me.get.query())
                  .then((contact) => setSignIn(signInRows(contact)))
                  .catch(() => setContact("failed"))
              }
            />
          )}
          {/* The server refuses the sign-in, whatever was loaded before: an admin's card has
              its own way back in; a worker gets the words and the button of the chip's
              sheet. Trying again would be refused the same. */}
          {(refused || contact === "failed") && (
            <>
              {admin && (refused || keptContact !== null) ? (
                <KeptOffline
                  testID="me-offline"
                  at={keptContact === null ? null : mine.at}
                  timeZone={snapshot?.data.company.timezone ?? "UTC"}
                  nothing={t.me.notLoaded}
                />
              ) : (
                <Text
                  testID={refused ? "me-sign-in-ended" : "me-not-loaded"}
                  accessibilityLiveRegion="polite"
                  style={text.attention}
                >
                  {refused ? t.sync.signInAgain : t.me.notLoaded}
                </Text>
              )}
              {refused ? (
                !admin && <SignInAgain testID="me-sign-in-again" />
              ) : (
                <Button
                  testID="me-retry"
                  kind="secondary"
                  label={t.retry}
                  onPress={() => void loadContact()}
                />
              )}
            </>
          )}
          {admin && (
            <Button
              testID="me-save"
              label={busy ? t.saving : t.me.save}
              disabled={busy || !loaded || refused || name.trim() === ""}
              onPress={() => void save()}
            />
          )}
          {note !== null && (
            <Text
              testID={`me-${note}`}
              accessibilityLiveRegion="polite"
              style={
                note === "saved"
                  ? [text.secondary, { color: color.doneInk }]
                  : text.attention
              }
            >
              {note === "saved" ? t.me.saved : t.me.saveFailed}
            </Text>
          )}

          {/* Shift reminders are always on; the phone's own refusal is the one way off. */}
          {reminders.refused && (
            <Text testID="reminders-refused" style={text.attention}>
              {t.reminders.refused}
            </Text>
          )}

          {pairs.key !== null && (
            <>
              <Text style={text.label}>
                {t.biometric.meLabel(t.biometric.names[biometrics.name])}
              </Text>
              <Pair>
                {pairs.key.map(({ value, selected }) => (
                  <Side key={value}>
                    <Button
                      testID={`biometric-me-${value}`}
                      kind={selected ? "primary" : "secondary"}
                      selected={selected}
                      label={value === "on" ? t.biometric.on : t.biometric.off}
                      disabled={keyBusy}
                      onPress={() => void setKeyOn(value === "on")}
                    />
                  </Side>
                ))}
              </Pair>
              <Text style={text.secondary}>{t.biometric.meHelp}</Text>
              {keyFailed && (
                <Text testID="biometric-me-failed" style={text.attention}>
                  {t.biometric.failed}
                </Text>
              )}
            </>
          )}

          {locationRowShown && (
            <>
              <Text style={text.label}>{t.locationPage.title}</Text>
              <Text testID="location-me-help" style={text.secondary}>
                {t.locationPage.meHelp}
              </Text>
              <Button
                testID="location-me-open"
                kind="secondary"
                label={t.locationPage.meOpen}
                onPress={() => router.push("/location-page")}
              />
            </>
          )}

          {/* The clock by notification: a worker's only, and the office's to turn on and
              off. One line says where it stands; turned on and not set up on this phone,
              the way to its page, greyed with its reason where the page cannot help yet. */}
          {arrival.status.shown && (
            <>
              <Text style={text.label}>{t.arrival.title}</Text>
              <Text testID={`arrival-me-${arrival.status.state}`} style={text.secondary}>
                {arrival.status.state === "on"
                  ? t.arrival.me.on
                  : arrival.status.state === "setUp"
                    ? t.arrival.me.setUp
                    : t.arrival.me.off}
              </Text>
              {arrival.status.state === "setUp" && (
                <>
                  {arrival.status.why !== null && (
                    <Text
                      testID={`arrival-me-why-${arrival.status.why}`}
                      style={text.secondary}
                    >
                      {arrival.status.why === "key"
                        ? t.arrival.needsKey(t.biometric.names[biometrics.name])
                        : arrival.status.why === "build"
                          ? t.arrival.buildOff
                          : t.arrival.weakOff}
                    </Text>
                  )}
                  <Button
                    testID="arrival-me-set-up"
                    kind="secondary"
                    label={t.arrival.me.setUpAction}
                    disabled={arrival.status.why !== null}
                    onPress={() => router.push("/arrival-page")}
                  />
                </>
              )}
            </>
          )}

          {unsent > 0 && (
            <Text testID="sign-out-unsent" style={text.attention}>
              {t.me.unsentKept(unsent)}
            </Text>
          )}
          <Button
            testID="sign-out"
            kind="secondary"
            label={t.me.signOut}
            // The tabs' layout goes to the sign-in screen as the session ends.
            onPress={() => void signOut()}
          />
          {/* In a staging build a long press sends one report on purpose (report.ts). */}
          <Text
            testID="me-build"
            style={[text.secondary, styles.build]}
            onLongPress={
              reportsOnPurpose
                ? () => {
                    reportOnPurpose();
                    setReported(true);
                  }
                : undefined
            }
          >
            {t.me.build(String(BUILD))}
          </Text>
          {reported && (
            <Text testID="me-reported" style={[text.secondary, styles.build]}>
              {t.me.testReportSent}
            </Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1 },
  fill: { flex: 1 },
  page: { gap: space[3], paddingBottom: space[6] },
  input: {
    minHeight: size.target,
    paddingHorizontal: space[3],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
    color: color.ink,
    fontSize: type.body.fontSize,
  },
  build: { textAlign: "center" },
  // The person's name, large on the navy band.
  heroName: { ...(type.display as TextStyle), color: color.onAction },
  field: { gap: space[3] },
  // Greyed, so it reads as locked: a grey fill, a hairline in place of a control's navy
  // edge, and the secondary ink (above 4.5:1 on the fill).
  readOnly: {
    backgroundColor: color.neutralTint,
    borderColor: color.border,
    color: color.inkSecondary,
  },
  readOnlyBox: { justifyContent: "center", paddingVertical: space[2] },
  readOnlyText: { color: color.inkSecondary },
});
