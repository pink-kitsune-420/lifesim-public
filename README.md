# LifeSim

An open, modular, browser-first **slice-of-life & cognitive roleplay simulation** that runs **100% offline in your browser** — and optionally connects to **your own local or cloud AI text & image models** when you want generative storytelling, character drafting, custom venues, or painted worlds.

[![CI](https://github.com/pink-kitsune-420/lifesim-public/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/pink-kitsune-420/lifesim-public/actions/workflows/ci.yml)
[![Pages](https://github.com/pink-kitsune-420/lifesim-public/actions/workflows/pages.yml/badge.svg?branch=main)](https://pink-kitsune-420.github.io/lifesim-public/)
[![Apache-2.0 License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

> **Play Now (Zero Install)**
> - **[Play in Browser (GitHub Pages)](https://pink-kitsune-420.github.io/lifesim-public/)** — desktop & mobile web app (saves stay local in your browser)
> - **[Character Studio & Animation Lab](https://pink-kitsune-420.github.io/lifesim-public/#animation-lab)** — inspect 3D, 2.5D, 2D Puppet, and Sprites side by side
> - **[Download Offline Single-File HTML](https://github.com/pink-kitsune-420/lifesim-public/releases/latest)** — grab `lifesim-*-standalone.html` and double-click to play offline

![LifeSim Desktop Play View](docs/img/screenshot.png)

## Content Notice

All characters in LifeSim are fictional adults aged 18 or older, in every edition. None are based on real people; any resemblance is coincidental. The engine enforces this: a character under 18 can't be created, added by a mod, or loaded from a save.

---

## Play & Install

| Option | Best for | How to start |
| :--- | :--- | :--- |
| **Browser (GitHub Pages)** | Zero install — desktop or phone (installable PWA) | Open **[pink-kitsune-420.github.io/lifesim-public](https://pink-kitsune-420.github.io/lifesim-public/)** and pick a world |
| **Single-File Offline HTML** | Portable USB play or opening via `file://` | Download `lifesim-*-standalone.html` from **[Releases](https://github.com/pink-kitsune-420/lifesim-public/releases/latest)** and double-click it |
| **Web ZIP / Self-Host** | Hosting on your own HTTPS site or local folder | Extract `lifesim-*-web.zip` and run `python3 -m http.server 8000 --bind 127.0.0.1` |
| **Run from Source** | Playing & developing locally (Node.js 22+) | `git clone https://github.com/pink-kitsune-420/lifesim-public.git && cd lifesim-public && npm install && npm run play` |

All saves live locally in your browser (`IndexedDB` / `localStorage`) and export cleanly as portable `.json` files — no accounts, no cloud lock-in, no mandatory API keys.

---

## Highlights & Screenshots

### 1. Visual Character Creator + AI Drafting

Create your character step-by-step or describe them in one sentence (`"warm painter with teal hair and round glasses"`):

![Visual Character Creator](docs/img/character-creator.png)

- **Live interactive portrait & 3D studio builder**: Mix skin tones, hairstyles, hair dyes, eye colors, expressions, glasses, facial hair, earrings, freckles, outfits, and species presets with instant preview.
- **Full identity, voice & traits**: Customize speaking voice styles (`warm`, `witty`, `shy`, `outgoing`, `direct`, `thoughtful`), decoupled gender identity & pronouns, starting skills/attributes, or optional 1-click AI character drafting when an image/text backend is connected.

### 2. Unified Render Pipeline, Art Styles & Character Studio

Open **[Animation Lab](https://pink-kitsune-420.github.io/lifesim-public/#animation-lab)** or **Scene Studio** from the title screen:

- **4 presentation modes from one character**: Switch between **3D**, **2.5D**, **2D Puppet**, and **Sprites**, or open **Compare modes** to preview all four side by side (desktop 4-column strip, mobile 2×2 grid).
- **11 canonical `RenderStyle` profiles**: Switch between **Modern Anime Cel** (default), **Anime Hard Cel**, **Soft Anime**, **Semi-Realistic Illustrated**, **Painterly Cozy**, **Editorial Realism**, **Watercolor**, **Comic Halftone**, **Pixel Art**, **Pixel Modern**, and **Chibi**, each with presentation-only stepped cadence (`smooth`, `24fps`, or `12fps`).
- **Capability-driven Species & Body Plans**: Explore biped, digitigrade, taur, serpentine, winged, aquatic, and multi-limbed body plans with matching 2D/3D coat markings, declarative Studio controls, and optional **AI Sprite Polish** kit export.
- **Experimental 3D world**: Room activities, companions, and a shared clock work offline in single-player; run `npm run world:server` from a source checkout for a local loopback multiplayer session.
- **A world of your own, with friends in it**: one server runs, saves and serves the whole game, and everyone who opens its page lives in the same world.

  ```sh
  npm run build
  npm run world:play -- --world city --save world-saves/our-world.json --serve-web apps/web/dist --bind lan --invite <code>
  ```

  `--world` is `city`, `town` or `aldermere`; without `--bind lan` only this computer can join. The file is written every minute and when the server stops, with the one before it kept beside it as `.before`. Only let in people you trust: the server checks that nobody acts for another player, but takes their word for what they do themselves, and every copy of the game holds the whole world, other players' private messages included. AI replies are thought up on each player's own computer, and their keys stay there.

### 3. Centered Interactive Pocket Device (`Phone` · `Grimoire` · `Commlink`)

Your in-world companion lives cleanly inside a themed handheld device overlay tailored to your world tier and setting:

![Centered Handheld Pocket Device](docs/img/phone-overlay.png)

- **At-a-glance status**: Time, weather, venue, unread message threads, journal notes, and upcoming shifts or rent cues.
- **Messages, calls & meetups**: Text contacts in your own voice, place quick calls, or tap **Invite here** to meet friends across town.
- **Finances, Jobs, Markets & Diegetic Browser**: Check bank accounts and CDs, browse local venues and newspapers, trade markets, snap candid photos, and keep private diary notes.

### 4. Desktop Split-Rail Workspace & Mobile-First Controls

Designed cleanly across desktop widescreen and mobile touch screens:

- **Desktop**: Full-bleed illustrated venue banner with room switcher and optional 2D interior map beside a live **Needs · People Here · Actions** rail.
- **Mobile**: Compact two-row status header, swipeable room tabs, situational next-step bar, and thumb-friendly bottom dock.

<img src="docs/img/mobile-play.png" alt="Mobile Play View" width="320" />

### 5. AI Story Director, Place Designer & Modding Studio

Open **Settings → Story Director** or **AI & Mods** anytime mid-save to reshape the world:

- **Director Whisper & Custom Storylets**: Type a 1-sentence prompt to generate playable multi-step branching scenes (via your AI or built-in offline composer).
- **AI Place & Room Designer**: Describe a new café, bookshop, studio, or garden to generate atmospheric rooms and add it live to town.
- **Calendar, Health & World Bundles**: Schedule custom town events, tune cozy vs. clinical body/health simulation rules, or export/import entire worlds as `.lifesim-world.json`.

---

## Optional AI & Image Model Setup

LifeSim works completely offline with deterministic prose and original procedural SVG/3D art (portraits, room interiors, items, dishes, and website banners).

When you want dynamic dialogue, live neighborhood websites, AI character drafting, or generated raster art:

- Open **AI & Art Setup** from the title screen — the wizard **automatically scans** localhost ports for **Ollama**, **LM Studio**, **llama.cpp**, **KoboldCpp**, **ComfyUI**, and **Automatic1111 / Forge**.
- See **[docs/AI-SETUP.md](docs/AI-SETUP.md)** for step-by-step local commands, CORS tips, Cloud BYO-key providers (OpenRouter, OpenAI, Groq, Together), and recommended MIT/Apache-2.0 image models (`FLUX.1-schnell`, `Sana-Sprint 1.6B`, `Z-Image Turbo`).

---

## Documentation

| Guide | What it covers |
| :--- | :--- |
| **[docs/ALPHA.md](docs/ALPHA.md)** | Getting started, cafés, card & board games, saves, and feedback |
| **[docs/AI-SETUP.md](docs/AI-SETUP.md)** | Local & cloud AI text/image setup and CORS flags |
| **[docs/STUDIO.md](docs/STUDIO.md)** | Character Studio, body plans, clothing fit, and editing API |
| **[docs/SCENE-STUDIO.md](docs/SCENE-STUDIO.md)** | Scene Studio composition, framing, and exports |
| **[docs/MODDING.md](docs/MODDING.md)** | Writing mods, content packs, and private guest-seat relays |
| **[docs/MODDING-BODY-ANATOMY.md](docs/MODDING-BODY-ANATOMY.md)** | Body, surface, port, and edition add-on extension hooks |
| **[docs/DESIGN.md](docs/DESIGN.md)** | Engine architecture and simulation design rules |
| **[docs/RELEASE.md](docs/RELEASE.md)** | CI workflows, GitHub Pages, and release tagging checklist |
| **[CHANGELOG.md](CHANGELOG.md)** | Full release history |

---

## Project Architecture & Modding

LifeSim is built on an event-sourced TypeScript core where **every mod compiles deterministically** and replays identically from the event log:

- `packages/engine`: Core event log, deterministic RNG, registries, action tree (`buildActionIndex`), and save/replay engine.
- `mods/*`: Modular gameplay systems (`core-life`, `city`, `town`, `work`, `home`, `bank`, `health`, `style`, `social`, `phone`, `diary`, `drama`, `story`, `activities`, `ai`, `ai-dialogue`, `scenes`, `portraits`).
- `packages/bundled`: High-level studios (`character-wizard`, `world-forge`, `procedural-art`, `assets`, `pose-rig`).
- `apps/web`: Svelte 5 progressive web app + Vite single-file HTML builder.

### Community Extensions & Alternate Editions

This GitHub repository ships the clean **Base Edition**. External community extensions and separately hosted alternate editions can plug in at runtime via `registerEditionAddon`, `registerAnatomyExtension`, and `registerRigBodyLayerHook` without modifying Base saves or game logic (see **[docs/MODDING-BODY-ANATOMY.md](docs/MODDING-BODY-ANATOMY.md)**).

- **Uncensored Edition (18+, External Add-On Repo)**: **[gitgud.io/pinkkitsune420/lifesim-uncensored](https://gitgud.io/pinkkitsune420/lifesim-uncensored)** (hosted separately on GitGud.io).

---

## Developer Quick Commands

```bash
npm install          # Install workspaces (Node.js 22+)
npm run play         # Build & launch local server in your browser
npm run build:html   # Build portable standalone apps/web/dist/lifesim.html
npm run typecheck    # TypeScript + svelte-check
npm test             # Run all Vitest suites (timing specs run sequentially)
npm run sim -- 7 1   # Run 7-day deterministic playtest invariant check
npm run e2e          # Build & run Playwright end-to-end tests
```

---

## License

LifeSim is released under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE).

- **Use it freely.** You may use, copy, change, sell and redistribute LifeSim, including in commercial games, as long as you keep the license and notices.
- **Characters you make are yours.** Characters, models, sprite sheets and saves you create with LifeSim belong to you, and you may use them in your own games and projects.
- **Patent protection.** Everyone who contributes grants a patent license for their contribution. Anyone who sues claiming LifeSim infringes a patent loses their license to it.
- **The name is not licensed.** The license doesn't grant use of the LifeSim name or logo (section 6). A changed version must use its own name and must not present itself as LifeSim.
- **Modding examples stay MIT.** Files in `examples/` and the mod templates in `templates/` are MIT, so mod authors can copy them with the least paperwork.
- **Earlier versions.** Versions published before this change were released under MIT, and those copies keep that license.

Third-party dependency notices are generated automatically into `dist/licenses/dependencies.md` via `npm run licenses`.
