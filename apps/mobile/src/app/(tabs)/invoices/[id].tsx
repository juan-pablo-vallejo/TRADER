// One invoice, admins only, pushed over the list with the platform's own back. The phone
// reads it, emails it and records a payment on it; nothing is drafted, issued or voided
// here, so a draft is read only and says where it is written. The one main button follows
// the invoice, as the office's does (admin/invoices.ts, nextStep), and Record a payment's
// method starts at the one the customer last paid with, and says so. Each write is the
// office's own procedure (`invoice.recordPayment`, `invoice.send`) under an id minted when
// its sheet opens; how one is kept as it was sent, and is never done twice, is
// admin/invoices.ts (createWrites). After each try, answered or not, the list, its figures,
// this invoice and Today's money are read again (admin/kept.ts).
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
import { StyleSheet, View } from "react-native";

import {
  amountText,
  canBegin,
  canEmail,
  canPay,
  centsOf,
  createWrites,
  type Invoice,
  looksLikeEmail,
  nextStep,
  notSent,
  paidOnStep,
  paymentProblem,
  refusedAs,
  sendVerdict,
  type PayProblem,
  type SendVerdict,
} from "../../../admin/invoices";
import { READS } from "../../../admin/kept";
import { useAdminApi, useKept, useWrote } from "../../../admin/kept-provider";
import { announce, felt } from "../../../feedback";
import { dayName, money, timeOfDay } from "../../../format";
import { useStrings } from "../../../i18n";
import { createMinter } from "../../../ids";
import { signInRefused } from "../../../sync/failures";
import { useSync } from "../../../sync/provider";
import { border, color, icon, size, space } from "../../../theme";
import { Choice } from "../../../ui/choice";
import { Button, Labelled, Page, Part, Screen, text } from "../../../ui/controls";
import { Field } from "../../../ui/field";
import { InvoiceMarks } from "../../../ui/invoice-status";
import { KeptOffline } from "../../../ui/kept-offline";
import { Notice } from "../../../ui/notice";
import { Press } from "../../../ui/press";
import { Card, Row } from "../../../ui/rows";
import { Sheet } from "../../../ui/sheet";
import { Text } from "../../../ui/text";
import { Toast, type ToastState } from "../../../ui/toast";

const mint = createMinter((count) => Crypto.getRandomBytes(count));
const newId = () => mint(Date.now());

const METHODS = PAYMENT_METHODS;
type Method = PaymentMethod;

// The payments and the emails under way, held outside the screen (admin/invoices.ts).
// `byLast`: the method stands at the customer's last one, which the sheet then says.
type PayForm = {
  paid: string;
  paidOn: string;
  method: Method;
  byLast: boolean;
  memo: string;
};
const payWrites = createWrites<PayForm>(newId);
const emailWrites = createWrites<{ to: string }>(newId);
type SendProblem = Exclude<SendVerdict, "sent">;

export default function InvoiceScreen() {
  const { t, language } = useStrings();
  const s = t.invoices;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { snapshot, refused, heard } = useSync();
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

  // The open sheet and the act it is on; and how many tries of each kind this screen still
  // waits for: while it waits for one, that kind's sheet sends no other.
  const [open, setOpen] = useState<null | { kind: "pay" | "email"; act: string }>(null);
  const [waiting, setWaiting] = useState({ pay: 0, email: 0 });
  const busy = open !== null && waiting[open.kind] > 0;
  // An answer can come long after its press, the sheet closed by then or on another act: what
  // is done with it goes by the sheet as it stands, not as it was drawn at the press.
  const stands = useRef(open);
  stands.current = open;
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
  const [sendProblem, setSendProblem] = useState<SendProblem | null>(null);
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
  // What was done, or why it was not, on the page: a refusal stays until it is closed.
  const tell = (words: string, outcome: "success" | "error") => {
    toasts.current += 1;
    setToast({ id: toasts.current, text: words, stays: outcome === "error" });
    felt(outcome);
    announce(words);
  };
  const onSheet = (act: string) => stands.current?.act === act;
  const close = () => setOpen(null);
  const closeOf = (act: string) => setOpen((held) => (held?.act === act ? null : held));
  const wait = (kind: "pay" | "email", more: 1 | -1) =>
    setWaiting((tries) => ({ ...tries, [kind]: tries[kind] + more }));
  // A line that asks for a connection, but where the server refuses the sign-in: that is why.
  const signIn = t.today.nothingLoaded.signIn;
  const noAnswer = (words: string) => (refused ? signIn : words);

  const openPay = (x: Invoice) => {
    const write = payWrites.open(
      x.id,
      x.payments.map((p) => p.id),
    );
    const shown = write.form ?? {
      paid: amountText(x.owedCents),
      paidOn: today,
      ...offeredMethod(x.customerLastMethod),
      memo: "",
    };
    setPaid(shown.paid);
    setPaidOn(shown.paidOn);
    setMethod(shown.method);
    setByLast(shown.byLast);
    setMemo(shown.memo);
    // As it was sent, with no answer to it: said, unless this screen still waits for one.
    setPayProblem(write.form === null || waiting.pay > 0 ? null : "failed");
    setOpen({ kind: "pay", act: write.id });
  };
  const openEmail = (x: Invoice) => {
    const write = emailWrites.open(
      x.id,
      x.sends.map((y) => y.id),
    );
    setTo(write.form?.to ?? x.customerEmail ?? "");
    setSendProblem(write.form === null || waiting.email > 0 ? null : "failed");
    setOpen({ kind: "email", act: write.id });
  };

  const payWords = (p: PayProblem, owedCents: number): string =>
    p === "overpaid"
      ? s.payProblem.overpaid(cash(owedCents))
      : p === "sign_in"
        ? signIn
        : p === "failed"
          ? noAnswer(s.payProblem.failed)
          : s.payProblem[p];
  // Why a payment was not recorded: in its sheet, or on the page once that was closed.
  const refusePay = (p: PayProblem, act: string) => {
    const words = payWords(p, kept.latest()?.owedCents ?? 0);
    if (!onSheet(act)) return tell(words, "error");
    setPayProblem(p);
    felt("error");
    announce(words);
  };
  const record = async (x: Invoice, act: string) => {
    const cents = centsOf(paid);
    if (cents === null || cents === 0) return refusePay("bad_amount", act);
    if (api === null) return refusePay("failed", act);
    const note = memo.trim() === "" ? null : memo.trim();
    setPayProblem(null);
    wait("pay", 1);
    try {
      const { answer, error, late } = await payWrites.send(
        x.id,
        { id: act, form: form() },
        (paymentId) =>
          heard(
            api.invoice.recordPayment.mutate({
              id: paymentId,
              invoiceId: x.id,
              amountCents: cents,
              paidOn,
              method,
              note,
            }),
          ).catch(refusedAs("bad_amount")),
      );
      const read = wrote("pay");
      const problem = paymentProblem(answer, error);
      // Another try's answer has ended this one, and its sheet is gone: it was told then.
      if (late && !onSheet(act)) return;
      if (problem === null) {
        closeOf(act);
        return tell(s.recorded(cash(cents), x.number ?? 0), "success");
      }
      if (problem === "id_conflict") {
        // An earlier try had arrived, and this one is not the same: that one stands. The
        // sheet closes once the invoice is read again, so what is owed is offered next only
        // from the invoice as it is now.
        tell(s.payProblem.id_conflict, "error");
        await read;
        return closeOf(act);
      }
      // The sheet's figure follows the invoice; the page's is said once, so once it is read.
      if (problem === "overpaid" && !onSheet(act)) await read;
      refusePay(problem, act);
    } finally {
      wait("pay", -1);
    }
  };

  const sendWords = (p: SendProblem): string =>
    p === "bad_address"
      ? s.badAddress
      : p === "sign_in"
        ? signIn
        : p === "failed"
          ? noAnswer(s.sendProblem.failed)
          : s.sendProblem[p];
  const refuseSend = (p: SendProblem, act: string) => {
    if (!onSheet(act)) return tell(sendWords(p), "error");
    setSendProblem(p);
    felt("error");
    announce(sendWords(p));
  };
  const email = async (x: Invoice, act: string) => {
    if (!looksLikeEmail(to)) return refuseSend("bad_address", act);
    if (api === null) return refuseSend("failed", act);
    const address = to.trim().toLowerCase();
    setSendProblem(null);
    wait("email", 1);
    try {
      const { answer, error, next, late } = await emailWrites.send(
        x.id,
        { id: act, form: { to } },
        (sendId) =>
          heard(
            api.invoice.send.mutate({ id: sendId, invoiceId: x.id, to: address }),
          ).catch(refusedAs("bad_address")),
      );
      const read = wrote("send");
      const verdict = sendVerdict(answer, error);
      if (late && !onSheet(act)) return;
      if (verdict === "sent") {
        closeOf(act);
        return tell(s.sent(address), "success");
      }
      if (verdict === "id_conflict") {
        tell(s.sendProblem.id_conflict, "error");
        await read;
        return closeOf(act);
      }
      refuseSend(verdict, act);
      // One that failed is on record under its id: the sheet's next press is a new send.
      setOpen((held) => (held?.act === act ? { ...held, act: next } : held));
    } finally {
      wait("email", -1);
    }
  };

  const openPdf = async (x: Invoice) => {
    if (api === null) return;
    setPdfBusy(true);
    try {
      const page = await heard(api.invoice.pdf.query({ invoiceId: x.id }));
      if (page.result !== "rendered") throw new Error(page.reason);
      const file = new File(Paths.cache, page.filename);
      if (file.exists) file.delete();
      file.create();
      await file.write(page.pdf, { encoding: "base64" });
      await file.preview({ title: page.filename, mimeType: "application/pdf" });
    } catch (error) {
      tell(signInRefused(error) ? signIn : s.pdfFailed, "error");
    } finally {
      setPdfBusy(false);
    }
  };

  const lastSent =
    invoice?.sends.filter((x) => x.outcome === "sent").at(-1)?.sentAt ?? null;
  // Why it did not go through; or that no answer came, and then nothing is known to be wrong.
  const said = (words: string | null, testID: string, why: string | null = null) =>
    words !== null && (
      <Notice
        flag={why === "failed" && !refused}
        testID={testID}
        accessibilityRole="alert"
      >
        {words}
      </Notice>
    );

  return (
    // Under the platform's navy header, which already keeps clear of the clock: the page
    // takes the banded frame, its band only the header's light status bar.
    <Screen testID="invoice" band={<StatusBar style="light" />}>
      <Stack.Screen options={{ title }} />
      <Page>
        {kept.failed && (
          <KeptOffline
            name="invoice"
            at={kept.at}
            reading={kept.reading}
            onRefresh={() => void kept.refresh()}
            timeZone={zone}
            nothing={s.invoiceOffline}
          />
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
                disabled={!canBegin(kept)}
                onPress={() => openPay(invoice)}
              />
            )}
            {canEmail(invoice) && (
              <Button
                testID="invoice-email"
                kind={nextStep(invoice) === "send" ? "primary" : "secondary"}
                label={s.email}
                disabled={!canBegin(kept)}
                onPress={() => openEmail(invoice)}
              />
            )}
            {/* With no connection, or a sign-in the server refuses, neither can be done:
                greyed, and said why. */}
            {kept.failed && (canPay(invoice) || canEmail(invoice)) && (
              <Text testID="invoice-needs-connection" style={text.secondary}>
                {noAnswer(t.kept.needsConnection)}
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

            <Card>
              <Row style={styles.lines}>
                <Labelled label={s.customer}>
                  <Text style={text.body}>{invoice.customer.name}</Text>
                </Labelled>
                <Labelled label={s.job}>
                  <Text style={text.body}>{invoice.job.name}</Text>
                </Labelled>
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
              </Row>
            </Card>

            {/* The lines, in the office's English, with tax and total. */}
            <Part title={s.lines}>
              <Card>
                {invoice.lines.map((l, i) => (
                  <Row key={l.id} testID={`invoice-line-${i}`} style={styles.line}>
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
                  </Row>
                ))}
                <Row style={styles.lines}>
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
                    <Text
                      testID="invoice-total"
                      style={[text.bodyStrong, styles.figures]}
                    >
                      {cash(invoice.totalCents)}
                    </Text>
                  </View>
                </Row>
              </Card>
            </Part>

            <Part title={s.payments}>
              <Card>
                {invoice.payments.length === 0 && (
                  <Row>
                    <Text style={[text.body, styles.fill]}>{s.noPayments}</Text>
                  </Row>
                )}
                {invoice.payments.map((p, i) => (
                  <Row key={p.id} testID={`invoice-payment-${i}`} style={styles.entry}>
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
                  </Row>
                ))}
              </Card>
            </Part>

            <Part title={s.sends}>
              <Card>
                {invoice.sends.length === 0 && (
                  <Row>
                    <Text style={[text.body, styles.fill]}>
                      {invoice.state === "void" ? s.neverSent : s.noSends}
                    </Text>
                  </Row>
                )}
                {invoice.sends.map((x, i) => {
                  const when = at(x.sentAt);
                  const went = x.outcome === "sent";
                  return (
                    <Row key={x.id} testID={`invoice-send-${i}`} style={styles.line}>
                      <Ionicons
                        name={went ? "checkmark-circle-outline" : "alert-circle-outline"}
                        size={icon.line}
                        color={went ? color.doneInk : color.problemInk}
                      />
                      <Text style={[text.body, styles.fill]}>
                        {(went ? s.sentTo : s.failedTo)(x.recipient, when.day, when.time)}
                      </Text>
                    </Row>
                  );
                })}
              </Card>
            </Part>
          </>
        )}
      </Page>
      <Toast toast={toast} onClose={dismiss} />

      {/* One sheet, whose content changes: two modals trading places do not both show. */}
      <Sheet
        visible={open !== null && invoice !== null}
        onClose={close}
        title={
          invoice === null || invoice.number === null
            ? ""
            : open?.kind === "pay"
              ? s.payOf(invoice.number)
              : s.emailOf(invoice.number)
        }
        testID={open?.kind === "pay" ? "pay-sheet" : "email-sheet"}
      >
        {invoice !== null && open?.kind === "pay" && (
          <>
            <Text style={text.secondary}>{s.payExplain}</Text>
            <Labelled label={s.amount}>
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
                payProblem === "bad_amount" || payProblem === "overpaid"
                  ? payWords(payProblem, invoice.owedCents)
                  : null,
                "pay-amount-problem",
              )}
            </Labelled>
            <Labelled label={s.paidOn}>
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
            </Labelled>
            <Labelled label={s.method}>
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
            </Labelled>
            <Labelled label={s.note}>
              <Field
                testID="pay-note"
                accessibilityLabel={s.note}
                maxLength={500}
                value={memo}
                onChangeText={setMemo}
                style={[text.body, styles.field]}
              />
            </Labelled>
            {said(
              payProblem !== null &&
                payProblem !== "bad_amount" &&
                payProblem !== "overpaid"
                ? payWords(payProblem, invoice.owedCents)
                : null,
              "pay-problem",
              payProblem,
            )}
            <Button
              testID="pay-save"
              label={busy ? s.recording : s.record}
              disabled={busy}
              onPress={() => void record(invoice, open.act)}
            />
            <Button
              testID="pay-cancel"
              kind="secondary"
              label={s.cancel}
              onPress={close}
            />
          </>
        )}
        {invoice !== null && open?.kind === "email" && (
          <>
            <Text style={text.secondary}>{s.emailExplain}</Text>
            <Labelled label={s.sendTo}>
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
                sendProblem === null ? null : sendWords(sendProblem),
                "email-problem",
                sendProblem,
              )}
            </Labelled>
            <Button
              testID="email-send"
              label={busy ? s.sending : s.send}
              disabled={busy}
              onPress={() => void email(invoice, open.act)}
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
  head: { gap: space[2] },
  figures: { fontVariant: ["tabular-nums"] },
  lines: { flexDirection: "column", alignItems: "stretch" },
  line: { alignItems: "flex-start" },
  sum: { flexDirection: "row", alignItems: "center", gap: space[2] },
  entry: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: space[1],
  },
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
