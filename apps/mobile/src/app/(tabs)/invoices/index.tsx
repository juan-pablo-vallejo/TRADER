// Invoices, admins only: the office's list, newest first, as the office keeps it. On the navy
// band the office's figures, what is owed and the overdue part of it, which brings the first
// overdue invoice into view; then each invoice as a row: the customer and what is owed (or
// what a draft comes to), under them its number and the day it is due, and its status in the
// office's tone with Not sent where it applies. A row opens the invoice over the list.
// Nothing is drafted, issued or voided on a phone: a draft opens to be read. A worker has no
// such tab and is sent to Today.
//
// The list and its figures are kept reads (admin/kept.ts): shown at once when this phone has
// them, read again behind them, and with no connection kept under a card that says when.
import { Redirect, useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { StyleSheet, View } from "react-native";

import {
  notSent,
  rowFigure,
  rowLine,
  type InvoiceList,
  type Totals,
} from "../../../admin/invoices";
import { READS } from "../../../admin/kept";
import { useKept } from "../../../admin/kept-provider";
import { money, parted } from "../../../format";
import { useStrings } from "../../../i18n";
import { useLayout } from "../../../layout";
import { CYCLE_MS } from "../../../sync/clock";
import { useSync } from "../../../sync/provider";
import { color, space } from "../../../theme";
import { AdminBand, AdminHead, Figures } from "../../../ui/admin-band";
import { Page, Screen, text } from "../../../ui/controls";
import { InvoiceMarks } from "../../../ui/invoice-status";
import { Card, Chevron, Row } from "../../../ui/rows";
import { useBring } from "../../../ui/scrolled";
import { blank, StillCard } from "../../../ui/still";
import { Text } from "../../../ui/text";

export default function Invoices() {
  const { t, language } = useStrings();
  const s = t.invoices;
  const router = useRouter();
  const { snapshot, refused } = useSync();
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

  const { scroller, row: firstLate, bring } = useBring();
  const layout = useLayout();

  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const sum = (rows: { currency: string; cents: number }[]) =>
    rows.map((r) => money(r.cents, r.currency, language)).join(" + ");
  // The band's fact, as the office's header has it: what is owed, and what of it is late.
  const { outstanding, overdue } = totals.value ?? { outstanding: [], overdue: [] };
  // Said in the band where the list itself was read: where it was not, the page's box says it.
  const unread = totals.value === null && totals.failed && !list.failed;
  const items = list.value?.items ?? [];
  const late = items.findIndex((row) => row.status === "overdue");
  const figures = (
    <Figures
      name="invoices"
      figures={
        totals.value === null
          ? unread
            ? []
            : null
          : outstanding.length === 0
            ? []
            : [{ id: "owed", value: sum(outstanding), word: s.outstanding }]
      }
      still={totals.failed ? 0 : 1}
      none={
        !unread
          ? s.nothingOwed
          : refused
            ? t.today.nothingLoaded.signIn
            : t.crew.refusal.failed
      }
      under={overdue.length > 0 ? s.overdue(sum(overdue)) : undefined}
      // An older one than the list reaches cannot be shown.
      onUnder={late === -1 ? undefined : bring}
    />
  );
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
      <Page ref={scroller}>
        <AdminHead {...head} timeZone={zone} nothing={s.offline}>
          {figures}
        </AdminHead>
        {list.value?.truncated === true && (
          <Text testID="invoices-newest" style={text.secondary}>
            {s.truncated(items.length)}
          </Text>
        )}
        {/* The room of a row: its customer, the figure where it is sure to stand under it, its
            number with the day, and its mark. */}
        {list.value === null && !list.failed && (
          <StillCard
            parts={[
              [
                blank.body,
                ...(sumUnder(layout) ? [blank.body] : []),
                blank.secondary,
                ...(layout.text === "huge" ? [blank.secondary] : []),
              ],
              [blank.badge],
            ]}
          />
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
            {items.map((row, i) => (
              <InvoiceRow
                key={row.id}
                ref={i === late ? firstLate : undefined}
                testID={`invoices-row-${i}`}
                invoice={row}
                onPress={() => router.push(`/invoices/${row.id}`)}
              />
            ))}
          </Card>
        )}
      </Page>
    </Screen>
  );
}

// Where no figure stands at the end of its customer's line, however short the two are.
const sumUnder = (layout: Pick<ReturnType<typeof useLayout>, "narrow" | "text">) =>
  layout.text === "huge" || (layout.narrow && layout.text !== "default");

// A customer's name longer than this would take a third line beside its figure.
const LONG = 40;

function InvoiceRow({
  invoice,
  testID,
  ref,
  onPress,
}: {
  invoice: InvoiceList["items"][number];
  testID: string;
  ref?: ComponentProps<typeof Row>["ref"];
  onPress: () => void;
}) {
  const { t, language } = useStrings();
  const s = t.invoices;
  const layout = useLayout();
  const { name } = invoice.customer;
  const line = rowLine(invoice, language, s);
  const unsent = notSent(invoice);
  const figure = rowFigure(invoice);
  const amount = figure && money(figure.cents, invoice.currency, language);
  // The figure on a line of its own, under the customer.
  const under =
    name.length > LONG || sumUnder(layout) || !layout.level(name, amount ?? "");
  const draft = figure?.unit === "total";
  const unit = draft ? s.draftTotal : s.outstanding;
  const sum = (
    <Text style={[draft ? styles.quiet : text.bodyStrong, styles.figures]}>{amount}</Text>
  );
  const marks = (
    <InvoiceMarks testID={testID} status={invoice.status} notSent={unsent} listed />
  );
  const words = line !== null && (
    <Text
      style={[text.secondary, styles.figures]}
      {...parted(line, layout.text === "huge")}
    />
  );
  return (
    <Row
      ref={ref}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[
        name,
        line,
        s.status[invoice.status],
        unsent && s.notSent,
        figure !== null && `${amount} ${unit}`,
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={onPress}
    >
      <View style={styles.fill}>
        <View style={styles.line}>
          {/* The customer's own id: a flow taps it, never a tall row's middle. */}
          <Text testID={`${testID}-title`} style={[text.bodyStrong, styles.fill]}>
            {name}
          </Text>
          {!under && figure !== null && sum}
        </View>
        {under && figure !== null && (
          <View style={styles.own}>
            {sum}
            <Text style={text.secondary}>{unit}</Text>
          </View>
        )}
        <View style={styles.line}>
          {/* A draft with no day due has its mark here, in the place of the words. */}
          <View style={styles.fill}>{words || marks}</View>
          {!under && figure !== null && <Text style={text.secondary}>{unit}</Text>}
        </View>
        {words && <View style={styles.marks}>{marks}</View>}
      </View>
      <Chevron />
    </Row>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  line: { flexDirection: "row", alignItems: "baseline", columnGap: space[3] },
  own: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space[2],
  },
  quiet: { ...text.body, color: color.inkSecondary },
  figures: { fontVariant: ["tabular-nums"] },
  marks: { paddingTop: space[2] },
});
