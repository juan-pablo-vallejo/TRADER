// An admin's Today: no clock-in, but what needs attention, as the office's Today shows it.
// Needs attention (sessions left open from an earlier day, people late for a shift, each by
// the shared rule, contract/crew.ts), who is on the clock now, who is expected, and money.
// It reads `overview.today` through the answer Crew shares (admin/kept.ts), again each
// cycle while it is in front; with no connection the last answer stays under a card that
// says when it was read. A late person has WhatsApp beside them; a session left open is
// corrected in the office.
import {
  attention,
  crewCounts,
  crewStatus,
  wallClock,
  whatsAppLink,
} from "@trader/api/contract";
import { Linking, StyleSheet } from "react-native";

import { bandCounts, READS } from "../admin/kept";
import { useKept } from "../admin/kept-provider";
import { dayName, money, timeOfDay, wallTime } from "../format";
import { useStrings } from "../i18n";
import { CYCLE_MS } from "../sync/clock";
import { useSync } from "../sync/provider";
import { color, space } from "../theme";
import { AdminBand, AdminHead, Figures } from "./admin-band";
import { Page, Part, Screen, text } from "./controls";
import { Card, Row } from "./rows";
import { Text } from "./text";
import { WhatsAppButton } from "./whatsapp-button";

export function AdminToday() {
  const { t, language } = useStrings();
  const a = t.adminToday;
  const { snapshot } = useSync();
  const kept = useKept(READS.today, (api) => api.overview.today.query(), {
    every: CYCLE_MS,
  });

  const today = kept.value;
  const zone = today?.timezone ?? snapshot?.data.company.timezone ?? "UTC";
  const minute = wallClock(new Date(), zone).minute;
  const jobName = new Map<string, string>([
    ...(snapshot?.data.jobs ?? []).map((j) => [j.id, j.name] as const),
    ...(today?.jobs ?? []).map((j) => [j.id, j.name] as const),
  ]);
  const nameOf = (id: string) => jobName.get(id) ?? "";
  const rows = today === null ? [] : attention(today, minute);
  const working =
    today?.people.filter((p) => ["working", "break"].includes(crewStatus(p, minute))) ??
    [];
  const expected =
    today?.people.filter((p) => crewStatus(p, minute) === "expected") ?? [];

  const head = { name: "admin-today", kept, onRefresh: () => void kept.refresh() };
  const counts = today === null ? null : crewCounts(today.people, minute);
  const figures = (
    <Figures name="admin-today" figures={bandCounts(counts, t.crew.status)} />
  );

  return (
    <Screen
      testID="admin-today"
      band={
        <AdminBand {...head} title={t.today.title}>
          {figures}
        </AdminBand>
      }
    >
      <Page>
        <AdminHead {...head} timeZone={zone} nothing={a.offline}>
          {figures}
        </AdminHead>
        {today !== null && (
          <>
            <Part title={a.attention}>
              {rows.length === 0 ? (
                <Text testID="attention-clear" style={text.body}>
                  {a.attentionClear}
                </Text>
              ) : (
                <Card testID="attention-list">
                  {rows.map((row) => {
                    const chat =
                      row.kind === "late" ? whatsAppLink(row.person.phone) : null;
                    return (
                      <Row key={row.key} style={styles.lines}>
                        <Text style={text.body}>
                          {row.kind === "open"
                            ? a.stillOpen(
                                row.person.name,
                                nameOf(row.jobId),
                                dayName(row.sinceDay, language),
                              )
                            : a.late(
                                row.person.name,
                                nameOf(row.jobId),
                                wallTime(row.start, language),
                              )}
                        </Text>
                        {row.kind === "open" ? (
                          <Text style={text.secondary}>{a.fixInOffice}</Text>
                        ) : chat === null ? (
                          <Text style={text.secondary}>{a.noNumber}</Text>
                        ) : (
                          <WhatsAppButton
                            testID={`attention-whatsapp-${row.person.id}`}
                            label
                            spoken={t.crew.person.whatsAppSpoken(row.person.name)}
                            onPress={() =>
                              void Linking.openURL(chat).catch(() => undefined)
                            }
                          />
                        )}
                      </Row>
                    );
                  })}
                </Card>
              )}
            </Part>

            <Part title={a.onTheClock}>
              {working.length === 0 ? (
                <Text style={text.body}>{a.nobodyWorking}</Text>
              ) : (
                <Card>
                  {working.map((p) => (
                    <Row key={p.person.id} style={styles.lines}>
                      <Text style={text.bodyStrong}>{p.person.name}</Text>
                      {p.clock.status !== "off" && (
                        <Text style={text.secondary}>
                          {(p.clock.status === "paused" ? a.onBreakAt : a.at)(
                            nameOf(p.clock.jobId),
                            timeOfDay(p.clock.since, zone, language),
                          )}
                        </Text>
                      )}
                    </Row>
                  ))}
                </Card>
              )}
            </Part>

            {/* Kept with nobody in it, as the two sections above are. */}
            <Part title={a.expected}>
              {expected.length === 0 ? (
                <Text testID="expected-none" style={text.body}>
                  {a.nobodyExpected}
                </Text>
              ) : (
                <Card>
                  {expected.map((p) => {
                    const next = p.shifts.find((s) => !s.clockedIn);
                    return (
                      <Row key={p.person.id} style={styles.lines}>
                        <Text style={text.bodyStrong}>{p.person.name}</Text>
                        {next !== undefined && (
                          <Text style={text.secondary}>
                            {a.expectedAt(
                              nameOf(next.jobId),
                              wallTime(next.start, language),
                            )}
                          </Text>
                        )}
                      </Row>
                    );
                  })}
                </Card>
              )}
            </Part>

            <Part title={a.money}>
              <Card>
                <Row style={styles.lines}>
                  {today.money.owed.length === 0 ? (
                    <Text style={text.body}>{a.nothingOwed}</Text>
                  ) : (
                    today.money.owed.map((o) => (
                      <Text key={o.currency} style={text.bodyStrong}>
                        {a.owed(money(o.cents, o.currency, language), o.invoices)}
                      </Text>
                    ))
                  )}
                  {today.money.overdue.map((o) => (
                    <Text key={o.currency} style={[text.secondary, styles.overdue]}>
                      {a.overdue(money(o.cents, o.currency, language))}
                    </Text>
                  ))}
                </Row>
                <Row style={styles.lines}>
                  <Text style={text.body}>{a.drafts(today.money.drafts)}</Text>
                </Row>
                <Row style={styles.lines}>
                  <Text style={text.body}>
                    {a.notInvoiced(today.money.completeJobsNotInvoiced)}
                  </Text>
                </Row>
              </Card>
            </Part>
          </>
        )}
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  overdue: { color: color.problemInk },
  lines: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: space[1],
  },
});
