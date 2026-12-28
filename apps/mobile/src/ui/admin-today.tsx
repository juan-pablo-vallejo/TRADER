// An admin's Today: no clock-in, but what needs attention, as the office's Today shows it.
// Needs attention (sessions left open from an earlier day, people late for a shift, each by
// the shared rule, contract/crew.ts), who is on the clock now, who is expected, and money.
// It reads `overview.today` through the answer Crew shares (admin/kept.ts), again each
// cycle while it is in front; with no connection the last answer stays under a card that
// says when it was read. A person's row opens their sheet, the one Crew opens
// (ui/person-sheet.tsx). A late person has WhatsApp under theirs, and so has one whose session
// was left open, which is corrected in the office.
import { attention, crewCounts, crewStatus } from "@trader/api/contract";
import { useRouter } from "expo-router";
import { type ReactNode, useEffect } from "react";
import { StyleSheet, View } from "react-native";

import { bandCounts, READS } from "../admin/kept";
import { useKept } from "../admin/kept-provider";
import { leftForm } from "../admin/left-form";
import { dayName, money } from "../format";
import { useStrings } from "../i18n";
import { CYCLE_MS } from "../sync/clock";
import type { Crew, CrewPerson } from "../sync/crew";
import { useSync } from "../sync/provider";
import { color, space } from "../theme";
import { AdminBand, AdminHead, Figures } from "./admin-band";
import { Page, Part, Screen, text } from "./controls";
import { PeopleSheet, usePeople } from "./person-sheet";
import { Card, Row } from "./rows";
import { blank, StillCard } from "./still";
import { Text } from "./text";
import { WhatsAppButton } from "./whatsapp-button";

export function AdminToday() {
  const { t, language } = useStrings();
  const a = t.adminToday;
  const kept = useKept(READS.today, (api) => api.overview.today.query(), {
    every: CYCLE_MS,
  });
  const people = usePeople(kept, "/today");
  const { minute, nameOf } = people;
  // Signed in again from a form of another tab: the app opens on Today, and goes on to it. An
  // invoice's page has the list under it, as when it is opened from there.
  const router = useRouter();
  const me = useSync().snapshot?.data.me.id;
  useEffect(() => {
    const tab = me === undefined ? null : leftForm.tab(me);
    if (tab !== null && tab !== "/today") router.navigate(tab, { withAnchor: true });
  }, [me, router]);

  const today = kept.value;
  const rows = today === null ? [] : attention(today, minute);
  const standing = (...statuses: ReturnType<typeof crewStatus>[]) =>
    today?.people.filter((p) => statuses.includes(crewStatus(p, minute))) ?? [];
  const late = new Map(standing("late").map((p) => [p.person.id, p] as const));
  const working = standing("working", "break");
  const expected = standing("expected");

  const head = { name: "admin-today", kept, onRefresh: () => void kept.refresh() };
  const counts = today === null ? null : crewCounts(today.people, minute);
  const figures = (
    <Figures
      name="admin-today"
      figures={bandCounts(counts, t.crew.status)}
      still={kept.failed ? 0 : 3}
    />
  );

  // The one act these rows are here for: writing to the person. One may be in both.
  const write = (person: CrewPerson["person"], kind: "late" | "open") => {
    const chat = people.chat(person);
    return chat === null ? (
      <Text style={text.secondary}>{a.noNumber}</Text>
    ) : (
      <WhatsAppButton
        testID={`attention${kind === "open" ? "-open" : ""}-whatsapp-${person.id}`}
        {...chat}
      />
    );
  };
  // A group with nobody and nothing in it: one plain line, with no box around it.
  const none = (testID: string, said: string) => (
    <Text testID={testID} style={text.body}>
      {said}
    </Text>
  );
  // Each heading stands from the start, over a still card until the first answer.
  const part = (title: string, card: ReactNode, still = <StillCard />) => (
    <Part title={title}>{today === null ? still : card}</Part>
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
        <AdminHead {...head} timeZone={people.zone} nothing={a.offline}>
          {figures}
        </AdminHead>
        {(today !== null || !kept.failed) && (
          <>
            {part(
              a.attention,
              rows.length === 0 ? (
                none("attention-clear", a.attentionClear)
              ) : (
                <Card testID="attention-list">
                  {rows.map((row, i) => {
                    if (row.kind === "late") {
                      const person = late.get(row.person.id);
                      return (
                        person !== undefined &&
                        people.row(person, `attention-${i}`, {
                          under: write(row.person, "late"),
                        })
                      );
                    }
                    return (
                      <Row key={row.key} style={styles.lines}>
                        <Text style={text.body}>
                          {a.stillOpen(
                            row.person.name,
                            nameOf(row.jobId),
                            dayName(row.sinceDay, language),
                          )}
                        </Text>
                        <Text style={text.secondary}>{a.fixInOffice}</Text>
                        <View style={styles.write}>{write(row.person, "open")}</View>
                      </Row>
                    );
                  })}
                </Card>
              ),
            )}

            {part(
              a.onTheClock,
              working.length === 0 ? (
                none("working-none", a.nobodyWorking)
              ) : (
                <Card>{working.map((p, i) => people.row(p, `working-${i}`))}</Card>
              ),
            )}

            {/* Kept with nobody in it, as the two sections above are. The heading says how
                these stand: no badge says it again. */}
            {part(
              a.expected,
              expected.length === 0 ? (
                none("expected-none", a.nobodyExpected)
              ) : (
                <Card>
                  {expected.map((p, i) =>
                    people.row(p, `expected-${i}`, { says: false }),
                  )}
                </Card>
              ),
            )}

            {part(
              a.money,
              today !== null && <Money of={today.money} />,
              <StillCard rows={3} parts={[[blank.body]]} />,
            )}
          </>
        )}
      </Page>
      <PeopleSheet people={people} />
    </Screen>
  );
}

// What is owed, the drafts, and the complete jobs with no invoice: read here, and nothing of
// it opens.
function Money({ of }: { of: Crew["money"] }) {
  const { t, language } = useStrings();
  const a = t.adminToday;
  return (
    <Card>
      <Row style={styles.lines}>
        {of.owed.length === 0 ? (
          <Text style={text.body}>{a.nothingOwed}</Text>
        ) : (
          of.owed.map((o) => (
            <Text key={o.currency} style={text.bodyStrong}>
              {a.owed(money(o.cents, o.currency, language), o.invoices)}
            </Text>
          ))
        )}
        {of.overdue.map((o) => (
          <Text key={o.currency} style={[text.secondary, styles.overdue]}>
            {a.overdue(money(o.cents, o.currency, language))}
          </Text>
        ))}
      </Row>
      <Row style={styles.lines}>
        <Text style={text.body}>{a.drafts(of.drafts)}</Text>
      </Row>
      <Row style={styles.lines}>
        <Text style={text.body}>{a.notInvoiced(of.completeJobsNotInvoiced)}</Text>
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  overdue: { color: color.problemInk },
  lines: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: space[1],
  },
  write: { paddingTop: space[2] },
});
