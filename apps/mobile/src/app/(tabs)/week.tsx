// Week: the person's own shifts and their own hours. Read-only, from the last pull, and it
// says how old that pull is: a schedule the office changed while this phone was offline is
// not known here until the next one, so an old one says it may be out of date.
//
// The next shift stands whole in a card, today's until it is over, and the ones after it are
// rows of another; each opens the same job sheet as Today. Beneath, the hours by week from
// Monday: a closed session's as the server folds them, the open one and any begun on this
// phone since the pull counting the running clock (sync/week.ts). A flag the office may look
// at stands under its day in amber; that an entry was sent later asks nothing, and is grey.
import { type PullOutput, wallClock, whatsAppLink } from "@trader/api/contract";
import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { dayName, daySpan, DOT, duration, parted, wallTime } from "../../format";
import { useStrings } from "../../i18n";
import { useSync } from "../../sync/provider";
import { noAnswerCame, nothingLoaded, staleWords } from "../../sync/today";
import { hoursByWeek, nextShift, shiftsAhead } from "../../sync/week";
import { color, icon, size, space, type } from "../../theme";
import { AgeLine } from "../../ui/age-line";
import { AskOffice } from "../../ui/ask-office";
import { Page, Part, Screen, text } from "../../ui/controls";
import { Icon } from "../../ui/icon";
import { JobSheet, type JobFacts } from "../../ui/job-sheet";
import { Notice } from "../../ui/notice";
import { Card, Chevron, Row } from "../../ui/rows";
import { useLayout } from "../../layout";
import { Band, Fact } from "../../ui/band";
import { ShiftCard } from "../../ui/shift-card";
import { StillCard } from "../../ui/still";
import { SyncChip } from "../../ui/sync-chip";
import { Text } from "../../ui/text";

export default function Week() {
  const { t, language } = useStrings();
  const layout = useLayout();
  const huge = layout.text === "huge";
  const { snapshot, records, last, online, refused, sync, syncing } = useSync();
  const [opened, setOpened] = useState<JobFacts | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // A worker's own week: an admin is never scheduled, and has the crew's in Schedule.
  if (snapshot?.data.me.role === "admin") return <Redirect href="/schedule" />;

  const data = snapshot?.data ?? null;
  // No pull has reached this phone, and the first is still on its way.
  const awaited = data === null && nothingLoaded(last, refused, online) === null;
  const stale =
    snapshot === null
      ? null
      : staleWords(
          {
            pulledAt: snapshot.pulledAt,
            now,
            timeZone: snapshot.data.company.timezone,
            refused,
            unanswered: noAnswerCame(last, online),
          },
          language,
          t,
        );
  const at = data === null ? null : wallClock(new Date(now), data.company.timezone);
  const ahead = data === null || at === null ? [] : shiftsAhead(data, at);
  const [first, ...later] = ahead;
  const hoursOf = (shift: PullOutput["shifts"][number]) =>
    [wallTime(shift.start, language), wallTime(shift.end, language)] as const;
  const dayOf = (shift: PullOutput["shifts"][number]) =>
    `${shift.workDate === at?.day ? `${t.week.today}${DOT}` : ""}${dayName(shift.workDate, language)}`;
  // The band's line: today's shift until it is over, then the next one, or that none is
  // ahead. Its place is held while no pull has reached this phone.
  const next = data === null || at === null ? null : nextShift(data, at);
  const nextLine =
    data === null || at === null
      ? null
      : first?.workDate === at.day
        ? t.week.todayShift(...hoursOf(first))
        : next === null
          ? t.week.noNext
          : t.week.next(
              dayName(next.workDate, language),
              wallTime(next.start, language),
              next.job.name,
            );
  const weeks = data === null ? [] : hoursByWeek(data, records, now);
  // The hours of every shift beside its day, or of every one under it; and so the days'.
  const shiftsBeside = layout.beside(
    later.map((shift) => [dayOf(shift), t.today.shiftHours(...hoursOf(shift))]),
    { points: type.secondary.fontSize, taken: icon.line + space[2] },
  );
  const daysBeside = layout.beside(
    weeks.flatMap(({ days }) =>
      days.map(
        ({ day, workedMs }) => [dayName(day, language), duration(workedMs)] as const,
      ),
    ),
  );
  const officeChat = whatsAppLink(data?.company.phone ?? null);
  const jobName = new Map<string, string>([
    ...(data?.shifts ?? []).map((s) => [s.job.id, s.job.name] as const),
    ...(data?.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);
  // Numbered across all the weeks, newest first: `hours-row-0` is the latest day.
  let row = 0;

  return (
    <Screen
      testID="week"
      band={
        <Band title={t.week.title} beside={<SyncChip title={t.week.title} />}>
          <Fact>{nextLine}</Fact>
        </Band>
      }
    >
      <Page>
        {/* At the largest text the band holds only its title. */}
        {huge && nextLine !== null && (
          <Text testID="week-next" style={text.body}>
            {nextLine}
          </Text>
        )}
        <View style={styles.age}>
          <AgeLine
            name="week"
            at={snapshot?.pulledAt ?? null}
            reading={syncing}
            onRefresh={() => void sync()}
            never={t.week.never}
            awaited={awaited}
          />
          {stale !== null && (
            <Notice flag testID="week-stale" accessibilityRole="alert">
              {stale}
            </Notice>
          )}
        </View>

        {/* Each list names its span once, at its head; Week is the tab's short name. The heads
            are known before the lists, and stand over still cards until those are read. */}
        {(data !== null || awaited) && (
          <Part title={layout.narrow ? t.week.shiftsShort : t.week.shifts} rank="heading">
            {data === null && <StillCard />}
            {/* Nothing scheduled, which the band's line says: the next step Today gives, who to
                ask and the way to ask. */}
            {data !== null && first === undefined && (
              <Card>
                <Row style={styles.lines}>
                  <Text testID="week-empty" style={text.body}>
                    {officeChat === null ? t.week.emptyNoChat : t.week.empty}
                  </Text>
                  <AskOffice testID="week-whatsapp-office" />
                </Row>
              </Card>
            )}
            {first !== undefined && (
              <ShiftCard
                testID="week-shift-0"
                day={dayOf(first)}
                shift={first}
                onPress={() => setOpened(first.job)}
              />
            )}
            {later.length > 0 && (
              <Card>
                {later.map((shift, i) => {
                  const hours = t.today.shiftHours(...hoursOf(shift));
                  return (
                    <Row
                      key={shift.id}
                      testID={`week-shift-${i + 1}`}
                      accessibilityRole="button"
                      accessibilityLabel={[dayOf(shift), hours, shift.job.name].join(
                        ", ",
                      )}
                      onPress={() => setOpened(shift.job)}
                      style={styles.shift}
                    >
                      <View style={styles.fill}>
                        <View style={shiftsBeside && styles.apart}>
                          <Text style={text.bodyStrong} {...parted(dayOf(shift), huge)} />
                          <Text style={[text.said, styles.figures]}>{hours}</Text>
                        </View>
                        <Text style={text.secondary}>{shift.job.name}</Text>
                      </View>
                      <Chevron />
                    </Row>
                  );
                })}
              </Card>
            )}
          </Part>
        )}

        {(data !== null || awaited) && (
          <Part title={layout.narrow ? t.week.hoursShort : t.week.hours} rank="heading">
            {data === null && <StillCard />}
            {data !== null && weeks.length === 0 && (
              <Text testID="hours-empty" style={text.body}>
                {t.week.noHours}
              </Text>
            )}
            {weeks.map(({ from, to, totalMs, days }, w) => (
              <View key={to} style={[styles.week, w > 0 && styles.nextWeek]}>
                <View style={[styles.apart, styles.weekHead]}>
                  <Text style={text.label} accessibilityRole="header">
                    {daySpan(from, to, language)}
                  </Text>
                  {totalMs === null ? (
                    <Text testID={`hours-part-${w}`} style={text.secondary}>
                      {t.week.partOfWeek}
                    </Text>
                  ) : (
                    <Text
                      testID={`hours-total-${w}`}
                      style={[text.heading, styles.figures]}
                    >
                      {duration(totalMs)}
                    </Text>
                  )}
                </View>
                <Card>
                  {days.map(({ day, workedMs, jobs, flags }) => {
                    const i = row;
                    row += 1;
                    return (
                      <Row key={day} testID={`hours-row-${i}`} style={styles.day}>
                        <View style={daysBeside && styles.apart}>
                          <Text style={text.bodyStrong}>{dayName(day, language)}</Text>
                          <Text style={[text.bodyStrong, styles.figures]}>
                            {duration(workedMs)}
                          </Text>
                        </View>
                        {jobs.map((job) => (
                          <View key={job.jobId}>
                            <View style={!huge && styles.job}>
                              <Text
                                style={[
                                  layout.narrow ? text.said : text.body,
                                  !huge && styles.fill,
                                ]}
                              >
                                {jobName.get(job.jobId) ?? "—"}
                              </Text>
                              {/* Of one job alone they are the day's. */}
                              {jobs.length > 1 && (
                                <Text style={[text.secondary, styles.figures]}>
                                  {duration(job.workedMs)}
                                </Text>
                              )}
                            </View>
                            {job.open && (
                              <Text style={[text.secondary, { color: color.activeInk }]}>
                                {t.week.open}
                              </Text>
                            )}
                          </View>
                        ))}
                        {flags.map((flag) =>
                          flag === "offline" ? (
                            <Text
                              key={flag}
                              testID={`hours-flag-${i}-offline`}
                              style={text.secondary}
                            >
                              {t.week.flags.offline}
                            </Text>
                          ) : (
                            <View key={flag} style={styles.flag}>
                              <Icon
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
                          ),
                        )}
                      </Row>
                    );
                  })}
                </Card>
              </View>
            ))}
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
  lines: { flexDirection: "column", alignItems: "stretch" },
  shift: { paddingVertical: space[2] },
  // Two ends of a line; where they do not fit on one, the second goes under the first.
  apart: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: space[2],
  },
  week: { gap: space[2] },
  nextWeek: { paddingTop: space[2] },
  // Its total is in line with the days' under it.
  weekHead: { paddingRight: space[4] },
  day: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: 0,
    minHeight: size.row,
  },
  job: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  figures: { fontVariant: ["tabular-nums"] },
  flag: { flexDirection: "row", alignItems: "flex-start", gap: space[1] },
  flagText: { flex: 1, color: color.attentionInk },
});
