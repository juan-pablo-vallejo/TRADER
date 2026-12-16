// The staging suite's sign-in tickets (e2e/tickets.ts) and where the key that makes them
// may be named. No Clerk, no network.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import {
  CLERK_API,
  mintForWorkflow,
  mintTicket,
  missingSettings,
  SUITE_SETTINGS,
  TICKET_SECONDS,
} from "../e2e/tickets";

// Two of Clerk's fictional numbers, as a run would be given them.
const ADMIN_PHONE = "+14015550100";
const WORKER_PHONE = "+14015550101";
const SETTINGS = {
  E2E_ADMIN_PHONE: ADMIN_PHONE,
  E2E_WORKER_PHONE: WORKER_PHONE,
};

const KEY = "sk_test_abcDEF123";
const TICKET = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyXzEifQ.c2lnbmF0dXJl";
const user = (id: string, ...numbers: string[]) => ({
  id,
  phone_numbers: numbers.map((phone_number) => ({ phone_number })),
});

type Call = { url: string; init: RequestInit };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
// A stand-in for Clerk: the user list, then the token.
function clerk(users: unknown, token: unknown = { token: TICKET }) {
  const calls: Call[] = [];
  const send = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(url.includes("/sign_in_tokens") ? json(token) : json(users));
  }) as unknown as typeof fetch;
  return { calls, send };
}

describe("mintTicket", () => {
  it("asks Clerk for the one holder of the number, then for a short single ticket", async () => {
    const { calls, send } = clerk([user("user_admin1", ADMIN_PHONE)]);
    expect(await mintTicket({ secretKey: KEY, fetch: send }, ADMIN_PHONE)).toEqual({
      ok: true,
      ticket: TICKET,
    });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe(`${CLERK_API}/users?phone_number=%2B14015550100&limit=10`);
    expect(calls[0]!.init.method).toBe("GET");
    expect(calls[1]!.url).toBe(`${CLERK_API}/sign_in_tokens`);
    expect(calls[1]!.init.method).toBe("POST");
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({
      user_id: "user_admin1",
      expires_in_seconds: TICKET_SECONDS,
    });
    for (const { init } of calls) {
      expect(init.headers).toEqual({
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
      });
      expect(init.redirect).toBe("error");
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
    expect(TICKET_SECONDS).toBeLessThanOrEqual(600);
  });

  it("asks nothing with no key, a production key, or a number that could be a person's", async () => {
    const cases = [
      ["", ADMIN_PHONE, "key_not_set"],
      ["sk_live_abcDEF123", ADMIN_PHONE, "key_not_of_a_development_instance"],
      ["pk_test_abcDEF123", ADMIN_PHONE, "key_not_of_a_development_instance"],
      [KEY, "+14015551234", "number_not_fictional"],
      [KEY, "+14015550200", "number_not_fictional"],
      [KEY, "4015550100", "number_not_fictional"],
    ] as const;
    for (const [secretKey, phone, failure] of cases) {
      const { calls, send } = clerk([user("user_admin1", phone)]);
      expect(await mintTicket({ secretKey, fetch: send }, phone)).toEqual({
        ok: false,
        failure,
      });
      expect(calls).toHaveLength(0);
    }
  });

  it("makes no ticket unless exactly one user holds the number itself", async () => {
    const cases = [
      [[], "user_not_found"],
      // A filter Clerk ignored: somebody else comes back, and is not taken.
      [[user("user_other1", WORKER_PHONE)], "user_not_found"],
      [[user("user_a1", ADMIN_PHONE), user("user_b2", ADMIN_PHONE)], "user_ambiguous"],
      [{ data: [] }, "answer_unreadable"],
      [
        [{ id: "org_1", phone_numbers: [{ phone_number: ADMIN_PHONE }] }],
        "answer_unreadable",
      ],
    ] as const;
    for (const [users, failure] of cases) {
      const { calls, send } = clerk(users);
      expect(await mintTicket({ secretKey: KEY, fetch: send }, ADMIN_PHONE)).toEqual({
        ok: false,
        failure,
      });
      expect(calls.filter((c) => c.url.includes("sign_in_tokens"))).toHaveLength(0);
    }
  });

  it("reads a refusal, an unreachable Clerk and an unreadable answer as what they are", async () => {
    const refused = (() =>
      Promise.resolve(json({ errors: [] }, 401))) as unknown as typeof fetch;
    const down = (() => Promise.reject(new Error("no route"))) as unknown as typeof fetch;
    const noToken = clerk([user("user_admin1", ADMIN_PHONE)], { token: 7 }).send;
    for (const [send, failure] of [
      [refused, "clerk_refused"],
      [down, "clerk_unreachable"],
      [noToken, "answer_unreadable"],
    ] as const) {
      expect(await mintTicket({ secretKey: KEY, fetch: send }, ADMIN_PHONE)).toEqual({
        ok: false,
        failure,
      });
    }
  });
});

describe("mintForWorkflow", () => {
  // The two numbers are given unless a test takes one away.
  const run = async (given: Record<string, string>, users: unknown) => {
    const written: string[] = [];
    const said: string[] = [];
    const { calls, send } = clerk(users);
    const exit = await mintForWorkflow(
      { E2E_ADMIN_PHONE: ADMIN_PHONE, E2E_WORKER_PHONE: WORKER_PHONE, ...given },
      {
        fetch: send,
        write: (line) => written.push(line),
        say: (line) => said.push(line),
      },
    );
    return { exit, written, said, calls };
  };
  const both = [user("user_admin1", ADMIN_PHONE), user("user_worker1", WORKER_PHONE)];

  it("writes both tickets to the environment file and masks each before anything else", async () => {
    const { exit, written, said } = await run({ CLERK_SECRET_KEY: ` ${KEY}\n` }, both);
    expect(exit).toBe(0);
    expect(written).toEqual([
      `E2E_ADMIN_TICKET=${TICKET}`,
      `E2E_WORKER_TICKET=${TICKET}`,
    ]);
    expect(said.slice(0, 2)).toEqual([`::add-mask::${TICKET}`, `::add-mask::${TICKET}`]);
    // Beyond the mask commands, nothing said holds a ticket or the key.
    for (const line of said.slice(2)) {
      expect(line).not.toContain(TICKET);
      expect(line).not.toContain(KEY);
    }
  });

  it("writes neither ticket when one cannot be made, and says only why", async () => {
    const { exit, written, said } = await run({ CLERK_SECRET_KEY: KEY }, [both[0]]);
    expect(exit).toBe(1);
    expect(written).toEqual([]);
    expect(said.at(-1)).toBe(
      "sign-in ticket not made (E2E_WORKER_TICKET): user_not_found",
    );
    expect(said.join("\n")).not.toContain(KEY);
  });

  it("makes no ticket and asks Clerk nothing when a number is not given", async () => {
    for (const name of ["E2E_ADMIN_PHONE", "E2E_WORKER_PHONE"]) {
      const { exit, written, said, calls } = await run(
        { CLERK_SECRET_KEY: KEY, [name]: "" },
        both,
      );
      expect(exit).toBe(1);
      expect(calls).toEqual([]);
      expect(written).toEqual([]);
      expect(said).toEqual([`sign-in tickets not made: ${name} not set`]);
    }
  });
});

// The suite's two people have no default: a run that is not told both
// must stop, never go on as people nobody named.
describe("the suite's required settings", () => {
  it("names every setting left unset or blank, and none when all are given", () => {
    // Both, by name: a name dropped from the list is a check dropped from every run.
    expect([...SUITE_SETTINGS]).toEqual(["E2E_ADMIN_PHONE", "E2E_WORKER_PHONE"]);
    expect(missingSettings(SETTINGS)).toEqual([]);
    expect(missingSettings({})).toEqual([...SUITE_SETTINGS]);
    for (const name of SUITE_SETTINGS) {
      expect(missingSettings({ ...SETTINGS, [name]: "" })).toEqual([name]);
      expect(missingSettings({ ...SETTINGS, [name]: "  " })).toEqual([name]);
      expect(missingSettings({ ...SETTINGS, [name]: undefined })).toEqual([name]);
    }
  });

  // The suite itself, loaded by Playwright as a run loads it, with no browser started:
  // listing its tests is what fails when the file refuses to load.
  const list = (given: Record<string, string>) =>
    spawnSync(
      "pnpm",
      ["exec", "playwright", "test", "-c", "e2e/playwright.config.ts", "--list"],
      {
        cwd: join(__dirname, ".."),
        encoding: "utf8",
        env: {
          ...process.env,
          APP_URL: "https://staging.invalid",
          E2E_ADMIN_TICKET: "",
          E2E_WORKER_TICKET: "",
          ...given,
        },
      },
    );

  it("loads its five tests when told both people", () => {
    const listed = list(SETTINGS);
    expect(listed.stdout).toContain("Total: 5 tests in 1 file");
    expect(listed.status).toBe(0);
  }, 60_000);

  it.each(SUITE_SETTINGS)(
    "loads no test and exits red without %s",
    (name) => {
      const listed = list({ ...SETTINGS, [name]: "" });
      expect(listed.status).not.toBe(0);
      expect(`${listed.stdout}${listed.stderr}`).toContain(
        `refusing to run: ${name} not set`,
      );
      expect(listed.stdout).toContain("Total: 0 tests");
    },
    60_000,
  );
});

// The key is a secret of the `staging` environment. These hold the repository's side of
// that: where a secret is named, and what may start the job that holds it. The workflows
// are read as YAML, so a rule is about a job, a step or a trigger, never about a comment's
// words or the file's indentation.
describe("the workflows and the staging key", () => {
  type Step = {
    name?: string;
    id?: string;
    if?: string;
    uses?: string;
    run?: string;
    env?: Record<string, string>;
  };
  type Job = {
    needs?: string | string[];
    if?: string;
    environment?: string;
    concurrency?: { group: string; "cancel-in-progress": boolean | string };
    env?: Record<string, string>;
    steps: Step[];
  };
  type Workflow = {
    on: Record<string, { branches?: string[] } | null>;
    jobs: Record<string, Job>;
  };
  const root = join(__dirname, "../../..");
  const dir = join(root, ".github/workflows");
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  const workflow = (file: string) =>
    parse(readFileSync(join(dir, file), "utf8")) as Workflow;
  // Everything a workflow, a job or a step says, a `key: value` to a line.
  const said = (value: unknown, key = ""): string =>
    typeof value === "object" && value !== null
      ? Object.entries(value)
          .map(([k, v]) => said(v, k))
          .join("\n")
      : `${key}: ${String(value)}`;
  // What a step does, apart from its name and its condition.
  const does = (step: Step) => `${step.uses ?? ""}\n${step.run ?? ""}`;
  const times = (text: string, word: string) => text.split(word).length - 1;
  const ci = workflow("ci.yml");
  const deploy = ci.jobs.deploy!;
  const stepAt = (needle: string) => {
    const at = deploy.steps.findIndex((s) => said(s).includes(needle));
    expect(at, needle).toBeGreaterThanOrEqual(0);
    return { at, step: deploy.steps[at]!, text: said(deploy.steps[at]) };
  };
  const firstRunning = (job: Job, needle: string) =>
    job.steps.findIndex((s) => does(s).includes(needle));
  const PRODUCTION_ONLY =
    "github.ref == 'refs/heads/production' && 'production' || 'staging'";

  it("names the Clerk key in the deploy job alone, once, for the ticket step", () => {
    for (const file of files) {
      if (file !== "ci.yml")
        expect(said(workflow(file)), file).not.toContain("CLERK_SECRET_KEY");
    }
    // One step is handed it; no job's own environment is.
    const handed = Object.values(ci.jobs).flatMap((job) =>
      job.steps.filter((step) => said(step).includes("CLERK_SECRET_KEY")),
    );
    expect(handed).toHaveLength(1);
    for (const [name, job] of Object.entries(ci.jobs)) {
      expect(said({ ...job, steps: [] }), name).not.toContain("CLERK_SECRET_KEY");
    }
    const { step, text } = stepAt("secrets.CLERK_SECRET_KEY");
    expect(text).toContain("node apps/web/e2e/tickets.ts");
    // The step that holds the key installs nothing and runs no package's code.
    expect(does(step)).not.toMatch(/pnpm|npm |npx|playwright/);
  });

  it("holds every secret in the deploy job, which runs only on a push", () => {
    // Every job but deploy is one a pull request's event reaches: none holds a secret.
    for (const [name, job] of Object.entries(ci.jobs)) {
      if (name === "deploy") continue;
      expect(said(job), name).not.toMatch(/secrets\./);
      expect(job.environment, name).toBeUndefined();
    }
    expect(ci.jobs.check).toMatchObject({
      needs: ["static", "build", "test"],
      if: "always()",
    });
    expect(deploy).toMatchObject({ needs: "check", if: "github.event_name == 'push'" });
    // Beside it, the two phone workflows, each with its own named secrets and no other.
    // Every other workflow holds none.
    for (const file of files) {
      if (!["ci.yml", "preview-phone.yml", "release-phone.yml"].includes(file)) {
        expect(said(workflow(file)), file).not.toMatch(/secrets\./);
      }
    }
  });

  const secretsIn = (file: string) =>
    [
      ...new Set(
        [...said(workflow(file)).matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]),
      ),
    ].sort();

  it("deploys staging unless the phone app and Markdown are all a commit adds", () => {
    const changes = stepAt("id: changes");
    // First, before anything is installed, and against what staging serves.
    expect(changes.at).toBeLessThan(firstRunning(deploy, "pnpm install"));
    expect(changes.text).toContain("/api/ready");
    expect(changes.text).toContain("'^apps/mobile/|\\.md$'");
    expect(changes.text).toContain('if [ "$TARGET" = staging ]');
    expect(does(changes.step)).not.toMatch(/pnpm|npm |npx|playwright/);
    expect(changes.text).not.toMatch(/secrets\.(?!APP_URL\b)/);
    // Every step after it waits on its answer: none migrates, deploys or tests alone.
    const steps = deploy.steps.slice(changes.at + 1);
    expect(steps.length).toBeGreaterThan(5);
    for (const step of steps) {
      expect(step.if, step.name ?? step.uses).toContain(
        "steps.changes.outputs.deploy == 'true'",
      );
    }
  });

  it("builds a preview by hand alone, with staging's Expo token and no store key", () => {
    const preview = workflow("preview-phone.yml");
    expect(secretsIn("preview-phone.yml")).toEqual(["APP_URL", "EXPO_TOKEN"]);
    expect(preview.on).toEqual({ workflow_dispatch: null });
    expect(preview.jobs.preview!.environment).toBe("staging");
    expect(said(preview)).toContain("--profile preview");
    expect(said(preview)).not.toMatch(/submit|production/);
  });

  // Expo's build service, as a step would run or use it.
  const PHONE_BUILD = /\beas(-cli)?\b|\bexpo\b/i;

  it("releases the phone app on a push to production alone, with the five secrets", () => {
    const release = workflow("release-phone.yml");
    const job = release.jobs.release!;
    expect(secretsIn("release-phone.yml")).toEqual([
      "ASC_API_KEY_ID",
      "ASC_API_KEY_ISSUER_ID",
      "ASC_API_KEY_P8",
      "EXPO_TOKEN",
      "GOOGLE_SERVICE_ACCOUNT_KEY",
    ]);
    expect(release.on).toEqual({ push: { branches: ["production"] } });
    expect(job.environment).toBe("production");
    // Creating the branch is a push too, and releases nothing.
    expect(job.if).toBe("github.event.created != true");
    // Every secret is checked before anything is installed or Expo is called.
    const checked = firstRunning(job, "not set in the production environment");
    expect(checked).toBeGreaterThanOrEqual(0);
    expect(checked).toBeLessThan(firstRunning(job, "pnpm install"));
    expect(checked).toBeLessThan(firstRunning(job, "eas-cli"));
    // ci.yml's deploy, run again on production, starts nothing of the phone's: no step of
    // any of its jobs uses or runs Expo's tools, and no script under scripts/ that a step
    // names does. A package script a step runs (`pnpm e2e:staging`) is not followed.
    for (const [name, each] of Object.entries(ci.jobs)) {
      for (const step of each.steps) {
        expect(does(step), `${name}: ${step.name ?? step.uses}`).not.toMatch(PHONE_BUILD);
        for (const [script] of does(step).matchAll(/\bscripts\/[\w./-]+/g)) {
          expect(readFileSync(join(root, script), "utf8"), script).not.toMatch(
            PHONE_BUILD,
          );
        }
      }
    }
  });

  it("is started by a push or a pull request and by nothing else", () => {
    expect(ci.on).toEqual({
      push: { branches: ["main", "production"] },
      pull_request: { branches: ["main", "production"] },
    });
  });

  it("selects the production environment for the production ref alone", () => {
    expect(deploy.environment).toBe(`\${{ ${PRODUCTION_ONLY} }}`);
    expect(deploy.concurrency).toEqual({
      group: `deploy-\${{ ${PRODUCTION_ONLY} }}`,
      "cancel-in-progress": false,
    });
    expect(deploy.env!.TARGET).toBe(`\${{ ${PRODUCTION_ONLY} }}`);
    // Nothing else in any workflow names the environment or the branch's ref, but the
    // phone's release, which is production's alone by its trigger.
    for (const file of files) {
      const rest = said(workflow(file)).split(PRODUCTION_ONLY).join("");
      expect(rest, file).not.toMatch(/refs\/heads\/production/);
      expect(times(rest, "environment: production"), file).toBe(
        file === "release-phone.yml" ? 1 : 0,
      );
    }
  });

  it("migrates with a stated purpose and the environment's own migrator", () => {
    const { text } = stepAt("secrets.MIGRATOR_URL");
    // One name in each environment: no branch on the target picks it.
    expect(text).not.toContain('$TARGET" = production');
    expect(text).toContain(
      'DATABASE_URL="$MIGRATOR_URL" TRADER_MIGRATE_PURPOSE=deploy pnpm db:migrate',
    );
  });

  it("deploys by the hook alone, held to Vercel's address and to this run's commit", () => {
    expect(said(ci)).not.toMatch(/git push|contents: write|ssh-key|DEPLOY_KEY/);
    expect(times(said(ci), "secrets.DEPLOY_HOOK")).toBe(1);
    const { step, text } = stepAt("secrets.DEPLOY_HOOK");
    expect(text).toContain("https://api.vercel.com/v1/integrations/deploy/*)");
    // The hook builds the branch's head, so it is called only while that is this commit.
    const run = step.run!;
    expect(run).toContain('[ "$head" != "$SHA" ]');
    expect(run.indexOf('[ "$head" != "$SHA" ]')).toBeLessThan(run.indexOf("-X POST"));
    expect(does(step)).not.toMatch(/pnpm|npm |npx/);
  });

  it("skips the wait and the smoke test in a superseded run, and holds the smoke test to the commit", () => {
    const hook = stepAt("id: hook");
    const steps = deploy.steps.slice(hook.at + 1);
    // The wait, then the browser (its version, its cache, its install), the tickets, the test.
    expect(steps).toHaveLength(6);
    for (const step of steps) {
      expect(step.if).toContain("steps.hook.outputs.result != 'superseded'");
    }
    for (const step of steps.slice(1))
      expect(step.if).toContain("env.TARGET == 'staging'");
    const held = steps.findIndex((s) => does(s).includes('[ "$commit" = "$SHA" ]'));
    expect(held).toBeGreaterThanOrEqual(0);
    expect(held).toBeLessThan(
      steps.findIndex((s) => does(s).includes("pnpm e2e:staging")),
    );
  });

  it("gives no workflow a Vercel account token or a production key", () => {
    for (const file of files) {
      expect(said(workflow(file)), file).not.toMatch(
        /VERCEL_TOKEN|VERCEL_ORG_ID|vercel[^\n]*--prod|sk_live_/,
      );
    }
  });
});
