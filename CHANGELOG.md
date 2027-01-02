# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).
Each mod also carries its own semver in its definition; breaking data changes ship with a save migration.

## [Unreleased]

- **Arrange your rooms.** Move, turn, copy and put away furniture in the world itself or on a floor plan, to the centimetre, with undo, in every view and on a phone. Press the name of the place to start. Rooms you don't touch stay as they were.
- **Move furniture by hand.** Take hold of it (**G**), then drag it, turn it (**Q**, **R**) or lift it (**F**). Too heavy for you alone? Lift one end, or ask a friend to take the other. Walking into furniture only stops you; running into it knocks it aside, or over when it is light. Weight, strength, what is stored inside, what it stands on, and a rug or a wet floor all count. Runs on a small physics engine of our own that costs nothing while everything stands still.
- **Each world has its own physics.** Realistic worlds are like real life, magical ones are a little kinder, and on a moon things weigh less. Choose for yourself with the new setting **How things behave**. Packs can add rules of their own.
- **Things fall, roll and pile up.** What you put down drops out of your hand and lies as it fell: an apple rolls, a bottle ends up on its side. Walk into it and it is kicked along; bump a table and what stands on it may fall off. The same in every view, in your home and on the street, and it all still lies there after a reload. Nothing is worked out while nothing moves. Turn it off with **How things behave**.
- **Use your hands.** Take a thing in your hands (**Z**), set it down where you like (**F**), or throw it: hold the key longer for a harder throw, and a line shows where it lands. Or press on a thing with the mouse or a finger and it follows your hand; flick to throw. An empty hand pushes things away or knocks them over (**Shift + Z**). Your figure reaches, bends down and carries big things in both arms, in every view. Your strength counts. Somebody who is hit says so, and nobody gets hurt.
- Carrying and throwing feel better: light things come up to your chest, you lean into what you drag and your feet walk along, running into a chair no longer sends it flying, and you point to where a throw should land while you stand still to aim.
- **The small things on furniture are real.** The mug on your table, the books in the bookcase, pillows, cushions, bottles behind a bar, goods in a shop, chess pieces: take one, push it over, throw it. It looks the way it did where it stood, and the furniture is drawn without it. In your own home it stays where you leave it. Elsewhere you put it back before you go, and the next morning everything is in its place again. In every world style.
- **Furniture falls over, and can be thrown.** Take hold of a wardrobe and push it over (**Z**): its books and lamps come down with it, it lies there in every view and after a reload, and somebody has to stand it up again. A row of bookcases goes over like dominoes. Lift a chair and throw it, as far as your strength allows. **How things behave** sets what can tip over.
- **Your body is in the world.** Run into a table and you lose your balance for a moment; trip over something heavy and low at full speed and you go down as a real body with arms and legs, and get up again (press a direction to get up faster). Hard landings and falling out of trees use the same recovery. Residents who see a bookcase coming step aside, and so do animals; anyone caught is knocked over. Run past a table and you may brush a cup off it; stand beside one and your hands rest on it. In realistic worlds a hard knock can leave a bruise. New setting: **Tripping and being knocked over**.
- **Breaking and spilling.** Glass, china, pottery, crystal and eggs shatter when dropped or thrown hard (rugs soften impacts), and drinks spill across the floor. Sweep up the broken pieces with **`[E]`** beside them or **Actions → Sweep up the broken pieces**; public places are tidied overnight and outdoor shards clear over time or in rain. Packs can define materials in `fragility` and tag items with `material`, `liquid`, `fragile` or `unbreakable`. New setting: **Breaking and spilling** (as suits the world, like real life, only spills, or nothing).
- **Experimental WebXR VR** (*not tried on a real headset*). Toggle VR from **Camera & Display** in 3D view with graceful fallback when WebXR is unavailable and zero cost while inactive. Includes teleport arc + ground target, smooth walk, snap/smooth turning, dynamic comfort vignette, seated/standing height calibration, minimal diegetic wrist/floating HUD, two-hand grab/carry/throw/push/lift/tip wired directly to Step 4 physics, an automatic 72+ Hz stereo performance preset, clean-room WebXR test emulator, and [docs/VR.md](docs/VR.md) with a real-hardware QA checklist.
- Raised 3D broken china and glass shards slightly above floor spill stains so shards stay clearly visible on top of spilled coffee.
- **Shared camera rig, Over-Shoulder preset & HUD-less Photo Mode.** Unified gameplay 3D presets, Scene Studio director shots, and free framing behind `apps/web/src/lib/camera/camera-rig.ts`; added **Over-Shoulder** camera in 3D and **Photo Mode** (`P` / Camera Menu) with clean PNG capture in both 3D and 2D views.
- **Smoother cutaways & 2D Side foreground clearance.** Exponentially damped wall/roof fades replace abrupt stepping, and foreground houses or tall props strictly in front of the player or active vehicle now fade cleanly in 2D Side and VN street backdrops.
- **Era/biome-distinct trees, dynamic weather & warmer lighting.** Added palm, cypress, willow, and futuristic domed flora species selected deterministically per world kit/biome, subtle wind ripples on foliage, enhanced rain ripples, dawn/dusk/rain/fog atmospheric haze, warmer sunset sunlight, and brighter night interior lamp readability without extra draw calls.
- **Smoother street loading & shader pre-warming.** Street chunks now stream closest-first within a per-frame budget, and `Forerunners.warmWorld` pre-warms solid, ground, double-sided foliage shadow, and smoke depth shaders to reduce first-action hitches.
- **Targeted modularity splits & runtime efficiency pass.** Deduplicated shared 2D/3D stage helpers (`world-stage-shared.ts`, `world-stage-3d-export.ts`, `world-stage-2d-hud.ts`), extracted cohesive submodules with full compatibility re-exports (`world-controller-zone.ts`, `open-world-types.ts`, `open-world-facades.ts`, `modular-building-lod.ts`, `surface-region-relax.ts`, `procedural-rig-sections.ts`, `lab-fluid-helpers.ts`), eliminated per-frame `THREE` vector/plane/raycaster allocations in camera & pointer hot paths, and widened non-foreground street-scene spatial batches for lower draw-call overhead.
- **Creator Hub, studio navigation & passport proportion parity.** Added keyboard arrow-key tab navigation and horizontal-scrolling mobile tab strips across `CreatorHub`, `WorldContentStudio`, and `PackStudio`; added a live proportion summary pill in Character Creator; and ensured normalized body proportions (`chibi`, `tall`, custom sliders) round-trip cleanly through LifeSim character passports without altering adult/extension metadata.
- **Multiplayer physics, held-item hand visibility & room-arrangement sync.** Added sanitized peer-message validators (`sanitizeHeldSummary`, `sanitizeRoomArrangeSync`, `sanitizeLooseThingSync`) in `world-server`, strict `WorldHost.allowed` bounds checks for `home.arrange`, `home.nudge`, and `world.thing.*` events, room-scoped broadcast with late-joiner state replay, and held-item hand propagation across `multiplayer-client.ts` and `company.ts`.
- Fixed things put down on a table in a building in town standing inside what was drawn there.
- **Keep a room and use it again**, in another home, another life or as a file to share. Comes with ready rooms for modern, medieval and space worlds; packs can add more. It is fitted around stairs and fireplaces. You see what is missing and what it costs before anything is bought.
- **Building files can be built.** Open one and build it as usual, or have it stand there at once, furnished, where building is free.
- Use a kept room as the set of a 3D scene in Scene Studio.
- Furniture bought in a shop now also shows in the town homes you walk into, and you can own more than one of a kind.
- Bottles, jars, cartons, tins, fruit, eggs, loaves, phones, a toolbox and more now look like what they are when you put them down. Milk used to be a plate of food.
- Things you put down stay separate, unless you put down a great many in one spot.
- Fixed things put down in a walk-in home lying under the floor, where nobody could see them.
- Two new world settings: **Arrange rooms** (your own places, or anywhere) and **Moving furniture by hand** (like real life, easy, or off).
- Made the game smoother in Firefox whenever something is within reach: the panel at the bottom slowed the whole picture down.
- Fixed the day's hints covering what is within reach on a phone.
- Fixed furniture jumping when it was pushed in a room that had been arranged at another size.
- Fixed the bar with what to do next covering the story and its buttons in the Visual Novel view.
- Fixed people vanishing from the room you are in when the traffic outside picked them as a driver.
- Fixed the whole life being saved at every step inside a walk-in home. Being at home now takes far less of your computer.
- Fixed blocked drains that could only be cleared from the first room of a sewer.
- Added the **LifeSim Wiki**: every world, place, job, item and recipe on searchable pages beside the game, linked to each other and made from the game's own data at every build. Pick a world to see only what is there. Spoilers stay covered until you ask. Open it from the title screen.
- Exports now look like the game. Brick, stone, roof tiles and paving, and the wood, cloth and leather of furniture you built, leave as real textures, measured in metres, where there used to be flat colours.
- Rooms, streets, buildings and vehicles now export as separate, named pieces in folders ("Sofa", "Ground floor - north wall", "Wheel front left"), each standing at its own foot, where a whole room used to be one mesh.
- Added one **export panel**, the same in the game, the Creator Hub, Scene Studio, the character studio and the furniture builder. Pick a program (Blender, Godot, Unity and others, or 3D printing) and options such as plain colours or the walls the camera hides. Your options are remembered.
- Building files now say where every piece of furniture stands, its size, direction, room and floor, and bring your own designs along. Older files still open.
- Fixed files for 3D printing lying on their back and a thousand times too small.
- Changed the drawn shading in Blender to a choice that starts switched off. It no longer turns glass solid, leaves into squares or lamps dark.
- Added a **Furniture builder** to the Creator Hub (Props & Builds). Build a piece from parts such as legs, tops, seats, drawers and lamps, or start from a ready-made or built-in one. It shows the piece live in 3D and 2D beside a person of any body type, takes exact sizes and materials, has undo, and checks whether the piece stands, can be sat on and fits through the door.
- Describe a piece in words ("low oak bench, 140 cm") to get a draft. This works offline; asking an AI model of your own is optional, and nothing changes until you accept the draft.
- Put your own furniture in your home from the builder or the furnish screen. It stands at its real size in every view, can be sat on, lain on, worked at or stored in, and is kept in the save. A piece that has no room says how much floor it needs.
- Use your furniture in Scene Studio, with places to sit and lie. Export it as a LifeSim file, a mod pack, GLB, a Blender bundle (a named object for every part, a material for every slot) or STL.
- Packs can add furniture parts, materials, starting points and designs. See [Furniture made of parts](docs/MODDING.md#furniture-made-of-parts).
- Fixed seats in Scene Studio: actors now sit on sofas, chairs and beds instead of sinking to the floor beside them.
- Fixed furniture moved to another room of a player-built house staying in the first room.
- Fixed the prop form's Tint and Posture, which did nothing. The builder takes their place, and saved props still open.
- Fixed the clothing tools in Animation Lab on phones, which were squeezed into a strip too narrow to read or press, and gave the settings below them more room.
- Fixed the Day 1 guide covering the buttons on the jail screen on phones. It now waits until you're out.
- Fixed shops selling things nobody has made yet: no more smartphones in Glimmerfell or Ironbridge, laptops in 1978, or longswords at the river camp. Anything you already own stays yours.
- Redrew the pictures for items and vehicles. Each now shows what the thing is, where many used to be a lettered tile or the wrong thing (olive oil was a pair of trousers). The wiki shows them too.

## [0.12.9-alpha] - 2026-12-31

- Added the unified **Creator Hub** (`#creator-studio`) bringing together **Characters**, **Scenes (2D/3D)**, **Animations**, **Props & Builds**, **Worlds & Packs**, and **My Library**, powered by shared `StudioPreviewStage` (`Split 3D | 2D` · `3D` · `2D`), `StudioTransportBar`, and collapsible `StudioAssetShelf` widgets.
- Added the offline IndexedDB **Modular Library** (`creatorLibrary`) with Solo auto-registration, strict 18+ age gating, OC Passport bridge, and `.lifesim-bundle.zip` export plus auto-detect drag-and-drop import.
- Added unified **Proportions / Rig** (`Standard Anime`, `Realistic / Editorial`, `Chibi · Rounded`, `Chibi · Compact`, `Stylized / Tall`, `Custom Sliders`, optional custom `.vrm`/`.glb` rig slot) and **Art Style** controls driving both 3D and 2D together—removing the standalone `Chibi` viewport dimension button and wiring LifeSim's real sculpted 3D (`buildChibiRig`) and illustrated 2D (`chibiRig` + `fitChibi` + `chibiIllustrator`) chibi rigs across previews and exports.
- Added clean-room **2D Scene Exporters** in Scene Studio (`WebM Video (.webm)`, `Layered PSD (.psd)`, `2D Cutout Rig Bundle (.zip)` in open Godot/DragonBones/Spine JSON, and `Blender 2D Scene Bundle (.zip)` with `setup_scene_2d_in_blender.py`), baked animated 3D camera/actor tracks in `setup_in_blender.py` with Blender 5.0+ `use_nodes` guards (zero warnings/errors in Blender 5.2.5 LTS), and direct Creator Hub character/prop external exports (`Blender`, `.glb`, `.psd`, `2D Rig`, `.stl`).

## [0.12.8-alpha] - 2026-12-31

- Added a unified **`2D Stage | 3D Stage`** toggle inside Scene Studio (`#scene-studio`) with shared cast sync, bidirectional World/Location/Time/Weather sync, and one-click **`Snap → 2D Backdrop`** capturing clean actor-hidden 3D plates.
- Added live in-game **3D interiors & exterior streets** across all 13 built-in world packs plus Active Save, multi-actor 3D director (1–4 actors, floor-plane drag, Alt+wheel rotate, furniture hotspot snapping, placeable catalog props and custom `.glb`/`.vrm`), keyframed 3D camera (`Smooth` / `Linear` / `Cut`, 5 framing presets, rule-of-thirds/safe-frame guides), Time-of-Day/Weather/Shader/3-point lighting, and `.lifesim-scene3d.json`, PNG, PNG sequence `.zip`, WebM video, Blender Bundle `.zip`, and `.glb` exports.
- Upgraded **2D Stage** to open directly on live in-game **Your Flat — Living Room** (with Evening Harbor and Transparent kept as presets), adding `Side / VN`, `Angled`, and `Top-Down` perspectives (`Tilt`, `View zoom`, `Pan X/Y`), depth-sorted 2D furniture & street props, clickable furniture snap spots, animated rain/snow/fog and night lighting, backward-compatible `worldScene` persistence in `.lifesim-scene.json`, PNG/ZIP export parity, and live 2D room/street plates inside **2D Puppet Animator**.
- Added one-click live gameplay handoffs from **`WorldStage3D`** (`Stage Here (3D Studio)`), **`WorldStage2D`** (`Stage Here (2D Studio)`), and **`WorldStageVN`** (`Stage Here (2D)`) pre-loading the active room/street (including walk-in buildings), perspective, time, weather, and nearby cast.

## [0.12.7-alpha] - 2026-12-31

- Upgraded 2D Puppet Animator and cutout/Live2D exporters to use the real illustrated (`ink`, `cel`, `paint`, `paper`, `pixel`) and chibi (`Chibi A · Rounded`, `Chibi B · Compact`, saved chibi) puppets with saved `CharacterDesigner` look parity; `basewear` and `uncensored` pair the illustrated head and hair with the sculpted model-sheet body and age-gated attachment hooks.
- Added rig-ready layer splitting (`Hair_Back`, `Face_Base`, `Eyes_L`, `Eyes_R`, `Mouth`, `Accessories`, `Hair_Front`, `Torso`, and hinged overlapping limbs with optional whole-limb mode), a collapsible Layer Inspector with thumbnails and visibility toggles, 6 motion presets (defaulting to Idle & Wave), per-key easing, onion skin, bones overlay, and Stage backdrop switcher (`Studio`, `Checker`, `Light`, `Scene Studio`).
- Added `1×` / `2×` Hi-Res export resolution, baked animation tracks inside Spine, DragonBones, and Blender (`PuppetAction`), two-pass Blender bone parenting, and Blender 5.0+ material compatibility with zero warnings.
- Connected Animation Lab to inherit active player looks and styles, and Scene Studio to seed the selected actor's look, parts, shape, yaw, keyframes, and backdrop.

## [0.12.6-alpha] - 2026-12-31

- Animate a character or mirrored pair in the 2D Puppet Animator, available in Animation Lab and the Scene Studio export menu.
- Scrub and edit poses, expressions, visemes, clothing and camera angles at 24, 30 or 60 fps. Save WebM video, numbered PNGs or sprite sheets with timing data.
- Export the current actor as a grouped Live2D PSD or a cutout rig with separate artwork, a texture atlas, Blender setup and Spine and DragonBones skeletons.

## [0.12.5-alpha] - 2026-12-31

- Export characters with shape keys, animated bones, selected motion clips and optional internal layers.
- Blender bundles organize armatures, add switchable IK controls and carry spring settings into Blender.
- Use local GLB or VRM models for the player and nearby building shells in solo play. Multiplayer restores built-in models.

## [0.12.4-alpha] - 2026-12-31

### Added

- Added the **Creator Export & Assets** studio modal (`WorldCameraMenu` → `Studio & Director Tools`, plus quick `Export Scene (.glb)` shortcut) with portable PBR material baking, collection-organized scenes (`01_Characters`..`05_Cameras_Lights`), Blender 3.6 LTS / 4.0+ setup script (`setup_in_blender.py`), `manifest.json`, and `Apache-2.0` `LICENSE-EXPORT.txt` notice across **Blender Bundle (`.zip`)**, **Universal 3D (`.glb`)**, and **3D Print Mesh (`.stl`)**.
- Added **Characters & Cast** export (Export Slice 2): **Rigged Armature** vs. **Baked Static Mesh**, **Current Pose** vs. **Neutral Bind Pose (T/A)** rest reset without mutating live rigs, multi-character X-axis cast lineup spacing, paired **OC Passport JSON** bundling inside Blender character ZIPs, standalone passport download, and Look Studio `Export 3D (.glb)` / `Blender Bundle (.zip)` buttons.
- Added **Buildings & Rooms**, **Props & Vehicles**, and **World / Pack** export (Export Slice 3): portable `.lifesim-building.json` blueprints (with a `HouseBoard` `Export Blueprint (.json)` button), searchable era-aware Props & `RIDES`-backed Vehicles catalog centered and floor-grounded at `(0, 0, 0)`, and playable district `lifesim-pack` JSON/ZIP bundles with optional simplified 3D town block `.glb` meshes.
- Added **Import & Overrides** (Export Slice 4): client-side round-trip importer auto-detecting `.lifesim-building.json`, `.lifesim-pack.json`, adult OC Passport JSONs, and bundle `.zip` archives, plus **custom `.glb` mesh override slots** (25 MB cap, glTF 2.0 header validation, triangle budget warnings, auto meter/ground normalization, IndexedDB persistence, live room prop replacement, and automatic procedural fallback in multiplayer).

### Fixed

- Fixed seamless indoor scene exports to extract only the active promoted building shell/doors/props (`StreetScene.getBuildingExportAt()`) and residents inside building bounds (reducing `Your flat` living room bundles from 36.67 MB / 10 actors to ~4.1 MB / 1 actor with `03_Architecture` included).
- Fixed primary button hover contrast in `CreatorExportModal` so the amber primary CTA keeps crisp dark text on hover/tap across desktop and mobile.

## [0.12.3-alpha] - 2026-12-31

### Added

- Introduced a cohesive **Cozy-Sim Frosted Glass** HUD system (`--glass-*` tokens with high-contrast and reduced-motion support) across spatial 3D and 2D modes.
- Added a unified top-right **`Camera | Map`** control pill (`WorldCameraMenu`) with a shared **`Camera & Display`** popover across both 3D and 2D stages (View Mode switcher, perspective/zoom/compass/tilt/figure/posture controls, and opt-in collapsible `Studio & Director Tools` closed by default).
- Added a shared **`WorldStationCard`** frosted-glass station shell with 2-column visual action tiles, completion checkmarks, a header `1st Person` POV toggle, `×` / `Esc` exit, and a collapsible mobile bottom sheet across Bathroom Sink, Kitchen, Wardrobe, Laundry, Tidy, and Work Shifts.
- Streamlined resting, sitting, laying, shower, bath, and toilet controls into a **4-item frosted-glass Posture Pill** (`Posture ▾ | Primary Action | Customize | Stand Up / Step Out`) paired with mutually exclusive **Posture Popover** and **Customize** slide-up drawers on desktop and mobile.

### Changed

- Slimmed the top bar in visual world modes (eliminating `1280px` overlap between urgent status chips, Multiplayer, and wallet balance), converted `PlayGuideBar` into a compact floating bottom-left goal pill that auto-hides during live interactions, and unified the bottom-right utilities (`Actions · Go · Map · Log · Chat`) into one frosted-glass pill dock.
- Suppressed the duplicate bottom `LiveInteractionHud` bar whenever a dedicated Home, Kitchen, or Work overlay is active, and removed internal `"Standard home fit"` and `"WorldVerb"` jargon from player-facing station cards.

### Fixed

- Hid outdoor movement and transport buttons (`Jump`, `Fly`, drones, and `E-scooter`) while indoors inside buildings (`!street.inOpenStreet`) while keeping `Go outside` indoors and restoring outdoor controls on the street.
- Added an `Escape` modal guard to `WorldCameraMenu` so open modal dialogs close before the underlying camera popover.

## [0.12.2-alpha] - 2026-12-31

### Added

- Added a clickable **Food / Energy / Hygiene** vitals pill in the top bar that jumps straight to the matching home station, plus a collapsible 3D **View & Pose** menu, cleaner mobile HUD stacking, and an accented `[E]` world interaction badge.
- Upgraded the live **Kitchen & Wardrobe** loop: automatic starter grocery unpacking on first cook, a flattened **`All (N)`** pantry/fridge picker with source tags and `Picked | Clear` bar, a 5-step meal progress bar, emphasized **`Eat & Wash Plate`**, 1-click **Quick Dress** (`Outfit` / `Loungewear` + age-gated `Uncensored (18+)`), and consistent `Done (Esc)` controls across live docks.
- Added **Nearby Places** and **Nearby People** quick-action chips across 3D and 2D spatial views, direct click-to-talk / `[E]` inline `WorldChat` conversation launching, a **`Starting conversation…`** pending indicator when AI dialogue is connecting, and live venue staff positioned behind espresso and shop counters (e.g., Mara and Jonas at Bean & Bloom) with clickable counter shop stations.
- Added **Shift Progress** tracking, hourly pay badges, `Quick Finish` on café shifts, consistent `Done (Esc)` exits across all live work domains, 1-click `Go to Work` / `Start Shift` guide chips, **alarm-aware evening/night sleep** waking cleanly at your chosen alarm hour, and a non-blocking **Morning Daily Summary** banner on day transitions showing balance, yesterday's ledger earnings/spend, job/rent reminders, and a 1-click CTA.
- Added a dedicated **Bathroom Sink** grooming station (`Wash Hands`, `Wash Face`, `Brush Teeth`, `Floss`, `Mouthwash`, `Full Oral Care`, `Facial Cleanser`, `Acne Spot Care` that fades/clears acne skin marks, `Moisturizer`, and `Rag Wash` with basewear/18+ attire toggles), era-adapted sink labels (`Pitcher & Bowl` through `Purification Basin`), 8 buyable toiletries stocked at Corner Market (plus Day-1 starter soap and toothbrush), dental toothache relief, and quick **`Wash Hands (2m)`** on the kitchen sink.

### Fixed

- Fixed harsh cloth-like gradient shading on bare 2D hands in `illustration.ts` so skin-toned bare hands render cleanly with soft shading.
- Fixed clicking a bathroom sink routing players to the shower by wiring bathroom sinks to the dedicated `'sink'` grooming station anchored directly at the sink/mirror in both 3D and 2D.
- Fixed Cook Planner overlap below the top guide bar and lifted the mobile seating/resting pill above the bottom action dock with 36px touch targets and a collapsible `More / Adjust` drawer.

## [0.12.1-alpha] - 2026-12-31

### Added

- Polished couch and seating gameplay across 3D and 2D: refined upright, lounge-back, lean-in, 90° supine-sprawl lie-across (default), and kneel-back rest poses with leg style options, dynamic throw pillows, **A/D slot slide**, and zero forced camera focus stealing when sitting down.
- Added a **Figure** style toggle (`Auto` / `Regular` / `Chibi`) on the 2D view bar with smoother zoom-distance chibi transitions and hidden rest floor rings while seated or lying.
- Unified 2D and 3D resting poses across **beds** (`Sit on Edge`, `Recline`, `Lie Flat`, `Sleep`, `Stretch`), **hollow bathtubs** (`Soak` lengthwise inside the tub cavity), **showers**, **toilets**, and **couches** with a dedicated furniture audit test suite (`apps/web/test/furniture-audit.test.ts`).
- Built hollow 4-wall bathtub basins with recessed translucent water across **modern**, **medieval** (oak staves with iron hoop trim), **industrial** (copper with brass faucet), and **arcane** (carved stone with glowing water) eras so characters soak cleanly inside every tub.

### Fixed

- Fixed 2D seated and lying poses across all camera angles and tilts: projected lying poses continuously via 3D joints, aligned lying head, back hair, species ears, and feet with spine/shins, closed the pelvic bridge and front-3/4 outer hip-edge sliver on shorts, relaxed seated arms, pinned hips and knees to cushion height, and faded front-facing orthographic depth bias behind sofa backrests so rear views occlude naturally.
- Fixed furniture seat heights (`SEAT_SURFACE`) to match built prop geometry for chairs, stools, sofas, armchairs, benches, beds (`0.50m`), toilets (`0.41m`), showers, treadmills, and mats; auto-faced dining chairs toward `long-table`/`island` props; centered bed perches on pillows; and added `vanity` mirror support.
- Exposed `'toilet'`, `'exam-bed'`, `'treadmill'`, and `'mat'` in modular cutaway `workProps`, removed the brown pedestal table and fake mirror from toilet grooming, matched toilet privacy wear to shower/bath (`basewear` + vertical mosaic in base mode; `uncensored` without mosaic when 18+ uncensored is enabled), and guarded non-bath `lying-reclined` poses from triggering inside vertical shower stalls.
- Fixed open-world `endAct()` and `settleHeight()` so standing up from upstairs furniture (e.g., bathroom shower, toilet, or sink) preserves the current storey and room bounds instead of dropping through the floor to downstairs or teleporting outside.
- Increased the 3-year `npc-lives` simulation test timeout to 180s for CI stability.

## [0.12.0-alpha] - 2026-12-30

### Added

- Added a setting-free **World Atlas** hierarchy (`Planet/Ground → Country/Polity → Region/Settlement → District → Place → Room`) with deterministic daily settlement supply, pricing, tariff, and route-availability ticks that keep existing saves, district IDs, and place IDs completely unchanged.
- Added a unified **WorldVerb** action contract (`world-verbs`) covering `hands-on`, `queued`, and `managed` play modes with automatic backward-compatible shims across canonical action categories, `[E]` interactables, and resident living activities.
- Added optional `regions` and `regionRoutes` support to `lifesim-pack` data packs, pack validation, all 13 built-in pack audits, and **Universe Builder** generation.
- Added a compact collapsible **World Atlas** breadcrumb and neighbor/route/tariff/currency panel to the Map view (desktop and mobile) and a regions/routes summary on Universe Builder's launch step.
- Added sparse **terrain deltas**, deterministic **geological strata** (`topsoil → clay/sand/gravel → limestone/bedrock → iron-ore/coal-seam/crystal-seam`), and **multi-layer underground spaces** (pits, trenches, quarries, shafts, and shored tunnels down to layer `-3`), with era-matched shoring (`timber` / `masonry` / `steel`), stratum item yields, `[E]` digging/grading/shoring prompts, and compact `world.terrain.edit` saves that prune back to zero bytes when refilled.
- Added 3D stratified excavation geometry and automatic **2D Side foreground earth cutaways** that slice away camera-facing pit walls and tunnel ceilings when digging or descending underground, keeping untouched worlds at zero extra triangles or overhead.
- Added a unified **Materials, Breakability & Salvage** system across props, structures, vehicles, boulders, and utility fixtures: progressive integrity, salvage drops preferring loaded mod items, accidental-hit confirmation guards, utility outages (power, water, gas) when utility poles/pipes/valves break, and automated town repair crews.
- Added **World Edit Policy** (`Law & Plot Default`, `Co-op Shared Plots`, `Free Edit`) and a **Sandbox Free-Edit** toggle in Settings → Roleplay Sandbox and Multiplayer Host Server Config so solo players and hosts control edit guards, co-ownership, and fines cleanly.
- Added realistic **repair prerequisites & technician service**: repairing damaged props or utilities now checks tools, Making skill, and materials (granting Making XP and consuming parts), or offers **Call help** to hire a technician when you lack gear or skill.
- Added a unified **Process Graph** (`extract → refine → fabricate → reclaim`), **Modular Workstations** (`Smelter`, `Kiln`, `Sawmill`, `Lathe`, `Loom`, `Refinery`, `Assembly Bench`, `Storage`), **Era Logistics** (`Hand & Basket` → `Handcart & Ox Wagon` → `Lorry & Rail Freight` → `Pipes, Conveyors & Automated Haulers`), and an **Economy Realism** option (`Cozy` / `Living` / `Hardcore`) in Settings → This World and the Ownership / Businesses hub.
- Added a unified **Structures** layer merging town buildings, player-built houses, and modular workshops on shared integrity, power, water, gas, HVAC, and hazard status.
- Added a unified **`Deck` Vehicles & Working Machines** contract (`Excavator / Digger`, `Mobile Crane`, `Concrete Lorry`, `Logging Lorry`, `Mining Cart`, `Builder Bot`, `Handcart`, `Ox Wagon`, `Flatbed Lorry`, `Cargo Trailer`) with working attachments (digging, concrete pouring, crane repair, hauling), trailer hitching, and a **Working Fleet & District Structures** panel under `Me → Rides`.
- Added composable **Modular Jobs (`job-roles`)**, a shared player/NPC shift runner (`shift` / `freelance` / `owner` across `hands-on` / `queued` / `managed`), a **Living NPC Workforce**, and an in-game **Role & Business Composer** with one-click `lifesim-pack` JSON export under `Me → Businesses / Workshops`.
- Added physical **Inter-City Travel & Relocation** (`Travel` / `Relocate` buttons, fares, route disruption guards, and `Deck` vehicle speedups) inside the collapsible **World Atlas** panel on the Map view.
- Added the **Live In-World Interaction Spine** (`interaction.mode`: `Live` / `Classic Panel` / `Quick Auto`): spatial views (`2D Side`, `2.5D`, `3D`) now animate daily stations directly in-world with a compact HUD bar (`Next Step`, `Finish`, `Open Panel`, `Esc`), reusable procedural pose clips and props (open fridge door, tabletop board, dinner plate), focus-camera zoom, `WASD`/arrow interruption, and zero-binary procedural WebAudio foley with visual accessibility captions.
- Polished Phase 1 details: distinct **`concrete`** slab paving for the Concrete Lorry, improved **`RoleComposerPanel`** layout (full-width role selector, separate shift/export status lines, larger JSON preview, and **Copy JSON** button), matching **`€`** currency formatting inside the **World Atlas** panel, and chunked `MemoryKV.getMany` reads in `SaveStore`.
- Added the live **Kitchen & Food Loop** (`Fridge / Larder → Prep → Live Stove / Hearth → Plate → Carry to Table & Animated Eating → Share → Sink`) across `2D Side`, `2.5D`, and `3D`: openable fridge/larder shelves, **Recipe Guide** highlighting plus free-form improv cooking, **Solo (`×1`) / Share (`×2`) / Family Feast (`×4`)** batch cooking (feed nearby residents for affection/social boosts or store leftovers), animated table plate/fork bite eating, distinct spice/doneness joy & fulfillment (`Spiced Chef-Grade Feast` vs `Unseasoned`, `Burnt`, or `Raw`), deterministic **raw/undercooked food illness risk**, dirty-dish sink handoff, and deterministic NPC cooking.
- Added the **Universal In-World Tabletop & Card Games Engine** (`tabletop-live`): play **Chess**, **Checkers**, **Poker (Hold’em)**, **Solitaire**, and custom JSON `board-rules` packs directly inside `2D Side`, `2.5D`, and `3D` with live seated overlays, in-table game switching, resident invitations, multiplayer table tags, procedural piece/card foley, floating opponent banter bubbles, and a new **Café Chess & Cards Table**. `Classic Panel` mode remains available via `Open Panel` or Settings.
- Added **First-Person Station POV (`[V]`) & Direct 3D/2D Interaction** (Slice 9b): toggle First-Person POV (or enable **Auto-FPV** at stations) to hide only the head while keeping your character's arms, hands, and sleeves visible reaching for pieces, cards, and kitchen props; click 3D chess/checkers squares, card fans, and kitchen props directly in-scene (zero idle triangles) or via 2D canvas hotspots; and use the sleek, collapsible **right-side mini-dock** so seated characters, floating speech bubbles, and the camera zoom bar stay unobstructed.
- Added **Multiplayer Tabletop PvP Fairness & Held-Card Privacy**: configurable `disablePvpAutoplay`, `disablePvpHints`, `allowPveAssist`, `turnClockSec` (`Off | 30s | 60s | 120s` with 10s warning and `auto-play` / `forfeit` timeout rule), `allowCashStakes`, `spectatorsSeeHoleCards`, and `defaultCardCensorStyle` in `Multiplayer → Host Server Config` (`mp-policy` + Host Config JSON + `apps/relay/server.mjs`), server-side per-peer hole-card stripping in `apps/world-server/world-room.mjs`, and local **Streamer Blur / Hold-to-Peek (`Space`)** card censoring with 4 cover styles (`Classic Back`, `Pixel Blur`, `Frosted Bar`, `Custom Pack`).
- Added the **Illustrated 2D First-Person Station View** (Slice 9c): pressing **`[V] 1st Person`** (or enabling **Auto-FPV**) in `2D Side` / `2D Top` opens a dedicated perspective 2D POV stage (`LiveFirstPerson2D`) with era- and time-of-day-matched lighting, your opponent or dining companion facing you across the table with live speech bubbles, directly clickable angled Chess/Checkers boards, green-felt Poker with fanned cards in your hands (with Streamer Blur / Frosted Bar / Hold-to-Peek), Solitaire, open Fridge shelves, cutting board + Spice Shakers, sizzling skillet, plated meals, and skin/sleeve-matched 2D foreground hands that reach when you interact.
- Added **Home Living, Grooming, Wardrobe, Laundry & Chores In-World** (`home-live`, Slice 10): interact directly with beds (**Nap / Full Sleep / Wind Down** with bedside alarm clock and breathing blanket), bathroom stations (**Mirror**, **Shower**, **Bath**, and **Toilet** with rising steam and droplets), openable **Wardrobe / Clothes Chest** doors with hanging garment silhouettes and 1-click outfit picking, **Laundry** (`Hamper → Wash → Fold`), **Tidy & Sweep** room clutter tracking, and **Couch Lounging** (**TV / Hearth**, **Warm Mug**, **Book**, **Phone / Ledger**). Adapts labels across eras, honors multi-species ergonomic fit notes, adds matching procedural foley (`broom-sweep`, `shower-water`, `door-creak`, `alarm-chime`), keeps NPCs living the same home routines (`wardrobe`, `tidy`, `shower`), and preserves zero idle 3D triangles.
- Added **Work, Crafting, Café & Hobby Stations In-World** (`work-live`, Slice 11): bring modular **Workstations** (`Smelter`, `Kiln`, `Sawmill`, `Anvil`, `Loom`, `Lathe`, `Refinery`, `Assembly Bench`), **Café / Barista & Shop Clerk Counters** (pour drinks, serve patrons, ring up tills), **Desk Computer / Study / Ledger**, and **Gym / Yoga / Sparring** stations live across `2D Side`, `2.5D`, and `3D`. Switch seamlessly between **`Hands-On`**, **`Queued`**, and **`Managed`** (`world-verbs`) linked to `job-roles` shift payouts, with era-adapted labels, procedural foley (`anvil-strike`, `espresso-steam`, `register-chime`, `gym-rep`, `key-clack`), direct 3D/2D hotspots, and zero idle 3D triangles.
- Completed the **Slice 12 Render Audit, Classic Minigame Cleanup & 13-Pack Sweep** (`v0.12.0-alpha` readiness): aligned 3D live station props flush to real furniture surfaces (adding grounded pedestals when free-standing and eliminating duplicate stove skillets), fixed bed sleeping/lying posture in 2D and 3D, added 2D Side fallback worktop rendering, standardized all 4 right-side live docks below the top bar (`top: 9rem`), hid redundant `[E]` proximity prompts while a live session is active, upgraded the `LiveFirstPerson2D` Zoom Overlay kitchen visuals (dark slate range, glowing burner, cast-iron skillet, rising steam, slatted cutting board, chilled shelves, porcelain plate), fixed a runtime crash in `UniversalMinigameStage` when a spec omits `cues`, fixed `DishwashSinkGame`'s dirty-dish counter denominator (`{remaining} / {totalTarget}`), and added keyboard focus rings, `prefers-reduced-motion` support, and `390×844` mobile polish across classic minigame panels.
- Added hollow openable 3D fridge and oven cavities with hinged doors, visible interior shelf/tray items, automatic home step-stool reach (and portable Folding Step-Stool) for shorter/chibi cooks, and realistic multi-method cooking (`Cutting Board`, `Mixing Bowl`, `Sink Rinse`, `Cold Plate`, `Skillet`, `Saucepan`, `Oven`, `Kettle`, `Microwave`, `Hearth`).
- Added a centered menu-first cook planner (`Where & What to Cook`), roleplay cooking styles (`Mise en Place`, `Everyday`, `Sloppy & Unfocused`), animated walk-and-gather trips, multi-slot walk-away cooking timers, two-handed physical plate carrying to any dining chair or table, and multi-step in-world dishwashing (`dirty`/`greasy`/`burnt` grime, soak/scrub/rinse, soapy basin & clickable drying rack, era dishwasher shortcut, and `+10%` Sparkling Kitchen bonus).
- Added direct physical furniture stations across chairs, armchairs, sofas, benches, stools, beds, showers, and tubs with upright default sitting, live pose switching (`Sit Upright`, `Lounge Back`, `Lean`, `Lie Across`, `Kneel`, `Recline`, `Lie Flat`, `Sleep`), a single-row minimal bottom pill bar with `Adjust` slot/nudge/rotation popover, passive need regen, and zero forced minigames.
- Added real-bed laying with toggleable draped blanket, bedtime attire switching (`Outfit`, `Pajamas`, `Underwear`), cotton pajamas and everyday underlayer customization (`OutfitTab` plus open mod/extension hook `registerUnderwearStyle`), fabric breathability/rest comfort bonuses (`+18%` pajamas, `+12%` underlayer), and base-mode skin-toned shower/bath basewear with a toggleable vertical privacy mosaic (`Settings → Display`, automatically off in 18+ Uncensored mode while strictly enforcing `ADULT_AGE = 18`).

### Fixed

- Fixed upstairs rooms (`Bedroom`, `Bathroom`) failing to emit `[E] Use` prompts due to the outdoor altitude guard in `interactables.ts`, honored per-station `radiusM` (`2.15m` beds, `1.85m` showers/tubs), fixed upstairs `walkIntoBuildingRoom` collider checks, removed duplicate fake bed/table/book props, fixed dining-chair-to-sofa jumping with inward table facing, fixed Anime Chibi cushion height and centering (`SEAT_SURFACE` instead of backrest height), and polished 3D/2D seated and lounging arm/leg poses.

## [0.11.0-alpha] - 2026-12-30

### Added

- Give individual characters a chibi look in 2D. Start with Rounded or Compact, turn the preview as you adjust the proportions, and share a design as a file or mod pack. Find the 2D chibi designer in Settings under Display & Gameplay.
- Customize individual regular characters in 2D too: adjust body, limbs, face, hairstyle, glasses and colours with a face close-up, share designs as JSON or mod packs, and keep shirts fitted cleanly at the waist in profile. Find the Regular character designer next to the chibi designer in Settings under Display & Gameplay. Regular 2D designs stay active across all outfits (including undressed/18+ when an edition add-on is enabled); clothed shirt-waist tailoring applies only when clothed, and 2D chibis stay clothed-only.
- New worlds and Universe Builder packs can now choose a physical scale and building tradition (**Standard**, **Chibi**, **Species-driven**, **Cosmopolitan**, **Tall / Giant**, **Centaur / Quadruped**, or custom mod traditions). Existing worlds and saves remain Standard and unchanged.
- Non-standard scale traditions now resize newly built doors, storeys, windows, balconies, signs, awnings, stairs, furniture, tabletops, and cars to match their founding residents. Characters keep their real physical stature, stride, and shoulder clearance when travelling or playing together in shared worlds, stoop through slightly low doorways, avoid vehicles or doorways that are physically too small, and rest directly on scaled local seats without artificial lift. Standard worlds stay unchanged.
- Non-biped and inclusive worlds now stock modular multi-species furniture (`backless-bench`, `resting-stall`, `coil-cushion`, `wide-perch`, `standing-desk`, `water-basin`) tagged with ergonomic `fit` profiles, swap narrow stair flights for smooth walkable ramps with safety curbs, refuse narrow ladders and incompatible seats for bodies that cannot use them, and add a **Scale & architecture** selector to the Drawing board so player-built houses scale storeys, doors, ramps, and furnishings to match. Standard worlds and existing houses stay unchanged.
- Added built-in species architecture traditions for **Avian / Harpy Roost** (tall wingspan doors, wide perches, backless benches), **Serpentine Den** (smooth ramps, low seating and tables, coil cushions, backless benches), and **Aquatic Basin** (smooth ramps, resting water basins, backless benches), plus deterministic species-to-tradition mapping. Data packs can now declare per-district and per-place `scaleTradition` and resident `speciesModel`, and Universe Builder can generate multi-species settlements and enclaves (Centaur Pasture, Harpy Roost, Serpentine Hollow, Aquatic Cove, Chibi Quarter, Giant Hearth) alongside a mixed hub city — each with matching buildings, furniture, doors, and local residents. Existing worlds, legacy presets, and Standard saves stay unchanged.
- Any character style can now live in any game pack. Choose a universe's default **Cast style** (Follow art style, Regular proportions, Chibi · Rounded, Chibi · Compact, or custom presets) in Settings, Universe Builder, or data packs, and give any individual character their own **interdimensional figure style and art/shading style** (e.g. a cel-shaded chibi traveller in a regular medieval town, or a realistic-shaded visitor in a chibi city) in the Character Wizard or Settings → Display & Gameplay. Styles apply across 2D Side, 2D Top, 2.5D, 3D, and portraits while keeping existing worlds and saves unchanged.
- Save any character as a portable **OC Passport** and bring them into **any game pack** — either as your player in the Character Wizard or summoned live right beside you as an interdimensional visitor (or settled local resident) in Settings → **OC Passports & Roleplay Sandbox**. Passports carry species, custom body plans, physical stature, wardrobe, custom 2D chibi/regular designs, and interdimensional figure + art/shading styles.
- Added **Physical Stature & Scale** presets and a custom height slider (`0.60×`–`2.00×`) in the Character Wizard and live **Body & Outfit Studio**, fixed 3D regular rig height syncing for explicit stature overrides, and connected custom `heightPct`/`buildPct`, `lowerBody`, `wingPairs`, and `tailStyle` overrides to physical doorway/ramp/furniture fit checks.
- You can now customize any known NPC's species, stature, look, and interdimensional art style (or save them as an OC Passport) directly from their person card in solo play, or use **Bring Here** and live **Sandbox Roleplay Rules** (**Freeze needs**, **Free shopping & deliveries**) in Settings. Existing worlds, legacy saves, and Standard gameplay stay unchanged.

- The sun crosses the sky: shadows are long in the morning and evening, short at noon, faint under cloud, and the same in 3D, 2.5D and 2D. At night the light comes from the moon where it hangs.
- The 2D views have real shadows, including from people.
- Windows light up at dusk and go out through the night, by candle or hearth before electric light, and stay dark in a power cut but for a candle here and there.
- Street lamps light walls, trees and people, not just the ground, and rooms you walk into have a lamp of their own after dark.
- Cars are built from parts, in ten body shapes, with seats inside. You see who is driving, climb from seat to seat, and get out by the nearest door once it has stopped. Paint, wear and what the workshop fits all show.
- Vehicles give way to each other by weight: drive into a parked car and it rolls off, askew if you catch its corner, and stays where it stops. That goes for your own, for carts, for cars parked along the street, whose owners fetch them back within the day, and for traffic, which finds its way back into its lane.
- Take hold of a cart or a car at either end to push it, pull it and turn it by hand, or hitch it up behind what you drive and tow it.
- People and creatures have strength, worked out from their body: species, build, age, trained muscles, injuries, illness, soreness, tiredness and hunger. An ordinary human can roll their own unlocked car, slowly and at a cost, but not one parked with its brakes on. A harpy manages about half as much, a werewolf or a giant several times more. It also counts in how much you can carry and how hard you hit. The Me page shows it, with what it comes from. Mods can add to it with `strength-factors`.
- Traffic drives round what has been left standing in its lane.
- Lorries, steam wagons, hover haulers, diggers, ox carts, handcarts, surface rovers, ley-carriages and your own horse cart work like the other vehicles: you see the driver in the cab, can climb out onto the back and stand beside the load, and can walk about inside a rover. A handcart is pulled on foot, between its handles.
- Steam wagons, solar pods, ley-carriages and hover cars in traffic are the same ones you can drive yourself, with freight on the wagons and a driver to be seen in everything open.
- Carts drive about medieval towns and the roads between them: on two wheels or four, open or under canvas, behind a horse, an ox or a pair, with hay, barrels, sacks, logs, crates or churns on them and a carter on the bench.
- Carts, coaches, omnibuses, carriages in traffic and ox wagons are pulled by real horses and oxen in harness. They walk as far as the wheels turn, lead the way round a bend, stop at walls, and keep their coats. The driver sits up on the box with the reins.
- Buildings look like what they are made of: brick, stone, timber and plaster, boards, tiles, slate and thatch, with frames, sills, lintels, shutters, balconies, gutters, dormers and chimneys that fit their time. No two houses in a row have to look the same.
- Large buildings look like what they are for: courts with columns, a pediment and a dome or a bell, barns of boards with cross-braced doors, a hayloft and bales, stadiums with arches, a roof over the stands and floodlights, arenas with flags, theatres with a lit canopy and posters, stations with a clock, chapels, castles and mills of stone. Close by they have real windows now.
- Some houses have bays over the street and a second gable.
- Draw on walls and paint your own sign, by hand, with the mouse, a finger or a pen. There is charcoal, chalk, paint, spray cans or a light pen, depending on the world. It goes up line by line while you stand there, lies over bricks, sills and timbers, is saved, and everyone in a shared world sees it.
- Rain takes chalk off a wall, and a bucket and scrubbing brush takes off the rest. You can hide a drawing from yourself, and keep people from drawing on your own walls.
- People in town draw too. You find a cat in chalk on a wall, a name sprayed in the night, or a few words, and whoever keeps a place dresses up both ends of its sign. Now and then you meet somebody at it, and can watch it grow. Each world has its own tools, pictures and words. Owners scrub walls clean after a while. You can switch it off in the options.
- Tell somebody you like what they drew. Scrubbing it off under their hands goes down less well.
- Can't think of anything to draw? If you run a picture AI of your own, you can switch on a line in the drawing board where you say what it should be. The picture becomes strokes in the colours and brushes you have, for you to change and draw. It is off until you switch it on, and nothing is sent until you press the button.
- Being seen drawing on somebody else's wall can cost you a fine or a night in a cell, where there is law. Both this and drawing itself can be turned off in the options.
- Every world has a real place where people are held, or its own way of putting things right: the castle's dungeon and the stocks by the gate, a courthouse with a row of cells, a brick gaol, a space station's brig, a warded cell, a locked room with a garden, or no lock at all and work to make up for it.
- Locked up, you are taken there and stay behind the bars until your time is up. Your things are kept for you and given back at the door. You can sleep, wash, eat what is brought, look out of the window, keep moving, talk to whoever has the keys and scratch the days into the wall, or skip ahead as far as you like.
- Work notices when you don't turn up, those who are fond of you hear of it, and somebody takes your animals home and feeds them.
- Cells stand in one row along the back wall with solid walls between them, a corridor with the keeper's desk in front, and a fenced yard outside.
- There are ways out before your time is up: leave a pledge and come back for your hearing, ask to be heard, send word to somebody who is fond of you, or work an hour off for every hour you do.
- Hearings take place in the real courtroom, in front of a judge, a steward, a conclave or whoever decides in that world. You choose whether to say you are sorry, say it wasn’t like that, let a friend speak for you or say nothing.
- You can also work the door loose over several nights and get out. Your things stay behind, it goes on your account, and they come looking for you.
- Linden City, Brassworks and New Foundry have a real prison, away from the courthouse: three wings with twelve cells, a gatehouse, two walled yards and posts to keep watch from. You serve your time there and are driven to the courthouse for your hearing. Smaller places still have both under one roof.
- Where there is a visiting room, whoever comes to see you sits across a table from you.
- Waiting stops when somebody comes to see you or it is time for your hearing.
- Townspeople are locked up too, for a brawl, an unpaid bill or singing at three in the morning. There may be somebody in the next cell to talk to and share your meal with. When it is somebody you like, word reaches you: visit them, bring them something to eat, or pay so that they can go home.
- Whoever is fond of you comes to see you, and stands at the bars while you talk. At your hearing people sit on the benches, with whoever speaks for you in front.
- An hour in the yard every day, while it is light, together with whoever else is in there.
- Two people share the keys, one by day and one by night, and each has a temper: kind, strict, easygoing, or open to a coin.
- How long people are held, and whether there are jails at all, are options. Without them it is only fines. Nobody under 18 is ever held.
- Signs are painted the way each world would do it, from carved boards to enamel and gilt, with a picture of the trade, and hang out over the street where people once did that.
- Streets have kerbs, gutters, paving of their time, and mended patches.
- Large buildings are as large as they really are, each world in its own way: a town's court, barns, works, theatres and mansions, a village's of hand-raised timber, and an arena with a full-sized pitch, stands all round and a car park.
- Rooms are furnished the way people use them: the sofa faces the fire or the television with a table between, nightstands stand by the bed, chairs go round tables, and there is room to walk. Every kind of room has its own things: pews in a chapel, long tables in a castle's hall, stones in a mill, desks before a board in a class, racks in a clothes shop, a ring and heavy bags for boxing.
- Streets, rivers, lakes, seas, woods, hills, parks and bridges have names. Streets have them on posts at the corners, and the map shows them.

### Fixed

- 3D Anime Chibi characters are much cheaper to update in the world: their hidden inner rig no longer simulates extra anatomy/skin/oral work, and standing or walking chibis skip per-frame seat-height checks.
- Switching to Uncensored (18+) in 3D World while Anime Chibi is selected now yields cleanly to the regular 3D rig (matching 2D).
- Busy 2D city streets no longer freeze when a crowd arrives: model sheets use a 128-entry LRU cache, bake undressed pelvis data lazily, skip dressed 2D chibis, and build at most one new sheet per frame.
- Characters no longer start out with dark stains on their clothes in the character creator, the studios and other previews.
- Sharp corners in drawings stay sharp instead of being rounded off.
- The AI setup and its guide only suggest models under open licences without conditions (Apache-2.0 or MIT), down to the helper models they load. PixArt-Σ, SDXL-Turbo, Sana, LTX-Video, AnimateDiff, Llama 3 and Gemma 3 are no longer suggested; FLUX.2 [klein] 4B is new. Whatever you had set up goes on working.
- The harbor picture in Scene Studio is a new one, made with an openly licensed model.
- Houses can be built in Stone Hearth, Ironbridge, New Foundry, Brassworks and Sunreach: those worlds had no floors to build with, so starting one of the ready drawings failed without a word.
- Choosing what to do is quicker everywhere, most of all in space, where every choice worked out all the ways to every planet again.
- Rain and snow in the 2D views no longer fall across a room you are standing in.
- When you look into a building of several wings, no roof is left hanging over walls that were taken away.
- Smoke and steam are soft, thin out as they rise and no longer look like white balls.
- Indoors, a house standing in front no longer covers part of the room you are in, and no smoke drifts across it.
- Names of people behind the walls of a house no longer show from outside.
- People inside buildings you can walk into stand on the floor and no longer a hand deep in it.
- Castles, courts and other great halls no longer have a television on the wall.
- In a building of several wings that faces away from you, the roof comes off the wing you are in, not another.
- Smoke from the house in front no longer drifts across the room you are in.
- A wardrobe no longer stands in rooms that are only noted as heated.
- Car windows are glass: tinted, with the sky mirrored in them, and seats behind it in every car. Before, some had solid dark windows and others none at all.
- The street takes about half the work to draw in the side view: what is outside the picture is left out, and parked cars are simpler from far off.
- Names on buildings are no longer cut off or wider than the door they belong to.
- Saving while you are out of town no longer makes the game stutter, and cities load a little faster.
- In the side view a house in front makes way for the whole of what you drive, the horse and the cart too, and not only for you.
- Doors, windows, storeys, street lamps and kerbs have the size they would have beside a grown person.
- Houses that face north are no longer turned round twice.
- Computers stand where people work at them. Courts, schools, libraries and the like have plain tables with paper and books.
- Stairs indoors look like stairs, with treads and a rail, and no longer stand in the middle of a hall.
- You no longer begin the day standing in a chair.
- Wires, chimney smoke and the walls of another wing are no longer drawn across the room you are in, and a town wall in front of you makes way.
- Smoke from works comes out of their chimney.
- No barn or workshop stands on the railway.
- On a computer with slow graphics the 3D, 2.5D and 2D worlds no longer freeze for seconds at a time while clicks and keys wait. The game notices, draws a softer picture and fewer shadows, and leaves itself time to respond. Fast computers see no change, and the High preset keeps its sharpness.
- You walk and drive at full speed when the picture is slow, instead of in slow motion.
- Speech bubbles stay up long enough to read on a slow computer, and are still there when you come back to the tab.
- Logs on a cart or a lorry are drawn, instead of leaving an empty bed.
- Getting down from your horse and cart leaves both standing there, with the horse still in the shafts, instead of the cart vanishing.
- A parked vehicle no longer hops aside when traffic goes by.
- Stepping aboard from behind no longer leaves you standing outside at the back.
- Nobody is seen driving past and standing on the pavement at the same time.
- Notice boards, banners, curfew posts and market stalls no longer stand in the road, nor crates and barrels in the mouth of a side street.
- Railway depots stand clear of the track, so trains no longer run through the platform, canopy and name sign.
- Hut ridge poles cross at the peak of the roof instead of sticking out through its slope.
- Train and road vehicle wheels have round rims.
- Street trees standing in front of an opened house step aside, so they no longer cover its rooms (3D, 2.5D and 2D).
- Speech bubbles stay clear of the buttons, and small talk from people out of view no longer piles up at the edge.
- The 2D views show the graphics card's picture as it is instead of copying it first, which took Firefox longer than everything else together. In 3D, the first animal or person to come near no longer makes the street stutter.
- Boats, helicopters and cars no longer hang in the air where the ground under them isn't drawn, and zoomed out in 2D the far hills stay behind houses and rivers.
- Smoke, steam and sparks are drawn in one go, and a stove's smoke no longer throws a hard shadow. Cars look up the road they are on once a step.
- People cost less to draw: hair is a few pieces instead of one per lock, elbows and mouths too small to see are left alone, clothes are worked out only when something changes, and people in 2D take turns being redrawn.
- Walking around in 3D draws about half as many separate things: lamps, poles, wires and meters are joined per block, glasses are two pieces, and animals out of sight are left alone.
- Rain and snow no longer look up every roof for every drop, and the views no longer stop to check their shaders.
- Money no longer overlaps the Multiplayer button when two needs are low.
- Car roofs in 3D now open cleanly when viewing the driver from behind or above, and seated driver heads stay clear of low car roofs.
- Bumping or colliding vehicles plays an impact sound (respecting audio settings) and adds visible chassis wear using the vehicle wear system.
- Towed vehicle hitches now persist across saves and reloads without affecting older saves.
- Omnibuses now stop cleanly when you stand in their path instead of driving through you.
- Multiplayer now shows other players' custom vehicle paint, wear, and upgrades instead of the default look.
- City buses now place the steering wheel and passenger door on the right-hand-traffic sides.
- Vehicle shaders now warm up early to prevent first-draw stutters when new vehicles enter view.
- Long character name tags no longer cut off awkwardly (`"tired-looking wo…"`).
- Parked cars, bushes, and foreground houses no longer cover the prison front in 2D Side.
- Power-station chimney and cooling-tower smoke plumes in 3D now rise cleanly above their rims.
- Reduced per-frame transit calculations and batched IndexedDB save reads into a single transaction.
- Improved Settings accessibility and contrast: labelled the hidden OC Passport import input, enlarged mobile checkboxes for easier tapping, and raised text and button contrast on dark surfaces.

### Checks

- We now check that you can answer an unfinished story by keyboard after importing a month-old save, then open Settings and search with larger text.
- The chess check now walks straight to the dining table and confirms you can put the set there after you stop walking.
- Added regression checks covering Phase 3 vehicle fixes (`vehicles-phase3.test.ts`, `hitch-and-wear.test.ts`, multiplayer `ride.look` sanitization) and world polish fixes (`world-polish-v011.test.ts`).

## [0.10.0-alpha.8.1] - 2026-12-27

### Added

- **4-Pass Performance & Profiling Suite (`apps/web`, `packages/bundled`, `scripts/bench-world.ts`).**
  - Added the live `F3` cycle profiler HUD (frame timing, percentiles, 1% lows, sparkline, per-phase breakdown, draw/triangle/geometry/texture/cache/heap counters, JSON trace export), debug menu integration, and strict `npm run bench:world -- --strict` budgets.
  - Added configurable Quality/Performance presets (`Auto`, `High`, `Balanced`, `Low`) and Advanced rendering overrides (draw range, interior LOD radius, mesh detail, shadow quality, **smart dirty-gated shadow refresh cadence**, ground cover, 2D surface textures, building sprite cache, max visible NPCs, and 3-tier NPC distance LOD).
  - Added 16 m chunk spatial hash grid and zero-alloc collision/building queries, 64 m 3D loose-prop sub-bucketing, `FarPuppet3D` distant NPC proxies with deferred compilation and outline stripping, pooled building sign textures/geometry (`StreetScene`), oversized `GroundLayerCache2D` for square-on 2D streets, and a zero-alloc typed-array cycle-breaker in `orderIndices()` (`orderFrom(40 bldgs cold)` `131 ms → 27 ms`).
  - Added a clothed open-world 3D rig fast path (`worldClothed: true`) with dirty-gated shade-proxy/ink-line scans, idle sole caching, and zero hidden internal organs/morph buffers while clothed (preserving 100% full fidelity in Look Studio and all non-clothed/underwear/exposed/nude states). Live 2.5D Balanced SwiftShader metrics dropped `-80%` triangles (`1.26M → 255K`), `288 → 168` draw calls, `115 → 47` textures, and `307 MB → 69 MB` JS heap.
  - Cached chunk road topology, replaced per-car traffic array allocations with corridor-culled zero-alloc `Traffic.step()`, and added coarse deterministic stepping for distant outdoor residents (`sim.step` `3.42 ms → ~0.83–1.09 ms`).
- **Waves 3–5 Living World, Transit & Gameplay Loop Polish (`apps/web`, `packages/bundled`, `scripts/audit-packs.mjs`).**
  - Extended walkable `Deck` vehicle interiors to larger land/rail transit (city buses, stagecoaches, trams/trains, camper vans) with era-matched routes/stops and persistent resident NPC drivers.
  - Synchronized physical open-world room/venue locations with action availability (keeping Text/VN seamless via 1-click Go-to travel), audited contextual `[E]` prompts indoors/outdoors, and added smooth furniture stepping/climbing and jump/vault physics (`climb-vault.ts`).
  - Added organic era civic plazas, era-authentic starter wardrobes across all 13 built-in packs, speed pill with smooth warp & task queue (plus multiplayer consensus warp), and expanded `npm run pack:audit` with doorway/partition clearance checks.

### Changed

- Unified `far`/`mid`/`near` modular building LOD geometry, heights, windows, and era trim to eliminate pop across zoom/distance transitions.
- Bumped GitHub Actions workflows (`checkout`, `setup-node`) to `@v5`.

### Fixed

- Fixed stacked modular stair climbing, interior/exterior storey parity, cutaway partition & lower-shell solidity, door rendering/inward-swing alignment, furniture collision, and object-space face-locked 2D textures.
- Preserved medieval village wells (`withybrook`) clear of infill rows and civic plaza flora-only cleanup (`packages/bundled/src/world-kits.ts`, `apps/web/src/lib/world/open-world.ts`).
- Hid the inline TopBar `.speed-pill` on narrow mobile viewports (`<= 860px`) so it no longer pushes `view-mode-trigger` beneath the `Phone` button (`apps/web/src/components/TopBar.svelte`).
- Stopped saturated fire incident events from re-emitting redundantly (`mods/building/src/incidents.ts`) and replaced `parts.flatMap` with a pre-allocated loop in `SaveStore.read()` so 60-day saves write/read/load in `< 300 ms` (`276 ms` / `288 ms`).
- Aligned 2 stale assertions in `apps/web/test/wave25-rendering-polish.test.ts` with intentional `21be438` exterior-shell and interior-door behavior.

## [0.10.0-alpha.8] - 2026-12-27

### Added

- **Cohesive Seamless Walk-In Interiors & Era Modular Buildings (`apps/web`, `packages/bundled`).**
  - Unified 100% of town buildings (including rail depots and infill apartments) under modular `BuildingBlueprint`s with 3-tier LOD (`far`/`mid`/`near`), hinged inward-swinging doors, `RoomSlotSolver` furniture & worktop surfaces, stairwells with walkable ramps, indoor rain/snow masking, live tabletop board/card games, bought furniture (`home.furnish`/`home.unfurnish`), indoor stains/wet footprints, indoor flight blocking, and upper-storey save height restoration.
- **Wave 2.6 — 2D 360° Rotation & Cutaway Polish (`apps/web`).**
  - Separated plinth and floor slabs, tightened diagonal cutaway culling, fixed multi-storey `orderFrom` depth sorting (zero bleed-through across all 8 angles and Level 1 cutaways), added indoor gaze lock, cleaned up street pill hygiene, sank foreground obstructing buildings, and added the `view-2d-rotation.test.ts` regression suite.

### Fixed

- **Simulation, Autosave & Stability Fixes (`mods/core-life`, `mods/industry`, `mods/governments`, `mods/social`, `mods/building`, `apps/web`).**
  - Batched hourly/12-hourly `body.hair.batch` ticks and marked 5 periodic full-state overwrite events (`body.hair.update`, `body.hair.batch`, `medical.update`, `vitals.update`, `building.incident`) as `noise: true` (cutting 60-day compacted logs roughly in half).
  - Deferred `pinTownPlan` and made `isOnStreet()` lazy in Text mode so 60-day browser autosave drops to ~34 ms; deduplicated modular building stations (`bldg:`) and scoped `houseStationsNear` to the active building footprint; restored `Go back inside` door prompt and one-shot front-facing camera reset on building entry.
  - Isolated ruined-world patrols and `industry` workers into hidden non-public workplaces, stopped heir/estate bot-spam, restored falling-tree damage on walkable buildings, masked turf under walkable buildings, fixed `eastfield.range` `stepOutside()`, and tightened traffic spacing.

### Added (Earlier in Wave)

- **Full 13-Pack Authenticity Audit & 5 Dedicated Era `WorldKit`s (`packages/bundled`, `scripts/audit-packs.mjs`, `mods/eras`, `mods/transport`, `apps/web`).**
  - **5 Dedicated `WorldKit`s & `trafficModeOf` (`packages/bundled/src/world-kits.ts`, `map-svg.ts`):** Added `primitive` (`PlannedKit`), `industrial`, `steampunk`, `solarpunk`, and `arcane` kits with `TrafficMode` resolution and distinct town-map fills.
  - **All 13 Built-In Packs Audited (`mods/eras/src/*.ts`, `mods/{city,town,aldermere,wrenfield,farlight}/src/index.ts`):** Enforced symmetric setting-to-setting conflicts, authentic `worldKit`s, and explicit default `WorldProfile` palettes across every built-in setting.
  - **Automated Pack Audit (`packages/bundled/src/pack-audit.ts`, `scripts/audit-packs.mjs`, `check-pack.ts`):** Added `npm run pack:audit` CLI, hard Vitest gate (`packages/bundled/test/pack-audit.test.ts`), and non-blocking community pack advisory warnings (`auditJsonPackCoherence`).
  - **Era Outdoor Architecture (`apps/web/src/lib/world/era-buildings.ts`, `open-world.ts`):** Added Neolithic mudbrick/hide huts & firepits, brick foundry mills/smokestacks & coal-gas lamps, riveted-brass verdigris domes, mass-timber solarpunk buildings with rooftop PV solar panels, vine trellises, wind spires, green bike lanes & solar shade pergolas, and ashlar/crystal-spire arcane halls.
  - **Era Street Traffic & Vehicles (`apps/web/src/lib/world/street-traffic.ts`, `mods/transport/src/index.ts`):** Replaced modern cars/lights with horse carriages (~85%) & rare steam wagons (~15%) (`industrial`), brass carriages & steam wagons (`steampunk`), animated cyclists & solar micro-EV pods (`solarpunk`), aether-skiffs (`arcane`), vintage sedans (`new-foundry`/`oakridge`), and zero traffic (`primitive`/`medieval`). Added `VehicleDef.eras` filtering and 6 era-authentic vehicles (`draisine`, `horse-carriage`, `steam-wagon`, `cargo-ebike`, `solar-pod`, `vintage-sedan`).
  - **Historical Cobblestone/Flagstone Roads & Period Standpipes (`apps/web/src/lib/world/open-world.ts`, `water-props.ts`, `water-scene.ts`):** Removed modern painted dashed lane lines from `industrial`, `steampunk`, and `arcane` roads, added procedural cobblestone setts (`industrial`/`steampunk`), ashlar flagstones with subtle ley-seams (`arcane`), dedicated wider emerald bike lanes (`solarpunk`), and swapped modern red fire hydrants for cast-iron `hand-pump`s (`industrial`/`steampunk`), `eco-standpipe`s (`solarpunk`), and `arcane-cistern`s (`arcane`).
  - **Upright Horse Carriages, Anti-Jam Era Traffic & Historical Utilities (`apps/web/src/lib/world/street-traffic.ts`, `packages/bundled/src/traffic.ts`, `mods/eras/src/{ironbridge,brassworks,highspire,sunreach}.ts`, `water-props.ts`):** Rebuilt horse-drawn carriages, steam wagons, cyclists, and solar pods with true upright `{ s: 'ball' }` spoked wheels and sculpted 4-legged horses; capped historical traffic density (`9` in steam/steampunk/arcane, `18` in solarpunk) with wider spacing and anti-deadlock release; removed the anachronistic electric power grid from `ironbridge` (keeping coal-gas works + steam-fired pumping cisterns); buried overhead utility lines in `brassworks`, `highspire`, and `sunreach`; and added `brick-water-tower`, `brass-water-tower`, `timber-water-tower`, and `arcane-water-tower` variants.
  - **Era Railways, Station Depots & Live Multi-Car Trains (`apps/web/src/lib/world/rail-props.ts`, `open-world.ts`, `station-movers.ts`, `packages/bundled/src/map-svg.ts`, `mods/transport/src/index.ts`):** Added east-west rail corridors with ballast/green-sedum tracks, era-matched depots, live animated multi-car consists (`industrial` 1825 steam locomotive + coal tender + coaches with steam puffs, `steampunk` brass Pullman, `solarpunk` solar-roof light rail, `arcane` ley-rail, `vintage`/`modern` commuter trains), Town Map rail lines, and playable `train` travel mode (suppressed on primitive/medieval/ruined/off-world kits).
  - **Dedicated Primitive Interiors (`apps/web/src/lib/world/scene-plan.ts`, `room-architect.ts`, `house-furnish.ts`, `room-themes.ts`):** Replaced modern/medieval indoor props in `primitive` huts with stone-ringed hearth firepits, straw sleeping furs, clay jars, reed baskets, and log stools while suppressing TVs/screens, thermostats, radiators, modern plumbing, bookshelves, and electric lamps.

- **Collision-Free `RoomSlotSolver` & Era/Pack-Faithful Interior Styling (`mods/core-life`, `apps/web`, `templates/pack`).**
  - **Deterministic `RoomSlotSolver` (`apps/web/src/lib/world/room-slot-solver.ts`, `room-architect.ts`, `mod-hooks.ts`):** Builds exact AABB occupancy from existing furniture props and doorway keep-out zones so external props, charging alcoves, and watch-party guests snap cleanly into collision-free slots (`findWallSlot`, `findOpenFloorSlots`, `findOverlappingPairs`) instead of hardcoded coordinates. Upgrades watch-party guest figures to proportioned multi-part characters facing the screen.
  - **`WorldProfile.atmosphere` Room Palettes (`mods/core-life/src/world-profile.ts`, `WorldStage3D.svelte`, `templates/pack/living-world-showcase.json`):** Extends `WorldAtmosphere` with optional `floorHex`, `wallHex`, `trimHex`, `ceilingHex`, `rugHex`, `wallFinish`, and `floorKind` across all 5 eras and custom packs (giving Medieval timber/oak, Industrial stone/brass, Arcane indigo/gilt flagstones, Sci-Fi composite deck tiles, and Solarpunk sunlit emerald/ivory pavilion rooms).
  - **Zero-overlap unit tests (`apps/web/test/room-slot-solver.test.ts`):** Verifies deterministic AABB zero-overlap across walls, doorways, external furniture, and guests alongside all 5 era palettes and the `solarpunk-frontier` showcase pack.

- **Rich Declarative Drawer Widgets, Universal Pack Studio UI, External `[E]` Interactables, Era Ambient Particles & Watch-Party Presence (`packages/bundled`, `mods/core-life`, `apps/web`).**
  - **Source-neutral `EditionControlDrawer` widgets (`packages/bundled/src/edition.ts`, `apps/web/src/components/EditionControlDrawer.svelte`):** Added `'meter'`, `'chips'`, `'cards'`, `'json-import'`, and `'json-export'` field kinds so optional add-ons render rich progress bars, interactive multi-toggle tag matrices, sub-card inventories, and `.json` file import/export inside the existing drawer with zero Base leaks and zero new `SLOTS.me` panels.
  - **Universal Pack Studio tabs (`apps/web/src/components/PackStudio.svelte`):** Exposed `worldProfile`, `business`, `civicLaw`, `mediaChannel`, and `movieReel` in the Pack Studio drafter with dedicated `Businesses`, `Laws`, `Channels`, and `Reels` tabs.
  - **Contextual `[E]` Interactable Registry (`mods/core-life/src/bio-extensions.ts`, `apps/web/src/lib/world/{interactables,street.svelte}.ts`):** Added `registerExternalInteractable` / `unregisterExternalInteractable` / `externalInteractablesOf` exposed on `window.__LIFESIM_MOD_API__` with `roleTags`, `roomKinds`, `furnitureId`, and strict `adultOnly` gating.
  - **Era Ambient Particles, Interaction SFX & Watch-Party Guests (`apps/web/src/lib/world/{atmosphere-particles,atmosphere-audio,room-architect}.ts`, `WorldStage3D.svelte`):** Added pooled `THREE.Points` era ambience (`medieval` embers, `industrial` steam, `modern` dust, `arcane` ley-motes, `scifi` holo-dust), muted-by-default `playChime` interaction SFX, and visible in-room watch-party guest figures in Living Rooms when a party is active.

- **Unified `WorldProfile`, Universal Modpack Extensions, Persistent Town NPC Immersion & Era-Morphing 3D Screens (`mods/core-life`, `mods/industry`, `packages/bundled`, `apps/web`).**
  - **Unified `WorldProfile` & Semantic Auto-Binding (`mods/core-life/src/world-profile.ts`):** Single authoritative `WorldProfile` (`eraFamily`, `vocabulary`, `capabilities`, `atmosphere`) persisted in `world.flags.worldProfile` with non-destructive missing-pack fallback (`resolveMissingPackFallback`). Replaces all 7 duplicated `infer*Era` helpers (`media-studio`, `industry/catalog`, `social/households`, `animals/husbandry`, `governments/diplomacy`, `transport/mechanics`, `water/sanitation`) and gracefully degrades capabilities when optional mods are absent. Adds zero-config semantic place-role auto-binding (`resolvePlaceRoles`, `placesMatchingRole`) across `venue`, `pharmacy`, `workshop`, `court`, `stage`, `market`, `sanitation`, `lodging`, `park`, and `clinic` plus explicit `worldBindings` overrides.
  - **Extended `lifesim-pack` Schema, Validator & Pack Studio (`packages/bundled/src/{packs,check-pack,pack-studio}.ts`, `templates/pack/living-world-showcase.json`):** Supports `worldProfile`, `worldBindings`, `businesses`, `laws`, `mediaChannels`, `mediaGenres`, and `movieReels` (strictly rejecting `adultOnly: true` in Base packs), validates custom pack districts & bindings in `checkPack`, adds offline Pack Studio drafters, and ships the reference `solarpunk-frontier` showcase pack.
  - **Persistent Town NPC Immersion (`mods/core-life/src/npc-immersion.ts`, `ai-continuity.ts`, `mods/industry/src/businesses.ts`):** Adds deterministic 18+ **Watch Parties** (`hostNpcWatchParty`) with real resident reactions and relationship gains, recurring business regulars (`recordBusinessRegularVisit` in `stepOwnedBusinesses`), and enriched AI continuity notes respecting `discreetPersona`.
  - **Era-Morphing 3D Screens & Zero-Asset Atmosphere Audio (`apps/web/src/lib/world/{room-architect,atmosphere-audio}.ts`, `WorldStage3D.svelte`, `ScreenTheaterModal.svelte`):** Morphs live `world_tv_screen_live` housings automatically across `stage-board` (medieval), `magic-lantern` (industrial), `widescreen-tv` (modern), `scrying-mirror` (arcane), and `holo-wall` (sci-fi), adds the NPC Watch Party guest invite picker & live reaction chips to `ScreenTheaterModal`, and introduces optional muted-by-default procedural WebAudio soundscapes (`WorldAtmosphereAudio`).

- **Living economy, civic justice, adult households, livestock ecology, trade caravans & living town map (Slices 1–4; `@lifesim/mod-industry`, `@lifesim/mod-bank`, `@lifesim/mod-governments`, `@lifesim/mod-social`, `@lifesim/mod-home`, `@lifesim/mod-animals`, `@lifesim/mod-farming`, `@lifesim/mod-timber`, `apps/web`).**
  - **Player-owned businesses & financing (`mods/industry/src/businesses.ts`, `mods/bank`):** Buy or lease era-matched storefronts, workshops, facilities, farmsteads, and extension venues across all 5 eras; finance via `businessLoanOffer` / `takeBusinessLoan`; hire/shift/dismiss adult (18+) NPCs (`business.hire`, `business.fire`, `business.set-policy`); adjust retail markups (`0.85×..1.35×`), link wholesale supply contracts, review a rolling 14-day P&L ledger in the new **Businesses** tab on `OwnershipHub.svelte`, and interact with era signboards & working staff (`[E] Manage business`). Exposes source-neutral extension registries (`registerBusinessTemplate`, `registerExternalShopStock`, `registerExternalPriceModifier`) on `window.__LIFESIM_MOD_API__`.
  - **Civic lawmaking, live Council motions & 5-era justice (`mods/governments/src/{justice,laws,patrols}.ts`):** Adds `sanitation` and `trade` tariff laws, live Thursday Council motions with speech sway and deterministic votes, 5-era tribunals (*Magistrate's Court*, *Alderman's Assize*, *Municipal Court*, *Arcane Conclave*, *Station Tribunal*), fines, contested hearings, smuggling tension, peacekeeping bounties, and procedural court/obelisk/kiosk props (`[E] Attend hearing / Check docket`).
  - **Adult partnerships, shared households, adult heirs & gathering rumors (`mods/social/src/{households,gossip}.ts`, `mods/home/src/index.ts`, `mods/core-life/src/{town-life,ai-continuity}.ts`):** Strictly enforces `ADULT_AGE = 18` on every partner, roommate, protégé, found-family member, and designated heir. Adds 5-era commitment ceremonies (*Handfasting*, *Civic Betrothal*, *Civil Marriage*, *Ley-Binding*, *Star-Vow*) with procedural arches, calendar anniversaries, shared household budget pool & chore rotation, clean estate succession, deterministic gathering-driven rumor propagation, and enriched `Home` / `People` rumor digests.
  - **Barns, livestock ecology, trade caravans & living town map (`mods/animals/src/husbandry.ts`, `mods/farming/src/beds.ts`, `mods/timber/src/index.ts`, `mods/industry/src/caravans.ts`, `apps/web/src/components/ExteriorMap.svelte`):** Adds era-matched barns/paddocks, vet care (`animals.treat`), pasture grazing & manure → `farm-compost`, adult livestock acquisition, backward-compatible soil fertility & crop-rotation bonuses, `forestCanopyDensity`, scheduled 5-era trade caravans with wholesale trade & escort contracts, and live filterable living-world map pins with a collapsible **Town Ledger** drawer in `ExteriorMap.svelte`.

- **Living residents, scheduled town gatherings, ambient chatter, dialogue context & NPC gardening/foraging (`@lifesim/mod-core-life`, `@lifesim/mod-farming`, `@lifesim/mod-foraging`).**
  Brings towns to life with deterministic weekly gatherings, prioritized street chatter bubbles, live dialogue continuity notes, fire/storm reactions, and non-destructive NPC tending/foraging
  (`mods/core-life/src/{town-life,world-calendar,ai-continuity,index}.ts`, `mods/farming/src/index.ts`, `mods/foraging/src/index.ts`, `packages/bundled/src/index.ts`,
  `apps/web/src/lib/world/{gathering-props,open-world,residents,interactables,street.svelte}.ts`, `apps/web/src/components/world/SpeechBubbles.svelte`):
  - **Scheduled gatherings & `core-life.town-life` option (`living` / `quiet` / `off`):** Schedules **Sunday Market Day** (`08:00–15:00`) and **Thursday Town Council Debate** (`16:00–20:00`,
    also added to `BUILTIN_CALENDAR_EVENTS` as `cal.council-debate`) deterministically without mutating `game.rng`. Joining (`core-life.join-town-gathering` or `[E] Join Market Day` /
    `[E] Join Council Debate`) boosts social/fun, adds familiarity with attending neighbors, gifts `ing.berries` on Market Day, and logs unique **Lore Codex** entries.
  - **Ambient chatter, dialogue mood notes & fire/storm reactions:** Prioritizes `fire → storm → market-day → council-debate → supply-shortage → sanitation → garden/forage/daily` lines in
    `world.flags.townLife` (20-min TTL, max 6 entries; 2 new per 15 min in `living`, 1 in `quiet`). Renders subtle `.bubble.ambient` speech bubbles with a 7.5 s readability floor in `SpeechBubbles.svelte`,
    appends up to 3 `townMoodNotes` into `buildAiContinuityContext` surroundings, gathers attendees around spawned stall/podium props, and steps residents outside burning non-open-air buildings (`watching the fire nervously`).
  - **NPC gardening & foraging:** Adds `farming.npc-garden` / `farming.npc-tend` (`npcTendPublicBeds`) tending dry or weedy unowned public farm beds while strictly sparing player-owned homes, places, and beds,
    and `foraging.npc-gather` / `foraging.npc-gather-tick` (`npcForageTick`) using `diceFor` to grant 1 seasonal edible wild plant during calm daytime without depleting `world.flags.foraged`.

- **Cesspits, privies, septic vaults, and realistic 4-stage sewage treatment chains (`@lifesim/mod-water`, `@lifesim/mod-farming`).**
  Adds era-matched sanitation sites, composting, biogas recovery, reclaimed water storage, groundwater fouling links, and farm fertilizer boosts across
  medieval, industrial, modern, arcane, and sci-fi settings
  (`mods/water/src/{sanitation,index}.ts`, `mods/farming/src/{beds,index}.ts`, `packages/bundled/src/index.ts`,
  `apps/web/src/lib/world/{water-props,water-scene,open-world,world-controller,interactables,street.svelte}.ts`):
  - **Deterministic sanitation simulation & `water.sanitation` option (`gentle` / `realistic` / `off`):** Spawns one `san:<district>` site per non-void district
    (including `highspire` and `farlight` grounds) via `water.sanitation` events without touching `game.rng`: `privy-cesspit`, `septic-tank`, `treatment-works`,
    `rune-cistern`, or `bio-reclaimer`. Unemptied cesspits accumulate fill and odor; in `realistic` mode, overflows trigger `foul:<district>` groundwater boil-water notices.
    Power cuts or backed sewers stall piped works until cleared.
  - **5 items, 4-stage processing & farm compost loop:** Registers `raw-sludge`, `compost-fertilizer` (`fertilizer`), `reclaimed-water`, `biogas-canister`, and
    `quicklime-sack`. Players can `Empty cesspit / pump septic` (quicklime cuts hygiene penalty and yields compost), `Compost sludge into fertilizer`,
    `Run sewage treatment stage` across 4 stages (harvesting compost, reclaimed water, biogas & **Lore Codex** entries), pour `reclaimed-water` into home storage,
    and spread fertilizer on beds (`farming.fertilize`: **+35%** growth & yield for 5 days).
  - **Procedural 2D/2.5D/3D props, live movers & extended `water.net` panel:** Renders `privy-cesspit`, `septic-tank`, `aeration-basin`, and `rune-cistern`
    on collision-/road-free outdoor aprons with rising aeration bubbles, amber biogas flares, orbiting rune purification motes, odor wisps, overflow foul puddles,
    `[E]` prompts, and a new Sanitation status row inside the existing `water.net` panel (zero new `SLOTS.me` panels).

- **Realistic vehicle mechanics, upgrades, custom paint, manufacturing, and era-matched workshops (`@lifesim/mod-transport`).**
  Extends owned vehicles with component wear, fuel/battery management, aftermarket tuning & visible hardware overlays, custom finishes, supply-chain vehicle assembly,
  and 5-era outdoor workshop bays across medieval, industrial, modern, arcane, and sci-fi settings
  (`mods/transport/src/{mechanics,index}.ts`, `packages/bundled/src/index.ts`,
  `apps/web/src/lib/world/{garage-props,open-world,station-movers,street-things,interactables,street.svelte,world-controller}.ts`):
  - **Deterministic wear, fuel/battery & `transport.mechanics` option (`gentle` / `realistic` / `off`):** Registers `skill.mechanics` and tracks `engine`, `chassis`,
    `brakes`, `tires`, `fuel`, `battery`, and `odometerKm` via `applyTripWear` (never touching `game.rng`). `rideCheck` blocks driving out-of-fuel or seized cars when
    mechanics are enabled; `serviceVehicle` restores components (discounted by carried `machine-parts`, `lubricant-oil`, or `steel-plate`) and `refuelVehicle` prefers
    carried `refined-fuel` / `distilled-aether` canisters over cash.
  - **Upgrades, custom paint & supply-chain manufacturing:** Adds 6 `VEHICLE_MODS` (`turbo-tune`, `heavy-brakes`, `reinforced-chassis`, `offroad-tires`, `cargo-rack`,
    `efficiency-kit`) feeding `vehiclePerformanceOf` multipliers and visible `vehicleModOverlayParts`, 7 `VEHICLE_PAINTS` hex finishes, and 6 era-matched
    `VEHICLE_BLUEPRINTS` (`wooden-cart`, `steam-runabout`, `custom-roadster`, `utility-pickup`, `ley-glider`, `hover-buggy`) assembled from real `@lifesim/mod-industry`
    parts with **Lore Codex** entries (`vehicle-built:<id>:<day>`).
  - **5-era outdoor workshops, live movers & extended `transport.rides` panel:** Renders `Wainwright Forge`, `Steam Coachworks`, `Auto Garage`, `Artificer Bay`, and
    `Rover Hangar` bays prioritizing `vehicles:*` / `workshop` / `smithy` / `driving-school` doors before `warehouse`, emits welding/forge/rune spark movers, wires `[E]`
    `Service`, `Refuel`, `Upgrade`, and `Build custom vehicle` prompts (`workshop:` beside tokens unlock outdoor tuning/painting), and enriches the existing `transport.rides`
    panel with condition %, fuel %, odometer, and mod count (zero new `SLOTS.me` panels).

- **Real supply chains, immersive shop stockrooms, warehouses, mining/oil/lumber processing, and persistent workers (`@lifesim/mod-industry`).**
  Introduces a new setting-free workspace mod powering era-themed extraction, processing, warehousing, real backroom shop inventory, and visible supply-chain
  facilities across medieval, industrial, modern, arcane, and sci-fi settings
  (`mods/industry/src/{catalog,supply,index}.ts`, `mods/core-life/src/{index,trade-goods}.ts`, `mods/building/src/classes.ts`,
  `packages/bundled/src/{index,shopping,pose-rig}.ts`, `apps/web/src/lib/world/{industry-props,prop-parts,scene-plan,open-world,station-movers,world-controller,interactables,street.svelte}.ts`,
  `apps/web/src/components/StorefrontPop.svelte`):
  - **Era-themed supply chains & 28 industrial items:** Adds mines/quarries (`raw-ore`, `coal-seam`, `limestone`, `raw-crystal` → `iron-ingot`, `steel-plate`,
    `cement-bag`, `refined-crystal`), oil refineries / pitch works / aether distilleries (`crude-oil` → `refined-fuel`, `lubricant-oil`, `plastic-pellets`,
    `bitumen`, `distilled-aether`), sawmills (`raw-timber` / `log` → `debarked-log` → `lumber-plank`, `structural-beam`, `wood-pulp`, `charcoal-sack`),
    factories (`machine-parts`, `glass-pane`, `electronics-kit`, `packaged-goods`), and warehouses (`supply-pallet`).
  - **Shop stock hook & `economy.supply` option (`living` / `strict` / `abundant`):** Adds the setting-free `shop-stock` registry in `core-life` wired into
    `core-life.buy`, `core-life.sell-goods`, and `checkoutShoppingCart`; `living` applies dynamic `price-modifiers` shortage surges (`+8%` / `+18%` / `+25%`),
    `strict` enforces hard stock-outs, and `abundant` keeps stock unlimited.
  - **Persistent workers, power/fire coupling & player blueprints:** Spawns deterministic `industry.worker.*` NPCs via `Rng.fromSeed` (never touching `game.rng`)
    with era-matched coveralls in `pose-rig.ts`, pauses modern/industrial/sci-fi facilities during district power cuts or active fires, adds player-buildable
    `bp.sawmill`, `bp.refinery`, and `bp.warehouse` blueprints (`13` total), and preserves exact `SLOTS.me` panel IDs.
  - **Outdoor facility props, live movers & dynamic shelf fullness:** Renders all 5×5 era facility props, rocking pumpjack / rising vapor / kiln-steam movers,
    `pallet-rack` and `goods-shelf` fullness scaling with `stockRatio`, `[E]` operate/inspect prompts, and per-item stock badges inside `StorefrontPop.svelte`.

- **Buildings as Real Structures — town building & house hazards, real ignition triggers, carryable fire tools, era-matched utility-coupled fire brigades, and live effects.**
  Extends structural wear, gutter dampness, fires, and repairs to both player-built `House`s and town venues (`world.places`) across modern, industrial,
  medieval, arcane, and sci-fi settings in 2D, 2.5D, 3D, Text, and VN
  (`mods/building/src/{incidents,house,index,work}.ts`, `packages/bundled/src/index.ts`,
  `apps/web/src/lib/world/{hazard-props,house-scene,open-world,station-movers,world-controller,interactables,street.svelte}.ts`):
  - **Unified building incidents & real ignition triggers (`mods/building/src/incidents.ts`):** Tracks `fire`, `cause`, `damp`, `gutterBlocked`, `charred`,
    and dispatched `brigade` state on `world.flags.buildingIncidents` via replay-safe `building.incident` events using `diceFor` (never perturbing `game.rng`).
    Wires storm lightning, soot-clogged lit hearths, active gas leaks, electrical trade faults, and stove flare-ups — strictly gated by `building.fire` /
    `building.wear` with sleep-grace protection so a player's home never silently ignites while asleep.
  - **Carryable fire tools & era-matched utility-coupled brigades:** Registers `fire-extinguisher`, `water-bucket`, `frost-ward-vial`, and `halon-suppressor`
    (`fire:douse`), plus `brigadeStyleFor` (`fire-engine`, `steam-pumper`, `bucket-cart`, `arcane-ward`, `foam-rover`) checking `worldKit`, `techAge`,
    `techTimeline`, and `magicLevel`. Modern/industrial brigade ETA & fee couple directly to `mods/water` mains (`dryAt` tank fallback vs live hydrants) and
    `works = 'well'` street maintenance; logs major rescues to the **Lore Codex** (`fire-rescue:<placeId>:<day>`).
  - **Procedural brigade rigs, hazard overlays & live movers (`hazard-props.ts`, `house-scene.ts`, `open-world.ts`, `station-movers.ts`):** Renders parked
    5-era brigade rigs, flickering roof flames, charred scorch patches, damp wall stains, overflowing gutter water streaks/drips, wind-bent smoke plumes, and
    parabolic water/foam/frost-ward spray arcs in 2D/2.5D/3D with live `[E]` `Douse fire`, `Call brigade`, `Clear clogged gutter`, and `Repair damage` prompts.

- **Living towns, persistent patrol guards, inter-area trade diplomacy, and reactive civic streets.**
  Turns governance, law choices, and diplomacy into visible street atmosphere, persistent patrol NPCs, and dynamic market prices across modern, industrial,
  medieval, arcane, and sci-fi settings in 2D, 2.5D, 3D, Text, and VN
  (`mods/core-life/src/index.ts`, `mods/governments/src/{diplomacy,patrols,index}.ts`, `packages/bundled/src/{index,pose-rig}.ts`,
  `apps/web/src/lib/world/{prop-parts,power-scene,open-world,interactables,street.svelte}.ts`, `apps/web/src/components/StorefrontPop.svelte`):
  - **Persistent era-matched patrol guards (`mods/governments/src/patrols.ts`, `pose-rig.ts`):** Spawns deterministic `Character` NPCs (`patrol.<area>.<slot>`)
    per governed area using `Rng.fromSeed` (never perturbing `game.rng`) — 1 guard normally, 2 under `order = 'strict'` — with safe split overnight routines
    (`00:00–05:00` and `23:00–23:55`), faction-tinted uniforms (`Town Watch`, `Constable`, `Arcane Warden`, `Station Security`, `Patrol Officer`),
    and actions `governments.ask-patrol`, `governments.report-trouble`, and `governments.read-notices`.
  - **Warn-first curfew, arms & brawl encounters:** Upgrades `governments.curfew` from random blind citations to `checkPatrolEncounter` with a first-warning
    grace window (escalating to citation after 30 min if lingering), friendly passes for befriended officers (`familiarity >= 40 && affection >= 25`),
    warn-first `arms = 'banned'` checks, and brawl intervention narration.
  - **Inter-area diplomacy & dynamic shop pricing (`mods/governments/src/diplomacy.ts`, `mods/core-life/src/index.ts`, `StorefrontPop.svelte`):**
    Adds the setting-free `price-modifiers` registry + `effectiveItemPrice(game, place, item)` (clamped `0.4..2.5`), wires `governments.diplomacy`
    (`trade-pact` `0.85×`, `neutral` `1.0×`, `tariff` `1.20×`, `embargo` `1.35×`, with canonical neighboring partners for single-area packs), logs
    `treaty:<pairKey>` entries in the **Lore Codex**, and displays active treaty pricing badges inside `StorefrontPop.svelte`.
  - **Visible civic street props & `works = 'none'` neglect (`prop-parts.ts`, `power-scene.ts`, `open-world.ts`, `interactables.ts`, `street.svelte.ts`):**
    Adds `notice-board` (`[E] Read town notices`), faction-tinted `banner-pole`, glowing curfew `law-post` beacons, `trade-stall` canopies under active
    Trade Pacts, and cracked neglect slabs + deterministic ~60% street-lamp dimming when `works = 'none'`. Anchors civic props on `civic`/`government`/`town-hall`/`council`/`square`/`plaza`/`market`/`hall`
    doors without touching `sitesOf` ordering.
  - **Extended `governments.here` panel (`SLOTS.me`):** Adds **Patrols**, **Market**, and **Treaties** rows in place with zero new `SLOTS.me` panel IDs.

- **Animated rocket & Aether-Barque liftoffs / retro-touchdowns, built-in dome hydroponic grow bays & moonlit ley-terrariums, and autonomous daily colony loop.**
  Adds live launch spectacle and self-sustaining off-world colonies with sci-fi and arcane parity across 2D, 2.5D, 3D, Text, and VN
  (`mods/spacecraft/src/{colonies,index}.ts`, `packages/bundled/src/index.ts`,
  `apps/web/src/lib/world/{launch-anim.svelte,rocket-props,station-movers,space-props,house-furnish,house-scene,open-world,world-controller,interactables,street.svelte}.ts`,
  `apps/web/src/lib/session.svelte.ts`, `apps/web/src/components/world/WorldStageOverlays.svelte`, `apps/web/src/components/SpaceChart.svelte`):
  - **Unified animated launches, venting & retro-touchdowns (`launch-anim.svelte.ts`, `station-movers.ts`, `rocket-props.ts`):** Adds rune-free deterministic
    liftoff (`6 s`) and retro-touchdown (`4 s`) curves driving `launchMovers` in 2D/2.5D/3D with ambient cryogenic venting / arcane sigil motes on fueled pads,
    dynamic exhaust plumes / lift-sigil wake rings, rolling flame-trench smoke rings, and a non-blocking telemetry banner (`[Skip]`) inside `WorldStageOverlays.svelte`.
    `house-scene.ts` and `open-world.ts` pass `omitVehicle = true` during active liftoff/ascent so there is zero double-rocket overlap.
  - **Hydroponic Grow Bays & Moonlit Ley-Terrariums (`space-props.ts`, `house-furnish.ts`, `colonies.ts`):** Automatically furnishes completed sci-fi
    `habitat-dome`s with a 3-tier LED `hydro-bay` and arcane/crystal domes with a `ley-garden`. Adds edible off-world crops (`hydro-greens`, `martian-tubers`,
    `starlight-herb`, `moonberry`) and daily `spacecraft.harvest-hydroponics` (`[E]` in-world or from `SpaceChart`).
  - **Autonomous daily colonist loop & Colony Pantry (`mods/spacecraft/src/colonies.ts`):** Daily replay-safe tick trickles `+15` ISRU/Aether Charge credits
    and `+1` crop per settled colonist into `world.flags.colonyPantry` (initialized on first settle day so no instant day-0 double payout), registers colony
    `living-acts`, and lets `engineer` / `arcanist` colonists auto-seal `habitat-dome` pressure breaches using stocked `hull-patch` / `crystal-seal` items.
    Adds `SpaceChart.svelte` **Active Colonies** digest (daily rate, pantry crops, patches, Harvest/Collect/Stock buttons) and a **Watch Liftoff** replay button
    with zero new `SLOTS.me` panels.

- **Pressurized surface rovers & Arcane Ley-Carriages, crewed missions & off-world habitat colonists, and ISRU refineries / Crystal-Aether Crucibles.**
  Turns off-world landings and realm crossings into a complete colony-exploration loop with full sci-fi and arcane parity across 2D, 2.5D, 3D, Text, and VN
  (`mods/spacecraft/src/{rovers,crew,isru,rockets,index}.ts`, `mods/building/src/index.ts`, `packages/bundled/src/{index,space-kits}.ts`,
  `apps/web/src/lib/world/{space-props,vehicles,street-things,open-world,house-scene,world-controller,street.svelte,interactables}.ts`,
  `apps/web/src/components/SpaceChart.svelte`):
  - **Pressurized Surface Rover & Arcane Ley-Carriage (`mods/spacecraft/src/rovers.ts`):** Self-contained off-world vehicles with `sealed: true` cabin air
    (registered in `air-supplies`), solar/pad/ley hourly recharge (`spacecraft.colony-tick`), free deployment from matching lander bays or owned vehicles,
    and procedural 2D/2.5D/3D geometry (`surface-rover`, `ley-carriage`) with `[E]` board/park and expanded landmark sampling reach (`7.5 m`) from the cab.
  - **Crewed missions, portal companions & habitat colonists (`mods/spacecraft/src/crew.ts`, `rockets.ts`):** Invite eligible known NPCs up to `crewCap - 1`
    via `spacecraft.crew-invite` (and `portalCrew` companions through `realm-portal` arches); crew automatically receive vacuum suits or air-ward charms,
    record shared memories and bonds, and can be settled inside completed `habitat-dome` structures (`spacecraft.settle-colonist`) to persist across return
    burns and boost local ISRU/survey yields (`+25%` per colonist, up to `+75%`).
  - **ISRU Refinery & Crystal-Aether Crucible (`mods/spacecraft/src/isru.ts`):** Places visible `isru-refinery` (lunar/Martian) and `aether-crucible`
    (fey/crystal-lunar) stations at outposts and beside completed `habitat-dome` structures with `[E]` prompts. Harvest `regolith-ore` / `aether-dust`,
    refine feedstock or landmark samples into local `isruReserves` launch fuel credits (automatically applied in `fuel-stage` and restored on `abort-mission`),
    synthesize `o2-canister` / `aether-ward-vial` (`air:none`), and sinter `hull-patch` / `crystal-seal` (`space:repair`, consumed by `building.patch-breach`).
  - **`SpaceChart` Mission Control UI:** Adds toggleable Crew Roster (`1 + N / crewCap`), local ISRU/Aether Tank reserve chip, net ISRU-discounted fuel
    breakdown, rover status/deploy button, and habitat colonist settle/display chips without adding any new panels to `SLOTS.me`.

### Fixed

- **Martian landing-pad z-fighting (`apps/web/src/lib/world/open-world.ts`):** Lifted `layPad` slab layers from `0.004–0.012 m` to `0.02–0.08 m` so grazing
  2.5D/3D depth precision never bleeds the orange trim band diagonally across the pad interior.

- **Per-ground planet & realm visual kits, explorable surface landmarks & history ruins, and visible staged rockets / Aether-Barques on launch pads.**
  Ensures every moon, alien world, orbital station, and magical realm renders and plays distinctly the moment a player lands or steps through a
  portal (`mods/core-life/src/{grounds,landmarks,ages,lines,climate,index}.ts`, `packages/bundled/src/{space-kits,world-kits,universe-gen,world-map-chunks,map-svg,index}.ts`,
  `mods/spacecraft/src/rockets.ts`, `mods/eras/src/{highspire,glimmerfell}.ts`, `mods/building/src/{parts,house,classes,index}.ts`,
  `apps/web/src/lib/world/{rocket-props,space-props,prop-parts,open-world,house-scene,house-furnish,room-themes,scene-plan,room-architect,street-traffic,interactables,street.svelte}.ts`,
  `apps/web/src/components/{ExteriorMap,SpaceChart,UniverseBuilder}.svelte`):
  - **Distinct `lunar`, `martian`, and `fey` kits & `GroundLand` extensions:** Extends `WorldKitId` / `WORLD_KITS` with `lunar`, `martian`, and `fey`
    planned kits and extends `GroundLand` backward-compatibly with `grows?: 'shelves' | 'caps' | 'none' | 'crystals'`, `builds?: 'drums' | 'shells' | 'domes' | 'spires'`,
    and `craters?: boolean`. Wires matching kits onto `Luna`, `Ares (Mars)`, `Aurelia Moon-Sanctum`, `Feyspire Glade`, and `generateStarSystem` bodies.
    Fixes `mapDistrictChunks` so unplaced districts stay isolated inside their own `GROUND_SPAN` chunk band per ground. Audited `apps/web/src/lib/world/*`
    so mixed-ground worlds resolve per-district kits via `districtKitOf` / `worldKitOf`, eliminating modern streetlamps, cars, suburban houses, and Earth
    foliage from airless moons and twilight glades across 2D, 2.5D, and 3D views.
  - **Explorable surface landmarks & projected History Simulator ruins:** Adds `mods/core-life/src/landmarks.ts` with deterministic perimeter placement for
    impact craters, ice vents, basalt ridges, crystal monoliths, ley-stones, derelict probes, and projected `worldHistory.ruins[]` sites. Adds replay-safe
    `core-life.landmark-discover` and `core-life.explore-landmark` (plus `[E]` proximity and rover sensor reach), granting biome-appropriate sample items,
    science grants, skill XP, and unique `lore.add` codex entries. Displays `✦` / `✓` landmark pins on `ExteriorMap.svelte` and cartographic markers in `map-svg.ts`.
  - **Visible staged rockets & Aether-Barques on launch pads:** Adds procedural `PropPart[]` geometry in `apps/web/src/lib/world/rocket-props.ts` for all five
    `ROCKET_VEHICLES` (`orbital-capsule`, `lunar-lander`, `reusable-shuttle`, `deep-cruiser`, `aether-vessel`) with lattice umbilical gantries or brass mooring masts,
    venting cryogenic frost / glowing sigil rings (`fueled`), lifted ignition plumes & smoke (`ascent`/`transfer`), and destination touchdown landers (`landed`).
    Renders live on completed player-built `launch-pad` structures and static `launch-site` spaceports with `houseLook` / `OpenWorld` cache invalidation and a live
    pad status line inside `SpaceChart.svelte`.

- **Living structures (damp, rot, fire, habitat pressure breaches & repairs) & optional live era progression.** Makes player-built
  houses and off-world habitats react continuously to weather, hazards, and maintenance, and adds an opt-in progression mode for advancing
  a world's technology age during play (`mods/building/src/{living,house,work,index}.ts`, `mods/core-life/src/{breathing,era-progression,ages,timelines}.ts`,
  `packages/bundled/src/index.ts`, `apps/web/src/lib/world/house-scene.ts`, `apps/web/src/components/HouseBoard.svelte`):
  - **Rain, blocked gutters, damp & rot (`mods/building/src/living.ts`):** Tracks per-piece `damp`, `gutterBlocked`, `fire`, and `breach`
    state on `House` via replay-safe hourly ticks (`tickLivingStructures`). Rain soaks absorbent exposed pieces (accelerated by clogged
    gutters), dries in fair weather, and slowly weakens damp timber/plaster. Configurable via `building.wear` (`off`, `gentle` default,
    `realistic`) and `building.fire` (`on` default, `off`).
  - **Fire spread, collapse & emergency actions:** Flammable pieces can ignite (`ignitePiece`), spread flames to adjacent pieces (slowed
    by rain, accelerated by storms), and trigger structural collapse via `comesDown` when weakened to `0`. Adds `building.extinguish`,
    `building.call-brigade`, `building.clear-gutter`, `building.repair-piece` (awarding trade XP), and `building.hire-repair`.
  - **Off-world pressure breaches & overlays:** Completed `habitat-dome` structures on thin/no-air worlds risk micrometeoroid breaches
    (`triggerHabitatBreach`) that swap the interior place tag from `'pressurized'` to `'depressurized'` (enforced by `outOfDoors` in
    `mods/core-life/src/breathing.ts`) until sealed with `building.patch-breach`. Adds flame, smoke, and hazard-ring/steam overlays in
    `house-scene.ts` positioned above pitched, flat, and dome roofs using `plinthOf`.
  - **Optional live era progression (`mods/core-life/src/era-progression.ts`):** Adds `core-life.era-progression` (default `'off'`,
    plus `'milestone'` and `'accelerated'`), the `Progress` action category with `core-life.research-era`, daily `core-life.era-tick`
    advancement, `eraProgress` event-sourced state, and `lore.add` codex entries upon unlocking a new era. Surfaces a live
    `era-progress-pill` bar and owned-structure health chips (`structure-health-strip`) in `HouseBoard.svelte`.
- **Magical, Arcane-Industrial & Solarpunk realm packs (`Highspire`, `Sunreach`, `Glimmerfell`), ley-line crystal spires, Air Ward spell &
  buildable Realm Portals.** Ships three playable realms with clean/arcane power, inter-realm crossings, and custom magic themes
  (`mods/magic/src/{spells,effects,index,themes}.ts`, `mods/power/src/stations.ts`, `packages/bundled/src/{index,power-lines}.ts`,
  `apps/web/src/lib/world/{power-props,house-parts}.ts`, `mods/building/src/{parts,methods,trades,classes,house,work}.ts`,
  `mods/spacecraft/src/{ports,rockets}.ts`, `mods/eras/src/{helpers,highspire,sunreach,glimmerfell,index}.ts`):
  - **Air Ward spell & built-in arcane themes (`mods/magic`):** Adds the `air-ward` spell, `AIR_WARDED` condition registered in
    `air-supplies` (`copes: 'none'`), and two built-in themes: **`arcane-guild`** (`Guild Arcana`) and **`high-fey`** (`High Arcana`).
    Re-exports `AIR_WARDED` from `@lifesim/bundled`.
  - **Ley-line crystal spire station:** Adds `ley-spire` to `mods/power`'s `STATIONS` registry, `power-lines.ts`, and `power-props.ts`
    (stepped stone plinth, obsidian spire, brass stabilizer rings, glowing cyan-violet veins and crown crystal).
  - **Buildable Realm Portals:** Adds `footing.ley-ring`, `wall.portal-arch`, `arcane.portal-rite`, `bp.realm-portal` (10th blueprint,
    magic-gated via `requiresMagic`), `'portal'` wall skin rendering in `house-parts.ts`, `builtSpaceSites` registration, and the
    `spacecraft.realm-gate` action allowing instant crossings between linked realms or worlds (with automatic air-ward charm issuance).
  - **Three playable realm packs (`mods/eras`):** **Highspire** (Renaissance · Arcane-Industrial, ley-spire grid, Archmage Vespera,
    `Aether-Gate Terrace` & `Aether-Barque` access to **Aurelia Moon-Sanctum**), **Sunreach** (Fourth Industrial · Solarpunk, 100%
    solar/wind/hydro microgrid, mass timber & living roofs), and **Glimmerfell** (Medieval · High Fantasy, common High Arcana, Arch-Sage
    Elara, `The Star-Arch` crossing to **Feyspire Glade**).
- **Kerbal-lite real rockets, launchpads, orbital missions & pressurized planetary base building.** Adds staged rocket and arcane
  aether-vessel launches, lazy Sol solar-system bootstrapping, surface surveys into the Lore Codex, and buildable launch pads &
  pressurized habitat domes (`mods/spacecraft/src/{rockets,ports,index}.ts`, `mods/building/src/{parts,methods,trades,classes,house,work}.ts`,
  `mods/eras/src/oakridge.ts`, `packages/bundled/src/{index,universe-gen}.ts`, `apps/web/src/components/{SpaceChart,Scene}.svelte`,
  `apps/web/src/lib/world/house-parts.ts`):
  - **Staged rockets & arcane craft (`rocket-vehicles` registry):** Ships five vehicles gated by `transport` / `building` track eras and
    magic level (`orbital-capsule`, `lunar-lander`, `reusable-shuttle`, `deep-cruiser`, and `aether-vessel` with an arcane vacuum air-ward
    envelope). Computes realistic transfer Δv via `mods/spacecraft/src/orbits.ts` (including powered descent burns for airless moons).
  - **Lazy Sol bootstrap & replay-safe mission lifecycle:** Single-ground worlds (`Oakridge 1978`, `Linden City`, etc.) can run
    `spacecraft.bootstrap-program` to chart Earth, LEO Station, Luna, and Ares (Mars) on demand without altering existing saves or
    `sitesOf(world)` ordering. Event-sourced mission state (`spaceMission`, `spaceSurveys`, `completedMissions`) supports
    `launch-prep`, `fuel-stage` (issuing `vac-suit` or `aether-ward-charm`), `launch-mission`, `advance-stage`, `survey-body` (recording
    `lore.add` codex entries & grants), `return-home`, and `abort-mission`.
  - **Off-world construction:** Adds `footing.launch-pad`, `wall.pressure-hull`, `roof.pressure-dome`, `wiring.life-support`, and
    `plumbing.water-recycler`, two `of`-scoped methods, fitting rough-ins, and `launch-pad` / `habitat-dome` building classes & blueprints
    (`bp.launch-pad`, `bp.habitat-dome`). Completed sites register in `world.flags.builtSpaceSites` (`portsOf` integration, 25% local launch
    fuel discount, breathable `'pressurized'` indoor habitat air) with geodesic dome and hazard-striped pad rendering in `house-parts.ts`.
  - **Mission Control UI:** Extends `SpaceChart.svelte` with `systemPreviewOf` orbital previews, vehicle stack selector, destination Δv
    budget bars, active stage telemetry log, and one-click mission controls. Enables optional `spacecraft` in **Oakridge 1978** and adds
    `'launch-site'` / `'breathers'` tags to multi-planet compiled universes.
- **Universal Universe & World Builder, deterministic History Simulator, procedural Star Systems & transport era-gating.** Lets players
  configure custom eras, calendars, all nine tech domain tracks, magic systems, multi-planet star systems, and centuries of simulated history,
  compiling directly into portable `lifesim-pack` JSON (`packages/bundled/src/packs.ts`, `universe-gen.ts`, `index.ts`,
  `apps/web/src/components/UniverseBuilder.svelte`, `Title.svelte`, `WorldContentStudio.svelte`, `mods/transport/src/index.ts`):
  - **Extended `lifesim-pack` schema:** Adds validated `calendar`, `grounds[]` (with `District.ground`), `ports[]`/`ships[]` (guarded on
    `spacecraft`), `magicTheme`/`magicLevel` (guarded on `magic`), and `history` chronicle fields.
  - **Deterministic generators (`universe-gen.ts`):** Adds six one-click `UNIVERSE_TEMPLATES` (`Space Race 1969`, `Aetherium Realms`,
    `Solaria 2140`, `Cradle of Bronze`, `Cinderfall Frontier`, `Kepler Reach`), seeded `generateStarSystem` creating real walkable `Ground`
    planets/moons/stations with Keplerian orbits, `simulateHistory` / `snapshotHistoryAt` (epochs, factions, rivalries, inventions, treaties,
    ruins & library chronicle entries at any drop-in year), and `compileUniversePack` outputting `packToMod`-valid packs.
  - **First-class `UniverseBuilder.svelte` UI:** Adds a **Create Universe** button right beside **Play Now** on the title screen (and a
    shortcut inside **World & Content Studio**) with 5 guided steps: World & Calendar, Tech & Magic (9-track mixer + custom magic themes),
    Star System (interactive SVG orbital diagram), History & Drop-In year scrubber, and Launch/Save/Export JSON.
  - **Period-authentic transport gating:** Gates rental `scooter` and `ebike` modes on `knowsTrack(game, 'transport', 'connected')` and
    `taxi` on `electric`, keeping `Ironbridge`, `New Foundry`, and `Oakridge 1978` free of anachronistic vehicles.
- **Modular alternate-history technology timelines, historical construction eras & five playable era game packs.** Decouples visual kit
  (`worldKit`), base era (`techAge`), magic, and domain tracks so worlds can follow Earth history or alternate timelines (`mods/core-life/src/ages.ts`,
  `timelines.ts`, `gas.ts`, `climate.ts`, `mods/power/src/telecom.ts`, `mods/building/src/*`, `mods/eras/*`, `packages/bundled/src/*`,
  `apps/web/src/components/Title.svelte`, `HouseBoard.svelte`, `apps/web/src/lib/world/house-parts.ts`):
  - **Technology timelines & world option:** Adds `renaissance` (order `25`) to `TECH_AGES` without shifting existing orders, registers
    `tech-timelines` with `standard`, `steampunk`, `solarpunk`, `arcane-industrial`, and `salvage`, adds nine independent domain tracks
    (`power`, `water`, `gas`, `comms`, `materials`, `transport`, `building`, `medicine`, `automation`), exports `timelineIdOf`, `timelineOf`,
    `timelineTagsOf`, `trackAgeIdOf`, `trackAgeOf`, `knowsTrack`, and `timelineSummary` from `@lifesim/bundled`, and adds the replay-safe
    `core-life.tech-timeline` world option plus JSON pack support (`techAge`, `techTimeline`, `techTracks`, `techAges`, `techTimelines`).
  - **Historical & alternate-history construction:** Adds authentic parts, build methods, fitting techniques, and visual wall/roof skins across
    Primitive/Neolithic (rammed earth, mudbrick/adobe, lashed hide, stone firepit), Ancient (pozzolana concrete, hypocaust floors, aqueducts),
    Medieval/Renaissance (ashlar vaults, half-timbered jettied frames, limewash plaster, slate roofs, treadwheel crane extended to Renaissance),
    1st–4th Industrial (cast/wrought iron, mill brick, boiler stacks, reinforced concrete, knob-and-tube wiring, prefab concrete panels, drywall,
    PVC plumbing, SIP panels, solar roofs), and alt-history timelines (brass-riveted frames, clockwork stanchions, copper roofs, pneumatic conduit;
    mass timber, glulam, living roofs, DC microgrid; rune-bonded stone, crystal pillars/conduits, alchemy cisterns).
  - **Five playable era packs & picker badges:** Adds `mods/eras` (`@lifesim/mod-eras`) shipping **Stone & Hearth** (`primitive`), **Ironbridge**
    (`steam`, coal-gas works & telegraph), **New Foundry** (`electric`, steel towers, electric grid & gasworks), **Oakridge 1978** (`digital`,
    mid-century ranch, CRT TV, payphone, natural gas), and **Brassworks** (`steam` + `steampunk`, brass clockwork, coal-gas & dirigibles), all
    guarding `'gas-nets'` on `api.isLoaded('power')`. Groups packs into **Historical & industrial** and **Alternate history** on the title
    screen with **Age** and **Timeline** badges, hover tooltips, and era subtitles, plus a live era/timeline pill in `HouseBoard.svelte`.
- **Realistic trade skills, techniques & construction for all building classes.** Expands `@lifesim/mod-building`, `@lifesim/bundled`, and
  `apps/web` so players can design, build, wire, plumb, and inspect houses, mansions, castles, factories, skyscrapers, and working utility
  stations on the same piece-by-piece `Frame` engine (`mods/building/src/trades.ts`, `classes.ts`, `frame.ts`, `structure.ts`, `parts.ts`,
  `machines.ts`, `methods.ts`, `house.ts`, `hand.ts`, `work.ts`, `apps/web/src/lib/world/house-parts.ts`, `machine-parts.ts`,
  `room-themes.ts`, `HouseBoard.svelte`):
  - **Trade skills, tools & techniques:** Adds dedicated `Carpentry`, `Masonry & steel`, `Electrical`, and `Plumbing` skills alongside
    `Building`, five trade tools (`pipe-wrench`, `solder-torch`, `voltage-tester`, `trowel`, `spirit-level`), and realistic step-by-step
    fitting methods (`FITTING_METHODS`) for electrical conduit/panel rough-in, wiped-lead / sweated-copper / PEX-manifold / flanged-mains
    plumbing, masonry chimneys & insulated stovepipe flues, and sloped eaves gutters. Installing live wiring without a `voltage-tester`
    carries shock risk; novice plumbing pressure tests can weep until repaired (`building.repair-trade`); final `building.inspect` checks
    completion, load strain, and faults.
  - **All building classes & machinery:** Adds `BUILDING_CLASSES` (`house`, `mansion`, `castle`, `factory`, `skyscraper`, `power-plant`,
    `waterworks`, `sewage-works`) lifting `REACH`/`STOREYS` caps and hired crew sizes per class, seven ready blueprints (`bp.mansion`,
    `bp.castle`, `bp.factory`, `bp.skyscraper` 6-storey curtain-wall tower, `bp.power-plant`, `bp.waterworks`, `bp.sewage-works`), heavy
    structural parts (`footing.caisson`, `post.core`, `beam.truss`, `wall.curtain`, `wall.battlement`, `wall.industrial`, `roof.truss`,
    `roof.battlement`, `wiring.industrial`, `plumbing.lead`, `plumbing.pex`, `plumbing.mains`), five steel/masonry/cladding methods, and
    a 22 m lattice **tower crane** (`tower-crane`). Completed power stations feed `+20 MW` into the town grid without shifting wilderness
    works tiles (`built:` filter in `sitesOf`), completed waterworks add `+4 h` reserve & refill the tower, and completed sewage works clear
    active district sewer backups.
  - **Drawing board & visual upgrades:** Adds Building Class and multi-class blueprint selectors, dynamic floor tabs up to `maxStoreys`,
    trade skill readouts in `HouseBoard.svelte`, curtain-wall mullions, crenellated ashlar battlements, brick-dado industrial walls, sawtooth
    skylight truss roofs, and multi-storey stairwell coverage in `roomsIn`. Also fixes `roomTheme('workshop', kit)` crashing modular castles,
    factories, and workshops by falling back safely when a preset key is absent.
- **Chimneys, drifting smoke, fireplaces, woodstoves, heating & air conditioning (HVAC).** Buildings and modular houses across every setting
  now have era-appropriate indoor climate systems wired into seasons, power, gas, and enclosure (`mods/core-life/src/climate.ts`, `seasons.ts`,
  `warmth.ts`, `mods/building/src/parts.ts`, `apps/web/src/lib/world/climate-props.ts`, `station-movers.ts`, `house-{parts,furnish,scene}.ts`,
  `scene-plan.ts`, `open-world.ts`, `interactables.ts`):
  - **Exteriors & smoke:** Modern, industrial, ruined, and medieval buildings add brick chimneys with crown caps and twin terracotta pots (plus
    matte-black insulated `chimney.flue` stovepipes for modular houses) and side-mounted exterior AC condensers with copper refrigerant lines.
    Active winter chimneys and lit home hearths emit drifting woodsmoke puffs bent by the wind (`chimneyMovers`).
  - **Indoor climate props & prompts:** Classic interiors and livable modular houses place fireplaces/woodstoves/braziers (`fireplace-lit`,
    `woodstove-lit`, `brazier-lit`), cast-iron ribbed radiators, overhead aluminium air-duct grilles, wall thermostats, plug-in space heaters,
    window AC units, and glowing cyan `env-climate` panels in Farlight. Furniture clearance rules avoid sofas, bookcases, TVs, and stairs,
    with direct `[E]` prompts for lighting/stoking fires, sweeping soot-choked chimneys, and adjusting the thermostat.
  - **Simulation & actions:** Tracks per-place temperature (`indoorClimate` / `indoorTemp`, holding 20 °C on normal modern days with gas and
    power so existing routines stay unaffected), fuel burning (`firewood`, `coal`, `sticks`), hourly soot buildup (warning at `>= 75`, blocking
    at `>= 95`), `chimney-brush` item, `overheated` condition at `>= 30 °C`, `Climate` action category (`climate.light-fire`,
    `climate.bank-fire`, `climate.sweep-chimney`, `climate.thermostat`, `climate.space-heater`, `climate.window-ac`), and quiet `climate.notes`
    panel (hidden on normal 20 °C days).
- **Connected building plumbing, roof drainage & street-mapped walkable sewers.** Buildings in piped cities now connect end-to-end to the
  water and sewer networks (`mods/core-life/src/taps.ts`, `mods/water/src/*`, `packages/bundled/src/water-lines.ts`,
  `apps/web/src/lib/world/water-{props,scene}.ts`, `house-{parts,furnish}.ts`, `scene-plan.ts`):
  - **Exterior drainage & service shutoffs:** City buildings carry eaves gutters, corner downpipes with discharge shoes into storm drain
    hoppers (plus rain-only downpipe splash puddles), exterior cast-iron soil/waste stacks with cleanout tees and roof vent cowls, and
    interactive blue-lidded kerb **WATER stopcock boxes** (`water.stopcock` / `toggleStopcock`) that isolate a single building's water
    without affecting neighbours. Plumbed modular houses mount matching exterior stacks, downpipe shoes, and stopcocks.
  - **Indoor plumbing & hot water:** Piped kitchens, bathrooms, and laundries (plus plumbed modular houses) mount wall-mounted white
    **combi-boilers** (`water-boiler`, pilot dimmed when cold), cold/hot copper **supply pipe headers** (`pipe-run`) above counters, and
    under-fixture supply tails & waste risers behind sinks, vanities, and toilets. `hotWaterAt` tracks hot water from gas boilers (needs
    gas and ignition power in modern ages), electric heaters, or wood ranges without blocking cold showers.
  - **Street-mapped walkable sewers & building laterals:** Every piped district maps its sewer tunnels directly under the real roads above
    (`shaft`, `tunnel`, `north-street`, `south-street`, `cross-main`, plus historic overflow/old-sewer chamber). Openable yellow-edged kerb
    manholes drop straight into the matching tunnel room below that road, and climbing out emerges at that road's manhole above. Real
    buildings and modular houses visibly appear as brick-collared **sewer lateral pipes** (`sewer-lateral`) emptying into the channel with
    directional flow markers toward the sewage works. Blocking one building's lateral (`blockLateral` / `lateral:<placeId>`) backs up
    **only** that connected building (indoor `drain-backup` marker, outdoor foul puddle, disabled draining actions) and can be cleared
    either at home or directly inside its tunnel room (`water.clear-lateral`).
- **Piped gas networks, valves, leaks & Victorian gasworks.** Linden City and Harrow Bay now have piped gas mains built on the shared
  `networks.ts` flow solver (`mods/core-life/src/gas.ts`, `mods/power/src/gas.ts`, `packages/bundled/src/gas-lines.ts`), with dedicated
  works tiles appended after power & water so existing coordinates never shift. Modern (`digital`+) worlds show **natural-gas regulator
  stations**, yellow district governor kiosks, yellow pavement **GAS shutoff valves**, and exterior wall-mounted **gas meters** (riser,
  quarter-turn red shutoff cock, regulator dome, dual-dial box); industrial (`steam`/`electric`) worlds show **coal-gas works** with brick
  retort houses, towering iron-frame telescoping **gasometers** (`gas-holder`), and ornate Victorian **gas street lamps** that extinguish
  during outages. Active leaks smell of rotten eggs, raise street hazard barriers & vapor plumes, block lighting the stove (`core-life.cook`),
  and risk flare-up injuries when **Gas fire hazard** (`gas.fireRisk`) is on; walk up to any street valve or exterior meter (or use **Gas
  shutoff valve** / **Ring up about the gas**) to isolate leaks and speed up repairs.
- **Service-drop hardware, climbable utility poles & lines, cable/fibre TV & internet, and industrial telegraph.** Street power poles now
  include climbing pegs, cross-arm braces, lower-rack insulated cable/fibre brackets with splice closures, pole-mounted transformer drums,
  and realistic exterior building service drops (galvanized service mast, weatherhead, porcelain strain insulator, vertical conduit,
  wall-mounted electric meter with glass dome, disconnect & copper ground wire, plus separate insulated cable drop and NID box — replacing
  the bare mid-wall wire hook). In `steam` and `electric` ages, streets string two-tier **telegraph poles** with aqua-green glass
  insulators and twin lead-in junction boxes, unlocking **Use the telegraph** (`power.telegraph`) for wire bulletins and telegrams. Lower-rack
  **cable/fibre lines** supply home TV (`core-life.tv`) and `Online` actions; storms and fallen poles cut cable independently or alongside
  power (`power.report-cable` speeds up repair). Walk up to any street pole to climb its iron pegs and cross overhead spans: insulated
  cable and telegraph lines are safe to cross, live upper power lines cause electric shock (`poleHazard`) unless the district power is out,
  and dropping from height risks fall injuries.
- **Build your own house.** Draw it on the drawing board as individual 1.5 m pieces: footings, floors, posts, beams, walls (with real door and window
  openings, low walls and paint colours), stairs, ladders and pitched or flat roofs, up to three storeys and in any shape you like, including L-shaped
  plans and porches on posts. Or start from one of the ready plans. Find a piece of land out of town, and put it up piece by piece with your own hands,
  or hire builders and watch them at it. Every setting builds in its own way and age: brick and boards in Linden City and Harrow Bay, timber, daub and
  thatch in Aldermere, whatever can be found in Wrenfield, hull panels in the Farlight. A house that couldn't stand is refused: walls and beams carry
  what rests on them down to the ground, and wide spans need support. Houses saved with the earlier 3 m drawing format (`0.1.0`) migrate automatically
  to single pieces (`0.2.0`) when loaded. Every wall, floor, stair, ladder, scaffold plank and roof is now solid on its own, with real doorways that
  swing open as you approach, headroom under ceilings, climbable stairs, ladders and scaffolds, walkable pitched roofs, and falls from height that can
  hurt you. Adjacent floors, footings, walls, siding, railings, beams and partial roofs merge seamlessly into continuous surfaces. You can also **build
  by hand** directly in 3D, 2.5D, 2D Side and Top-Down (`H` or **Build by hand**): start an empty freehand plot, preview a snapped green/red piece
  outline (with exact reasons when blocked), rotate pieces, step through each world age’s `methods.ts` steps, take pieces out with collapse warnings and
  half-material salvage, and paint walls in nine finishes — with matching choices in Text and VN. Stepping inside or behind a modular house now
  **cuts away only the roof, upper floors and near walls** in 2D Side, Top-Down, 2.5D and 3D — keeping your floor, back walls, side walls, windows,
  doorways, stairs, ladders and chimney solid behind you (and leaving the roof intact when you stand on top). **Machines and cargo vehicles** now
  match each world's technology age: hire or build a **treadwheel crane** (`ancient`–`medieval` and `ruined`), **steam shovel / steam crane**
  (`steam`–`electric`), **mini digger, mobile crane & concrete mixer lorry** (`digital`–`connected`), or autonomous **builder bots** (`automated`–`starfaring`)
  to unlock faster `by: 'machine'` methods and cut effort (with builder bots advancing work every hour while stock lasts). Universal **cargo vehicles**
  (**handcart**, **ox cart**, **steam wagon**, **flatbed lorry**, **hover hauler**, and drivable **mini digger**) carry real weighted loads of building
  materials, felled logs from ground piles, and farm harvests across every setting — visibly stacked inside the cargo bed in 3D, 2.5D, 2D Side and
  Top-Down, with `loadDrag` handling and direct unloading into building site stock. **Live in what you built & dynamic walk-in interiors:** finished
  houses are now furnished directly inside the open world with era-styled room furniture, owned items placed via `home.furnish`/`home.placeInRoom`, solid
  colliders clear of doorways and stairs, and live interactive stations (stove, sink, bed, sofa, desk) — with translucent see-through windows so you can
  look straight in and walk through the front door without loading a separate indoor room. A new **Settings → Display → Building interiors** option lets
  you choose **High** (see-through windows & walk straight in), **Medium** (load interior when the door opens), or **Low** (separate room on enter).
  When it has a closed, covered room with a door, move in. The rooms inside follow the walls you built.
  **Settings → World** says how long it takes and what it costs.
- **Water that comes from somewhere, and goes somewhere.** Linden City and Harrow Bay have a waterworks, a water tower and a sewage works out on the
  land, hydrants along the pavements and covers in the road. The pumps need electricity; when it fails, the tower lasts the night. Mains burst, and stand a fountain in the street
  until they are found; pipes freeze; storms put mud in the water and fill the drains. Taps, showers and cooking stop with it. Fill the bath
  while you can, boil what comes out brown, ring up, or queue at the tanker. Aldermere has a conduit house and wells, Wrenfield a hand pump, and
  there water is carried home by the bucket. Farlight's ships use theirs again. **Settings → World** says how often it goes wrong, and whether water has to be
  carried at all.
- **Sewers you can climb down into.** Every district with sewers has one cover that opens. Under it are brick tunnels with rooms of their own, saved like any other
  place. A sewer that is blocked can be dug clear by hand, which ends the trouble for the whole street. Not in a storm.
- **Electricity that comes from somewhere.** Linden City and Harrow Bay run on real power stations out in the country: wind, solar, water, coal
  and nuclear in Linden, each giving what the hour and the weather allow. High lines on pylons bring it to a substation by every district, and
  poles carry it down the streets, or cables under them in the old centres. Homes, shops, street lamps and traffic lights all run off it. When a
  line fails, that part of town goes dark until somebody has mended it; ring up and they come sooner. At home, solar panels, a battery or a
  petrol generator keep your own lights on. Wrenfield's grid is dead, and can be brought back in three steps. Farlight has its reactors.
- **Trees and storms take lines down.** A tree felled across the wires cuts the street off, and you are sent the bill. Storms bring lines, boughs
  and whole trees down by themselves. **Settings → World** says how often the power fails.
- **Street lamps lit by hand.** In Aldermere they do not light themselves. The Market Ward has one lamplighter, and the post is open: take it, and
  go round with a flame every evening, or the ward stays dark. Withybrook has a single lantern. Anyone with a tinderbox can light a lamp.
- **A phone with a battery and a signal.** It charges at home by itself, in a café with a charger, or from a power bank. Every district has a mast,
  which goes on for four hours when the power is out. Far out, in caves and under water there is no service, and messages wait until there is.
  Settings can make the battery last longer or for ever, and the signal good everywhere.
- **Power tools.** An electric chainsaw, a cordless drill and a circular saw do the work faster until their battery is empty.
- **Look up at the sky in 2D.** From the side view the tilt slider now goes further down than level, and the view rises over the rooftops to the
  clouds, the stars and the moon, which crosses the sky by night and changes shape through the month. Now and then a star falls. Ordinary
  towns have the same moon, stars and clouds in 3D and 2.5D.
- **Wild herbs, flowers, berries and mushrooms.** What grows in the world can now be picked: thirty-five kinds, each in its own places and
  seasons, from bluebells and wild garlic in the spring woods to brambles, hazelnuts and mushrooms in autumn. Take a little and it is back in days;
  take all of it and it stays bare for longer, for everyone. Some have a poisonous double that looks the same until you know better: have what you picked
  gone through at a clinic or a herbalist’s, carry a field guide, or take your chances. You get better at it, and there is a list of the plants
  you know. They can be cooked, eaten, sold, tied into a posy for somebody, twisted into cord or made into teas, jam and a salve for wounds. Text
  and visual novel players go for a walk and see what they find. Look-alikes can be turned off.
- **A garden of your own.** Dig beds near your own front door or out in open country with a spade, or set down a raised bed where there is no soil,
  which also works outside a flat. They belong to you and whoever you live with. Save seed from wild plants or let your own beds go to seed, and grow
  lavender, chamomile, mint, wildflowers and more beside the vegetables; seed shops have tulips, sweet peas and sunflowers.
- **Climbing trees, and cutting boughs.** Walk up to a tree, take hold and climb it hand over hand, in every walkable view. A tree with a low
  bough needs nothing but your arms; a bare trunk takes a rope or climbing spikes. You can lose your hold, more easily when it is wet, icy or you
  are tired, and a fall from high up hurts; a rope catches you. Climbing is a skill that gets better with use. With an axe or a saw, low boughs come off from the
  ground and the rest from up in the tree, one at a time, and grow again in time. Falling can be turned off.
- **Trees that come down on things.** A tree can now be felled onto a road, a car, a lamp post or a house, and the game says so before you do
  it. A trunk across a road stops the traffic until it is sawn up. One that hits a house leans on it and leaves a hole, one that hits a car flattens it, and they stay
  that way, for everybody, until somebody has mended them. What wasn't yours has to be paid for within three days, town trees included; after that the bill
  goes to whoever keeps the peace. Your own roof you can patch yourself with planks. A setting keeps trees away from anything they could break.
- **Woodcutting.** With an axe, a bow saw or a chainsaw, walk up to a tree outside town and cut it down the way it is really done: choose which
  way it should go, cut the notch, fell it, trim the branches, saw the trunk into logs, and split those for firewood or cut planks for making
  things. The tree falls where you aimed it, or a little to one side until you get better at it, and never onto somebody standing there.
  The trunk lies in the way until it is sawn up. The stump stays and grows back as fast as you like, and saplings can be planted
  anywhere there is room. All of it is saved, and friends on a shared server see the same tree come down.
- **Axes in a fight.** An axe is a way of fighting of its own: slow, heavy and hard to stop. Training yards lend a wooden one.
- **Trees, grass and flowers that look like themselves.** Trees have trunks, boughs and leaves: limes, maples, wide oaks, birches in twos,
  spruces in tiers and bare-trunked pines. They sway with the weather, turn in autumn and drop leaves on the ground, and stand bare in winter.
  Grass grows wherever the ground is turf, in every view. Flowers can be told apart, and which ones you meet depends on the
  place and the season. In 3D and 2.5D, leaves open up when they hang between you and the camera. House plants are new too.
- **Drones and rovers.** Gear shops in the modern packs and workshops in Farlight sell a camera drone, a carrying drone and a six-wheeled
  rover. Send one out and you stand still with the controller while the view follows it, in every mode; first person looks out of its nose. Take
  photos, or have it fetch something lying about and bring it to your bag. It climbs over buildings by itself, stops where the signal ends, and
  comes home before the battery is gone, so none can be lost. A rover goes where there is no air for blades. A game saved with one out
  loads with it out, and friends on a shared server see it. Packs can add kinds of their own.
- **Small spaceships you fly yourself.** In Farlight, skiffs stand on the pads at the station, on Oriel and on Nacre, hired by the minute.
  Lift off, climb until the air runs out, and leave for open space. Nothing slows you down out there, so a push one way
  lasts until you push the other. Rocks, a buoy, a wreck, the station itself and now and then something worth bringing in float
  about, each world with its own. Come down again, or set a course and walk about the cabin while she flies herself to the next world. With
  real orbits some journeys are too long for a ship without a bed; with lightspeed none are. Works in every view, loads where it was saved,
  and friends on a shared server can come along.
- **Planes and helicopters you can walk about in while they fly.** Linden City and Harrow Bay each have an airfield outside town, with a
  runway, helipads and a clubhouse. Hire a helicopter or a light plane by the minute, take lessons to raise the new Piloting skill, or
  buy one of your own. A helicopter lifts straight up and hovers. A plane needs a run at the runway and never stops in the air. Leave the
  controls and it flies on, hovers or circles while you walk round the cabin or take a seat. Aircraft climb over whatever is in front of them,
  land only where there is room, and never crash. A game saved in the air loads in the air, and friends on a shared server can come along.
- **Boats you can walk about on while they sail.** A cabin boat lies at the jetties by the sea and on large lakes, hired by the minute in
  modern towns, and Aldermere's lakes have an old cog with a mast and a tiller. Go aboard and you are on deck. Take the wheel to
  steer; let go of it under way and she holds her course while you walk round the cabin, sit on the bench or look out from the bow. She
  slows down by herself before she runs aground. At rest you can fish over the side, step ashore or go for a swim. A game saved at sea
  loads on the same boards. The quay in Harrow Bay sells the cabin boat.
- **Seeing what other players ride.** On a shared server, bikes, cars and boats now show under the people using them. You can step aboard
  a friend's boat and walk about on it while they steer.
- **Farlight, a space game pack.** You start aboard your own small ship, an old mail boat with an android called Pip, on a pad
  at Farlight Station. The station is a street of shops on a plate in the dark, with a rail round it and stars at noon. The
  planet Oriel has violet grass, two moons, a ringed neighbour in the sky, and a town of people with the heads of wolves, hares,
  birds and frogs. Sit at the helm to set a course, and the whole ship goes, with everyone aboard; or take the shuttle and leave
  yours behind. **Space travel** in the world options is either a cruise of a few hours, spent living aboard, or lightspeed, which
  takes minutes and suits shared servers. Thirteen residents, jobs, councils to join, and a map for each place.
- **Life on other planets, and a second one to visit.** Oriel has animals of its own, all with six legs: lopes to ride, tufts to comb
  for wool, and nibs that come indoors, along with small wild things that fly, climb and float. **Nacre** is further out. The sun
  never leaves its horizon, caps grow where trees would, and moth, jelly and lizard folk live in a town of shells called Lull. The
  air there is thin, so take a breather from the rack by the pads, or have your lungs changed first.
- **Real orbits.** A third choice for **Space travel**, beside a cruise and lightspeed, and one that can be changed during a life. The planets
  go round their star, flights follow real transfer paths and take days, and the fuel depends on when you leave and how much you hurry. The
  map has a **Star Chart** with a slider to look days ahead, the helm can tell you when a good time to leave has come, and cold sleep passes
  the days without hunger. A cruise is still what a new life starts with.
- **Spacewalks.** Between two landings you can take a suit from the locker and go out through the lock, in every view. There is no weight out
  there: you drift until you brake or catch hold of the hull, on a 30-metre line that can reel you in from the far side of the ship or be let go
  of. The suit has a glass helmet, a pack and two hours of air. Knocks along the way cost fuel until somebody mends them, outside or in a
  harbour, and now and then something worth fetching drifts by. All of it is saved, and there is a Text version of each.
- **Slippery ground.** Rain slowly fills puddles along the kerbs, in ruts and in low spots, street drains keep the road near them clear, and
  sun dries them up again. Below zero they freeze. Wet roads, puddles, ice, snow and spilled liquids all take grip away: cars need longer to
  stop and slide wide in a bend, bikes and scooters can go over, and running on ice or oil can end in a fall. Walking is always safe, shoes with
  a tread help, and town traffic slows down for the weather. Puddles are the same for everyone, in every view, and take no room in a save.
  **Slippery ground** in the world options turns the slipping off.
- **Seasons.** Spring, summer, autumn and winter take turns, four weeks each unless a world says otherwise (a week, two weeks, three
  months, or one season for ever). Each has its own weather, with snow in winter and hot days in summer. In every view the grass turns,
  trees blossom, colour and lose their leaves, and snow settles on roofs, benches, cars and the road until something melts it. The top bar
  shows the season and the temperature. A new life still starts in spring, and so do old saves.
- **Keeping warm.** Body temperature follows the air, how wet you are and whether you have a coat on. Wet clothes no longer dry by
  themselves in an hour: they take most of the day indoors and longer in the cold, and until then they pull your temperature and mood down.
  First you are chilled, then cold to the bone, which can let a cold in. Drying off, dry clothes, a coat or a warm room put it right.
- **Clothes that need looking after.** Every garment keeps its own dirt, wear and damp, wherever it is put. Sport, farm work, rain and
  fights are hard on them, and it shows: dirty clothes look dirty and old ones fade, in every view. Wash them by hand at home or at a
  laundrette, let them dry before wearing them, and mend them with a sewing kit or have a clothes shop do it. People notice clothes that
  are dirty or falling apart, and a coat that is falling apart keeps nothing out.
- **Liquids that leave a mark.** Blood, mud, water, oil, paint, coffee, wine, sauce, and the coolant, sap or slime that runs in some bodies.
  A shot sprays away from the shooter onto the wall behind, a blade spatters, bad wounds leave a pool and a trail, and somebody wet through
  drips on the floor. Marks dry and darken, are saved, and look the same in 3D, 2.5D and every 2D view. Rain and snow clear the street, except
  of oil; indoors they stay until somebody cleans up, which shops and other public places do at night. They land on clothes as well. Fresh spots
  wash out, dried ones only partly, and people stare if you walk about covered in blood. **Show blood** now hides it on floors, walls and
  clothes too.
- **Rain you can see.** On rainy days it falls in every view, with rings where it lands, and it stays put as you walk and turn the camera.
  It is left out when the reduced motion setting is on.
- **Wet clothes.** Walking about in the rain or climbing out of the water leaves your clothes and hair dark and dripping, in every view and
  style. They dry bit by bit, or at once with **Dry off & warm up** or a change of clothes. An umbrella, a raincoat or a car keeps you dry.
  A parka or boots you were wearing used to make no difference to the rain or the cold; only what you carried counted. Now they work. Rain now catches you on the street as well as on trips from the travel menu.
- **Stars in the VN view.** Its backdrop left out the stars and planets that the other views show.
- **Planets in the windows.** From a ship or a station the windows show what is really out there, in every view. Under way, the world you left
  shrinks and the one ahead grows.
- **No rain in space.** Stations and ships under way have no weather any more, and Farlight no longer logs an error about outbreaks.
- **A shorter title screen.** Play Now, the other starts and Load a save file fit on the first screen again: only the chosen game pack shows
  its description. The world's settings no longer push the page sideways on small phones.
- **A proper chibi in 2D.** Looking down from above or from far off, people are now drawn about three heads tall all over, with short
  legs and arms and hair to match, where they used to be a big head on a grown-up's body. The whole figure eases into it as the
  camera tilts. The Chibi art style uses the same body from every side, and in the VN view short and tall bodies stay above the words.
- **Body types and face types.** Next to the art style you can now choose people's proportions and faces, and mix all three. Bodies
  come in Natural, Anime, Storybook (about five heads tall), Long-legged anime and Heroic comic; faces in Natural, Modern anime,
  Soft and rounded, Sharp and cool, Classic nineties, Manhwa, Storybook and Heroic. They work in 3D, 2.5D and 2D. Mods and JSON
  packs can add more as plain numbers, and a game pack can say which ones it starts with.
- **New faces for every style.** Each art style has a face shape of its own. Anime faces have full cheeks over a small soft chin, a light nose and
  mouth, brows with some weight, and eyes that look at you: tucked under a dark lash line, and glowing in their own colour, and lip colour only when you choose lipstick. Realistic faces lose their square jaw. Masculine builds keep a broader
  one with narrower eyes and heavier brows, and your own jaw and chin sliders still count. Smiles curve, open mouths show one row of
  teeth. Animal faces have a proper muzzle line instead of human lips, a pale muzzle on
  narrower cheeks, and no trace of human ears. A **Snout** slider in the character editor runs from the full snout to a human nose
  and mouth that keep the fur and ears.
- **A realistic style that looks real.** In the Studio, hair, noses and chins now throw shadows, under light that no longer washes them
  out. Skin has blood under it, brows are made of single hairs, and eyes sit in the shade of their lids with a glint in them. The
  realistic style also stops giving people anime faces, which it did to most of them.
  Hair is made of single strands that catch the light along their length and fray at the ends, and a buzz cut is stubble.
  Out in the 3D world, hair, noses and glasses shade the faces of you and whoever is near you, streets are no longer bleached
  by studio lights, and people look at ease instead of worried when nothing is on their mind.
- **Anime bodies for anime faces.** Anime styles now shape the whole figure: a slim neck, a bigger head, narrower shoulders and slender
  arms. Your own body sliders still count on top, and a style never slims anyone past what clothes are fitted for.
- **Tops that hang.** Fitted tops, in every style, fall smoothly over the chest instead of tracing the skin.
- **Tidier hair and ears.** Parted hair and curtain bangs cover the bare patch at the front of the parting, in every 3D style.
  The outlines of ears and cheeks are whole lines instead of dashes.
- **Changed bodies.** Second Skin, a clinic on Farlight Station, fits built arms and legs in matt black, chrome or pale shell, and
  grows ears and tails, gills and wings that work. A built limb replaces one lost in a fight, and the hand or foot counts again.
  Everything can be put back. Characters with an android's body run on a **Charge** instead of Food, and plug in at home, a café or
  a library. **Changing bodies** in the world options turns the clinics off.
- **One world on a server, for everyone in it.** `npm run world:play` runs the whole game in one place: its people, days,
  vehicles, animals, pockets and things on the ground, saved as it goes to one file. Friends open the page it serves, make a
  character and live there together, each in whichever view they like, Visual Novel and Text included. Everyone has their own
  phone, diary, bills and storylines, housemates share a home and split its rent, and players can hand each other things and
  money. Time runs for all of them, speeds up when everyone is busy, and stops when nobody is there. Someone who leaves finds
  their life as they left it. If the connection drops, the game gets back in by itself. The Multiplayer dialog writes the
  command to start one. Meeting in a shared room, each in your own game, still works as before.
- **Bows and crossbows.** Hold to draw and aim at the head, arms, legs or body, and let go to loose. Distance, light, movement,
  cover, your breath and your archery all change the chance of a hit, which is shown beside each aim. Arrows take a moment to
  get there, so shields go up and people jump aside. A bow is quick but tiring; a crossbow is easy to aim, hits hard and has
  to be spanned again by hand. Up close neither is any use, so change to something else or keep your distance. Arrows are used
  up, and the good ones can be picked up afterwards. The smith in Aldermere sells them, Rowan and the straw man at Castle Hill
  help you practise with blunts, and one more outlaw in the spinney shoots back. Visual Novel and Text play the same fight in
  turns, closing in, backing off, spanning and taking cover. **Archery** is a skill of its own.
- **Guns, and a range to learn on.** Depot Road Range in Eastfield lends you a pistol, a shotgun or a rifle to shoot at paper
  targets from the line. Each holds only so many rounds: **R** reloads, and an empty one is loaded by itself. The gun stays up
  after a shot, so the next comes quicker, but before the kick has settled it is less steady. Shotguns spread and fade with
  distance; rifles reach furthest. A safety course there earns the certificate needed to buy one. In a real fight a
  shot is loud: bystanders run, it is always witnessed, and shooting someone costs you your guns, your certificate and a heavy
  fine. Many people give up as soon as one is drawn on them. Armour made for blades does little against bullets; a ballistic
  vest does more. **Guns** in World options takes them all out of a life, and medieval Aldermere never has them. **Shooting**
  is a skill of its own.
- **Blasters**, for worlds set in the future: a blaster and a blast rifle that shoot bolts of light you can see coming. There is
  no magazine. Every shot makes them hotter, they glow from blue to orange, and one that is run too hot stops until it has been
  vented (**R** lets the heat out sooner). They burn instead of piercing, so the wounds don’t bleed; mirrorweave stops most of a
  bolt, a ballistic vest little. Power cells can be charged at home. Worlds of the future made in World Forge get a test range of
  their own. **Blasters** in World options brings them to any world that has a range, or takes them away.
- **Infection.** A disease any world can have, and off unless the world has an outbreak or you switch one on. A bite leaves you waiting
  to see; then come fever, failing, and turning. Clean it in the first hour, hold it off with medicine that works a little less each
  time, take off the hand where the world allows losing limbs, or find the cure. That is a puzzle of its own: work each part out at a bench
  from samples, or find the notes other people left, and then make doses that also bring back people who turned in the last two weeks. Those who have turned stand swaying where people used to be, come to loud shots,
  bite, and never give up. How fast it works, who can turn, how many it reaches, whether there is a cure at all and whether your own blood
  is resistant or immune are world settings. There is also ash cough, which
  hangs in closed rooms and which a mask keeps out.
- **Groups.** Every world has some now: the castle guard, a guild, the chapel and the people in the spinney in Aldermere; the
  Linden Street residents, Halden & Co., a union and a quiz team in Linden City; the Harbour Committee and the lifeboat crew in
  Harrow Bay; the Row and its watch in Wrenfield. Help them and they think better of you, and so do their friends, while their
  rivals think less. Join, rise, put yourself forward to lead and be voted in or not. Whoever leads can invite people, put them
  out, make peace or enemies and spend the purse. You can also start a group of your own. Beating somebody up is remembered by
  everyone they belong with. People know who they are with, and the AI does too. **Groups** in You shows where you stand, and
  **Groups carry on without you** in World options decides whether they quarrel and change by themselves. Packs can bring groups
  (`factions`), and worlds made in World Forge have their own.
- **Governments, laws and votes.** Every world is part of something bigger now: Linden City is in a county, in a state, in a
  country; Aldermere is a manor in a shire in a realm; and on Kestrel Row nobody further out has answered since the second week.
  A government is a group in charge of an area, with a purse. Six laws do something: taxes come out of wages and pay for the
  rest, help for people with nothing, streets and lamps, how hard fines and cells are, weapons, and a curfew. You can ask for a
  law to be changed. Every four weeks people vote where it is theirs to choose: whoever holds it, a rival with a promise, and
  you, if you put your name down and shake some hands. What the winner promised becomes law. Aldermere's steward is named
  instead. Laws please some groups and annoy others, and a purse can run dry. **Where you live** in You shows all of it, and
  **Votes** in World options turns them off. Packs can bring areas (`areas`), and World Forge makes them.
- **Wrenfield**, a new world: a small town eleven weeks after an outbreak. Eight people live on one walled street, with a gate at each
  end and beans growing in old bathtubs. The town outside is empty except for those who turned. Eat from the common stores and bring
  back what you find, keep people going, look for the notes that lead to a cure, and be in by dark. Ruined streets, dead cars, boarded
  houses and rooms nobody has been in for months are drawn in every view. World Forge builds one like it from ideas such as “after a
  zombie outbreak”.
- **Crafting.** Make things out of what you have, at home, at a workbench or in a smithy: mending, clothes, medicine, tools, arrows. Any
  wood or cloth will do where a recipe asks for wood or cloth. **Making** is a skill, things can spoil while you learn, some recipes have
  to be taught, and most things can be taken apart again. Mods and packs add their own.
- **Searching ruins.** Go through empty shops, houses and garages carefully, or quickly and loudly. What you find depends on the place,
  and it runs out. Board up doors and windows to keep the lost out for a few days.
- **Cities of the future.** Worlds that World Forge makes from a science-fiction idea are built like one: dark towers with lit
  edges and hanging signs, hover cars, wet black streets, metal and moulded white indoors, in every view. Fantasy ideas get the
  walled town, village and clothes of Aldermere, and no engines or guns. A pack picks its look with `worldKit` and can leave
  modules out with `conflicts`.
- **Farms and gardens.** Dig, sow, water, weed and harvest beds at your cottage, on the farm at Withybrook and in the
  allotments at Riverside Park. Rain waters them and neglect shows; how well you kept a bed decides how much it gives. Wide
  fields of corn turn from ploughed earth to green, gold and stubble through the year, and you can help bring in the harvest.
  **How fast things grow** (World options) goes from a week or two to as long as it really takes. A farm keeps a third of what
  you grow on its land.
- **Fishing.** With a rod in hand, cast from any bank or beach, or from a boat at rest. Wait for the float to go under, strike,
  then hold to reel and let go while the fish runs, or the line parts. Seventeen kinds live in the sea, lakes and rivers, and
  what bites depends on the water, how deep it is, the hour, the weather and your bait, so better fish are had from a boat
  further out. In Visual Novel and Text the same fight is played in choices. Clean a fish for the pan or sell it whole, and
  your best of each kind is written down under Me.
- **Hens** at Withybrook farm lay eggs, beside the milk and wool.
- **Selling what you grow, gather and catch** at grocers, markets and the fish market.
- **Clothes of their own time.** People in Aldermere wear tunics, gowns, aprons, habits, cloaks, hoods and boots, each to their
  trade, and so do you: the nearest thing to the clothes you picked, in the colour you chose. Whatever armour someone has on
  shows, layer over layer: mail over a padded coat over a tunic, with an iron cap. It is the same in every view and on small
  figures, and a coat lent for a practice bout is seen on both of you until it is over. Mods can add wardrobes for other worlds.
- **Swimming.** Lakes, rivers and the sea get deeper away from the shore: walk in, wade, and swim once you are out of your
  depth, in every view. Swimming is a skill that gets faster and less tiring with practice. Sprains, heavy loads and mail keep
  you where you can stand, and say so. Swim until you have nothing left and you are washed ashore, half-drowned. You come out
  soaking wet. Merfolk are at home in the water. A game saved out in the water loads there.
- **Diving, and a world under the water.** Hold C (or the Dive button) to go down and swim anywhere between the surface and the
  bottom, in every view: from above you see the sea floor, and from the side the water is cut open like an aquarium. There are
  kelp forests, reefs, shoals of fish and turtles, a wreck and drowned ruins to search, and lakes have weed, perch and sunken
  boats. The sea falls away the farther out you go. A held breath lasts under a minute to begin with and longer with practice;
  run out and you are washed ashore. Merfolk and other water-breathers can stay down and go as deep as they like, and so can
  anyone under the new Breathe water spell, or down to 30 metres in diving gear. A game saved on the bottom of the sea loads
  there. In Visual Novel and Text, diving is a choice by the water.
- **Boats.** Jetties stand by lakes, rivers and coasts, each with a rowing boat to take out: borrowed in the country, hired by
  the minute in modern towns. A boat stays on the water, lies wherever you leave it, and is rowed home before dawn. The quay in Harrow
  Bay sells rowing boats and sailing dinghies. In Visual Novel and Text, swimming and taking a boat out are choices by the water.
- **Upstairs, cellars and dungeons.** Buildings have storeys joined by stairs you walk up and down: bedrooms over the taproom
  and barrels under it at the Gilded Goose, a solar, tower room, undercroft and cells at the castle, a crypt and a ringing
  chamber at the chapel, and upper floors in homes, the library, the gym, the hostel and more. On the stairs you see both
  storeys at once in every view, and in first person you look up through the opening into the room above. Cellars and cells are
  dark but for lanterns. Residents use the stairs too, and a game saved halfway up loads halfway up. The floor plan shows each
  storey and where the stairs are.
- **Out on the roof.** A ladder in the castle's tower room, the library and the gym leads up to the roof, and a hatch back in.
- **Sword and shield in the training yard.** Take up a wooden sword in Aldermere against Captain Edda, Tibalt or a straw man.
  In views you walk about in, the bout is live: strike high, to the side, low or with a thrust, hold your shield up or low,
  or step back, and watch the other's sword to see what is coming. In Visual Novel and Text you choose a move at a time.
  Bodies, swords and shields move with every stroke, in 2D and 3D. Strokes and blocks cost breath, and a new skill, Sword and
  shield, grows with practice, faster against someone better than you.
- **Fights in earnest.** Outlaws camp in the woods near Withybrook, and you can fight them, pay them off or run. People get
  dazed, bleed, are knocked out, yield and, where the world allows it, die or lose a hand or a foot. Someone knocked out lies
  where they fell until they come round. Three settings decide how far it goes: training only, real or deadly fights, losing
  limbs (off to begin with) and showing blood. If a deadly fight kills you, you can go back to just before it.
- **Fights with anyone, never by accident.** Hold X, or the Square up button, beside someone to face them. Nobody is hit yet: they
  may back off, stand their ground, get angry or leave, and you can step back. Hitting them is a separate choice, and so is
  using a weapon. Onlookers pull people apart, and an attack is remembered by whoever saw it, becomes gossip, and brings
  someone to ask about it: pay the fine, go with them, or run. People with a grudge may come looking for you, and can be talked down
  or walked away from. Residents who have badly fallen out sometimes fight each other, and you can get between them. One setting,
  "Fights with anyone", turns all of this off, and a story can start with it off.
- **Ways of fighting.** Sword and shield, longsword, staff or bare hands, each with its own strokes, guard, reach and stance.
  Change between them before or during a fight.
- **Spells, healing and curses.** Learn them from a healer or an old book, then cast them in a fight (keys 1 to 9) or from the
  Spells button: close a wound, give back strength, ward, push, burn, weaken, or lay and lift a curse. Healing works on you or
  someone beside you. Every spell is put together from the same small parts, and each world gives them its own names, colours and
  rarity: old charms in Aldermere, field technology in a science-fiction world. How much magic there is can be set.
- **Change a world's rules later.** Settings has a "This world" section for how far fights go, blood, limbs and magic.
- **Armour and wounds.** A padded coat, a mail shirt and an iron cap protect the parts they cover: mail stops an edge far better
  than a heavy knock. Practice swords leave a bruise at worst. A hurt arm strikes more weakly, a hurt leg walks and jumps
  worse, and an open wound bleeds until it is bound. Everything heals with time, and is saved.
- **Animals to live alongside.** Dogs, horses, cows and sheep have a name, a coat and needs of their own: food, a clean coat,
  rest and company. Pet, feed and brush them, throw a stick, milk the cows and shear the sheep. Each remembers who has been kind
  to it, and trust grows a little each day. Take in a stray or buy an animal, call it along or tell it to stay. Herds graze by
  day and lie down at night, dogs follow their people indoors and out, and everything is saved and the same in every view.
- **Riding.** A horse of yours that trusts you can be ridden on the street and across country, or hitched to a cart. It walks,
  trots and gallops (hold Shift), stays where you get off, and is also a way to travel in menus.
- **Birds and squirrels** in towns and woods, which hop about, peck and leave when you come too close.
- **Aldermere, a medieval world to live in**: pick it on the title screen. A walled market town with four gates, a castle on the
  hill and a farming village, with nine residents, four jobs, a tavern, smithy, chapel, scriptorium, bathhouse, windmill and
  stables. You pay in silver. Rooms have hearths, candles and timbered or stone walls, and streets have torches, stalls and
  carts, in every view. Mods that belong to another century (phone, bank, internet, cars) are left out while you play there.
- **World kits**: a setting can say what its towns are built from, and each district can name the street plan it follows.
- **Caves you can walk into**: a cave mouth in the hills or mountains now leads inside. Each cave has its own name and two to
  four parts, with a still pool, glow-worms, crystals, glowing mushrooms or an old camp to find. It is dark but for the light
  you carry and what glows. A cave becomes a saved place the first time you go in; it never takes a plot in town.
- **Jumping and flying**: everyone able to can jump (Space, or the Jump button), higher with a springier body or stronger
  legs, and not with a sprained ankle or when worn out. Characters with wings can fly: press Space twice or the Fly button to
  take off, hold Space to climb and C to sink. They pass over houses and water, can land on roofs and rocks, tire in the
  air, and glide down when they can't go on. It works in every walkable view, other players see it, and saves remember it.
  "Fly" is also a way to travel in menus. Mods can add other ways to fly, such as a broom, through `flight-sources`.
- **An open world in every walkable view:** the front door now leads onto a real street. The city streams in around you from the same districts the town map draws, so venues, parks, roads, bridges and water are where the map shows them. Walk it, or ride a car, bike, e-bike, skateboard or rental scooter you could already travel with. Going in at a venue's door uses the ordinary travel action, with its usual time, fare, opening hours and licence rules. Your spot on the street carries over when you switch views and shows live on the town map.
- **Top and Side cameras in the 3D world,** and a choice of characters for 3D and 2.5D. Regular keeps your art style's proportions. Anime chibi draws simple little figures with painted faces and chunky hair, and is what the Top camera starts with. Both use the same counters, chairs and doors.
- **Roads with real lanes, and traffic.** Avenues, streets, highways, cobbled lanes, cart tracks and trails are built from the same strips, with pavements, crossings and bridges. Cars and vans keep to their lanes, stop at lights and for people, and are busier at rush hour. Towns are laid out half as large again to make room; older saves move with them.
- **See further in the 2D views.** Zooming out shows the world to the horizon, fading into haze.
- **A camera that frames for you.** It looks ahead where you're going, pulls back at speed and comes in for small rooms. Camera help can be set to Smart, Follow or Steady in each view.
- **The world remembers.** Your exact spot, the vehicle you're riding, where you parked and what you put down are saved, and are the same in every view and after loading. Older saves start indoors as before.
- **Put things down and pick them up again,** indoors or on the street.
- **Put things on tables and counters.** Desks, tables, worktops, bedside tables and shop counters all have room for things, by size: several small ones or one big one. They stay where you put them, look like what they are, and are saved and shown in every view.
- **Chess and poker sets are things you own.** Put one on any table and that table is where you play. Homes start with a plain table instead of fixed game tables; pubs and libraries keep theirs. A poker set with chips joins the deck of cards in the shops.
- **Tables to buy:** a side table, a dining table and a kitchen island.
- **The same things to do in every view.** Stations, people, doors, your vehicles, dropped things and benches come from one list, with the same reasons when something isn't possible. VN offers them as choices.
- **Meet on the street in multiplayer.** People playing the same scenario share the same streets, and the 2D views now show other players and companions.
- **Residents live their day where you can see it.** They walk or take the bus between places, and you can stop them on the way for a word. At each place they cook, eat, work, read, exercise and rest at the furniture meant for it. The new Residents' days option (Full or Simple) turns this off.
- **One 2D camera.** Side and Top-Down are now the same camera: tilt between them with the slider or Page Up and Page Down, turn an eighth at a time with Q and R (hold to keep turning), and drag to look around. Drag with the right button, hold Shift while dragging, or twist two fingers to look from any angle; the compass faces north again. A new Angled 2D view sits halfway. Turning swings the whole world round you, tilting starts and stops gently, and big-headed characters are only for the view from above: they grow into their real proportions as the camera comes down or moves in close.
- **Mountains, moor, marsh and meadow.** Mountain ranges rise a few tiles out from town, with pines on the lower slopes, scree and bare rock above the trees, and snow and crags at the top. You can see them from far off, and they stand where they appear to. Moors have heather and standing stones, marshes have reeds, pools and dead trees, and here and there are old ruins and the mouths of caves. The countryside has been laid out afresh, so a spot you knew outside town may look different; towns are unchanged.
- **Hills, lakes, woods and paths.** Outside town the land now rises and falls, with lakes to walk round, pine, oak and birch woods, farmland, wildflowers and winding footpaths that carry on from one part of the map to the next. It is the same land in 3D, 2.5D, Side, Top-Down, VN and on the town map, and everyone and everything stands on it at the right height. The corner of the screen names the part of the country you're in. Towns stay level, and a save made out in the country keeps its spot, or the nearest one that is now dry.
- **Games choose their views.** A scenario, in a mod or a JSON pack, can name the view it opens in and the ones players may switch to.
- **Extra townsfolk.** A new world option adds 8 or 20 more residents, with homes, work, habits and routines built from the places in that world.
- **Hands-on activities happen in the world.** In 3D, 2.5D, Side and Top-Down, cooking, washing up, workouts and the other hands-on activities use your own character at the real stove, sink or mat, with the controls beside the view. Space starts a set. Text and VN keep the full-screen version.
- **One chat for everyone.** Press T or Chat in any walkable view. Talking to a resident happens where you stand: you walk over, face each other, and lines appear in bubbles over your heads. In multiplayer the same box talks to people nearby or everyone, and `*waves*` shows as something you do.
- **Bring up a topic.** Conversations offer subjects your character knows about, each with a few ways to put it, with or without an AI model. A Roleplay switch offers them when chatting with other players too.
- **Other players see what you're doing,** such as cooking or training, instead of a figure standing still.
- **Zoom in the 2D views:** mouse wheel, pinch, `+`/`−` keys or the on-screen buttons, remembered separately for Side and Top-Down.

### Changed

- **Smoother streets and fewer draw calls.** Non-modular buildings in 3D/2.5D are now batched into 96 m quadrants (splitting lazily only
  when `revealPlayer` needs to hide a blocking building), building name signs use smaller distance-culled textures (55 m), and
  `revealPlayer` caches its last camera/target check. Per-frame `open.refresh()`, `syncOutside()` zone/door/station/resident rescans,
  `landAhead`, `houseKey`, `splitHouseCut`, and HUD status comparisons (`updateAdrift`/`updateDrone`) are now gated or cached instead of
  re-running 60×/sec, cutting Linden City 3D idle draw calls by **~31%** (307.7 → 212.7) and SwiftShader p50 frame time by **~41%**
  (339.1 → 198.4 ms). Also fixed `open-world.ts` initial `houseLook` site cache mode and added `flags.cargo` to `lyingAbout()` cache
  invalidation, hoisted per-frame Three.js scratch objects, tightened adaptive shadow downscaling, and throttled idle 2D traffic redraws
  to 30 fps within 65 m.
- What you start a life in is called a game pack now, so that "world" can mean a planet or place inside one. Game packs on the title screen are grouped by what they are like: Modern living, Medieval fantasy, Post-apocalyptic, Space, and your own.
- **People move better in 3D.** Walking and running take longer strides, with feet that stay where they land. In a fight the
  whole body turns into a blow, steps, staggers, kneels and falls.
- **Crowds are lighter in 3D.** People far away are drawn with far fewer triangles, and a group arriving no longer freezes the
  game.
- **Scenery follows the art style** in every view, not only the characters. The pixel art filter is faster.
- **Walking looks and feels more real.** In the 2D views each foot stays where it lands, strides lengthen with speed, and running
  is a stride of its own. In every view people pick up speed, slow down before they stop, and in 3D lean into starts and turns.
  An ordinary walk no longer looks like a run.
- Picking another world on the title screen now also turns off the mods it can't be used with, and turns them back on when you leave it. Mods you turned off yourself stay off.
- **Leaving a doorway no longer takes you through it.** Setting off from a door you're standing in goes where you meant to go.
- **Rooms look the same in 3D, 2.5D, Side, Top-Down and VN.** One plan furnishes each room to scale, with doors set in walls, clear walkways and furniture that matches its purpose, and every view draws from it. The 3D views gain soft shadows.
- **Top-Down characters are much larger** and the camera follows you.
- **The town map puts venues on street fronts** instead of on top of roads, with ordinary buildings between them. AI-painted map tiles need repainting to match.
- **Every world view reads better.** Characters face the way they walk, including their backs in the 2D views. Fast rides stay on screen, and the 2D and 2.5D cameras pull back as you speed up. Shop signs and windows are no longer painted over.
- **Getting there is the trip.** Reach a door on foot or by vehicle and you go straight in, without the timed journey on top. Tiredness, fares, opening hours, licences and access still count, staff can get in before opening, and with a stopped clock the walk takes the time it took. Parks and quays are entered by walking into them. The Go menu still makes timed trips.
- **Your own vehicles are taken from where they stand,** and stay where you leave them. Rentals are charged for the ride when you get off.
- **New venues no longer move the rest of the town.** Each life keeps its street plan, and two lives with the same seed no longer share one.
- **2.5D starts on the diagonal and shows more of the street,** with sun shadows, a real night and the correct walls hidden at every angle.
- **Pinch, `+`/`−` and on-screen zoom work in 3D and 2.5D.** World controls no longer overlap on phones and are at least 44 px tall on touch screens.
- **VN shows where you really are:** the street when you're outside, darker after dark, with the main actions back on desktop.
- For game makers: each view mode now lists its capabilities (`openWorld`, `ride`, `zoom`) in `world-view-mode.ts`.
- **Character, Species, Anatomy, Style, Clothing & Animation Lab Audit Remediation (Phases 1–5):**
  - **Phase 1 — Runtime Stability & CI Gates (`F-01`, `F-13`):** deduplicated reactive `each` keys across anatomy/orifice/landmark panels (`AnatomyExtensionsPanel.svelte`, `MultiOrificeControls.svelte`, `StageLandmarkOverlay.svelte`, `LabInteractionsTab.svelte`) and reconciled `scripts/body-sweep.mjs` `fitLegBends` weight validation.
  - **Phase 2 — 3D/2D Species, Skeleton & Non-Biped Parity (`F-03`, `F-04`, `F-05`, `F-09`, `F-12`, `F-14`, `F-18`):** guarded `attachHull` against `InstancedMesh` to remove the oversized maroon disc on `skeleton`; allowed bare-bones `skeleton` in `uncensored` mode; merged the `Human × Lamia-Naga` waist seam; unblocked native 2D adult puppet rendering and cleared the 2D overlay canvas synchronously on `FB:feature` switches; honored registered species `surface.pigment` when `keepsSkinByDefault` is `false`; auto-hid biped shorts on non-biped lowers and restored 2D `mushroom` cap, `ghost` translucency, and avian wing alignment.
  - **Phase 3 — Clothing Clipping, Pair Framing & Audit Performance (`F-15`, `F-19`, `F-25`):** eliminated `Skirt: Walk` knee bleed-through and reduced live garment fold counts; hid default pair clearance collider capsules behind Dev Tools, separated `Vulva × Vulva` actors, widened `Trio` spread, and adjusted bench placement; optimized crossing probes so `rig-coat-audit.mjs` and `rig-hand-audit.mjs` finish cleanly under `180s`.
  - **Phase 4 — Animation Lab UX Simplification & Mobile Ergonomics (`F-07`, `F-10`, `F-27`, `F-29`, `F-30`, `F-32`, `F-33`, `F-34`):** defaulted `AnatomyExtensionsPanel` to `Guided`; auto-collapsed mobile `ModHudOverlay`, moved mobile `StageHud` cleanly above the canvas with `>=36px` tap targets and unclipped `Debug`/`Look` tabs; hid cursor-away hover landmark pins (`Labels: Hover`); added `Face Profile`, `Side Body`, and `Feet / Shoes` camera presets; added extreme-stature scale ruler and `cm` badge; clarified explicit `18+` snapshot age rejection copy; preserved active `RenderStyle` on pair launch; added solo furniture ghost props; and added inline clothed-wearables hint.
  - **Phase 5 — Style Parity, Melanin Contrast, World Sync & Multi-Actor Performance (`F-11`, `F-16`, `F-17`, `F-20`, `F-21`, `F-22`, `F-23`, `F-24`, `F-28`, `F-31`):** scaled 3D/2.5D `chibi` toward ~3.5–4 heads (`statureMultiplier: 0.68`) with fold-free clothing; added `Sprite Preview` style filter parity (`pixel-art`, `pixel-modern`, `comic-halftone`, `watercolor`, `hard-cel`, `chibi`); enabled Bayer 4×4 dithering on opaque pixel-art ramps; strengthened `comic-halftone` borders/Ben-Day dots; unified 3D/2.5D/2D and `2.5D World` backdrops (`skipFlat2D` on `roomGroup`, `keepBackdrop: true`); expanded short-hair recognition and added vector glasses in `vector-portrait.ts` for cross-mode World character sync; boosted deep-melanin specular/rim lift and softened `porcelain` highlight rolloff; cleared draping long-hair front locks off collarbones; matched 2D closed zipper `jacket` to 3D; and added software-WebGL multi-actor `lowCost` throttling, redundant line-art pass skip, and DPR cap (`adult_pair_2`: `4.4 → 12.5 fps`, `adult_trio_3`: `5.4 → 7.5 fps` on SwiftShader CPU).

- **Cohesion & UX Overhaul — Phase 5 (Monolith Decomposition, Bundle Trim, Mobile `@media` & Test Hardening):**
  - **Bundle Trim, Code Splitting & Standalone HTML Parity (`apps/web/vite.config.ts`, `scripts/build-single-html.mjs`, `App.svelte`, `Scene.svelte`, `Title.svelte`, `You.svelte`, `OwnershipHub.svelte`, `scene2d/renderer.ts`, `harbor.webp`, `world/room-themes.ts`, `world/walk-input.ts`):** added Vite 8 Rolldown `codeSplitting.groups` (`three-vendor`, `rig3d`, `rig2d`, `scene2d`, `game-core`) and Svelte 5 dynamic `import()` for `SceneStudio`, `AnimationLab`, `WorldStage3D`, `CharacterWizard`, and `LookStudioModal`; broke accidental Three.js barrel leaks out of non-3D world stages via pure `room-themes.ts` and `walk-input.ts` modules and direct `rig2d` leaf imports; compressed and lazy-loaded `harbor.webp` (`620 KB → 221 KB`, `1280×720` q82). Initial web JS entry chunk dropped from **`9.55 MB` → `1.30 MB`** (`-86.4%`), while `scripts/build-single-html.mjs` uses `LIFESIM_SINGLE_FILE=1` (`codeSplitting: false`, high `assetsInlineLimit`) in a temporary build dir to keep `apps/web/dist/lifesim.html` (`10.29 MB`) 100% self-contained with zero external chunk fetches or relative dynamic imports.
  - **Mobile `@media` Breakpoints, Phase 4 Micro-Polish & `rAF` Visibility Guards:** added responsive portrait (`390×844`), landscape (`844×390`), and coarse-pointer (`--touch-min: 44px`) layouts across `HealthDashboard` (+ subcomponents), `CookingPop`, `RoutineBuilder`, `BrowserHub`, `StoragePop`, `StorefrontPop`, `TrainingDashboard` (wrapping `.td-strip` on narrow portrait viewports), `BankingHub`, `OwnershipHub`, `StoryDirectorPanel`, `ModelSetupWizard`, `Pictures`, `MultiplayerModal`, `PackStudio` (stacking `.meta-bar` below `560px` so `Pack Name` never clips on `390px`), `MarketHub`, `Journal`, `People`, `ModList`, `DebugMenu`, and `Pause` (eliminating title/switcher collision on `<=520px`); added `Escape` close + `use:cycleDialogTab` focus trapping to `MultiplayerModal.svelte`; added `document.hidden` / `visibilitychange` pause guards to all 7 remaining `rAF` loops (`InteriorMap`, `KitchenCounterGame`, `PoseRigCanvas`, `SceneStudio`, `StudioStage3D`, `UniversalMinigameStage`, `WorkoutStage`).
  - **Safe Incremental Monolith Decomposition (Zero Breaking Changes):** extracted `HealthClinicLabsSection.svelte`, `HealthCycleSection.svelte`, and `HealthDiabetesSection.svelte` from `HealthDashboard.svelte`; `world-ai-sprite.ts` and `WorldStageOverlays.svelte` from `WorldStage3D.svelte`; `WizardIdentityStep.svelte` from `CharacterWizard.svelte`; `lab-helpers.ts` from `AnimationLab.svelte` (preserving `:where(:not(...))` CSS specificity); `surface-region-math.ts` and `surface-region-presets.ts` from `surface-regions.ts` (full compatibility re-exports); `procedural-rig-helpers.ts` from `procedural-anime-rig.ts` (full compatibility re-exports); and grouped `core-life`'s health/clinical modules behind the internal `mods/core-life/src/health/index.ts` domain barrel with zero save migrations or ID changes.
  - **23/23 Mod Test Coverage & Top-Monolith Playwright E2E:** added `"test": "vitest run test"` to all 23 `mods/*/package.json` and added focused unit + deterministic `Game.replay` tests across all 16 previously untested mods (`social`, `style`, `bank`, `city`, `town`, `work`, `aspirations`, `diary`, `drama`, `health`, `home`, `learning`, `phone`, `story`, `transport`, `weather`); added `e2e/phase5-monoliths-mobile.spec.ts` covering `MultiplayerModal` (`Escape`, Tab trap, mode-gate, zero overflow), `HealthDashboard`, `WorldContentStudio`/`PackStudio` (`Pack Name` unclipped on `390px`), `RoutineBuilder`, `SceneStudio`, and `CutscenePlayerModal`.

- **Cohesion & UX Overhaul — Phase 4 (Visual Design System, Currency Parity & Studio Consolidation):**
  - **Multi-Currency Parity & Disabled-Reason Accessibility (`packages/engine/src/text.ts`, `mods/{aspirations,diary,ai-dialogue,style,activities,social,drama,core-life}`, `packages/bundled/src/packs.ts`, `ActionButton.svelte`, web modals):** extended `formatMoney()`/`money()` with `compact` and `grouped` options and added `stripCurrencySuffix()`; replaced runtime hardcoded `€` strings across mods, bundled helpers, and Svelte UIs with `money()` / `getActiveCurrency().symbol` (with dynamic getters on `aspirations` and `style.laundry` so runtime currency switches update immediately); converted `cafeBoardChoice.available` in `mods/social/src/outings.ts` from boolean `false` to an explicit reason string; rendered inline `.disabled-reason` inside `ActionButton.svelte` so disabled reasons stay visible on desktop, touch, and inside the Dock.
  - **Unified Warm Asphalt/Amber Design System & Component Polish (`studio.css`, `MultiplayerModal.svelte`, `Play.svelte`, `WorldStage3D.svelte`, `SlotPanel.svelte`, `ActivityStageModal.svelte`, `WorkoutStage.svelte`, `UniversalMinigameStage.svelte`, `PokerTable.svelte`, `Solitaire.svelte`, `AnimationLab.svelte`, `AnimationLibrary.svelte`, `LookStudioModal.svelte`, `StageHud.svelte`, `CharacterStudioStage.svelte`):** migrated `SceneStudio` (`studio.css`) and modal/stage UI chrome off cold teal/cyan onto `app.css` warm asphalt/amber semantic tokens (preserving card faces and green baize felt); fixed `AnimationLab` `:global` label/input bleed via zero-specificity `:where(:not(...))` selectors so `Active only` aligns inline without crushing `StudioControlField` range sliders; unclipped `LookStudioModal` Pose + Wear rows at `1280×800`, fixed `makeupStyle` clearing on save, and added dirty-close confirmation (`look-discard-confirm`) coordinating with `Pause.svelte` `Escape`/`oncancel` while preserving `StudioClothing.svelte`'s `Escape` `defaultPrevented` contract; tightened mobile `TopBar` `.recording` spacing and mobile expanded wizard HUD headroom (`16.5rem` preview height).
  - **Studio Consolidation & Active-Save Bridge (`WorldContentStudio.svelte`, `PackStudio.svelte`, `Pause.svelte`, `Title.svelte`, `ModList.svelte`, `DebugMenu.svelte`, `App.svelte`, `SceneStudio.svelte`, `StudioStage3D.svelte`, `AnimationLab.svelte`, `LabDebugTab.svelte`, `ui.svelte.ts`):** merged `PackStudio` + `WorldForgePanel` into `WorldContentStudio.svelte` (`Live Save` | `Portable Packs`) wired into `Pause → Settings → World & Content Studio` (with Creator Tools launch links) and `Title → Creator Tools`; added `embedded` mode + `Escape`/`use:cycleDialogTab` to `PackStudio`; guarded `session.takenOver` against `sceneStudio` and fixed `SceneStudio` home exit to clear `window.location.hash`; added `Load from Active Save` bridge and Dev Tools `2D Puppet & Sprite Parity` shortcut in `AnimationLab`.
  - Added unit coverage in `packages/bundled/test/phase4-currency-and-reasons.test.ts` and E2E coverage in `e2e/phase4-theme-studio-currency.spec.ts` (and updated `e2e/sandbox-studio.spec.ts` for the 4-step wizard and `World & Content Studio`).

- **Cohesion & UX Overhaul — Phase 3 (Onboarding, Hub Consolidation & Modal Polish):**
  - **Title & First-5-Minutes Onboarding (`Title.svelte`, `mods/town/src/index.ts`, `PlayGuideBar.svelte`, `ui.svelte.ts`, `Play.svelte`):** streamlined Title to **Continue**, **Play Now**, and **Customize Character** (`aria-label` keeps `Character Wizard` for add-on E2E); added symmetric `quickStart: 'Start at the Harbour'` to Harrow Bay (`town.cottage`); tucked `Animation Lab`, `Scene Studio`, `Playtest recorder`, and `Mods` under a collapsible **Creator Tools** drawer; unified Quick Customize trait cap to `3`; replaced native `confirm()` save deletion with accessible inline confirmation (`Confirm delete` / `Cancel`); persisted `ui.guideDismissed` and wired `PlayGuideBar.svelte` for Day 1–2 as a non-overlapping chrome strip across Text and full-bleed modes.
  - **4-Step `CharacterWizard` & Portrait Framing (`CharacterWizard.svelte`, `CharacterReviewStep.svelte`, `CharacterStudioStage.svelte`, `StageHud.svelte`, `StageViewPanel.svelte`, `StageFramingBar.svelte`, `multipass-ai-renderer.ts`, `rig2d-puppet.ts`):** merged duplicate Steps 1 & 2 into a clean 4-step flow rendering `<CharacterEditorTabs>` once; hid `Body & Anatomy →` after Step 1; moved `startingCycleMode` to Step 3 Health so custom gender identities can configure it; displayed `pronounDisplay` on Step 4 Review; wrapped desktop step pills & stage toolbar (`View & Export ▾`) and tightened mobile HUD badge layout so nothing clips or truncates (`Mod...`); raised 3D/2D `Portrait` (`bust`) camera framing so the head and crown stay centered and uncropped.
  - **Retired `ActionsRail` & Unified Play Pop Ownership (`ActionsRail.svelte`, `workspace.svelte.ts`, `Workspace.svelte`, `LayoutPop.svelte`, `Scene.svelte`, `Play.svelte`):** deleted `ActionsRail.svelte` and migrated retired `life.actions` out of persisted layouts; extracted `LayoutPop.svelte` and moved `stats` & `layout` `<Pop>` rendering from `Workspace.svelte` into `Play.svelte`.
  - **Strict Single-Owner Hubs (`Pause.svelte`, `You.svelte`, `BankingHub.svelte`, `Journal.svelte`, `PocketDeviceOverlay.svelte`, `BrowserHub.svelte`):** flattened `Pause → Me` to 2 nav tiers max (removing duplicate `.life-sub-tabs` in Profile); renamed `Bag & Gear` → `Bag & Wardrobe` and `Memories` → `Journal & Memories`; made `Finances` (Banking + Stock Exchange/lock card) and `Journal` (`mode="unified"`) canonical under `Pause → Me → Life`; narrowed `PocketDeviceOverlay` to `Messages`, `Calls`, `Social Feed`, `Camera`, and `Browser` plus `Open in Me` deep links, and replaced duplicate embedded Bank/Exchange/Jobs views in `BrowserHub` with portal deep-link cards.
  - **Modal Tab Clipping & `Cooking Lv.8` Fix (`CookingPop.svelte`, `StoragePop.svelte`, `cooking-level.ts`):** converted raw `skill.cooking` points (`0–100`) to the standard `0–10` level scale via `skillLevel()` so a fresh default character shows `Cooking Lv.0` instead of `Lv.8`; wrapped `CookingPop` (`Mode: Hands-on`) and `StoragePop` (`Furnish`) tab bars so desktop and mobile modals never clip.
  - Added regression unit tests in `apps/web/test/phase3-polish.test.ts` and E2E coverage in `e2e/phase3-onboarding-hubs.spec.ts`.

- **Cohesion & UX Overhaul — Phase 2B (Per-Mode Visual & Interactive Craft Upgrade):**
  - **3D & 2.5D framing, cutaway & direct in-world interaction (`room-architect.ts`, `world-camera.ts`, `WorldStage3D.svelte`):** hid front-wall doorway frames (`frontPortalFrames`) in 3rd-person/2.5D cutaway and replaced cyan portal markers with warm amber; added optional `allowFrontCutaway` pullback for full-body room framing and centered `isometric-25d` camera framing; added hover tooltips, pointer cursor, and click-to-walk/interact for NPCs, stations, and doorway portals.
  - **Top-Down illustrated architectural art & expressive characters (`world-topdown-art.ts`, `WorldStageTopDown.svelte`):** added cutaway plaster walls, patterned room flooring (hardwood planks, ceramic tiles, tatami, grass/stone path), daylight window pools, stitched area rugs with fringe, dedicated illustrated furniture props (`sofa`, `bed`, `stove`, `sink`, `counter`, `game-table`, `card-table`, `desk`, `plant`, `mat`), doorway thresholds w/ swing arcs and welcome mats, real animated 3/4-top-down Phase B/C characters (`evaluateRig2DFrame`/`paintRigActor`), and click-to-walk/hover station support.
  - **2D Side architectural props & interactive bubbles (`world-backdrop-2d.ts`, `WorldStage2DSide.svelte`):** added diagonal window sunlight shafts, room-specific wall details (pendant lights, framed art, outdoor trees), wooden doorway arches with brass doorknobs, recognizable side-view furniture silhouettes, clickable stations & doorways, and crisp in-world `[E]`/`→` action bubbles drawn after pixel/style passes.
  - **VN speaker attribution, full-bleed frosted card & scrollback (`world-stage-state.ts`, `WorldStageVN.svelte`, `Scene.svelte`):** added pure `resolveVnSpeakerLabel` so arrival/narration lines credit `Narrator` instead of an unrelated NPC; upgraded VN to a full-bleed CG viewport with a translucent floating amber-accented dialogue card, `▶ Cutscene` button, `History` scrollback toggle, inline quick choices, lifted cast bar, and portrait-aware bust framing on mobile (`390×844`).
  - **Text-mode CG hero & inline choice strip (`Scene.svelte`):** added cinematic hero height (`clamp(12rem, 30vh, 19.5rem)`), `CG` badge, prominent `▶ Animated CG` button, clickable live cast portrait strip, and deduplicated inline scene choices (`text-inline-choices`).
  - Added unit coverage in `apps/web/test/world-phase2b.test.ts`.

- **Cohesion & UX Overhaul — Phase 2A (Mode-Native Shell, MP/Time Gate & Real Simulation Wiring):**
  - Retired `Hybrid` mode (`WorldViewMode` now has 6 modes: `text`, `3d`, `2.5d`, `side-2d`, `top-down`, `vn`) with automatic storage migration (`'hybrid' → '3d'`), keeping `presentationOfWorldView('hybrid') → '3d'` for backwards compatibility.
  - Gated shared live multiplayer strictly to walkable real-time modes (`isMultiplayerSupportedMode`): hid `Multiplayer` controls in `Text`/`VN`, disabled turn-based modes in the View Mode dropdown while connected to MP, and auto-switched to `'3d'` in `enterMultiplayerMirror()`.
  - Implemented mode-native full-bleed chrome: `Workspace.svelte` hides the permanent right rail & mobile people strip outside `Text` (preserving `stats`/`layout` Pops and fixing mobile `.narrow.full-bleed` height), `Play.svelte` renders `<Dock>` only in `Text`, and `Scene.svelte` adds floating corner utilities (`Actions`, `Go`, `Map`, `Log`, `Room garments` badge) plus a solid dismissible Story/Map slide-over drawer (`onkeydowncapture` `Escape`). Kept `<CutscenePlayerModal>` and `<GarmentRoom>` mounted across modes.
  - Removed synthetic `AICompanionManager` / `DEFAULT_COMPANIONS` / `companionCount` / `generateCompanionReply` / `directorCompanionSync` / `<aside class="world-sidebar">` from `WorldStage3D.svelte` (and unused `AICompanionManager` from `WorldStage2DSide.svelte`), preserving compact floating MP peer controls when connected, adding room pills, and replacing hardcoded cyan accents across all 4 visual stages with `app.css` warm amber/asphalt tokens (`--sodium`, `--ink-on-accent`, `--sunken`, `--paper`).
  - Added event-sourced `'world.dress-state'` persistence (`mods/core-life/src/story-director.ts`, `readSavedDressState` / `setSavedDressState` in `world-stage-state.ts`) synced across all 4 stages and fixed `adultAllowed` to evaluate `session.game?.player.age ?? 0`.
  - Refactored `activity-stations.ts` around place-tag and room-kind archetypes (added `'shop'`/`'counter'`, kept outdoors/cafés/shops free of table and `Checkers Seat` spam, removed forced fallback minigame), added shared `world-station-dispatch.ts` across all 3 walkable stages, and removed direct `enterRoomById()` mutation from `WorldController.step()` so callers wrap doorway transitions in `session.mutate()`.
  - Fixed mobile portrait/landscape `.interact-banner` specificity (`WorldStage3D`, `WorldStage2DSide`, `WorldStageTopDown`) and mobile portrait `VN` utility bar placement (`Scene.svelte`). Updated `world-views-phaseE.test.ts`, `world-controller.test.ts`, and `e2e/world-multi-mode.spec.ts`.

- **Cohesion & UX Overhaul — Phase 1 (Input Safety, Replay Integrity, Slim TopBar & Mobile Ergonomics):**
  - Replaced direct `game.world.flags` mutations in `mods/core-life/src/dialogue-presets.ts` and `mods/core-life/src/minigames.ts` with event-sourced `story.dialogue-presets` and `story.custom-minigames` reducers (`story-director.ts`), backed by `mods/core-life/test/custom-presets-replay.test.ts`.
  - Hardened `WorldStage3D`, `WorldStage2DSide`, and `WorldStageTopDown` input hygiene: guarded `onKeyDown` against open modals, typing, modifiers, and native dialogs; cleared held keys on modal open and window `blur`; added `pointerlockchange` sync, pointer capture/cancel/lostpointercapture, `reset()` (`0` key + Director button) in `world-camera.ts`, 4s `statusNotice` auto-clear, desktop joystick hide, touch `[E]` keycap hide, and `aria-modal`/`cycleDialogTab`/`Escape` handling on `hairStationModal` and `mp.pendingPrompt`.
  - Auto-paused the real-time clock in `Play.svelte` whenever `modalOpen` is active; added global `F` (`All actions…`) shortcut alongside `A` in `Text`/`VN`, mode-aware `keysForMode()` in `KeysPop.svelte`, and bound visible `Dock` count to `commandFor`.
  - Redesigned `TopBar.svelte` into a single-row desktop bar (`48px`, `6` buttons) with a View Mode dropdown (`view-mode-trigger`) and Clock & Time popover (`clock-popover-trigger`), zero offscreen controls and `>=44px` touch targets on mobile portrait (`390×844`, compact day/date inside clock pill), and slim `80px` combined chrome (`39px` TopBar + `41px` Dock) on mobile landscape (`844×390`). Fixed `min-height: 0` on `WorldStageVN`, `WorldStageTopDown`, and `WorldStage2DSide`.
  - Migrated hardcoded modal `z-index` values onto `app.css --z-*` tokens (`App`, `ModelSetupWizard`, `PackStudio`, `LookStudioModal`, `CutscenePlayerModal`, `MultiplayerModal`, `ActivityStageModal`, `Solitaire`), lowered expanded `InteriorMap`/`ExteriorMap` to `--z-pop` with modal-aware `Esc` capture guards, and upgraded `CharacterWizard.svelte` with `cycleDialogTab`, focus save/restore, and `Escape` close respecting `e.defaultPrevented`.

- **Character Architecture Overhaul — Phase E (World & Gameplay Multi-Mode Views):**
  - Extended `WorldViewMode` (`apps/web/src/lib/ui.svelte.ts`) with `side-2d` (**2D Side**), `top-down` (**Top-Down**), and `vn` (**VN**) alongside `text`, `hybrid`, `3d`, and `2.5d`, with safe `localStorage` persistence (`lifesim.worldViewMode.v1`) and zero simulation/save mutations.
  - Updated `TopBar.svelte`, `Play.svelte`, and `session.svelte.ts` so `Text` and `VN` stay turn-friendly (respecting `clockConfig.realTimeInText`) while walkable modes route `WASD`/`E` cleanly with zero mobile horizontal overflow.
  - Added shared pure projection module `apps/web/src/components/world/world-stage-state.ts` (real `characterRigPaletteOf` species/outfit palettes, `ADULT_AGE = 18` dress-state enforcement, room landmarks/stations/portals, invertible side/top-down coordinates, and hit-testing) and `apps/web/src/components/world/world-backdrop-2d.ts`.
  - Upgraded `WorldStage3D.svelte` (`3D`, `2.5D`, `Hybrid`) with unified `RenderStyle` lighting & tone mapping, `applyPixelPostPassIfNeeded` overlay canvas, `createMotionCadenceStepper` override in Director, Phase A `effectiveStagePixelRatio` & held-frame skip, `document.hidden || modalOpen` pause, click-to-inspect NPC hit-testing, clean WebGL disposal (`forceContextLoss`), and mobile-safe HUD layout.
  - Added modular live 2D stages: `WorldStage2DSide.svelte` (parallax room backdrop + Phase B/C rigged 2D actors), `WorldStageTopDown.svelte` (floorplan/tile room + directional species-aware tokens + clickable doors/NPCs), and `WorldStageVN.svelte` (atmospheric room backdrop + live rigged bust portraits + speaker rail & dialogue box).
  - Added unit coverage in `apps/web/test/world-views-phaseE.test.ts` and Playwright E2E coverage in `e2e/world-multi-mode.spec.ts`.

- **Character Architecture Overhaul — Phase C (Integrated Species Models & Facial/Jaw/Limb Craft):**
  - Integrated `bovine` and `kobold` into the real projected head-mesh snout pipeline (`muzzle-fit.ts`, `universal-human-data.ts`), removing the bolted-on `SphereGeometry` bovine muzzle and duplicate floating kobold snout lofts, and adding bilateral spring-driven bovine ears (`species-model-builder.ts`).
  - Added canonical `mouthTreatmentForHead` (`'human' | 'snout' | 'beak' | 'creature'`) to suppress human lipstick and glossy wet lip roughness ovals on non-human plain mouths (`face-texture-painter.ts`, `painted-face.ts`).
  - Upgraded the hinged avian beak with a sculpted cere collar, nares indents, curved culmen hook, and overlapping tomia edge (`species-model-builder.ts`).
  - Extracted modular `species-feet-builder.ts` (paws with ventral plantar shading & curved claw tips, cloven bovine/deer/satyr hooves, equine fetlock tufts, scuted talons with rear hallux spurs) and `species-crests-builder.ts` (equine/centaur neck-crest mane & forelock, canine/feline cheek-fur ruffs, draconic/reptilian dorsal head-crests) from `species-model-builder.ts`.
  - Unified 2D species head/mouth/foot parity across `animal-face-2d.ts` (`bovine` + `kobold` muzzles, multi-angle hinged `drawBeak2D`), `vector-portrait.ts`, `anime-face-2d.ts` (suppressing human nose/lips behind snouts and beaks), `species-layers.ts` (matching forelock/crest accents without duplicate muzzles), and `illustration.ts` (cloven hooves, equine fetlock tuft, paw claws/pad, talon hallux).
  - Added unit coverage in `apps/web/test/species-craft-phaseC.test.ts`.

- **Character Architecture Overhaul — Phase B (Universal Data-Driven Animation & IK Engine):**
  - Added pure, allocation-free declarative `AnimationClip` evaluator, easing curves (`linear`, `smoothstep`, `easeInOutCubic`, `easeOutBack`, `hermite`, `quintic`), layer masks, and `AnimationClipRegistry` (`apps/web/src/lib/rig3d/animation-clip.ts`) with multi-keyframe overlapping-action built-ins (`apps/web/src/lib/rig3d/builtin-clips.ts`).
  - Added dual-clip shortest-arc quaternion cross-fader (`apps/web/src/lib/rig3d/animation-mixer.ts`) with Hermite S-curve blending and stage-root `rebase` support, replacing abrupt Euler loop switches in `body-animation.ts` while leaving furniture, stride, spell, and static-pose solvers intact.
  - Extended `resolveBodyMotion` (`apps/web/src/lib/rig3d/body-motion.ts`) with `bipedalLegs`, `hipDropScale`, `tailEnergy`, and `wingEnergy`, preventing non-bipeds (`centaur`, `lamia-naga`, `merfolk`, `arachnid`) from inheriting biped hip-drop/squat plunges or leg tracks during expressive actions, plus exact biped floor grounding on grounded clip loops.
  - Added damped harmonic secondary-motion springs (`apps/web/src/lib/rig3d/secondary-springs.ts`) wired into `species-model-builder.ts` for inertial tail whip/follow-through, bilateral left/right ear bounce & independent twitches, and wing settle (100% deterministic at `dt <= 0`).
  - Added `getLiveMotionState` on `Rig3DInstance` (`rig3d-types.ts`, `procedural-anime-rig.ts`) wired through `stage-render-loop.ts`, `rig2d-puppet.ts`, and `rig2d-skeleton.ts` so the 2D puppet mirrors live 3D breath, bilateral blink, gaze, and jaw state 1:1.
  - Added unit coverage in `apps/web/test/animation-engine-phaseB.test.ts`.

- **Character Architecture Overhaul — Phase A (Modular Rig & Performance):**
  - Modularized `apps/web/src/lib/rig3d/procedural-anime-rig.ts` (`5,490 → ~4,220` lines) by extracting 7 cohesive sub-modules (`rig-surface-math.ts`, `rig-debug-overlay.ts`, `rig-anchors-sites.ts`, `rig-collider-contacts.ts`, `rig-head-hair.ts`, `rig-wardrobe-builder.ts`, `rig-pose-retarget.ts`) with full re-export compatibility and zero changes to `lifesim-uncensored` hook contracts.
  - Added incremental live update fast paths on `Rig3DInstance` (`updateHairLive` for hair style/bangs/back/texture swaps, `updateGarmentColorsLive` for top/bottom/accent color swaps) wired through `computeHairGeometrySignature` and `computeGarmentColorSignature` in `stage-rig-builder.ts` with safe fallbacks for headwear, shoe vertex colors, and uncensored mode.
  - Added held-frame WebGL redraw skipping (`StageRenderCache`, `computeStageRenderKey`, `shouldSkipStageRedraw`) and hoisted per-frame scratch allocations in `stage-render-loop.ts`, paired with `forceRedraw` on `pinView()` / `Compare modes` captures.
  - Added viewport- and GPU-adaptive `effectiveStagePixelRatio` in `studio-review.ts` (preserving desktop `studioPixelRatio` parity while capping mobile `< 640px` DPR at `<= 1.25` and stepping down slow GPUs with hysteresis).
  - Added unit coverage in `apps/web/test/rig-phaseA-modular.test.ts`.

### Fixed

- Flying in the 2D views: the land fills the picture at the same angle as on the ground, however high you go and however you tilt, instead of ending at a
  horizon that made the world seem to curve. The whole aircraft stays in the picture and clear of the buttons, its shadow has its own shape, and
  rotors turn as discs. Flying low over a town takes about a third less time to draw.
- The room buttons of the house you left are gone while you ride or fly, in every view. Pressing one used to put you back indoors.
- In 2D, parked cars seen from a corner lost their cabins and their wheels were slivers; thin lines crossed the roads; and distant towers could be seen through.
- Art styles in the world: painterly and watercolor no longer lay a brown or grey veil over every colour in the 2D views, and in 3D their
  tinted lamps no longer turn grey roads brown and white walls tan.
- Nights in 3D are dark now, as they already were in the drawn views, and street lamps light the ground under them in 3D and 2.5D.
- On a shared server, players on a world far from the first one, such as Nacre, were shown in the wrong place to each other.
- A hired boat or aircraft left a long way from where it was hired could no longer be seen or used.
- In VN, running out of air on a spacewalk did nothing. You are hauled in now, and the caption says how far off you are.
- In 2.5D there were no stars or planets in the sky.
- Horse heads: a fringe no longer hangs out in front of the eyes, and two spikes of skin on the forehead are gone. The mane's own forelock is
  hair-coloured, and shows only where there is no fringe. A werewolf's cheeks have fur lying along the jaw instead of ridges.
- Farms outside medieval worlds are open beds with a shed and a fence, not a solid building nobody could walk into.
- Two places in a town laid out from a kit no longer end up sharing one door.
- Knocked out by one of the lost at the clinic, you no longer come round beside them, and they don't take your money.
- Nobody mentions phones, traffic or television in worlds that have none, work sends word some other way there, and gossip about how you
  helped someone says your name.
- You keep your stance in a fight when something else in the game changes; for a moment you used to drop it.
- A world made in World Forge can be started again. It stopped with an error before the first day.
- Worlds made in World Forge have a card of their own on the title screen and no longer bring Linden City along. A pack says it is
  a world with `"world": true`.
- Names on shop signs in 3D stand in front of the board instead of half inside it.
- The top bar no longer runs together on narrower windows: Multiplayer moves into the view menu.
- Rifles and shotguns are held level in 3D, with the front hand under the barrel.
- Modules added to the game and on by default now reach browsers that had chosen their modules before.
- **Prepare pictures of every place** draws every place as it looks now before going on to other times and weathers.
- The key **1** (and the first button under Now) no longer gets stuck picking up and putting down the same thing when a place
  has nothing better to offer.
- Pinned shortcuts set to the top bar stay in the dock on phones and narrow windows, where they used to disappear.
- On a phone, a district button on the town map now shows every place in that district.
- Standing or landing on a flat roof puts your feet on it, not in the air at the height of its highest turret or chimney.
- Number keys cast spells in a fight again after switching views, instead of pressing a button in the action bar.
- Someone you are fighting no longer walks off because it is time for work.
- Medieval houses have plaster and timber gable ends in place of solid thatch, and in 2D a house only lowers its walls once it
  hides you to the waist.
- Castle and town walls, and houses with a stone base, draw whole in the 2D views: no missing battlements or false ledges.
  Torches and windows light up at dusk instead of glowing all morning, and torchlight lies on the ground.
- **Solid scenery in the 2D views.** Houses, trees, animals and traffic no longer turn see-through near the horizon: distance only
  tints them, and they rise from behind the edge of the land as you come closer. Streets and fields run on to the top of the
  picture, and the sky shows only where the ground ends: from up in the air, over open water, or where the land falls away. Only what really hides you makes way, houses by
  lowering to an outline, and chimneys no longer stand in front of their roofs.
- Opening a park or any other place without rooms no longer crashes the 3D, 2.5D, Side and Top-Down views.
- Rooms in a place with "bed" in its name, such as a two-bed flat, are no longer all styled as bedrooms.
- The 3D world's sky follows the time of day; its colours were being ignored.
## [0.10.0-alpha.7] - 2026-12-22

### Changed
- **GitHub Pages, Install Guides & Public Repo Polish:**
  - Enabled GitHub Pages workflow deployment at `https://pink-kitsune-420.github.io/lifesim-public/` with relative `./` manifest/icon paths and OpenGraph metadata in `apps/web/index.html` for clean subpath hosting.
  - Refreshed `README.md`, `docs/ALPHA.md`, and `docs/RELEASE.md` with prominent play-now links, CI/Pages badges, ordered install options, Render Unification highlights, and a documentation index.
  - Stabilized CI with `scripts/run-tests.mjs` (running timing-sensitive `body-ports`, `skin-contacts`, `saves`, and `species-model` sequentially), parallel `checks` / `unit` / 8-way sharded `e2e` jobs in `.github/workflows/ci.yml`, `enablement: true` in `.github/workflows/pages.yml`, and cloud-CI timing budgets in `apps/web/test/`.

### Fixed
- Prevented mobile `TopBar.svelte` clipping on `390×844` and `360×640` viewports by moving clock/multiplayer controls, view switcher, and the Multiplayer button into the horizontally scrollable `.state` row so `Me`, `Phone`, and `Settings` remain unclipped and `.story` stays `>= 180px`.
- Updated `e2e/a11y.spec.ts` to match `/^Motion\b/` unambiguously, marked heavy Studio E2E tests slow (`animation-lab.spec.ts`, `studio-foundation.spec.ts`), and raised the pinned-image poll timeout in `studio-review.spec.ts`.

## [0.10.0-alpha.6] - 2026-12-22

### Changed
- **Phase 10 — Render Unification Polish & Sign-Off Sweep:**
  - Removed legacy paper-doll `#ecb955` orange accents (waist-band, diagonal sash, elbow/knee rivet dots, orange cuffs/shoe soles, blazer collar, ear dot) from `semi-realistic-illustrated` and `comic-halftone` 2D puppet mode (`apps/web/src/lib/rig2d/illustration.ts`), adding crisp graphic-ink outlines (`0.78`) and subtle halftone dot shading in the torso shadow wedge while keeping `puppetIllustration: 'paper'` intact.
  - Added deterministic 2D coat marking painters (`apps/web/src/lib/rig2d/species-surface-2d.ts`: `resolveCoatMarkings2D`, `paintFaceCoatMarkings2D`, `paintLimbCoatMarkings2D`, `paintTorsoCoatMarkings2D`, `paintRegionCoatMarkings2D`) supporting all 9 motifs (`stripe`, `flecks`, `patch`, `countershade`, `scale`, `marble`, `leaf`, `plume`, `circuit`) wired across `contour-limb.ts`, `illustration.ts`, `vector-portrait.ts`, `anime-face-2d.ts`, `anime-anatomy-2d.ts`, `rig2d-puppet.ts`, and `species-layers.ts`.
  - Added `SPECIES_COAT_TYPES` entries for `anthro-bovine` (`holstein`, `belted`, `roan`, `highland`) and `anthro-feline` (`tuxedo`) in `mods/core-life/src/species-registry.ts`, and aligned built-in species presets in `SpeciesBodyPlanTab.svelte` and `AnimationLab.svelte` with `SPECIES_COAT_TYPES` while preserving legacy `CoatColorId` values and deterministic replay.
  - Unthrottled stepped `12fps` `autoSpin` and stepped `viewTurn` HUD yaw readouts in `apps/web/src/components/stage/stage-camera-input.ts` so visual stepping and HUD angle feedback match 1:1 while keeping `smooth` throttled at 100 ms.
  - Added side-by-side **Compare modes** preview (`apps/web/src/components/stage/stage-mode-compare.ts` + `StageModeCompare.svelte`) toggled from `StageViewPanel.svelte` using the single existing WebGL renderer (synchronized `3D` | `2.5D` | `2D` | `Sprites` cards, 4-column desktop / 2×2 mobile `390×844`).
  - Added `--styles` support to `scripts/set-view-sheet.mjs` for cross-style rotation sweeps, hoisted scratch objects and constant 8-direction offsets in `FlatAnimeLineartPass`, added strict camera+version part-ID target reuse on held stepped frames, and skipped redundant 2D puppet canvas repaints on unchanged held frames.
  - Added unit and Playwright E2E coverage (`species-surface-2d.test.ts`, `rig2d-parity.test.ts`, `stage-split-contract.test.ts`, `flat-anime-lineart-cache.test.ts`, `e2e/phase10-polish.spec.ts`).

- **Phases 5–6 — Motion Feel & Unified Art Style Profiles:**
  - Added shared presentation-only motion cadence helper (`apps/web/src/lib/presentation/motion-cadence.ts`) supporting `smooth`, `24fps`, and `12fps`, optional `holdFrames` / pose-hold beats, and stepped camera turns (`view-turn.ts`, `stage-camera-input.ts`) wired through `StudioStage3D.svelte`, `stage-render-loop.ts`, and `stage-pair-frame.ts` without altering simulation time or replay determinism.
  - Aligned sprite loop manifests (`sprite-loop.ts`, `bake-sprite-loop.ts`, `sprite-baker-2d.ts`) with active style `renderStyleId` and cadence metadata while keeping approved `frameCount` / `frameMs` / `durationMs` timing unchanged.
  - Unified `StyleThemeId` and `FLAT_2D_STYLE_OPTIONS` into one canonical `RenderStyle` profile registry (`apps/web/src/lib/rig3d/render-styles.ts`) with 11 built-in profiles (`modern-anime-cel` default, `hard-cel`, `soft-anime-cel`, `semi-realistic-illustrated` with explicit `bodyShapeAmount: 0`, `painterly-cozy`, `editorial-realism`, `watercolor`, `comic-halftone`, `pixel-art`, `pixel-modern`, and `chibi` with `CHIBI_PROPORTION_TARGETS`), legacy alias mapping for zero save breakage, mod registration (`registerRenderStyle` / `unregisterRenderStyle` protecting built-ins), and Scene Studio / model-sheet cache keying by `bodyShapeCacheKey`.
  - Wired the unified style picker and cadence override (`Auto (from style)` + `Smooth` / `24 FPS` / `12 FPS` + reset) through `control-catalog.ts`, `StageHud.svelte`, `StageViewPanel.svelte`, `ArtStylePicker.svelte`, and `rig3d` shader program cache keys.
  - Added unit and E2E coverage (`render-styles.test.ts`, `motion-cadence.test.ts`, `e2e/phase5-6-styles.spec.ts`).

- **Phase 9 — Declarative Controls Refactor & `StudioStage3D.svelte` Split:**
  - Extended the Studio property registry (`apps/web/src/lib/studio/registry.ts`, `sections.ts`, `character.ts`) with high-level `CONTROL_GROUPS` (`View`, `Body`, `Look`, `Anatomy`, `Animation`, `Scene`), explicit `rendererSupport` (`'2d' | '3d' | 'both'`), `visibleWhen`, context-aware `available` disabled-reason predicates, and `rendererHint` metadata (`control-catalog.ts`).
  - Added unified declarative field/panel components (`StudioControlField.svelte`, `DeclarativeControlPanel.svelte`) preserving favorite/reset inspector features, compact curated pages, custom/mod slots, keyboard accessibility, non-blocking flat-from-3D fallback hints in 2D mode, and visible disabled reasons (AGENTS rule 5).
  - Consolidated duplicated control markup across `BodyPlanControls.svelte`, `BodyMaterialControls.svelte`, `IndividualFeatures.svelte`, `NailFinishControls.svelte`, `GumControls.svelte`, `HeadFaceControls.svelte`, `SpeciesBodyPlanTab.svelte`, `SkinSection.svelte`, `HairSection.svelte`, and `OutfitTab.svelte` (preserving every custom widget, species search, Animal Look switcher, coat swatches, and undo grouping).
  - Split `StudioStage3D.svelte` (3,630 lines → thin orchestrator) into cohesive typed modules under `apps/web/src/components/stage/`: `stage-polish-loader.ts`, `stage-exports.ts`, `stage-rig-builder.ts`, `stage-camera-input.ts`, `stage-render-loop.ts`, `stage-pair-frame.ts`, `StageToolbar.svelte`, and `StageLandmarkOverlay.svelte`.
  - Synced live renderer mode (`3d` / `2.5d` / `2d`) into Studio context and added unit, contract, and Playwright E2E coverage (`studio-controls-catalog.test.ts`, `stage-split-contract.test.ts`, `e2e/phase9-controls.spec.ts`).

### Fixed
- **Phase 8 — Unified Species Registry & Capability-Driven Body Plans:**
  - Consolidated all 57 species definitions (`FANTASY_SPECIES`, `SPECIES_DEFAULT_PLANS`, `statureProfiles`, pigments, coat types, head morphs, and capability flags) into one canonical declarative registry (`mods/core-life/src/species-registry.ts`), re-exported via `@lifesim/bundled` and `apps/web/src/lib/rig3d/species-registry.ts`, with mod registration hooks (`registerSpecies`, `registerSpeciesPlan`, `registerSpeciesLineage`, `registerSpeciesOrigin`) exposed on `window.__LIFESIM_MOD_API__`.
  - Replaced hardcoded `speciesModel` / `speciesId` / `activeSpecies` name branches across `core-life`, `bundled`, `rig3d`, `rig2d`, `scene2d`, and Studio species/body-plan UI components with descriptor and capability queries (`speciesCapabilitiesFor`, `resolveSpeciesCapabilities`).
  - Closed the four remaining `SPECIES-AUDIT.md` glitches: shark tail now resolves to `aquatic-shark` (5 tail bones) instead of `reptilian-thick`; skeleton surface resolves to `bone` instead of `skin`; `anthro-lagomorph` now has a dedicated `muzzle-lagomorph` head in both 3D and 2D (unlocking all three Animal Look levels for Rabbit); and 3D animal-eared/muzzled heads smoothly tuck protruding human outer ears onto the scalp (and omit human `inkEarVerts`) without altering mesh topology, UVs, or landmarks.
  - Added `apps/web/test/species-registry.test.ts` and `e2e/species-registry.spec.ts` covering registry completeness/parity, glitch fixes, mod registration, static branch guards, save migration & replay, and cross-species body-plan ports/motion.

- **Phase 7 — 2D Feature Parity & Outfit/Framing Alignment:**
  - Excluded alpha-cutout overlays (`isTextureCutOverlay`, e.g., body-hair cards and shells), fluid materials (`isFluidMaterial`), and non-depth-writing translucent shells/lenses (`opacity < 0.9`) from `FlatAnimeLineartPass` part-ID and normal passes so 2.5D renders never draw stray rectangular or black ink rings.
  - Marked bubble glints, spell motes, and `spell-exchange` gems as `isNonStructural` so glowing FX skip outline passes in 2.5D.
  - Added shared `puppetUnsupportedFeatures` / `puppetDrawsCharacter` capability declaration (`src/lib/rig2d/puppet-capabilities.ts`) used by both `spriteUsesPuppet` and `StudioStage3D` (solo and pair scenes). Unsupported wearables, accessories, glam makeup, painted nails, skin marks, bionics, genetic mods, multi-arm plans, 3D-only spell loops, and active fluids trigger a coherent whole-character fallback to flat-from-3D (`data-drawing-fallback="feature"`, badge `'2D drawing, from 3D for this look · '`). Default `'none'` / `'natural'` makeup remains in 2D puppet mode.
  - Added `illustrationForFlatStyle` shared by `StudioStage3D` and `bakeSpriteSourceFrames`/`bakeSpriteLoop`, and updated `illustrator(...)` so omitting explicit `parts` matches `palette.topStyle` and `palette.bottomStyle` (blazer/jacket, hoodie, button-up, sweater/long-sleeve, short-sleeve tee, tank, dress, skirt, shorts, jeans/trousers) while preserving explicit Scene Studio ensembles. Bare arms and legs now omit fabric cuffs, buttons, and sleeve folds.
  - Expanded tall-character (`118%` height) headroom in `spriteLayout` (with extra crown margin for kemonomimi/headwear/horns while keeping the `100%` `baseHeight / 2.4` contract intact) and added `computeRig2DFullFraming` in `rig2d-puppet.ts` so `360 px` cells never crop tall hair or ears.


- Extended optional **AI Sprite Polish** to **2D mode**: added `studio` (5-angle) and `cutscene` (6-view) viewsets alongside `side-scroller`, live AI-polished playback in Studio 2D/2.5D and 2.5D World views with a Before/After toggle and seamless deterministic fallback for unpolished poses, clips, or angles, AI-composited `2D Sheet ZIP` exports with `aiPolish` metadata, automatic invalidation on character/outfit/style edits, native-resolution chroma extraction before downscaling, 3-ring despill, inward edge color decontamination, and tightened chroma-excess extraction to eliminate darkened/anti-aliased magenta, green, and cyan slivers and border halos on both light and dark backgrounds.

- Added optional two-stage **AI Polish** to the Studio / Animation Lab **Sprites** preview: lock a 2-view Hero reference card, then restyle each direction's 8-frame `4 × 2` grid with auto-contrasting chroma extraction, a generous dilated rig keep-mask, spill defringing, Before/After toggle, per-direction reroll, IndexedDB persistence, and instant recomposition across Standard, Modern, and Retro treatments without extra AI calls. Added an offline **Export Polish Kit** ZIP (works with AI off) and `/images/edits` multipart support for OpenAI-compatible image backends.

- Added an animated **Sprites** preview and ZIP export in Studio / Animation Lab for side-scroller (left/right), top-down eight-direction (50° tilt), and top-down four-direction (cardinal subset) sheets. Preview idle or walk loops in **Standard** (`128 × 148`), **Modern** (`80 × 92`), or **Retro** (`56 × 64`) treatments at native and enlarged scale with playback, stepping, phase-preserving direction switches, light/dark backgrounds, bounded caching, and automatic whole-character fallback to flat-from-3D when a character or view uses features the 2D puppet does not draw.

- Fixed full-length trousers in the illustrated 2D puppet leaving a narrow skin edge exposed along the front of the leg in profile.

- In 3D, Soft Anime Cel and Semi-Realistic Anime now give human faces smoother eye sockets, tapered lashes and brows, and a consistent nose shape through turns. Lips ease closed after speech and keep the teeth in shadow as they meet. The 2D puppet, 2.5D view and mouth inspection keep their existing appearance.

- Removed jagged lines across the hips and knees of trousers in 3D and 2.5D anime views.

- Fixed invisible faces and body skin in Animation Lab and other anime views on Firefox with Mesa graphics.

- Fixed an oversized jaw shadow that darkened shoulders, upper arms and clothing in anime views. Painted faces also keep their skin tone around the chin without pale rings below the lips in 3D and 2.5D.

- Soft Anime Cel and Semi-Realistic Anime now draw a shorter, tapered lower face with a smaller nose in profile, a lighter lip tint and a short mouth line that follows speech. The cheek stays lit through turns, with a clearer resting mouth and fewer stray lines along the jaw. The changes apply to painted faces in 3D and 2.5D. Mouth inspection, muzzles, Editorial Realism and the 2D puppet keep their existing appearance.

- Soft Anime Cel and Semi-Realistic Anime now paint eyes, brows, blush and lips onto the 3D head using the illustrated puppet's drawing tools. Facial features follow the head through turns in 3D and 2.5D. Hair has flatter colour, a shine band and lighter lines inside braids. Custom optics keep their mesh details.

- Fixed a square of ink near the groin in the anime 3D and 2.5D views. See-through surfaces cut out by their texture, such as body-hair shells and decals, now draw with the skin under them instead of getting an outline along their geometry's edge.

- Anime styles now draw the 3D rig in ink in the 3D, 2.5D and flat 3D views. The outer outline keeps the same width on screen at any zoom, thins toward fingertips, toes, hair and tail tips, and covers hair, clothing and species parts too. Lines appear where one part passes in front of another (one line where a thigh crosses the belly) and where forms fold, not along polygons. A few short marks at the collarbones, under the chest, under the kneecaps and at the navel fade in by view angle. Soft Anime Cel and Semi-Realistic Anime get the full set; other styles get it in proportion to their stylization, and Editorial Realism looks exactly as before. Mods can add their own marks with `registerInkMark`. The illustrated 2D puppet is unchanged.

- The 3D, 2.5D and flat 3D views now shade anime styles like a drawing: large, hard-edged shadow shapes from simple body volumes instead of every fold in the mesh, with an optional darker core tone, one light from the upper left that turns with the camera, and shadow colours set per style. The face front stays lit, and the throat under the jaw, under the chest, the inner thighs and skin under a hem stay shadowed. Soft Anime Cel and Semi-Realistic Anime get the full look; other styles get it in proportion to their stylization, and Editorial Realism looks exactly as before. Mods can paint their own always-shadowed or always-lit areas with `registerShadowBias`. The illustrated 2D puppet is unchanged.

- Anthro heads in the illustrated 2D puppet (wolf, cat, horse, lizard, dragon, werewolf, raccoon, bat, mouse and rat) now read as animal heads from the front and three-quarter views: the snout runs up between the eyes, the chin and cheeks follow the muzzle instead of a human jaw, and the snout overlaps the far cheek as the head turns. From a High shot the snout comes down over the mouth; from a Low shot the underside of the jaw shows. Profiles, humans and kemonomimi look the same as before.

- Low and High cutscene shots now tilt the illustrated 2D puppet through the full camera move. Steeper Studio angles and lying or sleeping poses still use the flat 3D view.

- At three-quarter angles, the far sleeve of the illustrated 2D puppet now tucks behind the jacket and follows the arm as it lifts.

- **License: now Apache-2.0** (was MIT). You can still use, change, sell and share LifeSim freely, and characters you make are yours. Contributors now grant a patent license, and anyone who sues over a patent in LifeSim loses theirs. The LifeSim name isn't licensed, so changed versions use their own name. Modding examples stay MIT. Earlier releases stay MIT. Releases and the web build now ship a `NOTICE` file.

- Illustrated rigs share material lighting, contact shadows and style-dependent outlines. Quadrupeds use the mesh rig’s hindquarter profile and leg flexion when available. Independent drawings can still run without a 3D rig.

- Illustrated quadrupeds now turn around a shared hindquarter centerline. The rump covers the arms in rear view and the tail rests over the coat. Use **Tail aside** for a clear view in the illustrated studio.

- Illustrated inspection cameras track the selected attachment through motion and zoom. Rear cameras turn the puppet, and full views keep long quadruped bodies in frame.

- Switch between 3D, orthographic 2.5D and illustrated 2D on a single procedural character in Animation Lab or Character Wizard. Section follows the selected port with a movable slice and a depth profile. Switching views keeps the current rig and contacts.

- Double Pocket Arcade’s default resolution on both axes. Choose 1–4 px in the style workshop and retain the previous 4 px look in older scenes and style files.

- Clean up [pixel art](docs/STUDIO.md#pixel-art) in Scene Studio with solid color groups, clearer eyes and fewer fabric speckles. Set pixel size per actor and use Portrait, Character design and 2D parts in Pixel art mode.

- Keep illustrated eyes looking along the face in profile across Scene Studio designs. Add facing controls for each actor and support left-facing portrait links.

- Save separate 2D and 3D art styles for each Scene Studio actor. Inspect seven 3D rendering choices in Portrait and mix illustrated face shapes, eyes, fringes, hands and outfits from four starting designs.

- Redraw Scene Studio’s Ink, Painted and Anime cel actors with curved limb silhouettes, turning faces and layered eyes and hair. Compare four [character designs](docs/STUDIO.md#character-design), tune proportions in the style workshop and inspect the moving portrait without changing shot framing.

- Add Painted, Anime cel, Cut paper and Pixel art to [Scene Studio](docs/STUDIO.md#drawing-modes). Mix drawing modes per character, apply one mode to the cast and reuse its instructions for generated artwork.

- Mix and share art styles in the Scene Studio workshop. Preview five new finishes, compare a shot before and after editing, and reuse character settings and prompts in Display settings. Preserve torso depth in profile and improve illustrated clothing, hair, hand and shoe proportions, species colors, and shading on moving lower bodies.

- Add [Scene Studio](docs/STUDIO.md#scene-studio) with a shared timeline for orthographic rigs, illustrated actors, drawn parts and sprite sheets. Draft motion and artwork using local or cloud models, edit offline and export frames or sheets.

- Adapt Sit, Lounge and ordinary travel to the fitted lower body. Centaurs settle onto the chest with an upright torso and free hands on the folded forelegs. Keep replacement waists independent of hidden thighs and let flexible bodies rest on their own supports.

- Give centaurs with a human head and automatic surface the selected human complexion above the waist. Keep the horse coat and its directional hair on the lower body, with a feathered transition across the abdomen. Explicit full-body materials remain available.

- Vary the lay and sheen of the short equine coat across the flanks, hindquarters and limbs. Flatten the inner thigh roots where they meet the pelvis and adjust the underside to preserve clearance through a stride.

- Shape both sides of the centaur croup and hind thighs with separate gluteal and hamstring contours. Update the coat and lighting normals from the solved leg pose during movement, rest and stance changes.

- Round both sides of the centaur croup and taper the fuller upper hind legs toward the stifles. Preserve the original animation weights along the back, joint positions and hoof contacts.

- Shade the centaur hindquarters from lighter flanks to a darker midline beneath the tail, following the moving coat. Keep the selected coat palette.

- Allow extension ports to specify a directional opening profile before the solver applies contact constraints. Existing ports retain their previous response.

- Add a directional short coat to the centaur barrel, waist and legs. The Centaur preset selects Automatic · horse coat so the upper body retains the chosen skin tone. Explicit coat colors still work. Match the foreleg contact calculation to the adjusted shoulder surface.

- Give species suggestions the extension's current field values so optional appearance changes can respect the selected body configuration.
- Draw species features and replacement limbs in 2D previews using the resolved body plan. Hide replaced human limbs, debug lines and clothing cuffs.
- Smooth switching between gestures, supported poses and idle. Reset extra joint rotations between frames to prevent cumulative twisting of the centaur spine and tail.
- Search species by body plan and keep manual choices when changing models. Filter extension controls, restore a section in one undoable operation and apply optional species suggestions to unset fields. Explicit preset values now take priority over shape defaults.
- Keep quadruped support continuous when changing kneeling poses. Explain shared 2D previews and the default skeletal attachment state.

- Keep Studio drawers open while editing, preserve orbit changes, and share keyboard navigation between character editors. Show extension controls in Anatomy & Add-ons.
- Attach the centaur tail to its animated spine. Keep runtime outline references out of GLB metadata so hairstyle exports complete.

- Support frame-scoped animation targets and local coordinates. Clear stale requests on withdrawal, changes of clip and provider errors. Preserve existing scene controls.

- Run pair motion cycles on preview time. Preserve manual depth edits, pause, resume and release without writing per-frame history.

- Forward live bilateral permission to 2D pair providers. Require provider eligibility on both sides for age-gated pair slots.
- Mod controls can share derived values within a single extension while the inspector checks which fields to display.
- During a deep knee bend, skeletal trousers can slide toward the cuff to keep the rear fold from collapsing.
- Skeletal trouser panels now bend around the rear of the femur on the existing knee morph, retaining common seam positions.
- The skeletal study and skeletal characters share an angled femoral neck on each side. The lumbar spine now seats within the pelvic shell when present.
- Aquatic fins ease between swimming and standing with the body. A paused landing holds its position and reversing direction retains the current bend.
- Slither, coil, radial gestures and multi-arm movement use posed lower-body support. Interrupted tentacle and coil motions blend from their current weights.
- In Pair & Scenes the closest shapes carry actor badges. Blocked gestures offer a keyboard-accessible return to Body response while preserving placement and permissions.
- Shadow footprints share skinning transforms during each sample, including for multiple tentacles and coils.
- Pair scenes now flag incomplete group measurements, clear stale hand targets and probe distant body segments. Disabled sockets cannot move another character.
- Stature now changes the supporting limbs of centaurs, spider bodies, serpentine coils and tentacled bodies without pulling their sockets off the trunk.
- Coils, flukes, radial arms and spider legs support resting characters at their posed surface. Merfolk tails follow stature and fold back on land.
- The pair inspector fits replacement lower bodies, extra arms and residual limbs using posed collision shapes. Missing grips and soles stay unavailable.
- Pair previews check the selected hands before reaching, offering a tentacle or casting a spell. Unavailable gestures explain the required hand.
- Choose cat-eye frames in the Wizard, Body & Outfit Studio and Animation Lab. Guided navigation has one focus target.
- Tinted glasses have shaded lenses. Central optics use a single wide lens and side arms instead of a bridge across the eye.
- Animation previews no longer change the active clips. Clicking a hovered add-on clip now selects it and preserves other layers.
- Animation Lab tabs support arrow keys, Home and End within each row. Single-view panels now announce their section name.
- Surface tattoos and dressings retain their own shading over synthetic finishes, including marked tails and wings.
- The skeletal pelvis and X-ray now share curved lower rings and fitted joint supports, including asymmetric hip offsets.
- Crutches and walking sticks lift with the hand during recovery. White canes sweep an arc. The shafts keep a fixed length across a stride.
- Synthetic finishes extend onto hybrid limbs and tails. Aquatic lower bodies replace automatic tails while explicit extra tails remain available.
- Body plan controls in both character editors combine head structure, lower body, arms and wing settings. See the active shape, undo a change or restore the species plan together.
- Secondary arms mount along the torso, reach their joint pivots and follow Multi-Arm Gesture with moving wrists and shaped hands.
- Paws, talons, hooves and shadows now follow the remaining legs. Alternate lower bodies no longer offer hidden human soles as attachment points.
- Aquatic tails now flare into paired lobes with coat-dependent rays, a fitted waist and a swimming wave distinct from idle motion.
- Changing to a body without a digestive tract now suspends processing immediately for direct appearance events too. Restoring a compatible body keeps the stored portions paused until enabled again.
- Wheelchair strokes follow the push rim with the palms turned inward. The wheels batch their spokes. Walking aids have pivoting floor pads.
- Both Studio editors can copy an eye design and tint, swap left and right limb settings, reset just one group and explain unsupported equipment. The Animation Lab leaves more room for editing on phones.
- Skeletal bipeds can use mobility equipment. Residual limbs now agree across the inspection layers, both ankle positions and hand contact requests.
- Character biology now guides tissue recovery, manual or automatic mechanical repairs, digestive defaults and organ previews. First aid keeps other health updates that happen during care.
- Skin marks include freckles, moles, birthmarks, bruises, acne, eczema, a local infection, gel clouding, scuffs and removable dressings.
- Both character editors offer individual eye optics, iris colors and shapes, extra eyes, a central visor, wraps, casts, residual limbs, a wheelchair, crutches, a walking stick and a white cane.
- Group staging now waits for each actor’s permission. Release also works for extra actors while paused. Switching a pair action leaves unrelated links in place.
- Reclining bipeds rest on their seat and heels together. The trio and quartet start farther apart for shoe clearance. Skeletal links skip empty triangles without changing their surface.
- The biped skeleton and X-ray view share a curved pelvic girdle fitted to the hip joints and the selected bone finish.
- Inspection scenes now release only their own hands. Restricted scene requests expire when the edition is disabled, even on a frozen pose.
- Partner hand edits refresh the paused frame. The receiving rig now solves the current requests after the clearance check in either direction.
- Group highlights follow the closest two actors. Shared centerpiece has more room, and standing and kneeling poses account for visible shoe and trouser surfaces on the first paused frame.
- Extra actors use the selected Alex or Rowan appearance. Match copies the lead actor’s look. Supplied preset actors keep their own identities and are labeled Preset.
- Living skin, gel, plating and polymers now respond differently to cuts and punctures. Stop maintaining a piercing to let it close on healing surfaces. Moving or recoloring a mark preserves its age.
- Small, supported ear piercings now have an open channel through the lobe. The wall contracts after maintenance ends on healing surfaces. Other sites and incompatible cuts keep the existing surface effect.
- Upper eyeliner and lower accents follow the animated eyelids through winks, blinks and live makeup edits. The close portrait view uses a steadier ear and jaw outline.
- Tattoos, scars and healing marks on the face stay with the skin during speech and expressions. Tattoo pigments keep their hue under warm shading.
- Retired piercings remember how long they were maintained. Established openings can leave a smaller channel, and removal no longer restarts the redness of a fresh puncture.
- Small lobe openings keep their shape as they narrow. Extra skin and wall segments reduce stretched triangles and keep the exit stable.
- Healing punctures and piercings fade into the surrounding skin. Their highlights follow the shrinking edge.
- Scars have softly shaded edges that taper with the line and keep their color as the face moves.
- Place skin marks on articulated tails, wings, coils, fins and tentacles. Marks stay saved while the matching part is absent.
- Arachne legs now meet the shell and clear the forearms. Skin marks can attach to individual leg segments, the shell and the tentacled mantle.
- Hands track moving targets with the current pose. The skeleton overlay follows distal finger joints. Contact scenes preserve limb selection and motion.
- Pair tools can bind an actor’s hand to a partner target with both permissions. Release removes the binding even during paused playback.
- Guided elbows now follow the actor during turns. Wrist planning uses the same direction for the finger, palm and forearm.
- Skeletons keep their fabric colors across wear modes. Bare bones now follows the same wardrobe choice in each view.
- Pointed and rounded fantasy ears now grow from the existing ear rim. Their folds follow skin tone and support saved marks, with a separate lobe for fitted piercings.
- Bionic limbs now follow finger, elbow and knee bends. Sternum and spine hardware conforms to the torso. Skin marks can be placed on exposed plating and stay there when body proportions change.
- New marks on original body and face triangles follow proportion changes. Move an older mark once to attach it to a triangle.

- Editing a character in Animation Lab keeps the selected pose when the rig rebuilds. The floor no longer switches a paused pose to idle.
- Dense attachment boundaries now ease sharp turns in the sampled skin edge and correct thin triangles on both sides of the seam.

- In Animation Lab and Look Studio, place up to eight marks directly on exposed procedural skin. Choose ink, a scar, a cut, a laceration, a puncture or a maintained piercing. Healing uses game time and can be previewed by changing the age of the mark. Piercings are surface shading.
- Dense neighboring attachments can now recover a closed boundary when another optional attachment is switched off.

- Narrow skin triangles around high-detail attachments now use more evenly spaced rows. Those rows follow pose changes along their attachment edges.

- Dense body attachments now redistribute crowded skin edges before fold repair. This reduces overlap in deep poses while preserving the spacing reserved for moving rims.

- The lips now meet along a shared curve. Opening the jaw, rolling the lips and pursing them together keeps the cheek lining inside the face on the tested human and gnome shapes.

- Feline, equine, bat, werewolf, mouse, rat and raccoon profiles now move with the mouth. Equine nostrils follow the face surface, and werewolf fangs follow the dental chart.

- Animal ear roots now follow the evaluated scalp when height and head size change. Their inner folds follow the selected palette.

- Canine muzzles now move with the mouth, with a fitted nose and coordinated jaw, tongue and teeth. Vampire and ghoul fangs grow from the upper dental arch and follow tooth customization.

- Studio’s Oral performance panel shows the current saliva reserve and adds a one-shot Spit action with dynamic fluids. The reserve belongs to the live preview. Chewing, swallowing, hydration and synthetic fluid supply affect it, and it resets when the rig is rebuilt.

- Added Bubblegum and Jelly characters, natural and exaggerated motion styles, and optional chewing, blow-and-pop or draw-back loops. Set the gum color and chewing pace independently of the character. Bubble fragments follow ballistic paths and stick to hit triangles on the face or clothing.

- Naga, Merfolk, Arachne, Centaur and tentacled bodies share a fitted single waistband. Rear orbit presets account for the abdomen or equine barrel.

- Coat / Fur / Scale Color now includes Species colors & markings and Species markings on selected skin. The patterns follow the body through animation. Existing coat selections stay unchanged.

- Mushroom Folk and Plantfolk are available in Species / Model Type and as independent head shapes. Both retain the selected body plan and support the existing clothing and face controls.
- The mouth follows the animated lips and restores its previous jaw pose on release. Examiner hands and arm targets now follow the selected controller on moving mounts.

- Body ports can attach a channel and its inspection camera to the same skeleton joint. A model-space path can follow a curved route independently of the local surface slope.

- Tall characters place the trailing foot sooner when sitting low, so the knee clears the back of a skirt during the step.

- Studio adds a 3D free camera with keyboard, mouse and touch controls. Interior scope returns to the previous camera preset and shows the available depth for the selected target.

- Skirts and dresses follow bent knees with fabric motion on or off. Loose hems compress against the seat without lifting the character during chair and couch transitions.

- In Studio’s chair and couch presets, relaxed hands now rest on the lap and follow the posed clothing. Switching a grip releases the corresponding arm. Characters raise their hands before reaching across the desk during seat changes.

- Studio keeps the feet in place as chair and couch presets change position or facing. Characters step into a new seated orientation and ease their hands away from the desk, including when a second reach is interrupted.

- Studio rests a relaxed second hand on the desk and releases it for custom gestures. Tall characters bend their knees and shift back to reach low counters. Seated transitions now carry the torso toward the leading foot and check the seat edge as weight settles.

- Two-legged Studio characters step into and out of a seated furniture pose. Shoes, paws and hooves follow the moving leg while the other foot supports the body. Characters draw their elbows back and lift their hands before reaching over a desk.

- Studio eases into desk and counter reaches, rests the palm on the worktop, and bends the knees when rising from a bed. Seat contact now includes triangle edges and short characters can roll onto the balls of their feet.

- Studio chair, couch, desk, counter and bed presets now fit the visible pose to their support heights on two-legged rigs. The fit accounts for footwear, cuffs and feather mantles and releases when the actor moves away.

- Centaur hand placement reuses joint transforms within each foreleg contact check. It still evaluates the full hand surface after every wrist adjustment.

- Centaur waistbands now follow the horse body. When lying down or sleeping, free hands settle on the folded forelegs and lift clear during recovery.

- Centaurs now settle on folded legs with four planted hooves and rounded knee joints. The upper body can relax independently of the equine barrel.
- Equine tails on two-legged characters hang behind the legs as the hips turn. Canine, wolf, dog and fox tails retain their wag when lowering onto hands and knees.
- Grounded the free all-fours pose on the visible hands, knees and footwear. Characters bend into the pose and keep planted hands steady while breathing. Idle and seated bipeds now account for sole thickness.

- Rounded raised heels and trouser cuffs, fitted the hoof wall to the leg and grounded paws, talons and hooves after pose smoothing. Running and jogging retain their airborne phase.
- Bipeds can lie flat and ease out of rest. Tails sweep aside, the feather mantle supports resting wings and seated digitigrade characters transfer weight into a walk.

- Balanced skin shading across thin triangles near moving 3D attachments. UV seams share the same lighting through deformation.

- Improved clearance for expanding 3D openings on curved surfaces. Modules can reserve room for the moving edge and keep neighboring skin from folding across it at coarse detail.

- Adjusted the 3D cel lighting ramp to retain skin tone in highlights and avoid hard bands on deeper tones. Existing synthetic finishes retain their separate response.
- Kept joint weights at skinned modular seams by combining the smallest spring influence with its parent when all four slots are full.
- Giant, Dwarf, Gnome and Goblin profiles scale the authored proportions before dressing. Pair framing accounts for standing height.
- The jaw slider takes precedence over an idle swallow. External attachments follow the jaw even with closed lips.
- Added three cheek tattoo choices and animated Cast Ward, Read Grimoire and Mimic Surprise loops. Pair preview offers Spell exchange when both actors allow contact.
- Planted centaur and arachne feet through their specialized gaits and aligned shadows with alternate lower bodies. Body rhythm and intensity now drive species motion.
- Added Angel and Ghost. Ghost touch in Pair defaults to passing through. Permission and materialization are separate. Studio composites the dressed ghost in the 3D color view.
- Side-by-side handshakes and high fives now use the nearer arms and measure reach at the selected wrists.
- Added 33 Studio species options with independent body frames and customizable head and tail traits. Portrait framing now considers evaluated head attachments.
- Added Tentacle Wave and Tentacle Fan to the 3D animation library and an optional paired greeting for tentacle body plans.
- Matched digitigrade gait and the leg stance selectors. Fitted the hock under clothing and attached the paws, hooves and talons to toe joints.
- Retained the selected surface colour in synthetic cel shadows and facial markings.

- Smoothed procedural species tails across joints and corrected winding and collapsed faces in the shared loft builder. The Studio Hands camera now fits posed hand sockets to the current viewport.

- Added an experimental 3D world with room activities, companions, a shared clock and an optional local multiplayer server.
- Added body hair, biology profiles and rig controls for surface contact, fluids and motion.

- Studio now saves horn styles, eye patterns, luminous veins, neck gills and dorsal nodes. Older looks retain their custom settings.
- Wings, coils, fins and tentacles now bend as continuous surfaces. Full-body views account for the model's size. Centaur legs attach to the body, and bionic sleeves follow the elbow and knee through motion.
- Adjusted trouser folds on bent legs and coat clearance when carrying a bag.
- Walking now keeps relaxed wrists aligned. Grooming and clinic services appear under Body & Care.

- **Multi-mode 2D render suite, flat drawn anime normals, face archetypes & silhouette diversity**: Expanded 2D mode in `StudioStage3D.svelte` and `sprite-baker-2d.ts` with a 5-mode selector (**2.5D Cel**, **Flat Drawn Anime**, **Comic / Halftone** with rotated Ben-Day shadow dots and comic ink border, **Watercolor Wash** with paper grain and wet-edge pigment bloom, and **Retro Pixel Art** via `pixel-art-pass.ts` with ordered Bayer dithering and 1px transparent sprite outlines) alongside style-native differences across all 5 art styles; added sphericalized anterior head normals (`aFaceFlatNormal`, `aFaceFlatMask`) and cleaner minimal anime facial paint in `universal-human-data.ts` and `face-texture-painter.ts`; introduced selectable `Face / Anime Style` archetypes (`Auto`, `Modern Anime`, `Soft / Round Moe`, `Sharp / Cool`, `Classic 90s Anime`, `Manhwa / Semi-Real`) across `@lifesim/bundled`, `HeadFaceControls.svelte`, `AnimationLab.svelte`, iris rendering, and seeded NPCs; amplified face/body morph differentiation and diversified built-in body presets and `pair-preview.ts` partners (`Rowan` & `Alex`).
- **2.5D Flat-Anime Orthographic Projection & `<2 MB` 2D Auto-Baker**: Replaced the procedural Canvas 2D puppet with a crisp 2.5D orthographic projection atop the live `buildProceduralAnimeRig` skeleton and shaders: added `flat-anime-uniforms.ts` (zero-recompile shared `uFlat2D` pipeline across `universal-human-material.ts` skin/eyes/hair/clothing + orthographic `0.0026 × height` skin and `0.0018 × height` hair inverted-hull outlines, unlit flat-albedo 2-tone cel shading before `<tonemapping_fragment>`, albedo-tinted anime crown hair sheen, and cleared `scene.environment` IBL reflections), `flat-anime-camera.ts` (orthographic sync, cursor zoom, temporary Chibi proportions), `anime-overlay-2d.ts` (joint-locked blush/sweat/fatigue/flow cues, VN nameplate, translucent OpenPose skeleton), `sprite-baker-2d.ts` (`<2 MB` LRU cutscene sprite auto-baker and transparent PNG sprite-sheet ZIP export), crisp `[ 3D | 2D ]` segmented HUD pill + level 360° turntable with `Tilt: Level / Free`, `Front / 3/4 / Side / 3/4 Back / Back / Below / Above`, `Full / VN Bust / Chibi`, `60 / 24 / 12 FPS`, and unclipped mobile `.flat2d-bar` viewport fitting in `StudioStage3D.svelte` and `PoseRigCanvas.svelte`.
- **2D anime proportions, mobile pan/zoom, & clothing/back-view fixes**: Fixed 2D stage mobile viewport clipping (`max-height` on mobile `.live-panel` + `position: absolute` canvas sizing) and added full mobile + desktop Pan / Pinch-Zoom / Turn controls across both 3D (`StudioStage3D.svelte`, `Touch: Pan` reliable across touch/pen/mouse) and 2D (`PoseRigCanvas.svelte` 2-finger pan/pinch + `Touch: Pan / Turn`, `+`, `−`, `⟲` HUD); unified the anime Neck → Trapezius → Shoulders → Torso silhouette with chin shadow, slender hand/foot proportions, balanced 3/4 eye spacing, open-bottom lash arches, curved bangs, per-limb trouser & sleeve layering (`drawAnimeLegGarment`, `drawAnimeArmSleeve`), full trouser crotch/waist coverage, side-profile bust curve, and corrected back-view `drawOrder` (`torso` before `pelvis`).
- **Modern Anime 2D puppet overhaul, live health/physique integration & Art Style refactor**: Renamed and sharpened the 5 art styles (keeping save-compatible IDs) around **Modern Anime** *(flagship default)*, **Anime Cel**, **Graphic Comic**, **Watercolor**, and **Studio Photo** with an expanded live **Customize** panel in `ArtStylePicker.svelte`; replaced primitive 2D geometry with clean modular colored-ink anime face/eyes/makeup, 9 layered hair styles with sway, dedicated true **Front / 3/4 / Side Profile / 3/4 Back / Full Back** silhouettes (+ horizontal drag-to-turn), 4 representation modes (**Anime Rig**, **VN Portrait**, **Chibi**, **3D Hybrid**), 2D pose accents (**Hip-Pop**, **Look-Back**, **Lounge**), and live game health/vitals/14-zone physique cues (`energyPct`, `exertionPct`/`sweat`, `flushPct`/`arousalDilate`, `bodyFatPct`, `muscleTonePct`, `stressPct`, `hygienePct`, `bandage`, `flowAura`).
- **Hybrid Textured 2D Skeletal Puppet renderer & Studio/Cutscene integration (Phase 3B)**: Added `rig2d-atlas-baker.ts` (`<2 MB` LRU-capped procedural/hybrid texture pack across all 5 art styles) and `rig2d-puppet.ts` (60 FPS HTML5 Canvas 2D skeletal puppet renderer supporting 1-actor and 2-actor pair scenes, live eye blinks/gaze/jaw/tongue expressions, clothing, camera presets, OpenPose bone overlay, and modular `Rig2DAttachmentHook` draw slots); upgraded `PoseRigCanvas.svelte`, `StudioStage3D.svelte` (including Pair-mode 2D toggle & 2D angle/texture/bones HUD), and `CutscenePlayerModal.svelte`.
- **Unified 2D skeletal pose driver & mod hooks (Phase 3A)**: Added `apps/web/src/lib/rig2d/` (`rig2d-skeleton.ts`, `mod-hooks.ts`) driving a 21-joint depth-sorted 2D skeleton from the shared `BODY_ANIMATION_CATALOG`, external `Rig3DAnimationHook` clips, oral/facial expression inputs, and live 3D `JointWorldMap` projections across `front`, `three-quarter`, `side`, and `back` views, plus fail-closed 18+ `registerRig2DAttachmentHook` exposed on `__LIFESIM_MOD_API__`.
- **Desktop & Mobile Studio UI refactor + Quick Anatomy Controls**: Combined `Sculpt` and `Pin view` into one compact horizontal `.stage-toolbar` row in `StudioStage3D.svelte`, raised the default mobile Animation Lab 3D stage to `38dvh` with a 1-tap `Expand 3D / Compact 3D` toggle, converted mobile tabs & camera presets into clean single-row scrollable strips, and upgraded `AnatomyExtensionsPanel.svelte` with grouped presets, active preset indicators, section auto-opening, and a top `Quick controls` strip for high-frequency `quick: true` add-on fields.
- **Mobile 3D camera ergonomics**: Wired two-finger pinch zoom through `zoomTowardCursor` at the live pinch midpoint (with an `8 px` activation deadzone so pure 2-finger pans never jitter zoom), aligned Pair-mode `panX` and steep-angle (`Below`/`Above`) vertical `panY` with the active camera plane, added zoom-scaled touch orbit sensitivity for precise close-up inspection, and added smooth exponentially damped touch release momentum.
- **Distinct 5-style 3D art direction**: Sharpened visual differentiation across `editorial-realism` (high-contrast photographic studio lighting, stronger pore bump & micro-specular clarity), `painterly-cozy` (warm golden-hour lighting, bind-space gouache brushwork grain, velvety matte roughness & terracotta shadow bounce), `semi-realistic-illustrated` (graphic-novel chroma lift, cool-violet shadow contrast & warm key), `semi-realistic-anime` (luminous peach-rose terminator band & glossy angel-ring hair halo), and `soft-anime-cel` (3-band crisp cel quantization on skin, hair, and clothing).
- **Soft Anime Cel outline mask for body ports**: Excluded interior cavity group `1` from `torso_skin_outline`, zeroed `aOutlineMask` across all port/canal vertices and surrounding opening rims, and discarded masked fragments (`vOutlineMask < 0.02`) in `createSkinnedOutlineMaterial` to eliminate dark BackSide ink flecks on welded openings.

## [0.10.0-alpha.5] - 2026-12-14

### Adults-Only Enforcement, Modular Add-On Separation & Mobile 3D Studio

- **Strict adults-only (`18+`) world floor**: Engine character creation (`character.add`), checkpoints (`world.checkpoint`), save loading (`Game.load`), and custom World Packs (`packs.ts`) now refuse any character without a confirmed finite age `>= 18`, failing closed alongside existing safety checks.
- **Modular Base/Edition animation & UI boundary**: Moved suggestive/intimate body loops (`standing-wide`, `kneeling-spread`, `lying-reclined`, `all-fours`) and oral cycles (`lick`, `suck`, `insert-cylinder`) out of Base built-in catalogs (`BODY_ANIMATION_CATALOG` / `ORAL_ANIMATION_ACTIONS`) so external 18+ add-ons supply them modularly through `Rig3DAnimationHook` (`bodyLoop`, `oralAction`, `propSpec`), renamed Base's `Orifices` tab and controls to neutral biomechanical `Ports` terminology (`Aperture`, `Tone / Tension`, `Surface Gloss`) with progressive disclosure (hidden in Base until `Dev tools` or an add-on registers extra ports), gated extended oral/camera controls behind active add-ons, and enforced the UI copy boundary in `scripts/check-base-boundary.mjs`.
- **Mobile 3D camera, Pair Cutaway/X-Ray & testbench**: Added native mobile touch camera controls (`touch-action: none`, 1-finger orbit, 2-finger pinch + pan with `180 ms` lift grace period, double-tap focus, `Touch: Orbit / Pan` HUD pill), live `Pair cutaway & X-Ray` controls across paired actors, `Rig3DPairTestPreset` support with `Enable both & Align` and a rhythmic motion cycle control, plus chest flat-wall / full-projection calibration and `DoubleSide` cavity cutaway/X-Ray inspection.

### Studio 7C.5 · Coats in motion

- Fit the inner sleeve, lapels and heavier outer panel separately. Match a closed zipper across its duplicated seam and keep the elbow contour when the same adjustment is applied twice.
- Share the fitted arm opening with the bag controller. Account for the length of each arm segment, the palm and the available space in the loop when reaching, lifting and returning a shoulder bag.
- Preserve unrelated refits when releasing a local pressure patch. Keep the previous cut and the existing adjustment and handling APIs.
- Add paired sleeve tests and a full torso diagnostic for closed, partly open and open coats. Include asymmetric cuff rolls, multiple motion cycles and both hands. Keep covered and exposed crossings separate.
- Speed up large triangle diagnostics with a spatial index. Keep every strict intersection, including the original ordering of limited examples.

### Studio 7C.4 · Collar, throat and shoulder motion

- Keep the skin joined beneath the collar. Share normals at the head boundary and same-material UV seams through speech and expression changes. Fade the temple colour before the texture wraps under the chin.
- Fit the front shoulder against the actual skin. Turn the clavicle with a lifting bag and transfer excess arm twist across the elbow while keeping the wrist target.
- Add seven regressions and offline join, clothing and two-sided return sweeps. Use the existing shoulder bag and clothing options. No document, character or package format changes.

### Studio 7C.3 · Taking off and setting down a shoulder bag

- Guide the webbing past the heel of the hand, start thumb opposition during the reach and let the open hand slide under the handle on release. The clearance follows palm length and the free span between buckles.
- Keep the rectangular section lit across its narrow edges when the loop twists. Reuse the position and normal buffers.
- Test the full strip against the fitted top alongside the existing edge probes. Check release contacts, individual ring spacing, the total fitted arc, surface orientation and finger rotation on both sides of the grip.

### Studio 7C.2 · Appearance and private settings

- Restrict version 1 Character Card export to the same portable fields the existing reader accepts. Earlier exports could include private profile and starting health data. Check existing files before sharing. Game saves retain those settings.
- Offer an exact JSON preview in the Wizard and separate options for writing and custom portraits. Download an appearance preset without a name or game data from the same screen.
- Apply Studio's portability checks before reading inherited dimensions, garment switches and adjustment values, including when exporting only the controls shown. Keep unavailable and private tracks out of public compatibility clips.
- Restore supplied local profile choices individually. Respect an edited pronoun display and explicit body choices. Use the chosen appearance in visual descriptions without assigning an identity from pronouns.

### Studio 7C.1 · Creases through a bend

- Spread the front hip crease across the supporting leg weights. Keep space at the middle seam and preserve cuff height over the foot. Let the back of the armhole travel around the shoulder and follow the neck and shoulder more evenly near the collar.
- Rotate two sleeve diagonals where both faces share the original edge. Use the same binding when a saved fit is loaded and when it is adjusted live.
- Share the existing face quality checks with a repeatable, full-cycle clothing diagnostic. Retain covered skin in the central crease check and report the exact affected faces for close inspection.

### Studio 7C · Feet in motion

- Preserve space between the outer toes and around the nail beds across frame, height and foot-size edits. Remove the residual weight from the opposite lower leg. Keep the bend under the ball of the foot continuous with the shoe.
- Fit sneaker, loafer and boot collars to the actual calf. Connect sandal straps to the moving rim, anchor crossed laces and eyelets to the fitted upper, and taper extra trouser ease near the hem.
- Add separate fingernail and toenail finishes to Character Wizard, Look Studio and Animation Lab. Use the existing nail geometry, one shared skin pass and per-character uniforms. Old looks remain valid.
- Add foot, toe and shading regressions and reproducible checks for closed shoes, open shoes and bare feet, including the skin behind each garment.

### Studio 7B · Lift and release

- Restore the relaxed thumb and finger fan after a grip. Preserve fitted hand proportions across independent height, build and hand-size edits. Limit changes to skin weights at the thumb and little finger webs.
- Solve shoulder-bag reach around the fitted wrist and handle, spread twist into the forearm and fold the strap over the palm. Keep the moving case in the actor's frame when walking or placing it on a support.
- Carry the elbow cross section through deep bends on the original skin and fitted sleeves. Protect the arm from parka hem adjustments. Reuse ordered contact neighbours on demand.
- Add high-detail lift, support, hand-size and arm-ratio checks. No new saved fields or required packages.

### Studio 7A · Free arms and covered contact

- Fit shoulder clearance per sleeve, smooth the elbow paint transition and account for the forearm's rest bend during walking. Guide free hands past changing hip and skirt profiles while preserving explicit reach targets.
- Keep pressure and strain under culled clothing. Let fitted flexible panels follow local sliding and compression with a reversible normal patch and optional per-panel gains.
- Add contact, refit, grip, arm and swing regressions and repeatable upper-body, hand and pressure audits. Existing wardrobe definitions, saves and timelines remain usable.

### Studio 6Z.1

- Release the rendered buffers before a surface changes topology or the rig retires. Keep external geometry references valid through cleanup.
- Keep a single fitted hair shape per editing view, with new geometry and materials for every rig. Refit on skull or style changes.
- Reduce construction work in surface welding, contact indexing, garment cuts and dental profiles. Preserve hook access to initial contact attributes.
- Add a paired mesh audit and regressions for buffer lifetimes, weld limits, fitted hair, garment seams and mount order.

### Studio 6Z

- Spread hip and knee skinning over the fitted leg. Protect the pelvis center and both moving limbs when neighboring soft regions compete for four influences.
- Support the front and rear of a flexed knee with one corrective per side. Copy the matching displacements and normals to connected trouser panels within the morph budget.
- Read the common forward motion of seated knees, level the feet and guide lowered wrists over the fitted thighs. Preserve later hand and foot controls.
- Add a deterministic clothed bend audit with full cycles, section thickness, floor measurements and crossing pairs including covered skin. Retain the existing surface audit and its original samples.

### Studio 6Y.2

- Fit the knuckle pivots to each hand. Mirror rotation axes, blend wrist and hinge weights and interpolate finger controls through a continuous thumb opposition path.
- Let a moving shoulder strap curl against the bearing palm. Recompute normals and bounds for the affected strip, keep both buckles attached and release the local pad when handling ends.
- Add a synthetic hand and bag motion audit, bilateral pose checks and cancellation tests. Preserve the existing gesture IDs and character document.
- Offer optional aspect support and square-root area normal weighting on welded attachment grids. Existing grids keep their previous defaults.

### Studio 6Y

- Fit shoes to the foot envelope. Closed uppers bridge the toes, sandals keep them visible and all four styles share a sole and toe binding.
- Complete the shirt across the shoulder, roll the open edges and support adjacent panels from one welded surface. Refit a bag grip after shoulder contact.
- Keep the compressed end of the chest controls smooth and use the same fitted support during previews. Share a forward lean between the rib cage and the fitted hip axis.
- Refit only the affected preview vertices and their smoothing neighbors. Defer contact indexing until the next query.
- Add a repeatable fit audit and regression coverage for panel joins, editing, grip, leaning and footwear.

### Studio 6X

- Audit fitted skin, garments and the head on ten synthetic builds through rest, bending, reaching and walking. Record edge ratios and orientation warnings by region.

### Studio 6W.24

- Allow extensions to limit spring travel by the size of the painted area and its distance from the pivot.

- Level feet and follow fitted ankle height in weight-bearing stances. Fit arm swing to the shoulders and taper added width at the inner elbow.

### Studio 6W.23

- Recover depth for folded arms in frontal poses. Use fitted wrists and fingers to keep hands apart. Support a crease through forward flexion using optional bind-space bands and a retained inward footprint.

### Studio 6W.22

- Use fitted skin depth to detect folding behind knees. Let a support zone retain a bounded share of its local influence through the start of a spread.

### Studio 6W.21

- Stabilize the lower pelvic landmark on fuller and shorter rigs. Increase back-of-knee compression inside the existing displacement limit.

### Studio 6W.20

- Fit hip and knee compression to proportions during bends. Stabilize the rear surface landmark across heights and support one optional retry for a crowded attachment border.

### Studio 6W.19

- Added optional front and angled hip support for flexed legs, including bounded blending of thigh spring weights. Static Lab shadows now follow pitched toes and fitted shoes.

### Studio 6W.18

- Fitted paired supports to arm reach, shoulder position and footwear. Added measurements to the Lab guides. Preserved hand targets through the push-up weight shift.

### Studio 6W.17

- Added Supported lean, joint fitting for the low push-up, a shared hand rest and a release preview that preserves the placement.

### Studio 6W.16

- Added Lab pose previews, surface tracking and soft ground shadows. Fixed double skinning in outlines and added depth shading for recessed surfaces.

- Extended [hip support](docs/MODDING-BODY-ANATOMY.md) to use spare skinning slots and a separate inward rotation range. Surface regions can blend sculpt displacement toward a shared direction near creases.

- Added optional [hip support for body ports](docs/MODDING-BODY-ANATOMY.md). Nearby skin can follow the pelvis as each thigh bends or turns inward. The rig restores the original weights on release and preserves spring influences.

- Fixed inconsistent face ordering on curved [body ports](docs/MODDING-BODY-ANATOMY.md). A shared winding convention now covers wall rings, the closed end and the join to the surrounding skin.

- Added optional `skirtRadiusMm` to [body ports](docs/MODDING-BODY-ANATOMY.md) for narrow openings that expand under contact. The moving skin reserve follows the active detail level.

- Added sliding edge support and optional constrained repair for [skin appendages](docs/MODDING-BODY-ANATOMY.md).
- Added optional `refreshSections()` to welded ports and independent surface bindings. Extensions can reshape a live cross-section while retaining contact and recovery state.

- Added optional live action controls to [Animation Lab Pair](docs/STUDIO.md). Extensions can offer bounded numeric adjustments and one-shot controls that are available only while both participants authorize the selected action.

- Added support guides, undoable height matching, optional reach fitting and live frame timing in [Animation Lab](docs/STUDIO.md). Improved paired playback with indexed skin searches and a shared dynamic normal update for rig extensions.

- Added [Pair sequences and attachment actions](docs/STUDIO.md) with 17 motion choices per actor, millimetre placement, timed playback, planted standing feet, wrist error and swept clearance warnings. Added a rehearsal mod and an opt-in two-profile preview for eligible editions.

- Added optional [pose-aware spacing](docs/STUDIO.md) for paired playback. Paused scenes reuse unchanged frames. The Lab can render motion at native display resolution and restore supersampling on pause.

- Added [Pair preview](docs/STUDIO.md) to Animation Lab. Stage two clothed adults with one clock, independent motion, placement undo, JSON exchange and live clearance highlights. Both actors must opt into physical response. Leaving restores the solo view.

- Added posed body clearance measurements, a trunk collider and optional per-vertex weld tracking for attachments. Released solid contacts now fade with recovery. See [Studio](docs/STUDIO.md).

- Added an optional normal correction hook for skinned attachments with split texture coordinates. Corrections survive weld refreshes and contact clamps. See the [Studio guide](docs/STUDIO.md).

- Fixed an out-of-range triangle index on both gum arches. The rig test now checks gum indices, normals and closed edges.

- Added rig-local shape templates and interactive motion and angle controls for scene objects. In-place edits preserve mesh and solver state. Curved objects now roll around their section centers consistently.
- Added optional port observation and current-frame limits for animated profiles. Existing profiles and version 1 scenes remain supported.

- Added sustained fabric grabs with either hand on anchored pieces, accessible pull, lift and slide controls, spring release and immediate cancellation. Grabs share the existing garment motion adapter and stay out of wardrobe history.
- Added a transient coating input for surface extensions. The solver and material callback share a bounded value without changing saved properties.

- Garment previews use a supersampled canvas to improve software Firefox playback. Add `?studioFPS` to see active animation speed and buffer size. Look Studio shares the editor sampling policy. Shoulder bag handling now shares the turn between wrist and forearm and allows more fingertip clearance.

- Shoulder bags now turn across the carrying palm. All four fingers and the opposing thumb fit the animated strap during removal, carry, return and placement. The shared rig uses the character’s finger lengths and the final band geometry. Added contact, hand ownership and release tests.

- Shoulder bag removal and return now aim the palm at the strap and adjust the elbow to arm proportions and available loop space. Try the compact teal tote example. Tests cover cancellation, wrist flexion, both hands and different arm lengths.

- Shoulder bags now guide the free carrying arm around the case. The strap responds to the lift, takes up excess length and stays within 8% of its authored loop length. Added tests for the buckles, case, hand target priority and short custom straps.

- Shoulder bags now swing around the forearm and bend their straps against the animated garment surface. The same fit works for equipped gear, removal, return and registered bag profiles. Added independent mesh crossing tests and an opt-in strap timing counter.

- Carry the Canvas Tote Bag or Waxed Messenger Bag with one hand, set it down and put it back on. The bag's capacity follows inventory and the other hand can retain its own pose. Style 0.1.4 assigns stable serials to existing shoulder bags. The Orchard example demonstrates the new profile family.

- Lift a Warm Knit Beanie off the head, hold it, carry it between rooms, set it down or put it back on. The existing equipment slot and numbered copy survive the whole trip. The Harbour example demonstrates removable headwear profiles and the shared handling clock.

- Carry previews try alternate open doorways and adjust corner alignments in crowded home layouts. Players can inspect an unavailable destination to learn why it is blocked. Connected rooms share a draw call and skip off-camera parts.

- Carry a placed garment through connected rooms at home. Review its route and set it down before confirming, or choose an instant move. The room and exact copy change together. Room packs can restrict garment deliveries through individual passages.

- Room garment previews now plant alternating feet during walks and turns. A small route map tracks the character, and wrist and fabric clearance checks stop blocked moves before confirmation.

- Carry one garment between surfaces in a continuous room preview, or move it instantly. Confirm once or cancel without changing the original copy. Placed desks and drawers can hold garments. Packing or moving the furniture leaves its load in the original room.

- Added a clickable 3D room view for garment spots. The character walks to a selected floor or furniture location before handling a copy. The plan, instant actions and Profile close-up remain available.

- Added a keyboard-accessible room plan for placing and retrieving garments. It shares Profile actions, tracks floor piles by serial and respects custom spots. Clothing previews now take bounded simulation steps between paints on slow displays.

- Added animated floor and furniture placement, retrieval and dressing for numbered outerwear. Style 0.1.3 preserves existing floor copies and supports named surfaces in room packs. Gifts and placement share the same clothed viewer.

- Added an optional animated garment gift with a pause at hand contact. Outerwear profiles can customize sleeve length and initial grip. Studio keeps compatible undo and redo entries when clothing providers change.

- Added registered outerwear motion profiles, a flared parka and a cropped jacket example. Look Studio can remember, recall and clear individual outerwear looks. Style 0.1.2 preserves garment serials and supports replay without the visual provider.

- Added a reversible open coat, numbered garments, per-room home placement, pickup and confirmed gifts of unworn copies. Style 0.1.1 migrates carried and stored clothing. Saved outfits skip unavailable garments.

- Added reversible jacket removal, a two-handed hold, temporary Studio floor placement and rewear. The shared controls support keyboard cancellation and reduced motion. Look Studio can optionally equip or store a single owned Vintage Denim Jacket through the existing style action.

- Added secondary skirt, dress and cape motion with fitted collision proxies, pinned seams, temporary breezes and a reduced-motion fallback. Includes provider registration, Studio profiling, a paired outfit preset and a headless benchmark.

- Added direct and animated jacket opening and separate sleeve rolls to the shared procedural 3D Studio. Includes keyboard and reduced-motion controls, reversible gestures, scene hand checks, saved visual settings and version 3 timeline examples.

- Added Clothing → Layers with versioned slots, fit alternatives, coordinated dress panels, conflict-aware import and grouped undo. The original cape and new trail pack examples demonstrate cross-provider swaps and dependent gear.

- Added Studio clothing interactions in the procedural 3D preview. Pull fabric, preview a short hand tug, or remove and restore individual outer layers through Studio history, saves and version 3 timelines. Includes a wearable travel cape extension and the next clothing milestones.

- [Studio timelines](docs/STUDIO.md#phase-5-appearance-and-animation-timelines) now support timed appearance keys, outfits, opted-in extensions, undoable editing and reversible playback in all three editors. Animation Lab can scrub pose steps and share a combined file. Version 3 files omit private tracks by default. Version 1 and 2 imports and a version 2 compatibility export remain available.

- [Studio](docs/STUDIO.md#phase-4-incremental-rendering) now refits garment ease and fabric tension in place for compatible procedural rigs. Surface picks reuse posed vertices within a press. Detailed profiling, shared hair fitting, local fold checks and batched spring cleanup reduce repeated work.

- Added [Sculpt mode](docs/STUDIO.md#phase-3-direct-editing) in all three character editors. Pick a posed surface, drag a proportion, cancel or undo the edit, or use keyboard steps. The companion example demonstrates selectable ears and tail.

- Unified the Studio workspace in Character Wizard, Look Studio and Animation Lab. Added responsive region navigation, keyboard search, per-tab scroll memory, preview sizing, grouped guided choices and a saved-look strip. See the [workspace guide](docs/STUDIO.md#phase-2-workspace).

- Added [Studio editing sessions](docs/STUDIO.md) to the Wizard, Look Studio and Animation Lab. The shared inspector supports 40 proportion axes, search, numeric entry, grouped undo, resets and selective appearance presets.
- Added extension field metadata, companion presets, optional editing and renderer profiling and reuse of surface-processing buffers.

- Extended the shared progression editor to 40 values, including arm and leg segments, hands, feet, shoulder slope, asymmetry, upper back, pelvic depth and fitted garment adjustments. Existing torso, limb and head proportions now affect the 3D bind pose.
- Added scene-controlled contacts with profile instances, grip, hold and release, pose-dependent paths for surface ports, optional multi-character collision groups and an Animation Lab scene editor. The companion mod now includes articulated tails.
- Added a seeded body sweep with downloadable looks and a manual posed-skin crossing scan. Reused bounded surface-fit buffers and compiled bone influence matches across smoothing passes.

- Edit 23 proportions in a shared appearance timeline, choose curves and fixed controls, reorder looks and play in either direction. Version 2 files include playback settings. Version 1 remains readable. Optional notes stay out of exports and game saves.
- Added rib width, rib depth, abdominal definition and local softness, with fitted clothing previews. Small chest contours retain movement at minimum size. Pectoral relief blends toward the clavicles.
- Side-view poses now use depth for reaching. Dense surface fitting uses a cubic grid with a direct fallback. Crease smoothing visits incident faces, and local preview fields are refined on demand.

- Added independent chest contour, pectoral definition and frame blend controls in the wizard, Look Studio and Animation Lab. Fitted tops follow live chest edits. The Balanced profile now uses the intermediate shape.
- Added an optional transition timeline with named looks, a reversible blend slider and local JSON import and export. Body extensions can provide shape presets and preserve previously inferred defaults when editing.
- Corrected seam folds after contact offsets, reduced allocations on dense surface fits and isolated height checks from the chart display radius.

- The studio coalesces slider drafts per frame and adapts the render resolution during slow drags. Releasing the slider applies the last value at full quality.
- Skin detail now fades when too small to resolve. Surface mods can opt into local normal blending and joint weight smoothing. The shared rig distributes arm motion more evenly near the torso.

### Fixed

- The character creator now starts each frame from the selected pose. Breathing and manual offsets no longer build up and twist the shoulders and torso.
- Fitted tops meet shorts and trousers along a shared waistband, keeping the shirt from showing through the trousers.
- Animation Lab asks for confirmation before enabling an age-restricted edition. Enabling it keeps the current outfit.

### Added

- Pause motion in the creator. Pin a view in either editor, drag the comparison divider and match the camera after an edit. Pins stay in memory.
- Search large add-on panels by label or section. Animation Lab keeps its tabs visible and compares current mesh readings with a saved check. Save a check with notes and reopen its JSON from Debug.
- Run `npm run check:studio` for pose, rig and desktop and mobile browser regressions.

- Animation Lab now keeps held sliders in preview across slow frames and settles on release or cancellation.
- Optional shared body shape sliders for mods, a standalone Companion forms example and a preview builder. Existing saves retain their calculated shape until a slider is set.
- Rig checks for skin folds and unknown ages, improved deformation at the shoulder and surface seams, and a per-pixel color layer. Standalone HTML now includes the project and third-party notices.
- Smooth breast outline and fold (T-2550): surface regions take opt-in `refineBendDeg` (split triangles whose corner normals spread), and `fairBendDeg`, `fairIterations`, `fairRings`, `fairMaxEdgeMm` and `fairWeight` (round creases the rest skin models as a sharp line, moving vertices along their normals only, the region rim fixed). Exported `fairRegionCreases`.

- Live sliders (T-2554):
  - Rig rebuilds are scheduled (`rebuild-scheduler.ts`): changes coalesce to one build per frame with the latest values, a build never re-enters, and the rig on screen stays until its replacement is ready. While a slider drags the rig is a quick draft (no region refinement, per-rig `anatomyDetail` preset); once changes stop (or the slider is let go) the draft is raised to full quality in place.
  - Chest size previews live: the torso takes Δweight × the chest-size morph (`bodyMorphDirection`) until the drag ends. Attachments list the `customAnatomy` keys they follow (`liveCustomAnatomyKeys`) and get new values without a rebuild.
  - Faster rebuilds with the same result: refinement and relax use worklists and integer spatial hashes, soft-tissue paint skips vertices outside a body's reach and repaints once per batch (`softTissue.batch`), a resent spec with the same paint bones repaints nothing, and mesh bounds are computed in flat loops with per-morph caching (`geometry-bounds.ts`). Final meshes are identical to a cold build.
  - **Fixed**: in outlined styles (soft-anime-cel) breasts vanished, their skin pulled toward the arms. A skinned outline bound with a bare `bind()` recomputed every bone inverse, including the soft-tissue springs'; outlines now bind with an explicit matrix.
  - **Fixed**: tiny ink flecks above the nipples on flat chests in outlined styles. A spring painted onto skin that already had four bone influences dropped a different bone on neighbouring vertices, which folded the posed skin; the deepest bone now trades an equal share with the spring, the same way on every vertex.

- Skin contacts never fold skin (T-2549):
  - A `'shape'` contact's facing weight is now smooth (skin side-on to a solid follows it about halfway), and a neighbour limit spreads any steeper displacement over a few rings, so no triangle turns over under a press or squeeze. **Fixed**: a fold showed as a dark wedge at the lower outer edge of a breast squeezed from the side.
  - Skin under an appendage root moves as one piece under a contact (`rigidDiscs`, fed by the new `rootDiscs()` of the appendage system).
  - Welded appendages ride skin contacts (`followContacts`): they move and tilt with the skin under the root and go no deeper into a solid than that skin. **Fixed**: a nipple poked through a solid pressed onto it.
  - Animation Lab: the side squeeze lifts the arms 35° while it is on and steps its capsules clear of the upper arms (`boneAvoidSegments`, `segmentDistance`). The mesh-quality readout rescans while contacts are active.

- Surface-region fit audit (T-2547): `auditBulge` on a region adds `bulge` to its mesh-quality entry (does the disc round its centre rise above, follow or cave below the skin round it, with a radial profile); `inspectSurfaceBulge`, `bulgeVerdict` and `rig.inspectSurfaceBulge(regionId, options)` are exported, and the Lab readout names the lowest audited centre.
- Soft-tissue contact with objects and other bodies (T-2548):
  - `rig.setSceneColliders(source, colliders)` places spheres, capsules, cylinders, rounded boxes and planes against the body. They push the soft-tissue springs and shape the torso skin where they meet it (new skin contact mode `'shape'`).
  - Soft bodies listed in each other's `collidesWith` (the chest pair) press together instead of passing through.
  - The Lab's held prop is a collider.
  - Animation Lab → Soft tissue → **Contact objects** presses a shape into a skin site, or squeezes the chest from the sides.
- **Zebra** and **Curvature** inspection views in the stage's view bar (reflection stripes; domed, flat and dished skin by colour), exported as `createIsophoteMaterial` and `createCurvatureMaterial`.

- **Mesh-quality audit, shaped-skin refinement and chained soft bodies (T-2546)**:
  - `ctx.deformTorsoVertices(id, fn, { pointwise: true })` marks a static sculpt as a pure per-point function. Adaptive region refinement samples it and splits where the sculpt bends the skin by more than 0.3 mm, so large sculpted shapes get smooth silhouettes and folds inside the existing per-preset budgets.
  - Surface regions take `retriangulate: true`: Delaunay edge flips judged on the sculpted skin, guarded against folds, creases and worse rest-shape quality, and kept out of other relax regions. Refinement never cuts edges under 0.8 mm (`MIN_REFINE_EDGE_MM`).
  - Skin appendages take `smoothUnderRoot: true`, which levels the skin under the root onto a quadratic fitted to the surrounding ring, so no pit or groove shows around it.
  - New `inspectMeshQuality` (exported, and `rig.inspectMeshQuality(regionId?)`): folded triangles, slivers, short edges, mismatched normals and creases, per region, with triangles under appendage roots counted apart. Animation Lab → Overlays & inspection shows it.
  - Surface regions take `relaxConvex: true`: the relaxed surface never curves inward (inward curvature in the fit is straightened), and the region lifts skin far enough to fill a deep modelled hollow beside the feature, so a feature on outward-bulging skin no longer sinks into a dish or leaves a step.
  - Surface regions take `relaxSurface: 'thin-plate'`: the relax fit is corrected by a thin-plate spline of the skin in a band inside the rim, so a large relaxed patch carries on the surrounding body's slope and curvature instead of showing as a flatter disc with a ring at its edge.
  - Surface regions take `relaxSurface: 'low-pass'` with `relaxScaleMm` (default 7): only detail narrower than that is relaxed away (an area-weighted, Gaussian-windowed local plane fit, exported as `lowPassHeights`), so a small modelled knob and the crease beside it go while broad shapes stay, and the relaxed patch has no edge.
  - Soft bodies take `parentBody`: a spring bone chained under another body's spring bone, which rides the parent's swing, takes its weight out of the parent's share, and is removed with the parent.
  - **Fixed**: on a developed chest the `chestL`/`chestR` anchors sat on the broad summit of the mound, 1–2 cm outward of the body's own small modelled knob, so the two anchors were 3–4 cm too far apart. The knob is now found against a quadratic through the skin around it (new exported `ringBump`), which takes out the mound's curvature, so anchors land on it at every chest size.
  - **Fixed**: overlapping surface regions could together spend past the whole-body triangle budget (a refine plan is now re-checked against both budgets before it is applied).
  - **Fixed**: in outlined art styles, the torso ink hull showed thin black flecks and hairlines beside appendage roots. The hull now fades out around each root (per-vertex `aOutlineMask` on `torso_skin`), and a final untangle in relax regions turns back thin strips of slivers whose normals pointed into the body.

- **Anatomy Detail performance budgets, adaptive refinement, focus boost and distance LOD (T-2531)**:
  - Each preset now caps whole-body extra triangles (3k/8k/20k/45k), appendage tessellation, morph correctives and morph texture memory, and selects micro-relief slots, skin-mark atlas size and body-hair tier. Excess correctives are dropped by priority and then registration order, with one warning.
  - Height, relax, tint and corrective fields drive curvature-adaptive local refinement. `refine: 'uniform'` remains available, and `refineCore` plus appendage roots and port rims always request dense skin.
  - `ctx.style.detail` gives attachments live appendage segments, relief slots and the preset level. The Studio boosts the focused surface region by one level inside budget, steps down beyond 2.5 m and restores detail under 2.0 m, with hysteresis and throttled rebuilds.
  - Auto mode steps down on a sustained 2 s median frame time over 20 ms and recovers after 10 s under 12 ms. Animation Lab → Overlays & inspection reports detail level, LOD/focus state, extra triangles, draw calls, morph targets and morph memory.
  - **Fixed**: the second micro-relief slot was skipped by a duplicated legacy shader block; Ultra now includes its two-tap antialiasing path. Late appendage registration and visibility changes also reconcile their triangle and morph-memory reservations. Focus now boosts one side of a mirrored region pair instead of being vetoed by the other side's budget. Appendage welds skip the triangle-less vertices a port opening leaves behind, so appendages next to an opening (for example around a canal) no longer fail to re-weld after a torso rebuild.
  - **Fixed**: `relax` regions no longer show torn, creased patches where the base mesh folds over itself (for example under a neutral chest dome). Relax now fits its smooth surface mostly to the skin around the feature, so the surrounding curve continues through the centre instead of leaving a raised flat cap with a shoulder at the rim (about 0.8 mm of a removed dome stayed before; under 0.25 mm now). It also unfolds folded or crushed skin in the tangent plane before flattening it, keeps creased vertices that face away from the region in its footprint when most of their neighbours are in, and never lifts skin more than about 8 mm (so surfaces under the skin stay put). Low's per-region refinement budget rises from 450 to 600 triangles, so a small region such as a pigmented disc gets one level on Low, inside the 3,000-triangle whole-body budget.
  - **Fixed**: more `relax` artifacts on small modelled features. The fit now down-weights skin that stands more than 0.8 mm proud of it, so a feature away from the centre no longer drags the fitted curve up (worst residual 1.6 → under 0.6 mm halfway to the rim). The relax blend fades over the outer 45 % of the footprint, so its edge no longer falls inside one coarse triangle as a faceted ring. In a relax region's core (inner half), every vertex joins the footprint and every triangle is checked for folds, whichever way it faces: a knob whose walls and pinched underside face away is now spread out and flattened instead of standing in the skin as a 1–2 mm sawtooth. Untangling grows its patch when it stalls. Heights now bake along the relaxed skin's normals, not the pre-relax ones.
  - **Fixed**: appendages weld where they were authored (on the torso before static deformers, `basePositions`), so a sculpt that moves the skin a long way no longer leaves an appendage off-centre on its region. Appendage ink outlines thin to nothing where the appendage lies on the skin (per-vertex `aOutlineMask` by height above the root), so a flat root no longer shows black flecks at grazing views in outlined styles.
  - **Fixed**: the `chestL`/`chestR` anchors now cost depth more (0.3 mm of prominence per mm behind the front), climb to the nearest local peak, and then move onto the body's own small modelled knob (2 mm or more proud within 18 mm), so on small or flat chests they no longer sit on the armpit ridge or 10 mm beside the body's own detail.

- **Skin Micro-Relief & Animated Surface Channels (T-2527)**: fine skin detail is drawn per pixel by the skin shader, so it stays crisp at every Anatomy Detail level and costs no triangles.
  - Surface regions take up to two `detail` layers (`bumps`, `radial-folds`, `ridges`, `pores`) with a feature size and a strength field. They are scaled by the art style's `detailScale` and fade out where they would alias. Appendages can carry the same `regionDetail` attribute.
  - `dynamicTint` layers blend an animated colour per channel. `ctx.setDetailChannel(id, value)` and `ctx.setTintChannel(id, colour, strength)` (also on the rig API) animate relief and colour through uniforms, with no torso rebuild.
  - Skin appendages now ride the torso's GPU morph correctives: deltas are sampled at the weld and the appendage reads the torso's influences live, so the seam stays closed under a corrective puff.
  - Correctives receive the region frame as a fourth argument (for tangential offsets). `ctx.getSkinContacts()` lists live contacts with their bind-space centre, indentation and drag, so attachments can react to touch.
  - **Fixed**: an appendage registered right after its region could weld against the torso as it was before that region's rebuild.

- **Skin-Welded Appendages, Region Refine Budget & Studio Camera (T-2525)**: add-on anatomy can now grow out of the skin instead of floating on it, and the Studio viewer reaches macro detail.
  - `ctx.registerSkinAppendage` welds a mesh's root rows onto `torso_skin` in bind space. The appendage shares the torso material, texture, skin and spring-bone weights and ink outline, takes torso UVs around the weld, and re-welds after every torso rebuild. Options: `follow` (`rigid`/`translate`/`none`), `snap` and `skinNormals`. Adult-only appendages are refused under 18.
  - `ctx.createTorsoSkinMaterial()` returns a material identical to the torso skin, and `ctx.style` reports the art style's cel, outline, pore and painterly values plus a `detailScale` for fine anatomy.
  - Surface regions get a per-region triangle budget per Anatomy Detail preset (Low 450 … Ultra 10 000), refine level 3 (about 2.5 mm), `refineLevel()` on the handle, and `relax` (0–1), which blends the base skin toward a fitted smooth surface so a region replaces small modelled features instead of stacking on them.
  - The `chestL`/`chestR` anchors now sit on the summit of the chest mound (fitted-plane prominence) instead of the most forward vertex, which on flat or forward-leaning chests landed on the sternal plateau.
  - Studio camera: zoom 0.4–14× toward the cursor with an adaptive near plane; tilt −85°…+85° with Below/Above views; free pan (right/Shift-drag, ◀ ▶ buttons); double-click or double-tap focuses the orbit on the body surface under the pointer; keyboard orbit, pan, zoom and reset; on-screen zoom and reset buttons.

- **Port Inspection & Interior Camera (T-2521)**: every registered body port and the mouth now exposes a live world-space inspection path through `rig.getInspectionPort`.
  - Front, oblique and macro cameras derive their framing from the current port socket.
  - Cutaway clipping uses stencil section caps; x-ray fades skin while canals and internal structures remain opaque. Both restore their material state when disabled or disposed.
  - The measurement overlay follows the live aperture, canal-depth ruler, tension and contact markers, including on transformed rigs.
  - Interior view rides the deformed canal centreline, clamps lateral travel against solver rings with a 1.5 mm margin, and uses a virtual scope contact to part closed tissue. It supports free look, contact following and a smooth fly-in.
  - The scope adds its own spot/fill lighting, 0.5 mm near plane, wet mucosal detail and inward rendering; occluding objects fade only while they block the camera. Exiting restores the previous camera and materials.

- **Soft Tissue, Skin Contacts & Stretchy Skin (T-2520)**: skin now bounces with motion, dents under fingers, stretches when pulled and passes tension into the tissue around it.
  - `ctx.registerSoftBody` adds GPU-skinned spring bones: ellipsoid weight painting, a fixed-rate spring/damper driven by bone acceleration and gravity in any pose, soft limits and arm/thigh colliders.
  - Base presets: chest, glutes, belly and inner thighs.
  - Per-region jiggle (0–150 %) and firmness, and a Display secondary-motion toggle; reduced motion turns jiggle off.
  - `rig.addSkinContact` presses, grabs, pinches and pulls the skin with volume-preserving dents. Finger effectors and port scenes add contacts, and stretched port rims spread tension into the skin around them.
  - The skin shader blanches and smooths taut skin, wrinkles compressed skin and concentrates flush, in every art style and in port canals.
  - Anatomy Detail drives the rate, body set, colliders and contact cap. Adult-only bodies and contacts are refused under 18, and minors keep flat chest presets and restricted contact zones.
  - The Animation Lab has soft-tissue sliders and skin-contact tryouts.

- **Body Ports, Contact Solver, Object Profiles, Hands & Scenes (T-2519)**: add-ons can cut a port (an opening plus a canal) into a torso surface region with `ctx.registerPort`. The rim is welded watertight into `torso_skin`, skirt rings resample the removed skin, and the canal is skinned to the hips with its own material group, rebuilding live with Anatomy Detail `canalRings` × `canalRadial`. `solvePortRings` turns finger capsules and object cross-sections into a per-ring polar radial field, with:
  - rest tone and convex-fill stretch toward finger angles;
  - hooks, axial smoothing and viscoelastic recovery within `recoverySec`;
  - rim drag from friction × (1 − wetness);
  - a hard `maxRadiusMm` cap with steep tension past 85 %, plus flange stops and tenting.

  Metrics report aperture, depth, tension, contacts and end contact. Object shapes are universal: neutral presets, `registerRig3DObjectProfile` from code or JSON stations (monotone cubic, ovals, curves, twist, ribs, rigidity, vibration), and legacy props mapped onto profiles. Finger effectors cover self-left/right hands (IK plus finger bones) and examiner-1/2 hands in the character's skin shader or a glove, with 1–4 fingers plus thumb and five spread presets. Contact channels let two hands stretch one port together (`twoHandStretch`). JSON port scenes (`applyPortScene`) describe any situation. The mouth joins as a port adapter over the oral rig. Adult-only ports, contacts, profiles, hands and scenes are refused under 18.

- **Oral Cavity Realism & Collision-Free Tongue**: upgraded `oral-anatomy.ts` dental arches with sculpted 16x6 domed crowns, full-volume 10-ring scalloped gingiva and vestibular apron, and a 28x22 tongue with analytical lower-dental-arch clearance and rigid-ring lift so ventral vertices never clip teeth or gums across any lick style, manual slider, or speech viseme.
- **Universal Multi-Orifice Engine, Matching Skin Material & Composable Torso Deform (`orifice-system.ts`)**: added a data-driven orifice registry supporting simultaneous independent control, `createStandardOrificeController`, parametric prop geometries (`cylinder`, `dilator`, `oval`, `anatomical-probe`) with local grip targets for dual-arm IK, shared wave evaluation (`evaluateOrificeActionWave`), `createMatchingSkinMaterial` for vertex-colored shader/perfusion parity, composable `deformTorsoVertices` hooks on bind-pose snapshots with clean `dispose()` restoration, surface-sampled posterior/perineal pelvic anchors, `standing-wide`/`kneeling-spread`/`lying-reclined`/`all-fours` poses, `Perineal`/`Rear` cameras, and `MultiOrificeControls.svelte` in Animation Lab.

- **Animation Lab**: a dedicated 6-tab live 3D sandbox (`Body & Poses`, `Hands & Props`, `Eyes & Face`, `Oral & Orifices`, `Makeup`, `Character & Scene`) with camera presets (`Full`, `Upper`, `Lower`, `Bust`, `Hands`, `Face`, `Mouth`, `Profile`), dynamic installed Edition Add-on / `AnatomyExtensionsPanel` controls, and desktop/mobile controls.
- **Polished Oral/Lick Kinematics, Full-Body Motion & Surface-Fitted Mod Anchors**: added 4 selectable lick styles (`Upward Sweep`, `Tip Flicks`, `Side Swirl`, `Lip Lick`) with mandible-compensated spine-curved tongue blade clearance, `Both` / `Head` / `Hand` oral-prop motion drivers, directional `lipRoll` drag, dynamic wet tongue clearcoat sheen + toggleable wet contact bridge, `Natural rhythm & build-up`, upgraded contrapposto `Walk` & `Dance` body loops with smooth hip blending & floor grounding, context-aware reactive gaze/eyelids/brows/flush, and exact `ev.bodyPos` surface-fitted chest/pelvic anchors.
- **Full-Anatomy 41-Bone Rig, Physiology & Perfusion**: expanded `universal-human.json` and `body-animation.ts` to 41 bones (including 20 distal finger bones and toes), analytical 2-bone arm IK, 5-finger grips, thoracic/clavicle breathing & sighing, live 20-muscle activation & biphasic arterial BPM/perfusion HUD (`anatomy-physiology.ts` + GPU flush shader uniforms in `universal-human-material.ts`), and toggleable `Bones` / `Muscles` / `Wireframe` / `Anatomy HUD` overlays.
- **Parametric Oral/Orifice Contact, Visemes, Eye Gaze & Live Makeup**: generalized circular/oval `lip-pose.ts` contact wrapping, articulated tongue clearance & multi-phase oral/orifice cycles (`oral-anatomy.ts`), 12 co-articulated speech visemes (`viseme-engine.ts`), eye gaze/convergence/saccades/blink/wink/pupil dilation, and granular live makeup textures (`face-texture-painter.ts`, `MakeupControls.svelte`) synced across Animation Lab, Character Wizard, and Look Studio.
- **Modular Adult Character Creator, Scene Interaction Toolkit & 3D Mod Hooks**: added 22 interaction sockets, furniture presets & alignment, multi-character pair IK, JSON `SceneAnimationTrack` playback (`scene-interaction.ts`), configurable adult proportions/silhouettes across genders, and additive `mod-hooks.ts` / `window.__LIFESIM_MOD_API__` attachment & animation hooks gated by `isAdultHooksAllowed(actorAge)` (`ADULT_AGE = 18`).
- **AI Continuity & Visual Identity Bible**: every text model request (conversations, narration, life events, the web, shopping, world and story drafting) now carries one shared continuity block from `buildAiContinuityContext` (who, where, when, how the player feels, the story's direction and what just happened) through the new `CompleteRequest.context`. Pictures and clips compile from `visualBibleOf` / `compileVisualRequest`: one art style, stable per-character descriptors and seeds, the player's AI portrait as a likeness reference, add-on art direction and prompt presets. ComfyUI requests chain pose and map ControlNets, accept a character reference (IPAdapter) and LoRAs, and cutscene frames use deterministic seeds; a life with its own art style draws its scenes and portraits in it.
- **Configurable Art Styles & Semi-Realistic Characters**: Five art style presets (semi-realistic anime by default, semi-realistic illustrated, soft anime cel, painterly cozy, editorial realism) plus a custom style, chosen in `Settings → Display` or the Character Wizard and optionally saved per life. One style drives the 2D rig (sculpted limbs, layered eyes, shaded hair, clothing folds), procedural portraits, painted scenes and AI image/video prompt tokens.
- **Live Modifiers, Micro-Needs & Environment**: `api.modifier()` (`SimModifierDef`) lets mods add computed, never-stored effects on mood, stat gains/drains, option time by category and impressions. Seven condition-linked reserves cover sensory comfort, motivation, executive function, social energy, glycemic stability, mobility and airway comfort. The Health page and self-care actions show the reserves active for each character. Environmental pressure, care and chronic flares change them through replayable events. Older saves retain their existing wellbeing values. Medical rules packs move to `lifesim-medical-pack-v2` (`microNeeds`, `chronicConditions` with `flareMinutes` / `flareMicroNeeds`); v1 packs still import.
- **Split-Screen Full-Body Character Studio & Unified 2D Rig**: Redesigned the Character Wizard into a wide 2-column visual studio (`CharacterWizard.svelte`) with a live animated full-body `<PoseRigCanvas>` preview, proportion sliders (`heightPct`, `buildPct`, `shoulderPct`, `hipPct`), body presets, chest & layered outfit customization (`topStyle`, `bottomStyle`, `shoeStyle`), grouped collapsible starting health/neurodivergence toggles, fixed clipped grids, and an in-game `LookStudioModal` accessible from `Me -> Edit Body & Outfit` and `Bag & Gear`. The exact customized rig renders across every minigame, portrait, and companion scene.
- **Modular Edition & Anatomy Extension Hooks**: Kept the Base repository cleanly focused with `"Endocrine & cycle baseline"` and everyday outfits while introducing `registerEditionAddon` (`packages/bundled/src/edition.ts`), `registerAnatomyExtension`, `registerRigBodyLayerHook`, and `globalThis.__LIFESIM_MOD_API__` (`docs/MODDING-BODY-ANATOMY.md`) so external community extensions or separate alternate editions can plug in cleanly with explicit opt-in gates and strict `ADULT_AGE = 18` enforcement.
- **3-Tier Character-Driven Cutscenes, Storyboards & AI Video**: Added `cutscene-director.ts`, `CutscenePlayerModal.svelte`, `SceneFrame.svelte` Ken-Burns motion, `🎬 Cutscene` in the Scene header & Story Director, character appearance injection in `mods/scenes` `momentRequest`, and `@lifesim/images` AI Video backends (`ComfyVideoSource` for Wan 2.1 / LTX-Video / AnimateDiff I2V + `OpenAiVideoSource`) configurable in `ModelSetupWizard` & `Pictures`.
- **Interactive Visual Character Creator & Procedural Portraits**: Live SVG bust portrait builder (`characterPortraitSvg`, `CHARACTER_VISUAL_OPTIONS`, `visualSpecFromCharacter`) in the Character Wizard with instant swatch pickers, style selectors, Look Randomizer, optional 1-click AI portrait generation, and deterministic procedural SVG portraits for every resident across scenes and dialogs.
- **AI Place & Room Designer**: Draft new custom cafes, bookshops, parks, gyms, lounges, and studios from a 1-sentence prompt (`draftCustomPlaceWithAiOrOffline`, `addCustomPlaceLive`, `visitCustomPlaceLive`) inside Story Director, add them live to town with generated interior rooms, jump straight to Scene Art via the header shortcut, and round-trip them in `.lifesim-world.json` bundles.
- **Centered Modular Pocket Device & Voiced Quick Comms**: Centered handheld overlay (`Smartphone`, `Grimoire`, `Commlink`, `Pocket Diary`), Home Glance Status Widget, 1-tap `Invite here` (`inviteContactByPhone`) in Messages to meet contacts around town, voice-matched quick text replies, and separated `Me` / `Phone` / `Settings` hubs with hub-routed notifications.
- **Easy Play & Portable Distribution**: Added `npm run play` (`scripts/play.mjs`), GitHub Pages workflow (`.github/workflows/pages.yml`), standalone offline single-file HTML builder (`npm run build:html` -> `apps/web/dist/lifesim.html`), auto-scanning `ModelSetupWizard` with CORS guidance, `docs/AI-SETUP.md`, and visual showcase `README.md`.
- **Universal Body & Skill Framework**: Data-driven Body Schemas (`body-schemas.ts`) and Skill Trees (`skill-trees.ts`) with AI-generated assets for dishes, stations, bodies, and skills, plus an interactive Kitchen Counter, Dishwashing Sink, and whole-session Workout Runner featuring 5 distinct exercise mechanics (`lift`, `bodyweight`, `cadence`, `combat`, `flow`).
- **2D Articulated OpenPose Rig & Full-Focus Activity Stage**: 18-keypoint normalized 2D skeleton rig (`pose-rig.ts`, `PoseRigCanvas.svelte`) with ComfyUI ControlNet OpenPose hooks, `Poses` studio tab & PNG exporter, distraction-free `ActivityStageModal`, and a dismissible `PlayGuideBar`.
- **Unified Mobile & Desktop Navigation**: Home & Place Tools card grid, Needs Attention quick-fix card, honest category badges, unclipped horizontal Room Bar with 1-tap Room Quick Strip, and streamlined `ActPop` / `ActionsRail`.
- **Modular Medical & Human Body Simulation**: Presets (`Cozy`, `Balanced Realistic`, `Deep Clinical`), per-subsystem toggles & tuning sliders, closed-form pharmacokinetics (onset → peak → half-life), localized anatomical injuries on `BodyMap` with Ice/Wrap/Physio first-aid, acute illnesses with GP Clinic Triage/Rx & Pharmacy pickup, seasonal flu vaccines, and 3-tier deterministic NPC physiology & caregiving (`Offer Water`, `Share Care Meal`, `First-Aid`, `Encourage Clinic`, `Train & Spot Together`, plus optional Full NPC Vitals Inspector).
- **Neurodivergence, Mental Health & Decoupled Gender Identity / Anatomy**: Expanded to 25 built-in chronic, mental, neurodivergent & reproductive conditions (adding Autism Spectrum, Depression, Social Anxiety, OCD, PTSD, Bipolar, PCOS, Endometriosis, Fibromyalgia, Atopic Eczema, Celiac & Sleep Apnea), live Sensory Load / Social Battery / Executive Spoons, Special-Interest Deep Flow & ADHD Hyperfocus strengths, stimming/decompression, CBT/Affirming/Peer Therapy, decoupled Cis/Trans/Nonbinary/Intersex/Custom Gender Identity + Pronoun Display + Customizable Anatomy in Character Creation & `Health → Identity & Body`, comfort-toggleable Gender Dysphoria (keeping Gender Euphoria always active), AI/offline custom condition & rule authoring, and NPC diversity with empathetic caregiving (`Offer Quiet Sensory Break`, `Check In & Listen`).
- **Story & World Director Studio, AI "Director Whisper" & Living Town Calendar**: Steer narrative genre/tone, event pacing, comfort boundaries, pinned story threads, and custom AI Director prompts; author and play custom multi-step branching Storylets from a 1-sentence prompt; edit any resident's identity/pronouns/backstory live; attend built-in or custom weekly/seasonal town events (including sensory-friendly Quiet Book Evening, Farmers' Market, Festivals & Birthdays); and export/import complete custom worlds as portable `.lifesim-world.json` bundles.
- Unified, setting-free `buildActionIndex` in `@lifesim/engine` plus declarative `ActionDef` metadata (`priority`, `primary`, `note`), `HubSectionDef` / `api.hubSection()` registration, and automated modularity tests enforcing zero `@lifesim/mod-*` coupling in `apps/web`.
- Desktop 2-column split-rail workspace with full-bleed scene canvas on the left and a compact `Needs`, `People here`, and always-visible `Actions` rail (`Here` / `Go` tabs + inline search) on the right, with `Phone & time` kept neatly separated below venue actions.
- Adaptive Life Hub (`Pause`) with a persistent desktop navigation sidebar alongside a wide content pane, plus a balanced mobile overview grid and 1-tap horizontal section-switcher bar on subpages.
- Unified **Play a game…** launcher modal (`Game`, `Opponents / Solo / Pass-and-play`, and `Mode / Stakes`) that starts live boards or deals multi-seat poker hands in one step.
- Redesigned 2-column Poker table with opponent portraits, visual card backs, live hand-strength badge, 1-click wager presets (`Min`, `½ Pot`, `Pot`, `Max`), and a unified Table Talk sidebar with natural banter lines, `Introduce yourself`, and quick-reply chips.
- Add focused Animation Lab workspaces, collapsible advanced controls, and versioned debug snapshots (T-2516)
- Add torso surface regions (local crack-free skin refinement, signed relief, region tint and pose-driven GPU correctives), pose signals, a core gluteal-cleft corrective, and the per-device Anatomy Detail display setting with live rebuilds (T-2518)
- Add a universal Animation Library for built-in and registered add-on clips, with search, filters, composable active layers, and camera previews (T-2517)

### Changed

- The built-in 3D character has a sculpted head and five-finger hands. Height now changes stature in the full-body preview while preserving the selected build. Portraits have fitted eyelids, fuller lip contours and softer light across the brow, cheeks and jaw. The cropped hairstyle follows the ears. The wizard and Look Studio now share live head and face controls for proportions, jaw, chin, eyes, brows, nose and lips.
- The 3D character studio updates the haircut when you choose a preset, renders joggers and chinos to the ankle, and preserves face, hair and jacket textures in GLB exports.
- Streamlined the TopBar, Dock, All Actions drawer (`Do right now` 2-column grid, high-contrast mode tabs, `Nearby` places), Resident/Place inspection sheets, and Title screen (single World picker).
- Polished Solitaire (wider felt, larger ivory cards, matching card backs, double-click auto-move to foundations), Chess/Checkers opponent portraits & chat bubbles, and Scene Dialog cards (integrated speaker portrait, larger choices, removed stray `Layout` link).
- Suppressed noisy internal unlisted game ticks from the main narrative feed without changing the event log or replay determinism.

### Fixed

- `relaxSurface: 'low-pass'` lowered the summit of a dome under it (by about 2 mm on a breast-sized one) and sank a flat chest's relaxed patch into a shallow saucer with a raised rim: it now fits a local quadratic over twice the width, keeping slopes and curvature while removing the same fine detail, hands back to the skin over a wide C² band from 35 % of the radius, and honours `relaxConvex` by never dipping below a convex fit of the rim (smooth maximum). `lowPassHeights` takes a `degree` (default 2).

- **`perinealBridge` anchor on the skin**: the surface anchor now samples only true midline torso vertices, so it sits on the skin between the legs instead of on inner-thigh skin a few millimetres off the midline.
- 3D character: mapped realistic sculpted palate and faucial arches, an animated teardrop uvula, an expandable animated pharyngeal throat (breathing, swallowing peristalsis, and dilation clamped inside neck skin), a jaw-tracked articulated papillae tongue, and 28 sculpted 3D teeth backed by a full 32-tooth chart (`dental-state.ts`: alignment, enamel care, orthodontics, per-tooth conditions, and live hygiene/hydration/age/caffeine/toothache context), plus interactive `Face` close-up and oral/dental controls in Look Studio.
- 3D character whole-face polish: outward-facing chin triangles remain opaque skin without inner mouth roof spikes, facial-interior outlines are masked cleanly, skin adds a procedural micro-bump map and tasteful context shading (under-eye fatigue, hydration lip luster, exertion sheen, follicle-stroked facial hair, pupil dilation, and 3D earrings), and bangs frame the forehead cleanly without blocking the eyes.
- Story Director mounted the cutscene player once per section (about two dozen copies), so one cutscene opened stacked players.
- Therapy, affirmation and focus-flow states (`grounded-mind`, `gender-euphoria`, `neuro-flow`, `flow-state`) lasted days instead of hours: durations were passed in minutes to the hours-based `addCondition`.
- Custom (pack/AI-authored) chronic conditions never applied their flare mood and drains, and were left out of therapy calming and the mental-health report (a fixed list of eight ids). Flares now apply as live modifiers and every registered mental/neurodivergent condition counts.
- Rig: earrings set to `none` no longer draw studs, `beard` draws the full beard, and sunglasses get tinted lenses.
- Keyboard play: a contextual launcher (Health) could take Dock slot 1 ahead of every direct action.
- Restored the continuous mouth lining and removed overlapping cheek surfaces in the built-in 3D character. (B-032)
- Added independent 3D lip opening, pursing, snap-closed, straw-seal, and popsicle licking/sucking controls, plus camera- and clothing-aware anatomy culling.

## [0.10.0-alpha.3] - 2026-12-06

### Added

- Resident Talk keeps the typing field, suggested replies and Leave in view. More replies and shared activities expand on demand.

- Chess and checkers share one table conversation for resident remarks, typed messages and suggested replies. Suggested replies pick up details from the resident’s delivered line. The two latest exchanges stay visible above the composer, with older exchanges in a counted history. Brief exchanges and café introductions leave the game clock in place.
- Recognize café companions by appearance and shared history. Exchange names during coffee, quick checkers, or a resident board game. A returning opponent can introduce themselves at a rematch.

- Browse café orders, companions and table games from one Actions menu. Choose how many shortcuts appear on each screen size and keep a personal layout. The Chess menu offers solo practice or a resident opponent. Use the board’s Black seat control for same-device play.

- Chess and checkers skill tips float beside their control. Wide tables keep hints, autoplay and move history alongside the board.

- Follow a paid two-day landing in Harrow Bay from the quay to the Fish Market and Hughes Boatyard, with resident memories and illustrated landmarks.
- Apply or preview travel from Jobs, search for rent or work from All actions, look up residents and diary days, and jump to skills, inventory and financial records.
- Need advice uses available remedies and routes. Goals explain world requirements and show the next step. Returning players can see their next commitment.

- Group learned skills by category in the You view, with individual games listed first and shared skills in an expandable list.
- Hover, focus, or tap the chess or checkers skill during play to see practice turns and how points are earned.
- Rank learned skills using skill-specific levels and related practice. Use character-driven autoplay or skip up to five chess or checkers rounds while earning half skill credit.
- Play and resume Solitaire with the café’s house deck or with your own deck at home.
- Earn Fun and small practice gains during minigames. Solitaire and poker share a Cards skill, and board games train Intelligence as you play.
- Move Solitaire cards and runs by tap or drag, cycle hints, undo and redo across sessions, restart a deal, and automatically finish a cleared table.
- Buy a reusable deck or chess and checkers set and play at home, including a resumable game of draw-one Klondike Solitaire.
- Choose poker wagers, go all in, follow the pot by round, or buy in with in-game cash. Residents remember wagers, conversations, and results in their own voices.
- Seat two to four players at a poker table, talk with café residents during a hand, and pass the device between friends. (T-2514)
- Play heads-up five-card draw and Texas Hold’em with café residents using free table chips. (T-2513)
- Start chess or checkers from a resident’s Inspect menu and switch between computer and same-device turns during a game. (T-2512)
- Prepare a two-day café playtest with remembered rematches and a phone-friendly preview (T-2508)
- Audit action times and prices across the bundled worlds (T-2509)
- Review changes to public main and check tracked files (T-2510)
- Show setup and round times when choosing a board game. The playtest recorder now measures board updates, opponent replies and autosaves. (T-2511)

## [0.10.0-alpha.1] - 2026-12-06

### Added

- A local playtest recorder for gameplay input, dialogue, model responses and world events (T-2201).

- A café break with a chosen companion, interior viewpoints, and room illustrations supplied by the host.
- Visible need summaries, a Stats control, and personal desktop and phone layouts with declarative mod presets.
- Talk keeps the speaker, transcript and replies reachable with keyboard and touch.

- Desktop app for Linux (Tauri 2): npm run desktop:build makes an AppImage and a .deb; saves are files in ~/.local/share/lifesim/saves, written so a crash never leaves half a save (T-803)
- Play on your phone: the desktop app serves the game to phones on the home Wi-Fi or a tailnet (QR code, pairing code), on the PC's saves and with AI relayed to the PC's model server; the newest device takes a life over and the other offers to take it back (T-804)
- Phone layout: the things you can do come first, with tabs at the bottom, your stats in their own tab, foldable option groups and a full-screen Go somewhere picker (T-805)
- Scene pictures (optional mod): a picture of each place in the world's art bible, by time of day and weather, from ComfyUI or a KoboldCpp/Forge/A1111 server, kept next to the saves (and shown on the phone); draw another, use your own, copy a picture's style, prepare every place. (T-806)
- Witnessed moments: residents talking, arguing, making friends or breaking up are narrated when you are in the room; quiet hours get a beat of what someone is doing (T-901)
- Residents come over: someone with a reason (a broken promise, a want, a friend, a curious stranger, a neighbour at the door) opens the conversation, speaking first (T-902)
- Arrivals and departures in the weather, the hour and the place; news passed on beside you is overheard, and you know it (T-903)
- Every resident has a voice sheet (how they talk, likes, topics, opinions of others, sample lines); the AI scene card uses it (T-1001)
- Lines vary: five or more ways to say each thing, a character's own words, mood and friendship colour the line, and nothing you saw in the last two days repeats while there are others (T-1002)
- Small talk is about what's going on: the weather, news they know (and now you do), what they want, your job (T-1003)
- npm run sim prints how often written lines repeat (under 5% in a week); more beats, and walks that fit the setting (T-1004)
- Storylets: situations in a few steps with choices, shown in a dialog; mods add them to the storylets registry (T-1101)
- Life events and wants as storylets (T-1102)
- Dates and hangouts with choice points (T-1103)
- Previously on, end-of-day recap and a diary-style Journal, without AI (T-1104)
- A shorter menu: short labels, a Now list, Not yet (n) (T-1201)
- Feelings and needs in words with trends, numbers behind a setting (T-1202)
- Wait until..., and the usual evening (T-1203)
- Talk dialog with portrait, mood word and passing time (T-1204)
- Narrator mod: the model writes scene openings, life events and recaps (T-1301)
- Say what you do: typed actions mapped to real options, confirmed (T-1302)
- Mockup of the new play screen, desktop and phone (T-1401)
- Quick fixes: no sleep suggested on waking, durations shown once (T-1402)
- One scene and an action bar, no sidebar (T-1403)
- The Act tree: Go, Do, People, with search (T-1404)
- Panels where you click, and pinned shortcuts (T-1405)
- The pause screen, dressed by the setting (T-1406)
- Scenes and life events as cards over the feed (T-1407)
- Art list: every picture a world or save needs (T-1501)
- npm run art: generate a world's pictures, full or hybrid, resumable (T-1502)
- Pictures per world, shared by saves; migration of existing pictures (T-1503)
- Pictures page in Settings: progress, review grid, redo, pause (T-1504)
- Art packs: export and import a world's pictures (T-1505)
- Background picture queue that takes turns with the chat model (T-1506)
- Event parts and a director that reads the player's life (T-1601)
- Threads: events that come back days later (T-1602)
- Residents' lives as events the player can step into (T-1603)
- Optional AI event writer with bounded effects (T-1604)
- Pictures for moments: events can bring their own picture (T-1605)
- No silent waits in Talk (T-1701)
- Slow-model notice (T-1702)
- Model check in Settings: speed and reply times (T-1703)
- Keyboard play (T-1801)
- Text size, contrast and reduced motion; accessibility check (T-1802)
- Harrow Bay catches up on lines and gaps (T-1803)
- Record and reconcile every money movement in one ledger (T-1901)
- Search account statements by day and transfer between current and savings (T-1902)
- Withdraw cash and choose how to pay in city and harbour shops (T-1903)
- Deposit wages on local pay schedules with itemised payslips (T-1904)
- Show upcoming payments and monthly income and spending by category (T-1905)
- Set credit limits and loan terms from payment history (T-1906)
- Improve mobile play with a compact action dock, scroll-preserving travel and browser Back, and a one-tap start in the selected world. (T-2001)
- Start at Bean & Bloom, choose your words, revisit a remembered sketch and commit to shared activities with the person you approached. (T-2202)
- Start talking directly from a resident in the scene or Act → People. Inspect opens their other actions without advancing time. (T-2203)
- Choose illustrated activities in the scene and pick who joins, or start directly with the current conversation partner. Price and time are visible before you choose. (T-2204)
- Shared activities live in All actions and the dock, keep the current conversation partner, and support per-device layouts, pins, and activity packs. (T-2301)
- The action dock pairs solo and shared choices, uses the same controls for both, and opens local activity categories directly. (T-2302)
- Show the Phone name on small screens, fit its destinations in landscape, and return keyboard focus to the selected tile or update. (T-2303)
- Play American checkers at the café, resume forced jumps and hear a resident remember the result (T-2401)
- Import, preview, edit and exchange versioned board games (T-2402)
- Play and author illustrated storylets with choices and puzzle endings (T-2403)
- Play chess against a resident or a second seat and install interchangeable piece sets (T-2404)
- Invite and reconnect a guest seat (T-2405)
- Install and play a bounded custom repair activity (T-2406)
- Confirm a guest match across independent Internet connections (T-2407)
- Practice chess and checkers solo and earn board-game skill (T-2408)
- Audit and polish game navigation on desktop and mobile (T-2409)
- Café practice shortcuts, resident chess and checkers table talk, and separate desktop and phone layout previews with Apply, Cancel and an importable Travel notes panel (T-2501).
- Resident board-game styles and rematch memories, optional move explanations for solo hints, and a title-screen shortcut to the unfinished match (T-2502).
- Residents pause before reacting to meaningful board moves. Their dialogue draws on character voice, game experience and the actual position, with authored replies available offline (T-2503).
- A compact phone board shows the latest moves and expands into full move history. Players can send messages to resident opponents and keep playing while they answer (T-2504).
- When a local model runs out of room during table chat, residents finish at the last complete sentence or use a written reply (T-2505).
- Resident action menus include shared activities and unavailable choices. Board opponents pause between turns, and players can resign and leave in one action (T-2506).
- Show the alpha version at launch and highlight the café start. Package the web game and Linux desktop app with a player guide, license notices and SHA-256 checksums (T-2507).

### Changed
- Imported packs can add character actions with their own writing. The modding guide includes a dance example. (T-2004)
- Working documents and local agent instructions are excluded from source distributions. (T-2003)
- Source builds can load an optional host-provided art gallery. Web distributions now include the project and bundled dependency license texts. (T-2002)
- Conversations reply faster: the other person's line comes in its own request and your three suggested lines follow in a second one (p50 1.85 s against a local 9B model, was 2.94 s). Mods can mark an action auto: the UI runs it by itself as a follow-up step (T-207)

### Fixed
- Waking up in the evening no longer says 'Morning light finds you' (B-007)
- Buy stops at what you can carry (6 of a thing, one piece of furniture) and says why (B-008)
- Talk transcript says the name twice when a line is narration ("Theo Marsh: Theo Marsh checks the time.") (B-009)
- Approach memory says 'introduced themselves' for everyone ("Elif Demir came over and introduced themselves") (B-010)
- Idle year over the bench budget (2.62 s > 2 s): a waiting story makes every dialog check build all options (B-011)
- Burst pipe and power cut scenes say 'a bang from the bathroom' / 'the lights die' while you are out (B-012)
- smoke e2e (mobile) timed out once at 60 s in a full verify run (B-013)
- sim bot takes 'Wait until something happens' as its default wait since T-1203; 'nothing happens' lines dominate 30-day repeats (B-014)
- Possessive on an unnamed person's description reads "fingers's look" (B-006)
- Live event writer: every written event rejected (Title Case titles read as invented names; opinion effects targeted at a person's name) (B-015)
- Checking for an open dialog renders panels: the talk dialog's render asks for a portrait, so a headless counting run draws pictures (B-016)
- SD API art command substitutes silhouette portraits for generated residents (B-017)
- Recognise grounded common nouns when checking generated event headings (B-018)
- Keep conversation openings readable on short screens (B-019)
- Keep keyboard focus inside Talk and restore it on exit (B-020)
- Reuse the speaker portrait in the conversation header (B-021)
- Check imported portraits and place art in both distribution modes (B-022)
- Offline conversations quote the cheapest pastry on the current menu. (B-023)
- Leaving a conversation waits for the committed turn to save before returning to the scene. (B-024)
- Destination searches let the player inspect a fare before activating a route. (B-025)
- Urgent meal shortcuts include affordable food served at the venue. (B-026)
- Imported board opens before its save slot is durable (B-028)
- Postcard keyboard test can send the second move before the first is saved (B-030)
- Guest invitations can lose their rules version when shared (B-029)
- Idle guest refreshes replace touch targets and can delay a tapped move (B-031)

## [0.9.0] - 2026-12-04 (M8)

### Added
- Mod packs: data-only JSON files (or zips) that add places, people, items, texts and jobs to a setting, no code and no build step. Import them under Mods in the browser, or load a folder with npm run sim -- 7 1 --packs <dir>. Every mistake is listed with where it is. Example: examples/packs/tea-room.json (T-801)

### Changed
- Modding guide (docs/MODDING.md), a mod template and a pack template (templates/), and a pack checker: npm run pack:check -- <file> finds unknown tags (with suggestions), places nobody can reach, routines that can't happen and references to things that don't exist (T-802)

## [0.8.0] - 2026-12-04 (M7)

### Added
- World picker: the title screen asks "What world would you like to live in?" with settings (mods tagged setting) filtered by tag, the setting's scenarios, and world options saved with the world: difficulty, life events, catching the flu, romance. Mods add options with api.worldOption and read them with game.option (T-701)
- Character creator: pick a background (Linden City has five, each with its own money, skills, papers and people you already know), up to two personality traits that change how you grow, and your looks, which is how strangers and the AI see you (T-702)
- Portraits (optional mod, off by default): pictures of people instead of initials, from a local ComfyUI server (set a checkpoint in its settings) or placeholders. A fixed seed per person; a new look (dye your hair at home) draws a new picture. Nobody under 18 gets one. Engine: api.avatar and game.avatarOf (T-703)
- Harrow Bay, a second setting: a small fishing harbour with its own places, six residents, three jobs, backgrounds and a cottage, built only from mods with no engine changes. Pick it on the title screen (the heading follows the setting) or simulate it with npm run sim -- 7 1 --setting town (T-704)

## [0.7.0] - 2026-12-04 (M6)

### Fixed
- A layoff during a shift crashes work.shift perform (B-004)
- The 60-day save timing test fails under the parallel suite (B-005)

### Added
- Careers: jobs have ladders (barista → shift lead → assistant manager, and one step up in the kitchen, the depot and the office). A weekly review promotes you when you've earned it or gives a 5% raise; the Work panel shows what the next step needs. Fixed a crash when a layoff landed mid-shift (B-004) (T-601)
- Learning: a new Learning mod with evening classes at Linden Adult College (Bookkeeping, Home cooking) that teach a skill and end in a certificate, driving lessons and a real driving test at Ringroad Driving School, and a Bookkeeper job that needs the certificate. New games start without a driving licence (city 0.7.0, with a save migration) (T-602)
- Relationship stages: stranger, acquaintance, friend, close friend, dating, partner and living together, each with its own actions (hang out, confide, lean on, ask out, dates, make it official, move in, break up) and expectations. Neglect a partner and they say so, then end it; a partner who moves in shares the rent. Romance stays adults-only through the engine's age guard. The AI scene card says where you stand (T-603)
- Goals: a new Aspirations mod. Pick up to three long-term goals in the Game tab (promotion, savings, friends, someone special, driving test, a certificate, a homely flat, fitness); they show with progress in the You column and are reached only through what actually happens (T-604)
- The phone: a new Phone mod and a Phone tab with message threads, a call log and a feed that only shows what you could plausibly know (posts from people whose number you have, public notices, news you've actually heard). Mods write to it with phoneText, phoneCall and phonePost, and can fill the new phone slot (T-605)

## [0.6.0] - 2026-12-04 (M5)

### Added
- Health: a new optional mod (on by default) with sprains and the flu, which have severity, stages and recovery; a skateboard fall can sprain an ankle (no skating or cycling for days), flu spreads between people who share a place (mostly at work); Linden Pharmacy, Northgate Medical Practice and A&E at St Brigid's (city 0.3.0 with a save migration); call in sick from your phone (T-501)
- What you wear: a new optional Clothes & Grooming mod (on by default); outfits change how interviews, first chats and (later) dates go (hire chance 0.80 in a smart shirt vs 0.53 in gym clothes), clothes get dirty and need Suds Laundrette, Second Look sells outfits, and getting ready gives a boost for the day (city 0.4.0 with a save migration) (T-502)
- Home: furniture changes your days (a good mattress, a sofa, decorations that make it cosy), you can move flats and take a flatmate who pays half the rent, and eviction is real: a fourth missed rent puts you in Riverside Hostel without your furniture, kitchen or TV (paying the arrears in time takes the notice down; city 0.5.0 with a save migration) (T-503)
- Money and bills: a new Money & Bills mod (on by default) with a bank account, a €200 overdraft for bills, savings and a small loan at Linden Savings Bank; phone and electricity bills arrive every four weeks, and missing one escalates from a late fee to a cut-off phone or power to debt collectors (city 0.6.0 with a save migration). Engine: gates let a mod disable options from every mod, with a reason (ADR 0005) (T-504)

## [0.5.0] - 2026-12-04 (M4)

### Added
- Residents have lives: everyone in the city eats, sleeps, washes, works, goes out and pays their way (income, rent, meals), in full detail next to the player and coarsely elsewhere with the same rates; their mood is real and the scene card says when they're tired or hungry; a simulated year takes under a second (core-life 0.3.0, city 0.2.0 with a save migration) (T-401)
- Residents with each other: when residents meet they talk, well or badly by mood, history and personality; friendships, falling out, new couples and breakups happen off-screen as story events with their reasons, remembered by both and passed on as gossip; Sam and Nina start as a couple (adults only, backed by the engine's age guard) (T-402)
- Everyone wants something: each resident has a want (an art course, a rent crisis, a half-marathon, exams, a deposit, a website, day shifts...) that time, money, friendship or your help can resolve, and resolving it (or missing a deadline) changes their routine, money, home or hours; they mention it once you know them, and their scene card carries it (T-403)
- They reach out: friends with your number text you and invite you to where they'll be; accepting is a promise (keep it or break it, and someone you stood up stops inviting you for two weeks); neighbours knock on the door in the evening (T-404)
- Life happens: a new optional Life Events mod (on by default) breaks up quiet stretches with a windfall, a call from an old friend, a street festival, a cold, a burst pipe, a power cut, a lost wallet or a layoff, following a tension curve (relief when you're struggling, trouble when you're thriving) with per-event cooldowns; broken things at home say why (T-405)

### Fixed
- Long saves load about twice as fast (the log's events are shared, not cloned), and residents' updates are packed, so a 60-day save without compaction is about a quarter smaller

## [0.4.0] - 2026-12-04 (M3)

### Added
- Promises: promise to meet someone (they hold the time and place), borrow and pay back €20, or offer to help; deadlines the game checks, kept or broken outcomes remembered on both sides, and a broken promise comes up the next time you talk (written greeting and the model); npm run ai:promise checks it live (T-301)
- Shared history: every pair has a thread (when and where they met, talks, arguments, promises kept and broken, swapped numbers); the scene card shows the counts and the three beats that matter most, from the speaker's side, plus anniversaries (T-302)
- Gossip: facts about people travel along who-knows-whom, faster when people are together, close, talkative and the news is juicy; every knowing records who told whom and how, and nobody hears anything without a chain of acquaintances; tell people you're new in town or pass on what you've learned (T-303)
- Beliefs, lies and secrets: what people believe can differ from what's true; excuse a missed meeting honestly or with a lie that's believed unless they know better, and exposed when someone who saw you elsewhere tells them; secrets told in confidence come out when passed on, and the person knows who they told (T-304)
- How things stand: a short digest per person in the People tab and on the scene card, built from the records with no AI (feelings and the weekly trend, talks and arguments, promises, debts, what's unsettled, a caught lie, second-hand news, when you last talked) (T-305)

### Fixed
- Promising, borrowing, repaying, helping, passing on news and making excuses now count as talking ("last talked", talk counts) (B-003)

## [0.3.0] - 2026-12-04 (M2)

### Added
- Local AI mod: an OpenAI-compatible provider with JSON-schema constrained replies, streaming, timeouts, health check and warm-up, a status panel in the Game tab, and written-line fallback when the server is off or unreachable; `npm run ai:check` scores a live server (T-201)
- Conversations mod with the AI director: a fixed, cache-friendly director prefix and per-scene cards built only from what the speaking character knows, with memories picked by importance, recency and who is present, inside a budget set by the new Model size setting (T-202)
- Conversations: Talk with anyone in the scene in a dialog; pick a suggested line, type your own, or use reply buttons (Ask, Joke, Comfort, Apologize, Promise, Flirt, Leave). The local model voices the other person; the game decides what each line does. Every line is an event, so transcripts are saved and replay; written lines when the AI is off. Engine: async `prepare` for model calls, typed input and panel-only actions (ADR 0004) (T-203)
- Conversation outcomes are the engine's: the model picks a tone and intent from fixed lists, the game maps them to an outcome capped by the character's real receptiveness and to relationship changes with hard per-exchange caps; `npm run ai:talk` logs a live scripted conversation (T-204)
- Line check for model replies: stage directions, meta talk, other speakers' turns, unknown people and invented places or names are removed before anyone sees them, with one retry and a written fallback; cut-off JSON replies are repaired; `npm run ai:lines` runs a 50-scene suite and can re-check saved replies offline (T-205)
- Conversation intents: the other person can suggest something from the scene's real action menu (shown as an offer you can accept); anything off the menu or no longer possible becomes a wish they remember; typed goodbyes end the conversation (T-206)
- Eval harness: `npm run eval` scores the 50-scene suite as ten conversations against a fake model with known faults (CI) or `--live <model>`: validity, latency p50/p95 (first reply vs later), tokens and prompt-cache share, line-check catches, invented names shown, repetition, offers/wishes, saved baselines and regressions. The live latency gate (p50 < 2.5 s) is not met yet on the reference machine (T-207, blocked)

### Changed
- Faster model replies: the scene card no longer carries the exact clock (it goes with each turn), so the server reuses its prompt cache for the whole conversation; replies are shorter and suggestions come as two flat arrays (`suggest`, `suggest_as`). On the reference 9B: p50 3.8 s -> 2.9 s, 126 -> 97 output tokens (T-207)

### Fixed
- The engine's hard age guard now exists: romantic actions are never offered to or by anyone under 18 and romantic relation axes never move for minors; mods can't patch it away (B-002) (B-002)

## [0.2.0] - 2026-12-04 (M1)

### Added

- Open-source release groundwork: MIT `LICENSE`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`, `SECURITY.md`,
  `CODE_OF_CONDUCT.md`, a dependency license check (`npm run licenses`) and a CI workflow running `npm run verify`.
- Project tracker (`npm run tk`): tickets and bugs as Markdown in `tracker/`, a generated board, CHANGELOG entries on
  close.
- Mod settings: mods declare typed settings (url, number, select, toggle, text, secret) that are checked before `setup` reads them, stored per browser and edited in the Game tab; the weather mod gains a Climate setting (T-101)
- UI slots: mods fill the You column, person cards, person lines and the Game tab with read-only data panels; the web app no longer imports any mod package (T-102)
- IndexedDB save slots: autosave after every action writes only the newest part of the log; several slots with open, delete and copy; the full event log is kept; a 60-day game saves and loads in well under 300 ms (T-104)
- Save migrations: mods list `migrations` steps that run on load when a save is older; a checkpoint event keeps replay exact; a failed step stops the load with a clear message instead of half-migrating (T-103)
- Log compaction: old bookkeeping events fold into a checkpoint (checked by replay before it is kept) while story events stay forever; 60 days of play keep about 3–4k events instead of ~25–30k (T-105)

### Changed

- Fonts are self-hosted (OFL, via Fontsource) instead of loaded from Google Fonts.
- Code is formatted with Prettier; `npm run verify` checks it.
- Browser smoke test (`npm run e2e`, part of `npm run verify`): starts a game, travels, orders, talks, reloads and continues at desktop and mobile widths, failing on any console error (T-106)

### Fixed
- Title screen overflows horizontally (page wider than the viewport) (B-001)

## [0.1.0] - 2026-12-04

### Added

- Engine: event-sourced world with replay, dependency-resolving mod loader (requires, optional, conflicts, loadAfter,
  semver), registries, custom registries, patching, actions with variants and disabled reasons, systems, hooks,
  seeded RNG, saves with mod-list warnings.
- Mods: core-life (needs, mood, money, food, sleep, hygiene, shopping, routines, travel-modes registry), social
  (directed relationships, introductions, small talk, facts, numbers, texting), work (jobs, shifts, attendance,
  paydays), weather, transport (bike, skateboard, e-scooter, car, taxi; parked vehicles, bike theft), Linden City.
- Web UI (Svelte 5): title and new game, scene and story feed, actions column, people, journal, game menu, mod list.
- Tests: engine, mods, transport, a random-week playthrough with replay checks; headless simulator script.
