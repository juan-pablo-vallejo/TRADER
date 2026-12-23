#!/usr/bin/env node
// PreToolUse guard for Bash, Edit and Write. It reads the whole command, including what is
// handed to `sh -c`, `eval`, `$(...)` and `ssh <host> '...'`, and refuses the few commands
// CLAUDE.md says never to run. A change that could weaken a protection (GUARDED, below) is
// put to the owner: his answer to that prompt is the "apply". It is a tripwire, not a boundary: a deny
// rule and this file both read text, and text can be disguised (`git apply` of a patch
// names no path, for one). The lock is GitHub's ruleset on `production` and the owner's
// bypass of it, which this file and `.claude/settings.json` refuse (docs/ARCHITECTURE.md,
// Claude and production).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Split a script into simple commands, each an argv. Quotes are honoured; the bodies of
// $(...) and `...` are returned as further scripts to check.
export function parse(script) {
  const commands = [];
  const nested = [];
  let argv = [];
  let word = null;
  const push = () => {
    if (word !== null) argv.push(word);
    word = null;
  };
  const end = () => {
    push();
    if (argv.length) commands.push(argv);
    argv = [];
  };
  for (let i = 0; i < script.length; i++) {
    const c = script[i];
    if (c === "'") {
      const j = script.indexOf("'", i + 1);
      const stop = j === -1 ? script.length : j;
      word = (word ?? "") + script.slice(i + 1, stop);
      i = stop;
    } else if (c === '"') {
      word = word ?? "";
      for (i++; i < script.length && script[i] !== '"'; i++) {
        if (script[i] === "\\" && i + 1 < script.length) word += script[++i];
        else if (script[i] === "$" && script[i + 1] === "(") {
          const j = closing(script, i + 1);
          nested.push(script.slice(i + 2, j));
          i = j;
        } else word += script[i];
      }
    } else if (c === "\\" && i + 1 < script.length) {
      word = (word ?? "") + script[++i];
    } else if (c === "$" && script[i + 1] === "(") {
      const j = closing(script, i + 1);
      nested.push(script.slice(i + 2, j));
      word = (word ?? "") + "$()";
      i = j;
    } else if (c === "`") {
      const j = script.indexOf("`", i + 1);
      const stop = j === -1 ? script.length : j;
      nested.push(script.slice(i + 1, stop));
      word = (word ?? "") + "$()";
      i = stop;
    } else if (";&|\n(){}".includes(c)) {
      end();
    } else if (c === " " || c === "\t") {
      push();
    } else {
      word = (word ?? "") + c;
    }
  }
  end();
  return { commands, nested };
}

function closing(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i;
  }
  return s.length;
}

const SHELLS = new Set(["sh", "bash", "zsh", "dash"]);
const WRAPPERS = new Set([
  "command",
  "builtin",
  "exec",
  "nohup",
  "time",
  "sudo",
  "env",
  "nice",
  "stdbuf",
  "xargs",
  "caffeinate",
]);
// ssh options that take a value, so the word after them is not the host.
const SSH_VALUE = new Set("BbcDEeFIiJLlmOopQRSWw".split("").map((f) => `-${f}`));
// git options that take a value, so the word after them is not the subcommand.
const GIT_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
  "--super-prefix",
  "--config-env",
]);

// pnpm options that take a value, so the word after them is not the command.
const PNPM_VALUE = new Set([
  "--filter",
  "-F",
  "--filter-prod",
  "-C",
  "--dir",
  "--workspace-concurrency",
  "--reporter",
  "--loglevel",
  "--test-pattern",
  "--changed-files-ignore-pattern",
  "--package",
]);
// git settings that turn its hooks off, rename a command or redirect a push: set for one
// command (`git -c`) or kept (`git config`), they would carry a push past every rule here.
const GIT_KEYS =
  /^(core\.hookspath|alias\.|remote\..*\.(push|pushurl|url)$|url\..*\.(pushinsteadof|insteadof)$|include\.|includeif\.)/i;
const GIT_ENV = /^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS|GLOBAL|SYSTEM)=/;
// Neon's and Clerk's commands that hand out a credential or change the account.
const VENDOR = {
  neon: ["auth", "connection-string", "cs", "api-keys", "api", "projects", "credentials"],
  neonctl: [
    "auth",
    "connection-string",
    "cs",
    "api-keys",
    "api",
    "projects",
    "credentials",
  ],
  clerk: ["deploy", "env", "impersonate", "imp", "auth", "login"],
};
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#]|$)/i;

// What runs after `pnpm exec`, `pnpm dlx`, `npx`, or pnpm's own fallback (`pnpm <bin>` runs
// a package's binary, and an unknown name as a shell command): the command to read in its
// place, `{ shell }` for `pnpm exec -c`, or null when the word is no runner.
function runnerTail(argv) {
  const head = basename(argv[0]);
  let i = 1;
  if (head === "npx") {
    while (i < argv.length && argv[i].startsWith("-"))
      i += ["-p", "--package", "-c", "--call"].includes(argv[i]) ? 2 : 1;
    return { argv: argv.slice(i) };
  }
  if (head !== "pnpm") return null;
  while (i < argv.length && argv[i].startsWith("-")) i += PNPM_VALUE.has(argv[i]) ? 2 : 1;
  let shell = false;
  if (["exec", "dlx"].includes(argv[i])) {
    i++;
    while (i < argv.length && argv[i].startsWith("-")) {
      if (["-c", "--shell-mode"].includes(argv[i])) shell = true;
      i += PNPM_VALUE.has(argv[i]) ? 2 : 1;
    }
  }
  return shell ? { shell: argv.slice(i).join(" ") } : { argv: argv.slice(i) };
}

// The PR's base branch, asked of GitHub. Kept apart so the tests can replace it.
export function baseOf(selector) {
  const args = [
    "pr",
    "view",
    ...(selector ? [selector] : []),
    "--json",
    "baseRefName",
    "--jq",
    ".baseRefName",
  ];
  return execFileSync("gh", args, { encoding: "utf8", timeout: 15000 }).trim();
}

// The workflow a run belongs to, asked of GitHub. Kept apart so the tests can replace it.
export function workflowOf(run) {
  const args = ["run", "view", ...(run ? [run] : []), "--json", "workflowName", "--jq"];
  return execFileSync("gh", [...args, ".workflowName"], {
    encoding: "utf8",
    timeout: 15000,
  }).trim();
}

// The words of a command without its redirections, whose targets are never a flag.
function unredirected(args) {
  const words = [];
  for (let i = 0; i < args.length; i++) {
    const m = /^\d*(?:>{1,2}|<)(.*)$/.exec(args[i]);
    if (!m) words.push(args[i]);
    else if (!m[1] && args[i + 1] !== undefined && !args[i + 1].startsWith("-")) i++;
  }
  return words;
}

// `gh api` as a plain read: one REST path and flags known to send nothing. An unknown flag,
// a method other than GET, a field, a body, GraphQL or a whole URL is not one.
function apiReads(args) {
  const paths = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (["--paginate", "--slurp", "-i", "--include", "--silent"].includes(a)) continue;
    if (["-q", "--jq", "-t", "--template", "--cache"].includes(a)) i++;
    else if (["-X", "--method"].includes(a)) {
      if (args[++i] !== "GET") return false;
    } else if (a.startsWith("-")) return false;
    else paths.push(a);
  }
  return paths.length === 1 && !/^\/?graphql|:\/\//i.test(paths[0]);
}

// One plain `gh api` read and nothing else in the command: no expansion, no redirection, no
// second command. Only this is let through without a prompt;
// a permission rule cannot tell a read from a write.
export function plainRead(script) {
  if (/[$`<>\\\n]/.test(script)) return false;
  const { commands, nested } = parse(script);
  if (commands.length !== 1 || nested.length) return false;
  const [name, sub, ...args] = commands[0];
  return name === "gh" && sub === "api" && apiReads(args);
}

// A reason to refuse this script, or null.
export function refusal(script, lookup = baseOf, depth = 0, workflow = workflowOf) {
  if (depth > 6) return "the command nests too deeply to read";
  const { commands, nested } = parse(script);
  for (const inner of nested) {
    const why = refusal(inner, lookup, depth + 1, workflow);
    if (why) return why;
  }
  for (let argv of commands) {
    for (;;) {
      while (argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[0])) {
        if (GIT_ENV.test(argv[0]))
          return "git settings from the environment can turn its hooks off";
        argv = argv.slice(1);
      }
      if (!argv.length) break;
      const tail = runnerTail(argv);
      if (tail?.shell !== undefined) {
        const why = refusal(tail.shell, lookup, depth + 1, workflow);
        if (why) return why;
        argv = [];
        break;
      }
      if (tail) {
        argv = tail.argv;
        continue;
      }
      if (!WRAPPERS.has(basename(argv[0]))) break;
      argv = argv.slice(1);
      // The wrapper's own options and their plain-number or duration values.
      while (argv.length && (/^-/.test(argv[0]) || /^\d+[smhd]?$/.test(argv[0])))
        argv = argv.slice(1);
    }
    if (!argv.length) continue;
    const name = basename(argv[0]);
    const rest = argv.slice(1);
    // A path that climbs back out of where it starts (`apps/mobile/.maestro/../../bin/x`):
    // an allow rule reads the start of the path, the shell runs its end.
    const steps = argv[0].split("/");
    if (
      steps.some(
        (s, i) => s === ".." && steps.slice(0, i).some((p) => p !== ".." && p !== ""),
      )
    )
      return "a command path that climbs out of its own folder";

    if (name === "timeout") {
      const why = refusal(
        rest.filter((a, i) => !(i === 0 && /^\d/.test(a)) && !/^-/.test(a)).join(" "),
        lookup,
        depth + 1,
        workflow,
      );
      if (why) return why;
      continue;
    }
    if (SHELLS.has(name)) {
      const at = rest.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a));
      if (at !== -1 && rest[at + 1] !== undefined) {
        const why = refusal(rest[at + 1], lookup, depth + 1, workflow);
        if (why) return why;
      }
      continue;
    }
    if (name === "eval") {
      const why = refusal(rest.join(" "), lookup, depth + 1, workflow);
      if (why) return why;
      continue;
    }
    if (name === "ssh") {
      let i = 0;
      while (i < rest.length && rest[i].startsWith("-"))
        i += SSH_VALUE.has(rest[i]) ? 2 : 1;
      const why = refusal(rest.slice(i + 1).join(" "), lookup, depth + 1, workflow);
      if (why) return `on the remote host: ${why}`;
      continue;
    }
    if (name === "git") {
      let i = 0;
      while (i < rest.length && rest[i].startsWith("-")) {
        if (rest[i] === "--config-env" || rest[i].startsWith("--config-env="))
          return "git --config-env sets git from the environment";
        const set = rest[i] === "-c" ? rest[i + 1] : /^-c(.+)/.exec(rest[i])?.[1];
        if (set !== undefined && GIT_KEYS.test(set))
          return `git -c ${set.split("=")[0]} can turn the hooks off or redirect a push`;
        i += GIT_VALUE.has(rest[i]) ? 2 : 1;
      }
      const sub = rest[i];
      const args = rest.slice(i + 1);
      if (sub === "credential") return "git credential reads a stored login";
      if (sub === "config") {
        const reads = [
          "--get",
          "--get-all",
          "--get-regexp",
          "-l",
          "--list",
          "get",
          "list",
        ];
        if (!args.some((a) => reads.includes(a)) && args.some((a) => GIT_KEYS.test(a)))
          return "git config of hooks, aliases or a remote's push address is the owner's";
      }
      if (sub === "push") {
        const over = args.find(
          (a) =>
            /^(--force|--force-with-lease|--force-if-includes|--delete|--mirror|--all|--prune)(=|$)/.test(
              a,
            ) ||
            /^-[a-zA-Z]*[fd]/.test(a) ||
            /^[+:]/.test(a),
        );
        if (over !== undefined)
          return `git push ${over} rewrites or deletes what a remote holds`;
      }
      if (["commit", "push", "merge"].includes(sub) && args.includes("--no-verify"))
        return `git ${sub} --no-verify skips the repository's hooks`;
      if (sub === "commit" && args.some((a) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(a)))
        return "git commit -n skips the repository's hooks";
      if (sub === "push" && args.some((a) => /(^|[:/+])production$/.test(a)))
        return "a push to production: releases are the owner's";
      continue;
    }
    if (name === "gh") {
      const has = (w) => rest.includes(w);
      if (has("api") && !(rest[0] === "api" && apiReads(unredirected(rest.slice(1)))))
        return "gh api is for plain reads here: use a gh subcommand to change something";
      if (rest[0] === "auth" && (rest[1] !== "status" || unredirected(rest).length !== 2))
        return "gh auth changes or reveals the login";
      if (["secret", "variable"].includes(rest[0]) && !["list", "get"].includes(rest[1]))
        return `gh ${rest[0]} ${rest[1] ?? ""} changes what a workflow is handed`;
      if (rest[0] === "workflow" && rest[1] === "run") {
        // Only the preview builds of main: every other workflow that starts by hand, or could,
        // is a release's.
        const at = rest.indexOf("--ref");
        const ref = at === -1 ? "main" : rest[at + 1];
        const preview = ["Preview builds", "preview-phone.yml"].includes(rest[2]);
        if (!preview || ref !== "main" || rest.length !== (at === -1 ? 3 : 5))
          return "only the preview builds of main are started by hand here";
      }
      if (
        rest[0] === "repo" &&
        ["edit", "delete", "deploy-key", "archive", "rename"].includes(rest[1])
      )
        return `gh repo ${rest[1]} changes the repository itself`;
      if (rest[0] === "pr" && rest[1] === "merge") {
        if (has("--admin")) return "the admin bypass is the owner's";
        const selector = rest.slice(2).find((a) => !a.startsWith("-"));
        let base;
        try {
          base = lookup(selector);
        } catch {
          return "the pull request's base branch could not be read, so the merge is refused";
        }
        if (base === "production")
          return "a merge into production: releases are the owner's";
      }
      // A re-run starts that run's workflow again: a release's is the owner's.
      if (rest[0] === "run" && rest[1] === "rerun") {
        const run = rest.slice(2).find((a) => !a.startsWith("-"));
        let name;
        try {
          name = workflow(run);
        } catch {
          return "the run's workflow could not be read, so the re-run is refused";
        }
        if (!["CI", "Audit", "Preview builds"].includes(name))
          return `a re-run of ${name} is the owner's to start`;
      }
      continue;
    }
    if (VENDOR[name]) {
      const sub = rest.find((a) => !a.startsWith("-"));
      if (VENDOR[name].includes(sub)) return `${name} ${sub} is the owner's`;
      continue;
    }
    if (name === "maestro") {
      if (rest.includes("cloud") || rest.includes("login"))
        return "Maestro's cloud spends the owner's money and its sign-in is his";
      continue;
    }
    // A local address and another at once, or one that only looks local (`localhost:1@host`).
    if (name === "curl") {
      const urls = rest.filter((a) => /^[a-z][a-z0-9+.-]*:\/\//i.test(a));
      const looks = (u) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(u);
      if (urls.some((u) => looks(u) && !LOCAL.test(u)))
        return "an address that reads as this machine's and is not";
      if (urls.some((u) => LOCAL.test(u)) && urls.some((u) => !LOCAL.test(u)))
        return "curl to this machine and to another at once";
      continue;
    }
    // A shell escape, or a connection that is not the one `-h` names.
    if (name === "psql") {
      if (rest.some((a) => a.includes("\\!"))) return "psql's \\! runs a shell command";
      if (
        rest.some(
          (a) =>
            /^postgres(ql)?:\/\//i.test(a) || /(^|\s)(host|hostaddr|service)=/i.test(a),
        )
      )
        return "psql to an address given beside -h";
      continue;
    }
    if (name === "eas" || name === "eas-cli") {
      if (["submit", "credentials"].includes(rest[0]))
        return `eas ${rest[0]} is the owner's`;
      if (
        rest[0] === "build" &&
        rest.some((a) => a === "production" || a === "--profile=production")
      )
        return "a production build is the owner's";
      continue;
    }
    if (name === "vercel") {
      if (rest.includes("--prod") || ["promote", "rollback"].includes(rest[0]))
        return "a production deployment is the owner's";
      continue;
    }
    if (name === "security") return "the macOS keychain holds the owner's logins";
  }
  return null;
}

// Guard files: an edit is put to the owner only when it could weaken a protection. `null`:
// any edit (the file is the protection). A pattern: an edit that adds, changes or removes a
// line matching it; every other edit is ordinary work. Names are compared without regard to
// case: this Mac's disk takes `Guard.MJS` for `guard.mjs`.
const GUARDED = [
  [".claude/hooks/guard.mjs", null],
  [".githooks/pre-push", null],
  // Each line in it silences a secret-scan finding.
  [".gitleaksignore", null],
  // What is never sent to the workstation: keys and `.env` files.
  ["scripts/trader-ws.d/exclude", null],
  // Secrets, permissions, who may trigger a run, and what must be green before a deploy.
  [
    ".github/workflows/",
    /secrets|vars\.|environment|permissions|:\s*write|id-token|pull_request_target|workflow_run|production|branches|needs:|\bif:|continue-on-error|runs-on|persist-credentials|gitleaks/i,
  ],
  // Which dependencies run an install script, the release quarantine, ignored advisories.
  [
    "pnpm-workspace.yaml",
    /:\s*true\b|minimumReleaseAge|dangerously|onlyBuilt|GHSA-|ignore/i,
  ],
];
const ROOT = process.env.CLAUDE_PROJECT_DIR || process.cwd();
// The owner's alone: Claude never writes these, asked or not.
const OWNERS = [
  [".claude/settings.json", "the settings file is the owner's to apply"],
  [".claude/settings.local.json", "a local settings file would override the owner's"],
  [
    "trader/green",
    "the record of greens is written by trader-ws and scripts/staging.sh local alone",
  ],
];

const ask = (why) => ({
  decision: "ask",
  why: `${why}: show the owner the diff, and his answer here is the "apply"`,
});

// The lines an edit adds or removes.
function changedLines(before, after) {
  const count = new Map();
  for (const l of before.split("\n")) count.set(l, (count.get(l) ?? 0) + 1);
  for (const l of after.split("\n")) count.set(l, (count.get(l) ?? 0) - 1);
  return [...count].filter(([, n]) => n !== 0).map(([l]) => l);
}

// What a write to this path meets: { decision: "deny" | "ask", why }, or null. `edit` is
// the file's text before and after; without it (a shell command) the change is unknown, and
// a file with a pattern is asked about.
export function guards(path, edit = null) {
  const p = `/${String(path).replace(/^(\.\/)+/, "")}`.toLowerCase();
  for (const [end, why] of OWNERS)
    if (p.endsWith(`/${end}`)) return { decision: "deny", why: `${end}: ${why}` };
  for (const [g, pattern] of GUARDED) {
    if (!(g.endsWith("/") ? p.includes(`/${g}`) : p.endsWith(`/${g}`))) continue;
    if (!pattern) return ask(`${g} is a guard file`);
    if (!edit)
      return ask(`a shell command changes ${g}, use Edit for an ordinary change`);
    const line = changedLines(edit.before, edit.after).find((l) => pattern.test(l));
    if (line !== undefined)
      return ask(`this edit to ${g} touches a protection (${line.trim().slice(0, 100)})`);
  }
  return null;
}

// Commands that read a file they are given and never change it.
const READERS = new Set(
  "cat head tail less more grep egrep fgrep rg wc ls stat file diff cmp shasum sha256sum md5 md5sum nl od xxd cut sort uniq jq test [ echo printf gitleaks shellcheck trader-ws".split(
    " ",
  ),
);
const GIT_WRITERS = new Set(["checkout", "restore", "mv", "rm"]);
const NAMES = [...GUARDED, ...OWNERS].map(([end]) => end);
const RUNNERS = new Set([...SHELLS, "node"]);

// What a command that would change a guard file meets, or null. Reading one, running one
// and committing one are not changes.
export function touches(script, depth = 0, root = ROOT) {
  if (depth > 6) return null; // refusal() has already refused a command this deep
  const { commands, nested } = parse(script);
  for (const inner of nested) {
    const hit = touches(inner, depth + 1, root);
    if (hit) return hit;
  }
  // Where a `cd` earlier in the script has left a relative path.
  let cwd = resolve(root);
  const at = (path) =>
    guards(path) ?? (cwd === resolve(root) ? null : guards(resolve(cwd, path)));
  for (let argv of commands) {
    for (;;) {
      while (argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[0]))
        argv = argv.slice(1);
      const head = argv.length ? basename(argv[0]) : "";
      if (WRAPPERS.has(head) || head === "timeout") {
        argv = argv.slice(1);
        while (argv.length && (/^-/.test(argv[0]) || /^\d+[smhd]?$/.test(argv[0])))
          argv = argv.slice(1);
      } else if (head === "npx" || (head === "pnpm" && ["exec", "dlx"].includes(argv[1])))
        argv = argv.slice(head === "npx" ? 1 : 2);
      else break;
    }
    if (!argv.length) continue;
    const name = basename(argv[0]);
    const rest = argv.slice(1);
    if (name === "cd") {
      cwd = resolve(cwd, rest.find((a) => !a.startsWith("-")) ?? process.env.HOME ?? "/");
      continue;
    }
    if (SHELLS.has(name) || name === "eval") {
      const pos =
        name === "eval" ? -1 : rest.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a));
      const inner = name === "eval" ? rest.join(" ") : pos === -1 ? null : rest[pos + 1];
      if (inner != null) {
        const hit = touches(inner, depth + 1, root);
        if (hit) return hit;
        continue;
      }
    }
    // A redirection writes whatever the command is.
    for (let i = 0; i < argv.length; i++) {
      const m = /^\d*>{1,2}\|?(.*)$/.exec(argv[i]);
      if (!m) continue;
      const hit = at(m[1] || argv[i + 1] || "");
      if (hit) return hit;
    }
    const bare = (a) => a.replace(/^--?[A-Za-z-]+=/, "").replace(/^[a-z]+=/, "");
    const words = rest.filter((a) => !/^\d*>/.test(a));
    const named = words.map((a) => at(bare(a))).filter(Boolean);
    // A guard file's name inside a longer word: code or a message, not a path argument.
    const inCode = words.some(
      (a) => !at(bare(a)) && NAMES.some((g) => a.toLowerCase().includes(g)),
    );
    if (!named.length && !inCode) continue;
    const hit = named.find((h) => h.decision === "deny") ?? named[0];
    if (name === "git") {
      let i = 0;
      while (i < rest.length && rest[i].startsWith("-"))
        i += GIT_VALUE.has(rest[i]) ? 2 : 1;
      if (GIT_WRITERS.has(rest[i]) && hit) return hit;
      continue;
    }
    if (READERS.has(name)) continue;
    // tsc and vitest read a config they are given; with an output flag they write a file.
    const writes =
      /^(--outDir|--outFile|--declarationDir|--tsBuildInfoFile|--init|-b|--build|--outputFile.*|-u|--update)(=|$)/;
    if ((name === "tsc" || name === "vitest") && !rest.some((a) => writes.test(a)))
      continue;
    if (name === "sed" && !rest.some((a) => /^-[a-zA-Z]*i|^--in-place/.test(a))) continue;
    if (name === "find" && !rest.some((a) => /^-(delete|exec|execdir|ok)$/.test(a)))
      continue;
    if (
      (name === "prettier" || name === "eslint") &&
      !rest.some((a) => /^(--write|-w|--fix)$/.test(a))
    )
      continue;
    // Running a guard file is not changing it; code handed to an interpreter may be.
    if (RUNNERS.has(name) && !inCode) continue;
    if (at(argv[0]) && !inCode) continue;
    return hit ?? ask(`this command names a guard file inside code handed to ${name}`);
  }
  return null;
}

// The text a file has, and would have after an Edit or a Write.
function edited(path, t) {
  let before = "";
  try {
    before = readFileSync(path, "utf8");
  } catch {
    // A new file: everything in it is a change.
  }
  if (typeof t.content === "string") return { before, after: t.content };
  if (typeof t.old_string !== "string" || typeof t.new_string !== "string") return null;
  const after = t.replace_all
    ? before.split(t.old_string).join(t.new_string)
    : before.replace(t.old_string, () => t.new_string);
  return { before, after };
}

async function main() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    process.exit(0); // not a call this hook understands: the permission flow decides
  }
  let verdict = null;
  if (input?.tool_name === "Bash" || input?.tool_input?.command !== undefined) {
    const command = String(input?.tool_input?.command ?? "");
    const why = refusal(command);
    verdict = why ? { decision: "deny", why } : touches(command);
    if (!verdict && plainRead(command))
      verdict = { decision: "allow", why: "a read-only gh api call" };
  } else {
    const path = input?.tool_input?.file_path ?? input?.tool_input?.notebook_path;
    if (typeof path === "string") {
      verdict = guards(path, edited(path, input.tool_input));
    }
  }
  if (!verdict) process.exit(0);
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: verdict.decision,
        permissionDecisionReason:
          verdict.decision === "deny"
            ? `Refused by .claude/hooks/guard.mjs: ${verdict.why}. If this is the only way to do the task, stop and ask the owner.`
            : `From .claude/hooks/guard.mjs: ${verdict.why}.`,
      },
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
