---
name: backend-change
description: How a TRADER change to the server or the phone's sync path is built and tested, and when it gets its one independent review (auth, tenant isolation, money, sync, data migrations). Use for such a change, and from the release skill.
allowed-tools: Bash(git diff *), Bash(pnpm check), Bash(pnpm check:fast), Bash(pnpm --filter * exec vitest run *), Bash(trader-ws *)
paths:
  - packages/api/**
  - packages/db/**
  - apps/web/src/server/**
  - apps/mobile/src/sync/**
  - apps/mobile/src/store/**
  - apps/mobile/src/api.ts
---

# A server or sync change

1. **Test.** A defect gets a failing test first. The clock and sync path gets a dropped
   response, a duplicate send and a wrong clock (rule 4).
2. **Build.** Targeted tests (`pnpm --filter <pkg> exec vitest run <files>`), then
   `pnpm check:fast`.
3. **Review, once, when it is risky:** the change touches auth, tenant isolation, money,
   sync or a data migration. Start `batch-reviewer` on the diff, naming the files and the
   questions to answer. Fix what it finds; no second round unless a fix changed an
   invariant's guard. An invariant objection that stands goes to the owner.
4. **Commit once**, the review's fixes included, and push.
