// One invoice, admins only, pushed over the list. Its band has the way back, its number and
// marks and what is owed on it (ui/back-band.tsx). The phone reads it, emails it and records
// a payment on it; nothing is drafted, issued or voided here, so a draft is read only and
// says where it is written. What can be done stands at the page's foot, the one main button
// last: it follows the invoice, as the office's does (admin/invoices.ts, nextStep). Record a
// payment's method starts at the one the customer last paid with, and says so. Each write is
// the office's own procedure (`invoice.recordPayment`, `invoice.send`) under an id minted
// when its sheet opens; how one is kept as it was sent, and is never done twice, is
// admin/invoices.ts (createWrites). After each try, answered or not, the list, its figures,
// this invoice and Today's money are read again (admin/kept.ts). A sheet whose sign-in ended
// opens again once its admin is back (admin/left-form.ts).
//
// Until the invoice is read the page has the room of what comes: its marks and its facts are in
// the list it was opened from, and stand over the bars, or under them unseen (ui/still.tsx).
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
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  amountText,
  canBegin,
  canEmail,
  canPay,
  centsOf,
  createWrites,
  type EmailForm,
  type Invoice,
  type InvoiceList,
  isOver,
  looksLikeEmail,
  nextStep,
  notSent,
  paidDay,
  paidOnStep,
  type PayForm,
  paymentProblem,
  refusedAs,
  rowFigure,
  sendVerdict,
  type PayProblem,
  type SendVerdict,
} from "../../../admin/invoices";
import { greyedWhy, READS } from "../../../admin/kept";
import { useAdminApi, useKept, useKeptAll, useWrote } from "../../../admin/kept-provider";
import {
  leftForm,
  type LeftEmail,
  type LeftPay,
  standsStill,
} from "../../../admin/left-form";
import { announce, felt } from "../../../feedback";
import {
  breakable,
  dayName,
  DOT,
  money,
  moneySign,
  NBSP,
  parted,
  plainQuantity,
  timeOfDay,
} from "../../../format";
import { useStrings } from "../../../i18n";
import { createMinter } from "../../../ids";
import { signInRefused } from "../../../sync/failures";
import { useSync } from "../../../sync/provider";
import { useLayout } from "../../../layout";
import { changed } from "../../../sheet-rules";
import { border, color, icon, size, space, type } from "../../../theme";
import { Figures } from "../../../ui/admin-band";
import { BackBand } from "../../../ui/back-band";
import { Choice, Choices, Stepper } from "../../../ui/choice";
import { Button, Labelled, Page, Part, Screen, text } from "../../../ui/controls";
import { Field, Whole } from "../../../ui/field";
import { Icon } from "../../../ui/icon";
import { InvoiceMarks } from "../../../ui/invoice-status";
import { KeptOffline } from "../../../ui/kept-offline";
import { Notice } from "../../../ui/notice";
import { Card, Row } from "../../../ui/rows";
import { Sheet, SheetPage } from "../../../ui/sheet";
import { useSignInAct } from "../../../ui/sign-in-act";
import { blank, StillCard, useWaited } from "../../../ui/still";
import { Text } from "../../../ui/text";
import { Toast, type ToastState } from "../../../ui/toast";

const mint = createMinter((count) => Crypto.getRandomBytes(count));
const newId = () => mint(Date.now());

const METHODS = PAYMENT_METHODS;
type Method = PaymentMethod;

// The payments and the emails under way, held outside the screen (admin/invoices.ts).
const payWrites = createWrites<PayForm>(newId);
const emailWrites = createWrites<EmailForm>(newId);
type SendProblem = Exclude<SendVerdict, "sent">;

export default function InvoiceScreen() {
  const { t, language } = useStrings();
  const layout = useLayout();
  const s = t.invoices;
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { snapshot, refused, online, heard } = useSync();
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
  // What the list it was opened from says of it, before the invoice itself is read.
  const [list] = useKeptAll<InvoiceList>((key) => key === READS.invoices);
  const listed = list?.items.find((row) => row.id === id) ?? null;
  const named = invoice ?? listed;
  // Greyed after a write until the invoice is read again: said once that takes a while.
  const checking = useWaited(kept.stale && !kept.failed);

  // The open sheet and the act it is on; and how many tries of each kind this screen still
  // waits for the server's answer to: while it waits for one, that kind's sheet sends no other.
  // `given` is what its form opened with.
  const [open, setOpen] = useState<
    | null
    | { kind: "pay"; act: string; given: LeftPay["given"] }
    | { kind: "email"; act: string; given: EmailForm }
  >(null);
  const [waiting, setWaiting] = useState({ pay: 0, email: 0 });
  // The open act's last try got no answer: it may be on record, whatever is typed since.
  const [unsure, setUnsure] = useState(false);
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

  // Whose acts they are: an admin's, on one invoice.
  const me = snapshot?.data.me.id;
  const mine = `${me} ${id}`;
  // Either sheet on its act, with what stands in its form. As it was sent, with no answer to
  // it: said, unless this screen still waits for one.
  const showPay = (act: string, shown: PayForm, given: LeftPay["given"]) => {
    const unanswered = payWrites.unanswered(mine, act);
    setPaid(shown.paid);
    setPaidOn(shown.paidOn);
    setMethod(shown.method);
    setByLast(shown.byLast);
    setMemo(shown.memo);
    setPayProblem(unanswered && waiting.pay === 0 ? "failed" : null);
    setUnsure(unanswered);
    setOpen({ kind: "pay", act, given });
  };
  const showEmail = (act: string, shown: EmailForm, given: EmailForm) => {
    const unanswered = emailWrites.unanswered(mine, act);
    setTo(shown.to);
    setSendProblem(unanswered && waiting.email === 0 ? "failed" : null);
    setUnsure(unanswered);
    setOpen({ kind: "email", act, given });
  };
  // What the open sheet's form held as its sign-in ended, once its admin is back and the
  // invoice is read: where its act still can be done.
  const page = `/invoices/${id}` as const;
  useEffect(() => {
    if (me === undefined || invoice === null) return;
    const left = leftForm.take(me, page);
    if (left === null || !standsStill(left, invoice)) return;
    if (left.form === "pay") showPay(left.act, left.fields, left.given);
    else showEmail(left.act, left.fields, left.given);
  }, [me, page, invoice === null]);
  const ended = useSignInAct(page, (): LeftPay | LeftEmail | null =>
    open === null
      ? null
      : open.kind === "pay"
        ? { form: "pay", act: open.act, fields: form(), given: open.given }
        : { form: "email", act: open.act, fields: { to }, given: open.given },
  );

  if (snapshot !== null && !admin) return <Redirect href="/today" />;

  const huge = layout.text === "huge";
  // Neither kept nor to be had: the page says so, and nothing of the invoice but its name.
  const none = invoice === null && kept.failed;
  const known = none ? null : named;
  const title =
    named === null
      ? // Still read: the band holds its line. Not to be had: it has none.
        none
        ? undefined
        : null
      : named.number === null
        ? s.status.draft
        : s.number(named.number);
  const cash = (cents: number) => money(cents, named?.currency ?? "USD", language);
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
  // One try, counted until the server's answer: what is read again after it holds nothing.
  const counted = async <T,>(kind: "pay" | "email", asking: Promise<T>): Promise<T> => {
    const wait = (more: 1 | -1) =>
      setWaiting((tries) => ({ ...tries, [kind]: tries[kind] + more }));
    wait(1);
    try {
      return await asking;
    } finally {
      wait(-1);
    }
  };
  // A line that asks for a connection, but where the server refuses the sign-in: that is why.
  const signIn = t.today.nothingLoaded.signIn;
  const noAnswer = (words: string) => (refused ? signIn : words);
  // The same said in a sheet, which keeps what was typed.
  const stays = (words: string) =>
    words === signIn ? `${words} ${t.sheet.kept}` : words;

  const openPay = (x: Invoice) => {
    const write = payWrites.open(
      mine,
      x.payments.map((p) => p.id),
    );
    const shown = write.form ?? {
      paid: amountText(x.owedCents),
      paidOn: today,
      ...offeredMethod(x.customerLastMethod),
      memo: "",
    };
    const { byLast: _why, ...given } = shown;
    showPay(write.id, shown, given);
  };
  const openEmail = (x: Invoice) => {
    const write = emailWrites.open(
      mine,
      x.sends.map((y) => y.id),
    );
    const shown = write.form ?? { to: x.customerEmail ?? "" };
    showEmail(write.id, shown, shown);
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
    const words = payWords(p, kept.latest().value?.owedCents ?? 0);
    if (!onSheet(act)) return tell(words, "error");
    setPayProblem(p);
    felt("error");
    announce(stays(words));
  };
  const record = async (x: Invoice, act: string) => {
    const cents = centsOf(paid);
    if (cents === null || cents === 0) return refusePay("bad_amount", act);
    if (api === null) return refusePay("failed", act);
    const note = memo.trim() === "" ? null : memo.trim();
    setPayProblem(null);
    const { answer, error, late } = await counted(
      "pay",
      payWrites.send(mine, { id: act, form: form() }, (paymentId) =>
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
      ),
    );
    const read = wrote("pay");
    const problem = paymentProblem(answer, error);
    // Another try's answer has ended this one, and its sheet is gone: it was told then.
    if (late && !onSheet(act)) return;
    // A refused sign-in tells nothing of a try before it.
    if (onSheet(act) && problem !== "sign_in") setUnsure(problem === "failed");
    if (problem === null) {
      closeOf(act);
      return tell(s.recorded(cash(cents), x.number ?? 0), "success");
    }
    if (problem === "id_conflict") {
      // An earlier try had arrived, and this one is not the same: that one stands. What is
      // owed is offered next only from the invoice read again (canBegin).
      closeOf(act);
      return tell(s.payProblem.id_conflict, "error");
    }
    // The sheet's figure follows the invoice; the page's is said once, so once it is read.
    if (problem === "overpaid" && !onSheet(act)) await read;
    refusePay(problem, act);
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
    announce(stays(sendWords(p)));
  };
  const email = async (x: Invoice, act: string) => {
    if (!looksLikeEmail(to)) return refuseSend("bad_address", act);
    if (api === null) return refuseSend("failed", act);
    const address = to.trim().toLowerCase();
    setSendProblem(null);
    const { answer, error, next, late } = await counted(
      "email",
      emailWrites.send(mine, { id: act, form: { to } }, (sendId) =>
        heard(
          api.invoice.send.mutate({ id: sendId, invoiceId: x.id, to: address }),
        ).catch(refusedAs("bad_address")),
      ),
    );
    void wrote("send");
    const verdict = sendVerdict(answer, error);
    if (late && !onSheet(act)) return;
    if (onSheet(act) && verdict !== "sign_in") setUnsure(verdict === "failed");
    if (verdict === "sent") {
      closeOf(act);
      return tell(s.sent(breakable(address)), "success");
    }
    if (verdict === "id_conflict") {
      closeOf(act);
      return tell(s.sendProblem.id_conflict, "error");
    }
    refuseSend(verdict, act);
    // One that failed is on record under its id: the sheet's next press is a new send.
    setOpen((held) => (held?.act === act ? { ...held, act: next } : held));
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

  const figure = known && rowFigure(known);
  // What is owed, or what a draft comes to; a void one owes nothing, and the page says why.
  // Until the invoice is read the band has a bar for it, and the page at the largest text its
  // room, under another id: the invoice's own says that it is read.
  const figures = known?.status !== "void" && !none && (
    <Figures
      name={invoice === null ? "listed" : "invoice"}
      still={1}
      figures={
        invoice === null && !huge
          ? null
          : figure === null
            ? []
            : [
                {
                  id: figure.unit,
                  value: cash(figure.cents),
                  word: figure.unit === "total" ? s.draftTotal : s.outstanding,
                },
              ]
      }
      none={s.paidInFull}
    />
  );
  const lastSentAt =
    (invoice === null
      ? listed?.lastSentAt
      : invoice.sends.filter((x) => x.outcome === "sent").at(-1)?.sentAt) ?? null;
  // A draft's name is its status.
  const marks = known !== null && known.status !== "draft" && (
    <InvoiceMarks
      testID="invoice"
      status={known.status}
      notSent={notSent({ status: known.status, lastSentAt })}
    />
  );
  // Whose it is, for which job, and its days: four, blank, where nothing is known of it yet.
  const facts = (
    [
      [s.customer, known?.customer.name],
      [s.job, known?.job.name],
      [s.issued, known?.issuedAt && dayName(dayIn(known.issuedAt, zone), language)],
      [s.due, known?.dueOn && dayName(known.dueOn, language)],
    ] as const
  )
    .filter(([, value]) => value !== null)
    .map(([label, value = NBSP]) => (
      <Fact key={label} label={label}>
        {value}
      </Fact>
    ));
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

  // What is wrong with the amount, said at its field: the server's word, or, before it is
  // asked, more than is owed. Never while a payment sent before may be what brought that down.
  const amountProblem: PayProblem | null =
    payProblem === "bad_amount" || payProblem === "overpaid"
      ? payProblem
      : invoice !== null &&
          payProblem === null &&
          !busy &&
          !unsure &&
          isOver(paid, invoice.owedCents)
        ? "overpaid"
        : null;
  // What Record would write, over it, once the amount is one.
  const paySays = () => {
    const cents = centsOf(paid);
    return cents === null || cents === 0
      ? null
      : `${cash(cents)}${DOT}${s.methods[method]}\n${dayName(paidOn, language)}`;
  };

  const dayShown = (day: string) => paidDay(day, today, language, t.schedule.today);

  // The invoice's acts, at the foot: the next step alone on its line, in red, under the others,
  // the PDF at their right, on the smallest phone no wider than its word. Where a larger text
  // has no room for two, each on a line of its own; at the largest the red one alone stays at
  // the foot, and the others follow the bill on the page.
  const beside = layout.abreast;
  const acts = (x: Invoice) => {
    const next = nextStep(x);
    const pay = canPay(x) && (
      <Button
        testID="invoice-pay"
        kind={next === "record" ? "primary" : "secondary"}
        label={s.pay}
        close={beside}
        disabled={!canBegin(kept)}
        onPress={() => openPay(x)}
      />
    );
    const send = canEmail(x) && (
      <Button
        testID="invoice-email"
        kind={next === "send" ? "primary" : "secondary"}
        label={s.email}
        close={beside}
        disabled={!canBegin(kept)}
        onPress={() => openEmail(x)}
      />
    );
    const other = next === "record" ? send : next === "send" ? pay : send || pay;
    const main = next === "record" ? pay : next === "send" ? send : false;
    const others = (
      <>
        {/* Where the invoice could not be read, or is read again after a write, neither can be
            done: greyed, and said why. */}
        {(kept.failed || checking) && (canPay(x) || canEmail(x)) && (
          <Text
            testID={kept.failed ? "invoice-needs-connection" : "invoice-checking"}
            style={[text.secondary, !huge && styles.why]}
          >
            {kept.failed ? greyedWhy({ refused, online }, t) : t.sync.checking}
          </Text>
        )}
        <View style={beside ? styles.acts : styles.stacked}>
          {other !== false && <View style={beside && styles.fill}>{other}</View>}
          <View
            style={
              beside &&
              (other === false ? styles.fill : layout.width !== "compact" && styles.pdf)
            }
          >
            <Button
              testID="invoice-pdf"
              kind="secondary"
              label={pdfBusy ? s.pdfOpening : s.pdf}
              close={beside}
              disabled={pdfBusy}
              onPress={() => void openPdf(x)}
            />
          </View>
        </View>
      </>
    );
    return { others, main };
  };
  const act = invoice === null || invoice.state === "draft" ? null : acts(invoice);

  return (
    <Screen
      testID="invoice"
      band={
        <BackBand
          name="invoice"
          back={s.back}
          onBack={() => router.back()}
          title={title}
          marks={marks}
        >
          {figures}
        </BackBand>
      }
      foot={
        act !== null &&
        (huge ? (
          act.main
        ) : (
          <>
            {act.others}
            {act.main}
          </>
        ))
      }
    >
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
        {/* What the band has no room for at the largest text, and what the phone does not do
            with this one. */}
        {huge && !none && (
          <View style={styles.stacked}>
            {marks}
            {figures !== false && (
              <View
                aria-hidden={invoice === null}
                style={invoice === null && styles.unseen}
              >
                {figures}
              </View>
            )}
          </View>
        )}
        {known?.status === "draft" && (
          <Text testID="invoice-draft" style={text.body}>
            {s.draftHere}
          </Text>
        )}
        {known?.status === "void" && (
          <Text testID="invoice-void" style={text.body}>
            {s.voidHere}
          </Text>
        )}
        {invoice === null && !none && (
          <>
            <StillCard parts={facts.map((fact) => [fact])} />
            <Part title={s.lines}>
              <StillCard
                parts={[
                  [blank.body, blank.secondary],
                  [blank.body],
                  [blank.body],
                  [blank.body],
                ]}
              />
            </Part>
          </>
        )}
        {invoice !== null && (
          <>
            <Card testID="invoice-facts">
              <Row style={styles.lines}>{facts}</Row>
            </Card>

            {/* The lines, in the office's English, with tax and total. */}
            <Part title={s.lines}>
              <Card>
                <Row style={styles.lines}>
                  {invoice.lines.map((l, i) => (
                    <View
                      key={l.id}
                      testID={`invoice-line-${i}`}
                      style={!huge && styles.line}
                    >
                      <View style={!huge && styles.fill}>
                        <Text style={text.body}>{l.description}</Text>
                        <Text style={[text.secondary, styles.figures]}>
                          {s.lineOf(
                            [plainQuantity(l.quantity), l.unit ?? []].flat().join(" "),
                            cash(l.unitPriceCents),
                          )}
                        </Text>
                      </View>
                      <Text style={[text.body, styles.figures]}>
                        {cash(l.amountCents)}
                      </Text>
                    </View>
                  ))}
                  <Fact label={s.subtotal}>{cash(invoice.subtotalCents)}</Fact>
                  <Fact label={s.tax}>{cash(invoice.taxCents)}</Fact>
                  <View style={styles.total}>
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

            {huge && act !== null && <View style={styles.stacked}>{act.others}</View>}

            {/* Each a list under its heading, or one line while there is nothing in it. */}
            {invoice.payments.length > 0 && (
              <Part title={s.payments}>
                <Card>
                  {invoice.payments.map((p, i) => (
                    <Row key={p.id} testID={`invoice-payment-${i}`} style={styles.entry}>
                      <Text
                        style={[text.body, styles.figures]}
                        {...parted(
                          [
                            s.paymentLine(
                              cash(
                                p.reversesPaymentId !== null
                                  ? -p.amountCents
                                  : p.amountCents,
                              ),
                              dayName(p.paidOn, language),
                              s.methods[p.method as Method] ?? p.method,
                            ),
                            ...(p.note === null ? [] : [p.note]),
                          ].join(DOT),
                          huge,
                        )}
                      />
                      {(p.reversesPaymentId !== null || p.reversed) && (
                        <Text style={text.secondary}>
                          {p.reversesPaymentId !== null ? s.reversal : s.reversed}
                        </Text>
                      )}
                    </Row>
                  ))}
                </Card>
              </Part>
            )}
            {invoice.sends.length > 0 && (
              <Part title={s.sends}>
                <Card>
                  {invoice.sends.map((x, i) => {
                    const when = at(x.sentAt);
                    const went = x.outcome === "sent";
                    return (
                      <Row key={x.id} testID={`invoice-send-${i}`} style={styles.sent}>
                        <Icon
                          name={
                            went ? "checkmark-circle-outline" : "alert-circle-outline"
                          }
                          size={icon.line}
                          color={went ? color.doneInk : color.problemInk}
                        />
                        <Text style={[text.body, styles.fill]}>
                          {(went ? s.sentTo : s.failedTo)(
                            breakable(x.recipient),
                            when.day,
                            when.time,
                          )}
                        </Text>
                      </Row>
                    );
                  })}
                </Card>
              </Part>
            )}
            {(invoice.payments.length === 0 || invoice.sends.length === 0) && (
              <Card>
                {invoice.payments.length === 0 && (
                  <Row style={styles.none}>
                    <Fact label={s.payments}>{s.noPayments}</Fact>
                  </Row>
                )}
                {invoice.sends.length === 0 && (
                  <Row style={styles.none}>
                    <Fact label={s.sends}>
                      {invoice.state === "void" ? s.neverSent : s.noSends}
                    </Fact>
                  </Row>
                )}
              </Card>
            )}
          </>
        )}
      </Page>
      <Toast toast={toast} onClose={dismiss} />

      {/* One sheet, whose content changes: two modals trading places do not both show. */}
      <Sheet visible={open !== null && invoice !== null} onClose={close}>
        {invoice !== null && open?.kind === "pay" && (
          <SheetPage
            testID="pay-sheet"
            title={s.payOf(invoice.number ?? 0)}
            about={`${invoice.customer.name}${DOT}${s.owed(cash(invoice.owedCents))}`}
            closeID="pay-close"
            form={{
              cancel: { testID: "pay-cancel" },
              act: {
                testID: "pay-save",
                label: busy ? s.recording : s.record,
                disabled: busy,
                onPress: () => void record(invoice, open.act),
              },
              says: paySays(),
              problem: said(
                payProblem !== null &&
                  payProblem !== "bad_amount" &&
                  payProblem !== "overpaid"
                  ? stays(payWords(payProblem, invoice.owedCents))
                  : null,
                "pay-problem",
                payProblem,
              ),
              busy,
              changed: changed(open.given, { paid, paidOn, method, memo }),
              unknown: unsure,
              ...ended,
            }}
          >
            {!huge && <Text style={text.secondary}>{s.payExplain}</Text>}
            <Labelled label={s.amount}>
              <Field
                testID="pay-amount"
                accessibilityLabel={s.amount}
                frame={[styles.box, amountProblem !== null && styles.wrong]}
                lead={
                  <Text
                    style={[text.body, styles.sign]}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  >
                    {moneySign(invoice.currency, language)}
                  </Text>
                }
                keyboardType="decimal-pad"
                value={paid}
                onChangeText={(next) => {
                  setPaid(next);
                  setPayProblem(null);
                }}
                style={[styles.typed, styles.amount, styles.figures]}
              />
              {said(
                amountProblem && payWords(amountProblem, invoice.owedCents),
                "pay-amount-problem",
              )}
            </Labelled>
            {huge && <Text style={text.secondary}>{s.payExplain}</Text>}
            <Labelled label={s.paidOn}>
              <Stepper
                testID="pay-day"
                label={s.paidOn}
                shown={dayShown(paidOn)}
                style={text.bodyStrong}
                earlier={s.earlierDay}
                later={s.laterDay}
                last={paidOn >= today}
                onStep={(by) => {
                  const next = paidOnStep(paidOn, by, today);
                  setPaidOn(next);
                  setPayProblem(null);
                  announce(`${s.paidOn}: ${dayShown(next)}`);
                }}
              />
            </Labelled>
            <Labelled label={s.method}>
              {byLast && (
                <Text testID="pay-last-method" style={text.secondary}>
                  {s.lastMethod(s.methods[method].toLocaleLowerCase(language))}
                </Text>
              )}
              <Choices two>
                {METHODS.map((m) => (
                  <Choice
                    key={m}
                    testID={`pay-method-${m}`}
                    label={s.methods[m]}
                    chosen={method === m}
                    onPress={() => {
                      setMethod(m);
                      setByLast(false);
                      setPayProblem(null);
                    }}
                  />
                ))}
              </Choices>
            </Labelled>
            <Labelled label={s.note}>
              <Field
                testID="pay-note"
                accessibilityLabel={s.note}
                maxLength={500}
                value={memo}
                onChangeText={(next) => {
                  setMemo(next);
                  setPayProblem(null);
                }}
                style={[styles.typed, styles.box, styles.field]}
              />
            </Labelled>
          </SheetPage>
        )}
        {invoice !== null && open?.kind === "email" && (
          <SheetPage
            testID="email-sheet"
            title={s.emailOf(invoice.number ?? 0)}
            about={`${invoice.customer.name}\n${
              invoice.owedCents > 0
                ? [
                    s.owed(cash(invoice.owedCents)),
                    ...(invoice.dueOn === null
                      ? []
                      : [s.dueOn(dayName(invoice.dueOn, language))]),
                  ].join(", ")
                : s.paidInFull
            }`}
            closeID="email-close"
            form={{
              cancel: { testID: "email-cancel" },
              act: {
                testID: "email-send",
                label: busy ? s.sending : s.send,
                disabled: busy,
                onPress: () => void email(invoice, open.act),
              },
              problem: said(
                sendProblem === null || sendProblem === "bad_address"
                  ? null
                  : stays(sendWords(sendProblem)),
                "email-problem",
                sendProblem,
              ),
              busy,
              changed: changed(open.given, { to }),
              unknown: unsure,
              ...ended,
            }}
          >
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
                style={[
                  styles.typed,
                  styles.box,
                  styles.field,
                  sendProblem === "bad_address" && styles.wrong,
                ]}
              />
              {/* Where the invoice goes is seen before it is sent. */}
              <Whole typed={to} />
              {said(
                sendProblem === "bad_address" ? sendWords(sendProblem) : null,
                "email-to-problem",
              )}
            </Labelled>
          </SheetPage>
        )}
      </Sheet>
    </Screen>
  );
}

// A label and at the line's end what it names, under it where the two do not fit.
function Fact({ label, children }: { label: string; children: ReactNode }) {
  const huge = useLayout().text === "huge";
  return (
    <View style={!huge && styles.fact}>
      <Text style={[text.body, styles.label]}>{label}</Text>
      <Text style={[text.body, styles.figures, !huge && styles.named]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  acts: { flexDirection: "row", gap: space[2] },
  stacked: { gap: space[2] },
  unseen: { opacity: 0 },
  pdf: { minWidth: size.beside },
  why: { textAlign: "center" },
  figures: { fontVariant: ["tabular-nums"] },
  lines: { flexDirection: "column", alignItems: "stretch" },
  line: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  fact: { flexDirection: "row", flexWrap: "wrap", columnGap: space[4] },
  label: { color: color.inkSecondary },
  named: { flexShrink: 1, marginLeft: "auto", textAlign: "right" },
  total: {
    flexDirection: "row",
    gap: space[2],
    marginTop: space[1],
    paddingTop: space[3],
    borderTopWidth: border.hairline,
    borderTopColor: color.border,
  },
  none: { flexDirection: "column", alignItems: "stretch", minHeight: size.target },
  sent: { alignItems: "flex-start" },
  entry: {
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "center",
    gap: space[1],
  },
  box: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: size.radiusCard,
    borderWidth: border.hairline,
    borderColor: color.controlBorder,
    backgroundColor: color.surface,
  },
  wrong: { borderWidth: border.focus, borderColor: color.problemInk },
  // With no line height: an iPhone sets a field's words at the foot of a line taller than
  // they are, and they would stand low in the field.
  typed: { fontSize: type.body.fontSize, color: color.ink },
  field: {
    minHeight: size.target,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
  },
  sign: { paddingLeft: space[3] },
  amount: {
    flex: 1,
    minHeight: size.target,
    paddingVertical: space[2],
    paddingLeft: space[1],
    paddingRight: space[3],
  },
});
