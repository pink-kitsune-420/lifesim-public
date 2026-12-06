# AGENTS.md: lifesim

These instructions apply to contributors and coding agents working on LifeSim. **This file replaces any AGENTS.md
in parent directories.**

## What this is

A modular, text-based life sim engine in TypeScript (npm workspaces) with a Svelte 5 UI, MIT licensed.
The rules below are the architecture. The maintainer's plan, design notes and decision records (`docs/ROADMAP.md`,
`docs/DESIGN.md`, `docs/adr/`) and work queue (`tracker/`, created by `npm run tk`) are local and git-ignored.

```
npm run verify          # the gate: types, format, tests, licenses, build, headless week, browser e2e. Must be green to commit.
npm test                # vitest
npm run sim -- 7 1      # headless bot plays 7 days on seed 1
npm run tk -- next      # what to work on; also: board, show, start, log, done, block, bug, fix
npm run dev             # UI at http://localhost:5178
```

## Architecture rules

1. **The engine is setting-free.** `packages/engine` knows nothing about cities, jobs or needs. Features and content
   are mods in `mods/*` with `requires` / `optional` / `conflicts` and semver.
2. **Every change is an event.** Mutate the world only through `game.emit()` (or helpers that call it). The replay
   test (`Game.replay(log) == world`) must hold after any play.
3. **The engine owns simulation state.** AI output is parsed against a schema, checked, and mapped to
   bounded engine changes. The model never sets a stat directly and never invents people, places or items.
4. **Playable with the AI off.** Every AI feature has a template fallback.
5. **Disabled options show a reason.** `available()` returns a string rather than hiding a choice that matters.
6. **Actions check place tags, not place ids,** so settings stay swappable.
7. **Saves never break.** A mod version bump that changes saved data ships a `migrate` step and a test.
8. **Mods own their UI.** No `@lifesim/mod-*` imports in `apps/web` once T-102 lands; mods fill UI slots.

## Workflow

- One ticket at a time: `tk next` → `tk start` → refine "Done when" and write a plan in the ticket → tests first →
  implement in small steps → `npm run verify` → docs → `tk done` (adds the CHANGELOG line) → commit.
- Commit messages start with the ticket or bug id: `T-201: OpenAI-compatible provider`.
- Large tickets may be split: `tk new "..." --milestone M2 --depends T-201` and note the split in the parent.
- Significant decisions get a short ADR in `docs/adr/NNNN-title.md` (context, decision, consequences; local, not
  committed).

## Bugs

File every bug you find that you don't fix within the current change: `tk bug "title" --severity high --ticket T-xxx
--observed "file:line + trimmed error"`. In the bug file, write **Hypothesis 1** (implementation bug) vs
**Hypothesis 2** (test, fixture or seed assumption) before fixing. Close with `tk fix B-xxx --cause "..." --test
"path"`: every fix has a regression test that failed before the fix.

## Definition of done (per ticket)

- The ticket's "Done when" holds and is checked by a test or a recorded command output in the ticket log.
- `npm run verify` is green. No new `runtimeProblems` in the random-week test.
- Public docs (README, DESIGN, mod docs) match the behaviour. CHANGELOG has an entry.
- No new dependency without `npm run licenses` passing and a one-line justification in the ticket.

## Boundaries

- Stay inside this repository. Never use `sudo`, global installs, or edit files outside the repo.
- Keep work local until the maintainer authorizes publishing a feature branch or opening a pull request.
  That approval covers ordinary pushes of requested follow-up commits to the same branch while its pull request
  is open, unless the maintainer limits or revokes it. Verify the repository, head and base before pushing.
- Push only the approved feature branch. A pull request does not authorize a push to its base, a merge or a
  release. Never force-push, rewrite published history, or delete branches you didn't create.
- No personal data, absolute home paths, secrets, or non-localhost IPs in tracked files. Machine-specific notes go
  in `docs/private/` (git-ignored).
- Write original code for LifeSim. Include the applicable license notices for third-party dependencies.
- Keep bundled content suitable for a general audience. The engine limits romantic interactions to adults.
