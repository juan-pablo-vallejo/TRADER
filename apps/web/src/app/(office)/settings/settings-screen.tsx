"use client";

// Settings, behind the person's name, in three groups, each its name at the left and a card at
// the right: Company, Time clock and Me. Over the company's fields stands what an invoice
// would still go out without, while something is missing. The company's timezone is shown and
// never edited here: hours already recorded are placed on their days by it.
// A Time clock switch says what changing it will do before it changes it: it reaches
// every phone at its next sync, and one of them can stop a person clocking in. Me is the
// person's own name, sign-in addresses and language (me-form.tsx; a worker's, worker-me.tsx),
// and, where Clerk signs people in, their passkeys (clerk-passkeys.tsx). Company and Time clock are an admin's
// alone (`company.get`, `company.update`, which writes the keys it is given and no others,
// so a switch is saved without resending the details); anyone else sees Me. The details
// stop where another screen changed one of them too (use-record-form.ts); a switch has two
// values, so it never has to: whoever turned it, it is as it was asked to be.
import { whatsAppLink } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import worker from "../week/worker.module.css";
import { PasskeySection } from "../../clerk-passkeys";
import controls from "../../controls.module.css";
import { useStored } from "../../fact";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { Field, focusFirstRefused } from "../../field";
import { shownPhone, zoneName } from "../../format";
import { useStrings } from "../../i18n";
import { useSayNo } from "../../late-words";
import { LoadingRows } from "../../loading-rows";
import { Note } from "../../note";
import { PageHeader } from "../../page-header";
import { changedIn, pick } from "../../record-form";
import { writeFailed } from "../../refusal";
import { DestructiveAction } from "../../row-editor";
import { ToneIcon } from "../../status-badge";
import { useClerkOn } from "../../providers";
import { useTRPC } from "../../trpc";
import { useRecordForm } from "../../use-record-form";
import { useTypedEarly } from "../../use-typed-early";
import { useUnsaved } from "../../use-unsaved";
import { useRole } from "../../use-role";
import { Group } from "./group";
import { MeForm } from "./me-form";
import styles from "./settings.module.css";
import { WorkerMe } from "./worker-me";
import { WriteButton } from "../../write-button";

export function SettingsScreen() {
  const { t } = useStrings();
  const trpc = useTRPC();
  const me = useQuery(trpc.me.get.queryOptions());
  const clerkOn = useClerkOn();
  // A worker's Settings is Me alone, and is called that (role.ts).
  if (useRole() === "worker") {
    return (
      <>
        <PageHeader title={t.settings.me} />
        <div className={worker.column}>
          <WorkerMe />
          {clerkOn && <PasskeySection className={`${styles.card} ${styles.row}`} />}
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title={t.settings.title} />
      {me.isPending ? (
        // Who is signed in is not known yet; most who open Settings are admins.
        <CompanyPlaceholder />
      ) : (
        me.data?.role === "admin" && <CompanyParts />
      )}
      <MeForm />
    </>
  );
}

type Company = NonNullable<ReturnType<typeof useCompany>["data"]>;

function useCompany() {
  const trpc = useTRPC();
  return useQuery(trpc.company.get.queryOptions());
}

// Company and Time clock while they load: their headings, and in each card the room its own
// parts will take, held by those parts unseen, so Me below stands where it will stay.
function CompanyPlaceholder() {
  const { t } = useStrings();
  return (
    <>
      <Group
        id="settings-company"
        name={t.settings.company}
        line={t.settings.companyExplain}
      >
        <div className={`${styles.card} ${styles.waits}`}>
          <div inert aria-hidden="true">
            <CompanyFields value={BLANK} errors={{}} onChange={() => undefined} />
            <div className={styles.foot}>
              <span className={controls.primary} />
            </div>
          </div>
          <LoadingRows />
        </div>
      </Group>
      <Group id="settings-clock" name={t.settings.clock}>
        <div className={`${styles.card} ${styles.waits}`}>
          <div inert aria-hidden="true">
            <ClockRows
              scheduleEnforced={false}
              locationStamps
              timezone="America/New_York"
            />
          </div>
          <LoadingRows rows={3} />
        </div>
      </Group>
    </>
  );
}

function CompanyParts() {
  const company = useCompany();
  if (company.isPending) return <CompanyPlaceholder />;
  if (blocking([company]) !== undefined || company.data === undefined) {
    return <Failure error={company.error} onRetry={() => void company.refetch()} />;
  }
  return (
    <>
      <RefreshFailed reads={[company]} />
      <Details company={company.data} />
      <Clock company={company.data} />
    </>
  );
}

type Draft = {
  name: string;
  address: string;
  phone: string;
  email: string;
  paymentInstructions: string;
  invoiceTermsDays: string;
};

const BLANK: Draft = {
  name: "",
  address: "",
  phone: "",
  email: "",
  paymentInstructions: "",
  invoiceTermsDays: "",
};
// Each field's id.
const COMPANY_FIELDS: Record<keyof Draft, string> = {
  name: "company-name",
  address: "company-address",
  phone: "company-phone",
  email: "company-email",
  paymentInstructions: "company-pay",
  invoiceTermsDays: "company-terms",
};
const draftOf = (c: Company): Draft => ({
  name: c.name,
  address: c.address ?? "",
  // Read back in the one format the office shows a number in (format.ts), however it was
  // typed: "4015550100" reads "(401) 555-0100", as it does on People and Customers.
  phone: shownPhone(c.phone ?? ""),
  email: c.email ?? "",
  paymentInstructions: c.paymentInstructions ?? "",
  invoiceTermsDays: String(c.invoiceTermsDays),
});

function Details({ company }: { company: Company }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const form = useRecordForm(company, draftOf);
  const { typed: fields, errors } = form;
  const [note, setNote] = useState<string | null>(null);
  const [badTerms, setBadTerms] = useState(false);
  const [badPhone, setBadPhone] = useState(false);
  useUnsaved(
    changedIn(draftOf(form.opened), fields).length > 0,
    `${t.unsaved.said} ${t.unsaved.ask}`,
  );
  const change = (patch: Partial<Draft>) => {
    setNote(null);
    setBadTerms(false);
    setBadPhone(false);
    form.type({ ...fields, ...patch });
  };
  useTypedEarly(COMPANY_FIELDS, change);
  const sayNo = useSayNo();
  const save = useMutation(
    trpc.company.update.mutationOptions({
      onSuccess: (answer) => {
        if ("result" in answer)
          sayNo(company.name, t.changedElsewhere.late, () =>
            form.answer(answer.company, answer.fields),
          );
        else {
          form.answer(answer);
          setNote(t.saved);
        }
        // Read again behind the answer: the header shows the company's name too.
        void queryClient.invalidateQueries(trpc.company.pathFilter());
      },
      onError: (error) => sayNo(company.name, writeFailed(t, error), setNote),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    const terms = fields.invoiceTermsDays.trim();
    const days = /^\d{1,3}$/.test(terms) ? Number(terms) : NaN;
    // Every refused field on one press, each under its field, the first with the focus:
    // the browser's own (an empty name) beside these two. The crew's WhatsApp button is
    // built from the phone, so one it cannot open is refused here. Blank is no phone.
    const element = e.currentTarget as HTMLFormElement;
    const phoneRefused =
      fields.phone.trim() !== "" && whatsAppLink(fields.phone) === null;
    const termsRefused = !(days >= 0 && days <= 365);
    setBadPhone(phoneRefused);
    setBadTerms(termsRefused);
    if (!element.checkValidity() || phoneRefused || termsRefused) {
      focusFirstRefused(element);
      return;
    }
    const changed = form.press(element);
    // Nothing to save: nothing is asked.
    if (changed.length === 0) return setNote(t.unchanged);
    save.mutate({
      ...pick({ ...fields, invoiceTermsDays: days }, changed),
      seen: pick(form.opened, changed),
    });
  };
  // What an invoice prints and the company has not given, as it is stored.
  const stored = draftOf(form.opened);
  const without = [
    stored.address === "",
    stored.phone === "",
    stored.email === "",
  ] as const;
  const lacks = [
    ...(without.includes(true) ? [t.settings.missing(...without)] : []),
    ...(stored.paymentInstructions === "" ? [t.settings.missingPay] : []),
  ];
  return (
    <Group
      id="settings-company"
      name={t.settings.company}
      line={t.settings.companyExplain}
    >
      <form className={styles.card} noValidate onSubmit={submit}>
        {lacks.length > 0 && (
          <p className={`body ${styles.lacks}`}>
            <ToneIcon tone="attention" />
            <span>{lacks.join(" ")}</span>
          </p>
        )}
        <CompanyFields
          value={fields}
          errors={{
            ...errors,
            ...(badPhone && { phone: t.settings.badPhone }),
            ...(badTerms && { invoiceTermsDays: t.settings.badTerms }),
          }}
          onChange={change}
        />
        <div className={`${styles.foot} ${controls.act}`}>
          <WriteButton
            type="submit"
            className={controls.primary}
            pending={save.isPending}
          >
            {t.settings.saveCompany}
          </WriteButton>
          <Note text={form.stopped ?? note} />
        </div>
      </form>
    </Group>
  );
}

// The company's fields: who it is in one column, how it is paid in the next, read and tabbed
// through down the first and then the second.
function CompanyFields({
  value,
  errors,
  onChange,
}: {
  value: Draft;
  errors: Partial<Draft>;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const { t } = useStrings();
  return (
    <div className={styles.columns}>
      <div>
        <Field
          id={COMPANY_FIELDS.name}
          label={t.settings.companyName}
          error={errors.name}
        >
          <input
            id={COMPANY_FIELDS.name}
            className={controls.input}
            type="text"
            required
            maxLength={200}
            autoComplete="organization"
            value={value.name}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </Field>
        <Field id={COMPANY_FIELDS.address} label={t.address} error={errors.address}>
          <textarea
            id={COMPANY_FIELDS.address}
            className={controls.input}
            rows={2}
            maxLength={500}
            autoComplete="street-address"
            value={value.address}
            onChange={(e) => onChange({ address: e.target.value })}
          />
        </Field>
        <Field
          id={COMPANY_FIELDS.phone}
          label={t.phone}
          error={errors.phone}
          hint={t.companyPhoneHelp}
        >
          <input
            id={COMPANY_FIELDS.phone}
            className={controls.input}
            type="tel"
            maxLength={32}
            autoComplete="tel"
            value={value.phone}
            onChange={(e) => onChange({ phone: e.target.value })}
          />
        </Field>
        <Field
          id={COMPANY_FIELDS.email}
          label={t.settings.companyEmail}
          error={errors.email}
        >
          <input
            id={COMPANY_FIELDS.email}
            className={controls.input}
            type="email"
            maxLength={254}
            autoComplete="email"
            value={value.email}
            onChange={(e) => onChange({ email: e.target.value })}
          />
        </Field>
      </div>
      <div>
        <Field
          id={COMPANY_FIELDS.invoiceTermsDays}
          label={t.settings.terms}
          error={errors.invoiceTermsDays}
          hint={t.settings.termsHint}
        >
          <input
            id={COMPANY_FIELDS.invoiceTermsDays}
            className={controls.input}
            type="text"
            inputMode="numeric"
            maxLength={3}
            value={value.invoiceTermsDays}
            onChange={(e) => onChange({ invoiceTermsDays: e.target.value })}
          />
        </Field>
        <Field
          id={COMPANY_FIELDS.paymentInstructions}
          label={t.settings.howToPay}
          error={errors.paymentInstructions}
          hint={t.settings.howToPayHint}
        >
          <textarea
            id={COMPANY_FIELDS.paymentInstructions}
            className={controls.input}
            rows={5}
            maxLength={2000}
            value={value.paymentInstructions}
            onChange={(e) => onChange({ paymentInstructions: e.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}

type ClockSwitch = "enforcement" | "stamps";

function Clock({ company }: { company: Company }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // What a write answers is shown at once, and the company is read again behind it.
  const [shown, setShown] = useStored(company);
  const [note, setNote] = useState<{ on: ClockSwitch; text: string } | null>(null);
  const sayNo = useSayNo();
  const save = useMutation(
    trpc.company.update.mutationOptions({
      onError: (error, { scheduleEnforced }) => {
        const on = scheduleEnforced === undefined ? "stamps" : "enforcement";
        sayNo(t.settings[on], writeFailed(t, error), (text) => setNote({ on, text }));
      },
    }),
  );
  const flip = (which: ClockSwitch) => {
    setNote(null);
    save.mutate(
      which === "enforcement"
        ? { scheduleEnforced: !shown.scheduleEnforced }
        : { locationStamps: !shown.locationStamps },
      {
        onSuccess: (answer) => {
          if (!("result" in answer)) setShown(answer);
          void queryClient.invalidateQueries(trpc.company.pathFilter());
          setNote({ on: which, text: t.saved });
        },
      },
    );
  };
  return (
    <Group id="settings-clock" name={t.settings.clock}>
      <div className={styles.card}>
        <ClockRows {...shown} busy={save.isPending} note={note} onFlip={flip} />
      </div>
    </Group>
  );
}

function ClockRows({
  scheduleEnforced,
  locationStamps,
  timezone,
  busy = false,
  note = null,
  onFlip = () => undefined,
}: Pick<Company, "scheduleEnforced" | "locationStamps" | "timezone"> & {
  busy?: boolean;
  note?: { on: ClockSwitch; text: string } | null;
  onFlip?: (which: ClockSwitch) => void;
}) {
  const { t, language } = useStrings();
  return (
    <>
      <Switch
        name={t.settings.enforcement}
        on={scheduleEnforced}
        is={t.settings.enforcementIs}
        turn={{ on: t.settings.enforcementTurnOn, off: t.settings.enforcementTurnOff }}
        effect={t.settings.enforcementEffect}
        busy={busy}
        note={note?.on === "enforcement" ? note.text : null}
        onFlip={() => onFlip("enforcement")}
      />
      <Switch
        name={t.settings.stamps}
        on={locationStamps}
        is={t.settings.stampsIs}
        turn={{ on: t.settings.stampsTurnOn, off: t.settings.stampsTurnOff }}
        effect={t.settings.stampsEffect}
        busy={busy}
        note={note?.on === "stamps" ? note.text : null}
        onFlip={() => onFlip("stamps")}
      />
      <div className={styles.row}>
        <h3 className="body-strong">{t.settings.timezone}</h3>
        <p className="body">{zoneName(timezone, language)}</p>
        <p className={`secondary ${styles.hint}`}>{t.settings.timezoneHint}</p>
      </div>
    </>
  );
}

// One switch of the time clock: its name, whether it is on and what that means, and at the
// line's end a button that says what turning it the other way will do, then asks again before
// it does it. The question takes the whole line under the words.
function Switch({
  name,
  on,
  is,
  turn,
  effect,
  busy,
  note,
  onFlip,
}: {
  name: string;
  on: boolean;
  is: { on: string; off: string };
  turn: { on: string; off: string };
  effect: { on: string; off: string };
  busy: boolean;
  note: string | null;
  onFlip: () => void;
}) {
  return (
    <div className={`${styles.row} ${styles.switch}`}>
      <div>
        <h3 className="body-strong">{name}</h3>
        <p className="body">{on ? is.on : is.off}</p>
        <Note text={note} />
      </div>
      <DestructiveAction
        plain
        label={on ? turn.off : turn.on}
        effect={on ? effect.off : effect.on}
        disabled={busy}
        onConfirm={onFlip}
      />
    </div>
  );
}
