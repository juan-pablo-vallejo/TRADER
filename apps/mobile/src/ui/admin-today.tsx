// An admin's Today: no clock-in, but what needs attention, as the office's Today shows it.
// Needs attention (sessions left open from an earlier day, people late for a shift, each by
// the shared rule, contract/crew.ts), who is on the clock now, who is expected, and money.
// It reads `overview.today` through the answer Crew shares (admin/kept.ts), again each
// cycle while it is in front; with no connection the last answer stays under a card that
// says when it was read. A late person has WhatsApp beside them; a session left open is
// corrected in the office.
import { attention, crewStatus, wallClock, whatsAppLink } from "@trader/api/contract";
import { Linking, ScrollView, StyleSheet, View } from "react-native";

import { READS } from "../admin/kept";
import { useKept } from "../admin/kept-provider";
import { dayName, money, timeOfDay, wallTime } from "../format";
import { useStrings } from "../i18n";
import { CYCLE_MS } from "../sync/clock";
import { useSync } from "../sync/provider";
import { color, size, space } from "../theme";
import { Button, Screen, text } from "./controls";
import { Band } from "./band";
import { KeptOffline } from "./kept-offline";
import { SyncChip } from "./sync-chip";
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

  return (
    <Screen
      testID="admin-today"
      band={<Band title={t.today.title} beside={<SyncChip />} />}
    >
      <ScrollView contentContainerStyle={styles.page}>
        {/* No connection, said as Crew says it, with the last answer kept under it and
            Check now to ask again. */}
        {kept.failed && (
          <>
            <KeptOffline
              testID="admin-today-offline"
              at={kept.at}
              timeZone={zone}
              nothing={a.offline}
            />
            <Button
              testID="admin-today-refresh"
              kind="secondary"
              label={kept.reading ? t.sync.checking : t.crew.refresh}
              disabled={kept.reading}
              onPress={() => void kept.refresh()}
            />
          </>
        )}
        {today !== null && (
          <>
            <Text style={text.label} accessibilityRole="header">
              {a.attention}
            </Text>
            {rows.length === 0 ? (
              <Text testID="attention-clear" style={text.body}>
                {a.attentionClear}
              </Text>
            ) : (
              <View testID="attention-list" style={styles.list}>
                {rows.map((row) => {
                  const chat =
                    row.kind === "late" ? whatsAppLink(row.person.phone) : null;
                  return (
                    <View key={row.key} style={styles.row}>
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
                    </View>
                  );
                })}
              </View>
            )}

            <Text style={text.label} accessibilityRole="header">
              {a.onTheClock}
            </Text>
            {working.length === 0 ? (
              <Text style={text.body}>{a.nobodyWorking}</Text>
            ) : (
              <View style={styles.list}>
                {working.map((p) => (
                  <View key={p.person.id} style={styles.row}>
                    <Text style={text.bodyStrong}>{p.person.name}</Text>
                    {p.clock.status !== "off" && (
                      <Text style={text.secondary}>
                        {(p.clock.status === "paused" ? a.onBreakAt : a.at)(
                          nameOf(p.clock.jobId),
                          timeOfDay(p.clock.since, zone, language),
                        )}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            )}

            {/* Kept with nobody in it, as the two sections above are. */}
            <Text style={text.label} accessibilityRole="header">
              {a.expected}
            </Text>
            {expected.length === 0 ? (
              <Text testID="expected-none" style={text.body}>
                {a.nobodyExpected}
              </Text>
            ) : (
              <>
                <View style={styles.list}>
                  {expected.map((p) => {
                    const next = p.shifts.find((s) => !s.clockedIn);
                    return (
                      <View key={p.person.id} style={styles.row}>
                        <Text style={text.bodyStrong}>{p.person.name}</Text>
                        {next !== undefined && (
                          <Text style={text.secondary}>
                            {a.expectedAt(
                              nameOf(next.jobId),
                              wallTime(next.start, language),
                            )}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              </>
            )}

            <Text style={text.label} accessibilityRole="header">
              {a.money}
            </Text>
            <View style={styles.list}>
              <View style={styles.row}>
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
                  <Text key={o.currency} style={text.attention}>
                    {a.overdue(money(o.cents, o.currency, language))}
                  </Text>
                ))}
              </View>
              <View style={styles.row}>
                <Text style={text.body}>{a.drafts(today.money.drafts)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={text.body}>
                  {a.notInvoiced(today.money.completeJobsNotInvoiced)}
                </Text>
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[3], paddingBottom: space[6] },
  list: { gap: space[2] },
  row: {
    gap: space[1],
    minHeight: size.target,
    justifyContent: "center",
    padding: space[3],
    borderRadius: size.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.border,
    backgroundColor: color.surface,
  },
});
