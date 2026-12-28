// The chip beside a screen's title: where this phone's entries stand, in a word — Checking…
// until the first check since the app opened is over, Sent, Saved on phone, Sending, Not
// accepted, or Needs attention where nothing was refused and a person still has something to
// do — each with its icon, never a color alone. With nothing waiting it is an outline on the
// navy; filled, it has something to say. A tap opens what is waiting: why sending is held,
// if it is; each entry still on this phone with its day, its reason in plain words, and
// WhatsApp to the office under every refusal; and Send now, or Sign in again where the
// server refuses the sign-in. Shown on every tab, so a failure is never silent.
import { whatsAppLink } from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Linking, StyleSheet } from "react-native";

import { useStrings } from "../i18n";
import { entryNote, entryWhen, whyRefused } from "../sync/entry";
import { useSync } from "../sync/provider";
import { chipWord, heldWords, sendNowHeld, sheetButton } from "../sync/today";
import { border, color, grows, icon, size, space } from "../theme";
import { Button, text } from "./controls";
import { Notice } from "./notice";
import { Press } from "./press";
import { Card, Row } from "./rows";
import { Sheet } from "./sheet";
import { SignInAgain } from "./sign-in-again";
import { Text } from "./text";
import { WhatsAppButton } from "./whatsapp-button";

// The chip's look per word. The test id carries the four tones the flows select by:
// `sync-checking`, `sync-synced`, `sync-pending`, `sync-attention`.
type Look = {
  tone: "checking" | "synced" | "pending" | "attention";
  icon: keyof typeof Ionicons.glyphMap;
  ink: string;
  tint: string;
  pressed: string;
  // Its edge, where it is no color of its own ground's.
  edge?: string;
};
// Nothing waits: the band's own navy inside an edge.
const outline = {
  ink: color.onAction,
  tint: color.brandNavy,
  pressed: color.actionPressed,
  edge: color.onBrandNavySoft,
};
const filled = (ink: string, tint: string) => ({ ink, tint, pressed: color.actionTint });
const LOOK: Record<ReturnType<typeof chipWord>, Look> = {
  checking: {
    tone: "checking",
    icon: "ellipsis-horizontal-circle-outline",
    ...outline,
  },
  sent: { tone: "synced", icon: "checkmark-circle-outline", ...outline },
  saved: {
    tone: "pending",
    icon: "phone-portrait-outline",
    ...filled(color.neutralInk, color.neutralTint),
  },
  sending: {
    tone: "pending",
    icon: "arrow-up-circle-outline",
    ...filled(color.activeInk, color.activeTint),
  },
  attention: {
    tone: "attention",
    icon: "flag",
    ...filled(color.attentionInk, color.attentionTint),
  },
  refused: {
    tone: "attention",
    icon: "alert-circle",
    ...filled(color.problemInk, color.problemTint),
  },
};

// The sheet is the chip's own, open or not, unless its screen opens it from somewhere else
// too (Today's line on a refusal): that screen then holds whether it is.
export function SyncChip({
  sheet,
}: {
  sheet?: { open: boolean; setOpen: (open: boolean) => void };
}) {
  const { t, language } = useStrings();
  const { snapshot, records, clock, where, syncing, online, sync } = useSync();
  const [own, setOwn] = useState(false);
  const { open, setOpen } = sheet ?? { open: own, setOpen: setOwn };
  const said = chipWord(where);
  const look = LOOK[said];
  const word = said === "checking" ? t.sync.checking : t.sync.chip[said];
  // Every opening goes from Checking… to Sent, which is no news: a change of the word is
  // spoken only once the chip has said anything else.
  const [news, setNews] = useState(false);
  if (!news && said !== "checking" && said !== "sent") setNews(true);
  const button = sheetButton(where);
  const zone = snapshot?.data.company.timezone ?? "UTC";
  const officeChat = whatsAppLink(snapshot?.data.company.phone ?? null);
  const names = new Map<string, string>([
    ...(snapshot?.data.shifts ?? []).map((s) => [s.job.id, s.job.name] as const),
    ...(snapshot?.data.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);

  // Each with a test id numbered within its own kind: `entry-unsent-0` is the oldest entry
  // not sent, however many refused ones are listed before it.
  const seen = { refused: 0, unsent: 0 };
  const noted = records.flatMap((record) => {
    const note = entryNote(
      record,
      where.held !== null && where.held !== "offline",
      clock,
      t.entry,
    );
    if (note === null) return [];
    const kind = record.standing === "rejected" ? "refused" : "unsent";
    const testID = `entry-${kind}-${seen[kind]}`;
    seen[kind] += 1;
    return [{ record, note, testID }];
  });

  return (
    <>
      <Press
        testID={`sync-${look.tone}`}
        accessibilityRole="button"
        // The word, and the count in words: "· 2" is not read as anything.
        accessibilityLabel={
          where.unsent > 0 ? `${word}, ${t.sync.unsent(where.unsent)}` : word
        }
        accessibilityLiveRegion={news ? "polite" : "none"}
        onPress={() => setOpen(true)}
        hitSlop={space[2]}
        ring="white"
        style={({ pressed }) => {
          const ground = pressed ? look.pressed : look.tint;
          return [
            styles.chip,
            { backgroundColor: ground, borderColor: look.edge ?? ground },
          ];
        }}
      >
        <Ionicons
          name={look.icon}
          size={icon.status}
          color={look.ink}
          allowFontScaling
          maxFontSizeMultiplier={grows.mark}
        />
        <Text style={[text.secondary, styles.word, { color: look.ink }]}>
          {word}
          {where.unsent > 0 ? ` · ${String(where.unsent)}` : ""}
        </Text>
      </Press>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t.sync.waitingTitle}
        testID="sync-sheet"
      >
        {where.held !== null && (
          <Text testID="sync-held" style={text.body}>
            {heldWords(where.held, where.unsent, t)}
          </Text>
        )}
        {where.wrongClock && (
          <Notice flag testID="sync-wrong-clock" accessibilityRole="alert">
            {t.sync.wrongClock}
          </Notice>
        )}
        {noted.length === 0 ? (
          <Text testID="sync-nothing" style={text.body}>
            {where.state === "checking" ? t.sync.nothingWaiting : t.sync.upToDate}
          </Text>
        ) : (
          <Card flat>
            {noted.map(({ record, note, testID }) => (
              <Row key={record.id} testID={testID} style={styles.entry}>
                <Text style={text.bodyStrong}>
                  {[
                    ...entryWhen(record, zone, language, t.entry),
                    names.get(record.payload.jobId) ?? "—",
                  ].join(" · ")}
                </Text>
                {record.standing === "rejected" ? (
                  <Notice first={t.entry.refused}>
                    {whyRefused(record, clock, t.entry)}
                  </Notice>
                ) : (
                  <Text style={text.secondary}>{note}</Text>
                )}
                {record.standing === "rejected" && officeChat !== null && (
                  <WhatsAppButton
                    testID={`${testID}-whatsapp`}
                    spoken={t.today.whatsAppSpoken}
                    onPress={() =>
                      void Linking.openURL(officeChat).catch(() => undefined)
                    }
                  />
                )}
              </Row>
            ))}
          </Card>
        )}
        {/* Something waits: Send now, the sheet's action. Nothing waits (all sent, or only
            a refusal the office answers): the same call, as Check now, a quiet button, so it
            never offers to send what is sent or what was refused. The sign-in refused: Sign
            in again, in their place (sync/today.ts, sheetButton). */}
        {button === "sign_in" ? (
          <SignInAgain testID="sync-sign-in-again" />
        ) : (
          <Button
            testID="sync-now"
            kind={button === "send" ? "primary" : "secondary"}
            label={
              button === "send"
                ? syncing
                  ? t.sync.working
                  : t.sync.now
                : syncing
                  ? t.sync.checking
                  : t.sync.check
            }
            // Greyed with no connection, never after a dropped response (sync/today.ts,
            // sendNowHeld).
            disabled={sendNowHeld({ syncing, unsent: where.unsent, online })}
            onPress={() => void sync()}
          />
        )}
        <Button
          testID="sync-close"
          kind="secondary"
          label={t.sync.close}
          onPress={() => setOpen(false)}
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: size.radiusChip,
    borderWidth: border.hairline,
  },
  // Under a title it leaves no room beside (ui/band.tsx), a long word wraps in the chip.
  word: { flexShrink: 1, fontWeight: "600" },
  entry: { flexDirection: "column", alignItems: "stretch", gap: space[1] },
});
