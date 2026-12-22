# LifeSim

An open, modular, browser-first **slice-of-life & cognitive roleplay simulation** that runs **100% offline in your browser** — and optionally connects to **your own local or cloud AI text & image models** when you want generative storytelling, character drafting, custom venues, or painted worlds.

[![Apache-2.0 License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

![LifeSim Desktop Play View](docs/img/screenshot.png)

## Content notice

All characters in LifeSim are fictional adults aged 18 or older, in every edition. None are based on real people; any resemblance is coincidental. The engine enforces this: a character under 18 can't be created, added by a mod, or loaded from a save.

## Development preview (`v0.10.0-alpha.6`)

Render Unification (Phases 0–10) is now on `main`: inspect any character across unified **3D**, **2.5D**, **2D Puppet**, and **Sprites** presentation modes (with a side-by-side **Compare modes** strip), switch across **11 canonical `RenderStyle` profiles** (including **Modern Anime Cel**, **Anime Hard Cel**, **Editorial Realism**, **Comic Halftone**, and **Chibi**) with presentation-only **`smooth` / `24fps` / `12fps`** stepped cadence, explore **capability-driven Species & Body Plans** with matching 2D/3D coat markings and declarative Studio controls, and optionally export or preview **AI Sprite Polish** kits. Winged, coiled, and multi-limbed body plans, horns, luminous veins, eye patterns, gills, and dorsal nodes save cleanly with a look.

The experimental 3D world adds room activities, companions and a shared clock. Single-player works offline. To try a local multiplayer session from a source checkout, run `npm run world:server` after installing dependencies. The server listens on the loopback interface by default. Only connect to hosts you trust.

---

## 3 Easy Ways to Play

| Mode | Best for | How to start |
| :--- | :--- | :--- |
| **GitHub Pages / Web** | Zero install — play anywhere on desktop or phone | Open the deployed Pages site (`.github/workflows/pages.yml` builds `apps/web/dist`) |
| **Single-File Offline HTML** | Carrying a portable file on USB or opening directly via `file://` | Run `npm run build:html` and double-click `apps/web/dist/lifesim.html` |
| **One-Command Local Server** | Playing & developing locally | Run `npm install && npm run play` (builds & opens `http://127.0.0.1:4173`) |

All saves live locally in your browser (`IndexedDB` / `localStorage`) and export cleanly as portable `.json` files — no accounts, no cloud lock-in, no mandatory API keys.

---

## Highlights & Screenshots

### 1. Visual Character Creator + AI Drafting

Create your character step-by-step or describe them in one sentence (`"warm painter with teal hair and round glasses"`):

![Visual Character Creator](docs/img/character-creator.png)

- **Live interactive SVG portrait builder**: Mix skin tones, 9 hairstyles, hair dyes, eye colors, expressions, glasses, facial hair, earrings, freckles, and shirt palettes with instant preview.
- **Full identity, voice & traits**: Customize speaking voice styles (`warm`, `witty`, `shy`, `outgoing`, `direct`, `thoughtful`), decoupled gender identity & pronouns, starting skills/attributes, outfits, or optional 1-click AI portrait generation when an image backend is connected.

---

### 2. Centered Interactive Pocket Device (`Phone` · `Grimoire` · `Commlink`)

Your in-world companion lives cleanly inside a themed handheld device overlay tailored to your world tier and setting:

![Centered Handheld Pocket Device](docs/img/phone-overlay.png)

- **At-a-glance status**: Time, weather, venue, unread message threads, journal notes, and upcoming shifts or rent cues.
- **Messages, calls & meetups**: Text contacts in your own voice, place quick calls, or tap **Invite here** to meet friends across town.
- **Finances, Jobs, Markets & Diegetic Browser**: Check bank accounts and CDs, browse local venues and newspapers, trade markets, snap candid photos, and keep private diary notes.

---

### 3. Desktop Split-Rail Workspace & Mobile-First Controls

Designed cleanly across desktop widescreen and mobile touch screens:

- **Desktop**: Full-bleed illustrated venue banner with room switcher and optional 2D interior map beside a live **Needs · People Here · Actions** rail.
- **Mobile**: Compact two-row status header, swipeable room tabs, situational next-step bar, and thumb-friendly bottom dock.

<img src="docs/img/mobile-play.png" alt="Mobile Play View" width="320" />

---

### 4. AI Story Director, Place Designer & Modding Studio

Open **Settings -> Story Director** or **AI & Mods** anytime mid-save to reshape the world:

- **Director Whisper & Custom Storylets**: Type a 1-sentence prompt to generate playable multi-step branching scenes (via your AI or built-in offline composer).
- **AI Place & Room Designer**: Describe a new cafe, bookshop, studio, or garden to generate atmospheric rooms and add it live to town.
- **Calendar, Health & World Bundles**: Schedule custom town events, tune cozy vs. clinical body/health simulation rules, or export/import entire worlds as `.lifesim-world.json`.

---

## Optional AI & Image Model Setup

LifeSim works completely offline with deterministic prose and original procedural SVG art (portraits, room interiors, items, dishes, and website banners).

When you want dynamic dialogue, live newspaper websites, AI character drafting, or generated raster art:

- Open **AI & Art Setup** from the title screen — the wizard **automatically scans** localhost ports for **Ollama**, **LM Studio**, **llama.cpp**, **KoboldCpp**, **ComfyUI**, and **Automatic1111 / Forge**.
- See **[docs/AI-SETUP.md](docs/AI-SETUP.md)** for step-by-step local commands, CORS tips, Cloud BYO-key providers (OpenRouter, OpenAI, Groq, Together), and recommended MIT/Apache-2.0 image models (`FLUX.1-schnell`, `Sana-Sprint 1.6B`, `Z-Image Turbo`).

---

## Project Architecture & Modding

LifeSim is built on an event-sourced TypeScript core where **every mod compiles deterministically** and replays identically from the event log:

- `packages/engine`: Core event log, deterministic RNG, registries, action tree (`buildActionIndex`), and save/replay engine.
- `mods/*`: Modular gameplay systems (`core-life`, `city`, `town`, `work`, `home`, `bank`, `health`, `style`, `social`, `phone`, `diary`, `drama`, `story`, `activities`, `ai`, `ai-dialogue`, `scenes`, `portraits`).
- `packages/bundled`: High-level studios (`character-wizard`, `world-forge`, `procedural-art`, `assets`, `pose-rig`).
- `apps/web`: Svelte 5 progressive web app + Vite single-file HTML builder.

See **[docs/MODDING.md](docs/MODDING.md)**, **[docs/MODDING-BODY-ANATOMY.md](docs/MODDING-BODY-ANATOMY.md)**, and **[docs/DESIGN.md](docs/DESIGN.md)** for full modding hooks, body/anatomy extension APIs, and content pack authoring.

### Community Extensions & Alternate Editions

This GitHub repository ships the clean **Base Edition**. External community extensions and separately hosted alternate editions can plug in at runtime via `registerEditionAddon`, `registerAnatomyExtension`, and `registerRigBodyLayerHook` without modifying Base saves or game logic (see **[docs/MODDING-BODY-ANATOMY.md](docs/MODDING-BODY-ANATOMY.md)**).

- **Uncensored Edition (18+, External Add-On Repo)**: **[gitgud.io/pinkkitsune420/lifesim-uncensored](https://gitgud.io/pinkkitsune420/lifesim-uncensored)** (hosted separately on GitGud.io).

---

## Developer Quick Commands

```bash
npm install          # Install workspaces
npm run play         # Build & launch local server in your browser
npm run build:html   # Build portable standalone apps/web/dist/lifesim.html
npm run typecheck    # TypeScript + svelte-check
npm test             # Run all Vitest unit & simulation suites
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
