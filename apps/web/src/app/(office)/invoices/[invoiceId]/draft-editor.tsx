"use client";

// A draft: the page as the customer will read it, with fields in it: the day it is due, its
// lines (description, quantity, unit and the price the admin types) and the tax. Beside it,
// what it comes to with Issue and Save, and the job's hours by day (job-hours.tsx). Enter in a
// field saves and never issues; issuing asks first and says what it does. In a narrow window
// that total, what is said of the draft and the two buttons are the bar at its foot
// (foot-bar.tsx). The amounts on screen are worked out as the server works them out (api
// invoices/lines.ts) and stored by the server alone.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useContext, useId, useRef, useState } from "react";

import controls from "../../../controls.module.css";
import { codeOf } from "../../../failure";
import { Field, focusFirstRefused } from "../../../field";
import { FootBar } from "../../../foot-bar";
import { cents } from "../../../format";
import { useStrings } from "../../../i18n";
import type { SayNo } from "../../../late-words";
import { Note } from "../../../note";
import { DestructiveAction } from "../../../row-editor";
import { ToneIcon } from "../../../status-badge";
import { useTRPC } from "../../../trpc";
import { useFreshRows } from "../../../use-fresh-rows";
import { useOnScreen } from "../../../use-on-screen";
import { useTypedEarly } from "../../../use-typed-early";
import { useUnsaved } from "../../../use-unsaved";
import { useNarrow } from "../../../use-wide";
import { uuidv7 } from "../../../uuidv7";
import { WriteButton } from "../../../write-button";
import {
  draftMain,
  draftOf,
  maybeStored,
  nothingTaken,
  seenOf,
  takesStored,
  type DraftLine,
} from "../invoices-view";
import styles from "./invoice.module.css";
import { JobHours } from "./job-hours";
import { PageHead, PageParts, Totals } from "./page-parts";
import type { Invoice } from "./panels";
import { useLostAct } from "./read-again";
import { Said } from "./said";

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

// Add a line: where the focus goes when the last line is removed.
const ADD_LINE_ID = "invoice-add-line";

export function DraftEditor({
  invoice,
  deleting,
  stopReads,
  sayNo,
}: {
  invoice: Invoice;
  // Whether its deletion is sent: the invoice's reads stop then, so the page never asks
  // again for an invoice the server is deleting or has deleted. A refusal starts them again.
  deleting: boolean;
  stopReads: (stop: boolean) => void;
  sayNo: SayNo;
}) {
  const { t, f } = useStrings();
  const s = t.invoices;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const formId = useId();
  const refresh = () => queryClient.invalidateQueries(trpc.invoice.pathFilter());
  const lost = useLostAct(invoice.id);
  const onScreen = useOnScreen();
  const stored = draftOf(invoice);
  const [lines, setLines] = useState(stored.lines);
  const [tax, setTax] = useState(stored.tax);
  const [dueOn, setDueOn] = useState(stored.dueOn);
  // Whether something on screen is not stored: an issue freezes what is stored.
  const [dirty, setDirty] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const say = useContext(Said);

  const [tone, setTone] = useState<"saved" | "error">("error");
  // Why it was not deleted, said by the button that asked.
  const [removeNote, setRemoveNote] = useState<string | null>(null);
  // Whether every day of the job's hours is shown.
  const [allDays, setAllDays] = useState(false);
  const narrow = useNarrow();
  // Who it is from and who it is to, as they are now: they are kept with the invoice, and
  // printed, as they stand when it is issued.
  const company = useQuery(trpc.company.get.queryOptions()).data;
  const customers = useQuery(trpc.customer.list.queryOptions()).data;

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
  const fields = [
    "invoice-due",
    "invoice-tax",
    ...lines.flatMap((l) => ["d", "q", "u", "p"].map((part) => `line-${l.id}-${part}`)),
  ];
  useTypedEarly(Object.fromEntries(fields.map((id) => [id, id])), (typed) => {
    setDueOn(typed["invoice-due"] ?? dueOn);
    setTax(typed["invoice-tax"] ?? tax);
    change(
      lines.map((l) => ({
        ...l,
        description: typed[`line-${l.id}-d`] ?? l.description,
        quantity: typed[`line-${l.id}-q`] ?? l.quantity,
        unit: typed[`line-${l.id}-u`] ?? l.unit,
        price: typed[`line-${l.id}-p`] ?? l.price,
      })),
    );
  });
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
  // Leaving with lines not saved asks first.
  useUnsaved(dirty, s.leaveUnsaved);
  const subtotal = lines.reduce((n, l) => {
    const p = parsed(l);
    return p === null ? n : n + amountOf(p.quantity, p.unitPriceCents);
  }, 0);
  const refuse = (why: string, here: (text: string) => void) =>
    sayNo(s.draftOf(invoice.job.name), why, here);
  const fail = (why: string) =>
    refuse(why, (text) => {
      setTone("error");
      setNote(text);
    });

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
      onError: async (error, asked) => {
        if (!nothingTaken(codeOf(error))) {
          setKnown((drafts) => maybeStored(drafts, seenOf(asked)));
        }
        fail(await lost(error));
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
      onError: async (error) => fail(await lost(error)),
    }),
  );
  const remove = useMutation(
    trpc.invoice.remove.mutationOptions({
      onMutate: () => stopReads(true),
      onSuccess: async (answer) => {
        if (answer.result === "rejected") {
          stopReads(false);
          refuse(s.isIssued, setRemoveNote);
          return;
        }
        // The list is read again when it is shown; this invoice's reads stay stopped.
        await refresh();
        // Said on the list, where the page goes, unless it has been left by then.
        if (onScreen()) router.push("/invoices?done=removed");
      },
      onError: async (error) => {
        stopReads(false);
        refuse(await lost(error), setRemoveNote);
      },
    }),
  );
  const busy = save.isPending || issue.isPending || remove.isPending;
  // With nothing unsaved the lines on screen are the stored ones, before the next read too.
  const main = draftMain({ dirty, storedLines: lines.length });
  const submit = (form: HTMLFormElement) => {
    if (busy) return;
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
    if (Object.keys(wrong).length > 0 || taxCents === null)
      return focusFirstRefused(form);
    setStale(false);
    save.mutate({
      invoiceId: invoice.id,
      taxCents,
      dueOn: dueOn === "" ? null : dueOn,
      lines: sent,
      seen: known,
    });
  };

  const money = (amount: number) => f.money(amount, invoice.currency);
  const total = money(subtotal + (taxCents ?? 0));
  const without = [
    company?.address === null,
    company?.phone === null,
    company?.email === null,
  ] as const;

  // Each has two places. In a narrow window the job's hours stand under the lines made from
  // them, and the day it is due under the tax.
  const jobHours = (
    <JobHours
      invoiceId={invoice.id}
      lines={lines}
      deleting={deleting}
      all={allDays}
      onAll={() => setAllDays(true)}
      onAdd={add}
    />
  );
  const due = (
    <Field
      id="invoice-due"
      label={s.due}
      hint={dueOn === "" ? s.page.dueEmpty : undefined}
    >
      <input
        id="invoice-due"
        className={controls.input}
        type="date"
        value={dueOn}
        onChange={(e) => {
          setDueOn(e.target.value);
          setDirty(true);
          setNote(null);
        }}
      />
    </Field>
  );
  return (
    <>
      <form
        id={formId}
        className={`${styles.sheet} ${styles.page}`}
        aria-label={s.status.draft}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit(e.currentTarget);
        }}
      >
        <PageParts
          count={lines.length}
          head={
            <PageHead
              title={s.page.draft}
              under={s.page.noNumber}
              from={{
                name: company?.name,
                address: company?.address,
                reach: [company?.phone, company?.email],
              }}
              lacks={
                without.includes(true) && (
                  <p className={`secondary ${styles.lacks}`}>
                    <ToneIcon tone="attention" />
                    <span>
                      {t.settings.missing(...without)}{" "}
                      <Link href="/settings">{s.page.addThem}</Link>
                    </span>
                  </p>
                )
              }
              billTo={{
                name: invoice.customer.name,
                address: customers?.find((c) => c.id === invoice.customer.id)?.address,
              }}
              job={invoice.job.name}
              due={narrow ? null : due}
            />
          }
          lines={
            <section ref={lineList} aria-label={s.lines}>
              {lines.length === 0 ? (
                <p className="body">{s.noLines}</p>
              ) : (
                <div className={styles.table}>
                  {/* The columns' names are the fields' labels, which a screen reader hears at
                  each field. */}
                  <div className={`label ${styles.names}`} aria-hidden="true">
                    <span>{s.description}</span>
                    <span>{s.quantity}</span>
                    <span>{s.unit}</span>
                    <span>{s.price}</span>
                    <span>{s.amount}</span>
                  </div>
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
                        <Field
                          id={`${id}-d`}
                          className={styles.what}
                          label={s.description}
                          error={reasonOf(line.id, "d")}
                        >
                          <input
                            id={`${id}-d`}
                            className={controls.input}
                            maxLength={500}
                            value={line.description}
                            onChange={(e) =>
                              edit(line.id, { description: e.target.value })
                            }
                          />
                        </Field>
                        <Field
                          id={`${id}-q`}
                          className={styles.quantity}
                          label={s.quantity}
                          error={reasonOf(line.id, "q")}
                        >
                          <input
                            id={`${id}-q`}
                            className={`${controls.input} ${styles.money}`}
                            inputMode="decimal"
                            value={line.quantity}
                            onChange={(e) => edit(line.id, { quantity: e.target.value })}
                          />
                        </Field>
                        <Field id={`${id}-u`} className={styles.unit} label={s.unit}>
                          <input
                            id={`${id}-u`}
                            className={controls.input}
                            maxLength={32}
                            value={line.unit}
                            onChange={(e) => edit(line.id, { unit: e.target.value })}
                          />
                        </Field>
                        <Field
                          id={`${id}-p`}
                          className={styles.price}
                          label={s.price}
                          error={reasonOf(line.id, "p")}
                        >
                          <input
                            id={`${id}-p`}
                            className={`${controls.input} ${styles.money}`}
                            inputMode="decimal"
                            value={line.price}
                            onChange={(e) => edit(line.id, { price: e.target.value })}
                          />
                        </Field>
                        <p className={styles.amount}>
                          <span className="body">{s.amount}</span>{" "}
                          <span className="body-strong">
                            {p === null
                              ? "—"
                              : money(amountOf(p.quantity, p.unitPriceCents))}
                          </span>
                        </p>
                        <button
                          type="button"
                          className={`${controls.quiet} ${styles.drop}`}
                          onClick={() => removeLine(line.id)}
                        >
                          <svg
                            width={12}
                            height={12}
                            viewBox="0 0 12 12"
                            aria-hidden="true"
                            focusable="false"
                          >
                            <path
                              d="m1.5 1.5 9 9m0-9-9 9"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={1.5}
                            />
                          </svg>
                          <span className="visually-hidden">{s.removeLine(n)}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                id={ADD_LINE_ID}
                type="button"
                className={`${controls.textAction} ${styles.add}`}
                onClick={() => add({})}
              >
                <svg
                  width={12}
                  height={12}
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M6 1v10M1 6h10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.5}
                  />
                </svg>
                {s.addLine}
              </button>
            </section>
          }
          hours={narrow ? jobHours : undefined}
          sums={
            <div className={styles.sums}>
              <Totals
                typed
                subtotal={money(subtotal)}
                tax={
                  <Field
                    id="invoice-tax"
                    className={styles.tax}
                    label={s.tax}
                    error={taxRefused ? s.badTax : null}
                  >
                    <input
                      id="invoice-tax"
                      className={`${controls.input} ${styles.money}`}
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
                }
                total={total}
              />
              {narrow && due}
            </div>
          }
        />
      </form>

      <section className={styles.draft} aria-labelledby="invoice-stands">
        <h2 id="invoice-stands" className="visually-hidden">
          {s.statusHeader}
        </h2>
        <FootBar>
          <div className={`${styles.owed} ${styles.total}`}>
            <p>
              <span className="body">{s.total}</span>
              <span className={styles.figure}>{total}</span>
            </p>
          </div>
          <div className={`${controls.actions} ${styles.draftActs}`}>
            {main === "issue" ? (
              <DestructiveAction
                main
                label={s.issue}
                effect={s.issueEffect(money(invoice.totalCents))}
                disabled={busy}
                onConfirm={() =>
                  issue.mutate({
                    invoiceId: invoice.id,
                    totalCents: invoice.totalCents,
                    seen: known,
                  })
                }
              />
            ) : (
              <button type="button" className={controls.primary} disabled>
                {s.issue}
              </button>
            )}
            <WriteButton
              type="submit"
              form={formId}
              className={main === "save" ? controls.primary : controls.secondary}
              pending={save.isPending}
              disabled={issue.isPending || remove.isPending}
            >
              {s.save}
            </WriteButton>
          </div>
          {/* While what is on screen is not what is stored. The region is on the page before
            its words, so they are announced when they come. */}
          <div className={`secondary ${styles.unsaved}`} role="status">
            {dirty && (
              <p>
                <span className={styles.strong}>{s.notSaved}</span> {s.unsaved}
              </p>
            )}
          </div>
          {!dirty && main === "save" && (
            <p className={`secondary ${styles.noLines}`}>{s.noLinesToIssue}</p>
          )}
          <Note text={note ?? (stale ? s.changedNotSaved : null)} tone={tone} />
          {stale && (
            <div className={styles.stale}>
              <DestructiveAction
                label={s.loadSaved}
                effect={s.loadSavedEffect}
                disabled={busy}
                onConfirm={loadStored}
              />
            </div>
          )}
        </FootBar>
      </section>

      <div id="invoice-hours" className={styles.more}>
        {!narrow && jobHours}
        <div className={`${controls.act} ${styles.end}`}>
          <DestructiveAction
            quiet
            label={s.removeDraft}
            effect={s.removeEffect}
            disabled={busy}
            onConfirm={() => {
              setRemoveNote(null);
              remove.mutate({ invoiceId: invoice.id });
            }}
          />
          <Note text={removeNote} />
        </div>
      </div>
    </>
  );
}
