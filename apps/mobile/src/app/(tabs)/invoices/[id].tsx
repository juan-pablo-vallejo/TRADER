// One invoice, admins only, pushed over the list with the platform's own back. The phone
// reads it, emails it and records a payment on it; nothing is drafted, issued or voided
// here, so a draft is read only and says where it is written. The one main button follows
// the invoice, as the office's does (admin/invoices.ts, nextStep), and Record a payment's
// method starts at the one the customer last paid with, and says so. Each write is the
// office's own procedure (`invoice.recordPayment`, `invoice.send`) under an id minted when
// its sheet opens; how a write whose answer is lost is kept and tried again is
// admin/invoices.ts (reopenWrite, trySend). After a write the list, its figures, this
// invoice and Today's money are read again (admin/kept.ts).
//
// The PDF is the office's page (`invoice.pdf`), written to the app's cache and shown by the
// phone's own viewer: Quick Look on iOS, an installed PDF app on Android, each with its own
// share. `File.write` with base64 and `File.preview` are expo-file-system's
// (docs.expo.dev/versions/latest/sdk/filesystem, "Previewing files", read 2026-12-14; the
// installed SDK 58 module's typings say the same).
import {
  dayIn,
  offeredMethod,
  PAYMENT_METHODS,
  type PaymentMethod,
  wallClock,
} from "@trader/api/contract";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import {
  afterSend,
  amountText,
  canEmail,
  canPay,
  centsOf,
  type Invoice,
  looksLikeEmail,
  nextStep,
  notSent,
  paidOnStep,
  paymentProblem,
  reopenWrite,
  sendVerdict,
  type PayProblem,
  type SendVerdict,
  type SheetWrite,
  trySend,
} from "../../../admin/invoices";
import { READS } from "../../../admin/kept";
import { useAdminApi, useKept, useWrote } from "../../../admin/kept-provider";
import { announce, felt } from "../../../feedback";
import { dayName, money, timeOfDay } from "../../../format";
import { useStrings } from "../../../i18n";
import { createMinter } from "../../../ids";
import { useSync } from "../../../sync/provider";
import { border, color, icon, size, space } from "../../../theme";
import { Choice } from "../../../ui/choice";
import { Button, Screen, text } from "../../../ui/controls";
import { Field } from "../../../ui/field";
import { InvoiceMarks } from "../../../ui/invoice-status";
import { KeptOffline } from "../../../ui/kept-offline";
import { Press } from "../../../ui/press";
import { Sheet } from "../../../ui/sheet";
import { Text } from "../../../ui/text";
import { Toast, type ToastState } from "../../../ui/toast";

const mint = createMinter((count) => Crypto.getRandomBytes(count));
const newId = () => mint(Date.now());

const METHODS = PAYMENT_METHODS;
type Method = PaymentMethod;

// Each invoice's payment and email in flight, by invoice id. Held outside the screen, so
// leaving the invoice and coming back keeps a send whose answer was lost.
// `byLast`: the method stands at the customer's last one, which the sheet then says.
type PayForm = {
  paid: string;
  paidOn: string;
  method: Method;
  byLast: boolean;
  memo: string;
};
const payWrites = new Map<string, SheetWrite<PayForm>>();
const emailWrites = new Map<string, SheetWrite<{ to: string }>>();

// The line that an earlier send may have gone through, where the catalog has it.
const mayHaveGone = (problems: object): string | null =>
  "unsure" in problems && typeof problems.unsure === "string" ? problems.unsure : null;

export default function InvoiceScreen() {
  const { t, language } = useStrings();
  const s = t.invoices;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { snapshot } = useSync();
  const api = useAdminApi();
  const wrote = useWrote();
  const admin = snapshot?.data.me.role === "admin";
  const zone = snapshot?.data.company.timezone ?? "UTC";
  const today = wallClock(new Date(), zone).day;

  const kept = useKept<Invoice>(
    admin && typeof id === "string" ? READS.invoice(id) : null,
    (a) => a.invoice.read.query({ invoiceId: id }),
  );
  const invoice = kept.value;

  const [open, setOpen] = useState<null | "pay" | "email">(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toasts = useRef(0);
  const dismiss = useCallback(() => setToast(null), []);
  // Record a payment's fields, and the write they are sent as.
  const [paid, setPaid] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<Method>("check");
  const [memo, setMemo] = useState("");
  const [payProblem, setPayProblem] = useState<PayProblem | null>(null);
  const [byLast, setByLast] = useState(false);
  const form = (): PayForm => ({ paid, paidOn, method, byLast, memo });
  // Email to customer's field, and its problem.
  const [to, setTo] = useState("");
  const [sendProblem, setSendProblem] = useState<SendVerdict | "bad_address" | null>(
    null,
  );
  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const title =
    invoice === null
      ? ""
      : invoice.number === null
        ? s.status.draft
        : s.number(invoice.number);
  const cash = (cents: number) => money(cents, invoice?.currency ?? "USD", language);
  const at = (instant: Date) => ({
    day: dayName(dayIn(instant, zone), language),
    time: timeOfDay(instant, zone, language),
  });
  const say = (words: string) => {
    toasts.current += 1;
    setToast({ id: toasts.current, text: words });
    felt("success");
    announce(words);
  };

  const openPay = (x: Invoice) => {
    const { write, form: shown } = reopenWrite<PayForm>(
      payWrites.get(x.id),
      {
        paid: amountText(x.owedCents),
        paidOn: today,
        ...offeredMethod(x.customerLastMethod),
        memo: "",
      },
      newId,
    );
    payWrites.set(x.id, write);
    setPaid(shown.paid);
    setPaidOn(shown.paidOn);
    setMethod(shown.method);
    setByLast(shown.byLast);
    setMemo(shown.memo);
    setPayProblem(null);
    setOpen("pay");
  };
  const openEmail = (x: Invoice) => {
    const { write, form: shown } = reopenWrite(
      emailWrites.get(x.id),
      { to: x.customerEmail ?? "" },
      newId,
    );
    emailWrites.set(x.id, write);
    setTo(shown.to);
    setSendProblem(null);
    setOpen("email");
  };
  const close = () => setOpen(null);

  // A send changed after one whose answer was lost: that one may have gone through. Said
  // first, then the invoice is read again and the sheet closed, so what is owed is offered
  // again only from the invoice as it is now; the next send is a new write.
  const startOver = async (kind: "pay" | "send", x: Invoice) => {
    (kind === "pay" ? payWrites : emailWrites).delete(x.id);
    const line = mayHaveGone(kind === "pay" ? s.payProblem : s.sendProblem);
    if (line !== null) {
      toasts.current += 1;
      setToast({ id: toasts.current, text: line, stays: true });
      felt("error");
      announce(line);
    }
    setBusy(true);
    try {
      await wrote(kind);
    } finally {
      setBusy(false);
      close();
    }
  };

  const refusePay = (p: PayProblem, x: Invoice) => {
    setPayProblem(p);
    felt("error");
    announce(
      p === "overpaid" ? s.payProblem.overpaid(cash(x.owedCents)) : s.payProblem[p],
    );
  };
  const record = async (x: Invoice) => {
    const cents = centsOf(paid);
    if (cents === null || cents === 0) return refusePay("bad_amount", x);
    if (api === null) return refusePay("failed", x);
    const note = memo.trim() === "" ? null : memo.trim();
    const write =
      payWrites.get(x.id) ?? reopenWrite<PayForm>(undefined, form(), newId).write;
    const tried = trySend(write, [String(cents), paidOn, method, note ?? ""], newId);
    if ("reread" in tried) return startOver("pay", x);
    const { send } = tried;
    const sentFrom = form();
    payWrites.set(x.id, { ...write, held: send });
    setBusy(true);
    setPayProblem(null);
    try {
      const answer = await api.invoice.recordPayment.mutate({
        id: send.id,
        invoiceId: x.id,
        amountCents: cents,
        paidOn,
        method,
        note,
      });
      const problem = paymentProblem(answer);
      payWrites.set(x.id, afterSend(send, sentFrom, "answered", newId));
      if (problem !== null) {
        void wrote("pay");
        return refusePay(problem, x);
      }
      close();
      void wrote("pay");
      say(s.recorded(cash(cents), x.number ?? 0));
    } catch {
      // No answer: kept, so a try again, now or after the sheet opens again, is this same
      // payment.
      payWrites.set(x.id, afterSend(send, sentFrom, "none", newId));
      refusePay("failed", x);
    } finally {
      setBusy(false);
    }
  };

  const refuseSend = (p: SendVerdict | "bad_address") => {
    setSendProblem(p);
    felt("error");
    announce(
      p === "bad_address"
        ? s.badAddress
        : s.sendProblem[p as Exclude<SendVerdict, "sent">],
    );
  };
  const email = async (x: Invoice) => {
    if (!looksLikeEmail(to)) return refuseSend("bad_address");
    if (api === null) return refuseSend("failed");
    const address = to.trim().toLowerCase();
    const write = emailWrites.get(x.id) ?? reopenWrite(undefined, { to }, newId).write;
    const tried = trySend(write, [address], newId);
    if ("reread" in tried) return startOver("send", x);
    const { send } = tried;
    emailWrites.set(x.id, { ...write, held: send });
    setBusy(true);
    setSendProblem(null);
    try {
      const verdict = sendVerdict(
        await api.invoice.send.mutate({ id: send.id, invoiceId: x.id, to: address }),
      );
      // Answered: sent or not, the next press is a new send, and a failed one is on record.
      emailWrites.set(x.id, afterSend(send, { to }, "answered", newId));
      void wrote("send");
      if (verdict !== "sent") return refuseSend(verdict);
      close();
      say(s.sent(address));
    } catch {
      // No answer: kept, so a try again is this same send.
      emailWrites.set(x.id, afterSend(send, { to }, "none", newId));
      refuseSend("failed");
    } finally {
      setBusy(false);
    }
  };

  const openPdf = async (x: Invoice) => {
    if (api === null) return;
    setPdfBusy(true);
    try {
      const page = await api.invoice.pdf.query({ invoiceId: x.id });
      if (page.result !== "rendered") throw new Error(page.reason);
      const file = new File(Paths.cache, page.filename);
      if (file.exists) file.delete();
      file.create();
      await file.write(page.pdf, { encoding: "base64" });
      await file.preview({ title: page.filename, mimeType: "application/pdf" });
    } catch {
      toasts.current += 1;
      setToast({ id: toasts.current, text: s.pdfFailed, stays: true });
      felt("error");
      announce(s.pdfFailed);
    } finally {
      setPdfBusy(false);
    }
  };

  const lastSent =
    invoice?.sends.filter((x) => x.outcome === "sent").at(-1)?.sentAt ?? null;
  const said = (words: string | null, testID: string) =>
    words !== null && (
      <Text testID={testID} style={text.attention} accessibilityRole="alert">
        {words}
      </Text>
    );

  return (
    // Under the platform's navy header, which already keeps clear of the clock: the page
    // takes the banded frame, its band only the header's light status bar.
    <Screen testID="invoice" band={<StatusBar style="light" />}>
      <Stack.Screen options={{ title }} />
      <ScrollView contentContainerStyle={styles.page}>
        {kept.failed && (
          <>
            <KeptOffline
              testID="invoice-offline"
              at={kept.at}
              timeZone={zone}
              nothing={s.invoiceOffline}
            />
            {/* The way to ask again, as the lists have it. */}
            <Button
              testID="invoice-refresh"
              kind="secondary"
              label={kept.reading ? t.sync.checking : t.crew.refresh}
              disabled={kept.reading}
              onPress={() => void kept.refresh()}
            />
          </>
        )}
        {invoice === null && !kept.failed && (
          <Text style={text.secondary}>{t.loading}</Text>
        )}
        {invoice !== null && (
          <>
            {/* Title, main fact, action, in that order. */}
            <View style={styles.head}>
              <Text testID="invoice-title" style={text.title} accessibilityRole="header">
                {title}
              </Text>
              <InvoiceMarks
                testID="invoice"
                status={invoice.status}
                notSent={notSent({ status: invoice.status, lastSentAt: lastSent })}
              />
              {invoice.state === "issued" && (
                <Text testID="invoice-owed" style={[text.heading, styles.figures]}>
                  {invoice.owedCents === 0
                    ? s.paidInFull
                    : s.owed(cash(invoice.owedCents))}
                </Text>
              )}
              {invoice.state === "draft" && (
                <Text testID="invoice-draft" style={text.body}>
                  {s.draftHere}
                </Text>
              )}
              {invoice.state === "void" && (
                <Text testID="invoice-void" style={text.body}>
                  {s.voidHere}
                </Text>
              )}
            </View>
            {canPay(invoice) && (
              <Button
                testID="invoice-pay"
                kind={nextStep(invoice) === "record" ? "primary" : "secondary"}
                label={s.pay}
                disabled={kept.failed}
                onPress={() => openPay(invoice)}
              />
            )}
            {canEmail(invoice) && (
              <Button
                testID="invoice-email"
                kind={nextStep(invoice) === "send" ? "primary" : "secondary"}
                label={s.email}
                disabled={kept.failed}
                onPress={() => openEmail(invoice)}
              />
            )}
            {/* With no connection neither can be done: greyed, and said why. */}
            {kept.failed && (canPay(invoice) || canEmail(invoice)) && (
              <Text testID="invoice-needs-connection" style={text.secondary}>
                {t.kept.needsConnection}
              </Text>
            )}
            {invoice.state !== "draft" && (
              <Button
                testID="invoice-pdf"
                kind="secondary"
                label={pdfBusy ? s.pdfOpening : s.pdf}
                disabled={pdfBusy}
                onPress={() => void openPdf(invoice)}
              />
            )}

            <View style={styles.card}>
              <Text style={text.label}>{s.customer}</Text>
              <Text style={text.body}>{invoice.customer.name}</Text>
              <Text style={text.label}>{s.job}</Text>
              <Text style={text.body}>{invoice.job.name}</Text>
              {invoice.issuedAt !== null && (
                <Text style={text.secondary}>
                  {s.issuedOn(dayName(dayIn(invoice.issuedAt, zone), language))}
                </Text>
              )}
              {invoice.dueOn !== null && (
                <Text style={text.secondary}>
                  {s.dueOn(dayName(invoice.dueOn, language))}
                </Text>
              )}
            </View>

            {/* The lines, in the office's English, with tax and total. */}
            <Text style={text.heading} accessibilityRole="header">
              {s.lines}
            </Text>
            <View style={styles.card}>
              {invoice.lines.map((l, i) => (
                <View key={l.id} testID={`invoice-line-${i}`} style={styles.line}>
                  <View style={styles.fill}>
                    <Text style={text.bodyStrong}>{l.description}</Text>
                    <Text style={[text.secondary, styles.figures]}>
                      {s.lineOf(
                        l.unit === null ? l.quantity : `${l.quantity} ${l.unit}`,
                        cash(l.unitPriceCents),
                      )}
                    </Text>
                  </View>
                  <Text style={[text.body, styles.figures]}>{cash(l.amountCents)}</Text>
                </View>
              ))}
              <View style={styles.sum}>
                <Text style={[text.secondary, styles.fill]}>{s.subtotal}</Text>
                <Text style={[text.secondary, styles.figures]}>
                  {cash(invoice.subtotalCents)}
                </Text>
              </View>
              <View style={styles.sum}>
                <Text style={[text.secondary, styles.fill]}>{s.tax}</Text>
                <Text style={[text.secondary, styles.figures]}>
                  {cash(invoice.taxCents)}
                </Text>
              </View>
              <View style={styles.sum}>
                <Text style={[text.bodyStrong, styles.fill]}>{s.total}</Text>
                <Text testID="invoice-total" style={[text.bodyStrong, styles.figures]}>
                  {cash(invoice.totalCents)}
                </Text>
              </View>
            </View>

            <Text style={text.heading} accessibilityRole="header">
              {s.payments}
            </Text>
            <View style={styles.card}>
              {invoice.payments.length === 0 ? (
                <Text style={text.body}>{s.noPayments}</Text>
              ) : (
                invoice.payments.map((p, i) => (
                  <View key={p.id} testID={`invoice-payment-${i}`} style={styles.entry}>
                    <Text style={[text.body, styles.figures]}>
                      {s.paymentLine(
                        cash(
                          p.reversesPaymentId !== null ? -p.amountCents : p.amountCents,
                        ),
                        dayName(p.paidOn, language),
                        s.methods[p.method as Method] ?? p.method,
                      )}
                      {p.note !== null && ` · ${p.note}`}
                    </Text>
                    {(p.reversesPaymentId !== null || p.reversed) && (
                      <Text style={text.secondary}>
                        {p.reversesPaymentId !== null ? s.reversal : s.reversed}
                      </Text>
                    )}
                  </View>
                ))
              )}
            </View>

            <Text style={text.heading} accessibilityRole="header">
              {s.sends}
            </Text>
            <View style={styles.card}>
              {invoice.sends.length === 0 ? (
                <Text style={text.body}>
                  {invoice.state === "void" ? s.neverSent : s.noSends}
                </Text>
              ) : (
                invoice.sends.map((x, i) => {
                  const when = at(x.sentAt);
                  const went = x.outcome === "sent";
                  return (
                    <View key={x.id} testID={`invoice-send-${i}`} style={styles.line}>
                      <Ionicons
                        name={went ? "checkmark-circle-outline" : "alert-circle-outline"}
                        size={icon.line}
                        color={went ? color.doneInk : color.problemInk}
                      />
                      <Text style={[text.body, styles.fill]}>
                        {(went ? s.sentTo : s.failedTo)(x.recipient, when.day, when.time)}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          </>
        )}
      </ScrollView>
      <Toast toast={toast} onClose={dismiss} />

      {/* One sheet, whose content changes: two modals trading places do not both show. */}
      <Sheet
        visible={open !== null && invoice !== null}
        onClose={close}
        title={
          invoice === null || invoice.number === null
            ? ""
            : open === "pay"
              ? s.payOf(invoice.number)
              : s.emailOf(invoice.number)
        }
        testID={open === "pay" ? "pay-sheet" : "email-sheet"}
      >
        {invoice !== null && open === "pay" && (
          <>
            <Text style={text.secondary}>{s.payExplain}</Text>
            <Text style={text.label}>{s.amount}</Text>
            <Field
              testID="pay-amount"
              accessibilityLabel={s.amount}
              keyboardType="decimal-pad"
              value={paid}
              onChangeText={(next) => {
                setPaid(next);
                setPayProblem(null);
              }}
              style={[text.body, styles.field, styles.figures]}
            />
            {said(
              payProblem === "bad_amount"
                ? s.payProblem.bad_amount
                : payProblem === "overpaid"
                  ? s.payProblem.overpaid(cash(invoice.owedCents))
                  : null,
              "pay-amount-problem",
            )}
            <Text style={text.label}>{s.paidOn}</Text>
            <View style={styles.stepper}>
              <Press
                testID="pay-day-earlier"
                accessibilityRole="button"
                accessibilityLabel={s.earlierDay}
                onPress={() => {
                  const next = paidOnStep(paidOn, -1, today);
                  setPaidOn(next);
                  announce(`${s.paidOn}: ${dayName(next, language)}`);
                }}
                style={styles.step}
              >
                <Ionicons name="remove" size={icon.control} color={color.ink} />
              </Press>
              <Text
                testID="pay-day"
                style={[text.bodyStrong, styles.day]}
                accessibilityLabel={`${s.paidOn}: ${dayName(paidOn, language)}`}
              >
                {paidOn === today ? `${t.schedule.today} · ` : ""}
                {dayName(paidOn, language)}
              </Text>
              <Press
                testID="pay-day-later"
                accessibilityRole="button"
                accessibilityLabel={s.laterDay}
                accessibilityState={{ disabled: paidOn >= today }}
                disabled={paidOn >= today}
                onPress={() => {
                  const next = paidOnStep(paidOn, 1, today);
                  setPaidOn(next);
                  announce(`${s.paidOn}: ${dayName(next, language)}`);
                }}
                style={[styles.step, paidOn >= today && styles.stepOff]}
              >
                <Ionicons
                  name="add"
                  size={icon.control}
                  color={paidOn >= today ? color.muted : color.ink}
                />
              </Press>
            </View>
            <Text style={text.label}>{s.method}</Text>
            {byLast && (
              <Text testID="pay-last-method" style={text.secondary}>
                {s.lastMethod(s.methods[method].toLocaleLowerCase(language))}
              </Text>
            )}
            <View accessibilityRole="radiogroup" style={styles.choices}>
              {METHODS.map((m) => (
                <Choice
                  key={m}
                  testID={`pay-method-${m}`}
                  label={s.methods[m]}
                  chosen={method === m}
                  onPress={() => {
                    setMethod(m);
                    setByLast(false);
                  }}
                />
              ))}
            </View>
            <Text style={text.label}>{s.note}</Text>
            <Field
              testID="pay-note"
              accessibilityLabel={s.note}
              maxLength={500}
              value={memo}
              onChangeText={setMemo}
              style={[text.body, styles.field]}
            />
            {said(
              payProblem !== null &&
                payProblem !== "bad_amount" &&
                payProblem !== "overpaid"
                ? s.payProblem[payProblem]
                : null,
              "pay-problem",
            )}
            <Button
              testID="pay-save"
              label={busy ? s.recording : s.record}
              disabled={busy}
              onPress={() => void record(invoice)}
            />
            <Button
              testID="pay-cancel"
              kind="secondary"
              label={s.cancel}
              onPress={close}
            />
          </>
        )}
        {invoice !== null && open === "email" && (
          <>
            <Text style={text.secondary}>{s.emailExplain}</Text>
            <Text style={text.label}>{s.sendTo}</Text>
            <Field
              testID="email-to"
              accessibilityLabel={s.sendTo}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              maxLength={254}
              value={to}
              onChangeText={(next) => {
                setTo(next);
                setSendProblem(null);
              }}
              style={[text.body, styles.field]}
            />
            {said(
              sendProblem === null
                ? null
                : sendProblem === "bad_address"
                  ? s.badAddress
                  : s.sendProblem[sendProblem as Exclude<SendVerdict, "sent">],
              "email-problem",
            )}
            <Button
              testID="email-send"
              label={busy ? s.sending : s.send}
              disabled={busy}
              onPress={() => void email(invoice)}
            />
            <Button
              testID="email-cancel"
              kind="secondary"
              label={s.cancel}
              onPress={close}
            />
          </>
        )}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { gap: space[4], paddingBottom: space[6] },
  head: { gap: space[2] },
  figures: { fontVariant: ["tabular-nums"] },
  card: {
    gap: space[2],
    padding: space[4],
    borderRadius: size.radiusCard,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.border,
  },
  line: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  sum: { flexDirection: "row", alignItems: "center", gap: space[2] },
  entry: { gap: space[1] },
  field: {
    minHeight: size.target,
    paddingHorizontal: space[3],
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
  stepper: { flexDirection: "row", alignItems: "center", gap: space[3] },
  step: {
    width: size.primary,
    height: size.target,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: size.radiusPrimary,
    backgroundColor: color.surface,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
  },
  stepOff: { borderColor: color.border },
  day: { flex: 1, textAlign: "center" },
  choices: { gap: space[2] },
});
