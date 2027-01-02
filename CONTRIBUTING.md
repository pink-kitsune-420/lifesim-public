# Contributing to LifeSim

## Getting started

```sh
npm ci
npx playwright install chromium
npm run dev
```

The development game opens at `http://localhost:5178`. To build a mod or content pack, start with the [modding guide](docs/MODDING.md) and the examples in `templates/`.

## Checks during development

There are three sizes. Use the smallest one that answers your question.

| When | Command | Takes about |
| --- | --- | --- |
| After every step | `npm run check` | 10 to 60 seconds |
| Before a commit that changes what players see | `npm run check -- --browser` | 2 to 5 minutes |
| Before asking for a merge | `npm run verify` | an hour; CI runs the same in parallel |

`npm run check` looks at what you changed since the last commit (`--since main` for a whole branch). It checks types and formatting, and runs the unit tests nearest to the change: those that use the changed code most directly and mention the names on the changed lines. `--browser` adds the browser tests for the same part of the game, `--phone` runs those at phone size as well, `--minutes 10` gives them more time, and `--list` only shows what would run. Tests that fail get a second try by themselves, since they may only have been slow; it says so when that helped.

It is a quick look, not proof: tried on past commits, it chose about nine in ten of the unit tests that belonged to them, and seven in ten of the browser tests. The whole suite catches the rest. New browser tests need a place in `scripts/check/areas.mjs`; a unit test tells you if one is missing.

To test one part of the game thoroughly after installing Chromium, there are also fixed sets:

| Working on | Command |
| --- | --- |
| Board moves, clocks, practice, or guest seats | `npm run check:boards` |
| NPC dialogue, authored lines, or remembered rematches | `npm run check:dialogue` |
| Save slots, migrations, autosave, or device handoff | `npm run check:saves` |

## Getting a change into main

1. Start a branch from the latest `main` in `lifesim-public`. If you work in a fork, sync it first.
2. Make a focused change. Include a regression test for a bug fix and a changelog entry for a change players or mod authors will notice. Link a relevant GitHub issue when one exists.
3. Stage the intended files. Review `git diff --cached`, run `npm run public:check`, then run `npm run verify`. The latter checks types, formatting, tests, licenses, the web build, a headless week and browser play.
4. Open a pull request targeting `main`. Describe what changed and how you tested it. A maintainer reviews the diff and green CI on the proposed revision, resolves any conflicts with current `main`, and merges the PR.

When bringing work from a separate development history, start the review branch on **current public main**. Apply the changes since the last shared version, including intended deletions. Review any overlapping public edits and run the same checks on the combined tree before pushing the branch. This keeps public contributions and their history intact.

A merge updates the source. For a versioned release, tag the verified commit on public `main`. Attach the matching web ZIP, Linux installer and `SHA256SUMS` to a draft prerelease. Publish the downloads when the maintainer chooses to release them. [Packaging instructions](README.md)

## Which files belong in the public repository?

| Include in a PR | Keep local |
| --- | --- |
| Source, tests, examples, CI configuration, licenses and redistributable game assets | Saves, credentials, private relay addresses, generated builds and local world art |
| Contributor instructions, player guides and modding documentation | Maintainer tickets, draft plans, playtest participant records and workstation notes |

Keep `AGENTS.md` and `.gitignore` tracked. Put working documents in `docs/private/`. To add a public guide, add a specific exception beside the existing public documents in `.gitignore` and include the guide in the same PR. Personal editor exclusions belong in `.git/info/exclude`.

`npm run public:check` reports indexed paths that match the repository’s ignore rules, including previously tracked or force-added files. Review the contents of the diff as well. Check that fixtures use synthetic data, assets have redistribution rights, and configuration contains no credentials or machine-specific addresses.

## Code and licensing

Follow the architecture rules in [AGENTS.md](AGENTS.md). Keep the engine setting-free, change state through events, preserve replay and save compatibility, and provide a written fallback for AI features. New dependencies must pass `npm run licenses`.

By contributing original work, you agree to release it under the project’s Apache-2.0 license (section 5 of [LICENSE](LICENSE)), and you sign off each commit (`git commit -s`) to certify the [Developer Certificate of Origin](https://developercertificate.org/): that you wrote it or have the right to submit it. Identify third-party material, include its applicable license and attribution, and submit only material you have permission to share.
