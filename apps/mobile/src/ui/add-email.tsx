// The sheet from Me's "Add an email", for a person whose login has none (invited by number
// alone): add one, and sign in with it too. Two steps, each one call: the email, to which the
// server mails a code (me.sendEmailCode), then the code (me.addEmail). Only once the code
// comes back is the email the person's; from then on it stands beside the number, and the
// office changes it. A refusal is said in the server's own terms (catalog, addEmail.refused),
// over the button that was pressed, and aloud. Needs a connection: a call that does not go
// through says so. A refused sign-in is Me's to say, with the way back in: the sheet goes.
import { signInIdentifier } from "@trader/api/contract";
import { useState } from "react";
import { StyleSheet } from "react-native";

import type { Api } from "../api";
import { announce, felt } from "../feedback";
import { breakable } from "../format";
import { useSpeech, useStrings } from "../i18n";
import { signInRefused } from "../sync/failures";
import { useSync } from "../sync/provider";
import { border, color, size, space, type } from "../theme";
import { Button, Labelled, text } from "./controls";
import { Field } from "./field";
import { Notice } from "./notice";
import { Sheet, SheetPage } from "./sheet";
import { Text } from "./text";

type Refusal = keyof ReturnType<typeof useStrings>["t"]["addEmail"]["refused"];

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
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Refusal | "invalid" | null>(null);

  const say = (what: Refusal | "invalid") => {
    setNote(what);
    felt("error");
    announce(what === "invalid" ? a.invalid : a.refused[what]);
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
      if (answer.result === "sent") {
        setEmail(typed.email);
        setCode("");
        setStep("code");
      } else {
        say(answer.code);
      }
    } catch (error) {
      if (signInRefused(error)) onClose();
      else say("failed");
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setBusy(true);
    setNote(null);
    try {
      const answer = await heard(api.me.addEmail.mutate({ code }));
      if (answer.result === "added") {
        felt("success");
        announce(a.added);
        onAdded();
        onClose();
      } else {
        say(answer.code);
        // A code that can no longer work: back to the email, to ask for a new one.
        if (answer.code === "no_code") setStep("email");
      }
    } catch (error) {
      if (signInRefused(error)) onClose();
      else say("failed");
    } finally {
      setBusy(false);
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
                disabled: busy || email.trim() === "",
                onPress: () => void send(),
              }
            : {
                testID: "add-email-add",
                label: busy ? a.adding : a.add,
                disabled: busy || code.length !== 6,
                onPress: () => void add(),
              },
        problem: note !== null && (
          <Notice testID="add-email-refused" accessibilityLiveRegion="polite">
            {note === "invalid" ? a.invalid : a.refused[note]}
          </Notice>
        ),
        busy,
        changed: email.trim() !== "",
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
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              returnKeyType="send"
              onSubmitEditing={() => void send()}
            />
          </Labelled>
        </>
      ) : (
        <>
          <Text style={text.body}>{a.codeTitle(breakable(email))}</Text>
          <Text style={text.secondary}>{a.codeHelp}</Text>
          <Labelled label={a.code}>
            <Field
              testID="add-email-code"
              accessibilityLabel={a.code}
              accessibilityLanguage={speech}
              style={styles.input}
              value={code}
              onChangeText={(typed) => setCode(typed.replace(/\D/g, "").slice(0, 6))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={6}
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
});
