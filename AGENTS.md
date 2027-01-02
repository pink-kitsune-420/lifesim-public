# LifeSim contributor instructions

LifeSim is a modular, text-based life simulation with a TypeScript engine and a Svelte UI. These instructions apply throughout the repository.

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
8. **Mods own their UI.** No `@lifesim/mod-*` imports in `apps/web`. Mods fill UI slots.

## Working on a change

- Use a focused branch, test through normal entry points, and include a regression test for fixes. Keep the random-week replay green.
- While working, run `npm run check` (the tests nearest to your change), with `-- --browser` when players see a difference. The whole suite is for merges, not for every step.
- Review the staged diff and run `npm run public:check` and `npm run verify` before requesting a merge. Update the public guide or changelog when behavior changes.
- Keep secrets, saves, private notes and workstation paths out of tracked files. Include license notices for third-party material.
- Work inside the checkout. Use project dependencies and avoid global installs or `sudo`.
- Confirm the destination repository and branch before publishing. A request to open a PR covers ordinary follow-ups to its branch. Merging to `main` and publishing release downloads are separate maintainer decisions. Never force-push or rewrite published history.

Follow the [contribution and public-file workflow](CONTRIBUTING.md). Maintainer checkouts may also include local instructions in `docs/private/MAINTAINING.md`.
