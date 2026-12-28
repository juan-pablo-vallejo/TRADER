// Invoices, admins only: the office's list, newest first, as the office keeps it. On the navy
// band the office's figures, what is owed and the overdue part of it; then each invoice as a
// row: its number, the customer, what is owed (or what a draft comes to), its status in the
// office's tone and Not sent where it applies. A row opens the invoice over the list. Nothing
// is drafted, issued or voided on a phone: a draft opens to be read. A worker has no such tab
// and is sent to Today.
//
// The list and its figures are kept reads (admin/kept.ts): shown at once when this phone has
// them, read again behind them, and with no connection kept under a card that says when.
import { Redirect, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { notSent, type InvoiceList, type Totals } from "../../../admin/invoices";
import { READS } from "../../../admin/kept";
import { useKept } from "../../../admin/kept-provider";
import { money } from "../../../format";
import { useStrings } from "../../../i18n";
import { CYCLE_MS } from "../../../sync/clock";
import { useSync } from "../../../sync/provider";
import { space } from "../../../theme";
import { AdminBand, AdminHead, Figures } from "../../../ui/admin-band";
import { Page, Screen, text } from "../../../ui/controls";
import { InvoiceMarks } from "../../../ui/invoice-status";
import { Card, Chevron, Row } from "../../../ui/rows";
import { Text } from "../../../ui/text";

export default function Invoices() {
  const { t, language } = useStrings();
  const s = t.invoices;
  const router = useRouter();
  const { snapshot } = useSync();
  const admin = snapshot?.data.me.role === "admin";
  const zone = snapshot?.data.company.timezone ?? "UTC";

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
  // The band's fact, as the office's header has it: what is owed, and what of it is late.
  const { outstanding, overdue } = totals.value ?? { outstanding: [], overdue: [] };
  const figures = (
    <Figures
      name="invoices"
      figures={
        totals.value === null
          ? null
          : outstanding.length === 0
            ? []
            : [{ id: "owed", value: sum(outstanding), word: s.outstanding }]
      }
      none={s.nothingOwed}
      under={overdue.length > 0 ? s.overdue(sum(overdue)) : undefined}
    />
  );
  const items = list.value?.items ?? [];
  const head = {
    name: "invoices",
    kept: list,
    onRefresh: () => {
      void list.refresh();
      void totals.refresh();
    },
  };

  return (
    <Screen
      testID="invoices"
      band={
        <AdminBand {...head} title={s.title}>
          {figures}
        </AdminBand>
      }
    >
      <Page>
        <AdminHead {...head} timeZone={zone} nothing={s.offline}>
          {figures}
        </AdminHead>
        {list.value?.truncated === true && (
          <Text testID="invoices-truncated" style={text.secondary}>
            {s.truncated(items.length)}
          </Text>
        )}
        {list.value !== null && items.length === 0 && (
          <Card testID="invoices-empty">
            <Row>
              <Text style={[text.body, styles.fill]}>{s.empty}</Text>
            </Row>
          </Card>
        )}
        {items.length > 0 && (
          <Card>
            {items.map((row, i) => {
              const title = row.number === null ? s.status.draft : s.number(row.number);
              const figure =
                row.state === "draft"
                  ? s.comesTo(money(row.totalCents, row.currency, language))
                  : s.owes(money(row.owedCents, row.currency, language));
              const unsent = notSent(row);
              return (
                <Row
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
                  <Chevron />
                </Row>
              );
            })}
          </Card>
        )}
      </Page>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  figures: { fontVariant: ["tabular-nums"] },
  mark: { paddingTop: space[1] },
});
