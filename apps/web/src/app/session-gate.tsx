"use client";

// The office is drawn for somebody the API answers, and this is where it hears that there is
// nobody: the first call refused for want of a user, a read or a write, whichever screen's it
// was. The office leaves the page at once, its header and every row with it, and the browser
// goes to /signed-out ((auth)/signed-out/page.tsx), told which address to open again and
// whether something typed is lost. A page opened with nobody signed in draws nothing of the
// office on the way there: until `me.get` has answered there is no office to draw. A page the
// server read for a signed-in person comes with that answer (server/first-read.tsx).
//
// A fresh page, not a move within this one: everything this browser holds of the last person,
// the rows, the pages Next keeps for Back, goes with it. Somebody who pressed Sign out and
// came Back is taken to plain sign-in, and promised nothing.
import { useQuery, useQueryClient, type Query } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { SIGN_IN_PATH, signedOutFrom } from "../server/sign-in-paths";
import { ClerkRefusal } from "./clerk-session";
import { signedOutOnPurpose } from "./clerk-sign-out";
import { codeOf } from "./error-code";
import { useClerkOn } from "./providers";
import { useTRPC } from "./trpc";
import { watchTyping } from "./unsaved-typing";

const isNobody = (error: unknown) => codeOf(error) === "UNAUTHORIZED";
const nobody = (query: Query) => isNobody(query.state.error);

export function SessionGate({ children }: { children: ReactNode }) {
  const clerk = useClerkOn();
  const queryClient = useQueryClient();
  const trpc = useTRPC();
  const me = useQuery(trpc.me.get.queryOptions());
  const [left, setLeft] = useState(false);
  // A write's refusal stays with its form, so it is heard as it comes, and forgotten where the
  // person turns out to be signed in.
  const [refusedWrite, setRefusedWrite] = useState(false);
  const refusedRead = useSyncExternalStore(
    useCallback((told) => queryClient.getQueryCache().subscribe(told), [queryClient]),
    () => queryClient.getQueryCache().getAll().some(nobody),
    () => false,
  );

  // Whether something typed is lost is asked as the refusal arrives: a screen that was
  // refused takes its form away before this one is drawn again.
  const lost = useRef(false);
  useEffect(() => {
    const typing = watchTyping(document);
    // The writes sent with something typed: Schedule's panel is gone before the answer comes.
    const typed = new WeakSet<object>();
    const stopReads = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && nobody(event.query)) {
        lost.current ||= typing.unsaved();
      }
    });
    const stopWrites = queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== "updated") return;
      const { action, mutation } = event;
      if (action.type === "pending" && typing.unsaved()) typed.add(mutation);
      if (action.type === "success") typing.saved();
      if (action.type !== "error" || !isNobody(action.error)) return;
      lost.current ||= typed.has(mutation) || typing.unsaved();
      setRefusedWrite(true);
    });
    return () => {
      stopReads();
      stopWrites();
      typing.stop();
    };
  }, [queryClient]);

  const leave = useCallback(() => setLeft(true), []);
  const stay = useCallback(() => {
    lost.current = false;
    setRefusedWrite(false);
  }, []);
  // Once the screen is gone, and with it the question it asks before it is left: there is
  // nothing to stay for.
  useEffect(() => {
    if (!left) return;
    const { pathname, search } = window.location;
    window.location.replace(
      signedOutOnPurpose()
        ? SIGN_IN_PATH
        : signedOutFrom(`${pathname}${search}`, lost.current),
    );
  }, [left]);
  // Once answered it stays so: the office asks again as it is drawn, and a failed read is
  // pending meanwhile. Closed for that, the gate would take away what asks, and never settle.
  const answered = me.data !== undefined || (me.isFetched && !isNobody(me.error));
  return (
    <>
      {(refusedRead || refusedWrite) &&
        (clerk ? <ClerkRefusal leave={leave} stay={stay} /> : <Refusal leave={leave} />)}
      {!left && answered && children}
    </>
  );
}

function Refusal({ leave }: { leave: () => void }) {
  useEffect(leave, [leave]);
  return null;
}
