"use client";

// One invoice. A draft: its lines as rows of fields (description, quantity, unit and the
// price the admin types) with the job's hours by day beside them, the tax, and the totals
// as they would be saved. A day's hours can be copied into a new line's quantity; its price
// field arrives empty, and no price is ever suggested.
// Issuing asks first and says what it does; an issued invoice shows no field at all, and the
// one thing left to do with it is to void it. The amounts on screen are worked out as the
// server works them out (api invoices/lines.ts) and stored by the server alone.
import type { AppRouter } from "@trader/api";
import {
  mainAction,
  offeredMethod,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { uuidv7 } from "../../../uuidv7";
import controls from "../../../controls.module.css";
import { LoadingRows } from "../../../loading-rows";
import { blocking, codeOf, EmptyState, Failure, RefreshFailed } from "../../../failure";
import { Field, focusFirstRefused } from "../../../field";
import { amount, cents, formatters } from "../../../format";
import { Note } from "../../../note";
import { PageHeader } from "../../../page-header";
import { DestructiveAction } from "../../../row-editor";
import { useStrings } from "../../../i18n";
import { en } from "../../../i18n/en";
import { DataTable } from "../../../data-table";
import { SidePanel } from "../../../side-panel";
import { StatusBadge } from "../../../status-badge";
import { Steps } from "../../../steps";
import { useTRPC } from "../../../trpc";
import { useFreshRows } from "../../../use-fresh-rows";
import { guardLeaving } from "../../../leave-guard";
import { STATUS_TONES } from "../invoices-screen";
import { paymentOpened } from "../invoices-view";
import styles from "../invoices.module.css";
import { WriteButton } from "../../../write-button";

type Invoice = inferRouterOutputs<AppRouter>["invoice"]["read"];

// A line as it is typed: the price is text until it is a price.
type Draft = {
  id: string;
  description: string;
  quantity: string;
  unit: string;
  price: string;
};

const QUANTITY = /^\d{1,9}(\.\d{1,3})?$/;

// A typed line as the API takes it, or null while it is not one yet.
// Which of a line's fields keeps it from being sent, first in reading order: what Save
// marks, focuses and names under the line.
// Every field of a line that stops it being saved, in the line's own order.
type LineField = "d" | "q" | "p";
function wrongFields(line: Draft): LineField[] {
  const quantity = line.quantity.trim();
  return [
    ...(line.description.trim() === "" ? (["d"] as const) : []),
    ...(!QUANTITY.test(quantity) || Number(quantity) === 0 ? (["q"] as const) : []),
    ...(cents(line.price) === null ? (["p"] as const) : []),
  ];
}

function parsed(line: Draft) {
  const unitPriceCents = cents(line.price);
  const quantity = line.quantity.trim();
  if (
    line.description.trim() === "" ||
    !QUANTITY.test(quantity) ||
    Number(quantity) === 0 ||
    unitPriceCents === null
  ) {
    return null;
  }
  return {
    id: line.id,
    description: line.description.trim(),
    quantity,
    unit: line.unit.trim() === "" ? null : line.unit.trim(),
    unitPriceCents,
  };
}

// Quantity times price, half-up to the cent, in integers: the server's own arithmetic.
function amountOf(quantity: string, unitPriceCents: number): number {
  const [whole, fraction = ""] = quantity.split(".");
  const thousandths = BigInt(whole!) * 1000n + BigInt(fraction.padEnd(3, "0"));
  return Number((thousandths * BigInt(unitPriceCents) + 500n) / 1000n);
}

function Totals({
  subtotal,
  tax,
  currency,
}: {
  subtotal: number;
  tax: number;
  currency: string;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  return (
    <div className={styles.totals}>
      <div className="body">
        <span>{s.subtotal}</span>
        <span>{f.money(subtotal, currency)}</span>
      </div>
      <div className="body">
        <span>{s.tax}</span>
        <span>{f.money(tax, currency)}</span>
      </div>
      <div className={`body-strong ${styles.grand}`}>
        <span>{s.total}</span>
        <span>{f.money(subtotal + tax, currency)}</span>
      </div>
    </div>
  );
}

// What the page says once an act changed it into another view (issued, voided): said under
// its title, where the view that did it no longer stands.
// Add a line: where the focus goes when the last line is removed.
// An invoice's own words, English whatever the office's language, as the customer reads
// them: a line of hours copied in, and the day it names.
const onInvoice = formatters("en", en);
const laborLine = (day: string) => `Labor, ${day}`;
const ADD_LINE_ID = "invoice-add-line";
// A no-break space: holds a "·" to the words before it on the band.
const HELD = String.fromCharCode(0xa0);
const Said = createContext<(text: string) => void>(() => {});

function DraftEditor({
  invoice,
  deleting,
  stopReads,
}: {
  invoice: Invoice;
  // Whether its deletion is sent: the invoice's reads stop then, so the page never asks
  // again for an invoice the server is deleting or has deleted. A refusal starts them again.
  deleting: boolean;
  stopReads: (stop: boolean) => void;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const [lines, setLines] = useState<Draft[]>(() =>
    invoice.lines.map((l) => ({
      id: l.id,
      description: l.description,
      quantity: l.quantity.replace(/\.?0+$/, ""),
      unit: l.unit ?? "",
      price: amount(l.unitPriceCents),
    })),
  );
  const [tax, setTax] = useState(() => amount(invoice.taxCents));
  // The day it is due, or empty: issuing then sets it from the company's terms.
  const [dueOn, setDueOn] = useState(invoice.dueOn ?? "");
  // Whether what is on screen is what is stored: an issue freezes what is stored.
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const say = useContext(Said);

  const [tone, setTone] = useState<"saved" | "error">("error");
  const offers = useQuery(
    trpc.invoice.suggest.queryOptions({ invoiceId: invoice.id }, { enabled: !deleting }),
  );

  const change = (next: Draft[]) => {
    setLines(next);
    setDirty(true);
    setNote(null);
  };
  // The fields Save refused, by line, and the tax: each marked, with its reason under it,
  // until that line (or the tax) is edited again.
  const [refused, setRefused] = useState<Record<string, LineField[]>>({});
  const [taxRefused, setTaxRefused] = useState(false);
  const edit = (id: string, patch: Partial<Draft>) => {
    if (id in refused) {
      setRefused((held) => {
        const { [id]: _edited, ...rest } = held;
        return rest;
      });
    }
    change(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };
  const reasonOf = (lineId: string, field: LineField): string | null =>
    !refused[lineId]?.includes(field)
      ? null
      : field === "d"
        ? t.fieldRefusal.missing
        : field === "q"
          ? s.badQuantity
          : s.badPrice;
  // The focus follows the lines: into a line just added, onto a neighbour of one removed
  // (its description, or the Add a line button when none is left).
  const focusLine = (id: string | undefined) =>
    requestAnimationFrame(() =>
      (id === undefined
        ? document.getElementById(ADD_LINE_ID)
        : document.getElementById(`line-${id}-d`)
      )?.focus(),
    );
  const add = (line: Partial<Draft>) => {
    const id = uuidv7();
    change([
      ...lines,
      {
        id,
        description: "",
        quantity: "",
        unit: "",
        price: "",
        ...line,
      },
    ]);
    focusLine(id);
  };
  const removeLine = (id: string) => {
    const at = lines.findIndex((l) => l.id === id);
    const rest = lines.filter((l) => l.id !== id);
    change(rest);
    focusLine((rest[at] ?? rest[at - 1])?.id);
  };

  // A line the person adds fades in: only they add lines here, with no write behind it.
  const lineList = useRef<HTMLElement>(null);
  useFreshRows(
    lineList,
    lines.map((l) => l.id),
    true,
  );

  const taxCents = cents(tax);
  // What the screen holds, as one string: a save clears "not saved yet" only when what it
  // sent (its onMutate context) is what the screen holds when it answers, so an edit typed
  // while it was in flight is never called saved.
  const key = JSON.stringify({ lines, tax, dueOn });
  const leaveQuestion = s.leaveUnsaved;
  // Leaving with lines not saved asks first.
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    // A link inside the office does not unload the page, so the browser asks nothing: the
    // same question is asked here, before the link is followed. A link that opens
    // elsewhere (a new tab, a download) leaves the draft where it is.
    const askLink = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      if (to.pathname === window.location.pathname) return;
      if (!window.confirm(leaveQuestion)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", ask);
    document.addEventListener("click", askLink, true);
    // The command menu leaves in code, with no link: it asks the same question here.
    const lift = guardLeaving(() => window.confirm(leaveQuestion));
    return () => {
      window.removeEventListener("beforeunload", ask);
      document.removeEventListener("click", askLink, true);
      lift();
    };
  }, [dirty, leaveQuestion]);
  const subtotal = lines.reduce((n, l) => {
    const p = parsed(l);
    return p === null ? n : n + amountOf(p.quantity, p.unitPriceCents);
  }, 0);
  const fail = (text: string) => {
    setTone("error");
    setNote(text);
  };

  // A refusal or a failure reads the invoice again: what was refused, and whether it went,
  // is the server's to say.
  const save = useMutation(
    trpc.invoice.update.mutationOptions({
      onMutate: () => ({ sent: key }),
      onSuccess: async (answer, _asked, context) => {
        if (answer.result === "rejected") {
          fail(answer.code === "too_large" ? s.tooLarge : s.isIssued);
          await refresh();
          return;
        }
        if (context?.sent === key) {
          setDirty(false);
          setTone("saved");
          setNote(s.saved);
        }
        await refresh();
      },
      onError: () => {
        fail(s.unknownOutcome);
        void refresh();
      },
    }),
  );
  const issue = useMutation(
    trpc.invoice.issue.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") {
          fail(answer.code === "no_lines" ? s.noLinesToIssue : s.noSeries);
          await refresh();
          return;
        }
        say(s.issued(answer.number));
        await refresh();
      },
      onError: () => {
        fail(s.unknownOutcome);
        void refresh();
      },
    }),
  );
  const remove = useMutation(
    trpc.invoice.remove.mutationOptions({
      onMutate: () => stopReads(true),
      onSuccess: async (answer) => {
        if (answer.result === "rejected") {
          stopReads(false);
          fail(s.isIssued);
          return;
        }
        // The list is read again when it is shown; this invoice's reads stay stopped.
        await refresh();
        // Said on the list, where the page goes.
        router.push("/invoices?done=removed");
      },
      onError: () => {
        stopReads(false);
        fail(s.unknownOutcome);
        void refresh();
      },
    }),
  );
  const busy = save.isPending || issue.isPending || remove.isPending;
  const submit = () => {
    setNote(null);
    // Every field that stops the save is marked on this one press, each with its reason
    // under it, and the first takes the focus.
    const sent = [];
    const wrong: Record<string, LineField[]> = {};
    for (const line of lines) {
      const p = parsed(line);
      if (p === null) wrong[line.id] = wrongFields(line);
      else sent.push(p);
    }
    setRefused(wrong);
    setTaxRefused(taxCents === null);
    if (Object.keys(wrong).length > 0 || taxCents === null) {
      // The editor is the page's only form while the invoice is a draft.
      return focusFirstRefused(document.querySelector("main"));
    }
    save.mutate({
      invoiceId: invoice.id,
      taxCents,
      dueOn: dueOn === "" ? null : dueOn,
      lines: sent,
    });
  };

  return (
    <>
      <section ref={lineList} className={styles.section} aria-label={s.lines}>
        <h2 className="heading">{s.lines}</h2>
        {lines.length === 0 && <p className="body">{s.noLines}</p>}
        {lines.map((line, i) => {
          const p = parsed(line);
          const n = i + 1;
          const id = `line-${line.id}`;
          return (
            <div
              key={line.id}
              data-row={line.id}
              className={styles.line}
              role="group"
              aria-label={s.lineOf(n, line.description)}
            >
              <Field id={`${id}-d`} label={s.description} error={reasonOf(line.id, "d")}>
                <input
                  id={`${id}-d`}
                  className={controls.input}
                  maxLength={500}
                  value={line.description}
                  onChange={(e) => edit(line.id, { description: e.target.value })}
                />
              </Field>
              <Field id={`${id}-q`} label={s.quantity} error={reasonOf(line.id, "q")}>
                <input
                  id={`${id}-q`}
                  className={controls.input}
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(e) => edit(line.id, { quantity: e.target.value })}
                />
              </Field>
              <Field id={`${id}-u`} label={s.unit}>
                <input
                  id={`${id}-u`}
                  className={controls.input}
                  maxLength={32}
                  value={line.unit}
                  onChange={(e) => edit(line.id, { unit: e.target.value })}
                />
              </Field>
              <Field id={`${id}-p`} label={s.price} error={reasonOf(line.id, "p")}>
                <input
                  id={`${id}-p`}
                  className={controls.input}
                  inputMode="decimal"
                  value={line.price}
                  onChange={(e) => edit(line.id, { price: e.target.value })}
                />
              </Field>
              <div className={styles.lineFoot}>
                <span className="body">
                  {s.amount}:{" "}
                  {p === null
                    ? "—"
                    : f.money(amountOf(p.quantity, p.unitPriceCents), invoice.currency)}
                </span>
                <button
                  type="button"
                  className={controls.quiet}
                  onClick={() => removeLine(line.id)}
                >
                  {s.removeLine(n)}
                </button>
              </div>
            </div>
          );
        })}
        <button
          id={ADD_LINE_ID}
          type="button"
          className={controls.secondary}
          onClick={() => add({})}
        >
          {s.addLine}
        </button>
      </section>

      <section className={styles.section} aria-label={s.dueDate}>
        <Field id="invoice-due" label={s.dueDate}>
          <input
            id="invoice-due"
            className={controls.input}
            type="date"
            aria-describedby="invoice-due-hint"
            value={dueOn}
            onChange={(e) => {
              setDueOn(e.target.value);
              setDirty(true);
            }}
          />
          <p id="invoice-due-hint" className={`secondary ${controls.caption}`}>
            {s.dueDateHint}
          </p>
        </Field>
      </section>

      <section className={styles.section} aria-label={s.draw}>
        <h2 className="heading">{s.draw}</h2>
        <p className={`secondary ${styles.explain}`}>{s.drawExplain}</p>
        {offers.isPending ? (
          <LoadingRows rows={3} />
        ) : offers.data === undefined ? (
          <p className="body">{t.requestFailed}</p>
        ) : offers.data.labor.length === 0 ? (
          <p className="body">{s.nothingToDraw}</p>
        ) : (
          <ul className={styles.offers}>
            {offers.data.labor.map((l) => {
              // The line goes on the customer's invoice, which is in English whatever the
              // office's language (CLAUDE.md, rule 5).
              const label = laborLine(onInvoice.weekDay(l.workDate));
              return (
                <li key={l.workDate}>
                  <span className="body">
                    {label} · {s.hoursOf(l.quantity)}
                  </span>
                  <button
                    type="button"
                    className={controls.secondary}
                    onClick={() =>
                      add({ description: label, quantity: l.quantity, unit: "h" })
                    }
                  >
                    {s.add}
                    <span className="visually-hidden">{`: ${label}`}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={styles.section}>
        <Field id="invoice-tax" label={s.tax} error={taxRefused ? s.badTax : null}>
          <input
            id="invoice-tax"
            className={controls.input}
            inputMode="decimal"
            value={tax}
            onChange={(e) => {
              setTax(e.target.value);
              setDirty(true);
              setNote(null);
              setTaxRefused(false);
            }}
          />
        </Field>
        <Totals subtotal={subtotal} tax={taxCents ?? 0} currency={invoice.currency} />
        <div className={controls.actions}>
          <WriteButton
            type="button"
            className={controls.primary}
            pending={busy}
            onClick={submit}
          >
            {s.save}
          </WriteButton>
          {/* Beside Save, while what is on screen is not what is stored. The region is on
              the page before its words, so they are announced when they come. */}
          <span className="secondary" role="status">
            {dirty ? s.notSaved : ""}
          </span>
        </div>
        <Note text={note} tone={tone} />
      </section>

      <div className={styles.danger}>
        {dirty || invoice.lines.length === 0 ? (
          <p className="secondary">
            {invoice.lines.length === 0 && !dirty ? s.noLinesToIssue : s.unsaved}
          </p>
        ) : (
          <DestructiveAction
            label={s.issue}
            effect={s.issueEffect(f.money(invoice.totalCents, invoice.currency))}
            disabled={busy}
            onConfirm={() => issue.mutate({ invoiceId: invoice.id })}
          />
        )}
      </div>
      <div className={styles.danger}>
        <DestructiveAction
          quiet
          label={s.removeDraft}
          effect={s.removeEffect}
          disabled={busy}
          onConfirm={() => remove.mutate({ invoiceId: invoice.id })}
        />
      </div>
    </>
  );
}

// A note under one of the issued invoice's blocks: what its act came to.
type Told = { text: string; tone: "saved" | "error" } | null;

// What the customer has paid, as the office recorded it: what is owed, and every payment
// and reversal. A payment is reversed, never edited or removed. Recording one is the
// invoice's own action, in its bar (Issued, PaymentForm); what it came to is said here.
function Payments({
  invoice,
  said,
  onSaid,
}: {
  invoice: Invoice;
  said: Told;
  onSaid: (said: Told) => void;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const reverse = useMutation(
    trpc.invoice.reversePayment.mutationOptions({
      onSuccess: async (answer) => {
        onSaid(
          answer.result === "rejected"
            ? { text: s.notReversed[answer.code], tone: "error" }
            : { text: s.reversed, tone: "saved" },
        );
        await refresh();
        // The payment's row, and its Reverse with it, are gone: the focus to Payments.
        requestAnimationFrame(() => document.getElementById("invoice-payments")?.focus());
      },
      onError: () => {
        onSaid({ text: s.unknownOutcome, tone: "error" });
        void refresh();
      },
    }),
  );
  const open = invoice.state === "issued";
  return (
    <section className={styles.section} aria-label={s.payments}>
      <h2 id="invoice-payments" tabIndex={-1} className={`heading ${styles.said}`}>
        {s.payments}
      </h2>
      {open && (
        <p className="body-strong">
          {invoice.owedCents === 0
            ? s.paidInFull
            : `${s.owed}: ${f.money(invoice.owedCents, invoice.currency)}`}
          {invoice.paidCents > 0 &&
            invoice.owedCents > 0 &&
            ` · ${s.paid}: ${f.money(invoice.paidCents, invoice.currency)}`}
        </p>
      )}
      {invoice.payments.length === 0 ? (
        <p className="body">{s.noPayments}</p>
      ) : (
        <ul className={styles.offers}>
          {invoice.payments.map((p) => {
            // A reversal takes its payment's amount away again: it reads as a negative.
            const amountText = f.money(
              p.reversesPaymentId !== null ? -p.amountCents : p.amountCents,
              invoice.currency,
            );
            return (
              <li key={p.id}>
                <span className="body">
                  {s.paymentLine(
                    amountText,
                    f.weekDay(p.paidOn),
                    s.methods[p.method as keyof typeof s.methods] ?? p.method,
                  )}
                  {p.note !== null && ` · ${p.note}`}
                  {/* The pair that cancels out wears the neutral badge, each with its own
                      word; a payment that stands says who recorded it. */}
                  <span className={`secondary ${styles.payMeta}`}>
                    {p.reversesPaymentId !== null ? (
                      <StatusBadge tone="neutral" label={s.reversalMark} />
                    ) : p.reversed ? (
                      <StatusBadge tone="neutral" label={s.reversedMark} />
                    ) : (
                      s.recordedBy(p.recordedBy)
                    )}
                  </span>
                </span>
                {open && p.reversesPaymentId === null && !p.reversed && (
                  <DestructiveAction
                    quiet
                    label={s.reverseOf(amountText)}
                    effect={s.reverseEffect(amountText)}
                    disabled={reverse.isPending}
                    onConfirm={() =>
                      reverse.mutate({
                        id: uuidv7(),
                        paymentId: p.id,
                        note: null,
                      })
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Note text={said?.text ?? null} tone={said?.tone} />
    </section>
  );
}

// Record a payment, in its panel: drawn only while it is open, so every opening starts
// from what the invoice owes now and nothing typed before. `opened` is taken at the press
// (invoices-view.ts, paymentOpened): the amount owed and the browser's own day.
function PaymentForm({
  invoice,
  opened,
  onClose,
  onRecorded,
}: {
  invoice: Invoice;
  opened: { paid: string; paidOn: string };
  onClose: () => void;
  onRecorded: () => void;
}) {
  const { t, f, language } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  // One record, under one id, however many times this form is sent.
  const [id] = useState(() => uuidv7());
  const [paid, setPaid] = useState(opened.paid);
  const [paidOn, setPaidOn] = useState(opened.paidOn);
  // The method starts at the one this customer last paid with, and says so until the
  // admin chooses one.
  const [offered] = useState(() => offeredMethod(invoice.customerLastMethod));
  const [method, setMethod] = useState<PaymentMethod>(offered.method);
  const [byLast, setByLast] = useState(offered.byLast);
  const [memo, setMemo] = useState("");
  const [note, setNote] = useState<string | null>(null);
  // A refused amount, said under its field, which takes the focus.
  const [amountRefused, setAmountRefused] = useState<string | null>(null);
  const refuseAmount = (text: string) => {
    setAmountRefused(text);
    document.getElementById("pay-amount")?.focus();
  };
  const record = useMutation(
    trpc.invoice.recordPayment.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result === "rejected") {
          if (answer.code === "overpaid")
            refuseAmount(s.overpaid(f.money(invoice.owedCents, invoice.currency)));
          else setNote(t.requestFailed);
          return;
        }
        onRecorded();
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  return (
    <SidePanel title={s.recordPayment} onClose={onClose}>
      <form
        className={styles.payForm}
        aria-label={s.recordPayment}
        onSubmit={(e) => {
          e.preventDefault();
          setNote(null);
          setAmountRefused(null);
          const amountCents = cents(paid);
          if (amountCents === null || amountCents === 0) return refuseAmount(s.badAmount);
          record.mutate({
            id,
            invoiceId: invoice.id,
            amountCents,
            paidOn,
            method,
            note: memo.trim() === "" ? null : memo.trim(),
          });
        }}
      >
        <p className={`secondary ${styles.explain}`}>{s.recordExplain}</p>
        <div className={styles.payFields}>
          <Field id="pay-amount" label={s.paymentAmount} error={amountRefused}>
            <input
              id="pay-amount"
              className={controls.input}
              inputMode="decimal"
              value={paid}
              onChange={(e) => {
                setAmountRefused(null);
                setPaid(e.target.value);
              }}
            />
          </Field>
          <Field id="pay-day" label={s.paymentDay}>
            <input
              id="pay-day"
              className={controls.input}
              type="date"
              required
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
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
        <div className={controls.actions}>
          <WriteButton
            type="submit"
            className={controls.primary}
            pending={record.isPending}
          >
            {s.record}
          </WriteButton>
        </div>
        <Note text={note} tone="error" />
      </form>
    </SidePanel>
  );
}
// The invoice as a PDF, made by the server when asked and saved by the browser: the page
// the customer is sent. Offered for an issued invoice and a void one; a draft has none.
function PdfFile({ invoiceId, beside = false }: { invoiceId: string; beside?: boolean }) {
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
  const button = (
    <WriteButton
      type="button"
      className={controls.secondary}
      pending={busy}
      onClick={() => void save()}
    >
      {s.pdf}
    </WriteButton>
  );
  // Beside Send, it is one of that form's two actions; alone (a void invoice has no
  // Send), it is a section of its own.
  if (beside) {
    return (
      <>
        {button}
        <Note text={note} tone={saved ? "saved" : undefined} />
      </>
    );
  }
  return (
    <section className={styles.section} aria-label={s.pdf}>
      {button}
      <Note text={note} tone={saved ? "saved" : undefined} />
    </section>
  );
}

// Every time the page was emailed to the customer, whether it went or not. A send that
// failed is listed as failed and can be sent again; nothing is sent for a void invoice.
// Sending is the invoice's own action, in its bar (Issued, SendForm); a send that went is
// said here.
function Sends({ invoice, said }: { invoice: Invoice; said: Told }) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <section className={styles.section} aria-label={s.sendHeading}>
      <h2 id="invoice-sends" tabIndex={-1} className={`heading ${styles.said}`}>
        {s.sendHeading}
      </h2>
      {invoice.sends.length === 0 ? (
        // A void invoice can no longer be sent: "not yet" would promise what cannot come.
        <p className="secondary">{invoice.state === "void" ? s.neverSent : s.noSends}</p>
      ) : (
        <ul className={styles.sends}>
          {invoice.sends.map((x) => (
            <li key={x.id} className="body">
              {x.outcome === "sent"
                ? s.sentTo(x.recipient, x.sentBy, f.stamp(x.sentAt, zone))
                : s.failedTo(x.recipient, x.sentBy, f.stamp(x.sentAt, zone))}
            </li>
          ))}
        </ul>
      )}
      <Note text={said?.text ?? null} tone={said?.tone} />
    </section>
  );
}

// Send invoice, in its panel: the address offered is the customer's on file, and the admin
// may type another. A send that went closes the panel; one that did not is said in it, and
// can be sent again.
function SendForm({
  invoice,
  onClose,
  onSent,
}: {
  invoice: Invoice;
  onClose: () => void;
  onSent: () => void;
}) {
  const { t } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [to, setTo] = useState(invoice.customerEmail ?? "");
  const [id, setId] = useState(() => uuidv7());
  const [note, setNote] = useState<string | null>(null);
  const send = useMutation(
    trpc.invoice.send.mutationOptions({
      onSuccess: async (answer) => {
        // The next press is a new send; a retry of this one kept its id until answered.
        setId(uuidv7());
        if (
          answer.result === "sent" ||
          (answer.result === "duplicate" && answer.outcome === "sent")
        ) {
          return onSent();
        }
        setNote(
          answer.result === "failed"
            ? s.sendFailures[answer.failure]
            : answer.result === "duplicate"
              ? s.sendFailed
              : t.requestFailed,
        );
        // A send that failed is kept too: the list behind the panel shows it.
        await queryClient.invalidateQueries(trpc.invoice.pathFilter());
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  return (
    <SidePanel title={s.send} onClose={onClose}>
      <form
        className={styles.payForm}
        aria-label={s.send}
        onSubmit={(e) => {
          e.preventDefault();
          setNote(null);
          send.mutate({ id, invoiceId: invoice.id, to });
        }}
      >
        <p className={`secondary ${styles.explain}`}>{s.sendExplain}</p>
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
        <div className={controls.actions}>
          <WriteButton
            type="submit"
            className={controls.primary}
            pending={send.isPending}
          >
            {s.send}
          </WriteButton>
        </div>
        <Note text={note} tone="error" />
      </form>
    </SidePanel>
  );
}

function Issued({ invoice }: { invoice: Invoice }) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [note, setNote] = useState<string | null>(null);
  const say = useContext(Said);
  // The panel one of the bar's actions opened. A payment's carries what it opens with.
  const [panel, setPanel] = useState<
    null | { kind: "send" } | { kind: "pay"; opened: { paid: string; paidOn: string } }
  >(null);
  const [paySaid, setPaySaid] = useState<Told>(null);
  const [sendSaid, setSendSaid] = useState<Told>(null);
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const voidIt = useMutation(
    trpc.invoice.void.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") {
          setNote(answer.code === "has_payments" ? s.hasPayments : t.requestFailed);
          return;
        }
        say(s.voided);
        await refresh();
      },
      onError: () => {
        setNote(s.unknownOutcome);
        void refresh();
      },
    }),
  );
  const issued = invoice.state === "issued";
  // The invoice's next step is its bar's main button; the others stand beside it in the
  // same order whatever the step, so each is where it was the last time.
  const next = mainAction({
    status: invoice.status,
    sent: invoice.sends.some((x) => x.outcome === "sent"),
  });
  const look = (action: "send" | "record") =>
    next === action ? controls.primary : controls.secondary;
  return (
    <>
      {issued && (
        <div className={controls.actions}>
          {invoice.owedCents > 0 && (
            <button
              type="button"
              className={look("record")}
              onClick={() => {
                setPaySaid(null);
                setPanel({
                  kind: "pay",
                  opened: paymentOpened(invoice.owedCents, new Date()),
                });
              }}
            >
              {s.recordPayment}
            </button>
          )}
          <button
            type="button"
            className={look("send")}
            onClick={() => {
              setSendSaid(null);
              setPanel({ kind: "send" });
            }}
          >
            {s.send}
          </button>
          <PdfFile invoiceId={invoice.id} beside />
        </div>
      )}
      {panel?.kind === "pay" && (
        <PaymentForm
          invoice={invoice}
          opened={panel.opened}
          onClose={() => setPanel(null)}
          onRecorded={() => {
            // Recorded: the panel closes and it is said under Payments, whose heading takes
            // the focus. A payment in full takes the button away, so it cannot go back there.
            setPanel(null);
            setPaySaid({ text: s.recorded, tone: "saved" });
            void refresh().then(() =>
              requestAnimationFrame(() =>
                document.getElementById("invoice-payments")?.focus(),
              ),
            );
          }}
        />
      )}
      {panel?.kind === "send" && (
        <SendForm
          invoice={invoice}
          onClose={() => setPanel(null)}
          onSent={() => {
            setPanel(null);
            setSendSaid({ text: s.sendSent, tone: "saved" });
            void refresh().then(() =>
              requestAnimationFrame(() =>
                document.getElementById("invoice-sends")?.focus(),
              ),
            );
          }}
        />
      )}
      <section className={styles.section} aria-label={s.lines}>
        <h2 className="heading">{s.lines}</h2>
        {/* The office's one table: a stacked row names each figure at 390. */}
        <DataTable
          caption={s.lines}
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
              cell: (l) => f.money(l.unitPriceCents, invoice.currency),
            },
            {
              key: "amount",
              header: s.amount,
              number: true,
              cell: (l) => f.money(l.amountCents, invoice.currency),
            },
          ]}
        />
        <Totals
          subtotal={invoice.subtotalCents}
          tax={invoice.taxCents}
          currency={invoice.currency}
        />
      </section>
      <Payments invoice={invoice} said={paySaid} onSaid={setPaySaid} />
      {!issued && <PdfFile invoiceId={invoice.id} />}
      <Sends invoice={invoice} said={sendSaid} />
      {issued && invoice.number !== null && (
        <div className={styles.danger}>
          {/* While a payment stands the invoice cannot be voided: that is said here, in
              place of a question whose answer would be refused. It is read from the
              invoice, so it goes when the payment is reversed. */}
          {invoice.paidCents > 0 ? (
            <p className="secondary">{s.hasPayments}</p>
          ) : (
            <>
              <DestructiveAction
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
      )}
    </>
  );
}
export function InvoiceScreen({
  invoiceId,
  signInHref,
}: {
  invoiceId: string;
  signInHref: string;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const [said, setSaid] = useState<string | null>(null);
  // Once an act changes the page into another view (issued, voided), the control that did
  // it is gone: the focus goes to what it says, under the title, and the page scrolls to it.
  const saidAt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said !== null) saidAt.current?.focus();
  }, [said]);
  const trpc = useTRPC();
  const [deleting, setDeleting] = useState(false);
  const read = useQuery(
    trpc.invoice.read.queryOptions({ invoiceId }, { enabled: !deleting }),
  );
  const back = (
    <p className={styles.back}>
      <Link href="/invoices">{s.back}</Link>
    </p>
  );
  if (read.isPending) {
    return (
      <>
        {back}
        <LoadingRows rows={6} />
      </>
    );
  }
  if (blocking([read]) !== undefined || read.data === undefined) {
    return (
      <>
        {back}
        {codeOf(read.error) === "FORBIDDEN" ? (
          <EmptyState text={s.gone} />
        ) : (
          <Failure
            error={read.error}
            signInHref={signInHref}
            onRetry={() => void read.refetch()}
          />
        )}
      </>
    );
  }
  const invoice = read.data;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <Said.Provider value={setSaid}>
      <title>{`${
        invoice.number === null
          ? s.draftOf(invoice.job.name)
          : s.invoiceNo(invoice.number)
      } · ${t.nav.invoices} · TRADER`}</title>
      <PageHeader
        above={back}
        title={
          invoice.number === null
            ? s.draftOf(invoice.job.name)
            : s.invoiceNo(invoice.number)
        }
        // The band's fact once it is issued: what the customer still owes.
        fact={
          invoice.state === "issued"
            ? { label: s.owed, value: f.money(invoice.owedCents, invoice.currency) }
            : undefined
        }
        // On the band, as a job's page has them: its status after its title, and whose
        // it is, which job and when it is due under it.
        badge={
          <StatusBadge
            tone={STATUS_TONES[invoice.status]}
            label={s.status[invoice.status]}
          />
        }
        lead={
          <>
            {/* Each "·" held to what it follows, so no line starts with one. */}
            {`${invoice.customer.name}${HELD}·`}{" "}
            <Link className={controls.linkTarget} href={`/jobs/${invoice.job.id}`}>
              {invoice.job.name}
            </Link>
            {invoice.dueOn !== null && (
              <>
                {`${HELD}· `}
                {/* "Due" kept with its date. */}
                <span className={styles.whole}>{s.dueOn(f.day(invoice.dueOn))}</span>
              </>
            )}
          </>
        }
      />
      <RefreshFailed reads={[read]} />
      {invoice.issuedAt !== null && invoice.issuedBy !== null && (
        <p className={`secondary ${styles.meta}`}>
          {s.issuedBy(invoice.issuedBy, f.stamp(invoice.issuedAt, zone))}
        </p>
      )}
      {invoice.voidedAt !== null && invoice.voidedBy !== null && (
        <p className={`secondary ${styles.meta}`}>
          {s.voidedBy(invoice.voidedBy, f.stamp(invoice.voidedAt, zone))}
        </p>
      )}
      <div ref={saidAt} tabIndex={-1} className={styles.said}>
        <Note text={said} tone="saved" />
      </div>
      {/* Every block of the invoice at one width. */}
      <div className={styles.body}>
        {/* Where it stands, as a job's page says its own: a void invoice has left the
            row, and its badge says so. */}
        {invoice.state !== "void" && (
          <Steps
            label={s.statusHeader}
            notYet={t.jobPage.notYet}
            steps={[
              { key: "draft", label: s.status.draft, reached: true },
              { key: "issued", label: s.status.issued, reached: invoice.number !== null },
              { key: "paid", label: s.status.paid, reached: invoice.status === "paid" },
            ]}
          />
        )}
        {invoice.state === "draft" ? (
          // What is typed stays the editor's own until it is saved: a refetch after a save
          // must not start it afresh and drop the note that said so.
          <DraftEditor
            key={invoice.id}
            invoice={invoice}
            deleting={deleting}
            stopReads={setDeleting}
          />
        ) : (
          <Issued invoice={invoice} />
        )}
      </div>
    </Said.Provider>
  );
}
