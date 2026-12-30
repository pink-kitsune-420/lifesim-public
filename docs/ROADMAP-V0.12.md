# LifeSim `v0.12` Roadmap — Interactable Living World & Universal Gameplay Loop

This roadmap turns LifeSim's modular foundations from `v0.11.0-alpha` into a **standardized, universal, physically interactable living world** where players and NPCs can dig, break, salvage, build, extract, process, manufacture, transport, trade, govern, and live as any role across every era and custom pack.

The subsequent release, **`v0.13.0-alpha` (`feat/living-character`)**, will apply the same standardization and depth to characters (universal body/anatomy, physiology, brain, routines, and autonomy).

> **Phase 2 Roadmap (Slices 7–12):** Phase 1 (`Slices 1–6`) is complete on `feat/living-world`. For fully animated, controllable, diegetic in-world daily life (openable fridge/larder cooking, in-world chess/checkers/poker/solitaire, grooming/wardrobe/chores, live work stations, procedural pose clips & WebAudio, Text/VN minigame cleanup, and Phase 1 polish), see **[ROADMAP-V0.12-PHASE2.md](ROADMAP-V0.12-PHASE2.md)**.

---

## 1. Vision & Core Architectural Pillars

Every design choice below reflects the settled `v0.12.0-alpha` architecture plan:

1. **Unified World Hierarchy (`Planet/Ground → Country/Polity → Region/Settlement → District → Place → Room`):**
   - Promotes macro geography and polities into one setting-free atlas contract across all 13 built-in packs and Universe Builder without renaming existing `District` or `Place` IDs.
   - **Active-bubble detail + deterministic macro sim:** Full physical interaction, terrain edits, stations, and vehicle physics run inside the player's active bubble. Off-screen settlements, factories, and regions run deterministic hourly/daily stockpile, pricing, tariff, and freight-route ticks.
   - Supports physical inter-city travel and relocation using era-appropriate transit and vehicles.

2. **Hybrid Physical Grid + Sparse Terrain Deltas & Multi-Layer Underground:**
   - Keeps procedural `landPatch()` (`LAND_STEP = 6 m`, `STEEPEST = 0.29`) as zero-cost base terrain.
   - Stores local `1–2 m` digs, pits, trenches, quarries, graded plots, and shored mine tunnels as compact **per-chunk event-sourced deltas** (`world.terrain.edit`) rather than storing raw voxels.
   - Supports multi-layer underground spaces (surface pits/quarries, basements/cellars, walkable mine shafts/tunnels, and connected sewer/utility corridors) with real geological strata (topsoil → clay/sand/gravel → bedrock/ore/crystal seams) and tunnel shoring.
   - **2D Side automatically slices away foreground earth** when digging or descending underground, matching building interior cutaways.

3. **One Material, Integrity, Breakability & Salvage Contract:**
   - Buildings, walls, windows, furniture, props, roads, trees, boulders, vehicles, and utility lines share material, mass, structural support, and durability properties.
   - Everything is physically breakable/dismantleable and drops real salvage or debris instead of vanishing.
   - **Consequences:** Wild land and owned plots are freely editable; damaging public streets, utility lines, or another person's property shows an accidental-hit guard, causes real utility/structural failures (burst pipes, downed lines, rubble), triggers owner/patrol/law responses, and dispatches town repair crews. A **Sandbox free-edit** toggle bypasses restrictions.

4. **End-to-End Physical Resource, Factory & Logistics Graph:**
   - Consolidates item, recipe, and industry flows into one unified **`extract → transport → refine → fabricate → consume → reclaim`** graph.
   - Modular era-scaled workshops and factories assembled from real processing stations (kilns, furnaces, mills, lathes, looms, refineries, assembly benches, storage) wired to power, water, fuel, and vents.
   - Logistics scale naturally by era: hand/basket → handcart/ox wagon → lorry/rail freight → pipes/conveyors/automated haulers.
   - **Economy Realism option (`Cozy` / `Living` / `Hardcore`):** `Living` (default) ships working Day-1 town supply chains with dynamic shortages and surpluses; `Cozy` softens shortfalls; `Hardcore` enforces strict zero-fallback conservation.

5. **Full Core Unification (`WorldVerb`, Structures, `Deck` Vehicles & Modular Jobs):**
   - **One Action & Activity Contract (`world-verbs`):** Unifies `[E]` street/room interactables, Text/VN choices, routine blocks, job tasks, and minigames across 2D Side, 2.5D, 3D, Text, and VN — seamlessly supporting **3-mode play** (`Hands-On ↔ Guided Task Queue ↔ Crew/Management`).
   - **One Structure Layer:** Unifies town `BuildingBlueprint`s, player-built `House`s, factories, and utility stations onto shared material, integrity, power, plumbing, and HVAC rules.
   - **One Vehicle & Machine Layer:** Consolidates every vehicle family onto shared `Deck` specs with working cargo beds, trailers, and construction/extraction machines (diggers, cranes, concrete/logging lorries, mining carts, builder bots).
   - **Composable Task-Based Modular Jobs (`job-roles`) + Living NPC Workforce:** Unifies employment shifts, business staffing, and construction crews into reusable task blocks shared by players and NPCs — supporting shift work, freelance/self-employment, owning/hiring, an in-game **Role & Business Composer**, and JSON mod packs.

6. **Host-Authoritative Multiplayer & Ecosystem Parity:**
   - Every dig, break, build, factory process, freight run, and job shift mutates world state exclusively through `game.emit()`, syncing automatically via `WorldHost`.
   - Hosts select multiplayer edit permissions: **Law/Plot default**, **Co-op shared**, or **Free edit** (with co-owned plots, businesses, and shared shifts).
   - Strictly additive registries and automatic legacy shims keep `v0.11.0-alpha` saves, `lifesim-pack` v1 packs, and external companion edition hooks working cleanly on every slice.

---

## 2. Cross-Cutting Invariants & Performance Budgets

Every slice on `feat/living-world` must preserve:

1. **Deterministic Replay & Zero Render RNG:** `Game.replay(content, game.log).world` equals `game.world`. Chunk generation, terrain delta meshing, macro settlement ticks, and rendering must **never** mutate `game.rng` (use pure deterministic hashes / scoped `Rng.fromSeed`).
2. **Engine Independence:** Keep `packages/engine` setting-free and zero `@lifesim/mod-*` imports in `apps/web` (re-export via `@lifesim/bundled`).
3. **Backward-Compatible Saves & Compaction:** Additive fields only (or explicit `migrate` + migration tests). Mark periodic full-state overwrites `noise: true` so `Game.compact()` stays exact and 60-day save/load stays within `< 300 ms`.
4. **Safety & Base Boundary:** Keep `ADULT_AGE = 18` enforced in `packages/engine/src/safety.ts`, and keep `npm run public:check`, `npm run boundary:check`, `npm run licenses`, and `npm run pack:audit` passing with exit code `0`.
5. **Rendering & Simulation Budgets:**
   - `StreetScene` 3D visible triangles (`balanced`, 2 chunks) `<= 360,000` (do **not** raise the budget).
   - `npm run bench:world -- --strict` green across all thresholds (`world init <= 800 ms`, `fresh chunk <= 40 ms`, `modular interior <= 20 ms`, `step() p95 <= 4 ms`, `interactablesNear() p95 <= 2.5 ms`).
   - Sequential Firefox 2D Side `1920×860` walk matches or beats the `v0.11.0-alpha` baseline.
6. **Read-Only Companion Parity:** Rebuild and run external companion edition compatibility tests at the end of every slice without breaking shared registries or save transfers.

---

## 3. Fragmentation Audit & Consolidation Map (`v0.11` → `v0.12`)

| Domain             | Current `v0.11.0-alpha` Split                                                                                                      | Unified `v0.12.0-alpha` Target (with Legacy Shims)                                                       |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Geography**      | Flat `District`/`Place` + optional `mods/governments` `AreaDef` + `grounds.ts`                                                     | `regions` atlas graph (`Planet/Ground → Country/Polity → Region/Settlement → District → Place → Room`)   |
| **Actions / Play** | Separate `ActionDef`, `interactablesNear()`, `LivingActDef`, `RoutineBlock`, job shifts                                            | `world-verbs` contract bridging `[E]`, Text/VN, queues, routines & job tasks (`hands-on/queued/managed`) |
| **Materials**      | Overlapping items in `mods/crafting`, `mods/building`, `mods/industry`, `mods/timber`, `mods/farming`, `mods/foraging`             | Unified `materials` + `processes` + `workstations` registries with legacy `crafting-recipes` adapter     |
| **Structures**     | Town `BuildingBlueprint` vs player-built `House` vs facility/utility prop records                                                  | Unified `Structure` + material/integrity/damage/utility contract across all building classes             |
| **Vehicles**       | 5 splits: `transport` (`vehicles`), `building` (`cargo-vehicles`/`building-machines`), `core-life` boats/air, `industry` caravans  | Unified `Deck` vehicle/machine spec with cargo beds, hitches, extraction & construction attachments      |
| **Employment**     | 3 splits: `mods/work` (`jobs`), `mods/industry` (`businessStaff`/`work-facility`), `mods/building` (`runSites`/`workOn`)           | Unified `job-roles` task-block runner shared by players & NPCs + Role/Business Composer                  |
| **MP Permissions** | Event sync exists via `WorldHost`, but no unified terrain/structure/co-op edit policy                                              | Unified `world.mp-policy` (`law-plot` / `coop-shared` / `free-edit`) enforced on world mutations         |

---

## 4. Proposed Core Contracts & Registries

These additive registries live in `mods/core-life` (setting-free) and are re-exported through `@lifesim/bundled`:

```ts
// 1. Macro geography & settlement atlas (registry: 'regions')
export interface RegionNode {
  id: string;
  name: string;
  kind: 'planet' | 'country' | 'region' | 'settlement';
  parentId?: string;
  groundId?: string;
  currencyId?: string;
  districtIds?: string[];
  worldProfile?: string;
  coords?: { x: number; y: number };
  governance?: { polity?: string; lawAreaId?: string; tariffRate?: number };
}

export interface RegionRoute {
  id: string;
  from: string;
  to: string;
  mode: 'road' | 'rail' | 'water' | 'air' | 'trail' | 'portal' | 'space';
  distanceKm: number;
  travelMinutes: number;
  freightCapacity?: number;
  active?: boolean;
}

// 2. Unified player/NPC action verb (registry: 'world-verbs')
export interface WorldVerbDef {
  id: string;
  label: string;
  category: string;
  modes: ('hands-on' | 'queued' | 'managed')[];
  targetKinds: string[];
  requiredTools?: string[];
  requiredSkills?: string[];
  minutes?: number;
  interruptible?: boolean;
  eraTags?: string[];
  actionId?: string;
  livingActId?: string;
}

// 3. Unified physical edit events (strictly deterministic & replayable)
// - 'world.terrain.edit': { cx, cy, gx, gz, layer, op: 'dig'|'fill'|'grade'|'shore'|'pave', material, depthMm, actorId }
// - 'world.structure.damage': { targetKind, targetId, amount, cause, actorId, dropSalvage }
// - 'world.mp-policy': { mode: 'law-plot' | 'coop-shared' | 'free-edit', coOwners?: Record<string, string[]> }
```

Additional registries introduced in Slices 3–6:

- **`materials`** — canonical physical properties (mass, hardness, flammability, conductivity, salvage yields, strata depth, era tags).
- **`processes`** — typed multi-input/multi-output recipes (duration, tool/station tags, power/water/fuel draw, byproducts/waste, skill XP, era tags).
- **`workstations`** — modular factory/workshop station definitions (footprints, utility hooks, batch queue capacity, animation/mover specs).
- **`job-roles`** — composable vocation blueprints assembled from `WorldVerb` task blocks (shift schedules, pay formulas, freelance rates, owner slots, hiring requirements).

---

## 5. Six Vertical, Always-Green Slices

| Slice       | Deliverable                                                                  | Key Scope                                                                      | Exit Gate                                                     |
| ----------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| **Slice 1** | Unified World Hierarchy & `WorldVerb` Action Contract                        | `regions`, routes, macro tick, `world-verbs`, 13-pack wrapper, Atlas UI        | `v0.11` migration, replay parity, 13-pack audit, Firefox + 3D |
| **Slice 2** | Sparse Terrain Deltas, Geological Strata & Multi-Layer Underground           | `world.terrain.edit`, strata yields, shoring, 3D mesh, 2D Side earth cutaway   | Dig/quarry/tunnel round-trip, save size, `<= 360k` tris       |
| **Slice 3** | Unified Material, Integrity, Breakability, Salvage & Law/Repair Consequences | `materials`, break/salvage drops, utility faults, repair crews, `mp-policy`    | Break/repair tests, MP permission sync, accidental-hit guard  |
| **Slice 4** | Unified Process Graph, Modular Factories & Era Logistics                     | `processes`, `workstations`, utility-wired plants, `Cozy/Living/Hardcore`      | Zero-RNG conservation tests, active vs macro parity           |
| **Slice 5** | Unified Structures & Working Construction/Extraction/Cargo `Deck`s           | Merge `BuildingBlueprint` + `House`; unify 5 vehicle splits + working machines | Diggers, cranes, haulers, carts, bots on shared `Deck`        |
| **Slice 6** | Composable Modular Jobs, Living NPC Workforce, Role Composer & City Travel   | `job-roles`, shared player/NPC runner, Role Creator UI, inter-city travel      | Custom job round-trip, full 13-pack sweep, Phase 1 complete   |

Phase 2 continues directly on `feat/living-world` with **Slices 7–12** — see [ROADMAP-V0.12-PHASE2.md](ROADMAP-V0.12-PHASE2.md).

---

## 6. Slice 1 Detailed Scope — Unified World Hierarchy & `WorldVerb` Action Contract

Slice 1 establishes the backbone that Slices 2–6 build on, without altering terrain, breakability, or factory recipes yet:

1. **Setting-Free World Atlas (`mods/core-life/src/world-atlas.ts`):**
   - Add `RegionNode`, `RegionRoute`, `SettlementMacroState`, `'regions'` and `'region-routes'` registries, and replayable `world.region.tick` / `world.region.update` events (zero `game.rng` mutation; use `diceFor` / deterministic hashes).
   - Provide `buildDefaultAtlas(world)` automatically wrapping existing `grounds`, `districts`, `places`, and (when present) `governments` `AreaDef`s into a normalized `Planet/Ground → Country/Polity → Region/Settlement → District → Place → Room` tree while preserving every existing `District.id` and `Place.id` verbatim.
   - Add a lightweight deterministic **macro settlement tick** (hourly/daily) updating off-screen settlement supply indices, tariff modifiers, and route availability so downstream Slices 4 & 6 plug directly into it.

2. **Unified `WorldVerb` Contract (`mods/core-life/src/world-verbs.ts`):**
   - Add `WorldVerbDef`, `'world-verbs'` registry, `worldVerbsFor(game, targetKind, mode?)`, and automatic registration shims deriving baseline verbs from existing `CANONICAL_ACTION_CATEGORIES`, `[E]` interactable kinds, and `living-acts` without duplicating definitions.
   - Expose `playMode` tags (`'hands-on'`, `'queued'`, `'managed'`) so world HUDs, Text/VN choices, routines, and future modular jobs resolve from one shared metadata layer.
   - Re-export both modules through `packages/bundled/src/index.ts`.

3. **13-Pack & Universe Builder Integration (`packages/bundled/src/packs.ts`, `universe-gen.ts`):**
   - Allow optional `regions` and `regionRoutes` arrays in `lifesim-pack` JSON (strictly additive; omitted packs auto-derive cleanly via `buildDefaultAtlas`).
   - Emit multi-region/settlement atlas nodes and inter-settlement routes in `compileUniversePack` so generated universes immediately expose countries/regions/cities and routes in the atlas.
   - Validate optional region/route references in `check-pack.ts` / `pack-audit.ts` across all 13 built-in packs.

4. **Minimal, Clean Atlas & Play-Mode UI (`apps/web/src/components/ExteriorMap.svelte`, `UniverseBuilder.svelte`):**
   - Add a compact, collapsible **World Atlas** hierarchy header/view in `ExteriorMap.svelte` showing `Planet / Country / Region / Settlement` breadcrumb, neighboring settlements, active routes, tariffs, and currency — keeping existing district/pin views clean and uncluttered.
   - Display generated regions/settlements and routes in Universe Builder's summary step.

5. **Non-Goals for Slice 1:**
   - Do **not** implement `world.terrain.edit` digging or underground cutaways (Slice 2).
   - Do **not** change building destruction, salvage, or `mp-policy` (Slice 3).
   - Do **not** migrate crafting/industry recipes or vehicle definitions yet (Slices 4–5).
   - Do **not** change `ADULT_AGE`, break `v0.11.0-alpha` saves, or raise the `360,000` triangle budget.

6. **Slice 1 Verification Criteria:**
   - New unit tests: `world-atlas.test.ts` (hierarchy wrapping, ID preservation, macro tick determinism, zero `game.rng` drift, `v0.11` legacy save load + `Game.replay` + `Game.compact()` parity) and `world-verbs.test.ts` (registry shims, `hands-on`/`queued`/`managed` resolution, era filtering).
   - All static & pack gates green: `typecheck` (0/0), `format:check`, `public:check`, `boundary:check`, `licenses`, `pack:audit` (13/13), `bench:world -- --strict`, 7-day `sim`.
   - `build:html` live on `4311`, sequential Firefox 2D Side `1920×860` walk matching `v0.11.0-alpha`, Playwright E2E green, and a Firefox software visual proof sheet of the World Atlas & hierarchy UI inspected directly.
   - Read-only companion edition test suite + build + cross-save E2E pass.
