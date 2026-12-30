# LifeSim `v0.12` Phase 2 Roadmap — Living Daily Life, In-World Interactions & Polish

> **Status:** Complete on `feat/living-world` (Phase 1 Slices 1–6 + Phase 2 Slices 7–12 implemented & ready for owner release review).
> **Companion Doc:** [ROADMAP-V0.12.md](ROADMAP-V0.12.md) (Phase 1: World Hierarchy, Terrain, Materials, Factories, Structures/Decks & Modular Jobs).
> **Release Goal:** Ship Phase 1 (`Slices 1–6`) + Phase 2 (`Slices 7–12`) together as one cohesive, deeply polished **`v0.12.0-alpha`** — leaving **`v0.13.0-alpha` (`feat/living-character`)** focused on universal anatomy, physiology, brain, and autonomy.

Phase 1 built the universal, physically interactable world substrate. **Phase 2 turns everyday life inside that world into fully animated, controllable, diegetic in-world interactions** across `2D Side`, `2.5D`, and `3D` — opening the fridge/larder to grab real items into your hands, cooking live on the counter and stove, playing chess/checkers/poker/solitaire right on room and café tables, grooming, lounging, working stations, and sharing those spaces with NPCs and co-op players — while cleaning up the classic Text/VN minigame panels so they shine where they belong instead of hijacking spatial views.

---

## 1. Core Architectural Pillars (Settled Design Decisions)

1. **Shared Live-Interaction & Choreography State Machine:**
   - Introduce **`mods/core-life/src/live-interactions.ts`** paired with **`apps/web/src/components/world/world-choreography-bridge.ts`**.
   - Every live interaction is a single deterministic, replayable (`game.emit()`) session driving `2D Side`, `2.5D`, and `3D` simultaneously with view-specific framing and full `Text` / `VN` parity.
2. **Interaction Mode Policy (`Live In-World` / `Classic Panel` / `Quick Auto`):**
   - Spatial views (`2D Side`, `2.5D`, `3D`) **default to `Live In-World`** — legacy modal minigames (`CookingPop`, `KitchenCounterGame`, `DishwashSinkGame`, `GameBoard`, `PokerTable`, `Solitaire`, `UniversalMinigameStage`) no longer hijack spatial gameplay.
   - `Text` and `VN` modes keep cleaned-up, cohesive classic panels.
   - A compact **`Play Mode` quick-toggle** right on the interaction HUD (plus a **`Finish Step` / Skip** button) lets players swap freely between `Live In-World`, `Classic Panel`, and `Quick Auto` so daily routines never feel tedious.
3. **Hybrid Physical Props + Guided Stations:**
   - Physically open fridge, pantry, larder, cold-locker, and closet doors to reveal real stocked items on shelves.
   - Pick items directly into character hands (extending `held-here.ts`, `grip.ts`, `act-props.ts`, and `act-props-3d.ts`), carry them across the room, and place them onto real **`Surface`** slots (`mods/core-life/src/surfaces.ts`: counters, cutting boards, burners, tables, sinks, workbenches).
   - Run animated, controllable station steps (`chop`, `stir`, `flip`, `season`, `wash`, `move-piece`, `deal-card`, etc.) with guided visual affordances and optional quick-finish.
4. **Smart Hybrid Camera & Always-Interruptible Controls:**
   - Precision stations (open fridge interior, cutting board/stove, tabletop chess/cards, workbench, mirror) smoothly ease into a **focus-zoom camera** tailored to `2D Side`, `2.5D`, and `3D`.
   - Quick furniture interactions (sit, drink, read, sleep, shower, lounge) stay in the **seamless in-room camera** with clear world indicators.
   - Every interaction is immediately interruptible with **`Esc`** or **`WASD`**.
5. **Hybrid Gentle-Clock + Live Station Heat:**
   - Picking items, browsing shelves, and thinking over chess moves or card hands are **unhurried** (world time advances per step or turn — never rushes you).
   - Active burners, kettles, ovens, and sinks tick **live** with crisp visual and audio doneness/overflow cues, paired with a **`Cozy` / `Living` forgiveness toggle** (matching Phase 1's `economy.realism` ethos).
6. **Reusable Procedural Pose Clips & Species/Scale Fit:**
   - Build one lightweight procedural animation clip library (`open-door`, `reach-shelf`, `carry-tray`, `chop`, `stir`, `flip-pan`, `eat-utensil`, `wash-scrub`, `move-piece`, `deal-card`, `pour-drink`, `sit-lean`, `lie-down`, `shower-wash`, `fold-laundry`, `craft-hammer`, `type-desk`) scaled automatically through `occupantProfile` (regular, chibi, tall/giant, centaur, harpy, serpentine, aquatic).
   - Zero heavy baked assets — preserves `StreetScene` balanced tris `<= 360,000` and Firefox `2D Side` FPS parity.
7. **Full NPC & Multiplayer Parity:**
   - Town and household NPCs run the **exact same** fridge, cooking, eating, grooming, and tabletop state machine with visible held props (extending `mods/core-life/src/living.ts`).
   - Multiplayer co-players share kitchens, chores, and tabletop seats (`chess`, `checkers`, `poker`) live through **`WorldHost`** event sync (`game.emit()`).
8. **100% Procedural WebAudio Soundscape & Diegetic VFX:**
   - Zero binary audio files (keeps single-file `lifesim.html` compact and MIT-clean), extending **`atmosphere-audio.ts`** and **`atmosphere-particles.ts`**:
     - Fridge door latch + hum/light glow, knife chop, pan sizzle, boiling steam, sink splash/suds, ceramic plate clink, chess piece wood clack, card riffle/snap, workbench tap, soft floating diegetic progress rings.
   - Full mute/volume controls, visual caption parity, and `prefers-reduced-motion` support.

---

## 2. Six Vertical, Always-Green Phase 2 Slices (`Slices 7–12`)

| Slice        | Deliverable                                                                  | Key Scope                                                                                | Exit Gate                                                             |
| ------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Slice 7**  | Live Interaction Spine, Hybrid Camera, Pose Clips, Prop Sockets & P1 Polish  | `live-interactions`, station routing, focus camera, foley/VFX, Phase 1 polish            | `saves.test < 300 ms`, `concrete` slab, zero modal hijacks in 2D/3D   |
| **Slice 8**  | Hero Kitchen & Food Loop (Fridge/Larder → Prep → Stove → Plate → Eat → Sink) | Openable doors, shelf stock, guided + improv cooking, live heat, eating, sink wash       | 13-pack era variants, NPC + co-op kitchen parity, proof sheet         |
| **Slice 9**  | Universal In-World Tabletop & Card Games Engine                              | Chess, Checkers, Poker, Solitaire & custom JSON boards live on room/cafe/park tables     | Arm-reach piece/card anims, table banter, MP seat sync, proof sheet   |
| **Slice 10** | Home Living, Grooming, Wardrobe & Domestic Chores In-World                   | Bed, shower/bath/mirror, openable closet/outfit pick, laundry, tidy, couch/TV/read/phone | Species/scale fit, props held in hands, NPC home loops, proof sheet   |
| **Slice 11** | Work, Crafting, Café & Hobby Stations In-World                               | Modular `workstations`, barista/shop counters, desk PC/study, gym/yoga/sparring          | Wired to `world-verbs` & `job-roles`, live shift feedback, proof      |
| **Slice 12** | Classic Text/VN Minigame Cleanup, 13-Pack Sweep & `v0.12.0-alpha` Readiness  | Modernize classic panels, full 13-pack + MP E2E sweep, companion parity, release docs    | All 13 packs, MP kitchen + tabletop E2E, `lifesim-uncensored` green   |

---

## 3. Slice-by-Slice Scope

### Slice 7 — Live Interaction Spine, Hybrid Camera, Pose Clips, Prop Sockets & Phase 1 Polish

- **State machine (`mods/core-life/src/live-interactions.ts`):**
  - Replayable events: `world.interact.session`, `world.interact.step`, `world.interact.cancel` (sparse flag pruned on end/cancel so idle saves stay byte-clean).
  - Option: `interaction.mode` (`'live' | 'classic' | 'quick'`, default `'live'` in spatial views, `'classic'` in `Text`/`VN`).
- **View routing & HUD:**
  - Update `apps/web/src/components/world/world-station-dispatch.ts` so `2D Side`, `2.5D`, and `3D` launch live in-world sessions by default instead of modal minigames.
  - Compact diegetic HUD strip: `Play Mode` switcher (`Live` / `Panel` / `Quick`), current step hint, `Finish Step`, and `Esc` exit.
- **Hybrid focus camera & pose/prop library:**
  - Smooth, `Esc`/`WASD`-interruptible camera easing across `WorldStage2D.svelte`, `2.5D`, and `WorldStage3D.svelte`.
  - Shared procedural clip definitions + hand/surface prop socket mapping (`held-here.ts`, `grip.ts`, `act-props.ts`, `act-props-3d.ts`).
- **Procedural WebAudio & diegetic VFX:**
  - Extend `atmosphere-audio.ts` (procedural WebAudio synthesizer bank, zero binary assets, mute/volume + captions) and `atmosphere-particles.ts` (steam, sizzle, bubbles, droplets, sparks, reduced-motion safe).
- **Phase 1 Polish Bundle (folded in cleanly):**
  - Add distinct `'concrete'` slab material to `terrain-deltas.ts` and switch `deck-vehicles.ts` (`concrete-mixer`) from `'asphalt'` to `'concrete'`.
  - Polish `RoleComposerPanel.svelte`: keep shift payout + export notices separate, widen role `<select>`, expand JSON preview + add a one-click Copy button.
  - Fix World Atlas currency symbol parity in `ExteriorMap.svelte` (match HUD currency symbol across packs).
  - Shave headroom on `Game.load` / `SaveStore.read` so 60-day `apps/web/test/saves.test.ts` clears `< 300 ms` with comfortable margin (never relaxing the `300 ms` budget).

### Slice 8 — Hero Kitchen & Food Loop (`Fridge/Larder → Prep → Stove → Plate → Eat → Sink`)

- **Openable cold/dry storage across all 13 packs:**
  - `modern`: fridge + freezer + pantry cabinets; `medieval`/`primitive`: larder chest/shelf + root bin + hearth/cauldron; `scifi`: cold-locker + ration bay + induction cooktop.
  - Door swings open physically (2D/2.5D/3D) with interior light glow, hum audio, and real stocked items painted/rendered on shelves.
- **Both Recipe-Guided & Free-Form Improv:**
  - Pick a recipe to **highlight needed items** on shelves, OR freely grab any ingredient into character hands and carry it to the counter/cutting board/pan to improvise a dish.
- **Animated interactive stations:**
  - Counter prep (`chop`, `mix`, `season` with knife/board motion and ingredient slices).
  - Live stove/hearth (`heat`, `stir`, `flip`, steam & sizzle particles, live doneness ring with `Cozy`/`Living` burn forgiveness).
  - Plate onto `Surface` slots, sit at dining table, eat with visible utensils/bowl, and carry dirty plates to the live sink (`wash-scrub`, running water, suds, splash audio).
- **NPC & Multiplayer parity:**
  - Residents run the same loop visibly; co-op players share counters, burners, and sink queues via `WorldHost`.

### Slice 9 — Universal In-World Tabletop & Card Games Engine

- Bind `mods/activities` (`chess.ts`, `checkers.ts`, `poker-table.ts`, `solitaire.ts`, `board-rules.ts` custom JSON pack boards) to real `Surface` tables in homes, cafés, taverns, parks, and halls.
- Players sit physically opposite an NPC or multiplayer player; focus-table camera frames the board cleanly across `2D Side`, `2.5D`, and `3D`.
- Real piece pick/slide animations, card dealing/peeking/chip betting animations, procedural wood clack & card riffle audio, and live table-banter speech bubbles (`SpeechBubbles.svelte`).
- Multiplayer seat joining & turn sync via `WorldHost` (`game.emit()`).

### Slice 9b — First-Person Interactive POV, Direct 3D/2D Clicking, PvP Fairness & Card Privacy

- **Shared Spine First-Person POV:** Add a 1-click **`[V]` 1st Person** toggle in `LiveInteractionHud` plus an **Auto-FPV at stations** option (`interaction.autoFpv`). Station FPV calls `setHeadVisible(false)` so only the player's head hides while their actual arms, hands, sleeves, and species scale stay visible reaching for chess pieces, cards, and kitchen props.
- **Direct 3D/2.5D Raycasting & 2D Hotspots:** Add zero-idle-triangle `LiveStation3DProps` (clickable 3D board squares, piece tokens, tilted card fan peek, and kitchen counter/stove/fridge props) plus 2D canvas hotspots paired with a sleek, collapsible **right-side mini-dock** (keeping seated characters, floating `SpeechBubbles`, and top zoom bar unobstructed; `Classic Panel` mode preserved for Text/VN).
- **Multiplayer PvP Tabletop Fairness (`mp-policy` + Host Config + Relay):** Configurable `disablePvpAutoplay`, `disablePvpHints`, `allowPveAssist`, `turnClockSec` (`0 | 30 | 60 | 120`), `timeoutPolicy` (`auto-play | forfeit`), and `allowCashStakes` across `mp-policy.ts`, `mods/activities`, `MultiplayerModal`, `apps/world-server/world-room.mjs`, and `apps/relay/server.mjs`.
- **Held-Card Privacy & Streamer Censoring:** Server-side hole-card stripping per peer in `world-room.mjs` (never leaking opponent faces over the wire), remote card-back/blur rendering, local **Hold-to-Peek (`Space`/button)** + optional Click-to-Lock when Streamer Mode is off, configurable censor style (`classic-back | pixel-blur | frosted-bar | custom-pack`), and spectator privacy toggle (`spectatorsSeeHoleCards`).

### Slice 9c — Illustrated 2D First-Person Station View

- Pressing **`[V]` 1st Person** (or enabling **Auto-FPV**) in `2D Side` / `2D Top` enters **`LiveFirstPerson2D.svelte`**: an illustrated, era- and time-of-day-matched first-person tabletop/kitchen stage (`live-fpv-2d.ts`) with zero WebGL required.
- Renders your **opponent or dining companion across the table** with live floating speech bubbles, **directly clickable perspective Chess/Checkers boards, Poker felt with fanned cards in-hand (Streamer Blur / Frosted Bar / Hold-to-Peek), Solitaire, and Kitchen Fridge/Prep/Stove/Dining stations**, and **illustrated 2D foreground hands & sleeves** matching your character's real skin tone and outfit colors.
- Automatically hides the side-dock while in 2D First-Person mode so the whole screen becomes the interactive station; `Exit 1st Person (V)` stays anchored cleanly at the bottom.

### Slice 10 — Home Living, Grooming, Wardrobe & Domestic Chores In-World

- **Bed & rest:** animated climb-in, blanket pull, sleep/nap breathing, alarm wake, `Finish Step` skip.
- **Bathroom & grooming:** mirror focus camera, sink face-wash/tooth-brush, animated shower/bath with rising steam and water droplets.
- **Wardrobe & dressing:** openable closet/dresser doors showing garment silhouettes, pick outfits directly into hands/body (`GarmentRoom` / `surfaces.ts` integration).
- **Chores & lounging:** hamper → washer/tub → hang/fold laundry, floor sweep/tidy clutter, couch/chair lean with TV glow, held mugs, books, and phones across all eras and species scale traditions.

### Slice 11 — Work, Crafting, Café & Hobby Stations In-World

- Bring Phase 1's modular **`workstations`** (smelter, kiln, sawmill, lathe, loom, refinery, assembly bench) alive with animated tool clips, sparks/glow, progress rings, and physical stock placement.
- Add live **café/barista & shop counter** interactions (pour espresso/tea, hand across counter, ring up patrons), **desk computer/study/ledger** interactions, and **gym/yoga/sparring** stations.
- Wire every station directly into **`world-verbs`** (`hands-on | queued | managed`) and **`job-roles`** so working a shift feels tangible and controllable.

### Slice 12 — Classic Text/VN Minigame Cleanup, 13-Pack Sweep & `v0.12.0-alpha` Release Readiness

- **Classic panels polished** (used in `Text` / `VN` or when user switches `Play Mode` to `Classic Panel`):
  - `CookingPop.svelte`, `KitchenCounterGame.svelte`, `DishwashSinkGame.svelte`, `UniversalMinigameStage.svelte` (fixed `spec.cues` undefined crash), `GameBoard.svelte`, `PokerTable.svelte`, and `Solitaire.svelte` — unified focus rings, `prefers-reduced-motion` support, tight outer frames, accurate `{remaining} / {totalTarget}` dish counter, and responsive `390×844` mobile layout.
- **In-world Render Audit fixes:**
  - `LiveStation3DProps` aligns flush to real furniture `perch.on` (and adds a grounded wooden pedestal when free-standing), `ActProps3D` skips duplicate worktop geometry (`skipWorktop`), `'bed-blanket'` uses lying/sleeping posture in 2D and 3D, all 4 right-side live docks clear the top zoom/mode bar (`top: 6.8rem`), `WorldStreetHud` hides redundant proximity `[E]` prompts while a live session is active, and `LiveFirstPerson2D` Zoom Overlay upgrades kitchen Stove/Prep/Fridge/Eat visuals.
- **Full 13-pack live sweep & MP parity:** verified across all 13 built-in packs (`city` through `glimmerfell`), plus MP tabletop PvP fairness policy, card privacy, and `Game.replay` determinism.
- **Read-only companion edition verification** (`lifesim-uncensored` unit tests, build, desktop/mobile cross-save E2E).
- Update `docs/WORLD.md`, `docs/MODDING.md`, `CHANGELOG.md`, and complete the `v0.12.0-alpha` release checklist.

---

## 4. Cross-Cutting Invariants & Exit Gates (Every Slice)

Every slice in Phase 2 (`Slices 7–12`) must keep:

1. **Deterministic Replay & Zero Render RNG:** `Game.replay(content, game.log).world` equals `game.world`. Cameras, procedural animation clips, particles, and WebAudio synthesis **never** mutate `game.rng`.
2. **Engine Independence & Boundary Hygiene:** Zero setting assumptions in `packages/engine`, zero `@lifesim/mod-*` imports in `apps/web`, and `public:check`, `boundary:check`, `licenses`, and `pack:audit` (`13/13`) exiting `0`.
3. **Save Compatibility & Compaction:** Additive fields only, sparse/pruned live-session flags, `v0.11.0-alpha` saves load cleanly, and 60-day `saves.test.ts` stays strictly `< 300 ms`.
4. **Safety & Inclusivity:** `ADULT_AGE = 18` enforced, species/stature traditions honoured across all furniture & stations, full `a11y` and `prefers-reduced-motion` parity.
5. **Performance Budgets:**
   - `StreetScene` 3D visible triangles (`balanced`, 2 chunks) `<= 360,000`.
   - `npm run bench:world -- --strict` green (`14/14`).
   - Sequential Firefox `2D Side` `1920×860` walk matches or beats baseline FPS (`0.0` copy/frame).
   - Dedicated Firefox software visual proof sheet captured & inspected directly for every slice.
6. **Companion Edition Parity:** Read-only `lifesim-uncensored` unit tests, build, and cross-save E2E pass on every slice.
