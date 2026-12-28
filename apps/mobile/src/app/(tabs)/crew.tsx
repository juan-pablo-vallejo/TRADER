// Crew: the company's today, for an admin on a jobsite. It is other people's day, read from
// the server when the tab is in front and every minute after (admin/kept.ts), kept only
// while the app runs; unreachable, the last answer stays under a card that says how old it
// is, never as current. Every write is the office's own procedure, made with a connection,
// and reads again what it changed. A status is named by the one function the office shares
// (`@trader/api/contract`, crewStatus). A person's row and their sheet, with a shift added
// and a move to another job, are the ones an admin's Today has too (ui/person-sheet.tsx); a
// jobsite's sheet and its location are here.
import {
  crewCounts,
  crewStatus,
  JOBSITE_RADIUS_M,
  whatsAppLink,
} from "@trader/api/contract";
import { Redirect } from "expo-router";
import { useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";

import { bandCounts, greyedWhy, READS } from "../../admin/kept";
import { useAdminApi, useKept, useWrote } from "../../admin/kept-provider";
import { announce, felt } from "../../feedback";
import { dayName } from "../../format";
import { useStrings } from "../../i18n";
import { currentFix } from "../../location";
import { byJob, lateFirst, noVerdict, type Refusal } from "../../sync/crew";
import { CYCLE_MS } from "../../sync/clock";
import { useSync } from "../../sync/provider";
import { mapsLink } from "../../sync/today";
import { useLayout } from "../../layout";
import { color, icon, space } from "../../theme";
import { AdminBand, AdminHead, Figures } from "../../ui/admin-band";
import { Pill } from "../../ui/choice";
import { Button, Labelled, Page, Pair, Screen, text } from "../../ui/controls";
import { Icon } from "../../ui/icon";
import { KeptRest } from "../../ui/kept-offline";
import { Notice } from "../../ui/notice";
import { statusBadge } from "../../ui/person-row";
import { PeopleSheet, usePeople } from "../../ui/person-sheet";
import { Card, Chevron, Row } from "../../ui/rows";
import { SheetPage } from "../../ui/sheet";
import { StillCard } from "../../ui/still";
import { Text } from "../../ui/text";
import { WhatsAppButton } from "../../ui/whatsapp-button";

// The radius a jobsite gets when its location is set from the phone: the server's default.
const SET_RADIUS_M = JOBSITE_RADIUS_M;

// A jobsite's sheet, and the question whether to set its location. A person's is the shared
// one, in the same `Sheet`.
type Open = null | { kind: "job" | "locate"; id: string };

type Group = ReturnType<typeof byJob>[number];

type Problem = Refusal | "unknown" | "noFix";

export default function CrewTab() {
  const { t, language } = useStrings();
  const layout = useLayout();
  // From a large text size a status goes under the name it belongs to: beside it, the
  // pill takes the line and the name is pressed to a letter a line (layout.ts).
  const stacked = layout.text !== "default";
  const { snapshot, refused, online, heard } = useSync();
  const [view, setView] = useState<"person" | "job">("person");
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);

  const api = useAdminApi();
  const wrote = useWrote();
  const admin = snapshot?.data.me.role === "admin";
  // Today's answer, the one Today shows too, read again every minute while Crew is in front.
  const kept = useKept(admin ? READS.today : null, (a) => a.overview.today.query(), {
    every: CYCLE_MS,
  });
  const people = usePeople(kept, "/crew", () => setOpen(null));

  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const crew = kept.value;
  const { zone, minute, nameOf } = people;
  const counts = crew === null ? null : crewCounts(crew.people, minute);
  const groups = crew === null ? [] : byJob(crew, minute);
  const openedJob =
    open === null ? null : (groups.find((g) => g.job.id === open.id) ?? null);
  const close = () => {
    people.close();
    setOpen(null);
    setProblem(null);
  };

  const problemText = (p: Problem): string =>
    p === "noFix" ? t.crew.job.noFix : t.crew.refusal[p];
  // A refusal: shown over the button, felt and said.
  const refuse = (p: Problem) => {
    setProblem(p);
    felt("error");
    announce(problemText(p));
  };
  const setLocation = async (id: string) => {
    if (api === null) return refuse("failed");
    setSaving(true);
    setProblem(null);
    try {
      const fix = await currentFix();
      if (fix === null) return refuse("noFix");
      // The place alone: job.setLocation writes nothing the office typed.
      const answer = await heard(
        api.job.setLocation.mutate({
          jobId: id,
          location: { ...fix, radiusM: SET_RADIUS_M },
        }),
      );
      if (answer.result !== "updated") return refuse("failed");
      close();
      people.written(t.crew.job.set, "locate");
    } catch (error) {
      // No answer came: it may have been set, so what it would change is read again. A
      // refused sign-in wrote nothing, and says so instead.
      void wrote("locate");
      refuse(noVerdict(error, "unknown"));
    } finally {
      setSaving(false);
    }
  };

  const head = { name: "crew", kept, onRefresh: () => void kept.refresh() };
  const figures = (
    <Figures
      name="crew"
      figures={bandCounts(counts, t.crew.status)}
      still={kept.failed ? 0 : 3}
    />
  );
  // By person or by job: known before the crew is, and stands from the start.
  const views = (
    <Pair
      sides={(["person", "job"] as const).map((which) => ({
        testID: `crew-view-${which}`,
        label: which === "person" ? t.crew.byPerson : t.crew.byJob,
        selected: view === which,
        onPress: () => setView(which),
      }))}
    />
  );
  // The screen's main button, at its foot from the start, before the crew is read too; at the
  // largest text after the list. Where the crew could not be read nothing can be changed:
  // greyed, and said why.
  const pinned = layout.text !== "huge";
  const add = (
    <>
      {kept.failed && (
        <Text
          testID="crew-needs-connection"
          style={[text.secondary, pinned && styles.why]}
        >
          {greyedWhy({ refused, online }, t)}
        </Text>
      )}
      <Button
        testID="crew-add"
        label={t.crew.addToday}
        disabled={kept.failed}
        onPress={() => people.add(null)}
      />
    </>
  );

  const jobPage = (group: Group, kind: "job" | "locate") =>
    kind === "job" ? (
      <SheetPage testID="crew-job-sheet" title={group.job.name} closeID="crew-job-close">
        <Labelled label={t.crew.job.here}>
          {group.here.length === 0 ? (
            <Text testID="job-nobody" style={text.secondary}>
              {t.crew.job.nobodyHere}
            </Text>
          ) : (
            <Card flat>
              {lateFirst(group.here).map(({ person }, i) =>
                people.row(person, `job-here-${i}`, { at: group.job.id }),
              )}
            </Card>
          )}
        </Labelled>
        {group.scheduled.length > 0 && (
          <Labelled label={t.crew.job.scheduled}>
            <Card flat>
              {lateFirst(group.scheduled).map(({ person }, i) =>
                people.row(person, `job-scheduled-${i}`, { at: group.job.id }),
              )}
            </Card>
          </Labelled>
        )}
        <Labelled label={t.today.job.address}>
          {group.job.address === null ? (
            <Text style={text.secondary}>{t.today.job.noAddress}</Text>
          ) : (
            <>
              <Text testID="crew-job-address" style={text.body} selectable>
                {group.job.address}
              </Text>
              <Button
                testID="crew-job-maps"
                kind="secondary"
                label={t.today.job.openMaps}
                onPress={() =>
                  void Linking.openURL(mapsLink(group.job.address!, Platform.OS)).catch(
                    () => undefined,
                  )
                }
              />
            </>
          )}
        </Labelled>
        <View style={styles.set}>
          {group.job.location === null ? (
            // Something to set right, and the button under it does.
            <Notice flag testID="job-not-located">
              {t.crew.job.notLocated}
            </Notice>
          ) : (
            <Text testID="job-located" style={text.secondary}>
              {t.crew.job.located}
            </Text>
          )}
          {kept.failed && (
            <Text testID="job-needs-connection" style={text.secondary}>
              {greyedWhy({ refused, online }, t)}
            </Text>
          )}
          <Button
            testID="job-set-location"
            kind="secondary"
            label={t.crew.job.setLocation}
            disabled={kept.failed}
            onPress={() => {
              setProblem(null);
              setOpen({ kind: "locate", id: group.job.id });
            }}
          />
        </View>
      </SheetPage>
    ) : (
      <SheetPage
        testID="locate-sheet"
        title={t.crew.job.confirmTitle}
        closeID="locate-close"
        form={{
          cancel: { testID: "locate-cancel" },
          act: {
            testID: "locate-confirm",
            label: saving ? t.crew.job.locating : t.crew.job.confirm,
            disabled: saving,
            onPress: () => void setLocation(group.job.id),
          },
          problem: problem !== null && (
            <Notice
              flag={problem === "unknown"}
              testID="crew-problem"
              accessibilityRole="alert"
            >
              {problemText(problem)}
            </Notice>
          ),
          busy: saving,
          changed: false,
        }}
      >
        <Text testID="locate-body" style={text.body}>
          {t.crew.job.confirmBody(group.job.name, SET_RADIUS_M)}
        </Text>
      </SheetPage>
    );

  return (
    <Screen
      testID="crew"
      band={
        <AdminBand {...head} title={t.crew.title}>
          {figures}
        </AdminBand>
      }
      foot={pinned && add}
    >
      <Page>
        <AdminHead {...head} timeZone={zone} nothing={t.crew.offline} restBelow>
          {figures}
        </AdminHead>
        {crew === null && !kept.failed && (
          <>
            {views}
            <StillCard />
          </>
        )}
        {crew !== null && (
          <>
            {crew.earlier.length > 0 && (
              <View testID="crew-earlier" style={styles.earlier}>
                <View style={styles.earlierHead}>
                  <Icon name="flag" size={icon.status} color={color.attentionInk} />
                  <Text style={[text.label, styles.fill, styles.attention]}>
                    {t.crew.earlierTitle}
                  </Text>
                </View>
                <Card>
                  {crew.earlier.map((e, i) => {
                    const chat = whatsAppLink(e.person.phone);
                    return (
                      <Row key={e.person.id} style={!layout.roomy && styles.under}>
                        <View style={layout.roomy && styles.fill}>
                          <Text style={text.bodyStrong}>{e.person.name}</Text>
                          <Text style={text.secondary}>
                            {t.crew.earlierRow(
                              nameOf(e.jobId),
                              dayName(e.sinceDay, language),
                            )}
                          </Text>
                        </View>
                        {chat !== null && (
                          <WhatsAppButton
                            testID={`crew-earlier-whatsapp-${i}`}
                            spoken={t.crew.person.whatsAppSpoken(e.person.name)}
                            onPress={() =>
                              void Linking.openURL(chat).catch(() => undefined)
                            }
                          />
                        )}
                      </Row>
                    );
                  })}
                </Card>
              </View>
            )}

            {views}

            {crew.people.length === 0 && (
              <Card>
                <Row>
                  <Text testID="crew-empty" style={[text.body, styles.fill]}>
                    {t.crew.empty}
                  </Text>
                </Row>
              </Card>
            )}

            {view === "person" && crew.people.length > 0 && (
              <Card>
                {lateFirst(
                  crew.people.map((person) => ({
                    person,
                    status: crewStatus(person, minute),
                  })),
                ).map(({ person }, i) => people.row(person, `crew-person-${i}`))}
              </Card>
            )}

            {view === "job" &&
              groups.map((g, i) => {
                // Whoever has a shift here and is on the clock at another job is there, and the
                // row says so in the place of how they stand here.
                const there = lateFirst([...g.here, ...g.scheduled]).map((one) => {
                  const { clock } = one.person;
                  const away = clock.status !== "off" && clock.jobId !== g.job.id;
                  return {
                    ...one,
                    away: away ? t.crew.person.at(nameOf(clock.jobId)) : null,
                  };
                });
                return (
                  <Card key={g.job.id}>
                    <Row
                      testID={`crew-job-${i}`}
                      accessibilityRole="button"
                      accessibilityLabel={[
                        g.job.name,
                        ...there.map(
                          ({ person, status, away }) =>
                            `${person.person.name}, ${away ?? t.crew.status[status]}`,
                        ),
                      ].join(", ")}
                      onPress={() => {
                        people.dismiss();
                        setOpen({ kind: "job", id: g.job.id });
                      }}
                      style={styles.job}
                    >
                      <View style={styles.jobLine}>
                        {/* Its own id, as a person row's name has: a flow taps it, never the
                            middle of a card that can be taller than the screen. */}
                        <Text
                          testID={`crew-job-${i}-name`}
                          style={[text.bodyStrong, styles.fill]}
                        >
                          {g.job.name}
                        </Text>
                        <Chevron />
                      </View>
                      {there.map(({ person, status, away }) =>
                        away !== null ? (
                          <View key={person.person.id}>
                            <Text style={text.body}>{person.person.name}</Text>
                            <Text testID={`crew-job-${i}-away`} style={text.secondary}>
                              {away}
                            </Text>
                          </View>
                        ) : (
                          <View
                            key={person.person.id}
                            style={stacked ? styles.jobPersonStacked : styles.jobLine}
                          >
                            <Text style={[text.body, !stacked && styles.fill]}>
                              {person.person.name}
                            </Text>
                            <Pill
                              {...statusBadge(
                                status,
                                t.crew.status,
                                `crew-job-${i}-${status}`,
                              )}
                            />
                          </View>
                        ),
                      )}
                    </Row>
                  </Card>
                );
              })}
          </>
        )}
        <KeptRest name="crew" kept={kept} timeZone={zone} />
        {!pinned && add}
      </Page>
      {/* It has nothing to show, and closes, when its person or jobsite left the answer. */}
      <PeopleSheet
        people={people}
        onClose={close}
        other={open !== null && openedJob !== null ? jobPage(openedJob, open.kind) : null}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  attention: { color: color.attentionInk },
  set: { gap: space[2] },
  earlier: { gap: space[2] },
  earlierHead: { flexDirection: "row", gap: space[2] },
  // The button's logo grows with the text: where that leaves the words too little it goes
  // under them.
  under: { flexDirection: "column", alignItems: "stretch" },
  // A job's own line, then a line a person.
  job: { flexDirection: "column", alignItems: "stretch" },
  jobLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
  jobPersonStacked: { alignItems: "flex-start", gap: space[1] },
  why: { textAlign: "center" },
});
