// Invoices, admins only: the office's list, newest first, as the office keeps it. On the navy
// band the office's figures, what is owed and the overdue part of it; then each invoice as a
// row: its number, the customer, what is owed (or what a draft comes to), its status in the
// office's tone and Not sent where it applies. A row opens the invoice over the list. Nothing
// is drafted, issued or voided on a phone: a draft opens to be read. A worker has no such tab
// and is sent to Today.
//
// The list and its figures are kept reads (admin/kept.ts): shown at once when this phone has
// them, read again behind them, and with no connection kept under a card that says when.
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { notSent, type InvoiceList, type Totals } from "../../../admin/invoices";
import { READS } from "../../../admin/kept";
import { useKept } from "../../../admin/kept-provider";
import { age, money } from "../../../format";
import { useStrings } from "../../../i18n";
import { useLayout } from "../../../layout";
import { CYCLE_MS } from "../../../sync/clock";
import { useSync } from "../../../sync/provider";
import { border, color, icon, size, space } from "../../../theme";
import { Band } from "../../../ui/band";
import { Button, Screen, text } from "../../../ui/controls";
import { InvoiceMarks } from "../../../ui/invoice-status";
import { KeptOffline } from "../../../ui/kept-offline";
import { Press } from "../../../ui/press";
import { SyncChip } from "../../../ui/sync-chip";
import { Text } from "../../../ui/text";

export default function Invoices() {
  const { t, language } = useStrings();
  const s = t.invoices;
  const router = useRouter();
  const huge = useLayout().text === "huge";
  const { snapshot } = useSync();
  const admin = snapshot?.data.me.role === "admin";
  const zone = snapshot?.data.company.timezone ?? "UTC";

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const list = useKept<InvoiceList>(
    admin ? READS.invoices : null,
    (a) => a.invoice.list.query(),
    { every: CYCLE_MS },
  );
  const totals = useKept<Totals>(
    admin ? READS.totals : null,
    (a) => a.invoice.totals.query(),
    { every: CYCLE_MS },
  );

  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const sum = (rows: { currency: string; cents: number }[]) =>
    rows.map((r) => money(r.cents, r.currency, language)).join(" + ");
  const figures = totals.value;
  // The band's fact, as the office's header has it: what is owed, and what of it is late.
  const fact =
    figures === null ? null : (
      <View testID="invoices-figures" style={styles.fact}>
        <Text style={[text.heading, styles.onNavy]}>
          {figures.outstanding.length > 0
            ? s.outstanding(sum(figures.outstanding))
            : s.nothingOwed}
        </Text>
        {figures.overdue.length > 0 && (
          <Text style={[text.body, styles.onNavy]}>
            {s.overdue(sum(figures.overdue))}
          </Text>
        )}
      </View>
    );
  const items = list.value?.items ?? [];

  return (
    <Screen
      testID="invoices"
      band={
        <Band title={s.title} beside={<SyncChip />}>
          {fact}
        </Band>
      }
    >
      <ScrollView contentContainerStyle={styles.page}>
        {/* At the largest text the band keeps its title alone: the fact is here instead. */}
        {huge && figures !== null && (
          <Text style={text.bodyStrong}>
            {figures.outstanding.length > 0
              ? s.outstanding(sum(figures.outstanding))
              : s.nothingOwed}
          </Text>
        )}
        <View style={huge ? styles.ageStack : styles.age}>
          <Text testID="invoices-age" style={[text.secondary, !huge && styles.fill]}>
            {list.at !== null
              ? t.week.updated(age(Math.max(0, now - list.at), t.age))
              : list.failed
                ? ""
                : t.loading}
          </Text>
          <Button
            testID="invoices-refresh"
            kind="secondary"
            label={list.reading ? t.sync.checking : t.crew.refresh}
            disabled={list.reading}
            onPress={() => {
              void list.refresh();
              void totals.refresh();
            }}
          />
        </View>
        {list.failed && (
          <KeptOffline
            testID="invoices-offline"
            at={list.at}
            timeZone={zone}
            nothing={s.offline}
          />
        )}
        {list.value?.truncated === true && (
          <Text testID="invoices-truncated" style={text.secondary}>
            {s.truncated(items.length)}
          </Text>
        )}
        {list.value !== null && items.length === 0 && (
          <View testID="invoices-empty" style={styles.card}>
            <Ionicons
              name="document-text-outline"
              size={icon.large}
              color={color.inkSecondary}
            />
            <Text style={text.body}>{s.empty}</Text>
          </View>
        )}
        {items.length > 0 && (
          <View style={styles.list}>
            {items.map((row, i) => {
              const title = row.number === null ? s.status.draft : s.number(row.number);
              const figure =
                row.state === "draft"
                  ? s.comesTo(money(row.totalCents, row.currency, language))
                  : s.owes(money(row.owedCents, row.currency, language));
              const unsent = notSent(row);
              return (
                <Press
                  key={row.id}
                  testID={`invoices-row-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={s.rowSpoken(
                    title,
                    row.customer.name,
                    [s.status[row.status], ...(unsent ? [s.notSent] : [])].join(", "),
                    figure,
                  )}
                  onPress={() => router.push(`/invoices/${row.id}`)}
                  style={styles.row}
                >
                  <View style={styles.fill}>
                    {/* The title's own id: a flow taps it, never a tall row's middle. */}
                    <Text testID={`invoices-row-${i}-title`} style={text.bodyStrong}>
                      {title}
                    </Text>
                    <Text style={text.body}>{row.customer.name}</Text>
                    <Text style={[text.secondary, styles.figures]}>{figure}</Text>
                    <View style={styles.mark}>
                      <InvoiceMarks
                        testID={`invoices-row-${i}`}
                        status={row.status}
                        notSent={unsent}
                      />
                    </View>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={icon.line}
                    color={color.inkSecondary}
                  />
                </Press>
              );
            })}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { gap: space[4], paddingBottom: space[6] },
  fact: { gap: space[1] },
  onNavy: { color: color.onAction },
  age: { flexDirection: "row", alignItems: "center", gap: space[3] },
  ageStack: { gap: space[3] },
  card: {
    gap: space[2],
    padding: space[4],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  list: { gap: space[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.primary,
    padding: space[3],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  figures: { fontVariant: ["tabular-nums"] },
  mark: { paddingTop: space[1] },
});
