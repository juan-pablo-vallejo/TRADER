// The chip under a screen's title: where this phone's entries stand, in a word — Sent, Saved
// on phone, Sending, Not accepted, or Needs attention where nothing was refused and a person
// still has something to do — each with its icon and tint, never a color alone. A tap opens
// what is waiting: why sending is held, if it is; each entry still on this phone with its
// reason in plain words, and WhatsApp under a refusal that asks the person to message the
// office; and Send now, or Sign in again where the server refuses the sign-in. Shown on
// every tab, so a failure is never silent.
import { whatsAppLink } from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";

import { timeOfDay } from "../format";
import { useSpeech, useStrings } from "../i18n";
import type { Catalog } from "../i18n/catalog";
import { useSync } from "../sync/provider";
import {
  type ChipState,
  chipWord,
  sendNowHeld,
  sheetButton,
  waiting,
} from "../sync/today";
import type { OutboxRecord } from "../sync/types";
import { color, icon, size, space } from "../theme";
import { Button, text } from "./controls";
import { Sheet } from "./sheet";
import { SignInAgain } from "./sign-in-again";
import { Text } from "./text";
import { WhatsAppButton } from "./whatsapp-button";

// The refusals whose words end "Message the office on WhatsApp": the button goes under them.
const ASKS_WHATSAPP = new Set(["not_scheduled", "not_permitted"]);

// What an entry still on this phone needs said about it, or nothing when it simply counts.
function entryNote(
  record: OutboxRecord,
  held: boolean,
  t: Catalog["entry"],
): string | null {
  if (record.standing === "rejected") {
    const known = t.refusals as unknown as Record<string, string | undefined>;
    const code = record.code ?? "";
    const why =
      code !== "other" && typeof known[code] === "string"
        ? known[code]
        : t.refusals.other(code);
    return `${t.refused} ${why}`;
  }
  // Sent and accepted: it counts, and goes from this list with the next pull.
  if (record.standing === "settled") return null;
  return held ? t.unsentHeld : t.unsent;
}

// The chip's look per state. The test id carries the three tones the flows select
// by: `sync-synced`, `sync-pending`, `sync-attention`.
const LOOK: Record<
  ChipState,
  {
    tone: "synced" | "pending" | "attention";
    icon: keyof typeof Ionicons.glyphMap;
    ink: string;
    tint: string;
  }
> = {
  sent: {
    tone: "synced",
    icon: "checkmark-circle",
    ink: color.doneInk,
    tint: color.doneTint,
  },
  saved: {
    tone: "pending",
    icon: "phone-portrait-outline",
    ink: color.neutralInk,
    tint: color.neutralTint,
  },
  sending: {
    tone: "pending",
    icon: "arrow-up-circle-outline",
    ink: color.activeInk,
    tint: color.activeTint,
  },
  attention: {
    tone: "attention",
    icon: "alert-circle",
    ink: color.problemInk,
    tint: color.problemTint,
  },
};

export function SyncChip() {
  const { t, language } = useStrings();
  const speech = useSpeech();
  const { snapshot, records, last, skewMs, syncing, refused, online, sync } = useSync();
  const [open, setOpen] = useState(false);
  const where = waiting({
    data: snapshot?.data ?? null,
    records,
    last,
    skewMs,
    syncing,
    refused,
  });
  const look = LOOK[where.state];
  const word = t.sync.chip[chipWord(where)];
  const button = sheetButton(where);
  const zone = snapshot?.data.company.timezone ?? "UTC";
  const officeChat = whatsAppLink(snapshot?.data.company.phone ?? null);
  const names = new Map<string, string>([
    ...(snapshot?.data.shifts ?? []).map((s) => [s.job.id, s.job.name] as const),
    ...(snapshot?.data.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);

  const held =
    where.held === "sign_in"
      ? t.sync.signInAgain
      : where.held === "paused"
        ? t.sync.paused
        : where.held === "update"
          ? t.sync.updateRequired
          : where.held === "read_only"
            ? t.sync.readOnly
            : where.held === "offline"
              ? t.sync.offline
              : null;

  // Each with a test id numbered within its own kind: `entry-unsent-0` is the oldest entry
  // not sent, however many refused ones are listed before it.
  const seen = { refused: 0, unsent: 0 };
  const noted = records.flatMap((record) => {
    const note = entryNote(
      record,
      where.held !== null && where.held !== "offline",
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
      <Pressable
        testID={`sync-${look.tone}`}
        accessibilityRole="button"
        accessibilityLanguage={speech}
        // The word, and the count in words: "· 2" is not read as anything.
        accessibilityLabel={
          where.unsent > 0 ? `${word}, ${t.sync.unsent(where.unsent)}` : word
        }
        accessibilityLiveRegion="polite"
        onPress={() => setOpen(true)}
        hitSlop={space[2]}
        style={({ pressed }) => [
          styles.chip,
          { backgroundColor: pressed ? color.actionTint : look.tint },
        ]}
      >
        <Ionicons name={look.icon} size={icon.status} color={look.ink} />
        <Text style={[text.secondary, styles.word, { color: look.ink }]}>
          {word}
          {where.unsent > 0 ? ` · ${String(where.unsent)}` : ""}
        </Text>
      </Pressable>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t.sync.waitingTitle}
        testID="sync-sheet"
      >
        {held !== null && (
          <Text testID="sync-held" style={text.body}>
            {held}
          </Text>
        )}
        {where.wrongClock && (
          <Text
            testID="sync-wrong-clock"
            accessibilityRole="alert"
            style={text.attention}
          >
            {t.sync.wrongClock}
          </Text>
        )}
        {noted.length === 0 ? (
          <Text testID="sync-nothing" style={text.body}>
            {where.unsent === 0 && held === null
              ? t.sync.upToDate
              : t.sync.nothingWaiting}
          </Text>
        ) : (
          <View style={styles.list}>
            {noted.map(({ record, note, testID }) => (
              <View key={record.id} testID={testID} style={styles.row}>
                <Text style={text.bodyStrong}>
                  {t.entry.types[record.payload.type]} ·{" "}
                  {timeOfDay(record.payload.clientTimestamp, zone, language)} ·{" "}
                  {names.get(record.payload.jobId) ?? "—"}
                </Text>
                <Text
                  style={record.standing === "rejected" ? text.attention : text.secondary}
                >
                  {note}
                </Text>
                {record.standing === "rejected" &&
                  ASKS_WHATSAPP.has(record.code ?? "") &&
                  officeChat !== null && (
                    <WhatsAppButton
                      testID={`${testID}-whatsapp`}
                      spoken={t.today.whatsAppSpoken}
                      onPress={() =>
                        void Linking.openURL(officeChat).catch(() => undefined)
                      }
                    />
                  )}
              </View>
            ))}
          </View>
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
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    // The whole chip is a 48-point target; its pill is drawn inside it.
    minHeight: size.target,
    paddingHorizontal: space[3],
    borderRadius: size.radiusPill,
  },
  word: { fontWeight: "600" },
  list: { gap: space[2] },
  row: {
    gap: space[1],
    padding: space[3],
    borderRadius: size.radiusCard,
    backgroundColor: color.canvas,
  },
});
