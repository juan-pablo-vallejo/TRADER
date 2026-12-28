"use client";

// One person's side panel, opened from their row on People. Under their name, what they are
// and where their invitation stands; then, for somebody who has not signed in, the message to
// send them; then what is known of them, each fact with the button that changes it (fact.tsx),
// one open at a time; and in the foot what ends their sign-ins. A `rejected` answer reads at
// the control it came from.
//
// An invitation by text is written by TRADER and sent from the admin's own phone
// (invitation.ts): TRADER sends nothing and notes that the admin took the words. By email
// it is sent by TRADER (people.sendInvitation).
//
// A worker's sign-in addresses are changed here, each asked about first: whoever has the
// new address can sign in as that person, and the person is signed out everywhere. For a
// phone that was lost they are signed out everywhere with no address changed. An admin's
// are shown and not changed. What belongs to the clock is a worker's alone: an admin never
// clocks.
import { whatsAppLink } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import controls from "../../controls.module.css";
import { Email } from "../../email";
import { Fact, useStored } from "../../fact";
import { Field } from "../../field";
import { heldPhone, looksLikeSignInPhone, signInPhone } from "../../format";
import { useStrings } from "../../i18n";
import type { Catalog } from "../../i18n/en";
import { focusNext } from "../../in-use";
import { useSayNo } from "../../late-words";
import { Note } from "../../note";
import { PanelContext, PanelFoot, useCancels } from "../../panel-foot";
import { writeFailed } from "../../refusal";
import { DestructiveAction } from "../../row-editor";
import { SidePanel } from "../../side-panel";
import { StatusBadge, ToneIcon } from "../../status-badge";
import { PERSON_LOOK } from "../../status-look";
import { useTRPC } from "../../trpc";
import { useCompanyZone } from "../../use-company-zone";
import { useOnScreen } from "../../use-on-screen";
import { useRecordForm } from "../../use-record-form";
import { useNarrow } from "../../use-wide";
import { uuidv7 } from "../../uuidv7";
import { WhatsAppMark } from "../../whatsapp-mark";
import { WriteButton } from "../../write-button";
import { holderOf, sameAddress } from "./address-holder";
import { invitationText } from "./invitation";
import styles from "./people.module.css";

export type Roles = keyof Catalog["roles"];
export const ROLES = ["worker", "admin"] as const satisfies readonly Roles[];

export type Rows = NonNullable<ReturnType<typeof usePeople>["data"]>;
export type Row = Rows[number];

export function usePeople() {
  const trpc = useTRPC();
  return useQuery(trpc.people.list.queryOptions());
}

// The invalidation every writer runs: the list.
export function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.people.pathFilter());
}

// Whether their panel asks if the invitation was sent: its words were copied or opened in
// WhatsApp, and nobody has said that they went.
function asksIfSent({ deactivatedAt, invited, invitation }: Row): boolean {
  const last = invitation.sends.find((send) => send.channel === "whatsapp");
  return (
    deactivatedAt === null &&
    invited &&
    invitation.status === "not_sent" &&
    (last?.outcome === "copied" || last?.outcome === "opened")
  );
}

// Where a person stands: deactivated, or where their invitation is.
const standingOf = (row: Row) =>
  row.deactivatedAt !== null ? "deactivated" : row.invitation.status;
export function Standing({ row }: { row: Row }) {
  const { t } = useStrings();
  const at = standingOf(row);
  return (
    <span data-standing={at}>
      <StatusBadge
        {...PERSON_LOOK[at]}
        label={at === "deactivated" ? t.deactivated : t.invitationStatus[at]}
      />
    </span>
  );
}

export function PersonPanel({
  read,
  people,
  invited,
  onTold,
  keys,
  onClose,
}: {
  read: Row;
  people: Rows;
  // Just invited: said once, over the ways to send the message.
  invited: boolean;
  onTold: () => void;
  keys: readonly string[];
  onClose: () => void;
}) {
  const { t } = useStrings();
  // What a write answers is shown at once, and the list is read again behind it.
  const [row, setRow] = useStored(read);
  return (
    <SidePanel
      title={row.name}
      sub={
        <>
          {t.roles[row.role]}
          {PERSON_LOOK[standingOf(row)].plain === true ? " · " : " "}
          <Standing row={row} />
        </>
      }
      onClose={onClose}
      keys={keys}
      returnTo={row.id}
      opensAt="top"
    >
      <Person
        key={row.id}
        row={row}
        people={people}
        invited={invited}
        onTold={onTold}
        onStored={setRow}
      />
    </SidePanel>
  );
}

type FactName = "number" | "email" | "role" | "location" | "arrival";
type Said = { text: string; saved: boolean };
// What a change came to, said at the fact once its choice has closed; and whether the choice
// still stood when the answer came.
type Done = (said: Said, stands: boolean) => void;

// Says what a write came to where it is kept, `put`. Where that is gone, a refusal is said on
// the page, with their name.
function useSaid(name: string) {
  const { t } = useStrings();
  const sayNo = useSayNo();
  return (said: Said | null, put: (said: Said | null) => void) =>
    said === null || said.saved || said.text === t.unchanged
      ? put(said)
      : sayNo(name, said.text, () => put(said));
}

function Person({
  row,
  people,
  invited,
  onTold,
  onStored,
}: {
  row: Row;
  people: Rows;
  invited: boolean;
  onTold: () => void;
  onStored: (row: Row) => void;
}) {
  const { t, f } = useStrings();
  const p = t.personPanel;
  const zone = useCompanyZone();
  const panel = useContext(PanelContext);
  // The fact open to be changed, and what the last change came to, at the fact it was of.
  const [open, setOpen] = useState<FactName | null>(null);
  const [note, setNote] = useState<(Said & { of: FactName }) | null>(null);
  const tell = useSaid(row.name);
  const say = (of: FactName) => (said: Said | null) =>
    tell(said, () => setNote(said === null ? null : { ...said, of }));
  const shown = (of: FactName) => ({
    note: note?.of === of ? note.text : null,
    tone: note?.of === of && note.saved ? ("saved" as const) : undefined,
  });
  const fact = (of: FactName) => ({
    ...shown(of),
    open: open === of,
    // With something typed in the one that is open, it is asked about first.
    onOpen: () =>
      panel?.leave(() => {
        setNote(null);
        setOpen(of);
      }),
  });
  // A choice left before its answer is said at its fact all the same, and what has been
  // opened since stays open.
  const done =
    (of: FactName): Done =>
    (said, stands) => {
      if (stands) setOpen(null);
      say(of)(said);
    };
  const cancel = () => setOpen(null);

  const active = row.deactivatedAt === null;
  const worker = row.role === "worker";
  const changes = active && worker;
  const invites = active && row.invited;
  const contact = row.phone !== null && row.phone !== row.signInPhone ? row.phone : null;
  const access = useAccess(row, onStored);
  const narrow = useNarrow();
  return (
    <>
      {worker && !invites && (
        <p className={styles.links}>
          <Link href={`/hours?person=${row.id}`}>{p.theirWeek}</Link>
          <Link href={`/schedule?who=${row.id}`}>{t.todayScreen.seeSchedule}</Link>
        </p>
      )}
      {!active && (
        <p className={styles.off}>
          <ToneIcon tone="neutral" />
          {p.whileDeactivated}
        </p>
      )}
      {invites && (
        <Invitation
          row={row}
          access={access}
          sends={open === null}
          invited={invited}
          onTold={onTold}
        />
      )}
      <section className={styles.group}>
        <h3 className="body-strong">{p.signingIn}</h3>
        <div className={styles.facts}>
          <Fact
            label={p.signInNumberField}
            value={
              <>
                {row.signInPhone === null ? (
                  p.noNumber
                ) : (
                  <WhatsAppNumber number={row.signInPhone}>
                    {signInPhone(row.signInPhone)}
                  </WhatsAppNumber>
                )}
                {/* The one they gave themselves, when it is another. */}
                {contact !== null && (
                  <WhatsAppNumber number={contact}>
                    {p.contactNumber(contact)}
                  </WhatsAppNumber>
                )}
              </>
            }
            act={changes ? p.changeNumber : undefined}
            {...fact("number")}
          >
            <Address
              row={row}
              people={people}
              kind="sign_in_phone"
              onStored={onStored}
              onDone={done("number")}
              onCancel={cancel}
            />
          </Fact>
          <Fact
            label={t.email}
            value={
              row.email === null ? p.refused.no_email : <Email address={row.email} />
            }
            hint={
              changes
                ? p.addressesExplain
                : active && row.role === "admin"
                  ? p.adminAddresses
                  : undefined
            }
            act={changes ? p.changeEmail : undefined}
            {...fact("email")}
          >
            <Address
              row={row}
              people={people}
              kind="email"
              onStored={onStored}
              onDone={done("email")}
              onCancel={cancel}
            />
          </Fact>
          {!invites && (
            <Fact
              label={p.invitation}
              value={p.invitedOn(f.dayOf(row.invitedAt, zone))}
              hint={row.invitation.sends.length === 0 ? undefined : <Sends row={row} />}
            />
          )}
          <AddressChanges row={row} />
        </div>
      </section>
      <section className={styles.group}>
        <h3 className="body-strong">{p.whatTheyCanDo}</h3>
        <div className={styles.facts}>
          <Role row={row} onStored={onStored} say={say("role")} {...shown("role")} />
          {worker && (
            <>
              <Location
                row={row}
                changes={changes}
                onStored={onStored}
                onDone={done("location")}
                onCancel={cancel}
                {...fact("location")}
              />
              <Arrival
                row={row}
                changes={changes}
                onStored={onStored}
                say={say("arrival")}
                {...shown("arrival")}
              />
            </>
          )}
        </div>
      </section>
      {invites && narrow && <div className={styles.last}>{access.button}</div>}
      {/* Nobody is signed in as a person who has never signed in, and an admin is not signed
          out from here. Not while a fact is open: its question stands in the foot, and
          nothing that acts comes to stand under the pointer once it is answered. */}
      {!invites && (
        <AccessFoot row={row} access={access} signsOut={changes && open === null} />
      )}
    </>
  );
}

// A number as a link that opens WhatsApp, and says so: a chat, not a call.
function WhatsAppNumber({ number, children }: { number: string; children: ReactNode }) {
  return (
    <a
      className={styles.number}
      href={whatsAppLink(number) ?? undefined}
      target="_blank"
      rel="noreferrer"
    >
      {children}
      {" · WhatsApp"}
    </a>
  );
}

// The page's address does not change under it.
const unchanging = () => () => undefined;

// The invitation by WhatsApp or by email. By WhatsApp the admin sends the ready message from
// their own phone: WhatsApp opens it, Copy takes the words. Each is noted with who and when,
// and the invitation stays Not sent until the admin presses I sent it: TRADER cannot see a
// message leave the admin's phone. By email TRADER sends the same words itself, and says how
// that went. The words stand in the body, and the ways to send them in the panel's foot.
function Invitation({
  row,
  access,
  sends,
  invited,
  onTold,
}: {
  row: Row;
  access: Access;
  // Whether the ways to send it stand in the foot: not while a fact is open, whose question
  // stands there.
  sends: boolean;
  invited: boolean;
  onTold: () => void;
}) {
  const { t, f } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const zone = useCompanyZone();
  const company = useQuery(trpc.company.get.queryOptions());
  const origin = useSyncExternalStore(
    unchanging,
    () => window.location.origin,
    () => null,
  );
  const [note, setNote] = useState<(Said & { over?: boolean }) | null>(null);
  const tell = useSaid(row.name);
  const say = (said: Said | null) => {
    access.clear();
    tell(said, setNote);
  };
  // A frame after the panel stands: a region put there with its words in it may not be heard.
  const welcome = p.invitedNote(row.name);
  useEffect(() => {
    if (!invited) return;
    const frame = requestAnimationFrame(() => {
      setNote({ saved: true, text: welcome, over: true });
      onTold();
    });
    return () => cancelAnimationFrame(frame);
  }, [invited, welcome, onTold]);
  // What the admin did with the words: noted, and the list says where that leaves it. A
  // copy or an opening that is not noted costs the record and nothing else, so it fails
  // quietly; "I sent it" is what makes the invitation sent, so its failure is said, and it
  // keeps its id until it is answered, so a retry is the same note.
  const [sentId, setSentId] = useState(() => uuidv7());
  // Answered as sent: the button leaves at once, before the list is read again.
  const [marked, setMarked] = useState(false);
  const noted = useMutation(
    trpc.people.noteInvitation.mutationOptions({
      onSuccess: (answer, input) => {
        void refresh();
        if (input.act !== "sent") return;
        setSentId(uuidv7());
        if (answer.result === "rejected")
          return say({ saved: false, text: p.refused[answer.code] });
        // Said on the server's answer. The button that was pressed leaves: the focus goes to
        // the message's own.
        setMarked(true);
        say({ saved: true, text: p.markedSent });
        focusNext("[data-copy-invitation]");
      },
      onError: (error, input) => {
        if (input.act === "sent") say({ saved: false, text: writeFailed(t, error) });
      },
    }),
  );
  // An emailed send keeps its id until it is answered, so a retry is the same send.
  const [emailId, setEmailId] = useState(() => uuidv7());
  const emailed = useMutation(
    trpc.people.sendInvitation.mutationOptions({
      onSuccess: (answer) => {
        setEmailId(uuidv7());
        const went =
          answer.result === "sent" ||
          (answer.result === "duplicate" && answer.outcome === "sent");
        say({
          saved: went,
          text: went
            ? p.emailed(row.email ?? "")
            : answer.result === "failed"
              ? t.invoices.sendFailures[answer.failure]
              : answer.result === "rejected"
                ? p.refused[answer.code]
                : t.invoices.sendFailed,
        });
        void refresh();
      },
      onError: (error) => say({ saved: false, text: writeFailed(t, error) }),
    }),
  );
  const text =
    row.signInPhone === null || origin === null || company.data === undefined
      ? null
      : invitationText({
          name: row.name,
          company: company.data.name,
          url: `${origin}/get`,
        });
  const did = (act: "copied" | "opened" | "sent") =>
    noted.mutate({ id: act === "sent" ? sentId : uuidv7(), userId: row.id, act });
  const asks = !marked && asksIfSent(row);
  const link =
    row.signInPhone === null || text === null
      ? null
      : whatsAppLink(row.signInPhone, text);
  const said = access.note ?? note;
  const narrow = useNarrow();
  return (
    <section className={styles.invitation}>
      <h3 className="body-strong">{p.invitation}</h3>
      <p className="secondary">{p.invitationExplain}</p>
      {text !== null && (
        <p className={`secondary ${styles.message}`} data-invitation>
          {text}
        </p>
      )}
      {row.email !== null && <p className="secondary">{p.emailGoesTo(row.email)}</p>}
      <div className={styles.taken}>
        <div>
          <Sends row={row} />
          <p className="secondary">{p.invitedOn(f.dayOf(row.invitedAt, zone))}</p>
        </div>
        {link !== null && text !== null && (
          <button
            data-copy-invitation
            type="button"
            className={controls.textAction}
            onClick={() =>
              void navigator.clipboard.writeText(text).then(
                () => {
                  say({ saved: true, text: p.copied });
                  did("copied");
                },
                () => say({ saved: false, text: t.requestFailed }),
              )
            }
          >
            {p.copyInvitation}
          </button>
        )}
      </div>
      <PanelFoot
        onCancel={null}
        note={
          <Note
            text={said?.text ?? null}
            tone={said?.saved ? "saved" : undefined}
            over={access.note === null && note?.over === true}
          />
        }
        // At the panel's end in a narrow window, as everybody's is.
        end={narrow ? undefined : access.button}
      >
        {/* Saying that a WhatsApp message went comes first, once one was copied or opened. */}
        {sends && asks && (
          <WriteButton
            type="button"
            className={controls.primary}
            pending={noted.isPending}
            onClick={() => {
              say(null);
              did("sent");
            }}
          >
            {p.sentIt}
          </WriteButton>
        )}
        {sends && link !== null && (
          <a
            className={controls.secondary}
            href={link}
            target="_blank"
            rel="noreferrer"
            aria-label={p.sendByWhatsApp}
            onClick={() => {
              say({ saved: true, text: p.opened });
              did("opened");
            }}
          >
            <WhatsAppMark label={p.sendByWhatsApp} height={20} />
          </a>
        )}
        {sends && row.email !== null && (
          <WriteButton
            type="button"
            className={controls.secondary}
            pending={emailed.isPending}
            onClick={() => {
              say(null);
              emailed.mutate({ id: emailId, userId: row.id });
            }}
          >
            {p.sendByEmail}
          </WriteButton>
        )}
      </PanelFoot>
    </section>
  );
}

// Each time the invitation went out, newest first.
function Sends({ row }: { row: Row }) {
  const { t, f } = useStrings();
  const zone = useCompanyZone();
  const p = t.personPanel;
  const failures: Record<string, string | undefined> = t.invoices.sendFailures;
  return row.invitation.sends.map((send) => {
    const at = f.stamp(send.at, zone);
    return (
      <span key={send.id} className={`secondary ${styles.sent}`}>
        {send.channel === "whatsapp"
          ? send.outcome === "copied"
            ? p.copiedBy(send.by, at)
            : send.outcome === "opened"
              ? p.openedBy(send.by, at)
              : p.byWhatsApp(send.by, at)
          : send.outcome === "sent"
            ? p.byEmail(send.by, at)
            : [p.emailNotSent(send.by, at), failures[send.failure ?? ""]]
                .filter((part) => part !== undefined)
                .join(". ")}
      </span>
    );
  });
}

type AddressKind = "email" | "sign_in_phone";

// One address: the field, and the change, which asks first and says who will be able to
// sign in. An empty field takes the address away. Saving what is already there is allowed:
// it is how a change that stopped half-way at the provider is finished.
function Address({
  row,
  people,
  kind,
  onStored,
  onDone,
  onCancel,
}: {
  row: Row;
  // The list on screen: a refusal for an address someone has names them.
  people: Rows;
  kind: AddressKind;
  onStored: (row: Row) => void;
  onDone: Done;
  onCancel: () => void;
}) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const shown = (value: string | null) =>
    value === null ? "" : kind === "email" ? value : signInPhone(value);
  const current = kind === "email" ? row.email : row.signInPhone;
  const said = (address: string) => (kind === "email" ? address : heldPhone(address));
  const [typed, setTyped] = useState(shown(current));
  const [note, setNote] = useState<string | null>(null);
  // The server's refusal of the address itself: under the field, which takes the focus,
  // as the invite form's is. A request that failed is no fault of the field's and stays
  // a note.
  const [refused, setRefused] = useState<string | null>(null);
  // Counts the edits of the field: a question already asked was about another value, and
  // is withdrawn.
  const [edits, setEdits] = useState(0);
  const id = `address-${kind}-${row.id}`;
  const stands = useOnScreen();
  useCancels(onCancel);
  const refuse = (text: string) => {
    if (!stands()) return onDone({ saved: false, text }, false);
    setRefused(text);
    document.getElementById(id)?.focus();
  };
  type Answer =
    | { result: "changed" | "unchanged" | "matched"; user: Row }
    | { result: "rejected"; code: keyof typeof p.addressRefused };
  const answered = (
    answer: Answer,
    asked: { email?: string | null; phone?: string | null },
  ) => {
    if (answer.result === "rejected") {
      const holder =
        answer.code === "email_taken" || answer.code === "phone_taken"
          ? holderOf(
              people,
              kind === "email" ? "email" : "phone",
              asked.email ?? asked.phone ?? "",
              row.id,
            )
          : undefined;
      return refuse(
        holder === undefined
          ? p.addressRefused[answer.code]
          : kind === "email"
            ? p.emailTakenBy(holder)
            : p.phoneTakenBy(holder),
      );
    }
    onStored(answer.user);
    onDone(
      {
        saved: answer.result !== "unchanged",
        text:
          answer.result === "changed"
            ? p.addressChanged
            : answer.result === "matched"
              ? p.addressMatched
              : t.unchanged,
      },
      stands(),
    );
    void refresh();
  };
  // An address the server would not read is said under the field; anything else failed.
  const failed = (error: { data?: { code?: string } | null }) =>
    error.data?.code === "BAD_REQUEST"
      ? refuse(kind === "email" ? p.emailInvalid : t.mobileNumberInvalid)
      : stands()
        ? setNote(writeFailed(t, error))
        : onDone({ saved: false, text: writeFailed(t, error) }, false);
  const setEmail = useMutation(
    trpc.people.setEmail.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const setNumber = useMutation(
    trpc.people.setSignInPhone.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const value = typed.trim() === "" ? null : typed.trim();
  const same = sameAddress(kind === "email" ? "email" : "phone", value, current);
  const save = () => {
    setNote(null);
    setRefused(null);
    if (kind === "email") setEmail.mutate({ userId: row.id, email: value });
    else setNumber.mutate({ userId: row.id, phone: value });
  };
  return (
    <form
      noValidate
      // Enter presses the form's own button, which asks before it changes anything.
      onSubmit={(e) => {
        e.preventDefault();
      }}
    >
      <Field
        id={id}
        label={kind === "email" ? t.email : p.signInNumberField}
        error={refused}
        hint={p.addressesExplain}
      >
        <input
          id={id}
          className={controls.input}
          type={kind === "email" ? "email" : "tel"}
          autoComplete="off"
          maxLength={kind === "email" ? 254 : 32}
          value={typed}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.currentTarget.form?.querySelector<HTMLButtonElement>("button")?.click();
          }}
          onChange={(e) => {
            setNote(null);
            setRefused(null);
            setEdits((n) => n + 1);
            setTyped(e.target.value);
          }}
        />
      </Field>
      <div className={controls.act}>
        <DestructiveAction
          key={edits}
          plain
          label={t.save}
          act={kind === "email" ? p.changeEmail : p.changeNumber}
          effect={
            value === null
              ? p.removeEffect(row.name, said(shown(current)))
              : same
                ? p.sameEffect(row.name, said(value))
                : p.changeEffect(row.name, said(value))
          }
          disabled={setEmail.isPending || setNumber.isPending}
          // The value's form is checked before the question states what it will do: an
          // address that is not one is refused at its field, and nothing is asked.
          guard={() => {
            if (value === null) {
              // Nothing typed where there is nothing: there is nothing to ask about.
              if (same) setNote(t.unchanged);
              return !same;
            }
            const ok =
              kind === "email"
                ? ((document.getElementById(id) as HTMLInputElement | null)?.validity
                    .valid ?? true)
                : looksLikeSignInPhone(value);
            if (!ok) refuse(kind === "email" ? p.emailInvalid : t.mobileNumberInvalid);
            return ok;
          }}
          onConfirm={save}
        />
        <button type="button" className={controls.textAction} onClick={onCancel}>
          {t.cancel}
        </button>
        <Note text={note} />
      </div>
    </form>
  );
}

// Each time the office changed one of their addresses, newest first.
function AddressChanges({ row }: { row: Row }) {
  const { t, f } = useStrings();
  const zone = useCompanyZone();
  if (row.addressChanges.length === 0) return null;
  return (
    <ul className={styles.changes}>
      {row.addressChanges.map((change) => {
        const words = t.personPanel.addressWas[change.field];
        const at = f.stamp(change.at, zone);
        // A number is kept whole on its line.
        const shown = (value: string) =>
          change.field === "email" ? value : heldPhone(signInPhone(value));
        return (
          <li key={change.id} className="secondary">
            {change.from === null
              ? words.given(shown(change.to ?? ""), change.by, at)
              : change.to === null
                ? words.removed(shown(change.from), change.by, at)
                : words.changed(shown(change.from), shown(change.to), change.by, at)}
          </li>
        );
      })}
    </ul>
  );
}

// What a role or an access answer says: the last admin is refused, and so is making an admin
// of a person on the clock; a no-op is "No change.".
const noteOf = (t: Catalog, answer: { result: string; code?: string }): Said => ({
  saved: answer.result === "updated",
  text:
    answer.result === "rejected"
      ? answer.code === "on_the_clock"
        ? t.personPanel.onTheClock
        : t.lastAdmin
      : answer.result === "unchanged"
        ? t.unchanged
        : t.saved,
});

type FactNote = { note: string | null; tone: "saved" | undefined };

// The role: the other one is offered. Making an admin says what that gives, and that their
// coming shifts go, before it does it; making a worker of an admin is refused by the
// server for the last one.
function Role({
  row,
  onStored,
  say,
  ...note
}: {
  row: Row;
  onStored: (row: Row) => void;
  say: (said: Said | null) => void;
} & FactNote) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const refresh = useRefresh();
  // The signed-in admin's own row: their own role is not changed from here, so nobody
  // takes away their own office by a press.
  const me = useQuery(trpc.me.get.queryOptions());
  const own = me.data?.id === row.id;
  const setRole = useMutation(
    trpc.people.setRole.mutationOptions({
      onSuccess: (answer) => {
        // A person made an admin loses their coming shifts: the note says how many.
        say(
          answer.result === "updated" && answer.user.role === "admin"
            ? { saved: true, text: p.madeAdmin(answer.shiftsRemoved) }
            : noteOf(t, answer),
        );
        if (answer.result !== "rejected") onStored(answer.user);
        void refresh();
        // Make an admin and Make a worker take each other's place: the focus follows to
        // the one now standing there, as it does for Deactivate and Reactivate.
        focusNext("[data-role-act] button");
      },
      onError: (error) => say({ text: writeFailed(t, error), saved: false }),
    }),
  );
  const other: Roles = ROLES.find((r) => r !== row.role) ?? "worker";
  const act = other === "admin" ? p.makeAdmin : p.makeWorker;
  return (
    <Fact
      label={t.role}
      value={t.roles[row.role]}
      hint={own ? p.ownRole : undefined}
      end={
        own || row.deactivatedAt !== null ? undefined : (
          <div data-role-act>
            <DestructiveAction
              key={other}
              quiet
              label={act}
              effect={
                other === "admin"
                  ? p.makeAdminEffect(row.name)
                  : p.makeWorkerEffect(row.name)
              }
              disabled={setRole.isPending}
              onConfirm={() => {
                say(null);
                setRole.mutate({ userId: row.id, role: other });
              }}
            />
          </div>
        )
      }
      {...note}
    />
  );
}

const LOCATION = ["company", "on", "off"] as const;
type LocationChoice = (typeof LOCATION)[number];
const choiceOf = (stamps: boolean | null): LocationChoice =>
  stamps === null ? "company" : stamps ? "on" : "off";

// Whether this person's taps are stamped with a location: as the company, on, or off.
function Location({
  row,
  changes,
  onStored,
  onDone,
  onCancel,
  ...fact
}: {
  row: Row;
  changes: boolean;
  onStored: (row: Row) => void;
  onDone: Done;
  onCancel: () => void;
  open: boolean;
  onOpen: () => void;
} & FactNote) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const company = useQuery(trpc.company.get.queryOptions());
  const choice = choiceOf(row.locationStamps);
  return (
    <Fact
      label={p.location}
      // As the company, and what that comes to.
      value={
        choice === "company" && company.data !== undefined
          ? p.asCompany(company.data.locationStamps)
          : p.locationAs[choice]
      }
      hint={p.locationExplain}
      act={changes ? p.changeLocation : undefined}
      {...fact}
    >
      <LocationForm row={row} onStored={onStored} onDone={onDone} onCancel={onCancel} />
    </Fact>
  );
}

// What is sent is a change, never what the panel happened to show, and it stops where another
// screen set it meanwhile.
function LocationForm({
  row,
  onStored,
  onDone,
  onCancel,
}: {
  row: Row;
  onStored: (row: Row) => void;
  onDone: Done;
  onCancel: () => void;
}) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const form = useRecordForm<Row, { stamps: string }>(
    row,
    (r) => ({ stamps: choiceOf(r.locationStamps) }),
    (r) => ({ stamps: p.locationAs[choiceOf(r.locationStamps)] }),
  );
  const { opened, typed } = form;
  const [note, setNote] = useState<string | null>(null);
  const stands = useOnScreen();
  useCancels(onCancel);
  const save = useMutation(
    trpc.people.setLocationStamps.mutationOptions({
      onSuccess: (answer) => {
        onStored(answer.user);
        if (answer.result !== "rejected")
          onDone({ saved: true, text: t.saved }, stands());
        else if (stands()) form.answer(answer.user, ["stamps"]);
        else onDone({ saved: false, text: t.changedElsewhere.late }, false);
        void refresh();
      },
      onError: (error) =>
        stands()
          ? setNote(writeFailed(t, error))
          : onDone({ saved: false, text: writeFailed(t, error) }, false),
    }),
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNote(null);
    if (form.press(e.currentTarget as HTMLFormElement).length === 0)
      return setNote(t.unchanged);
    save.mutate({
      userId: row.id,
      locationStamps: typed.stamps === "company" ? null : typed.stamps === "on",
      seen: { locationStamps: opened.locationStamps },
    });
  };
  const id = `location-${row.id}`;
  return (
    <form noValidate onSubmit={submit}>
      <Field
        id={id}
        label={p.location}
        error={form.errors.stamps}
        hint={p.locationExplain}
      >
        <select
          id={id}
          className={controls.select}
          value={typed.stamps}
          onChange={(e) => {
            setNote(null);
            form.type({ stamps: e.target.value });
          }}
        >
          {LOCATION.map((c) => (
            <option key={c} value={c}>
              {p.locationAs[c]}
            </option>
          ))}
        </select>
      </Field>
      <div className={controls.act}>
        <WriteButton
          type="submit"
          className={controls.secondary}
          pending={save.isPending}
        >
          {t.save}
        </WriteButton>
        <button type="button" className={controls.textAction} onClick={onCancel}>
          {t.cancel}
        </button>
        <Note text={form.stopped ?? note} />
      </div>
    </form>
  );
}

// Whether the clock by notification is on for this worker: off until an admin turns it on.
// Their phone asks them before it starts, and nothing tells the office what it answered. An
// admin never clocks, so the fact is a worker's alone and the server refuses it for one. One
// button names the other of its two answers, and a change made meanwhile on another screen is
// the one asked for here or the one shown, so there is nothing to stop at.
function Arrival({
  row,
  changes,
  onStored,
  say,
  ...note
}: {
  row: Row;
  changes: boolean;
  onStored: (row: Row) => void;
  say: (said: Said | null) => void;
} & FactNote) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const save = useMutation(
    trpc.people.setArrival.mutationOptions({
      onSuccess: (answer) => {
        if (answer.result === "rejected")
          return say({ saved: false, text: t.requestFailed });
        onStored(answer.user);
        say({ saved: true, text: t.saved });
        void refresh();
      },
      onError: (error) => say({ saved: false, text: writeFailed(t, error) }),
    }),
  );
  const act = row.arrivalOffer ? p.turnOff : p.turnOn;
  return (
    <Fact
      label={p.arrival}
      value={p.locationAs[row.arrivalOffer ? "on" : "off"]}
      hint={p.arrivalExplain}
      end={
        !changes ? undefined : (
          <WriteButton
            type="button"
            className={controls.quiet}
            aria-label={`${act}: ${p.arrival}`}
            pending={save.isPending}
            onClick={() => {
              say(null);
              save.mutate({ userId: row.id, arrivalOffer: !row.arrivalOffer });
            }}
          >
            {act}
          </WriteButton>
        )
      }
      {...note}
    />
  );
}

type Access = { button: ReactNode; note: Said | null; clear: () => void };

// Deactivation, a word at the foot's end; reactivation, in its place, is a button.
function useAccess(row: Row, onStored: (row: Row) => void): Access {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const [note, setNote] = useState<Said | null>(null);
  const tell = useSaid(row.name);
  const answered = (answer: { result: string; user?: Row }) => {
    tell(noteOf(t, answer), setNote);
    if (answer.user !== undefined) onStored(answer.user);
    void refresh();
    // Deactivate and Reactivate take each other's place: the focus follows to the one now
    // standing there, the person's state said beside it.
    focusNext("[data-access] button");
  };
  const failed = (error: unknown) =>
    tell({ saved: false, text: writeFailed(t, error) }, setNote);
  const deactivate = useMutation(
    trpc.people.deactivate.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const reactivate = useMutation(
    trpc.people.reactivate.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  return {
    note,
    clear: () => setNote(null),
    button: (
      <div data-access>
        {row.deactivatedAt === null ? (
          <DestructiveAction
            quiet
            label={t.deactivate}
            effect={t.deactivatePersonEffect(row.name)}
            disabled={deactivate.isPending}
            onConfirm={() => {
              setNote(null);
              deactivate.mutate({ userId: row.id });
            }}
          />
        ) : (
          <WriteButton
            type="button"
            className={controls.secondary}
            pending={reactivate.isPending}
            onClick={() => {
              setNote(null);
              reactivate.mutate({ userId: row.id });
            }}
          >
            {t.reactivate}
          </WriteButton>
        )}
      </div>
    ),
  };
}

// The foot of somebody who has signed in, or is deactivated; in a narrow window the two acts
// that take something away end the panel, and the bar is left to what it is for: the way back
// of somebody deactivated, a question. Their phone was lost and its
// number stays theirs: every sign-in of theirs is ended and no address changes. A press that
// failed may have ended some of it, and is safe to repeat.
function AccessFoot({
  row,
  access,
  signsOut,
}: {
  row: Row;
  access: Access;
  signsOut: boolean;
}) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const narrow = useNarrow();
  const [note, setNote] = useState<Said | null>(null);
  const tell = useSaid(row.name);
  const signOut = useMutation(
    trpc.people.signOutEverywhere.mutationOptions({
      onSuccess: (answer) =>
        tell(
          answer.result === "signed_out"
            ? { saved: true, text: p.signedOut }
            : { saved: false, text: p.signOutRefused[answer.code] },
          setNote,
        ),
      onError: (error) =>
        tell({ saved: false, text: writeFailed(t, error, p.signOutFailed) }, setNote),
    }),
  );
  const said = access.note ?? note;
  const told = (
    <Note text={said?.text ?? null} tone={said?.saved ? "saved" : undefined} />
  );
  const active = row.deactivatedAt === null;
  const out = signsOut && (
    <DestructiveAction
      quiet
      label={p.signOutEverywhere}
      effect={p.signOutEffect(row.name)}
      disabled={signOut.isPending}
      onConfirm={() => {
        access.clear();
        setNote(null);
        signOut.mutate({ userId: row.id });
      }}
    />
  );
  if (narrow && active)
    return (
      <div className={styles.last}>
        {access.button}
        {out}
        {told}
      </div>
    );
  return (
    <PanelFoot
      onCancel={null}
      note={told}
      start={active && signsOut ? out : undefined}
      end={active ? access.button : undefined}
    >
      {!active && access.button}
    </PanelFoot>
  );
}
