"use client";

// The signed-in person in the header: their name, which opens a small menu. It says who is
// signed in and as what, then holds their settings, the other language and the list of keys,
// and Sign out apart under a line. `me.get` is the one query every role may call; while it
// is pending or refused the name is absent. Sign-out is the identity's own: the development
// route's form where that route answers, Clerk's where Clerk's provider is around the office
// (clerk-session.tsx), and absent on a server with neither.
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { DEV_SIGN_IN_PATH } from "../server/sign-in-paths";
import { ClerkSignOut } from "./clerk-session";
import styles from "./account.module.css";
import header from "./header.module.css";
import { ROOM_COOKIE, ROOM_COOKIE_MAX_AGE, roomText } from "./name-room";
import { useClerkOn, useNameRoom } from "./providers";
import { useStrings } from "./i18n";
import { KEYS_HELP_EVENT } from "./keyboard-rows";
import { LANGUAGES } from "./i18n/language";
import { firstName } from "./format";
import { letAllGo, mayLeave } from "./leave-guard";
import { closesOnly } from "./press";
import { useTRPC } from "./trpc";

export function Account({ signInHref }: { signInHref: string }) {
  const { t, language, setLanguage } = useStrings();
  const clerk = useClerkOn();
  const devSignIn = signInHref === DEV_SIGN_IN_PATH;
  const trpc = useTRPC();
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (e: Event) => {
      const open = menu.current;
      if (!open?.open || open.contains(e.target as Node)) return;
      open.open = false;
      closesOnly(e);
    };
    // Heard by the page and not by the menu: a press on the menu's own edge leaves the
    // focus on nothing, and Escape still closes it, with the focus back on the name.
    const escape = (e: KeyboardEvent) => {
      const open = menu.current;
      if (e.key !== "Escape" || !open?.open) return;
      open.open = false;
      open.querySelector("summary")?.focus();
    };
    // The focus arriving at another place closes it as a press there does: Tab past its last
    // line, or the search opened by its keys, from wherever the focus was. Lost to nothing it
    // closes nothing: Safari gives a pressed link or button no focus, and what is pressed
    // must still be there when the press lands.
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const me = useQuery(trpc.me.get.queryOptions());
  const room = useNameRoom();
  // The room the name takes, kept for the next page's first paint (name-room.ts): the
  // width at this breakpoint is measured, the other is kept as it was.
  const name = me.data?.name;
  useEffect(() => {
    const drawn = menu.current;
    if (name === undefined || drawn === null) return;
    const width = Math.round(drawn.getBoundingClientRect().width);
    const narrow = window.matchMedia("(width < 768px)").matches;
    const next = roomText({
      wide: narrow ? (room?.wide ?? 0) : width,
      narrow: narrow ? width : (room?.narrow ?? 0),
    });
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${ROOM_COOKIE}=${next}; Path=/; Max-Age=${ROOM_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  }, [name, room]);
  // Before the name comes, its place is held as wide as it last was, so the search beside
  // it stands where it will stay. A width is an attribute here: the office's policy admits
  // no inline style.
  if (me.isPending) {
    if (room === null) return null;
    return (
      <div className={`${styles.account} ${styles.room}`} aria-hidden="true">
        <svg className={styles.roomWide} width={room.wide} height={1} />
        <svg className={styles.roomNarrow} width={room.narrow} height={1} />
      </div>
    );
  }
  // A refresh that failed keeps the name, and a first read that failed says nothing of a
  // person it does not know. A read refused for want of one takes the office off the page
  // (session-gate.tsx).
  if (me.data === undefined) return null;
  // A choice made, or a press anywhere outside, which does nothing else to the page
  // (press.ts), closes the menu; a native disclosure otherwise stays open over the screen it
  // led to.
  const close = () => {
    if (menu.current === null) return;
    menu.current.open = false;
    // The focus stays on the person's name, not on a link the menu has just hidden.
    menu.current.querySelector("summary")?.focus();
  };
  // A native disclosure: it opens by pointer, Enter or Space, and Escape closes it with the
  // focus back on the name.
  return (
    <details ref={menu} className={styles.account}>
      <summary
        className={`${styles.name} ${header.opens}`}
        title={t.account}
        // After a press Safari's Tab begins at the words inside the name, and stays on it
        // until the name has the focus anew.
        onClick={(e) => {
          if (e.detail === 0) return;
          e.currentTarget.blur();
          e.currentTarget.focus();
        }}
      >
        <span className={styles.nameText}>{me.data.name}</span>
        {/* At phone width the first name alone, kept whole beside the company's. */}
        <span className={styles.firstName}>{firstName(me.data.name)}</span>
      </summary>
      <div className={styles.menu}>
        <p className={`secondary ${styles.who}`}>
          {`${me.data.name} · ${t.roles[me.data.role]}`}
        </p>
        <Link
          href="/settings"
          onClick={close}
          className={`${styles.item} ${path === "/settings" ? styles.current : ""}`}
          aria-current={path === "/settings" ? "page" : undefined}
        >
          {me.data.role === "worker" ? t.settings.me : t.settings.title}
        </Link>
        {/* The other language, under its own name and marked as that language, so a
            person who cannot read this one still finds theirs. */}
        {LANGUAGES.filter((l) => l !== language).map((l) => (
          <button
            key={l}
            type="button"
            lang={l}
            className={styles.item}
            onClick={() => {
              close();
              setLanguage(l);
            }}
          >
            {t.languages[l]}
          </button>
        ))}
        {/* Everywhere but on a phone, which has no keys to name. It names none of its own:
            `?` opens the list in a table alone (keyboard-rows.tsx). */}
        <button
          type="button"
          className={`${styles.item} ${styles.keys}`}
          onClick={() => {
            close();
            document.dispatchEvent(new Event(KEYS_HELP_EVENT));
          }}
        >
          {t.keys.open}
        </button>
        {(clerk || devSignIn) && (
          <div className={styles.apart}>
            {clerk && <ClerkSignOut className={styles.item} />}
            {devSignIn && (
              <form
                method="post"
                action={DEV_SIGN_IN_PATH}
                // Asked about first, as Clerk's is (clerk-sign-out.ts).
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const go = () => {
                    letAllGo();
                    form.submit();
                  };
                  if (mayLeave(DEV_SIGN_IN_PATH, window.location.href, go)) go();
                }}
              >
                <input type="hidden" name="intent" value="signout" />
                <button type="submit" className={styles.item}>
                  {t.signOut}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
