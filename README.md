# LifeSim

An open, modular **life simulation in an open world** that runs **100% offline in your browser**. Explore **13 built-in era & setting packs** — from a modern city or harbour town to Neolithic, medieval, industrial, steampunk, solarpunk, arcane, ruined, and space-station worlds — and see it as text, a visual novel, 2D, 2.5D, or 3D. Friends can join you in one shared world, and you can connect **your own local or cloud AI models** for conversations, stories and pictures.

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

### 1. One Open World, in Every View

![The same town in 3D, 2.5D, Side and Top-Down](docs/img/world-views.png)

- **13 built-in era & setting packs**: `city`, `town`, `aldermere`, `wrenfield`, `farlight`, `stone-hearth`, `ironbridge`, `new-foundry`, `oakridge`, `brassworks`, `highspire`, `sunreach`, and `glimmerfell` across primitive, medieval, industrial, steampunk, modern, solarpunk, arcane, ruined, and space-station kits.
- **Step out of your front door** onto a street that carries on into hills, woods, lakes, mountains, caves and the sea. Walk, drive, cycle, ride a horse, take era-matched trains, sail, swim, dive, or fly if your character can.
- **Seamless walk-in modular buildings & 360° cutaway views**: 3-tier LOD blueprints, hinged inward-swinging doors, multi-storey stairwells, indoor rain/snow masking, tabletop board & card games, live furniture placement, and custom house building.
- **Live performance profiler & configurable rendering**: press `F3` for real-time frame/phase/triangle/cache metrics and tune Quality/Performance presets, shadow refresh cadence, ground cover, 2D caching, and 3-tier NPC distance LOD in Settings.
- **Text, Visual Novel, Side, Angled 2D, Top-Down, 2.5D and 3D** all show the same saved world. Change view whenever you like and carry on from the same spot.
- **Living world systems**: era-matched supply chains & player-owned businesses, civic councils & 5-era courts, shared adult households, vehicle workshops & tuning, realistic plumbing/sewers/sanitation, building hazards & utility-coupled fire brigades, and staged rockets, space stations & colonies.
- **People live their day where you can see it**: they walk to work, gather for Market Day & Council debates, cook, read, garden, forage, and rest, and you can stop them for a word.
- **Plenty to do**: farming and gardens of your own, wild herbs and mushrooms, fishing, livestock & animals that come to trust you, cooking, work, sport and table games.
- **Fighting, wounds and a little magic**, as realistic or as gentle as you set them, or not at all.

![A farm, a wreck on the sea bed, a castle and a tavern](docs/img/world-places.png)

**[Read the guide to the world](docs/WORLD.md)**

### 2. Live There Together

One server can run, save and serve the whole game, and everyone who opens its page lives in the same world, each in the view they like.

```sh
npm run build
npm run world:play -- --world city --serve-web apps/web/dist
```

**[Read the hosting guide](docs/HOSTING.md)** before you let others in: it covers invites, saves and why to invite only people you trust.

### 3. Visual Character Creator + AI Drafting

Create your character step-by-step or describe them in one sentence (`"warm painter with teal hair and round glasses"`):

![Visual Character Creator](docs/img/character-creator.png)

- **Live interactive portrait & 3D studio builder**: Mix skin tones, hairstyles, hair dyes, eye colors, expressions, glasses, facial hair, earrings, freckles, outfits, and species presets with instant preview.
- **Full identity, voice & traits**: Customize speaking voice styles (`warm`, `witty`, `shy`, `outgoing`, `direct`, `thoughtful`), decoupled gender identity & pronouns, starting skills/attributes, or optional 1-click AI character drafting when an image/text backend is connected.

### 4. Unified Render Pipeline, Art Styles & Character Studio

Open **[Animation Lab](https://pink-kitsune-420.github.io/lifesim-public/#animation-lab)** or **Scene Studio** under **Creator Tools** on the title screen:

- **4 presentation modes from one character**: Switch between **3D**, **2.5D**, **2D Puppet**, and **Sprites**, or open **Compare modes** to preview all four side by side (desktop 4-column strip, mobile 2×2 grid).
- **11 canonical `RenderStyle` profiles**: Switch between **Modern Anime Cel** (default), **Anime Hard Cel**, **Soft Anime**, **Semi-Realistic Illustrated**, **Painterly Cozy**, **Editorial Realism**, **Watercolor**, **Comic Halftone**, **Pixel Art**, **Pixel Modern**, and **Chibi**, each with presentation-only stepped cadence (`smooth`, `24fps`, or `12fps`).
- **Capability-driven Species & Body Plans**: Explore biped, digitigrade, taur, serpentine, winged, aquatic, and multi-limbed body plans with matching 2D/3D coat markings, declarative Studio controls, and optional **AI Sprite Polish** kit export.

### 5. Centered Interactive Pocket Device (`Phone` · `Grimoire` · `Commlink`)

Your in-world companion lives cleanly inside a themed handheld device overlay tailored to your world tier and setting:

![Centered Handheld Pocket Device](docs/img/phone-overlay.png)

- **At-a-glance status**: Time, weather, venue, unread message threads, journal notes, and upcoming shifts or rent cues.
- **Messages, calls & meetups**: Text contacts in your own voice, place quick calls, or tap **Invite here** to meet friends across town.
- **Finances, Jobs, Markets & Diegetic Browser**: Check bank accounts and CDs, browse local venues and newspapers, trade markets, snap candid photos, and keep private diary notes.

### 6. Desktop Split-Rail Workspace & Mobile-First Controls

Designed cleanly across desktop widescreen and mobile touch screens:

- **Desktop**: Full-bleed illustrated venue banner with room switcher and optional 2D interior map beside a live **Needs · People Here · Actions** rail.
- **Mobile**: Compact two-row status header, swipeable room tabs, situational next-step bar, and thumb-friendly bottom dock.

<img src="docs/img/mobile-play.png" alt="Mobile Play View" width="320" />

### 7. AI Story Director, Place Designer & Modding Studio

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
| **[LifeSim Wiki](https://pink-kitsune-420.github.io/lifesim-public/wiki/)** | Every world, place, job, item and recipe, made from the game itself |
| **[docs/ALPHA.md](docs/ALPHA.md)** | Getting started, cafés, card & board games, saves, and feedback |
| **[docs/WORLD.md](docs/WORLD.md)** | The open world: views, controls, things to do, and settings for fights and magic |
| **[docs/HOSTING.md](docs/HOSTING.md)** | Running one world for you and your friends |
| **[docs/AI-SETUP.md](docs/AI-SETUP.md)** | Local & cloud AI text/image setup and CORS flags |
| **[docs/STUDIO.md](docs/STUDIO.md)** | Character Studio, body plans, clothing fit, and editing API |
| **[docs/MODDING.md](docs/MODDING.md)** | Writing mods, content packs, and private guest-seat relays |
| **[docs/MODDING-BODY-ANATOMY.md](docs/MODDING-BODY-ANATOMY.md)** | Body, surface, port, and edition add-on extension hooks |
| **[docs/DESIGN.md](docs/DESIGN.md)** | Engine architecture and simulation design rules |
| **[docs/RELEASE.md](docs/RELEASE.md)** | CI workflows, GitHub Pages, and release tagging checklist |
| **[CHANGELOG.md](CHANGELOG.md)** | Full release history |

---

## Project Architecture & Modding

LifeSim is built on an event-sourced TypeScript core where **every mod compiles deterministically** and replays identically from the event log:

- `packages/engine`: Core event log, deterministic RNG, registries, action tree (`buildActionIndex`), and save/replay engine.
- `mods/*`: Modular gameplay systems (needs, work, homes, health, friendships, weather, travel, animals, farming, fishing, foraging, woodcutting, drawing & graffiti, electricity, water & sanitation, building & hazards, industry & supply chains, spacecraft & colonies, combat, firearms, drones, magic, crafting, scavenging, infection, groups, governments, ships, changed bodies and more), and all 13 built-in game packs (`city`, `town`, `aldermere`, `wrenfield`, `farlight`, and `eras`).
- `packages/bundled`: High-level studios (`character-wizard`, `world-forge`, `procedural-art`, `assets`, `pose-rig`).
- `apps/web`: Svelte 5 progressive web app + Vite single-file HTML builder.
- `apps/world-server`: Runs a world for several players, or a meeting place for separate games.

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
npm run world:play   # Host one world for several players (docs/HOSTING.md)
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
