"use client";

// Today's screen for the role signed in (page.tsx): a worker's own day, or the office's.
// Anyone not known to be a worker is drawn the office's, which the API then answers.
import { useRole } from "../../use-role";
import { TodayScreen } from "./today-screen";
import { WorkerToday } from "./worker-today";

export function TodayByRole({ signInHref }: { signInHref: string }) {
  return useRole() === "worker" ? (
    <WorkerToday signInHref={signInHref} />
  ) : (
    <TodayScreen signInHref={signInHref} />
  );
}
