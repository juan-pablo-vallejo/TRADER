"use client";

// One invoice. A draft: its lines as rows of fields (description, quantity, unit and the
// price the admin types) with the job's hours by day beside them, the tax, and the totals
// as they would be saved. A day's hours can be copied into a new line's quantity; its price
// field arrives empty, and no price is ever suggested. A day billed already says where, and
// can still be copied.
// Issuing asks first and says what it does; an issued invoice shows no field at all, and the
// one thing left to do with it is to void it. The amounts on screen are worked out as the
// server works them out (api invoices/lines.ts) and stored by the server alone.
import type { AppRouter } from "@trader/api";
import {
  dayIn,
  mainAction,
  offeredMethod,
  PAYMENT_METHODS,
  type PaymentMethod,
} from "@trader/api/contract";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import { uuidv7 } from "../../../uuidv7";
import controls from "../../../controls.module.css";
import { LoadingRows } from "../../../loading-rows";
import { blocking, codeOf, EmptyState, Failure, RefreshFailed } from "../../../failure";
import { Field, focusFirstRefused } from "../../../field";
import { cents, formatters } from "../../../format";
import { Note } from "../../../note";
import { PageHeader } from "../../../page-header";
import { DestructiveAction } from "../../../row-editor";
import { useStrings } from "../../../i18n";
import { en } from "../../../i18n/en";
import { DataTable } from "../../../data-table";
import { SidePanel } from "../../../side-panel";
import { StatusBadge } from "../../../status-badge";
import { INVOICE_LOOK } from "../../../status-look";
import { Steps } from "../../../steps";
import { useTRPC } from "../../../trpc";
import { useFreshRows } from "../../../use-fresh-rows";
import { browserNavigation, guardLeaving, guardTraversal } from "../../../leave-guard";
import { useCompanyZone } from "../../../use-company-zone";
import {
  behind,
  billedOn,
  draftMain,
  draftOf,
  maybeStored,
  newWrite,
  nothingTaken,
  memoOf,
  type PanelWrite,
  type PaymentHeld,
  type PaymentTyped,
  sameAddress,
  samePayment,
  seenOf,
  paidAhead,
  paymentOpened,
  reopened,
  sending,
  settled,
  taken,
  takesStored,
  unanswered,
  type DraftLine,
} from "../invoices-view";
import styles from "../invoices.module.css";
import { WriteButton } from "../../../write-button";

type Invoice = inferRouterOutputs<AppRouter>["invoice"]["read"];

const QUANTITY = /^\d{1,9}(\.\d{1,3})?$/;

// Every field of a line that stops it being saved, in the line's own order: what Save
// marks, focuses and names under the line.
type LineField = "d" | "q" | "p";
function wrongFields(line: DraftLine): LineField[] {
  const quantity = line.quantity.trim();
  return [
    ...(line.description.trim() === "" ? (["d"] as const) : []),
    ...(!QUANTITY.test(quantity) || Number(quantity) === 0 ? (["q"] as const) : []),
    ...(cents(line.price) === null ? (["p"] as const) : []),
  ];
}

// A typed line as the API takes it, or null while it is not one yet.
function parsed(line: DraftLine) {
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
    workDate: line.workDate,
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

// An invoice's own words, English whatever the office's language, as the customer reads
// them: a line of hours copied in, and the day it names.
const onInvoice = formatters("en", en);
const laborLine = (day: string) => `Labor, ${day}`;
// Add a line: where the focus goes when the last line is removed.
const ADD_LINE_ID = "invoice-add-line";
// A no-break space: holds a "·" to the words before it on the band.
const HELD = String.fromCharCode(0xa0);
// What the page says once an act changed it into another view (issued, voided): said under
// its title, where the view that did it no longer stands.
const Said = createContext<(text: string) => void>(() => {});

function DraftEditor({
  invoice,
  signInHref,
  deleting,
  stopReads,
}: {
  invoice: Invoice;
  signInHref: string;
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
  const stored = draftOf(invoice);
  const [lines, setLines] = useState(stored.lines);
  const [tax, setTax] = useState(stored.tax);
  const [dueOn, setDueOn] = useState(stored.dueOn);
  // Whether something on screen is not stored: an issue freezes what is stored.
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const say = useContext(Said);

  const [tone, setTone] = useState<"saved" | "error">("error");
  const offers = useQuery(
    trpc.invoice.suggest.queryOptions({ invoiceId: invoice.id }, { enabled: !deleting }),
  );

  const change = (next: DraftLine[]) => {
    setLines(next);
    setDirty(true);
    setNote(null);
  };
  // The fields Save refused, by line, and the tax: each marked, with its reason under it,
  // until that line (or the tax) is edited again.
  const [refused, setRefused] = useState<Record<string, LineField[]>>({});
  const [taxRefused, setTaxRefused] = useState(false);
  // The drafts that may be stored, as far as this page knows: the one it took or saved last,
  // then each one it sent since whose answer never came. Save and Issue name them, and the
  // server lets neither go over any other.
  const [known, setKnown] = useState(() => [seenOf(invoice)]);
  // Whether the last save was refused because another draft is stored by now: said, with the
  // way to load that one, while more is typed too.
  const [stale, setStale] = useState(false);
  const takeStored = () => {
    setLines(stored.lines);
    setTax(stored.tax);
    setDueOn(stored.dueOn);
    setRefused({});
    setTaxRefused(false);
    setKnown([seenOf(invoice)]);
    setStale(false);
  };
  // The draft stored again meanwhile, on another screen or by another admin, takes the
  // editor's place, so what is on screen is what Issue is asked about. Never over an unsaved
  // edit: that one stays, and a save of it is refused until the stored draft is loaded.
  const storedKey = JSON.stringify(stored);
  const [seen, setSeen] = useState(storedKey);
  if (storedKey !== seen) {
    setSeen(storedKey);
    if (takesStored(seen, storedKey, dirty)) takeStored();
  }
  const edit = (id: string, patch: Partial<DraftLine>) => {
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
  const add = (line: Partial<DraftLine>) => {
    const id = uuidv7();
    change([
      ...lines,
      {
        id,
        description: "",
        quantity: "",
        unit: "",
        price: "",
        workDate: null,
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

  // The stored draft in place of what was typed, asked for once a save was refused.
  const loadStored = () => {
    takeStored();
    setDirty(false);
    setNote(null);
    focusLine(stored.lines[0]?.id);
  };

  // A line that arrives fades in, the person's own or one stored elsewhere meanwhile: no
  // write of this screen's need be behind it.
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
    // The command menu leaves in code, with no link, and the browser's Back and Forward
    // with neither: both ask the same question here.
    const lift = guardLeaving(() => window.confirm(leaveQuestion));
    const liftBack = guardTraversal(browserNavigation(), () => window.location.href);
    return () => {
      window.removeEventListener("beforeunload", ask);
      document.removeEventListener("click", askLink, true);
      liftBack();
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
      onSuccess: async (answer, asked, context) => {
        if (answer.result === "rejected") {
          if (answer.code === "stale") {
            // The stored draft came with the refusal, so it is here to load, and shown at
            // once when nothing is unsaved, though no read of it follows. An answer that
            // comes once its person has signed out finds none here, and puts none back.
            queryClient.setQueryData(
              trpc.invoice.read.queryKey({ invoiceId: invoice.id }),
              (shown) => shown && answer.stored,
            );
            setStale(true);
            fail(s.changedNotSaved);
          } else {
            fail(answer.code === "too_large" ? s.tooLarge : s.isIssued);
          }
          await refresh();
          return;
        }
        setKnown([seenOf(asked)]);
        if (context?.sent === key) {
          setDirty(false);
          setTone("saved");
          setNote(s.saved);
        }
        await refresh();
      },
      onError: (error, asked) => {
        if (!nothingTaken(codeOf(error))) {
          setKnown((drafts) => maybeStored(drafts, seenOf(asked)));
        }
        fail(s.unknownOutcome);
        void refresh();
      },
    }),
  );
  const issue = useMutation(
    trpc.invoice.issue.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") {
          fail(
            answer.code === "no_lines"
              ? s.noLinesToIssue
              : answer.code === "changed"
                ? s.changedMeanwhile
                : s.noSeries,
          );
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
  const main = draftMain({ dirty, storedLines: invoice.lines.length });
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
    setStale(false);
    save.mutate({
      invoiceId: invoice.id,
      taxCents,
      dueOn: dueOn === "" ? null : dueOn,
      lines: sent,
      seen: known,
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
          <Failure
            error={offers.error}
            signInHref={signInHref}
            onRetry={() => void offers.refetch()}
          />
        ) : offers.data.labor.length === 0 ? (
          <p className="body">{s.nothingToDraw}</p>
        ) : (
          <ul className={styles.offers}>
            {offers.data.labor.map((l) => {
              // The line goes on the customer's invoice, which is in English whatever the
              // office's language (CLAUDE.md, rule 5).
              const label = laborLine(onInvoice.weekDay(l.workDate));
              const places = billedOn(l, lines, s);
              const marks = `marks-${l.workDate}`;
              return (
                <li key={l.workDate}>
                  <span className="body">
                    {label}
                    {l.hundredths > 0 && ` · ${s.hoursOf(l.quantity)}`}
                    <span id={marks}>
                      {places.length > 0 && (
                        <span className={styles.under}>
                          <span className={styles.marks}>
                            {places.map((place) => (
                              <StatusBadge key={place} tone="neutral" label={place} />
                            ))}
                          </span>
                        </span>
                      )}
                      {l.onTheClock > 0 && (
                        <span className={`secondary ${styles.under}`}>
                          {s.stillOnTheClock(l.onTheClock)}
                        </span>
                      )}
                    </span>
                  </span>
                  {/* Nothing to copy from a day whose only time is still running. */}
                  {l.hundredths > 0 && (
                    <button
                      type="button"
                      className={`${controls.secondary} ${styles.whole}`}
                      aria-describedby={marks}
                      onClick={() =>
                        add({
                          // As a typed line is stored: with plain spaces.
                          description: label.replaceAll(HELD, " "),
                          quantity: l.quantity,
                          unit: "h",
                          workDate: l.workDate,
                        })
                      }
                    >
                      {s.add}
                      <span className="visually-hidden">{`: ${label}`}</span>
                    </button>
                  )}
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
            className={main === "save" ? controls.primary : controls.secondary}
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
        <Note text={note ?? (stale ? s.changedNotSaved : null)} tone={tone} />
        {stale && (
          <DestructiveAction
            label={s.loadSaved}
            effect={s.loadSavedEffect}
            disabled={busy}
            onConfirm={loadStored}
          />
        )}
      </section>

      <div className={styles.danger}>
        {main === "save" ? (
          <p className="secondary">{dirty ? s.unsaved : s.noLinesToIssue}</p>
        ) : (
          <DestructiveAction
            main
            label={s.issue}
            effect={s.issueEffect(f.money(invoice.totalCents, invoice.currency))}
            disabled={busy}
            onConfirm={() =>
              issue.mutate({
                invoiceId: invoice.id,
                totalCents: invoice.totalCents,
                seen: known,
              })
            }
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
const refusalOf = (told: Told): string | null =>
  told?.tone === "error" ? told.text : null;
// Those blocks' headings, where the focus goes once an act is over: named by the invoice,
// since an answer can come once another one is on screen.
const paymentsOf = (invoiceId: string) => `payments-${invoiceId}`;
const sendsOf = (invoiceId: string) => `sends-${invoiceId}`;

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
        requestAnimationFrame(() =>
          document.getElementById(paymentsOf(invoice.id))?.focus(),
        );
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
      <h2 id={paymentsOf(invoice.id)} tabIndex={-1} className={`heading ${styles.said}`}>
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
                  <span className={`secondary ${styles.under}`}>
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

// What a panel and the invoice behind it (Issued) hold together: the write under way, and
// what the panel tells the page.
type WritePanel<Form> = {
  invoice: Invoice;
  write: PanelWrite<Form>;
  // Said of the act since the panel opened: a refusal of a try sent from a panel closed
  // before it came. The page says it too, but behind this one.
  told: Told;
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
};

// A payment or an email, and what it came to, as the page holds them: among the answers the
// browser keeps (query-client.ts), by their invoice and for as long as its own. The page
// left and opened again finds the act where it was, and signing out empties it with the
// rest. An answer can come long after its panel, or its page, was closed, and another act
// may be under way by then: `on` and `is` belong to the act of the render that made them,
// and do nothing to a later one, nor to one that is over.
type Act<Form> = { write: PanelWrite<Form>; told: Told };
function useAct<Form>(kind: "pay" | "send", invoiceId: string) {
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
// is still unanswered: then it opens as that one was sent. `opened` is taken at the press
// (invoices-view.ts, paymentOpened): the amount owed and today.
function PaymentForm({
  invoice,
  opened,
  write,
  told,
  onWrite,
  readAgain,
  onClose,
  onEnd,
  onSaid,
}: WritePanel<PaymentTyped> & { opened: { paid: string; paidOn: string } }) {
  const { t, f, language } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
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
  const [note, setNote] = useState(write.lost ? s.unknownOutcome : null);
  const zone = useCompanyZone();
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
          return refuse(t.requestFailed);
        }
        onWrite(unanswered);
        setNote(s.unknownOutcome);
        const now = await readAgain();
        const held = now?.payments.find((p) => p.id === write.id);
        if (held !== undefined) recorded(held);
      },
    }),
  );
  return (
    <SidePanel title={s.recordPayment} onClose={onClose}>
      <form
        className={styles.payForm}
        aria-label={s.recordPayment}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setNote(null);
          onSaid(null);
          const amountCents = cents(paid);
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
        <div className={controls.actions}>
          <WriteButton
            type="submit"
            className={controls.primary}
            pending={record.isPending}
          >
            {s.record}
          </WriteButton>
        </div>
        <Note text={note ?? refusalOf(told)} tone="error" />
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
  const zone = useCompanyZone();
  return (
    <section className={styles.section} aria-label={s.sendHeading}>
      <h2 id={sendsOf(invoice.id)} tabIndex={-1} className={`heading ${styles.said}`}>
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
// can be sent again. One whose answer was lost opens as it was sent.
function SendForm({
  invoice,
  write,
  told,
  onWrite,
  readAgain,
  onClose,
  onEnd,
  onSaid,
}: WritePanel<string>) {
  const { t } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const [to, setTo] = useState(write.sent ?? invoice.customerEmail ?? "");
  const [note, setNote] = useState(write.lost ? s.unknownOutcome : null);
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
          return refuse(t.requestFailed);
        }
        onWrite(unanswered);
        setNote(s.unknownOutcome);
        const kept = (await readAgain())?.sends.find((x) => x.id === write.id);
        if (kept?.outcome === "sent") return sent(kept.recipient);
        if (kept !== undefined) {
          refuse(s.sendFailed);
          onWrite(() => newWrite(uuidv7()));
        }
      },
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
          onSaid(null);
          onWrite((w) => sending(w, to));
          send.mutate({ id: write.id, invoiceId: invoice.id, to });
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
        <Note text={note ?? refusalOf(told)} tone="error" />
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
  const zone = useCompanyZone();
  // The payment and the email each panel is on, kept outside it so that closing it before an
  // answer came, or with none, does not forget what was sent.
  const pay = useAct<PaymentTyped>("pay", invoice.id);
  const send = useAct<string>("send", invoice.id);
  const paid = invoice.payments.map((p) => p.id);
  const mailed = invoice.sends.map((x) => x.id);
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const readAgain = async (): Promise<Invoice | undefined> => {
    await refresh();
    const key = trpc.invoice.read.queryKey({ invoiceId: invoice.id });
    // A read that failed keeps what it last had, which says nothing about now.
    return queryClient.getQueryState(key)?.status === "success"
      ? queryClient.getQueryData(key)
      : undefined;
  };
  // One whose answer was lost and that the invoice does not list is said under its block
  // too, for a panel closed since.
  const lostSaid = (write: PanelWrite<unknown>, listed: readonly string[]): Told =>
    write.lost && !listed.includes(write.id)
      ? { text: s.unknownOutcome, tone: "error" }
      : null;
  // An act is over: its panel closes, on this page or the one opened since, and what it came
  // to is said under its own block, whose heading takes the focus. A payment in full takes
  // the button away, so the focus cannot go back there. The answer to an act that is over
  // already only has the invoice read again.
  const end =
    <Form,>(act: ReturnType<typeof useAct<Form>>, heading: string) =>
    (told: Told, holds?: (sent: Form) => boolean) => {
      const read = refresh();
      if (!act.is()) return;
      const last = act.sent();
      const stands = last === null || holds === undefined || holds(last);
      act.on(taken);
      act.say(stands ? told : { text: s.firstTryStands, tone: "error" });
      void read.then(() =>
        requestAnimationFrame(() => document.getElementById(heading)?.focus()),
      );
    };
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
          {/* Busy from an act that went until the invoice is read again: what is owed on
              screen is as it was before. */}
          {invoice.owedCents > 0 && (
            <WriteButton
              type="button"
              className={look("record")}
              pending={behind(pay.write, paid)}
              onClick={() => {
                pay.begin(paid);
                setPanel({
                  kind: "pay",
                  opened: paymentOpened(invoice.owedCents, new Date(), zone),
                });
              }}
            >
              {s.recordPayment}
            </WriteButton>
          )}
          <WriteButton
            type="button"
            className={look("send")}
            pending={behind(send.write, mailed)}
            onClick={() => {
              send.begin(mailed);
              setPanel({ kind: "send" });
            }}
          >
            {s.send}
          </WriteButton>
          <PdfFile invoiceId={invoice.id} beside />
        </div>
      )}
      {panel?.kind === "pay" && !pay.write.taken && (
        <PaymentForm
          invoice={invoice}
          opened={panel.opened}
          write={pay.write}
          told={pay.told}
          onWrite={pay.on}
          readAgain={readAgain}
          onClose={() => setPanel(null)}
          onEnd={end(pay, paymentsOf(invoice.id))}
          onSaid={(told) => pay.is() && pay.say(told)}
        />
      )}
      {panel?.kind === "send" && !send.write.taken && (
        <SendForm
          invoice={invoice}
          write={send.write}
          told={send.told}
          onWrite={send.on}
          readAgain={readAgain}
          onClose={() => setPanel(null)}
          onEnd={end(send, sendsOf(invoice.id))}
          onSaid={(told) => send.is() && send.say(told)}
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
      <Payments
        invoice={invoice}
        said={pay.told ?? lostSaid(pay.write, paid)}
        onSaid={pay.say}
      />
      {!issued && <PdfFile invoiceId={invoice.id} />}
      <Sends invoice={invoice} said={send.told ?? lostSaid(send.write, mailed)} />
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
  const zone = useCompanyZone();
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
        <PageHeader above={back} />
        <LoadingRows rows={6} />
      </>
    );
  }
  if (blocking([read]) !== undefined || read.data === undefined) {
    return (
      <>
        <PageHeader above={back} />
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
            {...INVOICE_LOOK[invoice.status]}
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
        beneath={
          <>
            {invoice.issuedAt !== null && invoice.issuedBy !== null && (
              <p>{s.issuedBy(invoice.issuedBy, f.stamp(invoice.issuedAt, zone))}</p>
            )}
            {invoice.voidedAt !== null && invoice.voidedBy !== null && (
              <p>{s.voidedBy(invoice.voidedBy, f.stamp(invoice.voidedAt, zone))}</p>
            )}
          </>
        }
      />
      <RefreshFailed reads={[read]} />
      <div ref={saidAt} tabIndex={-1} className={styles.said}>
        <Note text={said} tone="saved" />
      </div>
      {/* Every block of the invoice at one width. */}
      <div className={styles.body}>
        {/* Where it stands, as a job's page says its own: a void invoice has left the
            row, and the word after its title says so. */}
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
            signInHref={signInHref}
            deleting={deleting}
            stopReads={setDeleting}
          />
        ) : (
          <Issued key={invoice.id} invoice={invoice} />
        )}
      </div>
    </Said.Provider>
  );
}
