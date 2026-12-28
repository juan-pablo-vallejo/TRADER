// Week: the person's own shifts and their own hours. Read-only, from the last pull, and it
// says how old that pull is: a schedule the office changed while this phone was offline is
// not known here until the next one, so an old one says it may be out of date.
//
// The scheduled days stand in one card, today first; a shift opens the same job sheet as
// Today. Beneath, the hours by day in another, each with a flag in words where the office may look: a closed
// session's as the server folds them, the open one and any begun on this phone since the
// pull counting the running clock (sync/week.ts).
import { wallClock, whatsAppLink } from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { dayName, duration, wallTime } from "../../format";
import { useStrings } from "../../i18n";
import { useSync } from "../../sync/provider";
import { staleWords } from "../../sync/today";
import { hoursByDay, nextShift, shiftDays } from "../../sync/week";
import { color, icon, space } from "../../theme";
import { AgeLine } from "../../ui/age-line";
import { Page, Part, Screen, text } from "../../ui/controls";
import { JobSheet, type JobFacts } from "../../ui/job-sheet";
import { Notice } from "../../ui/notice";
import { Card, Chevron, Row } from "../../ui/rows";
import { useLayout } from "../../layout";
import { Band, Fact } from "../../ui/band";
import { SyncChip } from "../../ui/sync-chip";
import { Text } from "../../ui/text";
import { WhatsAppButton } from "../../ui/whatsapp-button";

export default function Week() {
  const { t, language } = useStrings();
  const huge = useLayout().text === "huge";
  const { snapshot, records, refused, sync, syncing } = useSync();
  const [opened, setOpened] = useState<JobFacts | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // A worker's own week: an admin is never scheduled, and has the crew's in Schedule.
  if (snapshot?.data.me.role === "admin") return <Redirect href="/schedule" />;

  const data = snapshot?.data ?? null;
  const stale =
    snapshot === null
      ? null
      : staleWords({ pulledAt: snapshot.pulledAt, now, refused }, t);
  const at = data === null ? null : wallClock(new Date(now), data.company.timezone);
  const today = at?.day ?? null;
  const days = data === null || today === null ? [] : shiftDays(data, today);
  // The band's line: the next shift from this minute, or that none is ahead. Its place is
  // held while no pull has reached this phone.
  const ahead = data === null || at === null ? null : nextShift(data, at);
  const nextLine =
    data === null || at === null
      ? null
      : ahead === null
        ? t.week.noNext
        : t.week.next(
            ahead.workDate === at.day
              ? t.week.nextToday
              : dayName(ahead.workDate, language),
            wallTime(ahead.start, language),
            ahead.job.name,
          );
  const hours = data === null ? [] : hoursByDay(data, records, now);
  const officeChat = whatsAppLink(data?.company.phone ?? null);
  const jobName = new Map<string, string>([
    ...(data?.shifts ?? []).map((s) => [s.job.id, s.job.name] as const),
    ...(data?.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);
  // Numbered across the whole list, newest first: `hours-row-0` is the latest session.
  let row = 0;

  return (
    <Screen
      testID="week"
      band={
        <Band title={t.week.title} beside={<SyncChip />}>
          <Fact>{nextLine}</Fact>
        </Band>
      }
    >
      <Page>
        <View style={styles.age}>
          <AgeLine
            name="week"
            at={snapshot?.pulledAt ?? null}
            reading={syncing}
            onRefresh={() => void sync()}
            never={t.week.never}
          />
          {stale !== null && (
            <Notice flag testID="week-stale" accessibilityRole="alert">
              {stale}
            </Notice>
          )}
        </View>

        {/* Each list names its span once, at its head; Week is the tab's short name. */}
        {data !== null && (
          <Part title={t.week.shifts} rank="heading">
            <Card>
              {/* Nothing scheduled: the next step Today gives, who to ask and the way to
                  ask. */}
              {days.length === 0 && (
                <Row style={styles.lines}>
                  <Text testID="week-empty" style={text.body}>
                    {officeChat === null ? t.week.emptyNoChat : t.week.empty}
                  </Text>
                  {officeChat !== null && (
                    <WhatsAppButton
                      testID="week-whatsapp-office"
                      spoken={t.today.whatsAppSpoken}
                      onPress={() =>
                        void Linking.openURL(officeChat).catch(() => undefined)
                      }
                    />
                  )}
                </Row>
              )}
              {days.map(({ day, shifts }, d) => (
                <View key={day} testID={`week-day-${d}`}>
                  <Text style={[text.label, styles.day]}>
                    {day === today ? `${t.week.today} · ` : ""}
                    {dayName(day, language)}
                  </Text>
                  {shifts.map((shift, i) => (
                    <Row
                      key={shift.id}
                      testID={`week-shift-${d}-${i}`}
                      accessibilityRole="button"
                      accessibilityLabel={[
                        shift.job.name,
                        t.today.shiftHours(
                          wallTime(shift.start, language),
                          wallTime(shift.end, language),
                        ),
                        shift.job.address,
                      ]
                        .filter((part) => part !== null)
                        .join(", ")}
                      onPress={() => setOpened(shift.job)}
                      style={styles.shift}
                    >
                      <View style={styles.fill}>
                        <Text style={text.bodyStrong}>{shift.job.name}</Text>
                        <Text style={[text.body, styles.figures]}>
                          {t.today.shiftHours(
                            wallTime(shift.start, language),
                            wallTime(shift.end, language),
                          )}
                        </Text>
                        {shift.job.address !== null && (
                          <Text style={text.secondary}>{shift.job.address}</Text>
                        )}
                      </View>
                      <Chevron />
                    </Row>
                  ))}
                </View>
              ))}
            </Card>
          </Part>
        )}

        {data !== null && (
          <Part title={t.week.hours} rank="heading">
            {hours.length === 0 ? (
              <Text testID="hours-empty" style={text.body}>
                {t.week.noHours}
              </Text>
            ) : (
              <Card>
                {hours.map(({ day, workedMs, sessions }) => (
                  <Row key={day} style={styles.lines}>
                    {/* At the largest text the day goes above its total, with the card's
                        width: beside it, "vie, 27 nov" breaks inside itself. */}
                    <View style={huge ? styles.headStack : styles.dayHead}>
                      <Text style={[text.label, !huge && styles.fill]}>
                        {dayName(day, language)}
                      </Text>
                      <Text style={[text.secondary, styles.figures]}>
                        {t.week.dayTotal(duration(workedMs))}
                      </Text>
                    </View>
                    {[...sessions].reverse().map(({ session, flags }) => {
                      const i = row;
                      row += 1;
                      return (
                        <View key={session.rootEventId} testID={`hours-row-${i}`}>
                          <View style={huge ? styles.headStack : styles.dayHead}>
                            <Text style={[text.body, !huge && styles.fill]}>
                              {jobName.get(session.jobId) ?? "—"}
                            </Text>
                            <Text style={[text.bodyStrong, styles.figures]}>
                              {duration(session.workedMs)}
                            </Text>
                          </View>
                          {session.endedAt === null && (
                            <Text style={[text.secondary, { color: color.activeInk }]}>
                              {t.week.open}
                            </Text>
                          )}
                          {flags.map((flag) => (
                            <View key={flag} style={styles.flag}>
                              <Ionicons
                                name="flag"
                                size={icon.small}
                                color={color.attentionInk}
                              />
                              <Text
                                testID={
                                  flag === "unscheduled"
                                    ? `hours-unscheduled-${i}`
                                    : `hours-flag-${i}-${flag}`
                                }
                                style={[text.secondary, styles.flagText]}
                              >
                                {flag === "unscheduled"
                                  ? t.week.unscheduled
                                  : t.week.flags[flag]}
                              </Text>
                            </View>
                          ))}
                        </View>
                      );
                    })}
                  </Row>
                ))}
              </Card>
            )}
          </Part>
        )}
      </Page>
      <JobSheet job={opened} onClose={() => setOpened(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  age: { gap: space[3] },
  // A day's own line stands on its first shift, which is pressed from under it.
  day: { paddingTop: space[3], paddingHorizontal: space[4] },
  shift: { paddingTop: space[1] },
  lines: { flexDirection: "column", alignItems: "stretch" },
  dayHead: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  headStack: { gap: space[1] },
  figures: { fontVariant: ["tabular-nums"] },
  flag: { flexDirection: "row", alignItems: "flex-start", gap: space[1] },
  flagText: { flex: 1, color: color.attentionInk },
});
