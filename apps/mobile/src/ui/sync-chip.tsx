// The chip beside a screen's title: where this phone's entries stand, in a word — Checking…
// until the first check since the app opened is over, Sent, Saved on phone, Sending, Not
// accepted, or Needs attention where nothing was refused and a person still has something to
// do — each with its icon, never a color alone. With nothing waiting it is an outline on the
// navy; filled, it has something to say. Its word and icon change at once, its colors fade
// from what they were. Before anything has reached this phone it never says Sent. In a shut
// band its words are whole or give way to its icon (layout.ts, shutWords). A tap opens what is
// waiting: why sending is held, if it is; each entry still on this phone with its day, its
// reason in plain words, and under every refusal WhatsApp to the office, where it has a
// number; and Send now, or Sign in again where the server refuses the sign-in, or neither
// while only an update helps. Shown on every tab, so a failure is never silent.
import { wallClock, whatsAppLink } from "@trader/api/contract";
import { type ReactNode, useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { NBSP } from "../format";
import { useStrings } from "../i18n";
import { useLayout } from "../layout";
import { useReduceMotion } from "../motion";
import { entryState } from "../sync/day-entries";
import { entryNote } from "../sync/entry";
import { useSync } from "../sync/provider";
import {
  chipCount,
  chipWord,
  heldWords,
  sendingNow,
  sendNowHeld,
  sheetButton,
} from "../sync/today";
import { border, color, icon, size, space, time } from "../theme";
import { AskOffice } from "./ask-office";
import { useBandFrame } from "./band-frame";
import { Button, text } from "./controls";
import { EntryRow, useEnds } from "./day-entries";
import { Icon, type IconName } from "./icon";
import { NoticeBox, noticeText } from "./notice";
import { Press } from "./press";
import { Card } from "./rows";
import { Sheet, SheetPage } from "./sheet";
import { SignInAgain } from "./sign-in-again";
import { Text } from "./text";

// The chip's look per word. The test id carries the four tones the flows select by:
// `sync-checking`, `sync-synced`, `sync-pending`, `sync-attention`.
type Look = {
  tone: "checking" | "synced" | "pending" | "attention";
  icon: IconName;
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

// The ground the word before had, over the new one until it has faded, with the new word and
// icon on it in that ground's own ink: in the new one they could not be read on it.
function Former({
  look,
  shut,
  children,
}: {
  look: Look;
  shut: boolean;
  children: ReactNode;
}) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const fade = Animated.timing(opacity, {
      toValue: 0,
      duration: time.tint,
      useNativeDriver: true,
    });
    fade.start(({ finished }) => {
      if (finished) setGone(true);
    });
    return () => fade.stop();
  }, [opacity]);
  if (gone) return null;
  return (
    <Animated.View
      // Android too fades the ground and the word on it as one picture.
      needsOffscreenAlphaCompositing
      style={[
        styles.chip,
        shut && styles.chipShut,
        styles.former,
        { backgroundColor: look.tint, borderColor: look.edge ?? look.tint, opacity },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// `title`, and `clock` in its place where one runs: what stands at the other end of a shut band.
export function SyncChip({ title, clock: runs }: { title: string; clock?: string }) {
  const { t } = useStrings();
  const { snapshot, records, clock, where, syncing, online, sync } = useSync();
  const [open, setOpen] = useState(false);
  const said = chipWord(where);
  const look = LOOK[said];
  const word = said === "checking" ? t.sync.checking : t.sync.chip[said];
  const count = chipCount(where);
  const words = count === null ? word : `${word}${NBSP}·${NBSP}${String(count)}`;
  // Every opening goes from Checking… to Sent, which is no news: a change of the word is
  // spoken only once the chip has said anything else.
  const [news, setNews] = useState(false);
  if (!news && said !== "checking" && said !== "sent") setNews(true);
  const still = useReduceMotion();
  const { shut } = useBandFrame();
  const [ground, setGround] = useState({ look, former: null as Look | null, times: 0 });
  if (ground.look !== look) {
    const former = ground.look.tint === look.tint ? null : ground.look;
    setGround({ look, former, times: ground.times + 1 });
  }
  const button = sheetButton(where);
  const zone = snapshot?.data.company.timezone ?? "UTC";
  // Whether the office has a number to write to.
  const chat = whatsAppLink(snapshot?.data.company.phone ?? null) !== null;
  const names = new Map<string, string>([
    ...(snapshot?.data.shifts ?? []).map((s) => [s.job.id, s.job.name] as const),
    ...(snapshot?.data.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);

  // What is not sent yet and what was refused, the newest first. One the server accepted
  // counts, and stands on Today. Each has a test id numbered within its own kind, from the
  // oldest: `entry-unsent-0` is the oldest entry not sent, however many stand before it.
  const seen = { refused: 0, unsent: 0 };
  const waits = records
    .filter((record) => record.standing !== "settled")
    .map((record) => {
      const kind = record.standing === "rejected" ? "refused" : "unsent";
      const testID = `entry-${kind}-${seen[kind]}`;
      seen[kind] += 1;
      return { record, testID };
    })
    .reverse();
  const sending = sendingNow(syncing, where.held);
  const layout = useLayout();
  const shown = shut ? layout.shutWords({ title, clock: runs }, words) : words;
  const drawn = (ink: string) => (
    <>
      <Icon name={look.icon} size={icon.status} color={ink} />
      {(shown !== null || count !== null) && (
        <Text style={[text.secondary, styles.word, { color: ink }]}>
          {shown ?? String(count)}
        </Text>
      )}
    </>
  );
  const ends = useEnds(zone);
  const under = !layout.beside(
    waits.map(({ record: { payload } }) =>
      ends({ type: payload.type, at: payload.clientTimestamp }),
    ),
  );

  // Something waits: Send now, the sheet's action. Nothing waits (all sent, or only a refusal
  // the office answers): the same call, as Check now, a quiet button, so it never offers to
  // send what is sent or what was refused. The sign-in refused: Sign in again, in their place.
  // An update asked for: nothing here sends (sync/today.ts, sheetButton).
  const act =
    button === null ? null : button === "sign_in" ? (
      <SignInAgain testID="sync-sign-in-again" />
    ) : (
      <>
        {/* Greyed, it says why, and not only at the head of a list that scrolls. */}
        {!syncing && sendNowHeld({ syncing, unsent: where.unsent, online }) && (
          <Text testID="sync-now-why" style={[text.secondary, styles.why]}>
            {t.sync.offline}
          </Text>
        )}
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
      </>
    );

  return (
    <>
      {(snapshot !== null || said !== "sent") && (
        <Press
          testID={`sync-${look.tone}`}
          accessibilityRole="button"
          // The word, and what is not sent yet in words: "· 2" is not read as anything.
          accessibilityLabel={
            where.unsent > 0 ? `${word}, ${t.sync.unsent(where.unsent)}` : word
          }
          accessibilityLiveRegion={news ? "polite" : "none"}
          onPress={() => setOpen(true)}
          hitSlop={space[2]}
          ring={shut ? "insideWhite" : "white"}
          style={() => [styles.target, shut && styles.targetShut]}
        >
          {({ pressed }) => {
            const tint = pressed ? look.pressed : look.tint;
            return (
              <View
                style={[
                  styles.chip,
                  shut && styles.chipShut,
                  { backgroundColor: tint, borderColor: look.edge ?? tint },
                ]}
              >
                {drawn(look.ink)}
                {ground.former !== null && !still && (
                  <Former key={ground.times} look={ground.former} shut={shut}>
                    {drawn(ground.former.ink)}
                  </Former>
                )}
              </View>
            );
          }}
        </Press>
      )}
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <SheetPage
          testID="sync-sheet"
          title={t.sync.waitingTitle}
          closeID="sync-close"
          foot={act}
        >
          {where.held !== null && (
            <Text testID="sync-held" style={text.body}>
              {heldWords(where.held, where.unsent, online, t)}
            </Text>
          )}
          {where.wrongClock && (
            <NoticeBox>
              <Text
                testID="sync-wrong-clock"
                style={noticeText.words}
                accessibilityRole="alert"
              >
                {t.sync.wrongClock}
              </Text>
            </NoticeBox>
          )}
          {waits.length === 0 ? (
            <Text testID="sync-nothing" style={text.body}>
              {where.state === "checking" ? t.sync.nothingWaiting : t.sync.upToDate}
            </Text>
          ) : (
            <Card flat>
              {waits.map(({ record, testID }) => {
                const { type, clientTimestamp: at, jobId } = record.payload;
                const state = entryState(record, sending);
                const note = entryNote(
                  record,
                  state,
                  where.held !== null && where.held !== "offline",
                  clock,
                  chat,
                  t.entry,
                );
                return (
                  <EntryRow
                    key={record.id}
                    testID={testID}
                    entry={{ type, at, day: wallClock(at, zone).day, state }}
                    zone={zone}
                    under={under}
                    day="job"
                    job={names.get(jobId) ?? "—"}
                    note={note}
                  >
                    {state === "refused" && chat && (
                      <AskOffice testID={`${testID}-whatsapp`} />
                    )}
                  </EntryRow>
                );
              })}
            </Card>
          )}
        </SheetPage>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  // Under the title it is no wider than the band's line, and its words wrap in it.
  target: { flexShrink: 1, borderRadius: size.radiusChip },
  // The shut band is no higher than a finger's target: the chip is a little less, and stands
  // clear of the band's two edges and of its own ring. Two lines of its words fill it.
  targetShut: {
    paddingVertical: space[1] - border.hairline,
    paddingHorizontal: space[1],
    marginHorizontal: -space[1],
  },
  chipShut: {
    minHeight: size.target - 2 * (space[1] - border.hairline),
    paddingVertical: 0,
  },
  former: {
    position: "absolute",
    top: -border.hairline,
    right: -border.hairline,
    bottom: -border.hairline,
    left: -border.hairline,
    borderRadius: size.radiusChip,
    borderWidth: border.hairline,
  },
  chip: {
    minHeight: size.target,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: space[1],
    borderRadius: size.radiusChip,
    borderWidth: border.hairline,
  },
  word: { flexShrink: 1, fontWeight: "600" },
  why: { textAlign: "center" },
});
