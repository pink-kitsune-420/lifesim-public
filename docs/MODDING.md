# Modding lifesim

Everything in lifesim except the engine is a mod: needs, jobs, friendships, the phone, Linden City and Harrow Bay.
There are two ways to add your own:

| | **Packs** | **Code mods** |
|---|---|---|
| What | One JSON file (or a zip with one in it) | A TypeScript module |
| Adds | Places, people, items, texts, jobs, ties, character actions | Anything: actions, systems, panels, events, settings, whole settings |
| Needs | A text editor | Node 22 and this repository |
| Load | Title screen → Creator Tools → Mods → *Import a mod pack*, or `npm run sim -- 7 1 --packs <folder>` | Add it to `packages/bundled` |
| Start from | [`templates/pack/pack.json`](../templates/pack/pack.json) | [`templates/mod`](../templates/mod) |

## Packs

A pack adds content to a setting. It can't run code, so it is safe to share. Check one before sharing it:

```
npm run pack:check -- my-pack.json            # against Linden City (or the setting the pack requires)
npm run pack:check -- my-pack.json --setting town
```

The checker lists every problem with where it is (`people[0].routine[2]: "oldtown.pubb" isn't a place...`).
Errors mean something won't load or won't work; warnings are probably mistakes. The same checks run when a pack is
imported (structure) and when its content goes into a new world (places and people that don't fit are skipped and
reported).

### The format

```json
{
  "format": "lifesim-pack",
  "id": "my-pack",
  "name": "My pack",
  "version": "0.1.0",
  "description": "What it adds.",
  "author": "you",
  "requires": { "city": "^0.7.0" },
  "items": [], "texts": {}, "places": [], "people": [], "ties": [], "jobs": [], "actions": []
}
```

- **ids:** `id` is lowercase letters, digits and dashes. Every item, place, person and job id starts with it:
  `my-pack.kiosk`.
- **Times:** `"HH:MM"`, 24-hour. A block ending before it starts runs past midnight.
- **Days:** `"daily"`, `"weekdays"`, `"weekends"`, or a list such as `["mon", "wed", "sat"]`. Days run Monday to
  Sunday.
- **requires:** the setting your content belongs in, with a version range. The packs are added to new games only.

| Section | Fields |
| --- | --- |
| **Runtime living-world hooks (`__LIFESIM_MOD_API__`)** | `registerBusinessTemplate`, `registerExternalShopStock`, `registerExternalPriceModifier`, `registerDialogueContextHook`, `registerExternalInteractable`, `townMoodNotes`, `getLivingWorldSnapshot`, `resolveWorldProfile`, `setWorldProfile`, `inferWorldEraFamily`, `resolvePlaceRoles`, `placesMatchingRole`, `resolveMissingPackFallback`, `hostNpcWatchParty`, `eligibleAdultTownGuests`, `businessRegularsOf` (all `adultOnly: true` extensions strictly enforce `ADULT_AGE = 18` & opt-in add-on gates) |
| `worldProfile`, `worldBindings` | Optional unified `WorldProfileOverride` (`eraFamily`, `label`, `vocabulary`, `capabilities`, `atmosphere`) persisted into `world.flags.worldProfile` for graceful fallback if a pack is later removed, plus optional explicit semantic place-role bindings (`venue`, `pharmacy`, `workshop`, `court`, `stage`, `market`, `sanitation`, `lodging`, `park`, `clinic`). |
| `businesses[]`, `laws[]`, `mediaChannels[]`, `mediaGenres[]`, `movieReels[]` | Store-friendly living-world & broadcast extensions registered at load time (`adultOnly: true` is forbidden in Base packs). See [`templates/pack/living-world-showcase.json`](../templates/pack/living-world-showcase.json) for a validated reference pack. |
|---|---|
| `items[]` | `id`, `label`, `price`, `tags` (`food`, `snack`, `served`, `groceries`, `sold:<shop>`, `carry:<n>`: hold at most n; default 6, furniture 1, served items no limit), `minutes`, `effects: { stats: { "need.food": 20 }, condition: { id, hours } }`, `description`, `size` (`tiny`, `small`, `medium`, `large`, `bulky`: how much room it takes in bags and on tables), `shape` (what it looks like when put down: `board-game`, `cards`, `poker-set`, `book`, `mug`, `bottle`, `plate`, `fruit`, `bag`, `plant`, `lamp`, `crate`, `box`; guessed from tags and name when left out) |
| `texts` | `"served.<item id>": ["a line", "another line"]`: what the player reads after a served item |
| `places[]` | `id`, `name`, `district` (one the setting has), `kind`, `tags`, `hours: { open, close, days }`, `description`, `public` (default true), `hidden`, `ambience: [{ from, to, text }]` |
| `people[]` | `id`, `name`, `descriptor` (how strangers see them), `pronouns` (`she`/`he`/`they`), `age`, `traits`, `home`, `bio`, `facts`, `secrets`, `money: { income, rent, savings }` (weekly), `routine: [{ days, from, to, at, doing, busy }]` |
| `crafting[]` | What can be made at a bench: `id`, `label`, `needs: [{ tag: "material:wood", n: 2 }]` (or `item` for one particular thing), `tools` (kept), `at` (place tags; anywhere without), `makes: { item, n }`, `minutes`, `hard` (0–100), `skill`, `group`, `says`. Cooking is `recipes[]` |
| `salvage[]` | What things come apart into: `id`, `item` or `tag`, `gives: { "scrap-metal": 2 }`, `tools`, `minutes` |
| `outbreak` | `true` for a world with grave fever in it. A person with `lost: 12` turned twelve days before the life begins |
| `factions[]` | Groups people belong to: `id`, `name`, `called` (in the middle of a sentence), `many` (takes a plural verb), `about`, `kind` (`guild`, `watch`, `council`, `club`, `company`, `crew`, `faith` or `neighbours`), `seat` (a place), `members: { "<person>": "<rank>" }`, `toward: { "<faction>": -60 }`, `joins` (`open`, `asked` or `{ "never": "why not" }`), `wants` (the standing it takes), `purse`, `dues`, `colors: { main, trim }`, `secret`, and `ranks` or `tasks` of its own |
| `areas[]` | What the world is part of, and who runs it: `id`, `name`, `level` (your own word: city, county, realm, sector), `about`, `within` (the area around it), `districts`, `government` (a faction) or `ruler` (words, for someone nobody meets) or `silent` (nobody runs it any more, and what there is instead), `chosen` (`vote` or `named`), `votes` (the day of the first vote), `laws: { "tax": "light" }` and `keeps` (laws that areas inside it can't change). Laws are `tax`, `relief`, `works`, `order`, `arms` and `curfew` |
| `bodyTypes[]` | Proportions people can be given: `id`, `label`, `description`, `shape`. Every number in `shape` is a multiple of the person's own (`head`, `legs`, `torso`, `upperArms`, `forearms`, `neck`, `arms`, `neckLength`, `hands`, `feet`, `calves`, `thighs`, `shoulders`, `waist`, `hips`, `definition`), except `shoulderSlope` and `ribs`, which are added in percent. Leave out what stays ordinary |
| `faceTypes[]` | Faces: `id`, `label`, `description`, `like` (the built-in one it starts from: `modern-anime`, `soft-moe`, `sharp-cool`, `classic-90s`, `manhwa` or `realistic`), `shape` (numbers from -1 to 1 that take the place of that face's: `eyesSize`, `eyesWidth`, `eyesHeight`, `eyesTilt`, `noseWidth`, `noseBridge`, `noseLength`, `chinWidth`, `chinHeight`, `jawWidth`, `cheekbones`, `browsHeight`, `browsAngle`, `lipsWidth`, `lipsFull`) |
| `ties[]` | `a`, `b`, `familiarity` (0–100), `affection` (−100–100): people who already know each other |
| `jobs[]` | `id`, `title`, `place`, `wage` (per hour), `shifts: [{ days, from, to }]`, `skill`, `hiring` (0–1), `description` |
| `techAge`, `techTimeline` | Optional lowercase ids setting the scenario’s starting technology age (e.g. `primitive`, `renaissance`, `steam`, `electric`, `digital`, `connected`) and alternate-history timeline (e.g. `standard`, `steampunk`, `solarpunk`, `arcane-industrial`, `salvage`) |
| `techTracks` | Optional object overriding individual domain tracks (`power`, `water`, `gas`, `comms`, `materials`, `transport`, `building`, `medicine`, `automation`) to age ids |
| `techAges[]`, `techTimelines[]` | Register custom technology ages (`{ id, label, order, years, about }`) into `tech-ages` and custom alternate-history timelines (`{ id, label, badge?, about, defaultKit?, defaultAge?, magic?, tracks, tags? }`) into `tech-timelines` without changing engine code |
| `calendar` | Optional custom calendar metadata: `{ startYear, eraSuffix?, label? }` |
| `grounds[]`, `ports[]`, `ships[]` | Optional multi-body walkable celestial bodies/realms (`Ground` definitions referenced by `districts[].ground`), landing ports, and player-accessible ships (`ports`/`ships` register when `spacecraft` is loaded) |
| `magicTheme`, `magicLevel` | Optional custom `MagicTheme` object (registered when `magic` is loaded) and default rarity (`none`, `rare`, or `common`) |
| `history` | Optional simulated `WorldHistoryChronicle` (`seed`, `startYear`, `dropInYear`, `endYear`, `eras[]`, `events[]`, `ruins[]`) stored in `world.flags.worldHistory` |

### Rockets, dynamic ports & space-age buildings

The `spacecraft` and `building` mods expose modular, replay-safe registries and world flags for orbital programs and off-world bases:

- **`rocket-vehicles` registry:** Add custom staged chemical, nuclear, or arcane launch vehicles (`{ id, label, description, kind, minAge, magic?, reusable?, grantsAirWard?, crewCap, cost, stages[] }`).
- **Dynamic ports & built space sites:** `world.flags.dynamicPorts` stores lazily bootstrapped `PortDef` records (`ensureLaunchSystem(game)`), and `world.flags.builtSpaceSites` tracks completed player-built `launch-pad` and `habitat-dome` structures (`builtSpaceSitesOf(world)`). `portsOf(game)` merges static registry ports, dynamic ports, and built space sites automatically.
- **Mission actions & flags:** `spacecraft.{bootstrap-program,launch-prep,fuel-stage,launch-mission,advance-stage,survey-body,return-home,abort-mission}` persist state in `world.flags.{spaceMission,spaceSurveys,completedMissions}` and append surface discoveries via `lore.add`.
- **Rovers, crewed missions, colonists & ISRU (`mods/spacecraft/src/{rovers,crew,isru}.ts`):**
  - World flags: `surfaceRovers` (`Record<Id, SurfaceRover>`), `colonyResidents` (`Record<Id, ColonyResident>`), `portalCrew` (`Id[]`), and `isruReserves` (`Record<Id, number>`), all updated via explicit replay-safe events (`spacecraft.{rover-set,rover-remove,colonist-settle,colonist-recall,portal-crew,isru-reserve}`).
  - Actions: `spacecraft.{deploy-rover,buy-rover,board-rover,park-rover}` (plus `rover-cabin` in `air-supplies` and `surface-rover`/`ley-carriage` in `travel-modes`), `spacecraft.{crew-invite,crew-remove,portal-invite,portal-dismiss,settle-colonist,recall-colonist}`, and `spacecraft.{isru-harvest,isru-propellant,isru-air,isru-patch}`.
  - Items: `regolith-ore`, `aether-dust`, `o2-canister` / `aether-ward-vial` (`air:none`), and `hull-patch` / `crystal-seal` (`space:repair`, automatically consumed when present by `building.patch-breach` with zero cross-mod imports).
  - Hourly system: `spacecraft.colony-tick` recharges parked rovers (`+25%` at bases/fey glades, `+15%` elsewhere).
- **Hydroponics, Colony Pantry & daily autonomy (`mods/spacecraft/src/colonies.ts`):**
  - World flags: `colonyPantry`, `colonyReports`, `hydroHarvests`, and `colonyLastDay` (updated via `spacecraft.{pantry-delta,colony-report,hydro-harvest}`).
  - Crop items (`space:crop`): `hydro-greens`, `martian-tubers`, `starlight-herb`, and `moonberry`.
  - Actions: `spacecraft.{harvest-hydroponics,collect-pantry,stock-pantry-patch}` and colony `living-acts` (`colony.{hydro,isru,seals,terrarium}`).
  - `tickColonies(game)` (run from `spacecraft.colony-tick`) initializes `colonyLastDay` on first settle, then runs once per game day for `+15` ISRU credits + `+1` crop per colonist and auto-seals breached `habitat-dome`s when an `engineer`/`arcanist` has a stocked `hull-patch`/`crystal-seal`.
- **Building classes & parts:** `launch-pad` (`bp.launch-pad`, `'launch-site'` tag, 25% propellant discount), `habitat-dome` (`bp.habitat-dome`, `'pressurized'` tag, breathable indoors on airless worlds), and magic-gated `realm-portal` (`bp.realm-portal`, `'realm-portal'` tag, `spacecraft.realm-gate` crossings) use `footing.launch-pad`, `wall.pressure-hull`, `roof.pressure-dome`, `wiring.life-support`, `plumbing.water-recycler`, `footing.ley-ring`, and `wall.portal-arch`.
- **Ley-line power, air-wards & realm themes:** `ley-spire` is registered in `power-stations` for clean arcane grids. `mods/magic` adds `air-ward` (`AIR_WARDED` in `air-supplies`) plus built-in themes `arcane-guild` and `high-fey`.

### Living structures & live era progression

- **`House` health fields (`mods/building/src/house.ts`, `living.ts`):** Optional event-sourced fields track `damp` (piece → 0–100 moisture), `gutterBlocked`, `fire` (piece → intensity), and `breach` (`{ pieceId, cause, severity, at }`). Completed `habitat-dome` places toggle between `'pressurized'` and `'depressurized'` based on `h.breach`, and `outOfDoors` in `mods/core-life/src/breathing.ts` treats `'depressurized'` interiors as exposed.
- **Helpers & world options:** Re-exported from `@lifesim/bundled`: `buildingWearMode`, `buildingFireEnabled`, `houseHealthSummary`, `ignitePiece`, `extinguishHouseFire`, `triggerHabitatBreach`, `patchHabitatBreach`, `clearBlockedGutter`, `repairDamagedPieces`, `restoreAllPieces`, and `tickLivingStructures`. Controlled by `building.wear` (`'off' | 'gentle' | 'realistic'`, default `'gentle'`) and `building.fire` (`'on' | 'off'`, default `'on'`).
- **Repair & emergency actions:** `building.{extinguish,call-brigade,patch-breach,clear-gutter,repair-piece,hire-repair}` operate on the active owned structure.
- **Live era progression (`mods/core-life/src/era-progression.ts`):** Controlled by `core-life.era-progression` (`'off' | 'milestone' | 'accelerated'`, default `'off'`). Persists `{ points, lastDay, breakthroughs, unlockedAges }` in `world.flags.eraProgress` via the `core-life.era-progress` event, advances via `core-life.research-era`, daily `core-life.era-tick`, or `recordEraBreakthrough(game, id, label, points)`, and logs `era-advance:<ageId>` entries via `lore.add`.

### Character actions in a pack

An optional `actions` list adds choices for interacting with another character at the same place. Import the pack
from the title screen and start a life with it enabled. No code or rebuild is needed.

```json
{
  "format": "lifesim-pack",
  "id": "dance-night",
  "version": "1.0.0",
  "name": "Dance night",
  "actions": [
    {
      "id": "dance-night.dance",
      "category": "Romance",
      "label": "Ask {name} to dance",
      "minutes": 10,
      "outcome": "You and {name} share a slow dance."
    }
  ]
}
```

Use a pack-prefixed id, a label, an outcome, and a whole duration from 1 to 600 minutes. Both strings accept
character placeholders such as `{name}`. Choose `Social` for ordinary interactions or `Romance` for interactions
between adults. The engine checks both participants and the world's Romance setting before a Romance action can run.

### Place tags

Actions look at tags, never at place ids, so a place does what its tags say:

| Tag | What it gives |
|---|---|
| `home`, `bed`, `shower`, `kitchen`, `tv` | Sleep, wash, cook, watch TV (at a home the player owns) |
| `public-shower` | A shower anyone can use (gyms, hostels) |
| `shop:<what>` | Sells items tagged `sold:<what>`; `served` items are eaten or drunk there |
| `cafe`, `bar` | Somewhere to meet, invite people to and go on dates |
| `park`, `outdoors` | Walks and runs; weather reaches you |
| `gym` | Workouts |
| `library`, `study:<skill>` | Study a skill, such as `study:skill.computing` |
| `laundry` | Wash clothes |
| `clinic`, `hospital` | See a doctor; the hospital |
| `bank` | Loans and the bank counter |
| `college`, `driving-school` | Classes and the driving test (with the learning mod's courses) |
| `paid-parking`, `secure-parking`, `vehicles:<kind>` | Parking costs, safe parking, a vehicle dealer |
| `dorm`, `spare-room` | Shared rooms; a room a flatmate or partner can move into |

A setting's own places can use more tags, and the checker accepts any tag that a place in the world already has.

### Stats you can use in effects

- **Needs (0–100):** `need.food`, `need.energy`, `need.hygiene`, `need.fun`, `need.social`.
- **Money:** `money`.
- **Skill practice (0–100):** `skill.cooking`, `skill.fitness`, `skill.charisma`, `skill.computing`,
  `skill.service`, `skill.driving`, plus whatever the setting adds (Harrow Bay has `skill.seamanship`).
- **Conditions:** `caffeinated`, `endorphins`, and the others the mods define (see the checker's suggestions).

## Code mods

A skill stat can declare a profile such as `skill: { category: "Board games", scale: "specialist", parent: "skill.strategy" }`. Use `skillLevel(def, points)` for the level, rank and next threshold. The standard scale has ten equal steps. Foundation, specialist and advanced scales have six, eight and ten levels with increasing thresholds. A positive practice gain transfers half the newly earned points to the registered immediate parent. Setting an initial value or replaying a save does not award extra practice.

Copy [`templates/mod`](../templates/mod) to `mods/<your-mod>`. Then:
- rename the ids and the package;
- add it to `packages/bundled` (its `package.json`, and `BUNDLED_MODS` in `src/index.ts`);
- run `npm install`, then `npm run verify`.

The template adds an action, a stat, a text and a panel, with a test.

### The manifest

```ts
export const myMod: ModDefinition = {
  id: 'my-mod',                         // lowercase, dashes; used in saves
  name: 'My mod',
  version: '0.1.0',                     // semver; bump it when you change saved data, with a migration
  requires: { 'core-life': '^0.3.0' },  // loaded first; the mod won't load without them
  optional: { phone: '^0.1.0' },        // loaded first if present: check api.isLoaded('phone')
  conflicts: ['other-mod'],
  tags: ['setting'],                    // 'setting' makes it a game pack on the title screen
  settings: [/* the player's choices, per browser */],
  migrations: [/* steps that bring older saves up to date */],
  setup(api) { /* register everything here */ },
};
```

### What `api` can register

| Call | For |
|---|---|
| `api.stat`, `api.item`, `api.condition`, `api.trait` | Data. Traits can scale stats: `gains: { 'skill.fitness': 1.3 }`, `drains: { 'need.fun': 1.15 }` |
| `api.action` | Something to do: `visible`, `available` (return a reason string to disable), `minutes`, `perform`, `variants`, `target: 'character'` |
| `api.system` | Runs on a schedule (`every` minutes, `offset`), for everyone or the world |
| `api.event` | A new kind of event with its `reduce(world, data)`: the only way to change new kinds of state |
| `api.on(type, fn)` | React to an event as it happens (not during replay; the reaction's own events are logged) |
| `api.art` | The pictures a mod makes ahead of time (T-1501): `list(game)` (every picture a world and save needs, each an `ArtItem` of a place, person or moment with its image request; `perSave` marks the player's own), `seenNow`, `queue`, `redo`, `pause`, `status`, `idle`, and `keep(look, url)` for an art pack's moments this game hasn't seen yet. The generator, the Pictures page and the background queue use it. |
| `api.look` | The pause screen's look in this setting (T-1406): `title` ("Phone"), `icon`, `frame` (`phone`, `satchel`, `plain`), `colors`, `font`, and `names` to rename sections (`{ people: 'Contacts' }`). One per setting. |
| `api.panel` | UI in a slot: `SLOTS.act` (under the Act panel's search box), the pause screen's sections `SLOTS.me`, `goals`, `money`, `jobs`, `settings` (`you` and `game` are old names for `me` and `settings`), `notes` (what's new: a panel with `opens: 'money'` leads to that section), `person`, `personLine`, `dialog`, `phone`, `journal`, `previously` (a card above the scene after a save is loaded, until the player carries on or acts), built from blocks (text, rows, list, meter, actions (each with an optional `minutes`, shown next to its label), lines, input, person: a face or initials, how someone seems and the time; a panel that opens with one shows its title in it, and in the dialog it stays in view) |
| `api.gate` | Disable options from every mod, with a reason (a cut-off phone, romance turned off) |
| `api.modifier` | A live effect computed from the world (`SimModifierDef.resolve(game, who)`): mood, stat gain/drain multipliers, option time by category (never fixed-hour work) and impressions. Never stored, so saves and replay are unchanged; read them with `game.modifiersOf(who)` |
| `api.worldOption` | A choice made when a world is created, read with `game.option(id)`. With `anytime: true` it can also be changed later in Settings (`game.setOption`). A scenario, or a scenario in a pack, can start with other values: `options: { 'combat.anyone': false }` |
| `api.avatar` | Pictures for characters (`game.avatarOf`) |
| `api.scenario` | A starting situation (settings) |
| `api.text` | Lines to pick from: `game.text('my-mod.line')` |
| `api.defineRegistry` / `api.registry` | Your own extension points, and adding to other mods' (jobs, bills, courses, backgrounds, agendas) |
| `api.patch` | Change another mod's definition (list it in `requires` or `loadAfter`) |
| `api.setting` | Read one of your settings |

### Jails and ways out

`mods/jail` has a registry, `jails`, of how a world holds people (`JailDef` in `mods/jail/src/jails.ts`): where it is (`at` a place there is, or a `place` to put up), a `small` and a `long` sentence, who has the keys, the meals and the view. A sentence is served `as` a `cell`, the `stocks`, a `stay` at home or `work` owed. A world without its own gets the one for its age.

```ts
api.registry<JailDef>('jails').add({
  id: 'my-mod.tower', heard: (game) => !!game.world.places['my-mod.square'],
  place: { id: 'my-mod.tower', name: 'The round tower', kind: 'courthouse', viewpoint: 'interior', tags: ['jail'], rooms: [/* … */] },
  long: { as: 'cell', room: 'cell-b', offer: 'The tower', holds: 'the round tower', taken: 'Up they take you.', over: 'Down you go.' },
  meals: ['Porridge', 'Soup', 'Bread'], kept: 'a sack with a knot', view: ['Rooftops.'],
});
```

`court` says who hears people (`who`), in which `room`, what work counts (`chore`), what gives in the end (`weak`) and, if somebody should sit there, how they look (`judge`). Without it, it is a judge in the room `courtroom`. `yard` is what one sees in the yard, for buildings that have one, and `cells` how many cells there are in each room, if it isn't two for the long sentence and one for the short one. Whenever somebody has been heard, the event `jail.heard` says who, what for and how it went.

A larger place can have a jail apart from its courthouse: `courthouse` is the second place to put up, and whoever is heard is taken there and back. `visits` names the room where visitors sit at a table. `jailApart()` makes such a jail out of the usual one for an age, in a building of the kind `prison` with a gatehouse and three wings (`mods/city/src/jail.ts`).

A room of kind `dungeon` gets bars, a gate, a bunk and a basin in the style of the world, if there is room for them.

Anything else that keeps people where they are goes in core-life's registry `ways-out`: `shut(game, who, place)` returns the reason they can't leave, or null, and `alone` says that nobody can just walk up to them.

`stayPut(game, who, place, until)` from core-life keeps one of the town somewhere, whatever else they had planned: in a cell, at the bars, on a bench at a hearing. `goAgain` lets them get on with their day.

### How people look

A look has three parts that mix freely: the **art style** (how things are drawn), a **body type** (proportions) and a
**face type**. The last two are plain data in two registries of core-life, and work in every view, 3D and 2D:

```ts
api.registry<BodyTypeDef>('body-types').add({
  id: 'my-mod.sprite', label: 'Sprite', description: 'Small and light.',
  shape: { head: 1.3, legs: 0.9, neck: 0.7 },
});
api.registry<FaceTypeDef>('face-types').add({
  id: 'my-mod.fox', label: 'Foxy', description: 'Slanted eyes and a small chin.',
  like: 'sharp-cool', shape: { eyesTilt: 0.8 },
});
```

A JSON pack lists the same fields under `bodyTypes` and `faceTypes`. `natural`, `anime`, `storybook`, `long-legged` and
`heroic` are built in and good to start from. Numbers past what a figure can be posed and dressed at are held at
the limit (`BODY_TYPE_LIMITS`); a pack is told about them. A body type changes nobody's own height, build or sliders and
is never saved on a character.

A scenario says how its game starts out with `look`, in a mod or a pack:
`look: { artStyle: 'soft-anime-cel', bodyType: 'storybook', faceType: 'my-mod.fox' }`. Each part can be left out. What the
player picks in the art style menu always comes first, and one whose mod is gone leaves that part to the art style.

### Chibi designs for individual characters

In a game, open **Settings → Display & Gameplay → 2D chibi designer**. Choose your character or someone you know by name. In shared play the editor offers only your own character. Turn the preview and apply a design to change how that person looks when clothed in 2D Side, Angled and Top. Human characters can use these designs. Age, movement speed, 3D appearance and the scale of the world stay the same. **Restore usual look** removes the choice.

**Export JSON** saves a single design. **Import JSON** previews one without applying it. Files are at most 8 KB and contain a format, a name of up to 40 characters and a shape.

```json
{ "format": "lifesim.chibi.v1", "label": "Fern", "shape": { "compact": 62, "arms": 87 } }
```

**Export mod pack** makes a ready-to-load data pack. To offer several designs in one pack, add entries to `chibiShapes`. Each ID starts with the pack ID and a dot. Code mods can register the same entries in the `chibi-shapes` registry provided by `core-life`. Applying a design saves a copy of its proportions on the character, so later edits to a preset leave existing characters alone.

```json
{
  "format": "lifesim-pack",
  "id": "pocket",
  "name": "Pocket",
  "version": "1.0.0",
  "chibiShapes": [
    { "id": "pocket.fern", "label": "Fern", "shape": { "compact": 62, "arms": 87 } }
  ]
}
```

All values are whole percentages. `compact` blends from Rounded (0, the default) to Compact (100). Other controls default to 100. Both `head` and `width` accept 85–115, `eyes` accepts 75–120, and `arms`, `legs` and `feet` accept 80–120. Unknown controls and out-of-range values fail validation.

### Regular character designs for individual 2D characters

Next to the chibi designer, **Settings → Display & Gameplay → Regular character designer** lets players edit an individual human character's regular 2D appearance across Body, Limbs, Face and Details (with a face close-up). Designs stay active across dress states (including undressed/18+ when an edition add-on is enabled), while clothed shirt-waist tailoring applies only when clothed. Like chibi designs, shared play offers only your own character, **Restore usual look** removes the choice, and physical scale, age and 3D appearance stay unchanged. Applying a chibi temporarily covers a regular design when clothed; removing the chibi or undressing reveals the regular design again (2D chibis remain clothed-only). Applying a regular design replaces an active chibi look.

**Export JSON** saves a single `lifesim.character.v1` design (at most 8 KB):

```json
{
  "format": "lifesim.character.v1",
  "label": "Iris",
  "body": { "waist": 1.08, "hips": 1.1, "legs": 1.04 },
  "face": { "eyesTilt": 0.15 },
  "like": "soft-moe",
  "details": { "hairStyle": "bob", "glassesStyle": "none", "hair": "#3b405f", "eyeColor": "#338577" }
}
```

**Export mod pack** wraps the design in a loadable data pack under `characterDesigns`. Code mods can register the same entries in the `character-designs` registry provided by `core-life`. Body values follow `BODY_TYPE_LIMITS`, face values are clamped to `-1..1` across `FACE_TYPE_PARTS`, `like` must be one of the built-in face bases (`modern-anime`, `soft-moe`, `sharp-cool`, `classic-90s`, `manhwa`, `realistic`), `hairStyle` uses `short | side-part | bob | wavy | long | curly | bun | braids | buzz`, `glassesStyle` uses `none | round | rectangular | wire | sunglasses`, and `hair`, `eyeColor` and `skin` are six-digit hex colours. Unknown keys and out-of-range values fail validation.

### World scale traditions and occupant profiles

Worlds, districts, and individual buildings share a single physical specification (`OccupantProfile`) and ergonomic furniture tags (`FurnitureFitTag`: `biped`, `tailed`, `winged`, `quadruped`, `serpentine`, `arachnid`, `aquatic`, `universal`). Built-in traditions are `standard`, `chibi`, `tall-giant`, `centaur-open`, `avian-roost`, `serpentine-den`, `aquatic-basin`, and `cosmopolitan`. New games and Universe Builder packs can select `core-life.worldScale` (`standard`, `chibi`, `species-driven`, `cosmopolitan`, `tall-giant`, `centaur-open`, `avian-roost`, `serpentine-den`, `aquatic-basin`, or any custom tradition ID). Existing saves default to `standard` and stay unchanged.

`traditionIdForSpecies(speciesId, traditions?)` deterministically maps species body plans and traits to their matching tradition with zero RNG draws (`quadruped`/`arachnid` → `centaur-open`, `serpentine` → `serpentine-den`, `aquatic-fin`/`cecaelia-tentacles`/`aquaticRespiration` → `aquatic-basin`, winged → `avian-roost`, small stature → `chibi`, tall stature → `tall-giant`, else `standard`).

Districts and individual buildings resolve traditions in order: building override (`world.building-tradition`) → district override (`world.district-tradition`) → `core-life.worldScale` (`species-driven` derives deterministically from resident species, checking both `flags.speciesModel` and `flags.visualLook.speciesModel`) → `standard`.

In `lifesim-pack` data packs, optional `scaleTradition` fields on `districts[]`, `places[]`, and `people[]` are validated against built-in plus pack-registered `scaleTraditions` and seeded deterministically into `world.flags.scaleTraditions` on scenario setup and add-on load (packs without explicit overrides leave `world.flags.scaleTraditions` untouched). `people[]` also accepts optional `speciesModel` (validated against the species registry and stored on both `flags.speciesModel` and `flags.visualLook.speciesModel`) so resident appearance and physical `OccupantProfile` stay aligned.

In Universe Builder (`UniverseBlueprint`), optional `speciesSettlements` (`{ mode: 'off' | 'auto' | 'custom', hubTradition?, enclaves? }`) generates neighbouring species villages/enclaves (`centaur-village`, `harpy-roost`, `serpentine-hollow`, `aquatic-cove`, `chibi-quarter`, `giant-hearth`) alongside a mixed hub district. It defaults off for legacy blueprints and enables automatically when `scaleTradition` is `'species-driven'` or `'cosmopolitan'`. Multi-body systems also wire each generated body's `scaleTradition` onto its off-world district.

Data packs can register custom traditions under `scaleTraditions` (with IDs starting with the pack ID and a dot), and code mods can register them in `core-life`'s `scale-traditions` registry:

```json
{
  "format": "lifesim-pack",
  "id": "pocket",
  "name": "Pocket",
  "version": "1.0.0",
  "scaleTraditions": [
    {
      "id": "pocket.pixie",
      "label": "Pixie (~0.90 m)",
      "occupant": {
        "heightM": 0.9,
        "widthM": 0.3,
        "depthM": 0.24,
        "seatHeightM": 0.22,
        "elbowHeightM": 0.5,
        "reachM": 0.4,
        "strideScale": 0.55,
        "bodyPlan": "biped",
        "needs": ["biped", "winged"]
      },
      "acceptedFits": ["biped", "winged", "universal"],
      "visualDefault": "chibi"
    }
  ]
}
```

Multi-species furniture, ramps, narrow access, and player-built houses share the same profile:

- **Furniture shapes & `fits`**: built-in ergonomic shapes (`backless-bench`, `resting-stall`, `coil-cushion`, `wide-perch`, `standing-desk`, `water-basin`) map through `furnitureFitsOf(shape, customFits?)` to `FurnitureFitTag[]`. `ActivityStation.fits` records compatible body plans; `RoomNeeds`, `BlueprintInput`, and `ScenePlanInput` accept optional `acceptedFits` and `inclusive` to stock mixed seating without changing legacy `standard` rooms.
- **Walkable ramps & narrow access**: traditions with `architecture.needsRamp: true` (such as `centaur-open` and `cosmopolitan`) replace stepped indoor flights with sloped ramp decks and safety curbs (`Flight.ramp`). `canClimbNarrowAccess(occupant)` blocks narrow ladders/climbing for `quadruped`, `arachnid`, or wide (`> 0.72 m`) occupants while keeping `standard` and `chibi` bipeds unchanged.
- **Player-built houses (`mods/building`)**: `HouseDraft` and `House` accept optional `scaleTradition` (resolved via `houseScaleTraditionOf(world, house)` with district fallback; omitted for legacy `standard` houses in `standard` districts). `HouseBoard` exposes the **Scale & architecture** selector, and `house-parts.ts`, `house-furnish.ts`, and `house-scene.ts` scale storeys, doorways, ramps, and furnishings from the house's tradition.

### Universe cast style & interdimensional character styles

Worlds can set a default figure style for local residents independently of the game pack or art style via `core-life.castStyle` (`match-art`, `regular`, `chibi-rounded`, `chibi-compact`, or any registered `chibi-shapes` / `character-designs` preset ID), updated at runtime via `world.cast-style` (`setWorldCastStyle`). Existing worlds and saves default to `match-art` and stay unchanged.

Individual characters can carry their own figure and art/shading override across any world or pack via `character.style.set` (`setCharacterStyle(game, who, { figure?, artStyle? })`, stored on `character.flags.characterStyle`):

- `figure`: `'regular'`, `'chibi-rounded'`, `'chibi-compact'`, or a registered `chibi-shapes` / `character-designs` preset ID.
- `artStyle`: any id from `CHARACTER_ART_STYLE_OPTIONS` (`semi-realistic-anime`, `semi-realistic-illustrated`, `soft-anime-cel`, `hard-cel`, `painterly-cozy`, `watercolor`, `comic-halftone`, `pixel-art`, `pixel-modern`, `editorial-realism`).
- `resolveCharacterStyle(game, who)` resolves figure precedence deterministically with zero RNG draws: explicit `'regular'` override → explicit `chibi2D` → explicit `characterStyle.figure` preset → explicit `figure2D` regular design → explicit enclave/building/character scale tradition `visualDefault` → universe `castStyle` → homeworld scale tradition `visualDefault` → `'match-art'`.
- `artStyleForCharacter(game, who, baseArt)` returns `baseArt` by reference when unset, or the character's memoized `ArtStylePreset` across 2D Side, 2D Top, 2.5D, 3D, and portraits.
- `lifesim-pack` data packs accept optional `castStyle` (top-level) and `people[].characterStyle`; `UniverseBlueprint` accepts optional `castStyle`; `PlayerSpec` accepts optional `characterStyle`.

### Furniture made of parts

A piece of furniture can carry a `design`: which parts it has, how big they are and what they are made of. The 3D and 2D views, Scene Studio,
saves and exports all read the same design, so there is no model to keep in step. The **Furniture builder** (Creator Hub → Props & Builds)
writes these for you: **Export… → LifeSim pack** gives a file you can share or go on with by hand.

```json
{
  "format": "lifesim-pack",
  "id": "crystal-home",
  "name": "Crystal home",
  "version": "0.1.0",
  "furnitureMaterials": [
    {
      "id": "crystal-home.crystal", "label": "Crystal", "color": "#9fd8e8", "surface": "glass", "price": 9, "weight": 2.6,
      "worlds": { "medieval": { "material": "stone" } }
    }
  ],
  "furnitureParts": [
    {
      "id": "crystal-home.spire", "label": "Spire", "group": "Support", "size": { "w": 0.1, "h": 0.4, "d": 0.1 },
      "options": [{ "id": "point", "label": "Point", "type": "number", "min": 0.1, "max": 1, "step": 0.1, "default": 0.5 }],
      "recipe": [{ "s": "cyl", "w": [1], "h": [1], "d": [1], "taper": "point" }]
    }
  ],
  "furniture": [
    {
      "id": "crystal-home.stool", "label": "Crystal stool", "name": "a crystal stool", "slot": "seat", "price": 60,
      "design": {
        "id": "crystal-home.stool", "name": "Crystal stool",
        "slots": { "body": { "material": "crystal-home.crystal" } },
        "parts": [
          { "id": "foot", "kind": "crystal-home.spire", "slot": "body", "x": 0, "y": 0, "z": 0, "w": 0.2, "h": 0.42, "d": 0.2 },
          { "id": "seat", "kind": "seat", "slot": "body", "x": 0, "y": 0.42, "z": 0, "w": 0.4, "h": 0.04, "d": 0.4 }
        ]
      }
    }
  ]
}
```

- **Measures** are metres. `x` and `z` are a part's middle, `y` is its foot, and the front faces +z. A part is 0.01 to 6 m, and a design has at
  most 48 parts.
- **What it is for** comes from the parts, never from the name: a part's `gives.use` is `sit`, `lie`, `surface`, `store`, `light`, `work` or
  `wash`. `gives.top` is where the seat or board is, as a share of the part's height. `gives.also` adds a use while an option is on, as in
  `{ "use": "surface", "top": 1, "also": { "work": "work" } }` for a top one can work at. A design's own `uses` take the place of these.
- **Recipes** are built from `box`, `cyl` and `ball`. A length is metres, or `[share of the part's size, metres, option, times]`. `repeat` makes
  rows, such as shelves or bars.
- **Grip**: a design stands on its lowest part. Castors roll; anything else goes by its material, which can say so itself with
  `"feet": "rubber"`. Code mods add to two registries of core-life: `thing-feet` (`{ id, label, starts, slides, rolls? }`, the share of its weight it
  takes to start it and to keep it going on wood) and `floor-grips` (`{ id, label, holds, sinks }`: times as good as wood, and what feet sink in).
- **Materials** change with the world for a design with `"matchWorld": true`: `worlds` says what each becomes, by world kit.
- `furnitureStarters[]` adds starting points to the builder: `id`, `label`, `words` (what people might call it) and `design`.
- A piece stands at its real size. Where there is no floor for it, the furnish screen says how much it needs.
- A piece somebody puts in their home is copied into that life's save, so it stays when the pack or library entry is gone.

### Physics, hands and breakables

Each world has its own physics rules, while loose props, small drawn parts, fallen furniture, ragdoll knocks, and breakable items share one set of registries and helpers:

- **`physics-rules` and `world-physics` registries**: `physics-rules` holds ways for things to behave:
  `{ id, label, description?, gravity, strength, bounce, grip, tips, breaks, body, hurts, still? }` (all multipliers relative to real life; `tips`: `'all' | 'light' | 'none'`, where `'light'` is up to 25 kg; `breaks`: `'all' | 'spills' | 'none'`; `body`: `'falls' | 'stumbles' | 'none'`; `hurts`: whether a hard knock can leave a bruise; `still: true`: nothing falls or rolls at all). Built-ins are `real`, `storybook`, `easy`, and `still`.
  `world-physics` assigns default rules per scenario: `{ id: <scenario id>, rules }` (omitted defaults to `'real'`). A ground's `pull` multiplies `gravity`, so moons weigh less either way. Helpers: `physicsRulesOf(game)` and `gravityAt(game, place?)`.
- **World options**: `core-life.physics` (*How things behave*), `core-life.body` (*Tripping and being knocked over*: `world`, `real`, `soft`, `stumbles`, `off`), and `core-life.breaks` (*Breaking and spilling*: `world`, `all`, `spills`, `none`).
- **Loose item shapes**: items need no physics definition of their own; shape and roundness come from `ItemDef.shape` and mass from `weightKg`. Shapes: `bottle`, `tall-bottle`, `carton`, `jar`, `tin`, `pills`, `packet`, `sack`, `loaf`, `eggs`, `produce`, `fruit`, `ball`, `pearl`, `fish`, `rock`, `phone`, `laptop`, `gadget`, `umbrella`, `roller`, `kettlebell`, `toolbox`, `book`, `mug`, `plate`, `bag`, `plant`, `lamp`, `crate`, `box`.
- **Things in hand**: `takeInHand(game, item | null)` and `inHandOf(game)` track what someone holds (kept in their inventory). `takeUp(game, pile)` and `layDown(game, item, at)` move between ground and hands, and `throwSpeed(game, kg)` computes throw velocity. Actions `core-life.hold`, `core-life.stow`, and `core-life.throw` expose the same verbs in Text and VN views.
- **Fallen furniture**: `RoomPiece.fallen` stores `{ q, y }` (full orientation quaternion and height of the foot's middle). `fallenIn(game, place)` lists fallen pieces, `standUp(game, place, room, key)` puts one upright where there is room, and action `home.stand-up` does that in words.
- **Body knocks and bruises**: `knocked(game, who, { how: 'ran' | 'hit', by?, fell, jolt, where: 'low' | 'middle' | 'high', behind? })` reports a knock to the game, emits `body.knocked`, narrates it, and applies localized bruise injuries when `physicsRulesOf(game).hurts` is true.
- **Small drawn prop parts**: in `apps/web`, wrap removable parts of furniture drawings with `bit('<kind>.<n>', …)` (`prop-parts.ts`), unique per piece. The word before the dot is the kind, and taking or shattering it turns it into item `small.<kind>` (tagged `small-thing` / `SMALL_THING`, unpriced; built-in kinds are listed in `SMALL_KINDS`, unknown kinds fall back to `small.thing`). Draw each part standing on a surface and clear of neighbours so it doesn't jump when loosened; `apps/web/test/small-things.test.ts` checks stability and lists unnamed small parts. Helpers: `loosen(game, things)` and `smallGone(world, place, room)`. Nothing is saved for parts nobody has moved.
- **`fragility` registry**: `{ id, label, breaksAt?, shardColor, noun }` (`FRAGILITY_REGISTRY = 'fragility'`). Omit `breaksAt` (m/s on a hard floor) for unbreakable materials. Built-in fragile materials: `glass` (`2.6`), `china` (`3.1`), `pottery` (`3.4`), `crystal` (`2.4`), `eggshell` (`1.8`). Built-in unbreakable materials: `wood`, `metal`, `plastic`, `cloth`, `paper`, `stone`, `organic`. Aliases: `ceramic`/`porcelain` → `china`, `terracotta`/`clay`/`earthenware` → `pottery`.
- **JSON packs & item metadata**: `lifesim-pack` JSON files can declare `fragility[]` (sanitized by `cleanFragility`, `breaksAt` clamped to `0.5–30` m/s). Individual items can set `ItemDef.material` / `ItemDef.liquid`, or use tags `material:<id>`, `liquid:<id>`, `fragile`, and `unbreakable`; otherwise material and liquid are inferred from `shape` and label.
- **Breaking, spilling, and sweeping helpers/events**:
  - `fragilityOf(game, id)`, `materialOfItem(game, item)`, `liquidOfItem(game, item)`, `evaluateImpact(game, item, speed, opts?)`
  - `shatterThing(game, opts)` (emits `world.thing.break`, removes pile/small part, records shards, and calls `spill` if liquid is present)
  - `markSpilled(game, opts)` (calls `spill` and emits `world.ground.spilled`)
  - `sweepShards(game, ids?)` (emits `world.shards.gone`), `shardsOf(world)`, `shardsHere(game)`
  - Action `core-life.sweep-shards` sweeps shards in reach (public indoor rooms auto-tidy overnight; outdoor shards clear over time or in rain).

### Room templates

`roomTemplates[]` adds ready rooms to **Arrange this room → Rooms**. A room somebody kept in the game is the same format, so the quickest way to make one is to
arrange it, keep it and export it.

```json
{
  "format": "lifesim-pack",
  "id": "crystal-rooms",
  "name": "Crystal rooms",
  "version": "0.1.0",
  "roomTemplates": [
    {
      "format": "lifesim-room",
      "version": 1,
      "id": "crystal-rooms.study",
      "name": "Crystal study",
      "description": "A desk by the wall and a chair to think in.",
      "use": "living",
      "kits": ["medieval"],
      "layout": {
        "w": 5,
        "d": 4,
        "pieces": [
          { "key": "desk", "of": "desk", "x": 0, "z": -1.6, "turn": 0, "w": 1.3, "d": 0.62 },
          { "key": "chair", "of": "chair", "x": 0, "z": -0.95, "turn": 180, "w": 0.46, "d": 0.46 }
        ]
      }
    }
  ]
}
```

- `layout.w` and `layout.d` are the size of the room in metres. `x` and `z` count from its middle, and `turn` is in degrees: 0 faces +z, 90 faces +x.
- `of` is a shape the game draws (`sofa`, `bed`, `table`). With `"own": true` it is an item or design by id, which people have to own, buy or make.
  Put designs in `designs[]`, and say in `shapes` what a bought item is (`{ "my-pack.throne": "armchair" }`), so that worlds without it offer
  something like it.
- `y` is how far something is off the floor, and `wall` (`back`, `front`, `left` or `right`) what it hangs on.
- `kits` only says which worlds it is shown in first. In a room of another size it is fitted, and what doesn't fit is named.

### The walkable world

Every view draws one world that the engine keeps. A mod changes it through events and actions, never through a view.

- **Storeys**: give a room `level` (0 for the ground floor, 1 upstairs, -1 a cellar, and so on). Stairs to the next storey are laid by themselves, each along a free side wall. `stairs: '<room id>'` says which room, one storey nearer the ground, they start from. Rooms of kind `cellar`, `crypt` and `dungeon` are dark and lit by lanterns; `loft` is a tower room. Visitors stay out of rooms tagged `private` and rooms below ground. The tag `roof` puts a ladder in a room that leads out onto the building's roof, if any of it is flat. `floorplanOfPlace(place).levels` lists the storeys of a building, highest first.
- **Venues** added with `place.add` get a free plot on the next look at the map, and keep it for the rest of that life. A place without rooms is open-air: walking onto its ground is going in.
- **Travel modes** (`travel-modes` registry) also decide what going there in person costs. `core-life.arrive` runs the mode's `tick` for the minutes spent moving, charges its `cost` for the distance and minutes covered, and runs its `arrive`. Keep those three independent of a planned route.
- **Places out in the country**: give a place the `wild-place` tag (`WILD_PLACE`) when it isn't part of a town. It gets no plot on the town map and is entered from where it lies. A room of kind `cave` is drawn as bare rock without daylight; the tags `cave-pool`, `glow-worms`, `crystals`, `glowcaps` and `old-camp` decide what is in it.
- **Water**: tag a place by the water `swimming` for a swim and `boats` for boats to take out in the views without walking; `vehicles:boats` sells them. Something that keeps a character out of deep water returns a reason from an `air-limits` entry for `'swim'`. A vehicle that floats has `afloat: true`. Lakes in a world kit's plan get a jetty and a boat by themselves, and large ones a boat with a deck as well.
- **Under the water**: `api.registry<WaterBreath>('water-breathing')` holds everything that lets a character breathe water: `{ id, label, breathes(game, who), metres? }`, where `metres` is how deep it works. A species with `capabilities.aquaticRespiration` breathes it already, and so does anyone with the `water-breathing` condition, which the `breathe-water` spell effect gives. A map landmark of kind `sunken` (`what`: `wreck`, `ruin` or `boat`) lies on the bottom and can be searched once.
- **Ways to fly** (`flight-sources` registry) decide who can leave the ground: `api.registry<FlightSource>('flight-sources').add({ id: 'broom', label: 'Broom', motion: 'gliding', lifts: (game, who) => … })`. `lifts` returns `true`, a reason why not right now, or `false` for someone who doesn't have it. Wings are built in. **Air limits** (`air-limits`) give a reason someone can't `jump` or `fly` for now, as the health mod does for a sprained ankle. Views only ask `jumpOf` and `flightOf`.
- **Vehicles** (`vehicles` registry) can be ridden on the street when their `mode` is one the app can steer: `car`, `bike`, `ebike`, `scooter` or `skate` on land, and `rowboat`, `sail`, `launch` or `cog` on the water. The last two have a deck to walk about on, and so do `helicopter` and `plane`, which fly. A vehicle with `needsSkill: { stat, level, reason }` is only sold to someone who has that much of a skill. `takeVehicle` and `parkVehicle` from the transport mod record where one is.
- **Airfields**: a place of kind `airfield` gets a tile of its own just outside town, with a runway, helipads and aircraft for hire. Tag it `airfield` for flying lessons and `vehicles:aircraft` to sell them. A town can have more than one.
- **Animals** come from two registries in `@lifesim/mod-animals`. `animal-kinds` describes a kind: its coats, how long each need lasts, what it eats (item ids or tags), what it gives, and whether it can be ridden, fetches or comes indoors. `animal-seeds` lists who lives where: `{ id, kind, name, coat, home, owner?, withOwner? }`. A seed joins existing saves once. Places tagged `animals:<kind of trade>` sell animals, and `stable` marks where horses are kept. Kinds are drawn with one of five bodies: `dog`, `horse`, `cow`, `sheep` or `hen`. A kind that gives something with `together: true` is gathered from as a flock, all in one round. Change an animal only through `tend` or `saveAnimal`, which emit `animals.set`; needs are worked out from the time, so nothing is logged while they fall.
- **Seasons and temperature** come from core-life and are read, never stored: `seasonOf(world)` (null on ground of its own, such as another
  planet or a station), `outdoorTemp(world)`, `airTemp(game, who)` and `feltTemp(game, who)`, which counts wet clothes and coats. A weather mod
  sets `world.flags.weather` to `{ id, label, line, lying? }`; `lying` says that snow is on the ground, which `snowOn(world)` reads.
- **Clothes** keep a record each: `upkeepOf(game, who, clothing)` gives `{ dirt, wear, damp }` and `clothesOn(game, who)` what somebody has on.
  A garment's `lasts` says how long it stands up to wear, against ordinary cotton at 1 (jeans are 2). To change a record, emit `style.upkeep` with
  `{ who, items: [{ id, serial?, dirt?, wear?, damp? }] }`.
- **Growing things** comes from `@lifesim/mod-farming`. `crops` describes what can be sown: `{ id, label, days, thirst, yields, again?, keeps, seedPrice, look }`. `growing-places` lists where: `{ id: '<place>', beds, share?, crops? }`, with `share` the part the land's owner keeps and `crops` the ones whose seed is to be had there. Places tagged `farm` or `cottage` have beds by themselves. A crop marked `wild` has seed that is saved and never sold, and the look `form: 'flower'` takes a `flower` to draw (see wild plants below). Beds people make for themselves carry `own`, `home` and where they lie, `at`; `ownBeds` lists them, and items with the tag `tool:digging` dig them. Change beds only through the `farming.beds` event; growth is worked out from the time and the weather, so nothing is logged while it goes on.
- **Fish** come from `@lifesim/mod-fishing`. Add to `fish`: `{ id, label, in: ['sea' | 'lake' | 'river'], deep, hours, kg, common, fight, price, fillets, look }`, and an item called `fish.<id>`. Places tagged `quay`, `fish-market`, `boats` or `swimming` have water to fish; `fishing-waters` adds others: `{ id: '<place>', kind, depth }`. In the views you walk in, the water you stand beside decides. A view that plays the fight itself calls `hookFish`, then `landFish` or `loseFish`.
- **Things people buy from you**: add `{ id: '<item>', buyers: ['<place tag>', …] }` to core-life's `trade-goods`, and it can be sold at places with one of those tags.
- **Arms and armour** come from `@lifesim/mod-combat`. `weapons` says what a full swing and a thrust do (`cut`, `pierce`, `blunt`), the reach, how tiring it is, and `practice: true` for ones that only bruise. `armour` says which body zones a piece `covers`, its layer, and the share of each kind of harm it `stops`. `sparring-partners` lists who will fight in places tagged `training`: `{ id, skill, likes?, says? }`. A bout lives in `world.flags.bout`; begin one with `startBout`, make each stroke with `strike(game, by, stroke, guard, timing)` and end it with `finishBout`. Wounds are ordinary injuries, so `armsLeft` and `legsLeft` (0 to 1) also count hurts from elsewhere.
- **Clothes of another age** come from the `wardrobes` registry: `{ id, kits?, dyes, hose, outfits, insteadOf? }`. It is chosen by world kit, or by the world flag `wardrobe`. An outfit is a list of `layers`, inside to outside (`{ id, cloth, color, trim?, sleeve, hem }`), with an optional belt, apron, cloak, boots or leg wraps, and hat. `sleeve` runs from 0 at the shoulder to 1 at the wrist, and `hem` is 1 at the hips, 2 at the knees and 3 at the ankles. `color` can be `own` or `second` for the wearer's own dyes. Every view draws from this one description, so a new outfit needs no art. A character's `outfit` flag names theirs; without it they get the nearest to the modern clothes they picked (`insteadOf`), or one that suits them. `worn-looks` says in the same terms how an item somebody has on looks, such as armour: give it the id of your `armour` entry.
- **Liquids** are a registry, `liquids`, in `@lifesim/mod-core-life`: `{ id, label, color, dried, dries, lasts?, oily?, holds, slick?, alarming?, shown? }`.
  `dries` is in minutes, `lasts` in hours (leave it out for what stays until it is cleaned), `holds` is how much of a dried spot is left after a
  wash, and `alarming` how much people mind it on somebody. `spill(game, liquid, { place, room }, marks)` leaves marks, with `room: null` for
  outdoors, and `splashOn(game, who, liquid, much)` gets some on somebody's clothes. A mark is `drops`, a `pool` or a `spray` with a `dir`; with
  `y` and `face` it is on the side of something. Only the newest 80 are kept. `bodyLiquid(game, who)` says what somebody bleeds. For something
  people do that now and then makes a mess, add to `splash-sources`: `{ id, action or category, liquid, much, chance }`.
- **Slippery ground**: `slick` on a liquid, 0 to 1, is how much grip a pool of it takes away until it dries (an `oily` one stays slippery). `grip` on a
  garment, 0 to 1, is how well those shoes hold. How much water lies about is `waterOnGround(world)`; a weather mod that sets `world.flags.weather`
  adds `...groundUnder(world, lying)` to it, so that puddles fill and dry from when that weather began. `slipped(game, who, { on })` puts somebody down.
- **Ways of fighting and real fights** are in `@lifesim/mod-combat` too. `fighting-styles` lists `{ id, label, weapons, practice, hands, shield?, guard, hold, strokes, … }`: what the four strokes are called, how it is held and which weapons it needs. `foes` lists people who can be fought in earnest, and where they are. `fight-tricks` adds things to do in a fight besides striking (spells use it), and `fight-effects` changes someone's footing while something lasts. The world options `combat.violence` (`training`, `real`, `deadly`), `combat.limbs` and `combat.blood` decide how far it goes: ask with the helpers in `violence.ts` and never go further than they allow. Someone knocked out or dead has the flag `fallen`; check `fallenOf(character)` before giving them something to do.
- **Things that shoot** are weapons with `shoots`: `{ harm, ammo, draw, load, spans?, speed, good, size, tires }`. `good` is the distance in metres at which a trained archer hits about half the time, `spans` is for ones that have to be made ready by hand and then stay ready, and `speed` decides how long a shot is in the air. `ammunition` lists what they shoot: `{ id, label, bundle?: { item, n }, look }`, where `id` is the item used up and `bundle` is how it is sold. Something that holds several shots has `holds` (how many) and `between` (seconds from one to the next); `kicks` (0 to 1) is how much each unsettles the next, `spreads` the metres at which half its force has gone, `bores` (0 to 1) how little ordinary armour matters to it, `loud: true` one that everybody hears, and `loads: { you, them }` the words for reloading. Something that runs hot instead has `heats` (0 to 1, how much each shot adds; at 1 it stops until `load` seconds have gone into venting it) and `cools` (how much it loses in a second). Harm can be `burn`, which leaves wounds that don’t bleed; armour stops its share with `stops.burn`. For a visible bolt of light, give the ammunition `look.glow` (a colour). For a shot too quick to see, give the ammunition `look.flash` (a colour), and `once: true` when nothing is left to pick up. Armour stops its own share with `bullets`. Give the fighting style `hold: 'bow'`, `'crossbow'`, `'pistol'` or `'rifle'` and, if it isn't fencing, the `skill` it takes. A sparring partner or foe who shoots names their `weapon` and the `sidearm` style they change to up close. Such a bout has a `gap` in metres. `loose` lets a shot go and `arrive` decides it when it gets there; `shotChance` is the number a view can show; `fieldTurn` plays a whole turn for views without movement. Pass `at` to `arrive` so spent arrows lie where they fell. A style with `grounds: '<tag>'` is lent and practised at places with that tag, `barred(game)` gives a reason a world does without it, and `unheard(game)` keeps it off every list where nobody would think of it. `@lifesim/mod-firearms` is built from these alone: places tagged `shooting-range` lend guns, and `guns-for-sale` sells them. Ask `gunsAllowed(game)` or `blastersAllowed(game)` before offering anything of your own that involves one.
- **People who aren't themselves.** Set the character flag `lost` and nobody can talk to them, they keep no hours, and views show them swaying; `isLost(character)` asks. `foe-kinds` in the combat mod makes someone a foe for as long as something is true of them (`{ id, of(game, who) }` returns a `Foe` or null), which suits people who change during play. A foe can be `relentless` (can't be paid off or scared away), `givesOut` (what their body takes when they never give up), `downFor` (minutes knocked out) and `called` (what they are called in a fight). `blow-effects` (`{ id, landed(game, blow, by, on, weapon) }`) hears of every wound: use it for venom, silver or anything else that gets in with the blade. A weapon's `verbs` replace “cut” and “stab”. The flag `pallor` (0 to 1) greys someone's skin in every view.
- **Infections** are in `@lifesim/mod-infection`. Set the world flag `outbreak` in a scenario's setup to have them. `strains` lists `{ id, label, catches, stages, ends, medicine, hastens? }`: `catches` gives the chance by `bite`, `scratch` or `air` (an hour in a closed room with the lost), each stage has its hours, what it feels like, what it drains and what it does in a fight, and `ends` is `'turns'` or `'passes'`. Give a strain of your own conditions called `strain.<strain>.<stage>` for every stage after the first. Research happens at places tagged `lab`, or `clinic` when the world has no lab; the lost don't come into places tagged `safe-house`. `expose`, `turn`, `bringBack` and `makeNoise` are there for stories, and `turnedFlags(strain, at)` gives the flags of someone who turned before yours begins. The cure is made of `cure-parts`, each worked out at a bench or read in somebody's notes; places tagged `cure-notes` have notes to find (clinics, libraries and laboratories do when no place is tagged). Ask `isSafe(game, place)` whether a place keeps the lost out, which is so for `safe-house` places and for ones somebody has boarded up. Medicines carry the tag `scavenge:medicine` as well as `sold:pharmacy`.
- **Lines that only fit some worlds.** An entry in `line-guards` (`{ id, words, here(game) }`) keeps written lines with those words out of worlds where `here` is false: phones, traffic and televisions are guarded already. It covers every pool of `texts`, whoever wrote them, and never leaves a pool empty. Use it when your world lacks something others mention, or your mod brings something others lack.
- **Making things** is in `@lifesim/mod-crafting`, which knows nothing about any setting. `crafting-recipes` lists `{ id, label, needs, tools?, at?, makes, minutes, skill?, hard?, able?, secret?, kits?, heard?, group?, says? }`. Ask for a kind of thing (`{ tag: 'material:wood', n: 2 }`) and not for one item wherever you can, so that recipes work with other mods' things; tag your own items `material:<what>` or `tool:<what>` to join in. `secret` recipes have to be learned from a `recipe-sources` entry: a person, a place or a thing you carry. `kits` keeps a recipe to certain kinds of world (`modern` is one without a kit). `salvage` says what something comes apart into. A recipe whose parts don't exist in a world is not shown there.
- **Drawing** is in `@lifesim/mod-drawing`. Add to `drawing-tools`: `{ id, item, label, verb, look: 'charcoal' | 'chalk' | 'brush' | 'spray' | 'light', colors, widths, metres?, washes? }`, where `colors` and `widths` count into its `COLORS` and `WIDTHS`, `metres` is how far one of the item goes, and `washes` means the rain takes it off. What has been drawn is in `drawingsOf(world)`; a `drawing.made` event puts one up (its `strokes` come from `packStrokes`), and `whyNot(world, who, place)` says why somebody may not. What the town's own people draw comes from two registries. `drawing-motifs` holds pictures: `{ id, what: 'a cat', kind: 'mark' | 'tag' | 'note' | 'sign', w, h, weight?, tags?, draw(hand) }`, in metres, where `hand` has `line`, `ring`, `write`, `rnd` and the tool's `colors`; a `sign` is painted at both ends of a board. `wall-words` holds what is written: `{ id, lines, tags? }`. Both take `from:<age>` and `until:<age>` tags. A `drawing.town` event puts one up at a place, and a view finds the wall for it.
- **When a thing exists**: tag an item `from:<age>` or `until:<age>`, and shops, the internet and searches leave it out of worlds that haven't got that far, or are long past it. Ask with `ofThisAge(game, item)`.
- **Searching places** is in `@lifesim/mod-scavenging`. Tag a place `scavenge:food`, `scavenge:medicine`, `scavenge:parts`, `scavenge:tools`, `scavenge:home` or `scavenge:arms`, and give items the same tags: cheap things turn up more often than dear ones. `finds` puts one particular thing in one place: `{ id, place, item, n?, after?, says? }`. A `left-behind` entry (`{ id, allows(game, item) }`) keeps things from turning up in worlds that don't have them. Every search ends in a `scavenging.search` event.
- **Groups** are in `@lifesim/mod-factions`, which knows nothing about any setting. Add yours to the `factions` registry (the fields are those of `factions[]` in a pack), and a new sort of group to `faction-kinds` (`{ id, label, ranks, tasks?, startable? }`). Ranks go from lowest to highest; `at` is the standing a rank takes, one rank `leads`, and those that `admits` may let people in. Tasks are what people can do to be thought well of; `against` names a group that won't like it. When your mod knows that somebody did a group a good or bad turn, call `changeStanding(game, faction, who, by)`: its friends and rivals hear of it by themselves. Ask with `standingOf`, `rankOf`, `leaderOf`, `membersOf`, `groupsWith` and `towardOf`; never read the world flag `factions` yourself.
- **Areas, governments and laws** are in `@lifesim/mod-governments`. `areas` nest through `within`, with as many levels as you like and any names for them, and `districts` ties the innermost ones to places. A government is a faction. `laws` lists `{ id, label, about, choices, usual }`, where a choice has `label`, `says` (completes “In Linden City, …”), `liked` (what people make of it, -10 to 10), `minds` (what each kind of faction makes of it), `value` and `costs` (from the purse, each week). To make a law of yours do something, ask `lawAt(game, place, 'your-law')`, which is null where nobody makes laws. The nearest area that says anything decides, unless one further out `keeps` that law. `setLaw` changes one, updates cached `civicStreets` snapshots (`syncCivicStreets`), and lets everyone know. Two smaller registries are there for anyone: `wage-taxes` in the work mod says what is taken from wages at a place, and `justice` in the combat mod how hard people are dealt with there; `layCharge` gives somebody something to answer for that isn't a fight, and a `keepers` entry can say where it `serves`.
  - **Dynamic shop pricing (`price-modifiers`):** Registered in `core-life`; each entry provides `{ id, factor(game, place, item) }`. `effectiveItemPrice(game, place, item)` multiplies all registered factors (clamped `0.4..2.5`, rounded to cents) and is used by `core-life.buy` and `StorefrontPop.svelte`.
  - **Diplomacy & civic streets (`diplomacy.ts`):** `setTreaty(game, area, partnerId, partnerName, status)` records `'trade-pact'` (`0.85`), `'neutral'` (`1.0`), `'tariff'` (`1.2`), or `'embargo'` (`1.35`) treaties, logs a `treaty:<pairKey>` Lore Codex entry, and refreshes `civicStreets` (`civicStreetOf(world, district)`).
  - **Persistent patrols (`patrols.ts`):** `ensurePatrolGuards(game)` creates deterministic era-matched guard `Character` NPCs via `Rng.fromSeed` (never touching `game.rng`); query with `patrolGuardsInArea(world, areaId)` and `patrolGuardsAt(world, placeId)`. `checkPatrolEncounter(game, playerId)` runs warn-first curfew/arms/brawl enforcement.
- **Unified building incidents & brigades** are in `@lifesim/mod-building` (`mods/building/src/incidents.ts`). Town-venue hazards (`fire`, `cause`, `damp`, `gutterBlocked`, `charred`, `brigade`) are stored in `world.flags.buildingIncidents` (`BUILDING_INCIDENTS`) via replay-safe `building.incident` events using `diceFor` (never `game.rng`). Registers `FIRE_TOOLS` (`fire-extinguisher`, `water-bucket`, `frost-ward-vial`, `halon-suppressor`, tagged `fire:douse`). Key helpers: `buildingIncidentsOf`, `incidentAt`, `brigadeStyleFor(world, district?)`, `brigadeQuote(game, placeId, district, isPublicVenue?)`, `igniteBuilding`, `douseBuildingFire`, `dispatchBrigadeToPlace`, `dispatchBrigadeToHouse`, `clearBuildingGutter`, `repairBuildingDamage`, and `stepBuildingIncidents`.
- **Industry & supply chains** live in `@lifesim/mod-industry` (`mods/industry/src/{catalog,supply,index}.ts`). Registers 28 `INDUSTRY_ITEMS`, 19 `PROCESS_RECIPES` across 5 `FacilityKind`s × 5 `IndustryEra`s (`medieval`, `industrial`, `modern`, `arcane`, `scifi`), the `economy.supply` option (`living` / `strict` / `abundant`), and hooks into `core-life`'s `price-modifiers` and `shop-stock` registries (`shopStockOf`, `shopStockBlock`, `notifyShopTrade`). State lives in `world.flags.industry` (`INDUSTRY_STATE`) updated via `industry.sync`, `industry.facility-stock`, and `industry.shop-stock` using `Rng.fromSeed` / `diceFor` (never `game.rng`). Key helpers: `ensureIndustryWorld`, `stepIndustrySupply`, `runFacilityProcess`, `deliverPalletToShop`, `adjustShopStock`, `shopFullnessOf`, `supplyPriceFactor`, and `supplyStatusLabel`.
- **Vehicle mechanics, upgrades & workshops** live in `@lifesim/mod-transport` (`mods/transport/src/{mechanics,index}.ts`). Extends `OwnedVehicle` with optional `mechanics` (`engine`, `chassis`, `brakes`, `tires`, `fuel`, `battery`, `odometerKm`), `mods` (`VehicleModId[]`), `paint` (hex), and `customName`. Registers `transport.mechanics` (`gentle` / `realistic` / `off`), `skill.mechanics`, 6 `VEHICLE_MODS`, 7 `VEHICLE_PAINTS`, and 6 era `VEHICLE_BLUEPRINTS` built from real `@lifesim/mod-industry` parts (`lore.add`). Outdoor workshop bays (`garage-props.ts` / `open-world.ts`) emit `workshop:` beside tokens (`worldPositionOf(world, actorId)?.beside`) so `transport.upgrade` and `transport.paint` unlock outside any workshop bay as well as at tagged places. Key helpers: `inferVehicleEra`, `mechanicsModeOf`, `vehicleMechanicsOf`, `vehicleHealthPct`, `vehiclePerformanceOf`, `applyTripWear`, `serviceVehicle`, `refuelVehicle`, `installVehicleMod`, `paintVehicle`, and `manufactureVehicle`.
- **Sanitation, cesspits & sewage treatment** live in `@lifesim/mod-water` (`mods/water/src/{sanitation,index}.ts`) with farm fertilizer integration in `@lifesim/mod-farming` (`mods/farming/src/{beds,index}.ts`). Registers `SANITATION_MODE` (`water.sanitation`: `gentle` / `realistic` / `off`), 5 `SANITATION_ITEMS` (`raw-sludge`, `compost-fertilizer` tagged `fertilizer`, `reclaimed-water`, `biogas-canister`, `quicklime-sack`), and the `water.sanitation` event storing `world.flags.sanitation` (`SANITATION_STATE`, updated without touching `game.rng`). Skips only void transit grounds (`open-space` / `passage`) so `highspire` and `farlight` districts receive `rune-cistern` / `bio-reclaimer` sites. Outdoor sites (`water-props.ts`, `water-scene.ts`, `open-world.ts`) emit `sanitation:` beside tokens and live `sanitationMovers` effects without altering `sitesOf` order. `Bed.fertilized` boosts `dayOn` growth and `yieldOf` by `1.35×`. Key helpers: `ensureSanitationWorld`, `stepSanitation`, `inferSanitationEra`, `sanitationKindFor`, `sanitationAtDistrict`, `emptyCesspit`, `compostSludge`, `operateTreatmentStage`, and `useReclaimedWater`.
- **Quarrels with ordinary people** need nothing from a setting. Anyone 18 or over who isn't in `foes` can be squared up to (`squareUp`), which begins a standoff; only then can it come to blows (`comeToBlows`). Their nerve comes from traits, fitness and skill (`nerveOf`), and `armed: true` on a sparring partner means they carry the real thing. `keepers` lists who comes afterwards: `{ id, called, holds?, cell?, cellRoom?, fines? }` (`cellRoom` is the room of the `cell` place you are kept in), or "two officers" when nobody is listed. `tenseHere(game)` gives a view what there is to decide right now, with its choices. Every fight ends in a `combat.fought` event (`{ who, foe, by, winner, how, armed, seenBy, place }`) that other mods can listen to; gossip does. The option `combat.anyone` turns all of it off: ask with `anyoneCanFight(game)`.
- **Spells, healing and curses** come from `@lifesim/mod-magic`. A spell in `spells` is data: a school, who it can be aimed at, what it costs, how hard it is and a list of `parts`, each naming an entry in `spell-effects` with an amount (`{ does: 'staunch', amount: 2 }`). Most new spells need no code; a new effect is `{ id, useful?, apply }`. `curses` say what they do to daily life and to someone in a fight, and for how many hours. A `magic-themes` entry fits the same spells to a world: how rare magic is, what it draws on, other names and colours, and spells that don't exist there. It is chosen by world kit. `spell-teachers` lists people and places that teach. The world option `magic.level` overrides how rare it is.
- **Things on the ground** are ordinary storage containers called `ground:<id>`; `groundPiles(game)` lists them with their place. Clothes keep their own places in a room and can't be put down this way.
- **What residents do** at a place comes from core-life's `living-acts` registry: `{ id, label, tags, motion, weight(ctx), absorbed? }`. `tags` are the spot or room tags it can be done at, `label` completes "Mara is ...", and `weight` is how likely it is now (0 for never). `residentDoing(game, id)` says what someone is up to. `absorbed: true` means nobody leaves it to lend a hand; `lendsAHand(game, id)` says whether someone would, for instance to carry a sofa.
- **Motions** are plain names every view knows how to act out: `working`, `cooking`, `eating-drinking`, `reading`, `lounging`, `talking`, `reaching`, `folding`, `exercise`, `running`, `stretching`, `sleeping`, `gardening`, `watering`, `fishing`. Others fall back to standing or sitting.
- **Journeys.** A travelling resident's `location` is the hidden `street` place; `tripOf(character)` gives where from, where to and when. Don't move people there yourself: change their routine and they set off in time.
- `worldPositionOf(world)` gives the player's saved spot, or null when the game has moved them since.

### Several people in one world

A world can be run for several players at once ([hosting guide](HOSTING.md)). Most code never notices: whoever is being played *is* `game.player`, with their own flags in `world.flags`, and the engine changes seats between them. Six things to know:

- **Whose flag is it?** A flag in `world.flags` belongs to the world unless you say it is a person's: `api.personal('diary', 'phone')`. Do that for anything about the player's own life, and leave out what everyone shares (weather, prices, things on the ground).
- **Systems** run once for the world. One about the player's life takes `each: 'player'` and then runs once as each player who is here. For part of a system, use `game.each(fn)` or `game.as(who, fn)`.
- **`game.people()`** is everyone except players who are away; use it rather than `world.characters` when something happens to people. `game.players()` lists who is playing now, and `isAway(world, who)` tells.
- **Homes** can be shared: ask `owns(place, who)` instead of comparing `place.owner`.
- **Reading the log**: skip what isn't the player's with `game.mine(event)`.
- **Actions** towards a character are offered for people nobody plays. `players: true` offers one towards other players too. Never decide there what the other player feels; tell them with `game.as(target.id, () => game.narrate(…))`.

`packages/bundled/test/shared-world.test.ts` plays three people through every setting and compares the world with its replay, its save and each player's copy, so a mod that breaks one of these rules usually fails there.

### Rules that keep saves and replays working

1. **Change the world only through events** (`game.emit`, or helpers like `addStats`, `setFlag`, `relate`,
   `remember`, `narrate`). `Game.replay(log)` must equal the world; test it. `narrate(text, kind, at, { tag, who })`:
   the optional `tag` says what kind of line it is (`moment`, `arrival`...) and `who` whom it is about.
2. **Check tags, not place ids,** so your mod works in every setting.
3. **Disabled options say why:** `available()` returns a reason, not `false`.
4. **Your own dice:** hash `world.seed`, the time and a salt into `Rng.fromSeed`, rather than drawing from
   `game.rng` in systems, so other mods' randomness doesn't shift.
5. **Bump your version and ship a migration** whenever saved data changes shape.
6. **UI goes in panels,** never in `apps/web`.
7. **The age guard is in the engine:** actions in the `Romance` category or marked `romantic: true` are never offered
   to or by anyone under 18. Use the `Romance` category for relationship actions that should also respect the world's Romance setting.

### Lines that fit the moment

Written lines are picked from a key's variants (`api.text(key, [...])`); give a key five or more. Two rules hold for
every pick:

- **No line twice in two days while others remain.** `game.text` and core-life's `say` skip a variant the player was
  shown in the last two game days (`game.recentLines()`, read from the log, so it is the same after a load); when
  every variant was shown, the one shown longest ago comes back. An event shows lines if its definition has
  `lines(data)` (`narrate` and `talk.line` do); give your own event `lines` if it carries text the player reads.
  `game.text` still makes one draw from the shared dice, so a pick never changes the game's luck.
- **Context.** Lines said with `say(game, key, vars, { who, at })` (talk lines, arrivals, departures, moments,
  people coming over, need warnings) also draw on `<key>.<tag>` for every context tag of that moment, counted twice:
  in the rain, `core-life.arrives.rain` joins `core-life.arrives`. Tags come from the `line-contexts` registry:
  core-life gives the part of the day (`morning` ... `night`), the place's plain tags (`cafe`, `park`) and the
  speaker's mood (`mood-low`, `mood-high`); social gives where the speaker stands with the player (`stage-friend`,
  `stage-dating`, `stage-close` for close friends and partners); the weather mod gives today's weather (`rain`
  indoors, `rain-out` in the open). Add your own with `api.registry<LineContextDef>('line-contexts').add({ id,
  tags(game, about) })`, and variants with `api.text('<key>.<tag>', [...])`. `say` uses dice of its own.
- **A setting's own lines.** A setting mod can give every line in its world a tag of its own: Harrow Bay adds
  `coast` (`mods/town/src/lines.ts`) and its own `core-life.wait.nothing.coast`, `core-life.evening.end.coast`,
  `core-life.tv.coast`, `moment.beat.cafe.work.coast` and so on, plus `work.shift.<job id>` for each of its jobs.
  Waits, evenings, the TV, eating, studying and moments all go through `say`, so they pick these up.

A character's own lines (`lines` in their voice sheet, below) replace the shared variants of a key for them.

### Stats in words (`describe`)

`api.stat({ ..., describe: (v) => 'hungry' })` gives a stat words for its value. The web app shows needs and
relationship axes as words by default ("hungry, getting worse"; "fond"), with numbers behind Settings' "Show
numbers" setting. Trends are worked out by the UI from the values it has seen (`trendOf(samples, now)`: an hour
back, a move of 3 or more); nothing is saved.

### Retelling a narration (`narrate.revise`)

A later voice can retell a line already narrated: emit `narrate.revise { seq, text }` with the `narrate` event's
`seq`, and UIs show the new text in its place (the feed does). The story mod's `story.retell { from, text }` does the
same for a line in the open scene. The narrator mod uses both, after `checkLine(raw, narrationContext(game, viewer,
passage))` (ai-dialogue) finds nothing; a mod with its own voice can do the same. Record the text in the event:
replay never calls a model.

### Stopping a wait (`interruptible`, `game.interrupt`)

An action with `interruptible: true` (or a function of the context) ends early, at the end of the tick, when
something calls `game.interrupt(reason)` while the player is doing it: core-life's "Wait until something happens"
and the usual evening. Core-life interrupts when someone you know arrives, ai-dialogue when someone comes over, the
story mod when a scene starts, the phone when a text comes in. `perform` still runs; the result carries
`interrupted`, and the `activity.set` that ends it carries `stopped`, which the feed shows ("Stopped: Mara Kovač
arrives."). Outside an interruptible activity `interrupt` does nothing, so call it freely when something happens
the player should see.

### What matters now (`urgency`)

The web app shows a short menu: up to four options under **Now**, then everything else folded into **More**, the
disabled options (with their reasons) into **Not yet**, and travel as **Go somewhere**. An action decides how much it
matters at the moment with `urgency(ctx)`, 0 to 1, asked only for enabled options: core-life's eat and cook rise as
food falls below 50, sleep with tiredness or after 22:30, the shower with hygiene; work's shift is 1 while it's on.
Return a negative number for something drastic that should never come first (`work.quit`). With nothing urgent, Now
shows the first options of the best-ranked groups and a way to wait. `buildMenu(options, order)` in the engine is
the same model the sim measures (`npm run sim` prints the median rows visible); `shortLabel` drops a person's name
from labels listed under it.

### Storylets

A situation in a few steps with choices (a life event, a want, a date) is a storylet: add it to the `storylets`
registry (the `story` mod) and start it with `startStory(game, id, { with, vars })`.

```ts
api.registry<StoryletDef>('storylets').add({
  id: 'mymod.lost-cat',
  title: 'A cat on the stairs',
  steps: {
    start: {
      text: 'A thin grey cat is crying on the stairs. Its collar says {cat}.',
      choices: [
        { id: 'feed', label: 'Feed it', available: (c) => (c.actor.inventory.groceries ?? 0) > 0 || 'You have no food.',
          choose: (c) => { c.game.give(c.actor.id, 'groceries', -1); return { text: '{cat} eats.', next: 'owner' }; } },
        { id: 'leave', label: 'Leave it be', choose: () => ({ text: 'It watches you go.' }) },
      ],
    },
    owner: { text: 'A door opens upstairs...', choices: [/* ... */] },
  },
});
```

`text`, `title` and `label` may be functions of the context (`game`, `actor`, `with`, `vars`); `{placeholders}`
come from `vars` and, with `with`, that person's name and pronouns. `choose` changes the world only through events
and helpers, and returns `{ text, tone, next, vars }`: no `next` ends the story. `available` returns true, false
(not offered) or the reason shown on the disabled choice; `minutes` is how long it takes. Step text is worked out
when the step is reached and stored in the event, so replay never runs your functions again. One story plays at a
time (others queue) and it waits while a conversation is open. The choices show in the dialog slot (modal in the web
app) and the text in the feed (tagged `story`). `picture` (a string, or a function of the context) says what a
picture of the moment shows, for a mod that draws: things and a setting, never people ("water spreading across a
bathroom floor from a burst pipe"). It is worked out at the start and kept with the story (`ActiveStory.picture`); the
scene pictures mod shows it while the story is open (T-1605). A story nobody answers for `STORY_TIMEOUT` (12 game hours: a headless
run, a player who walked away) ends with its `fallback` choice, or else its last one.

### Life events from the player's own life

The drama mod's director picks what happens when life goes quiet. It chooses from its `drama` registry (fixed events:
`{ id, valence, weight, cooldownDays, eligible, fire }`) and from `drama-situations`: situations whose roles are
filled from the world. A `SituationDef` is `{ id, valence, weight, cooldownDays, story, casts(game) }`. `casts`
returns who and what it could be about right now (`{ who?, kind?, vars?, score }`; empty when it can't happen), built
from relationships, memories and goals. `knownPeople(game)` gives the adults the player knows by name, closest
first. The cast's `score` weighs the pick, and the director plays `story` with `with: who` and the cast's `kind` and
`vars` (plus `first`, the person's first name). A choice can call `openThread(game, story, who, dice, minDays,
maxDays, vars)`: that storylet comes back as a follow-up once it is due. Use `opening(game, textId, vars)` for a
story's first text, so it avoids every opening shown in the last 14 days. Effects go through events
(`relate`, `remember`, `addStats`), and the age guard holds: casts are adults.

A mod can write life events too (T-1604): add a `DramaWriterDef` (`{ id, ready(game) }`) to drama's `drama-writers`
registry. While one is ready, a personal pick becomes a write job (`writeJob(game)`: up to four `{ situation, valence,
cast }` options, the director's own pick first). Settle it with `settleWrite(game, written | null, source, issues)`,
where `written` is `{ pick, title, text, choices: [{ label, outcome, effects }] × 2 }`. Effects come from
`EFFECT_MENU` and are checked with `effectIssues` (they are checked again when settled, and clamped when played).
`null` plays the director's written pick, and so does a job left for `WRITE_WAIT` (60) game minutes. The narrator is
the bundled writer.

Residents' own lives become scenes in the social mod (`lifescenes.ts`): a `social.bond` between two residents
(breakup, fell-out, couple) or an `agenda.change` (a want done or failed; a `home` in it makes it a move) plays as a
`social.life.<kind>` storylet. It plays when the player is there (`vars.how = 'here'`) or knows the person (name and
familiarity ≥ 15; `how = 'news'`). There is at most one a day and none with the same person within a week, adults
only. A want's `fact` is the news, and a fact with `{player}` in it is told as thanks. Call
`lifeScene(game, kind, who, how, vars)` to start one from another mod.

### Small-talk topics

Small talk (`social.chat`, and written replies in a conversation) is about something real, picked by weight from
core-life's `chat-topics` registry: social offers news the speaker knows from the last week (the listener learns it
when it comes up), the speaker's want, and the topics on their voice sheet; the weather mod offers today's weather;
work offers the listener's job. Add a source with `api.registry<ChatTopicDef>('chat-topics').add({ id, topics(game,
speaker, listener) })` returning `{ text, weight?, aboutListener?, used? }`: `text` fits "You chat with Mara about
{topic}", `aboutListener` marks "your job" so a speaker never tells you about it, and `used(game)` runs when the
topic comes up (change the world only through events there).

The player gets them too: `topicsFor(game, player, npc)` turns what the player could mention into choices in the Talk
panel, worded by the texts `talk.topic.ask`, `.theirs` (about the other person), `.news`, `.share` and `.joke`, and
answered without a model by `talk.reply.topic.good`, `.meh` and `.bad`. Add variants with `api.text`; `{topic}` is the
topic. Someone's voice-sheet topics are offered only after they have mentioned them to the player.

### Voice sheets

A setting gives each resident a voice sheet in core-life's `voices` registry (content, not saved data):
`api.registry<VoiceSheet>('voices').add({ id: 'mara', style, likes, dislikes, topics, opinions: { jonas: '...' },
samples: [...], lines: { 'talk.greet.known': [...] } })`. `id` is the character's id; `lines` are their own words
for any written key said with `say` (five or more, so they don't repeat). The AI scene card shows the
style, likes, topics and two sample lines, and an opinion of anyone present the speaker knows by name. Write
`style`, `likes`, `dislikes` and `topics` without pronouns ("last night's painting", not "what she painted"): they
are read both as "you" in a model's card and as "she" in written lines. Opinions may name only real residents.

### Making a setting

A setting is a mod tagged `setting` that registers a scenario. The scenario adds districts, places, residents and the
player through events. See `mods/town` (Harrow Bay, under 600 lines) for a small one. It:
- registers its skills and items;
- registers `backgrounds` (core-life's registry) and calls `applyBackground` after adding the residents;
- uses `pickTraits` and `appearanceDescriptor` for the player;
- may name the `views` it is made for, main one first: `views: ['side-2d', 'vn']` opens in Side and lets the player switch
  to VN and nothing else. The ids are `text`, `3d`, `2.5d`, `side-2d`, `angled-2d`, `top-down` and `vn`; a scenario in a
  JSON pack takes the same list. Leave it out to offer every view. Only `text` works fully with a screen reader, so
  include it where you can;
- may say how people and places `look` until the player chooses otherwise (see How people look);
- declares `conflicts` with other settings that define the same items.

**What a world is built from.** By default towns are modern. A setting can choose a *world kit* by setting a flag when a life
begins, before it adds its districts: `game.emit('flag.set', { key: 'worldKit', value: 'medieval' })`. The kit decides the
street plans, the country roads, whether there is traffic, and how buildings, rooms and furniture look in every view. A
district can then say where it lies and which plan it follows:

```ts
{ id: 'market-ward', name: 'Market Ward', x: 0, y: 0, tile: { cx: 0, cy: 0 }, layout: 'walled-town', description: '…' }
```

`tile` counts map tiles east and south from the middle, and works without a kit too. The medieval kit has `walled-town`,
`castle` and `village`. Rooms ask for a purpose, not an object: a `kitchen` gets a hearth there and a cooker elsewhere. Room
kinds `smithy`, `hall`, `chapel` and `stable`, and open-air places of kind `farm`, `market-square`, `yard` and `park`, have their
own furnishings. `mods/aldermere` is a complete example.

The ruined kit has `holdfast` (one street behind a wall, with a gate at each end), `ruined-town` and `ruined-outskirts`. Ground inside a
plan's `tended` rectangle is looked after: whole windows, working lamps, vegetables. Everywhere else is overgrown. Tag a place `derelict`
and its rooms are bare, dark and boarded up. A row of buildings with `houses: true` never gets a named place. `mods/wrenfield` is the
complete example.

The space kits are `station` (`promenade`, `docks` and `open-space`) and `otherworld` (`landing` and `grown-town`). A `deck` in a plan is
the only floor there is. Tag a place `built:station` and its rooms keep that look wherever it is, which is what a ship needs.

Changes to bodies are data too: `api.registry<AugmentDef>('augments')` takes a label, a price, the look settings it changes, and what it
does (`limb`, `breath`, `hourly`). Any place tagged `body-shop` offers all of them.

A ground can also say what its planet looks like. `land` sets the colour of the grass, leaves, stalks and lights, whether `shelves` or
`caps` grow where trees would, whether people build `drums` or `shells`, and which small wild creatures live there. It needs the
`otherworld` kit. `air: 'thin'` makes going outdoors hard work for anyone without help. Carrying an item tagged `air:thin` (or
`air:none` for a full suit) is enough help, and so is anything in the `air-supplies` registry. `natives` lists the species that need
none. Animals can use the bodies `lope`, `tuft` and `nib` as well as the ordinary ones, and a place of kind `pasture` gives them a
fenced field.

**Several pieces of ground.** A station and a planet are not joined, so nobody can walk from one to the other. Set the world flag `grounds`
(`GROUNDS` in core-life) before adding districts, and give each district the `ground` it is on:

```ts
game.emit('flag.set', { key: GROUNDS, value: { oriel: { id: 'oriel', name: 'Oriel', about: '…', kit: 'otherworld', air: 'open', at: { x: 1.4, y: 0.6 } } } });
```

`kit` is what its towns are built from, `sky` its colours and what hangs in it, `adrift` means there is nothing past the edge of its
districts, and `at` is where it lies on a chart. Each ground has a map of its own, and `tile` counts from its own middle. The `spacecraft` mod
crosses between them: register a `ships` entry (a place, the district it is in on the way, and its helm) and a `ports` entry for each
landing place. `mods/farlight` is the complete example. A map landmark of kind `mooring` with
`what: 'skiff'` puts a skiff for hire on a pad; whoever takes one up comes back down at the pads in their port's district.

**Drones** are items with an entry of the same id in the `drone-kinds` registry of the `drones` mod. `range` is in metres, `lasts` in seconds on a full
battery, `carries` is the largest item size it can lift, and `look` is `camera`, `carrier` or `rover`:

```ts
api.item({ id: 'survey-drone', label: 'Survey drone', price: 400, size: 'medium', tags: ['gear', 'drone', 'sold:gear'] });
api.registry<DroneKind>('drone-kinds').add({ id: 'survey-drone', label: 'Survey drone', flies: true, range: 160, lasts: 600, speed: 14, camera: true, look: 'camera' });
```

**Trees that can be cut** are the kinds in `KINDS` of the `timber` mod: `oak`, `tree`, `birch`, `pine` and `dead-tree`. What has happened to one is
in `world.flags.timber`, by where it stands, and changes only through the `timber.tree` event; an untouched tree has no entry. Tools are found by tag: `tool:axe`,
`tool:saw` and `tool:chainsaw`. An item with the tag `material:wood` works in recipes that take planks. Logs and firewood lying in a pile are
drawn stacked when the item has `shape: 'log'` or `shape: 'firewood'`. A weapon with `head: 'axe'` is drawn as one.
`tool:rope` and `tool:spikes` are what a climber looks for.

**Wild plants** are the registry `wild-plants` of the `foraging` mod. Each entry says where it is out and when, and every view draws it from its `look`:

```ts
api.registry<WildPlant>('wild-plants').add({
  id: 'sea-holly', label: 'Sea holly', seen: 'something blue and prickly',
  grows: { hill: ['summer'], moor: ['summer', 'autumn'] }, // town, meadow, wood, moor, marsh, hill
  often: 0.5, hard: 20, gives: { item: 'sea-holly', qty: 3 }, back: 12,
  look: { form: 'star', w: 0.12, h: 0.4, petals: ['#7d9cc9'], eye: '#4a6a94', n: 5 },
});
```

The forms are `daisy`, `cup`, `bell`, `spike`, `puff`, `star`, `head`, `leaf`, `cap` and `berry`; an entry with `bush: true` hangs on bushes. `hard` is the
skill it takes to be sure of it, `twin` names the poisonous plant it is taken for, and `poison` how ill that one makes you. `crop` is what its saved
seed grows into. What has been picked is in `world.flags.foraged` and changes only through the `foraging.patch` event. Herbs have the tag
`material:herb`, and `material:calming`, `material:soothing` or `material:healing` for what they do.

**Things that get broken** are in `world.flags.broken`, by where they stand, and change only through the `world.broken` event. Call
`breakThing(game, …)` from `core-life` for a roof, a car or anything standing in a street: every view then draws it broken, somebody can be asked to pay, and it is mended in time.
To have a say in what happens when nobody pays, add to the `claims` registry. The first entry whose `press` returns true has dealt with it.

```ts
api.registry<Claim>('claims').add({ id: 'my-mod.bailiffs', press: (game, who, { what, owed }) => sendBailiffs(game, who, what, owed) });
```

**Electricity** is in `@lifesim/mod-power`. A setting says what its grid is made of, and the land, the wires, the faults and the panels follow:

```ts
if (api.isLoaded('power'))
  api.registry<GridDef>('power-grids').add({
    id: 'hollow', name: 'Hollow Valley Power', districts: ['old-hollow', 'mill-end'], buried: ['old-hollow'],
    stations: [{ id: 'hollow.wind', kind: 'wind', name: 'The Ridge', mw: 12 }, { id: 'hollow.weir', kind: 'hydro', name: 'Mill Weir', mw: 8 }],
  });
```

The kinds are `wind`, `solar`, `hydro`, `coal`, `nuclear` and `reactor`; add your own to `power-stations` with a `gives(world, salt)` from 0 to 1.
`buried` districts have their cables under the street, `inside` is for a grid with nothing out of doors, and `dead` for one that no longer works,
which `power-revivals` can bring back in stages. Nothing else has to know about grids: ask `hasPower(world, place)`, `lightsWork(world, place)` or
`cutIn(world, district)` from `core-life`, which say yes to everything in a world without one. An action that can't be done without power goes in
`needs-power`. `breakLine(game, line, cause)` cuts a line; everything ends in a `power.change` or `world.mains` event. Lower-rack communications
follow `telecomEraOf(world)` (`'none'`, `'telegraph'` for `steam`/`electric`, `'cable'` for `digital`+): check `hasCable`/`cableCutIn` or
`hasTelegraph`/`telegraphCutIn` from `core-life`, cut lines with `breakCableLine`/`breakTelegraphLine`, send wire messages via `power.telegram`
(`telegramsOf`), and apply event-driven shock/fall injuries with `poleHazard(game, who, 'shock' | 'fall', metres)`.

**Water** is in `@lifesim/mod-water`, and works the same way. The works, the tower, the covers in the road, the sewers under them and the panels all follow
from one entry:

```ts
if (api.isLoaded('water'))
  api.registry<WaterDef>('water-nets').add({
    id: 'hollow', name: 'Hollow Valley Water', districts: ['old-hollow', 'mill-end'],
    from: { kind: 'river', name: 'the mill race' }, works: { name: 'the filter house', powered: 'mill-end' },
    tower: { name: 'the tower on the green', hours: 12, at: 'old-hollow' }, sewage: { name: 'the reed beds', powered: 'mill-end' },
  });
```

`powered` is the district whose electricity turns the pumps. Leave it out, and the water runs downhill by itself from a conduit house into a cistern. Leave out
`sewage` and there are no sewers. `carried` lists districts without pipes, and `by` says what people there fetch it from: `well`, `pump` or `stream`.
Put a `well` or `hand-pump` in the district's plan, so there is one to walk up to. `inside` is for water that never goes out of doors.

Anything else asks `core-life`: `dryAt(world, place)` gives the reason there is no water or null (checking building stopcocks, frozen pipes, local
`placeDry`, then district mains), `foulAt`, `backedAt` (local `placeBacked` lateral blockage or district sewer backup), `lateralBackedAt`,
`isStopcockOff`, `hotWaterAt(world, place)`, and `keptAt` say whether it must be boiled, the drains are coming up, hot water is available, or how many
litres stand in jugs. An action that needs water goes in `uses-water` as `{ id, litres, drains? }`, and is then refused, or takes from the jugs, by
itself. `breakPipe(game, 'main:mill-end', 'worn')` bursts a main; `trunk:` and `pumps:` take a net's id, `sewer:` and `foul:` a district, and
`lateral:<placeId>` / `riser:<placeId>` target a single building (`blockLateral`, `clearLateral`, `toggleStopcock`, `blockedLateralsIn`).
`mendPipes(game, ids)` puts them right. Street-mapped sewer places use `sewerMapForDistrict` and `sewerRoomForRoad` from `@lifesim/bundled`
(`lateralTag` / `parseLateralTag`, `sewerStreetOf`, `sewerFlowOf`). Everything ends in a `water.change` or `world.taps` event.

**Piped gas** lives in `@lifesim/mod-power` (`gas-nets` registry) and `@lifesim/mod-core-life` (`world.gas` event). Ask `gasEraOf(world)`,
`gasCutIn`/`gasCutAt`, `hasGas(world, place)`, `gasLeakIn`/`gasLeakAt`, `isGasShutOff`, and `gasLampLit` from `core-life` (all return healthy
defaults in worlds without a gas net). Trigger or resolve state with `breakGasMain`, `startGasLeak`, `shutOffGas`, `mendGasLines`, and
`igniteGasLeak` (respects `gas.fireRisk`). Gas works tiles append after power and water in `sitesOf(world)` so existing coordinates never shift.

**Climate & HVAC** lives in `@lifesim/mod-core-life` (`world.climate` event, `climateOf`, `climateToken`, `buildingClimateSpec`,
`indoorClimate`, `indoorTemp`, `setThermostat`, `lightFire`, `bankFire`, `sweepChimney`, `toggleSpaceHeater`, `toggleWindowAc`,
`chimneySmokeActive`, `acCondenserRunning`, plus the `coal` and `chimney-brush` items and `overheated` condition). Modular houses also support
the `chimney.flue` fitting in `@lifesim/mod-building`. Indoors, `airTemp` in `seasons.ts` delegates directly to `indoorTemp(world, placeId)`
(holding 20 °C automatically in modern buildings with working gas and power).

**Houses people build** are in `@lifesim/mod-building`. What they are made of is the registry `building-parts`:

```ts
if (api.isLoaded('building'))
  api.registry<BuildingPart>('building-parts').add({
    id: 'wall.cob', slot: 'wall', label: 'Cob', description: 'Clay and straw, two feet thick.', kits: ['medieval'],
    needs: [{ tag: 'material:daub', n: 6, label: 'loads of clay' }], hours: 7,
    weighs: 2400, bears: 12000, burns: 0.05, soaks: 0.6, keeps: 0.95, look: { style: 'timbered', c: '#d8c39a' },
  });
```

The `building-parts` registry covers structural slots (`footing`, `floor`, `post`, `beam`, `wall`, `inner`, `roof`, `stairs`, `ladder`) and optional
house-wide fittings (`gutter`, `chimney`, `wiring`, `plumbing`). `weighs` and `bears` are in kilograms and decide what stands on what (scaled per 1.5 m
piece via `pieceScale`); `spans`, on floors, beams and roofs, is how far they reach between supports. `burns`, `soaks` and `keeps` go from 0 to 1.
`needs` takes an `item` or any item with a `tag`. `house-plans` holds the ready starting drawings: `{ id, label, description, kits?, plan, parts? }`,
where `framed(plan)` / `draftFromPlan(plan)` convert the 3 m plan into 1.5 m `Frame` pieces (`Placed`).

The `building-methods` registry defines step-by-step construction methods (`{ id, label, about, kinds, of?, from, until?, pace, by?, machine?, machines?, steps }`)
gated by the world's technology age (`tech-ages` registry and `world.flags.techAge` in `@lifesim/mod-core-life`; `world.flags.buildingMethods` allows
extra method ids from other ages). Methods marked `by: 'machine'` require matching site machines (via `methodNeedsMachines`) from the
`building-machines` registry (`hand-crane`, `steam-shovel`, `steam-crane`, `digger`, `crane`, `concrete-lorry`, `builder-bot`), stored on
`House.machines` or supplied by a parked cargo vehicle carrying `machineRole` within 18 m.

Universal cargo vehicles live in the `cargo-vehicles` registry (`handcart`, `ox-cart`, `steam-wagon`, `lorry`, `hauler`, `digger`) and are stored in
`world.flags.cargo` (`cargoOf(world)`) via the `building.cargo` event. Each holds weighted items inside a `cargo:<uid>` container routed through
`storage.transfer` (enforcing slot capacity, item size, and `maxKg` weight limit), with `loadCargoFromBag`, `loadCargoFromPile`, `unloadCargoToBag`,
and `unloadCargoToSite`, plus matching `travel-modes` for Text/VN travel. Setting packs can add custom machines and cargo vehicles without requiring
`@lifesim/mod-transport`.

How strong someone is comes from `strengthOf(game, who, 'push' | 'pull' | 'lift')` (1 = an ordinary grown human) and `forceOf` (newtons). Species set
`strength` in the species registry; anything else that makes someone stronger or weaker is a `strength-factors` entry: `{ id, label, times(game, who) }`.

Finished modular houses are furnished directly in the open world by `house-furnish.ts` (`roomListOfHouse`, `furnishHouse`, `houseEntrySpot`), reading
owned pieces from `world.flags.furniture` / `world.flags.furnitureRooms` alongside era-styled room defaults, keeping doorway/stair/ladder clearances,
and registering `ActivityStation` entries with `y` for multi-storey support. Window panes can opt into translucent see-through rendering via
`PropPart.glass`, controlled by the **Building interiors** display setting (`interiorDetail`: `'high' | 'medium' | 'low'`).

A house in `world.flags.houses` (`housesOf(world)`) stores its peg position `at`, standing pieces `frame`, blueprint pieces still to build `draft`,
optional `fittings` (`{ part, done }`), and room `uses` keyed by `level:x:z`. Everything that happens to it is a `building.house` event (creating,
patching, work steps, and direct `{ put, built? }`, `{ remove }`, and `{ paint }` piece edits). Hands-on piece building uses `building.start` (`freehand`)
plus `building.hand-place`, `building.hand-step`, `building.hand-remove`, and `building.hand-paint` (backed by `placePieceByHand`, `workPieceStep`,
`removePieceByHand`, and `paintPieceByHand` in `hand.ts`, with `PAINT_SWATCHES` finishes and exact `cantPlace` / `wontStand` reasons). `building` `0.2.0` migrates `0.1.0` drawing-based
houses and `houseDrawing` flags automatically via `migrateHouses`. Once `homely(h.frame)` holds (at least one closed, covered room with a door), it
becomes an ordinary place, `house.<id>`, tagged `own-house`, with `no-wiring` and `no-pipes` for as long as those fittings are missing. Rooms are
derived from `roomsIn(h.frame)` with `at: { x, z, w, d }` in metres relative to the frame bounds. `beside` tokens for actions outdoors are
`house:<id>` and `land:…`.

**Trade skills & all building classes** extend `@lifesim/mod-building`: `trades.ts` defines `CARPENTRY`, `MASONRY`, `ELECTRICAL`, and `PLUMBING`,
`TRADE_TOOLS`, `FITTING_METHODS`, `tradeForItem`, `effectiveTradeSkill`, `fittingMethodFor`, `checkElectricalHazard`, and `checkPlumbingPressure`,
paired with `fittingStepInfoFor`, `workFittingStep`, `repairTradeFault`, and `inspectBuilding` in `hand.ts` (actions `building.work-fitting`,
`building.repair-trade`, `building.inspect`). `classes.ts` defines `BUILDING_CLASSES` (`house`, `mansion`, `castle`, `factory`, `skyscraper`,
`power-plant`, `waterworks`, `sewage-works`), `classCaps`, `classesFor`, `BUILDING_BLUEPRINTS`, and `readyBlueprints`. Structural limits pass
through `cantPlace(..., limits)` / `wontStand(..., limits)`; completed utility buildings wire themselves into `world.flags.power` (`built:<id>`,
excluded from wilderness `sitesOf`) or `world.flags.water` via `wireUtilityBuilding` in `work.ts`.

**Lamps lit by hand** are `lamp-rounds` in `@lifesim/mod-work`: `{ id, lamps, job?, by }`, where `id` is the district and `lamps` is how many it has at
most, 0 for none. With a `job`, the street is dark whenever the player who holds it doesn't do the round. `posts` on a job says how many can have it.
An item tagged `tool:flame` lights a lamp.

**Things with a battery** are `rechargeables` in `core-life`: `{ id, label, hours, runs? }`, where `id` is the item, `hours` is how long it takes to fill
and `runs` how many minutes it works. `workingTool(game, who, tag)` finds the best tool that runs now, and `useCharge` takes the minutes off. Tag an
item `charger` or `power-bank` to join in. Actions listed under **Phone** need a phone with battery and signal; add others to `needs-phone`.

For **real orbits**, say how each ground with a port moves. Without it, that choice falls back to a cruise.

```ts
const SUN: Star = { name: 'Tallow', mass: 0.12, color: '#ffb27a' }; // in solar masses
oriel: { …, orbit: { around: SUN, far: 7_400_000, turn: 0.1 }, size: 5600, pull: 0.82, seen: { color: '#8f6fa6' } },
station: { …, orbit: { around: 'oriel', far: 21_560 } },
```

`far` is in kilometres from middle to middle, `turn` is where on its way round it starts (0 to 1), `size` is the planet's radius in
kilometres, and `seen` is what it looks like from a ship's window and on the Star Chart. A small, dim star keeps its planets close, so that
flights take days; round a star like ours they would take months. Where there is air to brake in, landing is nearly free.

What can be wrong with a ship's hull is the `hull-faults` registry: `{ id, label, happens, mended, fuel }`, where `fuel` is how much more a flight
takes (0.1 is a tenth). An item that lets somebody breathe where there is no air is an `air-supplies` entry, and `suit-looks` says how they look
in it from head to foot, in the terms of `wardrobes` (see "Clothes of another age"): `{ id, suit }`, with the item's id. A suit can also have
`gloves`, a `pack` on the back, and a `head` of kind `bubble`.

`conflicts` can also name mods that make no sense in your world, such as `phone`. The title screen turns them off with your
setting and back on when the player leaves it.

A pack can be a setting too. Give it districts, places and at least one scenario, and say `"world": true`: it gets a card on the title
screen, and picking it switches the other worlds off. Say `"world": false` for a scenario that only adds a start to another world.
`"worldKit"` is what its towns and rooms are built from: `"medieval"`, `"sci-fi"` or `"ruined"`, or leave it out for a modern city. A district can
name its plan with `"layout"`: `"walled-town"`, `"castle"` or `"village"` in a medieval world, `"holdfast"`, `"ruined-town"` or
`"ruined-outskirts"` in a ruined one. `"conflicts"` lists modules the world has no
place for, such as `["transport", "firearms"]`.

### World Atlas (`regions` & `region-routes`)

`core-life` provides a setting-free geography hierarchy (`Planet/Ground → Country/Polity → Region/Settlement → District → Place → Room`) without renaming any existing `District.id` or `Place.id`:

- Registries: `'regions'` (`RegionNode`) and `'region-routes'` (`RegionRoute`), re-exported through `@lifesim/bundled`.
- Helpers: `buildDefaultAtlas(world, opts?)`, `resolveAtlas(worldOrGame)`, `regionChainForDistrict(worldOrGame, districtId)`, `routesFromRegion(worldOrGame, regionId, opts?)`, `macroStateOf(worldOrGame, regionId)`, `stepWorldAtlas(game)`, and `updateRegionMacro(game, regionId, patch)`.
- Deterministic macro ticks: `core-life.world-atlas-tick` runs daily (and on demand via `stepWorldAtlas`) using `diceFor` / FNV-1a hashing (never `game.rng`) and emits `world.region.tick` / `world.region.update` (`noise: true` so `Game.compact()` folds old snapshots cleanly).
- JSON packs (`lifesim-pack`): accept optional `regions` and `regionRoutes` arrays (validated by `packToMod` and `checkPack`); packs that omit them auto-derive cleanly via `buildDefaultAtlas`. `compileUniversePack` emits both arrays automatically.

### Unified Action Verbs (`world-verbs`)

`core-life` defines the `'world-verbs'` registry (`WorldVerbDef`) to unify actions across 2D Side, 2.5D, 3D, Text, and VN under three play modes: `'hands-on'`, `'queued'`, and `'managed'`.

- Query helper: `worldVerbsFor(game, targetKind?, opts?)` accepts a play-mode shorthand or `{ mode, playMode, category, era, includeShims }` and filters automatically by the resolved `WorldProfile` era family (`{ era: 'all' }` bypasses era filtering).
- Backward-compatible shims: automatically derives baseline verbs from `CANONICAL_ACTION_CATEGORIES`, all `[E]` interactable kinds (`WORLD_INTERACTABLE_KINDS`), and built-in/mod-registered `living-acts` without duplicating definitions. Explicit `'world-verbs'` registry entries override derived shims with the same `id`.

### Sparse Terrain Deltas & Underground Layers (`world.terrain.edit`)

`core-life` keeps procedural `landPatch()` as zero-cost base terrain and stores local `2 m × 2 m` excavations, raised grades, paving, and multi-layer underground tunnels (`layer = -1 .. -3`, `3 m` vertical spacing) in the optional `world.flags.terrainDeltas` map:

- Permanent event: `world.terrain.edit` (`{ cx, cy, gx, gz, layer, op: 'dig' | 'fill' | 'grade' | 'shore' | 'pave', material, depthMm, actorId }`, **not** `noise: true`). Restoring a surface cell back to `depthMm: 0` without paving/shoring prunes it cleanly (and prunes empty chunk maps).
- Geological strata: `strataAt(world, cx, cy, gx, gz, depthM)` and `strataProfileAt(...)` deterministically derive `topsoil → clay/sand/gravel → limestone/bedrock → iron-ore/coal-seam/crystal-seam` via FNV-1a hashing (never mutating `game.rng`).
- Helpers: `worldToTerrainCell`, `terrainCellToWorld`, `terrainSurfaceOffsetAt`, `undergroundFloorAt`, `shoringStatusAt`, `recommendedShoringForWorld`, `applyTerrainEdit`, `digTerrainAt`, `fillTerrainAt`, `gradeTerrainAt`, `shoreTerrainAt`, `paveTerrainAt`.
- Action contract: registers 5 explicit `WorldVerb`s (`terrain.dig`, `terrain.fill`, `terrain.grade`, `terrain.shore`, `terrain.pave`) supporting `'hands-on'`, `'queued'`, and `'managed'`.

### Materials, Breakability, Salvage & World Edit Policy (`materials`, `world.structure.damage`, `world.mp-policy`)

`core-life` unifies physical material properties, structural durability, salvage drops, utility fault cascades, town repair crews, and multiplayer/sandbox edit permissions:

- **`materials` registry:** Setting-free canonical definitions (`densityKgM3`, `hardness`, `maxIntegrity`, `flammability`, `conductivity`, `salvageYields`, optional `strataDepthRange`/`eraTags`) covering `topsoil`, `clay`, `sand`, `gravel`, `stone`, `limestone`, `brick`, `concrete`, `asphalt`, `wood`, `hardwood`, `steel`, `iron`, `copper`, `glass`, `fabric`, `plastic`, and `crystal`, with fallback `salvage.*` items when optional mods are unloaded. Helpers: `materialsOf`, `materialOf`, `inferMaterialForKind`, `resolveSalvageDrops`.
- **Structural damage & repair events:** Permanent events `world.structure.damage` and `world.structure.repair` (**not** `noise: true`) stored sparsely under `world.flags.structureDamage` (deleted when empty). Breaking a structure drops resolved salvage, bridges to `world.broken` for rendering/debt, cascades utility faults (`power`, `water`, `gas`, `cable`, `telegraph`), and dispatches automated town repair crews (`core-life.repair-crews`, 6 h for utilities / 12 h for public props). Registers `WorldVerb`s `structure.break`, `structure.salvage`, and `structure.repair`.
- **World edit policy (`world.mp-policy`):** Permanent event persisting `{ mode: 'law-plot' | 'coop-shared' | 'free-edit', coOwners? }` under `world.flags.mpPolicy` (deleted when reset to default). `canEditWorldTarget(game, actorId, target)` enforces accidental-hit double-press guards and fines on protected property/utilities unless bypassed by wild/owned/co-owned plots, `coop-shared`, `free-edit`, or `sandboxRules.freeEdit`.
- **Realistic repair prerequisites & help service:** `repairRequirementsFor(game, rec, actorId)` checks required tools (`tool:fixing` / `tool:hammer` / `tool:sewing`), `skill.making`, and repair materials; `repairStructure(..., { checkRequirements: true })` enforces them and consumes materials (`+2` Making XP), while `callRepairService(game, targetId)` lets players pay a technician to repair damaged props/utilities when lacking gear or skill.

### Unified Process Graph, Modular Workstations & Era Logistics (`processes`, `workstations`, `economy.realism`)

`core-life` unifies the `extract → transport → refine → fabricate → consume → reclaim` supply graph and era-scaled logistics:

- **`processes` registry & `economy.realism` option:** Defines typed multi-input/multi-output recipes (`inputs`, `outputs`, `byproducts`, `workstationTag`, `requiredTools`, `requiredSkill`, `utilities`) plus automatic non-duplicating legacy shims from `crafting-recipes` and `salvage`. `economy.realism` (`'cozy' | 'living' | 'hardcore'`, default `'living'`, anytime) toggles utility/skill strictness while preserving exact stock conservation.
- **`workstations` registry & modular plants:** `installWorkstation`, `queuePlantProcess`, `transferPlantStock`, `dispatchPlantFreight`, and deterministic `tickPlantProduction` store sparse state under `world.flags.plants` / `world.flags.logistics` (zero bytes on untouched saves) and share the same batch logic across active-bubble and macro ticks. `logisticsForWorld(world, districtId)` scales automatically from `hand-basket` → `cart-wagon` → `lorry-rail` → `pipe-conveyor-bot`.

### Unified Structures & Working `Deck` Vehicles (`structures`, `deck-vehicles`, `world.deck.hitch`)

`core-life` unifies buildings and vehicles/machines without renaming legacy mod registries:

- **Unified structures:** `structuresOf(game, opts?)`, `structureById`, `damageUnifiedStructure`, and `repairUnifiedStructure` present town `Place`/`BuildingBlueprint` buildings, player-built `House`s, and modular plants on one shared record with integrity %, power/water/gas/HVAC status, active hazards, and workstation counts.
- **`deck-vehicles` registry & trailer hitching:** Consolidates `vehicles`, `cargo-vehicles`, `building-machines`, `boats`, and `aircraft` via automatic non-duplicating legacy shims. Adds working attachments (`excavator-bucket`, `crane-jib`, `concrete-mixer`, `logging-grapple`, `mining-cart`, `builder-arm`, `tow-hitch`, `cargo-bed`), `operateDeckMachine`, `combinedCargoCapacity`, and permanent `world.deck.hitch` events (`hitchDeckTrailer` / `unhitchDeckTrailer`, pruned when empty).

### Composable Modular Jobs (`job-roles`), Living NPC Workforce & Inter-City Travel

- **`job-roles` registry & shared runner:** `CORE_JOB_ROLES` defines 8 setting-free modular vocations assembled from `WorldVerb` task blocks (`shift | freelance | owner` and `hands-on | queued | managed`). Automatic non-duplicating shims adapt legacy `jobs` (`mods/work`), `businesses` (`mods/industry`), and active construction `houses` (`mods/building`) without renaming legacy contracts.
- **Living NPC workforce & Role Composer:** `assignJobRole`, `unassignJobRole`, `runJobRoleShift`, `createCustomJobRole`, `deleteCustomJobRole`, and `exportJobRolePack` support both solo players and hired adult NPCs (`stepLivingWorkforce` emits zero events when no NPCs are assigned and uses `diceFor` for zero `game.rng` drift). Data packs (`lifesim-pack`) accept optional `jobRoles` validated by `packToMod` and `check-pack.ts`, and `compileUniversePack` emits era-matched roles.
- **Inter-city travel & relocation (`world-atlas`):** `atlasTravelStateOf`, `currentRegionOf`, `estimateRouteTrip`, and `travelBetweenRegions` move actors across playable settlements (`move`) or log deterministic regional excursions and trade ripples for off-screen neighbors. Persistent travel/relocation state lives on `world.flags.worldAtlasTravel` (`world.region.travel`) so `noise: true` macro ticks and `Game.compact()` never clobber it.

### Live In-World Interactions (`live-interactions`, `interaction.mode`) & Concrete Slabs

- **`live-interactions` state machine:** Replayable events `world.interact.session`, `world.interact.step`, and `world.interact.cancel` store active station sessions sparsely under `world.flags.liveInteractions` (pruned back to zero bytes when finished or cancelled). `interaction.mode` (`'live' | 'classic' | 'quick'`, default `'live'`) lets spatial views (`2D Side`, `2.5D`, `3D`) play animated, interruptible in-world interactions via `LiveInteractionHud` while keeping `Classic Panel` minigames available on demand.
- **Procedural pose clips, WebAudio foley & concrete terrain:** `poseForLiveClip` (`acting.ts`), `computeLiveFocusTarget` (`live-focus-camera.ts`), `atmosphereAudio.playFoley` + `foleyCaption` (zero binary assets, muted by default), and `createStationVfxBurst` (`atmosphere-particles.ts`) power in-world stations across views. `terrain-deltas.ts` now supports `'concrete'` slabs used by `deck.concrete-lorry`.

### Hero Live Kitchen & Food Loop (`kitchen-live`)

- **`kitchen-live` state machine & era adaptation:** Replayable `world.kitchen.state` / `world.kitchen.clear` events store sparse state under `world.flags.kitchenLive` (pruned when idle or after eating). `kitchenEraLabelsOf(world)` adapts cold storage, prep, stove, sink, and plate labels across modern, medieval, primitive, industrial, arcane, and sci-fi packs.
- **Guided + improvised loop & NPC parity:** `fridgeShelvesOf`, `selectKitchenRecipeGuide`, `setKitchenPortions` (`1 | 2 | 4`), `toggleFridgePick`, `buildImprovisedRecipe`, `startKitchenPrep`, `stepKitchenPrep`, `startKitchenStove`, `stepKitchenStove` (with `Cozy`/`Living` heat forgiveness), `plateKitchenMeal` (spice/doneness quality tiers: `spiced-feast`, `tasty`, `bland`, `burnt`, `raw`), `carryPlateToTable`, `takePlatedBite` (deterministic raw food illness check via `diceFor`), `sharePlatedMeal` (feeds present NPCs + stores leftovers), `eatPlatedMeal`, and deterministic `npcCookKitchenStep` drive the in-world `LiveKitchenOverlay` across `2D Side`, `2.5D`, and `3D`.

### Universal In-World Tabletop & Card Games (`tabletop-live`)

- **`tabletop-live` state machine:** Replayable events `world.tabletop.session`, `world.tabletop.seat`, `world.tabletop.move`, and `world.tabletop.end` store active seated tabletop sessions sparsely under `world.flags.tabletopLive` (pruned back to zero bytes when all actors stand up). `availableTabletopGamesOf(game)` exposes built-in **Chess**, **Checkers**, **Poker (Hold’em)**, and **Solitaire** alongside any custom JSON `board-rules` packs (duck-typed with zero cross-mod imports).
- **Live overlay, seating, MP hooks & banter:** `startTabletopSession` (enforces `ADULT_AGE = 18` and syncs `startLiveInteraction` with `'move-piece'` / `'deal-card'` clips), `joinTabletopSeat`, `recordTabletopMove` (deterministic banter via `diceFor` with zero `game.rng` mutation), and `leaveTabletopSession` power `LiveTabletopOverlay` across `2D Side`, `2.5D`, and `3D` while floating banter renders over seated heads in `SpeechBubbles`. `mods/activities` exports `startSolitaire`, `closeSolitaire`, and `clearActiveTabletopGame` for seamless in-table game switching.

### First-Person Station POV, Direct 3D/2D Clicking, PvP Fairness & Card Privacy (`Slice 9b`)

- **Shared Spine First-Person POV & options:** Anytime world options `interaction.autoFpv` (`boolean`), `interaction.cardPrivacy` (`'off' | 'streamer-blur' | 'hold-peek'`), and `interaction.cardCensorStyle` (`'classic-back' | 'pixel-blur' | 'frosted-bar' | 'custom-pack'`) plus replayable event `world.interact.pov` (`setLiveInteractionPov`) toggle First-Person station POV (`[V]` shortcut). 3D station FPV calls `setHeadVisible(false)` so only the head hides while actual arms, hands, and sleeves remain visible.
- **Direct raycast & right-side mini-dock:** `LiveStation3DProps` (`apps/web/src/lib/world/live-station-raycast.ts`) builds pickable 3D board squares, piece tokens, card-peek fans, and kitchen props ONLY while a station session is active (**0 idle triangles**), while `compute2DStationHotspots` powers direct 2D canvas clicks alongside the sleek collapsible right-side mini-dock (`LiveTabletopOverlay` / `LiveKitchenOverlay`).
- **PvP fairness & server-side card privacy:** `mp-policy.ts` adds `MpTabletopPolicy` (`disablePvpAutoplay`, `disablePvpHints`, `allowPveAssist`, `turnClockSec`, `timeoutPolicy`, `allowCashStakes`, `spectatorsSeeHoleCards`, `defaultCardCensorStyle`), pruned back to zero bytes when at defaults. `mods/activities` gates `autoplay`, `hint`, and cash stakes automatically. `apps/world-server/world-room.mjs` exports `sanitizeTableForPeer` to strip opponent hole cards per viewer (never leaking faces over the wire), and `apps/relay/server.mjs` accepts/returns optional sanitized `rules` on `/rooms` and `/rooms/:id/view`.
- **Illustrated 2D First-Person Station View (`Slice 9c`):** `apps/web/src/lib/world/live-fpv-2d.ts` (`resolveFpv2DTheme`, `resolveFpv2DHandPalette`) and `LiveFirstPerson2D.svelte` turn `[V] 1st Person` in `2D Side`/`2D Top` into a full-stage illustrated tabletop/kitchen POV (opponent facing you with speech bubbles, angled clickable boards, fanned cards with Hold-to-Peek censoring, glowing open fridge/chopping board/skillet/plate, and skin/sleeve-matched 2D foreground hands) while automatically hiding the side-dock.

### Live Home Living, Grooming, Wardrobe, Laundry & Chores (`home-live`, `Slice 10`)

- **`home-live` state machine:** Replayable events `home.live.update`, `home.live.clear`, `home.clutter.set`, and `home.outfit.fallback` store sparse state under `world.flags.homeLive` (pruned back to zero bytes when idle) and daily room clutter under `world.flags.roomClutter` (older days pruned automatically on write). `homeEraLabelsOf(world)` adapts bed/alarm/mirror/shower/bath/wardrobe/laundry/tidy/couch labels across modern, medieval, primitive, industrial, arcane, and sci-fi packs; `homeSpeciesFitOf(game, actorId, domain)` reports ergonomic clearances for quadruped, serpentine, arachnid, aquatic, winged, tall, petite, and standard occupants.
- **In-world stations & NPC loops:** `ActivityStationKind` adds `'wardrobe'`, `'laundry'`, `'couch'`, and `'tidy'` routed to `LiveHomeOverlay.svelte`, zero-idle-triangle 3D props (`LiveStation3DProps`), and 2D hotspots (`compute2DStationHotspots`). `mods/core-life/src/living.ts` adds `wardrobe`, `tidy`, and `shower` living acts so household NPCs share the same home rhythm.

### Live Work, Crafting, Café, Desk & Gym Stations (`work-live`, `Slice 11`)

- **`work-live` state machine & `world-verbs`:** Replayable events `work.live.update` and `work.live.clear` store sparse active sessions under `world.flags.workLive` (pruned back to zero bytes when idle). Registers 4 `WorldVerbDef` entries (`station.craft-live`, `station.barista-serve`, `station.desk-work`, `station.train-live`) supporting `'hands-on' | 'queued' | 'managed'` play modes wired directly into `workstations`, `processes`, and `job-roles` (`runJobRoleShift`).
- **In-world stations & UI:** `ActivityStationKind` adds `'workstation'` and `'cafe-bar'` (preserving `'shop'` on `cafe-counter` and `shop-counter`, while adding `barista-bar` and `clerk-till` to `SERVED` so derelict venues strip them). `LiveWorkOverlay.svelte`, `LiveStation3DProps`, and `compute2DStationHotspots` expose live controls with zero idle 3D triangles.

### Testing

`npm test` runs vitest over `packages/*/test`, `mods/*/test` and `templates/*/test`. A good mod test:
- builds a real world (`loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'my-mod'])`);
- plays the feature through `options()` and `perform()`;
- checks the replay.

`npm run sim -- 30 1` plays a month with a bot and checks for runtime problems.

## Workspace panels and presets

The [picnic pack](../examples/packs/picnic.json) is a working shared activity. Import it under Mods on the title screen, start at Bean & Bloom, and search All actions… for “picnic”. Pick a companion to spend €2 and ten minutes. During Talk the same choice uses the speaker directly. The scene feed and the companion’s memory record the outing.

A Social pack action can include a `shared` object. Its `places` array matches any of the venue’s tags. The optional `companions` array limits the action to those resident IDs. Everyone present and available is eligible when the array is empty. `price` is a nonnegative cost in euros and defaults to zero. `icon` is the artwork fallback. Give the action a stable namespaced ID, a short label, a duration in whole minutes and an outcome using the ordinary character placeholders. The engine rechecks presence, venue and funds at commitment, reserves the companion, and records the payment once. Removing a pack removes its controls. Turn it off on the title screen to try a new life without it.

Code mods can call `registerSharedActivity(api, kind, describe, def)` from `@lifesim/mod-ai-dialogue`. Register a namespaced kind. Return the label, icon, optional illustration and displayed price from `describe(game, option)`. The action definition owns eligibility, variants, time and consequences. The helper registers matching scene and Talk keys and contributes to `SLOTS.activities`. Custom slot panels can render grouped `activities` blocks directly, using the current engine option key per companion. In Talk, `ctx.subject` is the speaker.

A JSON pack can include a version 1 `layout` with `panels` and `presets` arrays. Each panel declares an ID, label and text. It renders through the workspace UI slot. A code mod can register richer blocks with `api.panel` in `SLOTS.workspace` and add a version 1 preset to the `layout-presets` registry.

A preset may suggest `"activities": "scene"` or `"dock"`. Layout stores an explicit placement independently at each screen width class. It wins over preset suggestions. Restore defaults clears the override. A preset has an ID, a label and an ordered array of panel placements. Core panel IDs are `life.scene`, `life.people` and `life.stats`. Give your panel and preset IDs the pack ID as a prefix. Placements accept `open`, `floating`, `x`, `y`, `width` and `height`. Coordinates and sizes use percentages of the play area. Width and height range from 18 to 100. On narrow screens panels use the preset order. Installing a pack makes its preset available in Layout. Players choose it explicitly. See `examples/packs/reading-desk.json` for a working example.

Try the [Travel notes pack](../examples/packs/travel-notes.json) in a clean profile. From the title, open Mods and import the JSON file. Start a life and choose **Layout → Preset → Travel reading desk**. Open **Arrange panels**, select **Travel notebook** and choose **Earlier → Apply**. Continue the life after a reload to see the notebook first. Disable the pack from Mods before starting a life and its panel disappears. Re-enable it and start again to restore the panel in the chosen position. To rename your panel, edit its `label` and keep the panel and preset IDs stable across releases. **Restore defaults → Apply** returns the current device layout to its starting arrangement. Desktop and phone keep separate choices.

Places optionally specify `viewpoint` as `interior`, `exterior` or `mixed`. An interior uses a room view on arrival. Mixed places can show a threshold or a combined view.

### Solo practice and skill gains

The **Games** actions **Practice checkers solo** and **Practice chess solo** are available at home and at an open café or library. Checkers takes five in-world minutes and chess takes fifteen. Both are free. The computer plays black using the offline board rules. **Show a hint** suggests a legal move for the current position, including the next jump in a chain. Lives resume with the same position, hint and progress after saving.

Built-in tables award the life’s player one point in `skill.checkers` or `skill.chess` after three completed turns by red or white, or when a played game ends in a win, loss or draw. Each further set of three turns can earn another point, up to 100 practice points per skill. Assisted turns earn half credit. In a mixed set, the award uses the proportion of manual and assisted turns. Ending practice early preserves points already earned. The board shows the exact total and the Skills list shows the level. Same-device and guest play use the host life’s skill. Embedded story boards, quick social games and installed board definitions have their own rewards.

### Café checkers

The resident table composer saves up to twelve exchanges with the match. A pending reply uses the position at the time of the message. Voice sheets can add offline replies for `table.chat.hello`, `table.chat.day`, `table.chat.interest`, `table.chat.thanks` and `table.chat.listen`. Start a `table.chat.hint` or `table.chat.move` line with `{Fact}.` to give the verified legal suggestion or move detail first. A short personal reaction can follow.

A voice sheet can also define `tableThreads`. Each entry has a `mentions` array of words or phrases, plus a `followUp` and a `share`. Both choices contain the player’s `said` text and the resident’s offline `answer`. The table matches cues against the delivered resident line, including a validated AI line. Put specific cues before broader ones. For an example, see Mara’s painting conversation in `mods/city/src/data.ts`.

Resident voice sheets can supply `table.*` lines for board games. Opening keys are `table.new`, `table.curious`, `table.regular` and `table.study`. Use `table.answer` and `table.explain` for move questions, `table.chain` for a forced continuation, and `table.rematch` for a remembered move. Insert `{fact}` or sentence-initial `{Fact}` to quote the game’s verified detail. For an emotional reaction to a move, write a line without either placeholder. For example, `table.your-combination` reacts to the player finishing multiple jumps, and `table.my-combination` reacts to the resident doing it. `table.turn` supplies a general reaction when a specific move has no authored entry.

The action bar builds shortcuts from the local action tree, pins and urgency. Set an action’s optional `menuGroup` to place it one level below its category. Set `searchOnly` on an alternate entry point that should remain searchable and pinnable. Shared activities can supply `menuCategory` and `menuGroup` to appear alongside their solo equivalents. Existing shared activities without a category appear under **Together**. A panel in `SLOTS.actionCategory` uses its title as the category name. Return text or action blocks for contextual help, an optional `shortcutLabel` for the bar, or an optional `sceneLink` to open the same category from the scene. Return `null` wherever the contribution does not apply.

The Table games mod supplies American checkers. At Bean & Bloom, select Play checkers and choose a resident. The invitation shows the quick game and the full board. Either takes five in-world minutes and costs no money. The match saves after each move. Choose a red piece and then a highlighted destination using touch, mouse or Tab and Enter. When a jump is available it must be taken, including additional jumps with the same piece. Reaching the far row crowns a checker and ends its turn. Kings move and jump diagonally in either direction. A player without a legal move loses. Eighty consecutive king moves without a capture end in a draw. Forfeiting ends the reservation without awarding fun or social gains. Talk to the same resident at the café again to hear their response.

### Make a board pack

Copy `templates/activity/pack.json` into an empty folder. Give the pack a unique lowercase `id`; each board's id must start with that id and a dot. In a board with `apiVersion: 1`, use `display: "board"` and declare two seat names, two piece marks, venue tags, minutes and the four result lines. `{name}` in a result line refers to the selected resident. Keep source, creator, license and credit for your marks, lines and other assets in the file.

For a placement game set `rules: "line"` and `input: "place"`. Choose a square board from 2 to 8 cells on a side and a `run` from 2 to the board size. A horizontal, vertical or diagonal line of that length wins. A full board draws. For a checker set use `rules: "american-checkers"`, `size: 8` and `input: "move"`. Changing its marks and dialogue leaves the original rules available to other packs. Increment the board version when the legal inputs or results change. Saved matches request their original definition and version.

Run `npm run pack:check -- your-pack.json`. On the title screen open **Mods**, import the file and choose **Edit, preview or export pack**. **Preview two local seats** uses the checked rules and advances no life clock. Edit the JSON and restart the preview to try a different win condition. **Install edited pack** uses it for a new life. **Export pack** downloads the JSON for another profile.

To play the included example, import `examples/packs/library-lines.json`, start a life and visit Old Town Library during opening hours when a resident is present. In **All actions** search for **Library Lines**, choose a companion and place a mark. Finishing or forfeiting settles the match in the host's life. Turn off the imported board pack on the title screen and reopen a saved match to see its required version. Reinstall and enable that version to resume, or choose **Return to your day** to end the suspended match. Resolved history uses recorded events.

### Storylet scene packs

A pack can include `scenes` alongside its boards. Each scene has a pack-prefixed id, a version, a title, venue tags and a list of frames. The first frame opens from the venue’s action menu. Every frame has an id and a caption. Embed an optional PNG, JPEG or WebP illustration, WAV, MPEG or Ogg audio, or MP4 or WebM video as a base64 data URL. Include creator, source, license and credit in the pack. Each media field is limited to two million characters.

A frame can name a `next` frame, offer explicit `choices`, start a `puzzle`, or end the scene. A choice has a label, a destination and optional hotspot coordinates as percentages from the left and top. Its button works with pictures hidden. A puzzle names a board in the same pack and supplies win, loss, draw and forfeit destinations. Ending rewards add at most five fun, once per scene per life. Reopening an outstanding choice restores the recorded step. Skip follows presentation until a choice, puzzle or ending. Reduced motion waits for the player to advance.

Import `examples/packs/harbour-arrival.json` and select Harbour Arrival at home or on a quay. For `examples/packs/postcard.json`, start at Bean & Bloom and search All actions for The Café Postcard.

### Chess and piece sets

At a café or library, choose **Play chess** and a resident for an offline game, or open **Games → Chess → Practice chess solo** and choose **Black seat → Same device** on the board to pass it between players. Chess is free and takes two in-world minutes to start and two per round. White moves first. Select a square and a destination. For a promotion, choose queen, rook, bishop or knight. The move history, side to move, castling rights, en passant square, quiet-move count and repetition counts survive saving.

Checkmate wins. Stalemate and insufficient mating material draw automatically. The player to move can claim a draw on the third occurrence of a position with the same legal rights, or after fifty moves by each side without a capture or pawn move. An eligible declared next move also offers a claim. Five occurrences or seventy-five moves per side draw automatically, with checkmate taking precedence. Resigning ends the match and returns you to the scene. In same-device play the moving seat resigns. With a resident opponent the human plays white. A pending resident or computer turn resumes when the board is reopened.

Import `examples/packs/harbour-set.json` under Mods, continue a saved chess game, then choose **Use Harbour pieces**. Switch back with **Use classic pieces**. A cosmetic-only pack can join an existing life. A set has a pack-prefixed id, a title and a short mark for each of K, Q, R, B, N, P and their lowercase counterparts. Piece names and square labels stay available with either set.

### Private guest seats

At a checkers or chess table, choose **Same device** for pass-and-play or **Computer** for automatic replies. To play on two devices, open **Invite guest…**, choose **Create private invitation**, copy **Guest invitation**, and give that link to your friend. Your friend opens it in a browser with access to the private relay and takes black. Use **Watch only** for a spectator. The first successful join consumes the invitation. The same guest browser keeps its seat when reopened. The **Disconnect seat** button leaves the position intact.

Keep the host life open. If the host disconnects, the guest sees the last position and can resume once the host reopens that life. The host can close a room and take back the seat. A relay restart or six hours without the host expires a room. Create a fresh invitation for a new guest. Multiplayer is available to the two built-in board rules at version 1. The guest page receives board symbols, legal moves, turn, move number and match result. It has no LifeSim save access and does not install content.

To operate a private relay, run `ROOM_HOST_ORIGIN=<host-game-origin> ROOM_PORT=5205 node apps/relay/server.mjs` and proxy the loopback listener through private HTTPS. Set the host build's `lifesim-match-relay` meta value to that HTTPS origin or enter it under **Invite guest…**. The match origin serves its own guest page. Owner phone pairing remains separate.
## Make a custom activity from a fresh checkout

Use the board or story pack editor for ordinary games and scenes. For a mechanic that needs its own logic, LifeSim accepts a local program written for code-extension API 1. Workshop Counter is the smallest complete example. The Harbour Radio example adds a second operator and alternating controls. Both programs and their text are original work by the LifeSim contributors under MIT.

1. With Node 22.6 or newer, copy `templates/extension/extension.json` into an empty project directory as `my-counter.json`. Choose a new `ext-` id, name, author, license, and three-part version. Keep a copy of each released version for saved games.
2. Edit the input labels, the initial registers and their labels, the success message, and the program. In Workshop Counter, change the comparison constant from 2 to 3 to require three turns. Select venue tags such as `cafe`. Share the controls locally by passing the keyboard when the displayed operator changes.
3. From the checkout, run `node --experimental-strip-types scripts/check-extension.mjs /path/to/my-counter.json 0,0,0,1`. The checker prints the saved registers and outcome. Run a shorter sequence to see an unfinished game. It requires no package installation. Edit and repeat until both results match your design.
4. Open LifeSim in a clean browser profile. From the title choose **Mods → Install a code extension → Extension file**. Review the author, license and permissions, then choose **Install and enable this extension**. Start at Bean & Bloom, find the new action under **All actions** if needed and try it with the keyboard. Close and continue between two inputs to check the readout and next operator.
5. Share the JSON file itself. The receiving player repeats the review in their own profile. Use **Remove extension** in Mods to uninstall. A saved session with a missing or different version offers a return to the world. The guest-seat client accepts checkers and chess moves only. It has no extension installer.

### Program and save format

The file declares `format: "lifesim-extension"`, `apiVersion: 1`, permissions `match-state` and `bounded-outcome`, and 1–12 labelled inputs. The UI renders each register as text, using its optional `values` list for named values. Inputs are keyboard-focusable buttons. Execution starts at instruction 0 with an empty stack on every input. Positions, register indices, input indices and outcome indices start at zero.

| Instruction | Effect |
| --- | --- |
| `["input"]`, `["const", n]`, `["load", r]` | Push the chosen input, a signed 16-bit literal, or register r. |
| `["store", r]` | Pop into register r. |
| `["add"]`, `["sub"]`, `["mul"]`, `["mod"]` | Pop b then a and push a + b, a − b, a × b, or the signed remainder of a divided by b. Arithmetic uses signed 32-bit integers. |
| `["eq"]`, `["lt"]` | Pop b then a and push 1 if a equals b or a is less than b, respectively, and 0 otherwise. |
| `["jump", pc]`, `["jz", pc]` | Jump to pc unconditionally, or pop a value and jump only if it is zero. |
| `["halt"]`, `["finish", i]` | Save register changes and wait for another input, or settle declared outcome i. |

Each file may use 64 KiB, 16 registers, 32 stack entries, 256 program instructions, eight outcomes, 512 instructions per input and 512 accepted inputs per session. Each outcome can add 0–5 fun once. LifeSim also grants 0.04 Intelligence for completing an activity after three or more inputs when that stat is installed. Programs get their own registers and the current input only. They have no host calls, storage handles, clocks, network, file access or arbitrary script execution. On a fault or budget overrun LifeSim discards changes from the failing input, closes the activity and records the reason.

A save records the program id and version, instance, participants, register values, accepted input sequence and outcome. While the outcome is open the player can choose any declared input, whose labels come from that exact program version. World events record accepted changes and rewards for replay. Browsing, thinking and leaving this custom activity spend zero world minutes. Leaving an unfinished session discards its progress.


### Condition-linked reserves in a content pack

A pack can add a reserve and link it to a chronic condition. Only characters with that condition see the reserve. A reserve may also list trait IDs in `traits`. Values range from 0 to 100. Higher values mean greater comfort.

```json
{
  "format": "lifesim-pack",
  "id": "care-kit",
  "name": "Care Kit",
  "version": "1.0.0",
  "microNeeds": [{
    "id": "care-kit.focus", "label": "Focus", "lowLabel": "Focus is low",
    "care": { "label": "Take a quiet break", "minutes": 5, "restore": 20 },
    "triggers": [{ "metric": "noise", "min": 70, "pressure": 8 }],
    "low": { "gains": { "skill.*": 0.95 } }, "high": { "mood": 1 }
  }],
  "chronicConditions": [{
    "id": "care-kit.rhythm", "label": "Attention rhythm", "category": "mental",
    "linkedNeeds": ["care-kit.focus"],
    "baseline": { "actionMinutes": { "Learning": 1.05 } },
    "triggers": [{ "metric": "crowd", "min": 75, "pressure": 3 }]
  }]
}
```

### Per-ground visual kits, `GroundLand`, and surface landmarks

A `Ground` definition can specify its own `kit` (`medieval`, `sci-fi`, `ruined`, `station`, `otherworld`, `lunar`, `martian`, or `fey`), overriding the world's default `worldKit` for every district on that ground. Views resolve kits per district with `districtKitOf(world, district)` and `worldKitOf(world)`.

`GroundLand` supports optional terrain and architecture hints while remaining backward-compatible with older saves:

- `grows`: `'shelves' | 'caps' | 'none' | 'crystals'`
- `builds`: `'drums' | 'shells' | 'domes' | 'spires'`
- `craters`: `boolean`

Off-world grounds and `world.flags.worldHistory.ruins[]` automatically project deterministic, replay-safe explorable landmarks via `surfaceLandmarksForGround(world, groundId)` (`mods/core-life/src/landmarks.ts`), persisted in `world.flags.discoveredLandmarks` through the `core-life.landmark-discover` event and paired with unique `lore.add` codex entries. Multi-district worlds keep each separate `Ground` isolated on its own `GROUND_SPAN` chunk band in `world-map-chunks.ts`.

### Living residents & town life (`mods/core-life/src/town-life.ts`)

- **Option & event:** `TOWN_LIFE_MODE` (`'core-life.town-life'`, values `'living' | 'quiet' | 'off'`, default `'living'`) controls scheduled gatherings and ambient street chatter stored in `world.flags.townLife` (`TOWN_LIFE_STATE`) via the `noise: true` event `core-life.town-life` without mutating `game.rng`.
- **Pure readers & helpers (re-exported from `@lifesim/bundled`):** `townLifeModeOf(game)`, `townLifeOf(world)`, `ambientChatterOf(world, placeId?)`, `townMoodNotes(game, district?)` (reads duck-typed `buildingIncidents`, `houses`, `isStormy`, `activeGathering`, `industry.shops`, `sanitation.sites`, and `civicStreets` with zero cross-mod imports; fed into `buildAiContinuityContext`), and `stepTownLife(game)`.
- **Actions & calendar:** `core-life.join-town-gathering` (`Social`, 30 min, logs `town-gathering:<kind>:<day>` via `lore.add`) and built-in calendar entry `cal.council-debate` (`weekday: 3`, Thursday).
- **NPC `living-acts` & background ticks:**
  - `mods/farming/src/index.ts` registers `farming.npc-garden` (`motion: 'gardening'`) and exports `npcTendPublicBeds(game)` (`farming.npc-tend`, daily), strictly skipping player-owned homes, places, and beds (`bed.own`, `bed.home`, or `bed.by` matching a player).
  - `mods/foraging/src/index.ts` registers `foraging.npc-gather` (`motion: 'gardening'`) and exports `npcForageTick(game)` (`foraging.npc-gather-tick`, every 360 min during calm daytime), using `diceFor` to grant 1 edible seasonal item without modifying `world.flags.foraged`.

### Character Passports (`lifesim-character` v1), per-character stature & sandbox rules

`exportCharacterCard` / `parseCharacterCard` keep `format: "lifesim-character", version: 1` backward-compatible while preserving optional strictly additive fields on `player`:

- `scaleTradition?: string` — building/physical scale tradition ID (e.g. `"chibi"`, `"standard"`, `"tall-giant"`, or a registered custom tradition).
- `heightScale?: number` (`0.55..2.5`) and `buildScale?: number` (`0.65..2.2`) — explicit physical multipliers (omitted when `1`).
- `characterStyle?: { figure?: string; artStyle?: string }` — per-character interdimensional figure and art/shading style override.
- `chibi2D?: { label: string; shape: Record<string, number> }` — custom 2D chibi designer look.
- `figure2D?: Record<string, unknown>` — custom 2D regular designer look (`format: "lifesim.character.v1"`).

Private `identityAnatomy` and chronic health settings stay excluded from portable cards.

Replayable events and helpers (re-exported via `@lifesim/bundled`):

- `character.stature.set` (`setCharacterStature`, `characterStatureOf`) — stores per-character `scaleTradition`, `heightScale`, and `buildScale` flags without touching `game.rng`. `occupantProfileForCharacter` also honours non-default `visualLook.heightPct`/`buildPct` and custom `lowerBody`, `wingPairs`, and `tailStyle` overrides while keeping default `100%` standard characters unchanged.
- `snapshotCharacterCard(game, who, opts?)`, `applyPassportToCharacter(game, who, card, opts?)`, and `summonPassportVisitor(game, card, opts?)` — snapshot any live character, apply a passport to an existing character, or summon a saved OC as a non-player visitor or settled resident with a deterministic `passport.<slug>` ID (`isPlayer: false`, `ADULT_AGE = 18` enforced, multiplayer `host.ts` safe, zero RNG draws).
- `sandbox.rules.set` (`sandboxRulesOf`, `setSandboxRules`, `bringNpcHere`) — default-off roleplay toggles stored under `world.flags.sandboxRules` (`freezeNeeds`, `freeShopping`). When off, standard gameplay and replays are unchanged.
