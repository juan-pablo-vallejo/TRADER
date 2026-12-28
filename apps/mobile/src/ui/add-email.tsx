// The sheet from Me's "Add an email", for a person whose login has none (invited by number
// alone): add one, and sign in with it too. Two steps, each one call: the email, to which the
// server mails a code (me.sendEmailCode), then the code (me.addEmail). Only once the code
// comes back is the email the person's; from then on it stands beside the number, and the
// office changes it. A refusal is said in the server's own terms (catalog, addEmail.refused),
// over the button that was pressed, and aloud. The code's step opens said aloud and ready to
// type in, as sign-in's does. Needs a connection: a call that does not go through says so. A
// refused sign-in is Me's to say, with the way back in: the sheet goes.
import { SIGN_IN_CODE_LENGTH, signInIdentifier } from "@trader/api/contract";
import { useRef, useState } from "react";
import { StyleSheet } from "react-native";

import type { Api } from "../api";
import { announce, felt } from "../feedback";
import { breakable } from "../format";
import { useSpeech, useStrings } from "../i18n";
import { settled } from "../sheet-rules";
import { signInRefused } from "../sync/failures";
import { useSync } from "../sync/provider";
import { border, color, size, space, type } from "../theme";
import { Button, Labelled, text } from "./controls";
import { Field, Whole } from "./field";
import { Notice } from "./notice";
import { Sheet, SheetPage } from "./sheet";
import { Text } from "./text";

type Refusal = keyof ReturnType<typeof useStrings>["t"]["addEmail"]["refused"];
type Note = Refusal | "invalid";

// What is wrong with what a field holds: its edge says it too.
const AT_FAULT: Record<"email" | "code", readonly Note[]> = {
  email: ["invalid", "email_taken", "not_sent", "address_held"],
  code: ["wrong_code", "expired"],
};

type Ways = { api: Api; onAdded: () => void; onClose: () => void };

export function AddEmail({ visible, ...ways }: Ways & { visible: boolean }) {
  return (
    <Sheet visible={visible} onClose={ways.onClose}>
      <AddEmailPage {...ways} />
    </Sheet>
  );
}

function AddEmailPage({ api, onAdded, onClose }: Ways) {
  const { t, language } = useStrings();
  const { heard } = useSync();
  const a = t.addEmail;
  const speech = useSpeech();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  // When the last code went out. The keypad comes up under the finger that asked for it: the
  // second of two quick presses is no digit (sheet-rules.ts, settled).
  const sentAt = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  // The code went out and no answer came: the email may be theirs already.
  const [unsure, setUnsure] = useState(false);
  const edge = note !== null && AT_FAULT[step].includes(note) && styles.fault;

  const say = (what: Note) => {
    setNote(what);
    felt("error");
    announce(what === "invalid" ? a.invalid : a.refused[what]);
  };
  // Me says that the sign-in was refused, with the way back. A sheet that goes, for that or
  // done, goes as it stands: its button does not turn back to its act.
  const unanswered = (error: unknown) => {
    if (signInRefused(error)) return onClose();
    setBusy(false);
    say("failed");
  };

  const send = async () => {
    // The sign-in screen's own reading of an address: an email, and nothing else.
    const typed = signInIdentifier(email);
    if (typed === null || typed.kind !== "email") return say("invalid");
    setBusy(true);
    setNote(null);
    try {
      const answer = await heard(
        api.me.sendEmailCode.mutate({ email: typed.email, language }),
      );
      setBusy(false);
      if (answer.result === "sent") {
        setEmail(typed.email);
        setCode("");
        sentAt.current = Date.now();
        setStep("code");
        announce(a.codeTitle(typed.email).replace("\n", " "));
      } else {
        say(answer.code);
      }
    } catch (error) {
      unanswered(error);
    }
  };

  const add = async () => {
    setBusy(true);
    setNote(null);
    try {
      const answer = await heard(api.me.addEmail.mutate({ code }));
      setUnsure(false);
      if (answer.result === "added") {
        felt("success");
        announce(a.added);
        onAdded();
        return onClose();
      }
      setBusy(false);
      say(answer.code);
      // A code that can no longer work: back to the email, to ask for a new one.
      if (answer.code === "no_code") setStep("email");
    } catch (error) {
      setUnsure(true);
      unanswered(error);
    }
  };

  return (
    <SheetPage
      testID="add-email-sheet"
      title={a.title}
      closeID="add-email-close"
      form={{
        cancel: { testID: "add-email-cancel" },
        act:
          step === "email"
            ? {
                testID: "add-email-send",
                label: busy ? a.sending : a.send,
                // Live from the start: pressed with nothing typed, it says what lacks.
                disabled: busy,
                onPress: () => void send(),
              }
            : {
                testID: "add-email-add",
                label: busy ? a.adding : a.add,
                disabled: busy || code.length !== SIGN_IN_CODE_LENGTH,
                onPress: () => void add(),
              },
        problem: note !== null && (
          <Notice
            flag={note === "failed"}
            testID="add-email-refused"
            accessibilityLiveRegion="polite"
          >
            {note === "invalid" ? a.invalid : a.refused[note]}
          </Notice>
        ),
        busy,
        changed: email.trim() !== "",
        unknown: unsure,
      }}
    >
      {step === "email" ? (
        <>
          <Text style={text.body}>{a.help}</Text>
          <Labelled label={a.email}>
            <Field
              testID="add-email-address"
              accessibilityLabel={a.email}
              accessibilityLanguage={speech}
              style={[styles.input, edge]}
              value={email}
              onChangeText={(typed) => {
                setEmail(typed);
                setNote(null);
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              returnKeyType="send"
              onSubmitEditing={() => void send()}
            />
            {edge && <Whole typed={email} />}
          </Labelled>
        </>
      ) : (
        <>
          <Text style={text.body}>{a.codeTitle(breakable(email))}</Text>
          <Text style={text.secondary}>{a.codeHelp}</Text>
          <Labelled label={a.code} end={t.signIn.digits(SIGN_IN_CODE_LENGTH)}>
            <Field
              testID="add-email-code"
              accessibilityLabel={a.code}
              accessibilityLanguage={speech}
              style={[styles.input, styles.code, edge]}
              autoFocus
              value={code}
              onChangeText={(typed) => {
                if (!settled(sentAt.current, Date.now())) return;
                setCode(typed.replace(/\D/g, "").slice(0, SIGN_IN_CODE_LENGTH));
                setNote(null);
              }}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={SIGN_IN_CODE_LENGTH}
            />
          </Labelled>
          <Button
            testID="add-email-again"
            kind="secondary"
            label={a.again}
            disabled={busy}
            onPress={() => void send()}
          />
          <Button
            testID="add-email-other"
            kind="secondary"
            label={a.other}
            disabled={busy}
            onPress={() => {
              setNote(null);
              setStep("email");
            }}
          />
        </>
      )}
    </SheetPage>
  );
}

const styles = StyleSheet.create({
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
  // What was refused is in the field, as at sign-in (ui/phone-sign-in.tsx), whose field for a
  // code this one is too.
  fault: { borderWidth: border.focus, borderColor: color.problemInk },
  code: {
    minHeight: size.codeField,
    fontSize: type.code.fontSize,
    letterSpacing: type.code.letterSpacing,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
});
