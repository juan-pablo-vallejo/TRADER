// The sign-in screen. Apple's button shows on an iPhone because Apple's App Review rule 4.8
// asks an app that offers Google's sign-in to offer Apple's too. The steps are
// sign-in-steps.ts, over the provider it is handed (sign-in-provider.ts): Clerk's, or the
// development stand-in. Nobody signs up here: an address or an account no company has added
// is told to ask the office, by the provider or by the server. Clerk's prebuilt native
// screens are not used: they are in beta, and their language would not follow the app's own
// choice. After a wrong code the keyboard stays and the field keeps its focus.
//
// The number or email a code sign-in was admitted for is kept on the phone and offered the
// next time, through a sign-out, until the person chooses a different one
// (sign-in-steps.ts, keptOf). One button of a step is red: the phone's own lock where this
// phone holds a key, else the code; on the code page Sign in or, the code expired, Send
// another code (redButton). It stands on the page; Send another code, and at the phone's
// largest text every step's, stands at the foot of the screen, over the keyboard.
//
// The band takes the height the first step leaves it, so that everything is in view on a
// phone of any height, and holds the way to the other language, which is kept as Me keeps it.
// With the keyboard up the page scrolls until the field, its label and the button under it
// stand clear of it (ui/scrolled.ts).
//
// Google's button carries Google's "G" in its standard colors on white, at the size of
// Google's own assets: "The button must always include the standard color for the Google
// "G"", and the rules are for "your website or app", with a padding for iOS and one for
// Android (Google's page, read 2026-11-25). The page is
// https://developers.google.com/identity/branding-guidelines, and the mark is cut from its
// download bundle (assets/google).
import { SIGN_IN_CODE_LENGTH, type SignInIdentifier } from "@trader/api/contract";
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from "expo-apple-authentication";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type StyleProp,
  StyleSheet,
  type TextInput,
  View,
  type TextStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { createApi } from "../api";
import {
  offersBiometric,
  offersKeySignIn,
  keyCheck,
  keyIsGone,
  revokesKey,
  type SignedInBy,
} from "../biometric-rules";
import { DECLINED_BY, KEY_FOR, KEY_MADE_AT, useBiometrics } from "../biometrics";
import { LAST_ADDRESS } from "../key-store";
import { announce, felt } from "../feedback";
import { breakable, NBSP } from "../format";
import { useSpeech, useStrings } from "../i18n";
import type { Catalog } from "../i18n/catalog";
import { speechLanguage } from "../i18n/preferred";
import { headersFor, useSession, type Session } from "../session";
import {
  demoDoor,
  FIELD,
  fieldAtFault,
  keepsKeyboard,
  keptFrom,
  keptOf,
  redButton,
  resend,
  secondsLeft,
  sendCode,
  socialSignIn,
  verifyCode,
  type Form,
  type Note,
  type Provider,
  type Social,
  type Step,
} from "../sign-in-steps";
import { signInRefused } from "../sync/failures";
import { useLayout } from "../layout";
import { deviceStore } from "../store/device";
import { border, color, grows, icon, size, space, time, type } from "../theme";
import { Button, Labelled, text } from "./controls";
import { Mark } from "./mark";
import { Field } from "./field";
import { Foot, useFootRoom } from "./foot";
import { Notice } from "./notice";
import { Press } from "./press";
import { useClearField, useEdges } from "./scrolled";
import { Text } from "./text";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- React Native's way to name a bundled image
const googleG = require("../../assets/google/g.png") as number;

// The heading's hyphen does not break: "Team sign-in" wraps between its words, never
// inside one.
const unbroken = (heading: string) => heading.replace(/-/g, "\u2011");
// How far the 32 pt heading grows with the phone's text size: at the largest, a word still
// fits the line.
const HEADING_GROWS = 1.5;
// And the other language's name: hardly at all where it stands in the band's corner, beside
// the mark; with the heading where it has a line to itself or shares the mark's.
const LANGUAGE_GROWS = 1.1;

// What the form says for each refusal, in the screen's language. `key` is what the phone's
// lock is called on it.
function sentence(s: Catalog["signIn"], note: Note, key: string): string {
  return {
    unknown: s.notAdded,
    apple_unknown: s.notAddedApple,
    key_gone: s.keyGone(key),
    wrong_code: s.codeWrong,
    expired_code: s.codeExpired,
    too_many: s.tooMany,
    locked: s.locked,
    failed: s.failed,
    bad_address: s.badAddress,
    bad_demo: s.badDemo,
  }[note];
}

// A sign-in number as people read it, (401) 555-0108, never broken at its space or its hyphen.
const shown = (e164: string) =>
  unbroken(`(${e164.slice(2, 5)})${NBSP}${e164.slice(5, 8)}-${e164.slice(8)}`);

export function PhoneSignIn({
  apiUrl,
  provider,
  standIn = false,
}: {
  apiUrl: string;
  provider: Provider;
  // The development stand-in is the provider: said on the screen, with its code.
  standIn?: boolean;
}) {
  const { t } = useStrings();
  const speech = useSpeech();
  const s = t.signIn;
  const codeField = useRef<ComponentRef<typeof TextInput>>(null);
  const { signIn: keep, left } = useSession();
  const router = useRouter();
  const [form, setForm] = useState<Form>(FIELD);
  const [note, setNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const [code, setCode] = useState("");
  const [demoPhone, setDemoPhone] = useState("");
  const [demoCode, setDemoCode] = useState("");
  const [trouble, setTrouble] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const biometrics = useBiometrics();
  const layout = useLayout();
  const huge = layout.text === "huge";
  const { top } = useSafeAreaInsets();
  const { below, handlers, at } = useEdges();
  // From the field's label to the button under it. At the largest text the button is at the
  // foot, and the field alone is brought clear.
  const group = useRef<ComponentRef<typeof View>>(null);
  const { scroller, clear } = useClearField(at, huge ? undefined : group);
  // Whether the person is at the code's field: a tap, a letter or a focus that comes to it. Not
  // the focus Android hands back by itself, on a phone worked by keys, as the app puts the
  // keyboard away.
  const [typing, setTyping] = useState(false);
  const putAway = useRef(0);
  const room = useFootRoom();
  const words = (which: Note) => sentence(s, which, t.biometric.names[biometrics.name]);
  // Whether this phone holds a key that signs someone in: asked as the screen opens, and
  // again once Clerk has loaded, before which it cannot tell (biometrics.ts).
  const [keyReady, setKeyReady] = useState(false);
  // The address the last code sign-in here was for, until a different one is asked for.
  const [kept, setKept] = useState<SignInIdentifier | null>(null);
  // Good news a step told: another code went out.
  const [said, setSaid] = useState<"new_code" | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const reason = await biometrics.availability();
      const keyFor = await deviceStore.read(KEY_FOR);
      const last = keptFrom(await deviceStore.read(LAST_ADDRESS));
      if (!live) return;
      setKeyReady(offersKeySignIn(reason, keyFor));
      setKept(last);
    })();
    return () => {
      live = false;
    };
  }, [biometrics]);

  // The resend countdown ticks only while there is one to show.
  const waiting = form.at === "code" ? secondsLeft(form.sentAt, now) : 0;
  useEffect(() => {
    if (waiting <= 0) return;
    const tick = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(tick);
  }, [waiting, now]);

  // One step at a time: busy while it runs, and whatever it threw said as a failure.
  const run = async (
    step: () => Promise<Step | "complete" | "incomplete">,
    to: SignInIdentifier | null = null,
    by: SignedInBy = "code",
  ) => {
    setBusy(true);
    setNote(null);
    setSaid(null);
    try {
      await left();
      const done = await step();
      if (done === "incomplete") return;
      if (done === "complete") {
        await admit(await provider.finish(to), by, to);
        return;
      }
      // A refused code is cleared, and so is any code when the step changes.
      if (done.form.at !== form.at || done.note !== null) setCode("");
      setForm(done.form);
      setNote(done.note);
      if (done.said === "new_code") {
        setSaid("new_code");
        announce(s.codeResent);
        codeField.current?.focus();
      }
      if (done.note !== null) {
        felt("error");
        announce(words(done.note));
        // Where typing again helps, a wrong code above all, the field keeps the keyboard;
        // where it cannot, the keyboard goes (sign-in-steps.ts, keepsKeyboard).
        if (keepsKeyboard(done.note)) codeField.current?.focus();
        else {
          putAway.current = Date.now();
          Keyboard.dismiss();
          setTyping(false);
        }
      }
      setNow(Date.now());
    } catch {
      setNote("failed");
      felt("error");
      announce(s.failed);
    } finally {
      setBusy(false);
    }
  };

  // The phone's key signs nobody in any more: not offered here, and nobody's in Me. The next
  // sign-in by a code is offered a new one.
  const dropKey = async () => {
    await deviceStore.write(KEY_FOR, null);
    await deviceStore.write(KEY_MADE_AT, null);
    setKeyReady(false);
  };

  // Every way in ends here. The provider has a session: ask the server whether a company
  // has added this person, which is the server's to say. Refused after a sign-in by the key
  // (deactivated, no longer added by a company, or the address changed since the key was
  // made), the key goes too. Admitted after a code, a phone that can is offered a key;
  // everyone else goes to Today.
  const admit = async (
    session: Session,
    by: SignedInBy,
    to: SignInIdentifier | null = null,
  ) => {
    let who: string;
    try {
      const check = keyCheck(by, await deviceStore.read(KEY_MADE_AT));
      who = (await createApi(apiUrl, () => headersFor(session)).me.get.query(check)).id;
    } catch (error) {
      const refused = signInRefused(error);
      if (refused) {
        if (revokesKey(by)) {
          await biometrics.revokeHere();
          await dropKey();
        }
        await provider.forgetStale();
        setForm(FIELD);
      }
      setNote(refused ? "unknown" : "failed");
      felt("error");
      announce(refused ? s.notAdded : s.failed);
      return;
    }
    // Android can leave the keyboard up over the page that follows, its field gone; the
    // iPhone takes it down with the field.
    if (Platform.OS === "android") Keyboard.dismiss();
    await keep(session);
    // Admitted by a code: its address is offered here the next time.
    if (by === "code" && to !== null) await deviceStore.write(LAST_ADDRESS, keptOf(to));
    if (by === "code") {
      const offered = offersBiometric({
        by,
        reason: await biometrics.availability(),
        keyFor: await deviceStore.read(KEY_FOR),
        declinedBy: await deviceStore.read(DECLINED_BY),
        who,
      });
      if (offered) {
        router.replace({ pathname: "/biometric-offer", params: { who } });
        return;
      }
    }
    router.replace("/today");
  };

  // Google or Apple: a session from the provider's own sheet, or why not.
  const withSocial = async (kind: Social) => {
    setBusy(true);
    setNote(null);
    try {
      await left();
      const done = await socialSignIn(provider, kind, typed);
      if ("session" in done) await admit(done.session, kind);
      else {
        setNote(done.note);
        // A sheet the person closed says nothing.
        if (done.note !== null) {
          felt("error");
          announce(words(done.note));
        }
      }
    } catch {
      setNote("failed");
      felt("error");
      announce(s.failed);
    } finally {
      setBusy(false);
    }
  };

  // The phone's own lock. A sheet the person closed says nothing.
  const withKey = async () => {
    setBusy(true);
    setNote(null);
    try {
      await left();
      await provider.forgetStale();
      const signedIn = await biometrics.signIn();
      if (signedIn.ok) await admit(signedIn.session, "biometric");
      else if (!signedIn.cancelled) {
        const gone = keyIsGone(signedIn.refused, await biometrics.availability());
        if (gone) await dropKey();
        const why: Note = gone ? "key_gone" : signedIn.note;
        setNote(why);
        felt("error");
        announce(words(why));
      }
    } catch {
      setNote("failed");
      felt("error");
      announce(s.failed);
    } finally {
      setBusy(false);
    }
  };

  // The keyboard goes as the code is asked for, so the answer under the button is seen.
  const send = () => {
    Keyboard.dismiss();
    void run(() => sendCode(provider, typed, Date.now()));
  };
  const sendToKept = () => {
    if (kept !== null) void run(() => sendCode(provider, keptOf(kept), Date.now()));
  };
  // A different number or email: the kept one goes from the phone, and the field shows.
  const forget = () => {
    setKept(null);
    setNote(null);
    void deviceStore.write(LAST_ADDRESS, null);
  };
  const red = redButton(form, { keyReady, note, typing });
  const check = (entered: string) => {
    if (form.at !== "code") return;
    void run(() => verifyCode(provider, form, entered), form.to);
  };
  const demo = () =>
    void run(
      () =>
        demoDoor(
          provider,
          async (phone, given) => {
            const answer = await createApi(apiUrl, async () => ({})).demo.signIn.mutate({
              phone,
              code: given,
            });
            return answer.result === "ticket" ? { ticket: answer.ticket } : null;
          },
          demoPhone,
          demoCode,
        ),
      null,
      "demo",
    );
  const back = () => {
    setForm(FIELD);
    setNote(null);
    setCode("");
    setDemoCode("");
  };

  // A refusal sits right under the field it is about, where the sentence about the code was.
  const noteLine = note !== null && (
    <Notice testID="sign-in-note" accessibilityRole="alert">
      {words(note)}
    </Notice>
  );
  const edge = (held: string) => fieldAtFault(note, held) && styles.fault;

  // Each step's own buttons; the red one of the step on the screen is `mainButton`.
  const withLock = keyReady && (
    <Button
      testID="sign-in-key"
      kind={red === "key" ? "primary" : "secondary"}
      label={s.keySignIn(t.biometric.names[biometrics.name])}
      disabled={busy}
      onPress={() => void withKey()}
    />
  );
  const sendIt =
    kept !== null ? (
      <Button
        testID="sign-in-send-last"
        kind={red === "send" ? "primary" : "secondary"}
        whole
        label={
          busy
            ? s.sending
            : kept.kind === "phone"
              ? s.sendToNumber(shown(kept.phone))
              : s.sendToEmail(breakable(kept.email))
        }
        spoken={
          busy || kept.kind === "phone"
            ? undefined
            : s.sendToEmail(kept.email).replace("\n", " ")
        }
        disabled={busy}
        onPress={sendToKept}
      />
    ) : (
      <Button
        testID="sign-in-send"
        kind={red === "send" ? "primary" : "secondary"}
        label={busy ? s.sending : s.send}
        disabled={busy}
        onPress={send}
      />
    );
  const verify = (
    <Button
      testID="sign-in-verify"
      label={busy && code.length === SIGN_IN_CODE_LENGTH ? s.checking : s.submit}
      disabled={busy || code.length < SIGN_IN_CODE_LENGTH}
      onPress={() => check(code)}
    />
  );
  const again = () => {
    if (form.at === "code") void run(() => resend(provider, form, Date.now()));
  };
  const sendAnother = (
    <Button
      testID="sign-in-resend"
      label={waiting > 0 ? s.resendIn(waiting) : s.resend}
      disabled={busy || waiting > 0}
      onPress={again}
    />
  );
  const submitDemo = (
    <Button
      testID="sign-in-demo-submit"
      label={busy ? s.checking : s.demoSubmit}
      disabled={busy}
      onPress={demo}
    />
  );
  const mainButton = {
    key: withLock,
    send: sendIt,
    verify,
    resend: sendAnother,
    demo: submitDemo,
  }[red];
  const atFoot = huge || red === "resend";
  // A step's button in its place on the page, unless it stands at the foot.
  const inPlace = (button: typeof mainButton) =>
    atFoot && button === mainButton ? null : button;

  const troubleLink = (
    <TextButton
      testID="sign-in-trouble"
      label={s.trouble}
      disabled={false}
      expanded={trouble}
      onPress={() => setTrouble(!trouble)}
    />
  );
  // A field, its label and what is under it, closer on a low screen.
  const grouped = [styles.group, layout.low && styles.groupLow];

  return (
    <SafeAreaView testID="sign-in" style={styles.screen} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      {/* The page stands on the keyboard, and a foot between the two. */}
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <ScrollView
          ref={scroller}
          {...handlers}
          onLayout={(event) => {
            handlers.onLayout(event);
            clear();
          }}
          style={styles.page}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          // Dragged away, the keyboard shows what is under it: the trouble lines.
          keyboardDismissMode="on-drag"
        >
          {/* The navy scrolls with the page: the field below must come into view. */}
          {form.at === "field" ? (
            <View
              style={[
                styles.band,
                huge
                  ? styles.bandHuge
                  : [styles.bandTall, { maxHeight: size.bandTall - top }],
              ]}
            >
              <View style={huge ? styles.bandLine : styles.bandMiddle}>
                {layout.text === "large" && <OtherLanguage />}
                <Mark side={layout.mark} />
                {huge && <OtherLanguage />}
              </View>
              {layout.text === "default" && (
                <View style={styles.corner}>
                  <OtherLanguage />
                </View>
              )}
              <View>
                {!huge && <Company style={[styles.company, styles.centred]} />}
                <Text
                  style={[styles.heading, !huge && styles.centred]}
                  accessibilityRole="header"
                  accessibilityLabel={s.title}
                  maxFontSizeMultiplier={HEADING_GROWS}
                >
                  {unbroken(s.title)}
                </Text>
              </View>
            </View>
          ) : (
            <View style={[styles.band, styles.bandBeside]}>
              {!huge && !layout.low && <Mark side={size.markLow} />}
              <View style={styles.fill}>
                {!huge && !layout.low && <Company style={styles.companySmall} />}
                <Text
                  style={styles.heading}
                  accessibilityRole="header"
                  maxFontSizeMultiplier={HEADING_GROWS}
                >
                  {form.at === "code" ? s.codeTitle : s.demo}
                </Text>
              </View>
            </View>
          )}
          <View
            style={[
              styles.content,
              layout.low && styles.groupLow,
              { paddingBottom: atFoot ? space[4] : room },
            ]}
            onFocus={clear}
          >
            {form.at === "field" && (
              <>
                <View style={[styles.ways, layout.low && styles.waysLow]}>
                  {inPlace(withLock)}
                  <Button
                    testID="sign-in-google"
                    kind="secondary"
                    label={s.google}
                    mark={
                      <Image
                        source={googleG}
                        style={styles.googleG}
                        accessible={false}
                        accessibilityElementsHidden
                        importantForAccessibility="no"
                      />
                    }
                    disabled={busy}
                    onPress={() => void withSocial("google")}
                  />
                  {/* Apple's own button, in its words and drawing, as its guidelines ask. */}
                  {Platform.OS === "ios" && (
                    <View testID="sign-in-apple" style={styles.apple}>
                      <AppleAuthenticationButton
                        buttonType={AppleAuthenticationButtonType.CONTINUE}
                        buttonStyle={AppleAuthenticationButtonStyle.BLACK}
                        cornerRadius={size.radiusPrimary}
                        style={styles.appleButton}
                        onPress={() => {
                          if (!busy) void withSocial("apple");
                        }}
                      />
                    </View>
                  )}
                </View>
                {/* At the largest text its room goes to the ways in. */}
                {!huge && (
                  <View style={styles.or}>
                    <View style={styles.hair} />
                    <Text style={text.secondary}>{s.or}</Text>
                    <View style={styles.hair} />
                  </View>
                )}
                {kept !== null && (
                  <>
                    <Text testID="sign-in-last" style={text.body}>
                      {kept.kind === "phone" ? s.lastNumber : s.lastEmail}
                    </Text>
                    {noteLine}
                    {inPlace(sendIt)}
                  </>
                )}
              </>
            )}
            {form.at === "field" && kept === null && (
              <View ref={group} collapsable={false} style={grouped}>
                <Labelled label={s.address}>
                  <Field
                    testID="sign-in-address"
                    accessibilityLabel={s.address}
                    accessibilityLanguage={speech}
                    style={[styles.input, layout.low && styles.inputLow, edge(typed)]}
                    // No focus as the screen opens: the keyboard would cover what is above the
                    // field before it has been read, and Send under it.
                    value={typed}
                    onChangeText={setTyped}
                    // Letters, digits and an @: a number and an email are both typed here.
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="username"
                    autoComplete="username"
                    maxLength={254}
                    returnKeyType="go"
                    onSubmitEditing={send}
                  />
                  {noteLine || <Text style={text.secondary}>{s.helper}</Text>}
                </Labelled>
                {inPlace(sendIt)}
              </View>
            )}
            {form.at === "code" && (
              <>
                {form.to.kind === "phone" ? (
                  <Text style={text.body}>{s.codeTexted(shown(form.to.phone))}</Text>
                ) : (
                  <Text
                    style={text.body}
                    accessibilityLabel={`${s.codeEmailed} ${form.to.email}`}
                  >
                    {`${s.codeEmailed}\n`}
                    <Text style={text.bodyStrong}>{breakable(form.to.email)}</Text>
                  </Text>
                )}
                <View ref={group} collapsable={false} style={grouped}>
                  <View style={styles.close}>
                    <View style={styles.apart}>
                      <Text style={text.label}>{s.code}</Text>
                      {red === "verify" && (
                        <Text style={text.secondary}>
                          {s.digits(SIGN_IN_CODE_LENGTH)}
                        </Text>
                      )}
                    </View>
                    <Field
                      testID="sign-in-code"
                      ref={codeField}
                      accessibilityLabel={s.code}
                      accessibilityLanguage={speech}
                      // The texted code is offered above the keyboard, and one tap fills it: iOS
                      // by `oneTimeCode`, Android by `sms-otp`.
                      style={[styles.input, styles.code, edge(code)]}
                      autoFocus
                      onFocus={() => {
                        if (Date.now() - putAway.current > time.settle) setTyping(true);
                      }}
                      onBlur={() => setTyping(false)}
                      onPress={() => setTyping(true)}
                      maxLength={SIGN_IN_CODE_LENGTH}
                      value={code}
                      // Never made read-only while a code is checked: a field that is loses its
                      // focus, and the keyboard goes with it. What is typed meanwhile is ignored.
                      onChangeText={(entered) => {
                        if (busy) return;
                        setTyping(true);
                        const digits = entered
                          .replace(/\D/g, "")
                          .slice(0, SIGN_IN_CODE_LENGTH);
                        setCode(digits);
                        // The last digit sends it: nobody types a code and then looks for a
                        // button.
                        if (digits.length === SIGN_IN_CODE_LENGTH) check(digits);
                      }}
                      keyboardType="number-pad"
                      textContentType="oneTimeCode"
                      autoComplete="sms-otp"
                      returnKeyType="go"
                      onSubmitEditing={() => check(code)}
                    />
                    {noteLine}
                    {said === "new_code" && note === null && (
                      <Text
                        testID="sign-in-resent"
                        style={text.secondary}
                        accessibilityRole="text"
                      >
                        {s.codeResent}
                      </Text>
                    )}
                  </View>
                  {red === "verify" && inPlace(verify)}
                </View>
                <View style={styles.links}>
                  {red === "verify" &&
                    (waiting > 0 ? (
                      <View style={styles.wait}>
                        <Text testID="sign-in-wait" style={styles.waitWords}>
                          {s.resendIn(waiting)}
                        </Text>
                      </View>
                    ) : (
                      <TextButton
                        testID="sign-in-resend"
                        label={s.resend}
                        disabled={busy}
                        onPress={again}
                      />
                    ))}
                  <TextButton
                    testID="sign-in-change"
                    label={s.change}
                    disabled={busy}
                    onPress={back}
                  />
                  {troubleLink}
                </View>
              </>
            )}
            {form.at === "demo" && (
              <>
                <Text style={text.body}>{s.demoHelp}</Text>
                <View ref={group} collapsable={false} style={grouped}>
                  <Labelled label={s.demoPhone}>
                    <Field
                      testID="sign-in-demo-phone"
                      accessibilityLabel={s.demoPhone}
                      accessibilityLanguage={speech}
                      style={[
                        styles.input,
                        layout.low && styles.inputLow,
                        edge(demoPhone),
                      ]}
                      value={demoPhone}
                      onChangeText={setDemoPhone}
                      keyboardType="phone-pad"
                      textContentType="telephoneNumber"
                      autoComplete="tel"
                    />
                  </Labelled>
                  <Labelled label={s.demoCode}>
                    <Field
                      testID="sign-in-demo-code"
                      accessibilityLabel={s.demoCode}
                      accessibilityLanguage={speech}
                      style={[
                        styles.input,
                        layout.low && styles.inputLow,
                        note === "bad_demo" && styles.fault,
                      ]}
                      value={demoCode}
                      onChangeText={setDemoCode}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                      returnKeyType="go"
                      onSubmitEditing={demo}
                    />
                  </Labelled>
                  {noteLine}
                  {inPlace(submitDemo)}
                </View>
                <View style={styles.links}>
                  <TextButton
                    testID="sign-in-demo-back"
                    label={s.back}
                    disabled={busy}
                    onPress={back}
                  />
                  {troubleLink}
                </View>
              </>
            )}
            {form.at === "field" && (
              <View style={styles.links}>
                {kept !== null && (
                  <TextButton
                    testID="sign-in-different"
                    label={s.change}
                    disabled={busy}
                    onPress={forget}
                  />
                )}
                {/* Side by side where the two fit, else one under the other. */}
                <View style={styles.beside}>
                  {troubleLink}
                  <TextButton
                    testID="sign-in-demo"
                    label={s.demo}
                    disabled={busy}
                    onPress={() => {
                      setNote(null);
                      setForm({ at: "demo" });
                    }}
                  />
                </View>
              </View>
            )}
            {trouble && (
              <View testID="sign-in-trouble-help" style={styles.close}>
                <Text style={text.secondary}>{s.troubleNoCode}</Text>
                <Text style={text.secondary}>{s.troubleNewPhone}</Text>
                <Text style={text.secondary}>{s.troubleNeverInvited}</Text>
              </View>
            )}
            {standIn && (
              <Text testID="sign-in-stand-in" style={text.secondary}>
                {s.developmentOnly}
              </Text>
            )}
          </View>
        </ScrollView>
        {atFoot && (
          <Foot below={below} room={room}>
            {mainButton}
          </Foot>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// The company's name, in its own face.
function Company({ style }: { style: StyleProp<TextStyle> }) {
  return (
    <Text style={style} maxFontSizeMultiplier={grows.display}>
      D{"\u2019"}Sierra Painting
    </Text>
  );
}

// The way to the other language, in its own name and voice: kept on the phone as Me keeps it
// (i18n/index.tsx), and what was typed stays.
function OtherLanguage() {
  const { t, language, setLanguage } = useStrings();
  const most = useLayout().text === "default" ? LANGUAGE_GROWS : HEADING_GROWS;
  const other = language === "en" ? "es" : "en";
  const name = other === "en" ? t.me.english : t.me.spanish;
  return (
    <Press
      testID="sign-in-language"
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityLanguage={speechLanguage(other)}
      // The whole page is seen in its new language, with its button, not half of it over the keys.
      onPress={() => {
        Keyboard.dismiss();
        setLanguage(other);
      }}
      ring="white"
      style={({ pressed }) => [styles.language, pressed && styles.languagePressed]}
    >
      <Ionicons
        name="globe-outline"
        size={icon.line}
        color={color.onAction}
        allowFontScaling
        maxFontSizeMultiplier={most}
      />
      <Text maxFontSizeMultiplier={most} style={styles.languageName}>
        {name}
      </Text>
    </Press>
  );
}

// What else can be done on a step: a button that reads as a link, 48 pt tall.
function TextButton({
  testID,
  label,
  disabled,
  onPress,
  expanded,
}: {
  testID: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
  expanded?: boolean;
}) {
  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled, ...(expanded !== undefined && { expanded }) }}
      disabled={disabled}
      onPress={onPress}
      // A function, so that a press draws no tint: its words begin at the tint's own edge.
      style={() => styles.textButton}
    >
      {/* Keyed by its state: Android draws a style that changes back without its
          underline, and a fresh label is drawn whole. */}
      <Text
        key={disabled ? "off" : "on"}
        style={[styles.textButtonLabel, disabled && styles.textButtonDisabled]}
      >
        {label}
      </Text>
    </Press>
  );
}

// On the navy, in Bodoni Moda, which draws its own weight: one asked of it as well would be
// faked.
const bodoni = {
  color: color.onAction,
  fontFamily: "BodoniModa_700Bold",
  fontWeight: "normal",
} as const;

const styles = StyleSheet.create({
  // The navy runs up under the clock; the page below it is the app's own.
  screen: { flex: 1, backgroundColor: color.brandNavy },
  fill: { flex: 1 },

  // Their navy, under the clock. On the first step it takes what the page leaves it, with the
  // mark, their name and the heading in its middle; at the largest text the mark and the
  // language are one line over the heading. On the others the heading stands beside the mark.
  band: { paddingHorizontal: space[4], backgroundColor: color.brandNavy },
  bandTall: {
    flexGrow: 1,
    justifyContent: "center",
    gap: space[3],
    paddingVertical: space[1],
  },
  bandHuge: { gap: space[2], paddingTop: space[2], paddingBottom: space[4] },
  bandLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginRight: -space[2],
  },
  bandMiddle: { alignItems: "center" },
  bandBeside: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[4],
  },
  corner: { position: "absolute", top: 0, right: space[2] },
  language: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: space[2],
    paddingHorizontal: space[2],
    borderRadius: size.radiusCard,
  },
  languagePressed: { backgroundColor: color.actionPressed },
  languageName: { ...(type.bodyStrong as TextStyle), color: color.onAction },
  heading: {
    ...type.signInHeading,
    ...(Platform.OS === "android" && type.signInHeadingAndroid),
    ...bodoni,
  },
  company: { ...type.company, ...bodoni },
  companySmall: { ...type.companySmall, ...bodoni },
  centred: { textAlign: "center" },

  page: { flex: 1, backgroundColor: color.brandNavyTint },
  scroll: { flexGrow: 1 },
  content: { padding: space[4], gap: space[4] },
  group: { gap: space[4] },
  groupLow: { gap: space[3] },
  ways: { gap: space[3] },
  waysLow: { gap: space[2] },
  close: { gap: space[2] },
  apart: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: space[2],
  },
  input: {
    minHeight: size.primary,
    paddingHorizontal: space[3],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
    color: color.ink,
    fontSize: type.code.fontSize,
  },
  inputLow: { minHeight: size.fieldLow },
  // What was refused is in the field.
  fault: { borderWidth: border.focus, borderColor: color.problemInk },
  code: {
    minHeight: size.codeField,
    letterSpacing: type.code.letterSpacing,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  // Each link has 48 points of its own, so they need no gap between them.
  links: { marginVertical: -space[2] },
  beside: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: space[4],
  },
  wait: { minHeight: size.target, justifyContent: "center" },
  // Figures of one width: as it counts, the line does not wrap and unwrap over the links.
  waitWords: {
    ...(type.body as TextStyle),
    color: color.inkSecondary,
    fontVariant: ["tabular-nums"],
  },
  // A word or two that reads as a link, on a 48-point target both ways: "Back" alone is
  // narrower than that.
  textButton: {
    minHeight: size.target,
    minWidth: size.target,
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  textButtonLabel: {
    ...(type.bodyStrong as TextStyle),
    color: color.action,
    textDecorationLine: "underline",
  },
  // Disabled while a request is out: muted, and still underlined, so the link looks the same
  // once it comes back (Android redraws it without its underline).
  textButtonDisabled: { color: color.muted },
  // Google's "G" at its own assets' size, 20 pt, in a secondary button (size.target).
  googleG: { width: icon.line, height: icon.line },
  apple: { minHeight: size.target },
  appleButton: { height: size.target, width: "100%" },
  or: { flexDirection: "row", alignItems: "center", gap: space[3] },
  hair: { flex: 1, height: border.hairline, backgroundColor: color.border },
});
