# Contributing

By contributing original work, you agree to release it under the project’s MIT license. Identify third-party material in your contribution, include its applicable license and attribution, and submit only material you have permission to share.

## Setup

```
npm ci
npm run dev      # http://localhost:5178
npx playwright install chromium
npm run verify   # what CI runs: types, format, tests, licenses, build, a headless week, browser e2e
```

Writing a mod or a content pack: [docs/MODDING.md](docs/MODDING.md), with templates in `templates/`. Check a pack
with `npm run pack:check -- <file>`.

## How work is tracked

- Bugs and ideas: open a GitHub issue. The maintainer's own tickets live in a local, git-ignored `tracker/`
  folder, managed with `npm run tk -- <command>` (`board`, `next`, `start`, `log`, `done`, `bug`, `fix`); you
  can use it for your own work too, as it creates the folder on first use.
- See [How the engine works](README.md#how-the-engine-works) for the architecture.
- `CHANGELOG.md` follows Keep a Changelog. `tk done` and `tk fix` add entries for you.

## Rules for changes

- Engine code stays setting-free. Content and features go in mods (`mods/*`) with declared dependencies.
- Every state change goes through `game.emit()`; the replay test enforces it.
- New features come with tests: unit, a scenario, and the random-week replay must stay green.
- A mod version bump that changes saved data ships a save migration.
- New dependencies must pass `npm run licenses` (MIT-compatible) and be worth their weight.
- No personal data, machine-specific paths, secrets or IP addresses other than localhost in tracked files.
  Keep working documents under `docs/private/` so Git ignores them in any format. When adding a public guide,
  include its path in `.gitignore` alongside the existing public documents.
- Write your own code. Don't paste code from projects with incompatible licenses.

## Commits

One ticket per commit or small series, message starting with the ticket id: `T-201: OpenAI-compatible provider`.
