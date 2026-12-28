"use client";

// The People screen: the admin's people, on the shared table. The list is one query; every
// mutation invalidates it, so the table refetches and nothing is edited in the cache by
// hand. Which person's side panel is open is in the address. A `rejected` answer reads
// beneath the control it came from.
//
// An invitation by text is written by TRADER and sent from the admin's own phone
// (invitation.ts): TRADER sends nothing and notes that the admin took the words. By email
// it is sent by TRADER (people.sendInvitation).
//
// A worker's sign-in addresses are changed here, each asked about first: whoever has the
// new address can sign in as that person, and the person is signed out everywhere. For a
// phone that was lost they are signed out everywhere with no address changed. An admin's
// are shown and not changed.
import { whatsAppLink } from "@trader/api/contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import controls from "../../controls.module.css";
import { WhatsAppMark } from "../../whatsapp-mark";
import { blocking, Failure, RefreshFailed } from "../../failure";
import { looksLikeSignInPhone, signInPhone } from "../../format";
import { Field, focusFirstRefused } from "../../field";
import { Note } from "../../note";
import { DataTable, type Column } from "../../data-table";
import { Email } from "../../email";
import { DestructiveAction, EditorFooter, EditorSection } from "../../row-editor";
import { PageHeader } from "../../page-header";
import { PanelFoot } from "../../panel-foot";
import { useStrings } from "../../i18n";
import type { Catalog } from "../../i18n/en";
import { SidePanel } from "../../side-panel";
import { StatusBadge } from "../../status-badge";
import { PERSON_LOOK } from "../../status-look";
import table from "../../table.module.css";
import { useTRPC } from "../../trpc";
import { useCompanyZone } from "../../use-company-zone";
import { useRecordForm } from "../../use-record-form";
import { useAsked, usePanel } from "../../use-url-filters";
import { useWide } from "../../use-wide";
import { uuidv7 } from "../../uuidv7";
import { holderOf, sameAddress } from "./address-holder";
import { invitationText } from "./invitation";
import styles from "./people.module.css";
import { WriteButton } from "../../write-button";

type Roles = keyof Catalog["roles"];
const ROLES = ["worker", "admin"] as const satisfies readonly Roles[];

type Rows = NonNullable<ReturnType<typeof usePeople>["data"]>;
type Row = Rows[number];

function usePeople() {
  const trpc = useTRPC();
  return useQuery(trpc.people.list.queryOptions());
}

// The invalidation every writer runs: the list.
function useRefresh() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries(trpc.people.pathFilter());
}

// The person whose panel is open, in the address: a panel can be linked and reloaded.
const PERSON_PANEL = { person: "" };

export function PeopleScreen({ signInHref }: { signInHref: string }) {
  const { t } = useStrings();
  const list = usePeople();
  // The invite form: its button's, and the command menu's Invite a person.
  const asked = useAsked("invite");
  // Who was just invited: the next thing to do is tell them where to get the app.
  const [invited, setInvited] = useState<string | null>(null);
  const panel = usePanel(PERSON_PANEL);
  const opened = list.data?.find((row) => row.id === panel.values.person);
  const wide = useWide();
  const failed = blocking([list]) !== undefined;
  const justInvited = list.data?.find((row) => row.id === invited);
  // The form that held the focus is gone: it goes to what was done, and the next step.
  useEffect(() => {
    if (invited !== null)
      requestAnimationFrame(() => document.getElementById("just-invited")?.focus());
  }, [invited]);
  return (
    <>
      <PageHeader
        title={t.people}
        // The band's fact: how many people the office has now, those deactivated left out.
        factPending={list.isPending}
        fact={
          list.data === undefined
            ? undefined
            : {
                label: t.peopleActive,
                value: String(list.data.filter((p) => p.deactivatedAt === null).length),
              }
        }
        action={{
          label: t.addPerson,
          opens: "invite",
          held: failed,
          // The card for a person just invited holds the main button: the send that fits.
          quiet: justInvited !== undefined && justInvited.invited,
          onOpen: () => asked.show(),
        }}
      />
      <RefreshFailed reads={[list]} />
      {failed ? (
        <Failure
          error={list.error}
          signInHref={signInHref}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <>
          {asked.open && list.data !== undefined && (
            <SidePanel
              title={t.addPerson}
              opensFrom="invite"
              keys={asked.keys}
              onClose={asked.close}
            >
              <InviteForm
                people={list.data}
                onDone={(userId) => {
                  asked.close();
                  setInvited(userId);
                }}
              />
            </SidePanel>
          )}
          {justInvited !== undefined && justInvited.invited && (
            <div id="just-invited" tabIndex={-1} className={controls.card} role="status">
              <p className="body-strong">{t.personPanel.invitedNote(justInvited.name)}</p>
              <Invitation row={justInvited} />
            </div>
          )}
          <PeopleTable
            loading={list.isPending}
            rows={list.data ?? []}
            current={wide ? opened?.id : undefined}
            onOpen={(id) => panel.show({ person: id })}
            empty={t.emptyPeople}
          />
          {opened !== undefined && (
            <PersonPanel row={opened} keys={panel.keys} onClose={panel.close} />
          )}
        </>
      )}
    </>
  );
}

// Where a person stands: deactivated, or where their invitation is.
const statusOf = (t: Catalog, row: Row) =>
  row.deactivatedAt !== null ? t.deactivated : t.invitationStatus[row.invitation.status];

function Standing({ row }: { row: Row }) {
  const { t } = useStrings();
  const at = row.deactivatedAt !== null ? "deactivated" : row.invitation.status;
  return <StatusBadge {...PERSON_LOOK[at]} label={statusOf(t, row)} />;
}

function InviteForm({
  people,
  onDone,
}: {
  // The list on screen: a refusal for an address someone has names them.
  people: Rows;
  onDone: (userId: string) => void;
}) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Roles>("worker");
  // A refusal reads under the field it is about.
  const [note, setNote] = useState<{ under: "phone" | "email"; text: string } | null>(
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const formId = useId();
  // The invitation's id: the same invitation sent again keeps it, so a send whose
  // answer was lost is answered "invited" and not "taken"; anything changed is a new one.
  const minted = useRef<{ key: string; id: string } | null>(null);
  const invite = useMutation(trpc.people.invite.mutationOptions());
  // A refusal is said under its field, and the first refused field takes the focus.
  useEffect(() => {
    if (note !== null) focusFirstRefused(formRef.current);
  }, [note]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // An empty field is an address not given, never an empty address. One of the two is
    // needed, and a number the server would refuse is said here, with no request made.
    // Every refused field is marked on this one press: these beside the browser's own
    // (an empty name, an email that is not one).
    const typedPhone = phone.trim();
    const typedEmail = email.trim();
    const refused =
      typedPhone === "" && typedEmail === ""
        ? t.addressNeeded
        : typedPhone !== "" && !looksLikeSignInPhone(typedPhone)
          ? t.mobileNumberInvalid
          : null;
    setNote(refused === null ? null : { under: "phone", text: refused });
    if (!formRef.current?.checkValidity() || refused !== null) {
      focusFirstRefused(formRef.current);
      return;
    }
    const invitation = {
      ...(typedPhone !== "" && { phone: typedPhone }),
      ...(typedEmail !== "" && { email: typedEmail }),
      name,
      role,
    };
    // Who on the list already has each address, should the server refuse it as taken: the
    // refusal then names them.
    const holder = {
      phone: holderOf(people, "phone", typedPhone),
      email: holderOf(people, "email", typedEmail),
    };
    const key = JSON.stringify(invitation);
    if (minted.current?.key !== key) minted.current = { key, id: uuidv7() };
    invite.mutate(
      { id: minted.current.id, ...invitation },
      {
        onSuccess: (answer) => {
          if (answer.result === "rejected") {
            // The id is held elsewhere: nothing was written, and the next send takes a new one.
            if (answer.code === "id_conflict") {
              minted.current = null;
              setNote({ under: "phone", text: t.requestFailed });
              return;
            }
            setNote(
              answer.code === "company_closed"
                ? { under: "phone", text: t.companyClosed }
                : answer.code === "phone_taken"
                  ? {
                      under: "phone",
                      text:
                        holder.phone === undefined
                          ? t.phoneTaken
                          : t.phoneTakenBy(holder.phone),
                    }
                  : {
                      under: "email",
                      text:
                        holder.email === undefined
                          ? t.emailTaken
                          : t.emailTakenBy(holder.email),
                    },
            );
            return;
          }
          setPhone("");
          setEmail("");
          setName("");
          setRole("worker");
          setNote(null);
          minted.current = null;
          void refresh().then(() => onDone(answer.user.id));
        },
      },
    );
  };
  return (
    <form id={formId} aria-label={t.addPerson} ref={formRef} noValidate onSubmit={submit}>
      <div className={styles.inviteGrid}>
        <Field
          id="invite-phone"
          label={t.mobileNumber}
          error={note?.under === "phone" ? note.text : null}
        >
          <input
            id="invite-phone"
            className={controls.input}
            type="tel"
            autoComplete="off"
            maxLength={32}
            value={phone}
            onChange={(e) => {
              if (note?.under === "phone") setNote(null);
              setPhone(e.target.value);
            }}
          />
        </Field>
        <Field
          id="invite-email"
          label={t.email}
          error={note?.under === "email" ? note.text : null}
        >
          <input
            id="invite-email"
            className={controls.input}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => {
              // One of the two is needed: typing either answers that refusal.
              if (note !== null) setNote(null);
              setEmail(e.target.value);
            }}
          />
        </Field>
        <Field id="invite-name" label={t.name}>
          <input
            id="invite-name"
            className={controls.input}
            type="text"
            autoComplete="off"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field id="invite-role" label={t.role}>
          <select
            id="invite-role"
            className={controls.select}
            value={role}
            onChange={(e) => setRole(e.target.value as Roles)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t.roles[r]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className={`secondary ${controls.caption}`}>{t.inviteAddressHint}</p>
      <PanelFoot note={<Note text={invite.isError ? t.requestFailed : null} />}>
        <WriteButton
          type="submit"
          form={formId}
          className={controls.primary}
          pending={invite.isPending}
        >
          {t.invite}
        </WriteButton>
      </PanelFoot>
    </form>
  );
}

function PeopleTable({
  loading,
  rows,
  current,
  onOpen,
  empty,
}: {
  loading: boolean;
  rows: Rows;
  // The person open beside the list.
  current: string | undefined;
  onOpen: (userId: string) => void;
  empty: string;
}) {
  const { t } = useStrings();
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: t.name,
      cell: (row) => row.name,
      open: (row) => ({
        label: t.personPanel.open(row.name),
        onOpen: () => onOpen(row.id),
      }),
    },
    {
      // The two addresses a person signs in with, each in its own column where the window has
      // the room.
      key: "phone",
      header: t.mobileNumber,
      empty: (row) => row.signInPhone === null,
      cell: (row) =>
        row.signInPhone === null ? (
          ""
        ) : (
          <span className={table.whole}>{signInPhone(row.signInPhone)}</span>
        ),
    },
    {
      key: "email",
      header: t.email,
      under: { column: "name", named: t.both.nameEmail },
      empty: (row) => row.email === null,
      cell: (row) => <Email address={row.email ?? ""} />,
    },
    { key: "role", header: t.role, cell: (row) => t.roles[row.role] },
    {
      key: "status",
      header: t.status,
      cell: (row) => <Standing row={row} />,
    },
  ];
  return (
    <DataTable
      caption={t.people}
      columns={columns}
      loading={loading}
      rows={rows}
      rowKey={(row) => row.id}
      current={current}
      empty={empty}
    />
  );
}

function PersonPanel({
  row,
  keys,
  onClose,
}: {
  row: Row;
  keys: readonly string[];
  onClose: () => void;
}) {
  return (
    <SidePanel
      title={row.name}
      onClose={onClose}
      keys={keys}
      returnTo={row.id}
      opensAt="top"
    >
      <Person key={row.id} row={row} />
    </SidePanel>
  );
}

function Person({ row }: { row: Row }) {
  const { t } = useStrings();
  return (
    <>
      <p className={`secondary ${styles.line}`}>
        {t.roles[row.role]} · {statusOf(t, row)}
        {/* Their email, once, under their name: not again among the numbers. */}
        {row.email !== null && <span className={styles.email}>{row.email}</span>}
      </p>
      <Numbers row={row} />
      <p className={styles.line}>
        <Link href={`/hours?person=${row.id}`}>{t.personPanel.theirWeek}</Link>
      </p>
      <EditorSection heading={t.personPanel.invitation}>
        <p className={styles.standing}>
          <Standing row={row} />
        </p>
        {row.invited && row.deactivatedAt === null && (
          <>
            <p className="secondary">{t.personPanel.invitationExplain}</p>
            <Invitation row={row} />
          </>
        )}
        <Sends row={row} />
      </EditorSection>
      <Addresses row={row} />
      <Role row={row} />
      <Location row={row} />
      {row.role === "worker" && <Arrival row={row} />}
      <EditorFooter>
        <Access row={row} />
      </EditorFooter>
    </>
  );
}

// Their numbers, each a link that opens WhatsApp: the one they sign in with, and the contact
// phone they gave themselves when it is another.
function Numbers({ row }: { row: Row }) {
  const { t } = useStrings();
  const contact = row.phone !== null && row.phone !== row.signInPhone ? row.phone : null;
  return (
    <EditorSection heading={t.personPanel.numbers}>
      {row.signInPhone === null && contact === null ? (
        <p className="secondary">{t.personPanel.noNumber}</p>
      ) : (
        <ul className={styles.numbers}>
          {row.signInPhone !== null && (
            <li>
              <a
                href={whatsAppLink(row.signInPhone) ?? undefined}
                target="_blank"
                rel="noreferrer"
              >
                {t.personPanel.signInNumber(signInPhone(row.signInPhone))}
                {/* Where it leads, said: a chat, not a call. */}
                {" · WhatsApp"}
              </a>
            </li>
          )}
          {contact !== null && (
            <li>
              <a
                href={whatsAppLink(contact) ?? undefined}
                target="_blank"
                rel="noreferrer"
              >
                {t.personPanel.contactNumber(contact)}
                {" · WhatsApp"}
              </a>
            </li>
          )}
        </ul>
      )}
    </EditorSection>
  );
}

// The page's address does not change under it.
const unchanging = () => () => undefined;

// The invitation by WhatsApp or by email. By WhatsApp the admin sends the ready message from
// their own phone: Send by WhatsApp opens it, Copy takes the words. Each is noted with who
// and when, and the invitation stays Not sent until the admin presses I sent it: TRADER
// cannot see a message leave the admin's phone. By email TRADER sends the same words
// itself, and says how that went.
function Invitation({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const company = useQuery(trpc.company.get.queryOptions());
  const origin = useSyncExternalStore(
    unchanging,
    () => window.location.origin,
    () => null,
  );
  const [note, setNote] = useState<{ text: string; saved: boolean } | null>(null);
  // What the admin did with the words: noted, and the list says where that leaves it. A
  // copy or an opening that is not noted costs the record and nothing else, so it fails
  // quietly; "I sent it" is what makes the invitation sent, so its failure is said, and it
  // keeps its id until it is answered, so a retry is the same note.
  const [sentId, setSentId] = useState(() => uuidv7());
  const noted = useMutation(
    trpc.people.noteInvitation.mutationOptions({
      onSuccess: async (answer, input) => {
        if (input.act !== "sent") return refresh();
        setSentId(uuidv7());
        if (answer.result === "rejected") {
          setNote({ saved: false, text: t.personPanel.refused[answer.code] });
          return refresh();
        }
        // Said on the server's answer. The button that was pressed leaves with the
        // status it changed: the focus goes to the one that stays beside it.
        setNote({ saved: true, text: t.personPanel.markedSent });
        await refresh();
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>("[data-copy-invitation]")?.focus(),
        );
      },
      onError: (_error, input) => {
        if (input.act === "sent") setNote({ saved: false, text: t.requestFailed });
      },
    }),
  );
  // An emailed send keeps its id until it is answered, so a retry is the same send.
  const [emailId, setEmailId] = useState(() => uuidv7());
  const emailed = useMutation(
    trpc.people.sendInvitation.mutationOptions({
      onSuccess: async (answer) => {
        setEmailId(uuidv7());
        const went =
          answer.result === "sent" ||
          (answer.result === "duplicate" && answer.outcome === "sent");
        setNote({
          saved: went,
          text: went
            ? t.personPanel.emailed(row.email ?? "")
            : answer.result === "failed"
              ? t.invoices.sendFailures[answer.failure]
              : answer.result === "rejected"
                ? t.personPanel.refused[answer.code]
                : t.invoices.sendFailed,
        });
        await refresh();
      },
      onError: () => setNote({ saved: false, text: t.requestFailed }),
    }),
  );
  if (origin === null || company.data === undefined) return null;
  const text =
    row.signInPhone === null
      ? null
      : invitationText({
          name: row.name,
          company: company.data.name,
          url: `${origin}/get`,
        });
  const did = (act: "copied" | "opened" | "sent") =>
    noted.mutate({ id: act === "sent" ? sentId : uuidv7(), userId: row.id, act });
  // The last WhatsApp note was a copy or an opening: say whether it went.
  const last = row.invitation.sends.find((send) => send.channel === "whatsapp");
  const asks =
    row.invitation.status === "not_sent" &&
    last !== undefined &&
    (last.outcome === "copied" || last.outcome === "opened");
  const link =
    row.signInPhone === null || text === null
      ? null
      : whatsAppLink(row.signInPhone, text);
  // The send that fits is the main button: saying a WhatsApp message went, once one was
  // copied or opened; else WhatsApp, which keeps its own look as the main action
  // (whatsapp-mark.tsx: its logo never sits on our red); else the email.
  const fitting = asks ? "sent" : link !== null ? "whatsapp" : "email";
  return (
    <>
      {text !== null && (
        <p className={`secondary ${styles.message}`} data-invitation>
          {text}
        </p>
      )}
      {row.email !== null && (
        <p className="secondary">{t.personPanel.emailGoesTo(row.email)}</p>
      )}
      <div className={controls.actions}>
        {link !== null && text !== null && (
          <>
            <a
              className={controls.secondary}
              href={link}
              target="_blank"
              rel="noreferrer"
              aria-label={t.personPanel.sendByWhatsApp}
              onClick={() => {
                setNote({ saved: true, text: t.personPanel.opened });
                did("opened");
              }}
            >
              <WhatsAppMark label={t.personPanel.sendByWhatsApp} height={20} />
            </a>
            <button
              data-copy-invitation
              type="button"
              className={controls.secondary}
              onClick={() =>
                void navigator.clipboard.writeText(text).then(
                  () => {
                    setNote({ saved: true, text: t.personPanel.copied });
                    did("copied");
                  },
                  () => setNote({ saved: false, text: t.requestFailed }),
                )
              }
            >
              {t.personPanel.copyInvitation}
            </button>
          </>
        )}
        {asks && (
          <WriteButton
            type="button"
            className={fitting === "sent" ? controls.primary : controls.secondary}
            pending={noted.isPending}
            onClick={() => {
              setNote(null);
              did("sent");
            }}
          >
            {t.personPanel.sentIt}
          </WriteButton>
        )}
        {row.email !== null && (
          <WriteButton
            type="button"
            className={fitting === "email" ? controls.primary : controls.secondary}
            pending={emailed.isPending}
            onClick={() => {
              setNote(null);
              emailed.mutate({ id: emailId, userId: row.id });
            }}
          >
            {t.personPanel.sendByEmail}
          </WriteButton>
        )}
      </div>
      <Note text={note?.text ?? null} tone={note?.saved ? "saved" : undefined} />
    </>
  );
}

// When the office invited them, and each time the invitation went out, newest first.
function Sends({ row }: { row: Row }) {
  const { t, f } = useStrings();
  const zone = useCompanyZone();
  const p = t.personPanel;
  const failures: Record<string, string | undefined> = t.invoices.sendFailures;
  return (
    <ul className={styles.sends}>
      {row.invitation.sends.map((send) => {
        const at = f.stamp(send.at, zone);
        return (
          <li key={send.id} className="secondary">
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
          </li>
        );
      })}
      <li className="secondary">{p.invitedOn(f.dayOf(row.invitedAt, zone))}</li>
    </ul>
  );
}

// The addresses a person signs in with. A worker's are changed here, one at a time; an
// admin's are the owner's to change; a deactivated person's are left as they are.
function Addresses({ row }: { row: Row }) {
  const { t } = useStrings();
  const p = t.personPanel;
  return (
    <EditorSection heading={p.addresses}>
      {row.role === "admin" ? (
        <p className="secondary">{p.adminAddresses}</p>
      ) : row.deactivatedAt === null ? (
        <>
          <p className="secondary">{p.addressesExplain}</p>
          <Address row={row} kind="email" />
          <Address row={row} kind="sign_in_phone" />
          {/* Nobody is signed in as a person who has never signed in. */}
          {!row.invited && <SignOutEverywhere row={row} />}
        </>
      ) : (
        // Nothing to change here while deactivated: said, never an empty heading.
        <p className="secondary">{p.whileDeactivated}</p>
      )}
      <AddressChanges row={row} />
    </EditorSection>
  );
}

type AddressKind = "email" | "sign_in_phone";

// One address: the field, and the change, which asks first and says who will be able to
// sign in. An empty field takes the address away. Saving what is already there is allowed:
// it is how a change that stopped half-way at the provider is finished.
function Address({ row, kind }: { row: Row; kind: AddressKind }) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const refresh = useRefresh();
  const shown = (value: string | null) =>
    value === null ? "" : kind === "email" ? value : signInPhone(value);
  const current = kind === "email" ? row.email : row.signInPhone;
  const [typed, setTyped] = useState(shown(current));
  const [note, setNote] = useState<{ text: string; saved: boolean } | null>(null);
  // The server's refusal of the address itself: under the field, which takes the focus,
  // as the invite form's is. A request that failed is no fault of the field's and stays
  // a note.
  const [refused, setRefused] = useState<string | null>(null);
  // Counts the edits of the field: a question already asked was about another value, and
  // is withdrawn.
  const [edits, setEdits] = useState(0);
  const id = `address-${kind}-${row.id}`;
  const refuse = (text: string) => {
    setRefused(text);
    document.getElementById(id)?.focus();
  };
  type Answer =
    | { result: "changed" | "unchanged" | "matched"; user: Row }
    | { result: "rejected"; code: keyof typeof p.addressRefused };
  // Who on the list holds the address sent, should the server refuse it as taken: the
  // refusal names them, as the invite form's does.
  const people = usePeople();
  const answered = async (
    answer: Answer,
    asked: { email?: string | null; phone?: string | null },
  ) => {
    if (answer.result === "rejected") {
      const holder =
        answer.code === "email_taken" || answer.code === "phone_taken"
          ? holderOf(
              people.data ?? [],
              kind === "email" ? "email" : "phone",
              asked.email ?? asked.phone ?? "",
              row.id,
            )
          : undefined;
      refuse(
        holder === undefined
          ? p.addressRefused[answer.code]
          : kind === "email"
            ? p.emailTakenBy(holder)
            : p.phoneTakenBy(holder),
      );
      return;
    }
    setTyped(shown(kind === "email" ? answer.user.email : answer.user.signInPhone));
    setNote({
      saved: true,
      text:
        answer.result === "changed"
          ? p.addressChanged
          : answer.result === "matched"
            ? p.addressMatched
            : t.unchanged,
    });
    await refresh();
  };
  // An address the server would not read is said under the field; anything else failed.
  const failed = (error: { data?: { code?: string } | null }) =>
    error.data?.code === "BAD_REQUEST"
      ? refuse(kind === "email" ? p.emailInvalid : t.mobileNumberInvalid)
      : setNote({ saved: false, text: t.requestFailed });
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
    <div className={styles.addressField}>
      <Field
        id={id}
        label={kind === "email" ? t.email : p.signInNumberField}
        error={refused}
      >
        <input
          id={id}
          className={controls.input}
          type={kind === "email" ? "email" : "tel"}
          autoComplete="off"
          maxLength={kind === "email" ? 254 : 32}
          value={typed}
          // Enter presses the field's own button, which asks before it changes anything.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            e.currentTarget
              .closest(`.${styles.addressField}`)
              ?.querySelector<HTMLButtonElement>("button")
              ?.click();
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
          label={kind === "email" ? p.changeEmail : p.changeNumber}
          effect={
            value === null
              ? p.removeEffect(row.name, shown(current))
              : same
                ? p.sameEffect(row.name, value)
                : p.changeEffect(row.name, value)
          }
          disabled={setEmail.isPending || setNumber.isPending}
          // The value's form is checked before the question states what it will do: an
          // address that is not one is refused at its field, and nothing is asked.
          guard={() => {
            if (value === null) {
              // Nothing typed where there is nothing: there is nothing to ask about.
              if (same) setNote({ saved: true, text: t.unchanged });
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
        <Note text={note?.text ?? null} tone={note?.saved ? "saved" : undefined} />
      </div>
    </div>
  );
}

// Their phone was lost and its number stays theirs: every sign-in of theirs is ended and no
// address changes. A press that failed may have ended some of it, and is safe to repeat.
function SignOutEverywhere({ row }: { row: Row }) {
  const { t } = useStrings();
  const p = t.personPanel;
  const trpc = useTRPC();
  const [note, setNote] = useState<{ text: string; saved: boolean } | null>(null);
  const signOut = useMutation(
    trpc.people.signOutEverywhere.mutationOptions({
      onSuccess: (answer) =>
        setNote(
          answer.result === "signed_out"
            ? { saved: true, text: p.signedOut }
            : { saved: false, text: p.signOutRefused[answer.code] },
        ),
      onError: () => setNote({ saved: false, text: p.signOutFailed }),
    }),
  );
  return (
    <div className={`${styles.addressField} ${controls.act}`}>
      <DestructiveAction
        plain
        label={p.signOutEverywhere}
        effect={p.signOutEffect(row.name)}
        disabled={signOut.isPending}
        onConfirm={() => {
          setNote(null);
          signOut.mutate({ userId: row.id });
        }}
      />
      <Note text={note?.text ?? null} tone={note?.saved ? "saved" : undefined} />
    </div>
  );
}

// Each time the office changed one of their addresses, newest first.
function AddressChanges({ row }: { row: Row }) {
  const { t, f } = useStrings();
  const zone = useCompanyZone();
  if (row.addressChanges.length === 0) return null;
  return (
    <ul className={styles.sends}>
      {row.addressChanges.map((change) => {
        const words = t.personPanel.addressWas[change.field];
        const at = f.stamp(change.at, zone);
        const shown = (value: string) =>
          change.field === "email" ? value : signInPhone(value);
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
const noteOf = (t: Catalog, answer: { result: string; code?: string }) =>
  answer.result === "rejected"
    ? answer.code === "on_the_clock"
      ? t.personPanel.onTheClock
      : t.lastAdmin
    : answer.result === "unchanged"
      ? t.unchanged
      : t.saved;

// The role: the other one is offered. Making an admin says what that gives, and that their
// coming shifts go, before it does it; making a worker of an admin is refused by the
// server for the last one.
function Role({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const [note, setNote] = useState<{ text: string; saved: boolean } | null>(null);
  // The signed-in admin's own row: their own role is not changed from here, so nobody
  // takes away their own office by a press.
  const me = useQuery(trpc.me.get.queryOptions());
  const own = me.data?.id === row.id;
  const setRoleCall = useMutation(
    trpc.people.setRole.mutationOptions({
      onSuccess: async (answer) => {
        // A person made an admin loses their coming shifts: the note says how many.
        setNote({
          text:
            answer.result === "updated" && answer.user.role === "admin"
              ? t.personPanel.madeAdmin(answer.shiftsRemoved)
              : noteOf(t, answer),
          saved: answer.result === "updated",
        });
        await refresh();
        // Make an admin and Make a worker take each other's place: the focus follows to
        // the one now standing there, as it does for Deactivate and Reactivate.
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>("[data-role-act] button")?.focus(),
        );
      },
      onError: () => setNote({ text: t.requestFailed, saved: false }),
    }),
  );
  const other: Roles = ROLES.find((r) => r !== row.role) ?? "worker";
  return (
    <EditorSection heading={t.role}>
      <p className="body">{t.roles[row.role]}</p>
      <div className={controls.act}>
        {other === "admin" ? (
          <div data-role-act>
            <DestructiveAction
              plain
              label={t.personPanel.makeAdmin}
              effect={t.personPanel.makeAdminEffect(row.name)}
              disabled={setRoleCall.isPending || row.deactivatedAt !== null}
              onConfirm={() => setRoleCall.mutate({ userId: row.id, role: "admin" })}
            />
            {row.deactivatedAt !== null && (
              // A disabled button says why.
              <p className="secondary">{t.personPanel.whileDeactivated}</p>
            )}
          </div>
        ) : own ? (
          <p className="secondary">{t.personPanel.ownRole}</p>
        ) : (
          // It takes the office away: asked first, as making an admin is.
          <div data-role-act>
            <DestructiveAction
              plain
              label={t.personPanel.makeWorker}
              effect={t.personPanel.makeWorkerEffect(row.name)}
              disabled={setRoleCall.isPending}
              onConfirm={() => setRoleCall.mutate({ userId: row.id, role: "worker" })}
            />
          </div>
        )}
        <Note text={note?.text ?? null} tone={note?.saved ? "saved" : undefined} />
      </div>
    </EditorSection>
  );
}

const LOCATION = ["company", "on", "off"] as const;
type LocationChoice = (typeof LOCATION)[number];
const choiceOf = (stamps: boolean | null): LocationChoice =>
  stamps === null ? "company" : stamps ? "on" : "off";

// Whether this person's taps are stamped with a location: as the company, on, or off. What is
// sent is a change, never what the panel happened to show, and it stops where another screen
// set it meanwhile.
function Location({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const section = useRef<HTMLElement>(null);
  const form = useRecordForm<Pick<Row, "locationStamps">, { stamps: string }>(
    row,
    (r) => ({ stamps: choiceOf(r.locationStamps) }),
    (r) => ({ stamps: t.personPanel.locationAs[choiceOf(r.locationStamps)] }),
  );
  const { opened, typed } = form;
  const [note, setNote] = useState<string | null>(null);
  const save = useMutation(
    trpc.people.setLocationStamps.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") form.answer(answer.user, ["stamps"]);
        else {
          form.answer(answer.user);
          setNote(t.saved);
        }
        await refresh();
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const send = () => {
    setNote(null);
    if (form.press(section.current).length === 0) return setNote(t.unchanged);
    save.mutate({
      userId: row.id,
      locationStamps: typed.stamps === "company" ? null : typed.stamps === "on",
      seen: { locationStamps: opened.locationStamps },
    });
  };
  const id = `location-${row.id}`;
  return (
    <EditorSection ref={section} heading={t.personPanel.location}>
      <p className="secondary">{t.personPanel.locationExplain}</p>
      <Field id={id} label={t.personPanel.location} error={form.errors.stamps}>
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
              {t.personPanel.locationAs[c]}
            </option>
          ))}
        </select>
      </Field>
      <div className={controls.act}>
        <WriteButton
          type="button"
          className={controls.secondary}
          pending={save.isPending}
          onClick={send}
        >
          {t.personPanel.saveLocation}
        </WriteButton>
        <Note text={form.stopped ?? note} />
      </div>
    </EditorSection>
  );
}

// Whether the clock by notification is on for this worker: off until an admin turns it on.
// Their phone asks them before it starts, and nothing tells the office what it answered. An
// admin never clocks, so the section is a worker's alone and the server refuses it for one.
// Untouched, it sends nothing. With only two answers, a change made meanwhile on another
// screen is the one asked for here or the one shown, so there is nothing to stop at.
function Arrival({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const form = useRecordForm<Pick<Row, "arrivalOffer">, { offer: string }>(row, (r) => ({
    offer: r.arrivalOffer ? "on" : "off",
  }));
  const { offer } = form.typed;
  const [note, setNote] = useState<string | null>(null);
  const save = useMutation(
    trpc.people.setArrival.mutationOptions({
      onSuccess: async (answer) => {
        if (answer.result === "rejected") setNote(t.requestFailed);
        else {
          form.answer(answer.user);
          setNote(t.saved);
        }
        await refresh();
      },
      onError: () => setNote(t.requestFailed),
    }),
  );
  const send = () => {
    setNote(null);
    if (form.press(null).length === 0) return setNote(t.unchanged);
    save.mutate({ userId: row.id, arrivalOffer: offer === "on" });
  };
  const id = `arrival-${row.id}`;
  return (
    <EditorSection heading={t.personPanel.arrival}>
      <p className="secondary">{t.personPanel.arrivalExplain}</p>
      <Field id={id} label={t.personPanel.arrival}>
        <select
          id={id}
          className={controls.select}
          value={offer}
          onChange={(e) => {
            setNote(null);
            form.type({ offer: e.target.value });
          }}
        >
          {(["on", "off"] as const).map((c) => (
            <option key={c} value={c}>
              {t.personPanel.locationAs[c]}
            </option>
          ))}
        </select>
      </Field>
      <div className={controls.act}>
        <WriteButton
          type="button"
          className={controls.secondary}
          pending={save.isPending}
          onClick={send}
        >
          {t.save}
        </WriteButton>
        <Note text={note} />
      </div>
    </EditorSection>
  );
}

// Deactivation, last and alone in the panel's footer; reactivation in its place.
function Access({ row }: { row: Row }) {
  const { t } = useStrings();
  const trpc = useTRPC();
  const refresh = useRefresh();
  const [note, setNote] = useState<string | null>(null);
  const answered = async (answer: { result: string }) => {
    setNote(noteOf(t, answer));
    await refresh();
    // Deactivate and Reactivate take each other's place: the focus follows to the one now
    // standing there, the person's state said beside it.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-access] button")?.focus(),
    );
  };
  const failed = () => setNote(t.requestFailed);
  const deactivate = useMutation(
    trpc.people.deactivate.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const reactivate = useMutation(
    trpc.people.reactivate.mutationOptions({ onSuccess: answered, onError: failed }),
  );
  const busy = deactivate.isPending || reactivate.isPending;
  return (
    <>
      <div data-access className={styles.access}>
        {row.deactivatedAt === null ? (
          <DestructiveAction
            label={t.deactivate}
            effect={t.deactivatePersonEffect(row.name)}
            disabled={busy}
            onConfirm={() => deactivate.mutate({ userId: row.id })}
          />
        ) : (
          <WriteButton
            type="button"
            className={`${controls.secondary} ${table.stretch}`}
            pending={busy}
            onClick={() => reactivate.mutate({ userId: row.id })}
          >
            {t.reactivate}
          </WriteButton>
        )}
      </div>
      <Note text={note} />
    </>
  );
}
