// The network as an entry of the catalogue asks for it (screens.ts), for one procedure, the
// others answered as always: `held` never answers it, `cut` refuses it, `gives` answers it in
// the server's place. A request may carry several calls (tRPC's batch): held or cut it goes
// whole, as a network takes it; of one with an answer given, the rest is the server's own.
//
// An answer given has the API's own type, so it is one the server could say. A write answered
// so is never sent, and writes nothing on any database. A read is sent, and what the server
// said is handed over to be changed.
import type { Page, Route } from "@playwright/test";
import type { AppRouter } from "@trader/api";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import superjson, { type SuperJSONResult } from "superjson";

import { ROLE_COOKIE } from "../src/app/role";
import type { Entry } from "./screens";

type Inputs = inferRouterInputs<AppRouter>;
type Outputs = inferRouterOutputs<AppRouter>;

// `<router>.<procedure>`, as a call's address names it.
export type Procedure = {
  [R in keyof Outputs]: `${R}.${keyof Outputs[R] & string}`;
}[keyof Outputs];
type At<T, P> = P extends `${infer R}.${infer N}`
  ? R extends keyof T
    ? N extends keyof T[R]
      ? T[R][N]
      : never
    : never
  : never;
export type Gives = {
  [P in Procedure]?: (input: At<Inputs, P>, said: At<Outputs, P>) => At<Outputs, P>;
};

const API = "/api/trpc/";
const callsIn = (url: URL) =>
  url.pathname.startsWith(API) ? url.pathname.slice(API.length).split(",") : [];
const asks = (names: readonly string[]) => (url: URL) =>
  callsIn(url).some((name) => names.includes(name));

async function give(route: Route, gives: Gives): Promise<void> {
  const request = route.request();
  const url = new URL(request.url());
  const write = request.method() === "POST";
  const sent = JSON.parse(
    (write ? request.postData() : url.searchParams.get("input")) ?? "{}",
  ) as Record<number, SuperJSONResult>;
  const said = write
    ? []
    : ((await (await route.fetch()).json()) as { result: { data: SuperJSONResult } }[]);
  const read = (data: SuperJSONResult | undefined) =>
    data === undefined ? undefined : superjson.deserialize(data);
  await route.fulfill({
    json: callsIn(url).map((name, i) => {
      const answer = gives[name as Procedure] as
        ((input: unknown, said: unknown) => unknown) | undefined;
      if (answer === undefined) return said[i];
      const data = answer(read(sent[i]), read(said[i]?.result.data));
      return { result: { data: superjson.serialize(data) } };
    }),
  });
}

// What `held` keeps, by page. Refused once the entry is done: let go, the browser would send
// it on, and a write kept back would be made.
const kept = new WeakMap<Page, Route[]>();
export async function refuseKept(page: Page): Promise<void> {
  const routes = kept.get(page) ?? [];
  kept.delete(page);
  await Promise.all(routes.map((route) => route.abort().catch(() => undefined)));
}

// `release` (reach.ts) lets it all go.
export async function network(
  page: Page,
  { held, cut, gives, unread }: Pick<Entry, "held" | "cut" | "gives" | "unread">,
): Promise<void> {
  if (held !== undefined)
    await page.route(asks([held]), (route) => {
      kept.set(page, [...(kept.get(page) ?? []), route]);
    });
  if (cut !== undefined) await page.route(asks([cut]), (route) => route.abort());
  if (gives !== undefined)
    await page.route(asks(Object.keys(gives)), (route) => give(route, gives));
  if (unread === true) {
    // The document asked for as a move within the office asks: the server then reads nothing
    // for it (server/first-read.tsx). And no role kept from the page before (role.ts).
    const context = page.context();
    await context.clearCookies({ name: ROLE_COOKIE });
    // Chrome no longer knows a document handed over here for one of this machine's own, and
    // keeps it from the machine's servers unless it is let.
    if (context.browser()?.browserType().name() === "chromium")
      await context.grantPermissions(["local-network-access"]);
    await page.route(
      () => true,
      async (route) => {
        const request = route.request();
        if (!request.isNavigationRequest()) return route.fallback();
        const headers = { ...request.headers(), "sec-fetch-dest": "empty" };
        await route.fulfill({ response: await route.fetch({ headers }) });
      },
    );
  }
}
