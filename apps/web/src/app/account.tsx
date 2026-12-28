"use client";

// The signed-in person in the header: their name, which opens a small menu with their
// settings, the other language and Sign out. `me.get` is the one query every role may call; while it is pending or refused the
// name is absent. Sign-out is the identity's own: the development route's form where that
// route answers, Clerk's where Clerk's provider is around
// the office (clerk-session.tsx), and absent on a server with neither.
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { DEV_SIGN_IN_PATH } from "../server/sign-in-paths";
import { ClerkHeaderRefused, ClerkSignOut } from "./clerk-session";
import controls from "./controls.module.css";
import styles from "./account.module.css";
import { ROOM_COOKIE, ROOM_COOKIE_MAX_AGE, roomText } from "./name-room";
import { useClerkOn, useNameRoom } from "./providers";
import { useStrings } from "./i18n";
import { KEYS_HELP_EVENT } from "./keyboard-rows";
import { LANGUAGES } from "./i18n/language";
import { blocking, refused } from "./failure";
import { firstName } from "./format";
import { useTRPC } from "./trpc";

export function Account({ signInHref }: { signInHref: string }) {
  const { t, language, setLanguage } = useStrings();
  const clerk = useClerkOn();
  const devSignIn = signInHref === DEV_SIGN_IN_PATH;
  const trpc = useTRPC();
  const path = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const open = menu.current;
      if (open?.open && !open.contains(e.target as Node)) open.open = false;
    };
    // Heard by the page and not by the menu: a press on the menu's own edge leaves the
    // focus on nothing, and Escape still closes it, with the focus back on the name.
    const escape = (e: KeyboardEvent) => {
      const open = menu.current;
      if (e.key !== "Escape" || !open?.open) return;
      open.open = false;
      open.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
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
  // Signed out only when the server says so: a refresh that failed keeps the name, and a
  // first read that failed says nothing of the session it does not know, as a first load.
  if (me.data === undefined && me.isError && !refused(me)) return null;
  if (blocking([me]) !== undefined || me.data === undefined) {
    return (
      <div className={styles.account}>
        {clerk ? (
          <ClerkHeaderRefused className={styles.name} />
        ) : (
          <a className={styles.name} href={signInHref}>
            {t.signIn}
          </a>
        )}
      </div>
    );
  }
  // A choice made, or a press anywhere outside, closes the menu; a native disclosure
  // otherwise stays open over the screen it led to.
  const close = () => {
    if (menu.current === null) return;
    menu.current.open = false;
    // The focus stays on the person's name, not on a link the menu has just hidden.
    menu.current.querySelector("summary")?.focus();
  };
  // The person's name opens what is theirs: Settings, and Sign out. A native
  // disclosure: it opens by pointer, Enter or Space, and Escape closes it with the focus
  // back on the name.
  return (
    <details
      ref={menu}
      className={styles.account}
      // The focus moving on to another place closes it, as a press elsewhere does (above).
      // Lost to nothing it closes nothing: Safari gives a pressed link or button no focus,
      // and what is pressed must still be there when the press lands.
      onBlur={(e) => {
        const to = e.relatedTarget;
        if (to !== null && !e.currentTarget.contains(to)) e.currentTarget.open = false;
      }}
    >
      <summary className={styles.name} title={t.account}>
        <span className={styles.nameText}>{me.data.name}</span>
        {/* At phone width the first name alone, kept whole beside the company's. */}
        <span className={styles.firstName}>{firstName(me.data.name)}</span>
      </summary>
      <div className={styles.menu}>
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
            className={controls.textAction}
            onClick={() => {
              close();
              setLanguage(l);
            }}
          >
            {t.languages[l]}
          </button>
        ))}
        <button
          type="button"
          className={controls.textAction}
          onClick={() => {
            close();
            document.dispatchEvent(new Event(KEYS_HELP_EVENT));
          }}
        >
          {t.keys.open}
        </button>
        {clerk && <ClerkSignOut />}
        {devSignIn && (
          <form method="post" action={DEV_SIGN_IN_PATH}>
            <input type="hidden" name="intent" value="signout" />
            <button type="submit" className={controls.textAction}>
              {t.signOut}
            </button>
          </form>
        )}
      </div>
    </details>
  );
}
