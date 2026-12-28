// Me: the language; how the person signs in, in one card: their number, their email and Face
// ID or fingerprint on this phone; the way back to "Location at the clock" for a worker who
// closed it; for a worker, where the clock by notification stands, which the office turns on,
// and while it waits to be set up on this phone, the way there (arrival.tsx); the way out, and
// the build they are on. A worker's name, in the band, and addresses are the office's, read
// here as lines; an admin writes their own name (`me.update`). A person whose login has no
// email may add one, proved by a code mailed to it, in a sheet (ui/add-email.tsx). Every row
// has its place from the first frame, at its own height, a still bar in it until its answer
// (me.ts, awaitedRows); the phone's lock goes once the phone has said that it has none.
//
// The contact phone comes from the server alone: asked as Me comes into focus and as the app
// comes back, until it has answered once (me.ts); not loaded, it says why and offers Try
// again. A sign-in the server refuses is said as such, with Sign in again, and never as the
// connection. Saving needs a connection and says so when it has none; what became of it goes
// at the name's next letter. The switch shows what the phone keeps, never the press: refused,
// it stays off and says so. A verdict is said aloud as it is shown (feedback.ts). Signing out
// never discards an entry: what has not been sent stays in the outbox under its owner and goes
// when they sign in again, and the screen says so once, over Sign in again or before the
// button.
import { useFocusEffect, useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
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
import { breakable, NBSP, wholePhone } from "../../format";
import { useSpeech, useStrings } from "../../i18n";
import {
  awaitedRows,
  contactLoader,
  languagePair,
  signInRows,
  type SignInRow,
} from "../../me";
import { useReminders } from "../../reminders";
import { reportOnPurpose, reportsOnPurpose } from "../../report";
import { showsLocationRow } from "../../location";
import { headersFor, providerAddresses, useSession } from "../../session";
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
import { StillRow } from "../../ui/still";
import { SyncChip } from "../../ui/sync-chip";
import { Field } from "../../ui/field";
import { Text } from "../../ui/text";

// What the person reads and cannot change: a line, its name at the left and what it is at the
// right, or at the largest text under it. An address breaks after its @ alone, and a number
// nowhere: with no room beside its name it stands under it.
function FactRow({
  testID,
  label,
  value,
  number,
  help,
}: {
  testID?: string;
  label: string;
  value: string;
  number: boolean;
  help?: string;
}) {
  const layout = useLayout();
  const under = layout.text === "huge" || (number && !layout.beside([[label, value]]));
  return (
    <Row
      testID={testID}
      accessible
      accessibilityLabel={[`${label}: ${value}`, help].filter(Boolean).join(". ")}
      style={styles.factRow}
    >
      <View style={!under && styles.fact}>
        <Text style={styles.factName}>{label}</Text>
        <Text style={[text.body, !under && styles.factValue]}>
          {number ? wholePhone(value) : breakable(value)}
        </Text>
      </View>
      {help !== undefined && <Text style={text.secondary}>{help}</Text>}
    </Row>
  );
}

// A row of the card in its place. `still`: its answer is awaited, and it is drawn unseen, for
// its height at every text size, under a still bar.
function Place({ still, children }: { still: boolean; children: ReactNode }) {
  return (
    <View>
      <View
        style={still && styles.unseen}
        aria-hidden={still}
        pointerEvents={still ? "none" : "auto"}
      >
        {children}
      </View>
      {still && <StillRow style={styles.over} />}
    </View>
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
  // The name as the office's system has it, which the band says, and never what is being
  // typed: the pull's; before the first one, and after a save, the answer's.
  const [answered, setAnswered] = useState<string | null>(null);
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
  // be, untold where it cannot say (biometric-rules.ts), and null until it was asked. Sign out
  // leaves it where it is.
  const biometrics = useBiometrics();
  const who = snapshot?.data.me.id ?? null;
  const [key, setKey] = useState<ReturnType<typeof keySwitch> | null>(null);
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
    if (pulledName !== "") setAnswered(null);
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
                setAnswered(state.contact.name);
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
      setAnswered(saved.name);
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

  const asked = contact === "loading" && signIn.length === 0 && !refused;
  const rows = asked
    ? awaitedRows(admin ? "admin" : "worker", session, providerAddresses())
    : signIn;
  const hasEmail = rows.some((row) => row.kind === "email");
  const mayAdd = (loaded || asked) && !hasEmail && api !== null;
  // The lock's row keeps its room until the phone has said. Before the first pull nobody knows
  // whose key it holds, and before the provider has started the phone cannot say: then it is
  // awaited only as long as the rest is.
  const told = key === "on" || key === "off";
  const locks = key !== "absent" && (told || asked || (key === null && who !== null));
  const huge = useLayout().text === "huge";
  const storedName = answered ?? pulledName;
  const shownName = storedName.trim() === "" ? null : storedName;
  const lock = t.biometric.meLabel(t.biometric.names[biometrics.name]);
  const unsent = records.filter(waits).length;
  // A worker is told here that the sign-in was refused, and what waits for the next one.
  const ended = refused && !admin;
  return (
    <Screen
      testID="me"
      band={
        <Band
          title={t.me.title}
          beside={admin ? undefined : <SyncChip title={t.me.title} />}
        >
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
                    frame={!huge && styles.fill}
                    style={styles.input}
                    value={name}
                    onChangeText={(typed) => {
                      setName(typed);
                      setNote(null);
                    }}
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
                      busy={busy}
                      atWork={t.saving}
                      disabled={busy || !loaded || refused || name.trim() === ""}
                      onPress={() => void save()}
                    />
                  </View>
                </View>
                {/* Its line is there from the start, empty. No answer came: nothing is known
                    to be wrong. */}
                {note === "failed" ? (
                  <Notice flag testID="me-failed" accessibilityLiveRegion="polite">
                    {t.me.saveFailed}
                  </Notice>
                ) : (
                  <Text
                    testID={note === null ? undefined : "me-saved"}
                    aria-hidden={note === null}
                    accessibilityLiveRegion="polite"
                    style={[text.secondary, { color: color.doneInk }]}
                  >
                    {note === null ? NBSP : t.me.saved}
                  </Text>
                )}
              </Labelled>
            )}

            <View style={styles.group}>
              <Text style={text.label} accessibilityRole="header">
                {t.me.signInHow}
              </Text>
              {(rows.length > 0 || mayAdd || locks) && (
                <Card>
                  {/* Only the office (or TRADER's support, for an admin) changes how a person
                      signs in. */}
                  {rows.map((row) => (
                    <Place key={row.kind} still={asked}>
                      <FactRow
                        testID={asked ? undefined : `me-sign-in-${row.kind}`}
                        label={row.kind === "phone" ? t.me.number : t.me.email}
                        value={row.value}
                        number={row.kind === "phone"}
                        help={
                          row.changedBy === "support"
                            ? breakable(t.me.signInBySupport)
                            : undefined
                        }
                      />
                    </Place>
                  ))}
                  {mayAdd && (
                    <Place key="add" still={asked}>
                      <Row
                        testID={asked ? undefined : "add-email"}
                        accessibilityRole="button"
                        accessibilityLabel={t.addEmail.title}
                        onPress={() => setAdding(true)}
                        style={styles.addRow}
                      >
                        <Text style={[text.body, styles.fill]}>{t.addEmail.title}</Text>
                        <Chevron />
                      </Row>
                    </Place>
                  )}
                  {/* The whole row is the switch, its id where it stands: the phone's own, at
                      its end, is under the size of a target and only drawn. */}
                  {locks && (
                    <Place key="lock" still={!told}>
                      <Row
                        testID={told ? `biometric-me-${key}` : undefined}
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
                              thumbColor={SWITCH.thumb?.[key === "on" ? "on" : "off"]}
                            />
                          </View>
                        </View>
                        <Text style={text.secondary}>
                          {`${key === "on" ? t.biometric.meOn : t.biometric.meOff} ${t.biometric.meKept}`}
                        </Text>
                      </Row>
                    </Place>
                  )}
                  {keyFailed && (
                    <Row style={styles.lock}>
                      <Notice testID="biometric-me-failed">{t.biometric.failed}</Notice>
                    </Row>
                  )}
                </Card>
              )}
              {!admin && rows.length > 0 && (
                <Text
                  style={[text.secondary, asked && styles.unseen]}
                  aria-hidden={asked}
                >
                  {hasEmail ? t.me.byOffice : t.me.byOfficeNumber}
                </Text>
              )}
              {/* The server refuses the sign-in, whatever was loaded before: an admin's card
                  has its own way back in; a worker gets the words and the button here, which
                  speak of entries only where some wait. Trying again would be refused the
                  same. */}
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
                      {!refused
                        ? t.me.notLoaded
                        : unsent > 0
                          ? t.sync.signInAgain
                          : t.today.nothingLoaded.signIn}
                    </Notice>
                  )}
                  {refused ? (
                    ended && <SignInAgain testID="me-sign-in-again" />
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
              {unsent > 0 && !ended && (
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
// grey. Android's round part is larger than its track, and would be white on the white card:
// off, it is the darker of the two.
const SWITCH = {
  track: {
    true: color.brandNavy,
    ...(Platform.OS === "android" && { false: color.border }),
  },
  thumb: Platform.OS === "android" ? { on: color.surface, off: color.muted } : undefined,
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
  unseen: { opacity: 0 },
  over: { ...StyleSheet.absoluteFill, justifyContent: "center", minHeight: 0 },
  lock: { flexDirection: "column", alignItems: "stretch", gap: space[1] },
  lockLine: { flexDirection: "row", alignItems: "center", gap: space[3] },
  setUp: { flexDirection: "column", alignItems: "stretch", gap: space[3] },
  setUpWords: { gap: space[1] },
  out: { gap: space[3] },
});
