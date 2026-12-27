# LifeSim `v0.11` Roadmap — Living Universe Architecture

This roadmap turns LifeSim's broad feature set from `v0.10.0-alpha.8.1` into a cohesive, deeply simulated, visually consistent living world. Instead of patching 13 packs unevenly at once, `v0.11` proves every architectural layer end-to-end across a **3-pack stress-test triad** first, then rolls the proven engine out across the remaining 10 built-in packs.

---

## 1. Vision & Rollout Strategy

- **Anchor Triad (Milestones 1–4):** Build and verify every new system against three maximally contrasting packs:
  1. **`city` (Linden City — Modern Urban):** courtyard mansions, casinos/theatres, stadiums/arenas, courthouse + playable jailhouse, open-canopy rail depots, clear-span factories, full utilities, supply chain, and seamless underground sewers.
  2. **`stone-hearth` (Primitive):** round mudbrick/hide/timber huts, circular council longhouse/lodge, open hearth plaza, storage/drying canopies, foraging/barter economy, and cavern sub-realm.
  3. **`aldermere` (Medieval):** multi-tower castle keep + gatehouse + curtain walls + inner bailey courtyard, vaulted chapel, round stone windmill/watchtower, open-lean-to smithy/barn, timber guildhall & market square, feudal farms/caravans/courts, and optional Fae realm.
- **Full Pack Rollout (Milestone 5):** Upgrade the remaining 10 built-in packs (`town`, `wrenfield`, `farlight`, `ironbridge`, `oakridge`, `new-foundry`, `brassworks`, `sunreach`, `glimmerfell`, `highspire`) onto the proven architecture.

---

## 2. Architecture Principles & Cross-Cutting Invariants

Every milestone in `v0.11` must preserve these invariants:

1. **Deterministic Replay & Seeded RNG:** `Game.replay(content, game.log).world` must equal `game.world`. Rendering, chunk generation, traffic, road layout, building massing, and off-bubble macro-simulation must **never** mutate `game.rng` (use pure deterministic hashes / per-settlement seeds).
2. **Forward-Compatible Saves:** Add a `worldVersion` adapter wrapping legacy `v0.10` single-town saves into a 1-settlement atlas so existing saves continue loading cleanly.
3. **Strict Safety & Store-Friendly Base Boundary:** Keep `ADULT_AGE = 18` enforced in `packages/engine/src/safety.ts`, keep `npm run public:check` and `npm run boundary:check` passing with exit code `0`, and keep Base free of explicit copy or downstream add-on package references.
4. **Performance Budgets:** Preserve `npm run bench:world -- --strict` budgets and the 4-pass profiling/LOD wins from `v0.10.0-alpha.8.1`. Full 60 Hz micro-simulation runs strictly within the player's active bubble.
5. **Era Authenticity:** Enforce strict era gating across all 13 packs (no modern vehicles, poles, electronics, or modern clothing in primitive/medieval/1st-industrial packs).
6. **Per-Milestone Ecosystem Parity:** Rebuild and run downstream add-on sync and compatibility test suites at the close of each milestone so external/companion packs stay aligned with Base schemas and rig contracts.

---

## 3. Milestone Sequence

| Milestone | Target Version    | Focus                                                                         |
| --------- | ----------------- | ----------------------------------------------------------------------------- |
| **M1**    | `v0.11.0-alpha.1` | Unified Composable Modular Building Engine & Triad Archetypes                 |
| **M2**    | `v0.11.0-alpha.2` | Orthographic WebGL Illustrated 2D Renderer + Native 2D Actors                 |
| **M3**    | `v0.11.0-alpha.3` | Seeded Hierarchical Universe Atlas, Active-Bubble / Lazy Macro & Real Transit |
| **M4**    | `v0.11.0-alpha.4` | Deep Emergent Sandbox (Metabolism, Courts/Jail, Factions) & Player Designer   |
| **M5**    | `v0.11.0-alpha.5` | 10-Pack Rollout, Planned Layouts & Full 13-Pack Parity Audit                  |

---

## 4. Milestone 1 (`v0.11.0-alpha.1`) — Unified Composable Modular Building Engine & Triad Archetypes

### Audited Root Causes

- `packages/bundled/src/building-blueprint.ts` restricts every building to a single axis-aligned `{ w, d }` rectangle with global `storeys` and `roof`.
- `apps/web/src/lib/world/modular-building.ts` (`buildNearModularShell` / `buildFarHull`) always emits 4 straight exterior walls and rectangular glass windows, causing round huts, domes, spires, windmills, and castles to snap into rectangular houses when promoted at `lodNearM` (`14 m`).
- `apps/web/src/lib/world/room-slot-solver.ts` supports only AABB bounds and 4 cardinal wall facings (`'back' | 'left' | 'right' | 'front'`).
- `packages/bundled/src/world-kits.ts` allocates fixed small rectangular plots (e.g. `venue: { w: 33, h: 25 }` units ≈ `12.4 × 9.4 m`), too small for courtyards, castles, stadiums, or grand depots.
- `apps/web/src/lib/world/open-world.ts` spawns rail depots as plain rectangular civic boxes instead of open-canopy station sheds (`rail-props.ts`).

### Deliverables

1. **Composable Massing Graph (`packages/bundled/src/building-blueprint.ts`):**
   - Introduce typed structural volumes with backward-compatible adapters for legacy `{ w, d }` blueprints:
     - `rect` — rectangular wings, halls, corridors, rowhouses, and towers.
     - `drum` — round/polygonal cylinders & tapers (huts, yurts, domes, spires, watchtowers, windmills, silos).
     - `canopy` — open-sided roofs on columns/trusses (rail depots, barns, market halls, drying racks).
     - `bowl` — open-center tiered seating/arena volumes (stadiums, amphitheaters).
     - `courtyard` — subtracted void volumes surrounded by perimeter wings or curtain walls (mansions, castles, jails, casinos).
   - Support per-volume `storeys`, `roof`, `wallStyle`, `openSides`, double-height halls/mezzanines, and grand/spiral stairs.
2. **Unified `far` / `mid` / `near` LOD Geometry (`modular-building.ts`, `prop-parts.ts`, `era-buildings.ts`, `medieval-buildings.ts`):**
   - Generate `far`, `mid`, and `near` meshes from the **same massing graph** so buildings preserve their true silhouette across all distances and zoom levels (zero shape-popping).
   - Extend `prop-parts.ts` with needed architectural primitives (segmented ring walls, open trusses/arches, tiered wedges, hip/vault caps).
   - Wire era trim/materials for `primitive`, `ruined`, `lunar`, `martian`, `fey`, and `otherworld` shells alongside modern/medieval/industrial styles.
3. **Interior Partitioning, Radial/Compound Collision & Cutaways (`room-slot-solver.ts`, `cutaway-sort.ts`, `house-parts.ts`):**
   - Add radial/polygonal room partitioning, corridor spines, cellblock rows, grand halls, and inner courtyards.
   - Extend `RoomSlotSolver` with curved/angular wall normals and circular/polygon containment checks.
   - Replace 4-box `perimeterWallSolids()` with per-volume / segmented-ring wall & floor colliders, spiral/grand stairwell cutouts, and double-height mezzanine slabs.
   - Upgrade cutaway culling from single-AABB cardinal sides to per-wing and radial cutaway visibility.
4. **Landmark Lot Allocation (`world-kits.ts`, `world-map-chunks.ts`, `open-world.ts`):**
   - Support oversized landmark lots and open-plaza setbacks while preserving `isLotClear` / road / rail / park separation.
5. **Triad Iconic Archetype Catalog:**
   - **`city`:** courtyard mansion, casino/theatre, stadium/arena, courthouse + modular cellblock jailhouse, open-canopy rail depot, clear-span factory/warehouse.
   - **`stone-hearth`:** round mudbrick/hide/timber huts, circular council longhouse/lodge, open hearth plaza, storage/drying canopy, cavern entrance.
   - **`aldermere`:** walkable multi-tower castle keep + gatehouse + curtain walls + inner bailey courtyard, vaulted chapel, round stone windmill/watchtower, open-lean-to smithy/barn, timber guildhall & market square.

### Verification Criteria

- New `apps/web/test/composable-buildings.test.ts` covering massing schema compatibility, unified `far`/`mid`/`near` silhouettes, radial & compound colliders, spiral/grand stairs, radial `RoomSlotSolver`, and per-wing/radial cutaways.
- Updated `apps/web/test/pack-walkability.test.ts` and `npm run pack:audit` verifying doorway/interior/courtyard clearance on round and multi-wing buildings.
- `npm run bench:world -- --strict` passes within budgets.
- Playwright visual contact sheet inspected across `city`, `stone-hearth`, and `aldermere` showing zero morph-to-box pop at close range.
- Downstream add-on build & test suites pass.

---

## 5. Milestone 2 (`v0.11.0-alpha.2`) — Orthographic WebGL Illustrated 2D Renderer + Native 2D Actors

### Audited Root Causes

- `apps/web/src/components/world/WorldStage2D.svelte`, `prop-paint-2d.ts`, and `paint-spin-2d.ts` maintain two divergent CPU painter's-algorithm rasterizers without a Z-buffer, causing stationary-vs-rotating pop and depth inversions.
- `apps/web/src/lib/world/rail-props.ts` appends sleepers after rails; 2D flat ground passes ignore `y`/`h`, painting sleepers directly over steel rails. Chunks with `c.land` also skip `c.ground` entirely in 2D.
- `WorldStage2D.svelte` idle dirty-checks ignore `stationMovers` (trains, steam, turbines) and `transitVehicles`, stalling motion when the player stands still.
- `station-movers.ts` emits an entire 26 m train consist as one mover sorted at centerline `t.z + 0.01`, causing actors/props to draw inside the train across angles; `train-steam` omits `open.groundAt(...)`.
- Wheel/chassis/window overlap flips in `paintPartsAt`, `cutaway-sort.ts` places E/W exterior walls over indoor furniture and ignores sloped `houseFall`, and the 2D building sprite cache clips protruding eaves, signs, aprons, and windmill sails.

### Deliverables

1. **Orthographic WebGL Illustrated 2D World (`WorldStage2D.svelte` / new illustrated renderer module):**
   - Render `2D Side`, `Angled 2D`, and `Top-Down` using an orthographic Three.js camera with flat 2D illustrated / paper-grain / ink-outline shaders and a true GPU Z-buffer at any 360° camera angle or tilt.
   - Keep lightweight native Canvas 2D strictly as a graceful fallback when WebGL is unavailable.
2. **Native 2D Drawn Actor Billboards (`rig2d`):**
   - Render player and NPC characters using the authentic native 2D drawn puppet renderer (`rig2d`) composited onto depth-tested camera-facing billboards anchored at exact 3D feet positions, preserving true wall, train, stair, railing, and furniture occlusion without replacing 2D art.
3. **Train, Rail, Ground & Cutaway Fixes:**
   - Elevation-aware rails and sleepers in `rail-props.ts`, consistent `c.ground` + `c.land` rendering, and `groundAt`-referenced train steam/smoke in `station-movers.ts`.
   - Split train consists into articulated per-car objects with flush non-intersecting wheel/window/body geometry and continuous dirty-checking for all moving trains, transit decks, smoke, and turbines.
   - Share unified per-wing and radial cutaway planes across `2D Side`, `Angled 2D`, `Top-Down`, `2.5D`, and `3D`.

### Verification Criteria

- Zero depth-inversion defects on rails, sleepers, wheels, articulated trains, E/W cutaway walls, sloped houses, and multi-storey interiors across 0°/45°/90°/180°/270° camera angles.
- Trains and transit vehicles animate smoothly even when the player stands still.
- Native 2D puppet billboards remain crisp and accurately depth-sorted against vehicles, doors, and furniture.
- Playwright multi-angle contact sheets across `2D Side`, `Angled 2D`, and `Top-Down` plus `bench:world --strict` frame-time verification.

---

## 6. Milestone 3 (`v0.11.0-alpha.3`) — Seeded Hierarchical Universe Atlas, Active-Bubble / Lazy Macro Engine & Inter-Town Travel

### Audited Root Causes

- `packages/engine/src/types.ts` and `packages/bundled/src/world-map-chunks.ts` have no `Settlement` or `Realm` entity; districts pack around a single `(0, 0)` town per `Ground`.
- Single-town global singletons exist across `mods/industry/src/supply.ts` (one facility per kind globally), `caravans.ts` (`liveCount < 1`), `town-life.ts`, and `traffic.ts`.
- `Game.runSystems()` (`packages/engine/src/game.ts`) executes ~90 systems globally every 15 minutes; `moveResidents` loops every NPC and emits global move events; legacy systems pull from shared `game.rng`, blocking naive tick-skipping.
- `railCorridor` in `station-movers.ts` loops an unboardable train inside a single chunk every 42 s.

### Deliverables

1. **Hierarchical Atlas Schema:**
   - Model `Universe → Realms/Dimensions → Regions → Settlements → Districts → Chunks`.
   - Generate **8–12 distinct settlements per primary realm, 1–3 km apart**, connected by continuous real roads, trails, rivers, and railways (replacing hardcoded `cx === 0 || cy === 0` highways).
2. **Era-Authentic Sub-Realms & Opt-In Multiverse:**
   - Ship era-appropriate sub-realms by default: real-time climb-down Underground Sewers beneath `city`, Caverns beneath `stone-hearth`, and optional Fae Realm linked to `aldermere`.
   - Support opt-in Multiverse / Cross-Realm Portals in World Forge and mods without forcing cross-era mixing in default worlds.
3. **Active-Bubble Micro-Sim + Deterministic Lazy Macro-Sim:**
   - Run full 60 Hz physics, traffic, and local AI strictly inside the player's active bubble (~160 m).
   - Advance all off-bubble settlements and realms with a pure-function hourly/daily **Macro Settlement Reducer** (`economy`, `utilities`, `politics`, `population`, `decay`, `prices`) using per-settlement seeded RNG (`0` mutation of `game.rng`), materialized lazily on player arrival or cross-town interaction.
   - Replace eager global 15-minute `resident.depart` / `move` event emission with analytical off-bubble schedule evaluation (`routineAt(c, t)`), materializing events only inside the active bubble.
4. **Real Inter-Town Travel & Continuous Transit:**
   - Convert trains, stagecoaches, and regional buses into real inter-settlement walkable routes stopping at physical canopy depots.
   - Support both continuous real-time traversal (walk/drive/ride with speed-warp) and map/depot fast-travel with deterministic macro catch-up.
5. **Save Compatibility Adapter:**
   - Wrap legacy `v0.10` single-town saves into a 1-settlement atlas under the new `worldVersion` so existing lives remain playable with deterministic `Game.replay`.

### Verification Criteria

- Deterministic replay parity across multi-settlement travel, lazy catch-up, and legacy `v0.10` save load.
- 60-day multi-settlement save stays well within autosave time and event-count budgets (no global off-bubble NPC event spam).
- Active-bubble tick benchmark confirms constant-time cost independent of total off-bubble settlement count.
- Visual contact sheet of inter-town rail travel, depot boarding, seamless sewer climb-down, and regional atlas map.

---

## 7. Milestone 4 (`v0.11.0-alpha.4`) — Deep Emergent Sandbox + Player Massing Designer

### Volatility Presets

Add configurable world volatility presets stored as compact deterministic deltas:

- **`Steady` (default):** vivid economic, civic, and infrastructure shifts with realistic dampers (emergency imports, repair crews, vacant-lot re-openings) to prevent accidental soft-locks.
- **`Dynamic`:** stronger cycles, booms, shortages, elections, and decay.
- **`Hardcore`:** minimal safety nets; full blackouts, bankruptcies, and settlement decline require active player or NPC intervention.

### Wave A — Town Metabolism

- **Farm → Freight → Shop → Market Coupling:** Connect `mods/farming` harvests to real moving freight trains and road caravans (`mods/industry/src/caravans.ts`), updating `ShopStockState` and prices (`supply.ts`), which in turn drive `mods/bank/src/markets.ts` stock tickers and headlines.
- **Utilities & Infrastructure Decay:** Gate farm irrigation (`mods/farming`) on real water availability; couple power/water/gas/sewer outages and structural decay to darkened/disabled buildings and dispatched physical repair crews.
- **Physical Workplaces:** Move industrial and farm workers out of hidden synthetic place IDs (`facility.id`) into real walkable factories, mines, warehouses, and barns.

### Wave B — Civic, Justice, Dynamic Towns & Player Designer

- **Crime → Courthouse → Playable Jailhouse:** Connect `mods/governments/src/justice.ts` verdicts to physical courthouse hearings/trials and a playable modular jailhouse cellblock mini-loop (cell, yard, mess hall, work duty, fellow inmates, bail/appeal/parole, optional stealth escape route, plus a "Serve sentence" time-warp button).
- **Physical Factions, Laws & Dynamic Growth:** Give `mods/factions` physical HQ buildings, territories, and NPC-driven elections/laws that visibly adjust taxes, curfews, and zoning; add dynamic business openings/bankruptcies and multi-month settlement growth/shrinkage.
- **Player Building Designer Step 2 (`mods/building/src/plan.ts`):** Unlock multi-wing, round/drum, courtyard, canopy, and business plots in player construction on top of the M1 Composable Massing Engine.

### Verification Criteria

- End-to-end causal integration tests: farm drought/outage → freight shortfall → shop price spike → market reaction; utility blackout → disabled factory + repair crew dispatch; crime → trial → playable jail sentence / bail / escape / time-warp; player-built multi-wing/round structure save & replay.
- `Steady` / `Dynamic` / `Hardcore` preset soak tests confirming zero soft-locks in `Steady`.
- Playwright visual verification of physical factories, freight caravans, courthouse trials, jailhouse cellblock, faction HQ, and upgraded Player Building Designer.

---

## 8. Milestone 5 (`v0.11.0-alpha.5`) — 10-Pack Rollout & Full Ecosystem Parity

### Deliverables

- Upgrade all remaining 10 built-in packs onto Composable Massing, Illustrated WebGL 2D, 8–12 settlement regional atlases, and deep causal wiring:
  - **`town` (Harrow Bay):** coastal hub, harbour sheds, lighthouse, ferry/cargo routes.
  - **`wrenfield`:** intact ruined/collapsed near-LODs honoring `bp.tended` & `bp.roof === 'worn'`, salvage economy, restorable grid.
  - **`farlight`:** true round `otherworld` grown shells/pods, zero-G station modules, inter-orbital freight voyages.
  - **`ironbridge` & `new-foundry`:** dedicated `industrial` `PlannedKit` street grids (replacing modern 3-street fallback), sawtooth mills, gasworks, steam/electric rail hubs.
  - **`brassworks`:** dedicated `steampunk` `PlannedKit`, dirigible masts, brass trim/sconces preserved at near LOD.
  - **`sunreach`:** dedicated `solarpunk` `PlannedKit`, green-roof terraced towers, solar microgrid depots.
  - **`oakridge`:** retro 1978 multi-settlement regional loop with period landmarks and diners.
  - **`glimmerfell`:** true crystal spires/arches at near LOD in `fey` realm + upgraded medieval settlements.
  - **`highspire`:** dedicated `arcane` `PlannedKit` (honoring `village` / spire layouts) + true `lunar` domes at near LOD.
- Expand the 8 compact `mods/eras` packs beyond their current 4–7 place / 4-NPC skeletons with richer civic rosters, landmarks, and regional neighbors.
- Expand `npm run pack:audit` to validate Composable Massing, near-LOD shape parity, doorway/courtyard clearance, multi-settlement atlas links, era authenticity, and 1-day sim stability across all 13/13 packs.

### Verification Criteria

- `npm run pack:audit` passes 13/13 with zero shape-pop, overlap, era-leak, or runtime issues.
- Full Vitest suite, Playwright desktop + mobile suites, `bench:world --strict`, `public:check`, `boundary:check`, `licenses`, and downstream add-on verification all pass cleanly.
