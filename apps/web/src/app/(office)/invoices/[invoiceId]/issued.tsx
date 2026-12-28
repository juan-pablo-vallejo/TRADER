"use client";

// An invoice that has its number: where it stands, a card of its steps with the act of each
// beside it, and the page as the customer was sent it. It shows no field: what is left to do
// with it is to send it, to record what was paid and to void it. One act at the most is the
// main button, the invoice's next step (contract/invoice-status.ts, mainAction). In a narrow
// window sending and recording share the bar at its foot, the main one first (foot-bar.tsx).
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useContext, useState } from "react";

import controls from "../../../controls.module.css";
import { DataTable } from "../../../data-table";
import { FootBar } from "../../../foot-bar";
import { useStrings } from "../../../i18n";
import type { SayNo } from "../../../late-words";
import { Note } from "../../../note";
import { DestructiveAction } from "../../../row-editor";
import { ToneIcon } from "../../../status-badge";
import { type StepIs, StepMark } from "../../../steps";
import { useTRPC } from "../../../trpc";
import { useCompanyZone } from "../../../use-company-zone";
import { useAsked } from "../../../use-url-filters";
import { uuidv7 } from "../../../uuidv7";
import { WriteButton } from "../../../write-button";
import { Parts } from "../../parts";
import {
  behind,
  lostWords,
  type PanelWrite,
  type PaymentTyped,
  stepsOf,
  taken,
} from "../invoices-view";
import styles from "./invoice.module.css";
import { PageHead, PageParts, Totals } from "./page-parts";
import {
  type Invoice,
  PaymentForm,
  SendForm,
  Sends,
  type Told,
  useAct,
  useActPanel,
} from "./panels";
import { useLostAct, useReadAgain } from "./read-again";
import { Said } from "./said";

// The headings of the two steps that are acted on, where the focus goes once an act is over:
// named by the invoice, since an answer can come once another one is on screen.
const paidOf = (invoiceId: string) => `paid-${invoiceId}`;
const sentOf = (invoiceId: string) => `sent-${invoiceId}`;

function Step({
  step,
  is,
  title,
  headingId,
  children,
}: {
  step: string;
  is: StepIs;
  title: string;
  headingId?: string;
  children: ReactNode;
}) {
  const { t } = useStrings();
  const read =
    is === "done"
      ? t.jobPage.done(title)
      : is === "later"
        ? t.jobPage.notYet(title)
        : null;
  return (
    <li data-step={step} data-is={is} data-reached={is === "done" ? "yes" : "no"}>
      <StepMark is={is} />
      <div>
        <h3
          id={headingId}
          className="body-strong"
          tabIndex={headingId === undefined ? undefined : -1}
        >
          {read === null ? (
            title
          ) : (
            <>
              <span aria-hidden="true">{title}</span>
              <span className="visually-hidden">{read}</span>
            </>
          )}
        </h3>
        {children}
      </div>
    </li>
  );
}

// What the customer has paid, as the office recorded it: every payment and reversal. A
// payment is reversed, never edited or removed. Recording one is the step's own act
// (Issued, PaymentForm).
function Payments({
  invoice,
  onSaid,
}: {
  invoice: Invoice;
  onSaid: (said: Told) => void;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const lost = useLostAct(invoice.id);
  const reverse = useMutation(
    trpc.invoice.reversePayment.mutationOptions({
      onSuccess: async (answer) => {
        onSaid(
          answer.result === "rejected"
            ? { text: s.notReversed[answer.code], tone: "error" }
            : { text: s.reversed, tone: "saved" },
        );
        await refresh();
        // The payment's Reverse is gone: the focus to its step.
        requestAnimationFrame(() => document.getElementById(paidOf(invoice.id))?.focus());
      },
      onError: async (error) => onSaid({ text: await lost(error), tone: "error" }),
    }),
  );
  if (invoice.payments.length === 0) return null;
  return (
    <ul className={styles.payments}>
      {invoice.payments.map((p) => {
        // A reversal takes its payment's amount away again: it reads as a negative.
        const amount = f.money(
          p.reversesPaymentId !== null ? -p.amountCents : p.amountCents,
          invoice.currency,
        );
        const over =
          p.reversesPaymentId !== null
            ? s.reversalMark
            : p.reversed
              ? s.reversedMark
              : null;
        return (
          <li key={p.id} className="secondary">
            <div>
              <p className={styles.ink}>
                <Parts
                  of={[
                    amount,
                    f.weekDay(p.paidOn),
                    s.methods[p.method as keyof typeof s.methods] ?? p.method,
                    p.note,
                  ]}
                />
              </p>
              {/* The pair that cancels out carries a mark, each with its own word. */}
              {over !== null && (
                <p className={styles.mark}>
                  <ToneIcon tone="neutral" />
                  {over}
                </p>
              )}
              <p>{s.recordedBy(p.recordedBy)}</p>
            </div>
            {invoice.state === "issued" && over === null && (
              <DestructiveAction
                quiet
                label={s.reverse}
                // The sentence begins with the word that is seen, in both languages.
                more={s.reverseOf(amount).slice(s.reverse.length)}
                effect={s.reverseEffect(amount)}
                disabled={reverse.isPending}
                onConfirm={() =>
                  reverse.mutate({ id: uuidv7(), paymentId: p.id, note: null })
                }
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The invoice as a PDF, made by the server when asked and saved by the browser: the page
// the customer is sent. Offered for an issued invoice and a void one; a draft has none.
function PdfFile({ invoiceId }: { invoiceId: string }) {
  const { t } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = async () => {
    setBusy(true);
    setNote(null);
    setSaved(false);
    try {
      const file = await queryClient.fetchQuery(
        trpc.invoice.pdf.queryOptions({ invoiceId }, { staleTime: 0, gcTime: 0 }),
      );
      if (file.result !== "rendered") {
        setNote(t.requestFailed);
        return;
      }
      const bytes = Uint8Array.from(atob(file.pdf), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
      setSaved(true);
      setNote(s.pdfSaved(file.filename));
    } catch {
      setNote(t.requestFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <WriteButton
        type="button"
        className={controls.secondary}
        pending={busy}
        onClick={() => void save()}
      >
        {s.pdf}
      </WriteButton>
      <Note text={note} tone={saved ? "saved" : undefined} />
    </>
  );
}

export function Issued({ invoice, sayNo }: { invoice: Invoice; sayNo: SayNo }) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const zone = useCompanyZone();
  const queryClient = useQueryClient();
  const [note, setNote] = useState<string | null>(null);
  const say = useContext(Said);
  // The payment and the email each panel is on, kept outside it so that closing it before an
  // answer came, or with none, does not forget what was sent.
  const pay = useAct<PaymentTyped>("pay", invoice.id);
  const send = useAct<string>("send", invoice.id);
  const paid = invoice.payments.map((p) => p.id);
  const mailed = invoice.sends.map((x) => x.id);
  const paying = useAsked("pay");
  const sending = useAsked("send");
  const issued = invoice.state === "issued";
  const payOpen = useActPanel(paying, pay, paid, issued && invoice.owedCents > 0);
  const sendOpen = useActPanel(sending, send, mailed, issued);
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const readAgain = useReadAgain(invoice.id);
  const lost = useLostAct(invoice.id);
  // One whose answer was lost and that the invoice does not list is said under its step
  // too, for a panel closed since.
  const lostSaid = (write: PanelWrite<unknown>, listed: readonly string[]): Told =>
    write.lost && !listed.includes(write.id)
      ? { text: lostWords(t, write), tone: "error" }
      : null;
  // A no that comes once this page has been left is said on the one opened since; under its
  // step it stands when the invoice is opened again (useAct).
  const late = (act: string, why: string) =>
    sayNo(`${s.invoiceNo(invoice.number ?? 0)} · ${act}`, why, () => undefined);
  const tell = (say: (told: Told) => void, act: string, told: Told) => {
    say(told);
    if (told?.tone === "error") late(act, told.text);
  };
  // An act is over: its panel closes, on this page or the one opened since, and what it came
  // to is said under its own step, whose heading takes the focus. A payment in full takes
  // the button away, so the focus cannot go back there. The answer to an act that is over
  // already only has the invoice read again.
  const end =
    <Form,>(act: ReturnType<typeof useAct<Form>>, name: string, heading: string) =>
    (told: Told, holds?: (sent: Form) => boolean) => {
      const read = refresh();
      if (!act.is()) return;
      const last = act.sent();
      const stands = last === null || holds === undefined || holds(last);
      act.on(taken);
      tell(act.say, name, stands ? told : { text: s.firstTryStands, tone: "error" });
      void read.then(() =>
        requestAnimationFrame(() => document.getElementById(heading)?.focus()),
      );
    };
  const refuse = (why: string) => sayNo(s.invoiceNo(invoice.number ?? 0), why, setNote);
  const voidIt = useMutation(
    trpc.invoice.void.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") {
          refuse(answer.code === "has_payments" ? s.hasPayments : t.requestFailed);
          return;
        }
        say(s.voided);
        await refresh();
      },
      onError: async (error) => refuse(await lost(error)),
    }),
  );
  const steps = stepsOf(invoice);
  const look = (action: "send" | "record") =>
    steps.next === action ? controls.primary : controls.secondary;
  // On its way, until its answer comes: to whom, and the button that sent it says so.
  const going = send.write.taken || send.write.lost ? null : send.write.sent;
  const lastSend = invoice.sends.at(-1);
  const money = (amount: number) => f.money(amount, invoice.currency);
  const payTold = pay.told ?? lostSaid(pay.write, paid);
  const sendTold = send.told ?? lostSaid(send.write, mailed);
  // What prints is what was copied at issue; the names of the invoice are that copy too.
  const printed = invoice.printed;
  return (
    <>
      <section className={styles.rail} aria-labelledby="invoice-stands">
        <h2 id="invoice-stands" className="visually-hidden">
          {s.statusHeader}
        </h2>
        <div className={styles.card}>
          {issued && (
            <div className={styles.owed}>
              <p>
                <span className="body">{s.owed}</span>
                <span className={styles.figure}>{money(invoice.owedCents)}</span>
              </p>
              {invoice.dueOn !== null && (
                <p className={styles.due}>
                  <span className="body">{s.due}</span>
                  <span className="body-strong">{f.day(invoice.dueOn)}</span>
                </p>
              )}
            </div>
          )}
          <ol className={styles.steps}>
            {invoice.voidedAt !== null && invoice.voidedBy !== null && (
              <Step step="void" is="over" title={s.status.void}>
                <p className="secondary">
                  {s.voidedBy(invoice.voidedBy, f.stamp(invoice.voidedAt, zone))}
                </p>
              </Step>
            )}
            <Step step="issued" is="done" title={s.status.issued}>
              {invoice.issuedAt !== null && invoice.issuedBy !== null && (
                <p className="secondary">
                  {s.by(invoice.issuedBy, f.stamp(invoice.issuedAt, zone))}
                </p>
              )}
            </Step>
            <Step
              step="sent"
              is={steps.sent}
              headingId={sentOf(invoice.id)}
              title={
                steps.sent === "next"
                  ? s.next.send
                  : steps.sent === "refused"
                    ? s.notSent
                    : steps.sent === "over"
                      ? s.sendHeading
                      : s.sent
              }
            >
              <Sends invoice={invoice} />
              {steps.sent === "refused" && (
                <p className={`secondary ${styles.ink}`}>
                  {s.sendFailures[lastSend?.failure as keyof typeof s.sendFailures] ??
                    s.sendFailed}
                </p>
              )}
              {going !== null ? (
                <p className="secondary">{s.sendingTo(going)}</p>
              ) : (
                invoice.sends.length === 0 && (
                  // A void invoice can no longer be sent: "not yet" would promise what
                  // cannot come.
                  <p className="secondary">{issued ? s.noSends : s.neverSent}</p>
                )
              )}
              {/* What the act came to, over the button that does it. */}
              <Note text={sendTold?.text ?? null} tone={sendTold?.tone} />
              {/* Busy from an act that went until the invoice is read again: what is
                  on screen is as it was before. */}
              {issued && (
                <FootBar first={steps.next === "send"}>
                  <WriteButton
                    type="button"
                    className={look("send")}
                    data-opens="send"
                    pending={going !== null || behind(send.write, mailed)}
                    onClick={() => {
                      send.begin(mailed);
                      sending.show();
                    }}
                  >
                    {s.send}
                  </WriteButton>
                </FootBar>
              )}
            </Step>
            <Step
              step="paid"
              is={steps.paid}
              headingId={paidOf(invoice.id)}
              title={
                steps.paid === "done"
                  ? s.paidInFull
                  : steps.paid === "next"
                    ? s.next.record
                    : steps.paid === "over"
                      ? s.payments
                      : s.status.paid
              }
            >
              {steps.paid !== "done" && invoice.paidCents > 0 && (
                <p className="secondary">{`${s.paid}: ${money(invoice.paidCents)}`}</p>
              )}
              {invoice.payments.length === 0 && steps.paid !== "done" && (
                <p className="secondary">{s.noPayments}</p>
              )}
              {/* Of a payment, or of one reversed: over the list and over the button. */}
              <Note text={payTold?.text ?? null} tone={payTold?.tone} />
              <Payments
                invoice={invoice}
                onSaid={(told) => tell(pay.say, s.reverse, told)}
              />
              {issued && invoice.owedCents > 0 && (
                <FootBar first={steps.next === "record"}>
                  <WriteButton
                    type="button"
                    className={look("record")}
                    data-opens="pay"
                    pending={behind(pay.write, paid)}
                    onClick={() => {
                      pay.begin(paid);
                      paying.show();
                    }}
                  >
                    {s.recordPayment}
                  </WriteButton>
                </FootBar>
              )}
            </Step>
          </ol>
        </div>
        <div className={styles.acts}>
          <PdfFile invoiceId={invoice.id} />
          {/* While a payment stands the invoice cannot be voided: that is said here, in
              place of a question whose answer would be refused. It is read from the
              invoice, so it goes when the payment is reversed. */}
          {issued && invoice.number !== null && invoice.paidCents > 0 && (
            <p className={`secondary ${styles.why}`}>{s.hasPayments}</p>
          )}
          {issued && invoice.number !== null && invoice.paidCents === 0 && (
            <>
              <DestructiveAction
                quiet
                label={s.voidIt}
                effect={s.voidEffect(invoice.number)}
                disabled={voidIt.isPending}
                onConfirm={() => {
                  setNote(null);
                  voidIt.mutate({ invoiceId: invoice.id });
                }}
              />
              <Note text={note} />
            </>
          )}
        </div>
      </section>
      {payOpen && (
        <PaymentForm
          invoice={invoice}
          write={pay.write}
          keys={paying.keys}
          told={pay.told}
          onWrite={pay.on}
          readAgain={readAgain}
          onClose={paying.close}
          onEnd={end(pay, s.recordPayment, paidOf(invoice.id))}
          onSaid={(told) => pay.is() && tell(pay.say, s.recordPayment, told)}
          onLost={(why) => pay.is() && late(s.recordPayment, why)}
        />
      )}
      {sendOpen && (
        <SendForm
          invoice={invoice}
          write={send.write}
          keys={sending.keys}
          told={send.told}
          onWrite={send.on}
          readAgain={readAgain}
          onClose={sending.close}
          onEnd={end(send, s.send, sentOf(invoice.id))}
          onSaid={(told) => send.is() && tell(send.say, s.send, told)}
          onLost={(why) => send.is() && late(s.send, why)}
        />
      )}
      <section
        className={`${styles.sheet} ${styles.page}`}
        aria-label={s.invoiceNo(invoice.number ?? 0)}
      >
        <PageParts
          count={invoice.lines.length}
          head={
            <PageHead
              title={s.invoiceNo(invoice.number ?? 0)}
              under={
                invoice.issuedAt === null
                  ? ""
                  : s.page.issued(f.dayOf(invoice.issuedAt, zone))
              }
              from={{
                name: printed?.companyName,
                address: printed?.companyAddress,
                reach: [printed?.companyPhone, printed?.companyEmail],
              }}
              billTo={{
                name: printed?.customerName ?? invoice.customer.name,
                address: printed?.customerAddress,
              }}
              job={printed?.jobName ?? invoice.job.name}
              due={
                <div className={styles.fact}>
                  <p className="secondary">{s.due}</p>
                  <p className="body">
                    {invoice.dueOn === null ? "" : f.day(invoice.dueOn)}
                  </p>
                </div>
              }
            />
          }
          lines={
            <div className={styles.soldCard}>
              <DataTable
                caption={s.lines}
                className={styles.sold}
                rows={invoice.lines}
                rowKey={(l) => l.id}
                empty={s.lines}
                columns={[
                  {
                    key: "description",
                    header: s.description,
                    cell: (l) => l.description,
                  },
                  {
                    key: "quantity",
                    header: s.quantity,
                    number: true,
                    cell: (l) =>
                      `${l.quantity.replace(/\.?0+$/, "")}${l.unit === null ? "" : ` ${l.unit}`}`,
                  },
                  {
                    key: "price",
                    header: s.price,
                    number: true,
                    cell: (l) => money(l.unitPriceCents),
                  },
                  {
                    key: "amount",
                    header: s.amount,
                    number: true,
                    cell: (l) => (
                      <span className="body-strong">{money(l.amountCents)}</span>
                    ),
                  },
                ]}
              />
              <Totals
                subtotal={money(invoice.subtotalCents)}
                tax={money(invoice.taxCents)}
                total={money(invoice.totalCents)}
              />
            </div>
          }
        />
      </section>
    </>
  );
}
