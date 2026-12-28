"use client";

// The two acts of an issued invoice that open in the side panel, recording a payment and
// sending it by email, and what each holds with the page behind it (issued.tsx).
import type { AppRouter } from "@trader/api";
import {
  dayIn,
  offeredMethod,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@trader/api/contract";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useEffect, useId, useRef, useState } from "react";

import controls from "../../../controls.module.css";
import { codeOf } from "../../../failure";
import { Field, focusFirstRefused } from "../../../field";
import { cents } from "../../../format";
import { useStrings } from "../../../i18n";
import { Note } from "../../../note";
import { PanelFoot } from "../../../panel-foot";
import { writeFailed } from "../../../refusal";
import { SidePanel } from "../../../side-panel";
import { useTRPC } from "../../../trpc";
import { useCompanyZone } from "../../../use-company-zone";
import type { useAsked } from "../../../use-url-filters";
import { useNarrow } from "../../../use-wide";
import { uuidv7 } from "../../../uuidv7";
import { WriteButton } from "../../../write-button";
import { Parts } from "../../parts";
import {
  behind,
  lostWords,
  memoOf,
  newWrite,
  nothingTaken,
  paidAhead,
  type PanelWrite,
  type PaymentHeld,
  paymentOpened,
  type PaymentTyped,
  readSince,
  reopened,
  sameAddress,
  samePayment,
  sending,
  settled,
  unanswered,
} from "../invoices-view";
import styles from "./invoice.module.css";

export type Invoice = inferRouterOutputs<AppRouter>["invoice"]["read"];

// What an act came to, said under its step on the page.
export type Told = { text: string; tone: "saved" | "error" } | null;
const refusalOf = (told: Told): string | null =>
  told?.tone === "error" ? told.text : null;

// What a panel and the invoice behind it (Issued) hold together: the write under way, and
// what the panel tells the page.
type WritePanel<Form> = {
  invoice: Invoice;
  write: PanelWrite<Form>;
  // Said of the act since the panel opened: a refusal of a try sent from a panel closed
  // before it came. The page says it too, but behind this one.
  told: Told;
  // Its name in the address.
  keys: readonly string[];
  onWrite: (next: (write: PanelWrite<Form>) => PanelWrite<Form>) => void;
  // The invoice read again, or undefined when that read failed too.
  readAgain: () => Promise<Invoice | undefined>;
  onClose: () => void;
  // The invoice holds it now, and the page says what it came to. `holds`: whether that is
  // what was last sent. The first try's answer can come after a second press sent something
  // else, which the server then does not take: the page says so, not that it went.
  onEnd: (told: Told, holds?: (sent: Form) => boolean) => void;
  // Said on the page: a refusal that came after the panel was closed. The next press takes
  // it back.
  onSaid: (told: Told) => void;
  // No answer came. The panel says so while it is open, and the invoice's step after it; this
  // is for a page opened since.
  onLost: (why: string) => void;
};

// A payment or an email, and what it came to, as the page holds them: among the answers the
// browser keeps (query-client.ts), by their invoice and for as long as its own. The page
// left and opened again finds the act where it was, and signing out empties it with the
// rest. An answer can come long after its panel, or its page, was closed, and another act
// may be under way by then: `on` and `is` belong to the act of the render that made them,
// and do nothing to a later one, nor to one that is over.
type Act<Form> = { write: PanelWrite<Form>; told: Told };
export function useAct<Form>(kind: "pay" | "send", invoiceId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["act", kind, invoiceId];
  const { write, told } = useQuery({
    queryKey,
    // Nothing is asked of the server: the page alone writes it.
    queryFn: skipToken,
    initialData: (): Act<Form> => ({ write: newWrite(uuidv7()), told: null }),
    // The same words said again are new ones (`before`).
    structuralSharing: false,
    // There from the first draw, which the library's types do not say of a query that never
    // asks.
  }).data!;
  const held = () => queryClient.getQueryData<Act<Form>>(queryKey);
  const put = (next: Partial<Act<Form>>) =>
    queryClient.setQueryData<Act<Form>>(queryKey, (act) => act && { ...act, ...next });
  const is = () => {
    const now = held()?.write;
    return now?.id === write.id && !now.taken;
  };
  // Said before this page was opened: an act that went is on the invoice by itself, and only
  // a refusal is said again, until the next act is begun.
  const [before] = useState(told);
  return {
    write,
    told: told === before && told?.tone === "saved" ? null : told,
    begin: (listed: readonly string[]) =>
      put({ write: reopened(write, listed, uuidv7), told: null }),
    on: (next: (write: PanelWrite<Form>) => PanelWrite<Form>) => {
      const now = held();
      if (now !== undefined && is()) put({ write: next(now.write) });
    },
    is,
    sent: () => held()?.write.sent ?? null,
    say: (words: Told) => put({ told: words }),
  };
}

// Where a panel's refusal is said: in the panel, or on the page once it was closed.
function useRefusal(inPanel: (text: string) => void, onPage: (told: Told) => void) {
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return (text: string) =>
    open.current ? inPanel(text) : onPage({ text, tone: "error" });
}

// Record a payment, in its panel: drawn only while it is open, so every opening starts
// from what the invoice owes now and nothing typed before, unless a payment sent from here
// is still unanswered: then it opens as that one was sent. What it opens with is taken as it
// opens (invoices-view.ts, paymentOpened): the amount owed and today.
export function PaymentForm({
  invoice,
  write,
  told,
  keys,
  onWrite,
  readAgain,
  onClose,
  onEnd,
  onSaid,
  onLost,
}: WritePanel<PaymentTyped>) {
  const { t, f, language } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const formId = useId();
  const zone = useCompanyZone();
  const [opened] = useState(() => paymentOpened(invoice.owedCents, new Date(), zone));
  const [paid, setPaid] = useState(write.sent?.paid ?? opened.paid);
  const [paidOn, setPaidOn] = useState(write.sent?.paidOn ?? opened.paidOn);
  // The method starts at the one this customer last paid with, and says so until the
  // admin chooses one.
  const [offered] = useState(() => offeredMethod(invoice.customerLastMethod));
  const [method, setMethod] = useState<PaymentMethod>(
    write.sent?.method ?? offered.method,
  );
  const [byLast, setByLast] = useState(write.sent === null && offered.byLast);
  const [memo, setMemo] = useState(write.sent?.memo ?? "");
  const [note, setNote] = useState(write.lost ? lostWords(t, write) : null);
  // A refused day and a refused amount, each said under its field. The server's refusal of
  // the amount puts the focus there.
  const [dayRefused, setDayRefused] = useState<string | null>(null);
  const [amountRefused, setAmountRefused] = useState<string | null>(null);
  const refuseAmount = (text: string) => {
    setAmountRefused(text);
    document.getElementById("pay-amount")?.focus();
  };
  const refuse = useRefusal(setNote, onSaid);
  const refuseOwed = useRefusal(refuseAmount, onSaid);
  const recorded = (held: PaymentHeld) =>
    onEnd({ text: s.recorded, tone: "saved" }, (sent) => samePayment(sent, held));
  const record = useMutation(
    trpc.invoice.recordPayment.mutationOptions({
      onSuccess: async (answer, asked) => {
        if (answer.result !== "rejected") return recorded(asked);
        // An earlier try arrived, and what was sent now is not the same: that one stands.
        if (answer.code === "id_conflict")
          return onEnd({ text: s.firstTryStands, tone: "error" });
        onWrite(settled);
        // What is owed may have changed since the panel opened: the refusal says it as it
        // is now.
        const now = (await readAgain()) ?? invoice;
        if (answer.code === "overpaid")
          refuseOwed(s.overpaid(f.money(now.owedCents, now.currency)));
        else refuse(t.requestFailed);
      },
      onError: async (error) => {
        if (nothingTaken(codeOf(error)) && !write.lost) {
          onWrite(settled);
          return refuse(writeFailed(t, error));
        }
        onWrite(unanswered);
        const now = await readAgain();
        const held = now?.payments.find((p) => p.id === write.id);
        if (held !== undefined) return recorded(held);
        if (now !== undefined) onWrite(readSince);
        const why = now === undefined ? t.requestFailed : s.unknownOutcome;
        setNote(why);
        onLost(why);
      },
    }),
  );
  // The way back over the title has the number there.
  const narrow = useNarrow();
  // What is sent is read from the same words, so the button never names another amount.
  const typed = cents(paid);
  return (
    <SidePanel
      title={s.recordPayment}
      sub={
        <Parts
          of={[
            narrow ? null : s.invoiceNo(invoice.number ?? 0),
            invoice.customer.name,
            s.stillOwed(f.money(invoice.owedCents, invoice.currency)),
          ]}
        />
      }
      opensFrom="pay"
      keys={keys}
      onClose={onClose}
    >
      <form
        id={formId}
        aria-label={s.recordPayment}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setNote(null);
          onSaid(null);
          const amountCents = typed;
          const badAmount = amountCents === null || amountCents === 0;
          // By the company's day as it is now, not as it was when the form opened.
          const today = dayIn(new Date(), zone);
          const badDay = paidAhead(paidOn, today);
          setAmountRefused(badAmount ? s.badAmount : null);
          setDayRefused(badDay ? s.badDay(f.day(today)) : null);
          // Every refused field on one press, an empty day beside these two.
          if (!e.currentTarget.checkValidity() || badAmount || badDay)
            return focusFirstRefused(e.currentTarget);
          onWrite((w) => sending(w, { paid, paidOn, method, memo }));
          record.mutate({
            id: write.id,
            invoiceId: invoice.id,
            amountCents,
            paidOn,
            method,
            note: memoOf(memo),
          });
        }}
      >
        <p className={`body ${styles.explain}`}>{s.recordExplain}</p>
        <div className={styles.payFields}>
          <Field id="pay-amount" label={s.paymentAmount} error={amountRefused}>
            <input
              id="pay-amount"
              className={`${controls.input} ${styles.money}`}
              inputMode="decimal"
              value={paid}
              onChange={(e) => {
                setAmountRefused(null);
                setPaid(e.target.value);
              }}
            />
          </Field>
          <Field id="pay-day" label={s.paymentDay} error={dayRefused}>
            <input
              id="pay-day"
              className={controls.input}
              type="date"
              required
              value={paidOn}
              onChange={(e) => {
                setDayRefused(null);
                setPaidOn(e.target.value);
              }}
            />
          </Field>
          <Field
            id="pay-method"
            label={s.paymentMethod}
            hint={
              byLast
                ? s.lastMethod(s.methods[method].toLocaleLowerCase(language))
                : undefined
            }
          >
            <select
              id="pay-method"
              className={controls.select}
              value={method}
              onChange={(e) => {
                setMethod(e.target.value as PaymentMethod);
                setByLast(false);
              }}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {s.methods[m]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="pay-note" label={s.paymentNote}>
            <input
              id="pay-note"
              className={controls.input}
              maxLength={500}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          </Field>
        </div>
        <PanelFoot note={<Note text={note ?? refusalOf(told)} tone="error" />}>
          <WriteButton
            type="submit"
            form={formId}
            className={controls.primary}
            pending={record.isPending}
          >
            {typed === null || typed === 0
              ? s.record
              : s.recordOf(f.money(typed, invoice.currency))}
          </WriteButton>
        </PanelFoot>
      </form>
    </SidePanel>
  );
}

// Every time the page was emailed to the customer, whether it went or not.
export function Sends({ invoice }: { invoice: Invoice }) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const zone = useCompanyZone();
  return (
    <ul className={styles.sends}>
      {invoice.sends.map((x) => (
        <li key={x.id} className="secondary">
          {(x.outcome === "sent" ? s.sentTo : s.failedTo)(
            x.recipient,
            x.sentBy,
            f.stamp(x.sentAt, zone),
          )}
        </li>
      ))}
    </ul>
  );
}

// Send invoice, in its panel: the address offered is the customer's on file, and the admin
// may type another. A send that went closes the panel; one that did not is said in it, and
// can be sent again. One whose answer was lost opens as it was sent.
export function SendForm({
  invoice,
  write,
  told,
  keys,
  onWrite,
  readAgain,
  onClose,
  onEnd,
  onSaid,
  onLost,
}: WritePanel<string>) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const formId = useId();
  const [to, setTo] = useState(write.sent ?? invoice.customerEmail ?? "");
  const [note, setNote] = useState(write.lost ? lostWords(t, write) : null);
  const refuse = useRefusal(setNote, onSaid);
  const sent = (went: string) =>
    onEnd({ text: s.sendSent, tone: "saved" }, (last) => sameAddress(last, went));
  const send = useMutation(
    trpc.invoice.send.mutationOptions({
      onSuccess: async (answer, asked) => {
        if (
          answer.result === "sent" ||
          (answer.result === "duplicate" && answer.outcome === "sent")
        ) {
          return sent(asked.to);
        }
        if (answer.result === "rejected") {
          // An earlier try arrived, to another address: that one stands.
          if (answer.code === "id_conflict")
            return onEnd({ text: s.firstTryStands, tone: "error" });
          onWrite(settled);
          refuse(t.requestFailed);
        } else {
          // A send that failed is kept too, under its id: the list behind the panel shows
          // it, and the next press, once this one's failure is said, is a new send.
          refuse(
            answer.result === "failed" ? s.sendFailures[answer.failure] : s.sendFailed,
          );
          onWrite(() => newWrite(uuidv7()));
        }
        await readAgain();
      },
      onError: async (error) => {
        if (nothingTaken(codeOf(error)) && !write.lost) {
          onWrite(settled);
          return refuse(writeFailed(t, error));
        }
        onWrite(unanswered);
        const now = await readAgain();
        const kept = now?.sends.find((x) => x.id === write.id);
        if (kept?.outcome === "sent") return sent(kept.recipient);
        if (kept !== undefined) {
          refuse(s.sendFailed);
          return onWrite(() => newWrite(uuidv7()));
        }
        if (now !== undefined) onWrite(readSince);
        const why = now === undefined ? t.requestFailed : s.unknownOutcome;
        setNote(why);
        onLost(why);
      },
    }),
  );
  const narrow = useNarrow();
  return (
    <SidePanel
      title={s.send}
      sub={
        <Parts
          of={[
            narrow ? null : s.invoiceNo(invoice.number ?? 0),
            invoice.customer.name,
            invoice.dueOn === null
              ? f.money(invoice.owedCents, invoice.currency)
              : s.owedBy(
                  f.money(invoice.owedCents, invoice.currency),
                  f.monthDay(invoice.dueOn),
                ),
          ]}
        />
      }
      opensFrom="send"
      keys={keys}
      onClose={onClose}
    >
      <form
        id={formId}
        aria-label={s.send}
        onSubmit={(e) => {
          e.preventDefault();
          setNote(null);
          onSaid(null);
          onWrite((w) => sending(w, to));
          send.mutate({ id: write.id, invoiceId: invoice.id, to });
        }}
      >
        <p className={`body ${styles.explain}`}>{s.sendExplain}</p>
        <Field id="send-to" label={s.sendTo}>
          <input
            id="send-to"
            className={controls.input}
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <h3 className="body-strong">{s.sendHeading}</h3>
        {invoice.sends.length === 0 ? (
          <p className={`secondary ${controls.caption}`}>{s.noSends}</p>
        ) : (
          <Sends invoice={invoice} />
        )}
        <PanelFoot note={<Note text={note ?? refusalOf(told)} tone="error" />}>
          <WriteButton
            type="submit"
            form={formId}
            className={controls.primary}
            pending={send.isPending}
          >
            {s.send}
          </WriteButton>
        </PanelFoot>
      </form>
    </SidePanel>
  );
}

// The panel of an act, by its name in the address. Its button begins the act and opens it. An
// act that went while its panel is open closes it, on this page or the one opened since; one
// that had gone before the address opened the panel again is over, and another is begun.
export function useActPanel<Form>(
  asked: ReturnType<typeof useAsked>,
  act: ReturnType<typeof useAct<Form>>,
  listed: readonly string[],
  // Whether the invoice can take the act: asked as the panel opens, and not again.
  able: boolean,
): boolean {
  const { write } = act;
  const [drawn, setDrawn] = useState<string | null>(null);
  const opens = write.taken || (!able && drawn === null) ? drawn : write.id;
  const now = asked.open ? opens : null;
  if (now !== drawn) setDrawn(now);
  useEffect(() => {
    if (!asked.open || !write.taken) return;
    if (drawn === write.id) asked.close();
    else if (!behind(write, listed)) act.begin(listed);
  });
  return now !== null && !write.taken;
}
