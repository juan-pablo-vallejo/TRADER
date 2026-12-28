// Me: the language; how the person signs in, in one card: their number, their email and Face
// ID or fingerprint on this phone; the way back to "Location at the clock" for a worker who
// closed it; for a worker, where the clock by notification stands, which the office turns on,
// and while it waits to be set up on this phone, the way there (arrival.tsx); the way out, and
// the build they are on. A worker's name, in the band, and addresses are the office's, read
// here as lines; an admin writes their own name (`me.update`). A person whose login has no
// email may add one, proved by a code mailed to it, in a sheet (ui/add-email.tsx).
//
// The contact phone comes from the server alone: asked as Me comes into focus and as the app
// comes back, until it has answered once (me.ts); not loaded, it says why and offers Try
// again. A sign-in the server refuses is said as the chip's sheet says it, with Sign in
// again, and never as the connection. Saving needs a connection and says so when it has
// none. The switch shows what the phone keeps, never the press: refused, it stays off and
// says so. A verdict is said aloud as it is shown (feedback.ts). Signing out never discards an
// entry: what has not been sent stays in the outbox under its owner and goes when they sign in
// again, and the screen says so before the button.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Switch,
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
import { breakable } from "../../format";
import { useSpeech, useStrings } from "../../i18n";
import { contactLoader, languagePair, signInRows, type SignInRow } from "../../me";
import { useReminders } from "../../reminders";
import { reportOnPurpose, reportsOnPurpose } from "../../report";
import { showsLocationRow } from "../../location";
import { headersFor, useSession } from "../../session";
import { deviceStore } from "../../store/device";
import { signInRefused } from "../../sync/failures";
import { useSync } from "../../sync/provider";
import { stampsOn, waits } from "../../sync/today";
import { useLayout } from "../../layout";
import { border, color, size, space, type } from "../../theme";
import { Band, Fact } from "../../ui/band";
import { KeptOffline } from "../../ui/kept-offline";
import { Button, Labelled, Page, Pair, Screen, text } from "../../ui/controls";
import { AddEmail } from "../../ui/add-email";
import { Card, Chevron, Row } from "../../ui/rows";
import { Notice } from "../../ui/notice";
import { SignInAgain } from "../../ui/sign-in-again";
import { SyncChip } from "../../ui/sync-chip";
import { Field } from "../../ui/field";
import { Text } from "../../ui/text";

// What the person reads and cannot change: a line, its name at the left and what it is at the
// right, or at the largest text under it. An address breaks after its @ alone.
function FactRow({
  testID,
  label,
  value,
  help,
}: {
  testID: string;
  label: string;
  value: string;
  help?: string;
}) {
  const huge = useLayout().text === "huge";
  return (
    <Row
      testID={testID}
      accessible
      accessibilityLabel={[`${label}: ${value}`, help].filter(Boolean).join(". ")}
      style={styles.factRow}
    >
      <View style={!huge && styles.fact}>
        <Text style={styles.factName}>{label}</Text>
        <Text style={[text.body, !huge && styles.factValue]}>{breakable(value)}</Text>
      </View>
      {help !== undefined && <Text style={text.secondary}>{help}</Text>}
    </Row>
  );
}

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
  // A worker's name is the office's, as both addresses are: in the band alone, and no Save.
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
  const [adding, setAdding] = useState(false);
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
    if (keyBusy || who === null || session === null || session === undefined) return;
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
  const huge = useLayout().text === "huge";
  const shownName = name.trim() === "" ? null : name;
  const mayAdd = loaded && !hasEmail && api !== null;
  const lock = t.biometric.meLabel(t.biometric.names[biometrics.name]);
  const unsent = records.filter(waits).length;
  return (
    <Screen
      testID="me"
      band={
        <Band title={t.me.title} beside={admin ? undefined : <SyncChip />}>
          <Fact testID={admin ? undefined : "me-name"} style={type.heading as TextStyle}>
            {shownName}
          </Fact>
        </Band>
      }
    >
      {/* The page scrolls clear of the keyboard, so Save is never under it: on iOS by the
          scroll view's own insets; on Android, where that prop does nothing, by padding the
          keyboard's height under the page. */}
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "android" ? "padding" : undefined}
      >
        <Page
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.groups}>
            {/* At the largest text the band holds only its title. */}
            {huge && !admin && shownName !== null && (
              <Text testID="me-name" style={text.heading}>
                {shownName}
              </Text>
            )}
            <Labelled label={t.me.language}>
              <Pair
                sides={languagePair(language).map(({ value, selected }) => ({
                  testID: `language-${value}`,
                  label: value === "en" ? t.me.english : t.me.spanish,
                  selected,
                  onPress: () => setLanguage(value),
                }))}
              />
            </Labelled>

            {admin && (
              <Labelled label={t.me.name}>
                <View style={!huge && styles.nameLine}>
                  <Field
                    testID="me-name"
                    accessibilityLabel={t.me.name}
                    accessibilityLanguage={speech}
                    style={[styles.input, !huge && styles.fill]}
                    value={name}
                    onChangeText={setName}
                    maxLength={120}
                    autoCapitalize="words"
                    autoComplete="name"
                    textContentType="name"
                  />
                  <View style={huge ? styles.saveUnder : styles.save}>
                    <Button
                      testID="me-save"
                      kind="secondary"
                      label={t.me.save}
                      spoken={busy ? t.saving : undefined}
                      disabled={busy || !loaded || refused || name.trim() === ""}
                      onPress={() => void save()}
                    />
                  </View>
                </View>
                {note === "saved" && (
                  <Text
                    testID="me-saved"
                    accessibilityLiveRegion="polite"
                    style={[text.secondary, { color: color.doneInk }]}
                  >
                    {t.me.saved}
                  </Text>
                )}
                {/* No answer came: nothing is known to be wrong. */}
                {note === "failed" && (
                  <Notice flag testID="me-failed" accessibilityLiveRegion="polite">
                    {t.me.saveFailed}
                  </Notice>
                )}
              </Labelled>
            )}

            <View style={styles.group}>
              <Text style={text.label} accessibilityRole="header">
                {t.me.signInHow}
              </Text>
              {(signIn.length > 0 || mayAdd || key !== "absent") && (
                <Card>
                  {/* Only the office (or TRADER's support, for an admin) changes how a person
                      signs in. */}
                  {signIn.map((row) => (
                    <FactRow
                      key={row.kind}
                      testID={`me-sign-in-${row.kind}`}
                      label={row.kind === "phone" ? t.me.number : t.me.email}
                      value={row.value}
                      help={
                        row.changedBy === "support"
                          ? breakable(t.me.signInBySupport)
                          : undefined
                      }
                    />
                  ))}
                  {mayAdd && (
                    <Row
                      testID="add-email"
                      accessibilityRole="button"
                      accessibilityLabel={t.addEmail.title}
                      onPress={() => setAdding(true)}
                      style={styles.addRow}
                    >
                      <Text style={[text.body, styles.fill]}>{t.addEmail.title}</Text>
                      <Chevron />
                    </Row>
                  )}
                  {/* The whole row is the switch, its id where it stands: the phone's own, at
                      its end, is under the size of a target and only drawn. */}
                  {key !== "absent" && (
                    <Row
                      testID={`biometric-me-${key}`}
                      accessibilityRole="switch"
                      accessibilityLabel={lock}
                      accessibilityHint={t.biometric.meKept}
                      accessibilityState={{ checked: key === "on", disabled: keyBusy }}
                      onPress={() => void setKeyOn(key !== "on")}
                      style={styles.lock}
                    >
                      <View style={styles.lockLine}>
                        <Text style={[text.body, styles.fill]}>{lock}</Text>
                        <View
                          pointerEvents="none"
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                        >
                          <Switch
                            value={key === "on"}
                            disabled={keyBusy}
                            trackColor={SWITCH.track}
                            thumbColor={SWITCH.thumb}
                          />
                        </View>
                      </View>
                      <Text style={text.secondary}>
                        {`${key === "on" ? t.biometric.meOn : t.biometric.meOff} ${t.biometric.meKept}`}
                      </Text>
                    </Row>
                  )}
                  {keyFailed && (
                    <Row style={styles.lock}>
                      <Notice testID="biometric-me-failed">{t.biometric.failed}</Notice>
                    </Row>
                  )}
                </Card>
              )}
              {!admin && signIn.length > 0 && (
                <Text style={text.secondary}>
                  {hasEmail ? t.me.byOffice : t.me.byOfficeNumber}
                </Text>
              )}
              {/* The server refuses the sign-in, whatever was loaded before: an admin's card
                  has its own way back in; a worker gets the words and the button of the
                  chip's sheet. Trying again would be refused the same. */}
              {(refused || contact === "failed") && (
                <>
                  {admin && (refused || keptContact !== null) ? (
                    <KeptOffline
                      name="me"
                      at={keptContact === null ? null : mine.at}
                      timeZone={snapshot?.data.company.timezone ?? "UTC"}
                      nothing={t.me.notLoaded}
                    />
                  ) : (
                    <Notice
                      flag
                      testID={refused ? "me-sign-in-ended" : "me-not-loaded"}
                      accessibilityLiveRegion="polite"
                    >
                      {refused ? t.sync.signInAgain : t.me.notLoaded}
                    </Notice>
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
            </View>

            {/* The clock by notification: a worker's only, and the office's to turn on and
                off. One line says where it stands; turned on and not set up on this phone,
                a card with the way to its page, greyed with its reason where the page cannot
                help yet. */}
            {arrival.status.shown && arrival.status.state !== "setUp" && (
              <Text testID={`arrival-me-${arrival.status.state}`} style={text.secondary}>
                {arrival.status.state === "on" ? t.arrival.me.on : t.arrival.me.off}
              </Text>
            )}
            {arrival.status.shown && arrival.status.state === "setUp" && (
              <Card>
                <Row style={styles.setUp}>
                  <View style={styles.setUpWords}>
                    <Text testID="arrival-me-setUp" style={text.body}>
                      {t.arrival.me.setUp}
                    </Text>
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
                  </View>
                  <Button
                    testID="arrival-me-set-up"
                    kind="secondary"
                    label={t.arrival.me.setUpAction}
                    disabled={arrival.status.why !== null}
                    onPress={() => router.push("/arrival-page")}
                  />
                </Row>
              </Card>
            )}

            {/* Shift reminders are always on; the phone's own refusal is the one way off. */}
            {reminders.refused && (
              <Notice flag testID="reminders-refused">
                {t.reminders.refused}
              </Notice>
            )}

            {locationRowShown && (
              <Labelled label={t.locationPage.title}>
                <Notice flag testID="location-me-help">
                  {t.locationPage.meHelp}
                </Notice>
                <Button
                  testID="location-me-open"
                  kind="secondary"
                  label={t.locationPage.meOpen}
                  onPress={() => router.push("/location-page")}
                />
              </Labelled>
            )}

            <View style={styles.out}>
              {unsent > 0 && (
                <Notice flag testID="sign-out-unsent">
                  {t.me.unsentKept(unsent)}
                </Notice>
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
                style={text.secondary}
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
                <Text testID="me-reported" style={text.secondary}>
                  {t.me.testReportSent}
                </Text>
              )}
            </View>
          </View>
        </Page>
      </KeyboardAvoidingView>
      {api !== null && (
        <AddEmail
          api={api}
          visible={adding}
          onClose={() => setAdding(false)}
          // The loader asks only until its first answer: the added email is read here.
          onAdded={() =>
            void heard(api.me.get.query())
              .then((contact) => setSignIn(signInRows(contact)))
              .catch(() => setContact("failed"))
          }
        />
      )}
    </Screen>
  );
}

// The phone's own switch in the app's colours: on, their navy; off, an iPhone draws its own
// grey, and Android's, with its round part white, needs a darker one to be seen.
const SWITCH = {
  track: {
    true: color.brandNavy,
    ...(Platform.OS === "android" && { false: color.muted }),
  },
  thumb: Platform.OS === "android" ? color.surface : undefined,
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  groups: { gap: space[6] },
  group: { gap: space[2] },
  nameLine: { flexDirection: "row", gap: space[2] },
  save: { minWidth: size.cancel },
  saveUnder: { paddingTop: space[2] },
  input: {
    minHeight: size.target,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
    color: color.ink,
    fontSize: type.body.fontSize,
  },
  factRow: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: space[1],
    minHeight: size.primary,
  },
  fact: { flexDirection: "row", flexWrap: "wrap", columnGap: space[3] },
  factName: { ...(type.body as TextStyle), color: color.inkSecondary },
  factValue: { flexGrow: 1, flexShrink: 1, textAlign: "right" },
  addRow: { minHeight: size.primary },
  lock: { flexDirection: "column", alignItems: "stretch", gap: space[1] },
  lockLine: { flexDirection: "row", alignItems: "center", gap: space[3] },
  setUp: { flexDirection: "column", alignItems: "stretch", gap: space[3] },
  setUpWords: { gap: space[1] },
  out: { gap: space[3] },
});
