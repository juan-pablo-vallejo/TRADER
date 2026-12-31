---
name: verify
description: Choose and run the smallest check that proves a TRADER change - check:fast, the flows a change touches, or the whole check for a wide one. Use before a push, or when asked whether the tree is green.
allowed-tools: Bash(trader-ws *), Bash(pnpm check:fast), Bash(apps/mobile/.maestro/affected.sh*)
---

# Verify this tree

1. **Before a push.** With nothing uncommitted, `scripts/trader-ws verified` first: exit 0
   means the whole check already passed on this exact tree, and nothing here runs again.
   Otherwise `pnpm check:fast`, once, on the finished change: what changed since
   `origin/main`, and the whole `pnpm check` when it reaches every package. Never piped: a
   pipe's exit status hides a red run. CI then runs the whole check. Markdown alone needs
   nothing here.
2. **A wide change** (build config, dependencies, several packages at once): `trader-ws check`
   runs CI's three jobs on the workstation, `--local` on this Mac. Red:
   `trader-ws logs check 200`. Never repeat it on an unchanged tree.
3. **What the change touches.** In the batch, the tests and flows of what changed: the unit
   tests of the files (`pnpm check:fast` runs them); for an office screen its browser
   tests, from `apps/web`: `pnpm exec playwright test -c e2e/local.config.ts -g <name>`; for
   the phone, `apps/mobile/.maestro/affected.sh` names the flows, the sweep steps and
   whether Android is touched. The flows run on the iPhone simulator
   (`SUITE_FLOWS="<flows>" apps/mobile/.maestro/suite.sh ios <udid>`), and on the emulator
   (`trader-ws android`) only when it says `android: yes`, the two at the same time. Sweep
   steps it names run, in
   the flows that hold them (its `sweep:` line), on the iPhone SE at the largest text, in
   both languages (`MATRIX_STEPS="<steps>" MATRIX_TEXT=largest apps/mobile/.maestro/matrix.sh
ios <udid>`, with Metro and the ports of `matrix.sh`'s header).
   The office's sign-in (`apps/web/src/app/(auth)/`, `clerk-*.tsx`, `server/clerk-*.ts`,
   `server/directory.ts`, `e2e/clerk*`): also `scripts/staging.sh local`, real Clerk on this
   Mac only, which records the `clerk` line the pre-push hook asks for.
4. **Full suites and the whole sweep:** once, before a release's merge, by the `release`
   skill. Never for a commit or a push.
