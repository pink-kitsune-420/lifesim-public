# LifeSim Studio editing API

## Rounded and Compact in 2D

The two chibi designs use original paths drawn in code in `apps/web/src/lib/rig2d/chibi-illustrator.ts`. Rounded takes its silhouette from the game's own 3D chibi. Compact shortens the legs and broadens the shoes and body. Both use the moving joints of the character in the world. The editor draws the same paths on a canvas as you turn the preview. No downloaded pictures, textures or model weights are involved.

Regular per-character 2D designs reuse the existing procedural 2D rig through `apps/web/src/lib/rig2d/regular-figure.ts` and tailored shirt/waist hem fitting in `apps/web/src/lib/rig2d/illustration.ts`. Relaxed arms rotate clear of wider hips without altering activity targets, trouser bridges are omitted in profile overlap, and no external art or weights are used.

## Take things to other programs

The same export panel is in the game (**3D World → view controls → studio tools → export**), the Creator Hub, Scene Studio, the character studio and the furniture builder.

| Button | File | For |
| --- | --- | --- |
| **Blender** | `.zip` with a `.glb`, a setup script and notes | Unzip it, open `setup_in_blender.py` in the Scripting workspace and run it |
| **Godot, Unity and others** | `.glb` | Any program that opens glTF 2.0 |
| **3D printing** | `.stl` | The shape only, upright and in real size (millimetres). Scale it down in the print program |

- **Surface pictures** puts brick, stone, roof tiles, paving, wood and cloth on the materials as textures, with relief. Without it everything has its plain colour and the file is smaller.
- **Whole room** also takes the wall and ceiling the camera hides. It gets dark inside without lamps of your own.
- **Drawn look in Blender** gives everything flat, two-step shading when the setup script runs.
- **Move to the middle** places everything around 0, 0, 0.

One unit is one metre. Furniture, walls, floors, roofs, doors and wheels are separate objects with plain names. Each stands at its own foot, a wheel turns about its middle and a door about its hinge.

### Building files

**Building → LifeSim building** saves a `.lifesim-building.json`. Its `layout` lists what stands in the building: `name`, `kind`, `x`, `y`, `z` (the middle of its foot), `w`, `h`, `d`, `turns` (quarter turns), `roomId`, `floor` (0 is the ground floor) and `design`. In a house, positions are measured in metres from its middle, with `z` towards the south. `designs` holds the furniture among them that somebody made. Files without these two fields still open. `foot` says exactly where a piece stands on the floor (`x`, `z`, `w`, `d`, with `y` and `wall` for what hangs), also when it is turned by an odd angle.

Open one with **Creator Hub → Import** or on the drawing board with **Open a building file**. House plans in a file are checked first. Then choose:

- **Build it** makes it your drawing. You build it as usual, and its furniture waits until the house is finished.
- **Ready now** puts it up at once, furnished. This is there when building costs nothing in that world.

### Rooms

A room you arranged can be kept: **Arrange this room → Rooms → Save this room**. It goes to **My Library**, and from there to a `.lifesim-room.json` with
the designs in it. Import the file in the Creator Hub or in the same panel. In Scene Studio, **Props → Furnish the room as** uses a kept room as the set of a 3D scene.
[Room templates](MODDING.md#room-templates) describes the format.

## Shared actions across body plans

Request `seated`, `walk`, `jog` or `run` through `setAnimationState({ bodyLoop })`. The [movement profiles](../apps/web/src/lib/rig3d/body-motion.ts) use the fitted lower body, including character overrides. A custom quadruped uses the same support rules as a centaur. Direct requests for a specific gait keep that cycle. The three travel speeds vary the tempo of the native cycle.

| Fitted lower body | Seated support | Travel |
| --- | --- | --- |
| Biped, digitigrade or gelatinous | Existing seated posture | Existing walk, jog and run |
| Quadruped | Level barrel, folded legs and free hands resting on forelegs | Trot |
| Serpentine | Coiled trunk | Slither |
| Arachnid | Lowered shell with legs spread outward | Skitter |
| Aquatic fin | Curved tail along the floor | Swim |
| Tentacles | Spread supporting arms | Sway |

For a new lower body, add a profile, supply the support surfaces and configure the joint motion in the species builder. [Extension motion](../apps/web/src/lib/rig3d/extension-motion.ts) blends flexible supports. The [body controller](../apps/web/src/lib/rig3d/body-animation.ts) combines contact, gesture and timing. Preserve explicit hand targets. A drawn seated pose retains its authored upper body. A chair preset places a replacement trunk on the floor. The solver does not move furniture out of the way.

Check the side and front views through a full sit and rise, interrupt the descent and switch from seated to travel. Run `npm test -- apps/web/test/body-motion.test.ts apps/web/test/replacement-support.test.ts apps/web/test/centaur-fit.test.ts` for contact and movement regressions.

## 7C.5 · Inspect a fitted coat

Use a clothed adult with a blazer, jacket or parka. Compare the lapels head on and turn to a three-quarter view to inspect the inside of each elbow. For a zippered coat, try a closed front, 55% open and fully open. Move one cuff before the other and then move both. Watch the shirt under the coat as the character sits, walks and reaches. A partly open front should reveal the shirt along its opening without the lining breaking through the side panel.

The existing appearance properties and preset format still apply. Left and right cuff values are independent percentages. Inspect a paused bend before and after setting the same value. A repeated adjustment should leave the shape and shading unchanged.

The bag controller uses arm lengths, the fitted shoulder and the selected loop dimensions. To inspect a closed grip, follow the hand as the loop lifts clear of the shoulder and follow it again on the way back. A held pose alone misses both transitions. Use the [surface audit](STUDIO-SURFACE-AUDIT.md) for numerical comparisons and [interactive clothing](INTERACTIVE-CLOTHING.md) for the integration details.

## 7C.4 · Check the collar in motion

With a clothed character, look up at the neck from the front three-quarter view. Try a T-shirt, a blazer and a tank. Scrub the shoulder-bag action on both sides, then reverse it. Pay particular attention to the area under the chin and the fold where the front of the sleeve meets the shoulder. Compare a neutral face, a smile, speech and a yawn in close-up.

The same body and face mesh now share shading across the join while they move. Different expression shapes keep their own geometry. Clothing retains a narrow strip of the original skin at the head border, including under a high collar. See [the mesh checks](STUDIO-SURFACE-AUDIT.md) for the exact sampling boundaries and residual lighting warnings.

## 7C.3 · Follow the handle

The existing shoulder-bag action now lets the band pass over the heel of the hand as the thumb opens. The handle stays up while the case settles, then drops after the fingertips pass it. The same path runs in reverse on pickup. Keep the existing item, hand, support, action duration and editor tracks. No save migration is needed.

Compare a short loop, full tote and messenger with different arm lengths and hand scales. Check both sides, a floor and a high shelf. Inspect from in front of the shoulder as well as from the palm side. Contact can still occur as the hand threads a worn loop. See [the interaction guide](INTERACTIVE-CLOTHING.md) and [replay commands](STUDIO-SURFACE-AUDIT.md).

## 7C.2 · Save a look or a Character Card

In **Character Wizard → 5. Review & Start → Save a copy**, choose the file that fits your purpose.

- **Export appearance only** writes `studio-appearance.json` for Animation Lab. Open **Character → Appearance presets → Open preset JSON**, inspect the available fields and select **Apply selected**. A preset can include proportions, colours, finishes, public garment states, adjustments and extension properties explicitly permitted for sharing. Review those values before sending a file. A preset has no character name, pronouns, writing, portrait or game state.
- **Export Character Card (.json)** includes the character's name, age, game pronouns, look, wardrobe and starting choices such as background, traits, skills and money. Use **Preview card JSON** to inspect the exact portable file. Written notes, biography and quirks are optional. The portrait checkbox appears when you have a custom portrait. Both options start off. Load the result with **Import card**. A named card can identify your character even without a portrait.
- **Start life** and normal game saves keep the local profile. A card does not restore gender identity, custom pronoun display, private profile or health information. A local profile passed to the Wizard keeps its supplied values independently. An automatically filled pronoun display follows the game pronoun choice. A display you type yourself remains unchanged. Clear the display to use the default again.

**Review older exports before sharing.** Files created before this change may contain `player.identityAnatomy` and `player.startingConditions`. Import an older card locally, check the visible fields and create a fresh copy. This does not edit the old file. The card reader does not apply the extra private fields. Check names, written details, appearance, traits and images as well.

Use the normal game save to continue an existing life. The appearance file and Character Card remain different formats. A missing entry in an appearance preset leaves that setting alone. If a required appearance extension is missing, the Lab lists unavailable properties before applying the rest.

## 7C.1 · Checking the fit in motion

For a quick check in Animation Lab, dress a character in a tee, jeans and sneakers. Try a deep squat with short shins, then a reach with wide shoulders. Orbit to see the front of the ankle and the back of the sleeve. Pause at the start of the rise. Change **Outfit** fit controls, undo and reload the same look. The collar and sleeve use the same neutral binding across those edits.

The procedural cuts retain their original trim and layers. The changes affect how the skin and cloth bend. Older appearance presets and clips need no conversion. The developer checks in [Surface audit](STUDIO-SURFACE-AUDIT.md) can identify narrow or backwards faces even when a crossing check is clear.

## 7C · Feet, footwear and nail finishes

In Character Wizard, open **3. Face, Hair & Outfit**. In Body & Outfit Studio, look under **Hair, skin & accessories**. In Animation Lab, use **Character**. Try **Fingernails** and **Toenails** independently. **Natural** follows the skin tone and adds a lighter free edge. **Skin tone** omits the nail shading. **Clear** adds gloss. The remaining choices add pigment. These details are visible in the 3D renderer. Look at a bare foot or sandals to see the toes.

Use the existing appearance history to restore a previous choice. For Animation Lab history, open **Sequence**. Each finish is a discrete appearance value. By default the finish switches halfway between two keys. Select **Hold** to wait until the next key. An older look can omit both fields. Appearance exports may include either value. Neither field sets a trait, body type or pronoun.

Try a seated pose, deep squat and walk while changing the shoe style. The ankle and toe joints bend the shoe and the skin together. The fitted collar and the leg opening move with the calf. Cloth folds can remain near the shin or pelvis even where the crossing report is clear.

## 7B · Check a reach and grip

In Animation Lab, try **Relaxed**, **Open**, **Pinch** and **Fist** on each side. Switch to a walking loop and return to a static pose. Check the wrist and the space between the thumb and index finger from the palm side. With the same pose, change height, build, forearm length and hand size one at a time. Height and build now preserve the hand's local proportions. Hand size can still change independently. A legacy appearance with the same saved values may look different at the wrist.

In the existing shoulder-bag controls, lift a tote, pause in the held pose, then place it or return it to the shoulder. Watch the sleeve while the hand passes the shoulder. The wrist can turn without moving the point held in the palm. A longer upper arm can take the front of the handle. The hand opens before the arm retreats from a supported case.

The Studio profiler records the deep bend pass as **elbow contour**. Use the [motion checks](STUDIO-SURFACE-AUDIT.md) for frame-by-frame measurements and the [clothing guide](INTERACTIVE-CLOTHING.md) for an extension author’s view of the solve. The character and timeline formats are unchanged.

## 7A · Free arms and fitted layers

Choose a clothed adult in Animation Lab, turn to a front three-quarter view and compare rest, walking, a seat and a reach. Use a fitted short sleeve first, then a flared skirt. Watch both the inside elbow and the passing thumb. Let a one-handed grip take control and release it. The free arm should still swing.

The shared body controller evaluates a side-specific shoulder opening against fitted sleeves and ribs. It follows the clavicle through a swing and shares any extra lift between the collar and upper arm. It counter-rotates the forearm to limit the change at the wrist. For idle and walking targets the forearm aim includes the bend already in the bind pose. The palm guide uses the hand extremities and a moving lower-body envelope, including the actual cut of a flared panel. Braced arms and explicit reach targets have priority. Appearance, pronouns and identity select none of these rules.

Covered skin retains its contact field when its triangles are hidden. A fitted shirt or pair of trousers can now follow a local press, a slide and release. See [interactive clothing](INTERACTIVE-CLOTHING.md) for fit requirements and [surface audit](STUDIO-SURFACE-AUDIT.md) for repeatable measurements. Pose corrections and pressure are evaluated on the current rig. They add no timeline or save fields.

## 6Z.1 · Repeated body edits

A Studio view can pass a view-local object as `fitScope` in the optional procedural build options. The last fitted hairstyle can be reused only if the bangs, back, texture, head dimensions, origin and every skull sample still match. A new rig receives separate buffers and current materials. The template never retains the previous scene, material, identity or palette. Use one object per view and let it go with the view. Headless builds can omit the option.

The surface planner now retires the uploaded index and attributes before replacing them. A hook can still inspect the initial contact attribute during mount. After a rebuild, read current attributes from the mesh. Release extension-owned geometry and materials in the hook's cleanup. See [buffer comparison](STUDIO-SURFACE-AUDIT.md) for a repeatable check.

## 6Z · Follow a seated bend

In Animation Lab, choose a clothed adult, keep the floor visible and turn the camera to the side. Compare a seat, a deep squat and the return to standing. From the front, watch both knees travel ahead of the body. Repeat with short legs, a wider pelvis, shorts and a fitted trouser leg.

The rig uses the fitted skeleton, front depth of the hips and both knees in the source drawing. A lowered hand keeps part of the authored reach. Explicit hand targets still take precedence. Seated foot support assumes a shared level floor. A chair, a sloped floor and an individual support target still need their own contact constraints. Cloth and soft regions use local approximations. No changes to pose IDs, saves, presets or timeline tracks are required.

See [the bend and surface audit](STUDIO-SURFACE-AUDIT.md) for the separate developer checks. These use synthetic characters and write numeric records to standard output.

## 6Y.2 · Hands and carrying

The existing hand poses and curl, spread and prop diameter controls now drive fitted knuckles. Look at a palm in Animation Lab, change sides and play a transition between open, pinch and fist. The thumb takes a different path as the neighbouring fingers flex. The shape and timing of the arm still come from the current pose, timeline and IK owner. A supported external hand target retains priority over garment handling.

Shoulder-bag handling uses the same articulated chains as gestures. During lift the fingers start to close on the bridge. During carry the strap narrows and twists to fit between the fingers and palm. Inspect the shoulder during reach and the loop while lowering to a surface. Some intermediate hand-to-fabric penetration remains. The hand uses two driven links per digit and a local palm pad during bag handling. The grip is an approximation.

The [regional audit](./STUDIO-SURFACE-AUDIT.md) includes per-frame hand, wrist and strap checks. They use generated examples only. No new saved properties, preset fields or world events are required.

## 6Y · Clothing fit through a change of shape

The same high-detail renderer serves Character Wizard, Look Studio and Animation Lab. Compare a tee, tank and long-sleeved top at the low and middle contour settings. Drag in both directions, release and undo. The support at the shoulder should stay continuous and the fitted top should retain its shape on release. Repeat on a short trunk and with a fuller chest. Frame, contour and size are independent. The correction is derived from the fitted geometry with no change to saved values.

For a movement check, lean forward, sit and squat, then return to standing. Watch the transition into the lean as well as the held pose. The hips share the pitch while both legs compensate for the tilt. The counter-rotation is local to that loop. Authored upper-body rotations, hand targets and placement constraints keep their own controls. Check a turn, a stride and a deep bend with each shoe style, then remove and replace the pair.

The [surface audit](STUDIO-SURFACE-AUDIT.md) explains how to reproduce the numeric checks. The [clothing notes](INTERACTIVE-CLOTHING.md) describe the fit, grip and current limits.

## Phase 6X · Regional checks

Run `node --import tsx scripts/rig-surface-audit.mjs` on the deterministic clothed library. See [the regional audit](STUDIO-SURFACE-AUDIT.md) for coverage, measurement definitions and limits.

## Phase 6W.24 · Stance and arm swing

Compare Stand → Relaxed seat → Deep squat → Stand in Animation Lab. Use Side to follow the heels and Front to check the elbows. Compare Walk at heights 82% and 118%. Try narrow shoulders, long forearms, short upper arms and full arms together.

[Stance fitting](../apps/web/src/lib/rig3d/stance.ts) infers a supported stance from front-facing, separated ankles near a common low baseline. Each foot counter-rotates against the shin within the existing joint limits. The toes turn slightly toward the knee. The [body controller](../apps/web/src/lib/rig3d/body-animation.ts) corrects vertical drift after smoothing, using the actor's rest ankle height. Room strides, planted partners, supports and placement keep their existing solve. This estimate provides no horizontal foot lock or floor reaction force. A drawing alone cannot reliably distinguish a jump from a planted stance.

Walking and idle arm roll limits depend on the fitted bind angle and available shoulder space. The [proportion pass](../apps/web/src/lib/rig3d/bind-proportions.ts) tapers added width where two segments meet at the inner elbow. Run the stance, creator pose, arm clearance and pair support tests in apps/web/test.

## Phase 6W.23 · Arms and thigh support

[Arm projection](../apps/web/src/lib/rig3d/arm-projection.ts) recovers depth from short projected upper arms, inward elbows and raised wrists. Profile drawings still supply depth through their horizontal direction. The fitted shoulder, forearm and index finger inform the elbow spread. The pose library, saved offsets, controller clocks and hand target ownership stay unchanged.

Select Soft anime cel and Deep squat. Compare compact and full builds in Front and ¾. The fingers should remain apart in front of the torso. The [hip support guide](MODDING-BODY-ANATOMY.md) describes optional bind-space bands and support through neutral rotation.

## Phase 6W.22 · Motion through a bend

Use Animation Lab → Body & Poses. Check the side view while alternating between Stand, Relaxed seat and Deep squat. Compare a standard character with one using Height 82%, Leg length 84% and Thighs 115%.

[Leg bend regions](../apps/web/src/lib/rig3d/leg-bend.ts) optionally take fitted bind positions in metres. The procedural rig supplies its body positions. The helper checks the depth behind each knee on both sides of the joint, using the shallower of the two samples. A rear depth from 20 to 50 mm at neutral scale increases the response smoothly up to 0.85. The stronger of the fitted and proportion responses drives that knee. Registrations without fitted positions keep the previous proportion-only behavior. Standard adult proportions can now allocate two low-priority knee targets. They have zero influence at rest. The four-target ceiling and 60 mm knee displacement cap remain.

[Body port](../apps/web/src/lib/rig3d/body-ports.ts) definitions can set the primary `hipSupportMm` with the same volume metadata as the additional footprints. Its `core` sets the full-strength radius fraction and defaults to 0.5. The optional `hipSpreadHold` in [hip support](../apps/web/src/lib/rig3d/hip-support.ts) can retain a fraction from 0 to 1 of the local influence as the thigh rotates outward. Normal release starts at 0.12 radians. The retained portion starts releasing at 0.23 radians. Both reach zero at 0.38 radians. Overlaps use the maximum contribution. Extra inward support stays tied to inward motion. Omit this option for the original response.

Run `node_modules/.bin/vitest run apps/web/test/hip-support.test.ts` for independent joint activation, skin sampling, overlapping zones, spring blending, cache behavior, repaint and release.

## Phase 6W.21 · Fitted motion

In Animation Lab set Height to 82%, Leg length to 84% and Thighs to 115%. Select Soft anime cel, choose Full and Side and compare Relaxed seat, Deep squat and Stand. Repeat with default height and length and Thighs at 134%.

The procedural rig ranks candidates for `pelvisInferior` in normalized bind space. A lowest-point search could select a lower inner-thigh vertex, pulling the attachment and its support down toward the knee. The fitted target is 124 mm below the hip and 6 mm forward at neutral scale. The anchor retains a central X coordinate and samples the fitted surface for Y and Z. Existing region hooks continue to resolve it by name.

The [leg corrective](../apps/web/src/lib/rig3d/leg-bend.ts) now uses 85% of the available rear depth before the 60 mm limit and spatial taper. It keeps the same pose signals, four-target budget and zero response at rest. Test it with `node_modules/.bin/vitest run apps/web/test/hip-support.test.ts`. For comparative geometry checks, sample around both a fitted attachment and an independent point on the bind skeleton so moving a landmark cannot conceal a fold.

## Phase 6W.20 · Adaptive leg motion

In Animation Lab → Character set Height to 82%, Leg length to 84% and Thighs to 115%. In Body & Poses switch between Relaxed seat, Deep squat and Stand. Inspect the side view. Rest proportions, joint targets and authored poses remain independent.

[Leg bend regions](../apps/web/src/lib/rig3d/leg-bend.ts) use the fitted thigh width relative to upper leg length for knees and hip or thigh width relative to height for hips. Neutral ratios add no morphs. Each side uses its own flexion in radians. Optional `kneeFlexL` and `kneeFlexR` join the existing hip signals in [surface regions](../apps/web/src/lib/rig3d/surface-regions.ts). A smooth ramp from 0.5 to 1.2 radians drives bounded depth compression. The four low-priority targets share the existing corrective budget. Crowded rigs can suppress them. This approximation reduces some folds and does not solve general self-collision.

The procedural rig compares rear attachment candidates in height- and build-normalized coordinates and returns the real fitted vertex. A [port definition](../apps/web/src/lib/rig3d/body-ports.ts) may offer `fallbackSkirtRadiusMm` of at least 3 mm and strictly below its preferred border radius. A rejected boundary can retry once before any triangles change. Both attempts use the same topology rules and rim dimensions. Blending follows the selected reserve. Omitting the option preserves single-attempt behavior.

Run `node_modules/.bin/vitest run apps/web/test/hip-support.test.ts` for landmark stability, joint isolation, displacement limits and return to rest.

## Phase 6W.19 · Hip motion and planted shadows

In Animation Lab choose Body & Poses, then Relaxed seat or Deep squat. Use the Full camera and compare the side and three-quarter views. The procedural rig supplies an optional `getPosedSoleY()` for the single-figure static stage. It measures the lowest world-space vertex in the foot band, including visible fitted shoes. The shadow stays below this plane. Socket positions, authored foot placement and the paired reference floor are unchanged. Custom rigs without this query keep the socket estimate.

A [surface port](../apps/web/src/lib/rig3d/body-ports.ts) that sets `hipSupportMm` can add `hipFrontSupportMm` and `hipInwardSupportMm`. Each additional volume has positive model-axis radii x, y, z in millimetres. Optional offsetY and offsetZ shift the centre in millimetres. A slope of 0.4 shifts the centre line up 4 mm for every 10 mm forward. The optional core is the fraction of a radius at full strength, from zero up to but excluding one. The default is 0.5. Overlapping regions use the strongest weight. The inward extension fades as the leg opens.

Set `hipSpringShare` between 0 and 1 to include a fraction of the weight on springs parented to that thigh. The default is zero. The [support helper](../apps/web/src/lib/rig3d/hip-support.ts) resolves owners when the weights are painted. It blends from the original paint each frame and restores the weights on release. The spring simulation keeps running. These are optional definition fields with no new saved state. See the [paint tests](../apps/web/test/hip-support.test.ts) and [stage tests](../apps/web/test/stage-preview.test.ts).

## Phase 6W.18 · Adaptive supports

Open Animation Lab → Pair → Start preview. Choose Supported lean, rotate to the side and enable Show support guides. The readout reports the hand rest and step heights above the common floor and the larger of the two wrist distances to their targets. Changing the lift can raise a step while keeping the same hand rest relative to the body. The guide rings separately estimate the lowest joints. A step can make the ring heights intentionally different.

Try the same setup with Partner set to Match A. In Character search for Height, Torso length, Upper arm length and Forearm length. Try 118%, 116%, 85% and 85%, respectively. Start a fresh pair and compare the support height with the default. Switch support off to inspect the authored pose. Previously exported placement files work unchanged.

The [support helper](../apps/web/src/lib/rig3d/brace.ts) intersects each fitted arm's reach sphere with a vertical wrist line. The more restrictive side sets the height. The result stays fixed for that stance. The solver places the hands in clavicle coordinates after rib and shoulder motion, respecting the breathing scale. Individual hand targets take precedence. A step takes up excess leg reach distance without changing the raised actor's placement.

For custom 3D rigs, getSolePlane returns the rest sole Y in metres relative to the actor. The procedural rig reads the fitted shoe mesh bounds or uses zero for bare feet. getBraceFit may supply top relative to the actor root and step above the floor, both in metres. The preview falls back to the default hand rest and estimated ankle pad on rigs without these hooks. Neither value is a saved character trait. See the [pair support tests](../apps/web/test/pair-support.test.ts) for both roles and footwear combinations.

The low push-up now transfers weight after the torso unfolds. Explicit hand targets are solved after this motion. The floor still uses toe pads. The brace and step are preview helpers. Finger pressure, load balance and furniture collision are outside this solver.

## Phase 6W.17 · Shared supports and release

In Animation Lab open Pair, start a preview and choose **Supported lean**. Rotate to the side. Switch **Support raised poses** off and on to compare the original motion. **Stand** paired with **All fours** raised 150–550 mm uses a common floor, hand rest and an optional foot step. Swapping the roles and negating the lift reverses the setup. The support is a preview prop, with no collision or game state of its own.

The [pair preview](../apps/web/src/lib/rig3d/pair-preview.ts) takes an optional brace switch, enabled by default. The [support geometry](../apps/web/src/lib/rig3d/brace.ts) uses the raised root and its heading. Foot and palm targets are applied after filtering. An explicit hand target has priority. The existing solver keeps bone lengths fixed. Shorter legs can use a step instead of moving the aligned hips. A custom skeleton may still miss the pad. The fitted support is a separate option from the joint guide rings.

For a short release study set Depth offset to 455 mm, enable both permissions and select **Release contact**. Revocation clears the action immediately. Within 900 mm of horizontal spacing the preview eases apart to 900 mm over 0.96 seconds. The raised support stays put while the standing actor steps back. For other pair poses the view separates the roots without a foot solve. A paused release moves directly to the end. **Return to placement** restores editing marks without restoring any revoked permission. Editing marks also exits separation. Cue playback and a pending placement drag retain control of their own placement.

The portable [sampleSeparation](../apps/web/src/lib/studio/pair.ts) sampler uses the same step timing as garment handling. Frame samples, prop geometry, contact permissions and temporary offsets stay out of history, saved games and placement exports. Version 1 and 2 files still use existing fields. The separate low push-up uses the lower toe pad for its wrist plane. Run the pair-support, pair-preview and pair-performance suites when changing these paths.

## Phase 6W.9 · Pair action controls

A [pair action](../apps/web/src/lib/rig3d/mod-hooks.ts) may supply a `controls` array. Each item has a unique local `id`, a `label`, optional `help` and a kind. A `range` requires integer `min`, `max` and `initial` values with an optional `unit`. A `trigger` is a button. Return an `adjust(id, value?)` handler from `connect`. Initialize the link with the specified defaults. Return a local status string after applying a change, or null to reject it. Range controls get slider, number entry and reset. Trigger calls omit the value.

Example members for an existing action and its connection are shown below.

```ts
const controls = [
  { id: 'weight', kind: 'range', label: 'Blend', min: 0, max: 100, initial: 50, unit: '%' },
  { id: 'clear', kind: 'trigger', label: 'Clear trail' },
] as const;

// Inside connect, alongside step, correction and dispose.
let weight = 0.5;
function adjust(id: string, value?: number) {
  if (id === 'weight' && value !== undefined) {
    weight = value / 100;
    return 'Blend updated';
  }
  if (id === 'clear') {
    clearTrail();
    return 'Trail cleared';
  }
  return null;
}
```

The [preview](../apps/web/src/lib/rig3d/pair-preview.ts) validates ranges and checks both actors and the active link on every call. Keep the extension's own eligibility checks for direct host calls. Use action controls for transient effects. They are excluded from saves, history and cue files. Changes to actual placement still go through the undoable alignment command. Selection changes, interruption and withdrawal close the connection. Existing providers with no controls keep the original interface.

## Phase 6W.7 · Support, reach and frame timing

In **Animation Lab → Pair**, start a preview. With **Show support guides** enabled, pause on a settled pose. **Match support height** writes one undoable change to `pair.y`. Capture the placement to retain the height in a cue. The rings estimate the lowest joint pads from bone lengths on each side. Clothing, furniture and actual skin contact can differ. For handshake and high-five, **Fit gestures to arm reach** adjusts the shared goal for both right wrists. If the two arms cannot meet, the panel reports the remaining gap. Reduce spacing or lift and check again.

[Pair preview](../apps/web/src/lib/rig3d/pair-preview.ts) accepts optional `supportGuides` and `fitReach`. [Pose support](../apps/web/src/lib/rig3d/pose-support.ts) computes both estimates in world coordinates. Neither changes the source rig. The toggles and **Show frame timing** are local diagnostics. Only authored placement is serialized. FPS and the 95th percentile measure active animation frame intervals, including browser scheduling. Allow several seconds after a transition. A steady 60 Hz display has about 16.7 ms per frame. Use `?studioProfile#animation-lab` for separate rig and renderer measurements.

Attachment hooks can call `ctx.updateDynamicNormals?.(geometry)` after writing dynamic vertex positions. If the callback is absent, call `geometry.computeVertexNormals()` instead. The [helper](../apps/web/src/lib/rig3d/dynamic-normals.ts) updates packed indexed Float32 grids in triangle order, falling back to Three.js for other layouts. The private [nearest skin index](../apps/web/src/lib/rig3d/skin-nearest.ts) is scoped to a captured rest surface. Rebuild or recapture that surface when rest positions change. Never reuse an index for a different rig.

## Phase 6W.6 · Pair choreography and mod actions

In **Animation Lab → Pair**, start a preview and open **Pair sequence**. Set the cue length and capture the current placement. Change layout or motion, capture another cue and press **Play cues**. The duration belongs to the departure pose. Positions ease between marks and turns take the short path. Motions switch at the boundary. The final cue holds. End playback to restore the authored placement and release contact. Pause retains the sample. Leaving the Lab or switching tabs discards the sequence, so export before leaving.

The [portable module](../apps/web/src/lib/studio/pair.ts) exports `readCues`, `writeCues`, `sampleCues` and `cueLimit`. Files use `format = lifesim.pair.sequence`, version 1 and one to 32 cues. Each has an integer `durationMs` from 250 to 30000 and a complete version 2 `placement` object. Version 2 adds `pair.y` (B relative to A, ±1500 mm) and whole millimetres on all axes. Single placements on the older horizontal grid with no lift still export as v1. Legacy imports reset lift to zero. Seventeen motion IDs are available. Older players may lack newer motions. Unknown fields, including permissions, fail validation. No scene, contact or profile information is added to gameplay saves.

```ts
import { createPairDocument, readCues, writeCues, sampleCues } from './pair';
const doc = createPairDocument();
const a = { placement: doc.current, durationMs: 1800 };
doc.setMany({ 'pair.y': 15, 'pair.motionB': 'kneeling' });
const b = { placement: doc.current, durationMs: 800 };
const file = writeCues([a, b]);
const preview = sampleCues(readCues(file), 900);
doc.dispose();
```

[PairSession](../apps/web/src/lib/studio/pair-session.svelte.ts) stores cue changes through Studio history. Samples never write to history. A paused preview redraws when settings change. **Plant feet** uses two-leg IK during idle and talking, resetting the anchor on turns and after 8 cm of travel. The wrist reading is the larger residual to the two requested right-hand targets. Between clear poses, the [clearance module](../apps/web/src/lib/rig3d/body-clearance.ts) bounds how closely linearly moving capsules can approach, subdividing uncertain intervals. A possible crossing suspends collider submission for that step and interrupts a linked action. The warning remains until dismissed. Curved paths, fingers, environmental supports, garments and individual triangles need separate checks.

### Add a pair action

Load the [rehearsal example](../examples/body-mods/pair-distance.js) through the same trusted script mechanism as other body mods. Start a fresh preview, enable both actors, select **Rehearse 90 cm apart** and press **Align anchors**. Undo the placement. Unregister with `api.unregisterRig3DAttachmentHook('example.spacing')`. Registration changes close the active preview.

Implement `pairActions(a, b)` on a [rig attachment hook](../apps/web/src/lib/rig3d/mod-hooks.ts). The inputs are the two mounted roots. Return only compatible choices. Each needs a local id, label and `connect(allowed)`. The Lab prefixes ids with the hook id. A choice can offer a `placement` patch for explicit application through the document. Never grant permission from a preset or mod. Decline with null if either root fails `allowed(root)`. Recheck both throughout use. Return a controller with these methods.

- `step(dtSeconds)` samples the posed pair and returns brief plain text. Paused edits can have zero elapsed time.
- Optional `correction()` returns a world-space vector in metres to add to B relative to A, or null. The Lab rounds to the document grid and validates all axes together. It preserves the horizontal midpoint. The user chooses whether to apply the suggestion.
- `dispose()` releases both roots and only resources owned by this action. Make cleanup idempotent.

The default preview always dresses both actors. A separately confirmed, eligible edition can also stage two independent adult figures in the cel style. The Lab keeps A in memory while B is edited. Forgetting A or changing access or registered hooks clears the capture. Both permissions and explicit action selection are required. A release, window blur, successful import or sequence end clears authorization. Only trusted code should be installed. These hooks run in the host process.


## Phase 6W.5 · Clearance during playback

In **Animation Lab → Pair**, enter a close placement, then select **Allow A**, **Allow B** and **Keep bodies apart**. The two checkboxes still authorize the collision group independently. The third box enables a preview-only spacing adjustment. It starts off, including after importing placement JSON. **Release** clears all three and restores the authored offsets. A paused preview also updates when you edit a control. The document, undo stack, timeline and exported file never include the correction.

The [pair adapter](../apps/web/src/lib/rig3d/pair-preview.ts) samples the posed joints once per actor. Clearance, highlights and colliders share those samples. For each pose it removes the previous temporary shift, checks all 144 pairs of body capsules and adds enough distance along the authored horizontal axis for a 2 mm margin. Coincident roots use the positive X axis. A and B move equally in opposite directions. Their hand targets follow the same shifts, so gestures can separate. The adapter releases excess spacing at up to 250 mm per simulation second. A new manual placement or gesture recalculates from the new input.

Each translated capsule pair intersects over one interval. The [solver](../apps/web/src/lib/rig3d/body-clearance.ts) searches for the outer endpoint of each blocking interval and checks the full set again in case another segment now blocks the pose. It limits the added separation to two metres. Missing or invalid geometry or an unresolved fit suspends collider submission. Inspect the returned `unresolved`, `extraMm` and `reading`. The counter `frame` advances when pose or overlay data changes. The spacing adjustment operates at discrete poses. The later crossing check diagnoses movement between them.

**Native resolution in motion** is optional. It renders playback at the display density within the existing cap, then restores the usual supersampling on pause. At high display densities the setting may have no effect. The default stays unchanged. A stationary paused pair reuses the displayed frame. Orbiting, zooming, resizing and editing redraw it. Use `?studioProfile#animation-lab` and `window.__studioProfile.report()` for rig update, clearance and collider, and render submission times. GPU execution can continue after submission.

Run `node_modules/.bin/vitest run apps/web/test/pair-preview.test.ts` for interval, axis, movement, withdrawal, import and playback checks.

## Phase 6W.4 · Pair preview

Open Animation Lab, choose **Pair**, pick a partner and press **Start preview**. A uses the Lab adult's proportions and appearance. B uses Rowan, Alex or a copy of A. Both rigs wear the same clothing styles with different shirt colors. A starts on the left when viewed from the front. A negative sideways offset swaps sides. Positive depth brings B toward the initial camera. Rotations are independent around the vertical axis.

**Face to face** sets the turns and a separation of 720 mm. Allow A and B independently to enable the body collision group and optional right-hand targets. **Release** clears both permissions. Pausing freezes the preview clock and keeps the current settings available for inspection. Window blur or a hidden document pauses playback, revokes both permissions and cancels a pending edit. Stop, switch tabs or press Escape to restore the solo view. During a pending slider edit Escape first cancels that edit. A new session starts with both permissions off.

The [placement document](../apps/web/src/lib/studio/pair.ts) has a dedicated registry and 80-entry Studio history. The [panel](../apps/web/src/components/PairPanel.svelte) uses the existing command, transaction and undo paths. Numeric fields commit on change. Layouts and imports use one atomic patch. The active session receives Studio undo shortcuts, with native text and numeric editing preserved. The ordinary appearance document, simulation events, saves, presets and timeline formats stay independent.

```ts
import { createPairDocument, pairLayouts, writePair, loadPair } from './pair';
const scene = createPairDocument();
scene.setMany(pairLayouts[2]!.values, 'Face to face');
const text = writePair(scene);
scene.undo();
loadPair(scene, text);
scene.dispose();
```

Placement version 1 requires exactly `version` and `placement`, with the six registered keys. Use `pair.x` (±1800 mm) and `pair.z` (±1500 mm) in 10 mm steps. Use whole degrees from −180 to 180 for `pair.turnA` and `pair.turnB`. Choose `pair.motionA` and `pair.motionB` from `pairMotions`. The importer rejects unknown fields, out-of-range values, unsupported motion IDs and text over 4096 characters. A successful panel import releases contact. Undo never grants permission. Character data, partner selection, clock, hand targets and permissions remain outside the file.

The [renderer adapter](../apps/web/src/lib/rig3d/pair-preview.ts) owns two temporary procedural rigs, one collision group and two reusable capsule meshes. Supply a factory that returns an independent rig on each call. Call `step(input, dtSeconds)` once each frame. Supply the document's immutable current values and separate transport, overlay and permission state. Both rigs receive the same delta and elapsed time. Paused placement edits re-evaluate the pose. Clearance is computed on the current joints. Enabled collider shapes are queued for the following simulation step. The reusable pair solver accepts an optional `wristInsetM` per actor, default zero. The Lab uses 30 mm to separate opposite wrists. Call `dispose()` on exit.

A negative reading means the two closest body capsules overlap. Mint indicates separation and amber indicates overlap. These approximations exclude finger geometry and clothing. Hand poses may miss or intersect, especially at unusual angles or scales. The preview does not resolve whole-body penetration or store an animation sequence. It requires the built-in 3D rig. Test changes with `node_modules/.bin/vitest run apps/web/test/pair-preview.test.ts` and check solo playback and camera restoration in Firefox.

## Phase 6W.3 · Body clearance and attachment recovery

Call `measureBodyClearance(a.getJointWorldPositions(), b.getJointWorldPositions())` from the rig3d exports after posing both actors. The [inspector](../apps/web/src/lib/rig3d/body-clearance.ts) uses the same twelve capsules as `createBodyCollisionGroup`. The group now covers the trunk between the hip and shoulder midpoints as well as the original limbs, shoulders, hips and head. The query is independent of group membership. It does not move the actors or register scene colliders.

- The closest pair is `first` and `second`, in argument order. `gapMm` is the signed surface distance. A negative value indicates overlap. `overlaps` counts all intersecting pairs.
- Incomplete, degenerate or nonfinite skeleton data yields `null`. Treat that as unknown. These are coarse bone-based volumes. Small parts, garments, attachments and motion between samples can pass through the gaps.
- Attachment contexts expose optional `bodyPose()` and `bodyClearance(otherPose)` for the same calculation. Use a current world-space snapshot from the other participant. Avoid retaining poses in saved state.

### Soft attachments

Use `contactRoots` on a skin attachment when different parts of the mesh follow different points of the weld. Each vertex's entry indexes the list `rootRows[0]`. Missing or invalid entries follow the centroid. For a tube with a root ring of 17 vertices and 17 columns per row, use `Uint32Array.from({ length: vertexCount }, (_, i) => i % 17)`. The root itself always follows its weld. Set `compressionMm` to a small positive width up to 5 mm to smooth compression at a solid. The default is zero. Corrected normals still pass through `finalizeNormals`.

A live solid constrains each vertex relative to the deepest welded root in bind space. A released solid's influence fades with the skin envelope. The rig restores the snapped buffers when the effect ends. Multiple colliders are evaluated sequentially. A later correction can affect clearance against an earlier volume. Run the rig proportions and skin appendage tests after changing this logic.

## Phase 6W.2 · Shading across attachment seams

A skinned attachment may provide `finalizeNormals(geometry)` in its [registration spec](../apps/web/src/lib/rig3d/skin-appendages.ts). The host runs the synchronous function after rebuilding vertex normals and applying root corrections, before storing the snapped baseline. It runs again when a contact clamp requires fresh normals. Rigid movement uses the corrected baseline. Returning to rest restores it.

For example, a tube can keep different texture coordinates at coincident vertices while sharing their shading direction.

```ts
const direction = new THREE.Vector3();
const other = new THREE.Vector3();
function finalizeNormals(geometry: THREE.BufferGeometry) {
  const n = geometry.getAttribute('normal');
  for (const [a, b] of seamPairs) {
    direction.fromBufferAttribute(n, a).add(other.fromBufferAttribute(n, b));
    if (direction.lengthSq() < 1e-12) continue;
    direction.normalize();
    n.setXYZ(a, direction.x, direction.y, direction.z);
    n.setXYZ(b, direction.x, direction.y, direction.z);
  }
}
```

Supply pairs from your own topology. Leave intentional hard edges and open sheets separate. Modify only the existing normal attribute. The host handles upload. This optional hook does not run on every frame, change the simulation or alter save data. Run the neutral fixture in `apps/web/test/skin-appendages.test.ts` when changing weld order.

## Phase 6W.1 · Animated scene objects

Open **Animation Lab → Orifices → Scene objects and grip**. Pick a profile and add it to a controller. Under **Motion and angle**, choose Still, In and out, or Twist. Set speed in cycles per second, travel in mm or degrees, and roll, pitch and yaw. Hold maintains depth. Choose Free or Grip to resume axial motion. Export and apply use version 1 scene JSON. Release ends the preview and restores the previous inputs. Keep scene data separate from appearance presets.

An attachment can supply `sceneShapes` as plain [shape specifications](../apps/web/src/lib/rig3d/object-profiles.ts). These templates are available through `rig.getSceneShapes()` on the mounted rig. Choosing one embeds a normalized copy in the scene. The scene owns the temporary profile and mesh. Use namespaced IDs. The first valid template for an ID wins. Restrictive templates also require the appropriate active edition and wear mode.

```ts
const sceneShapes = [{
  id: 'example.soft-oval',
  label: 'Soft oval',
  lengthMm: 85,
  stations: [{ sMm: 0, a: 5, b: 4 }, { sMm: 50, a: 9, b: 6 }],
  twistDeg: 35,
  rigidity: 0.7,
}];
// Return { sceneShapes, dispose } from the existing attachment mount.
```

After applying a [scene](../apps/web/src/lib/rig3d/port-scenes.ts), call `updatePortSceneObject(rig, portId, index, item)` with the complete current object to edit depth, grip, motion or angles. It updates the current contact, keeping mesh identity and solver history. The index is zero-based in the original port object list. Reapply the scene to change the profile or object list. Check the boolean result. Missing indices, nonfinite depth or a released scene will fail. Roll turns each section around its local center. Tilt is attenuated with depth and disabled in parallel lanes.

A sampled code profile can set `dynamic: true` to recompute its insertion limit each solve. Shape functions must be finite, bounded and deterministic. Mesh owners still update their own geometry. A mounted attachment can request `ctx.getContactPort?.(id)` for a previously registered port. Use a unique contact channel on the binding, read the socket in world space and attach transient feedback with `observeSurface?.({ coating01, solved })`. The strongest coating contribution applies before the solve. The solved callback receives the controller metrics for this tick. Treat these as read-only and copy any data you retain. A throwing observer is detached. Release the subscription and clear the owned channel at teardown. No runtime callback is saved.

## Phase 6W · Holding a garment

In **Animation Lab → Character → Clothing**, choose a flexible layer, then **Grab**. Set **Pull** above zero before changing **Lift** and **Slide**. The last two adjust the direction of the pull. Choose a hand on pieces with a grip anchor. **Release** lets the material settle. **Escape** restores the starting patch immediately. Direct dragging and the timed **Tug** share the same surface deformation.

A hold belongs to one preview. It does not change inventory, the undo stack, appearance keys or exports. Use **Take off** to make a wardrobe edit. See [interactive clothing](INTERACTIVE-CLOTHING.md) for the adapter contract.

A surface controller can supply an optional, normalized `coating01()` on its mount configuration. Each enabled solve reads it once. A temporary coating fills a fraction of the remaining dry area, so material and contact use the same value. Missing or nonfinite contributions count as zero. Authored state stays unchanged. The provider owns lifetimes, eligibility and cleanup.

## Phase 6V · Measuring garment motion in Firefox

Open the local game with `?studioFPS`, choose **Room garments** and start **Place in 3D**. The [viewer](../apps/web/src/components/GarmentViewer.svelte) displays the average active animation rate and drawing buffer dimensions. The [meter](../apps/web/src/lib/rig3d/garment-frame.ts) resets for each leg, skips initialization and excludes time waiting for a decision. It measures rendered callbacks. The display compositor can present fewer frames. The option writes nothing to the game, save or network.

Use `?studioFPS&studioProfile` for the existing local profiler. Compare **garment render submission** with **strap contact**. Submission measures CPU time in the draw call, including any synchronous driver stalls. It cannot measure all asynchronous driver, GPU or presentation costs. For reproducible comparisons record browser version, renderer, viewport, backing size, animation leg and frame count. Keep the tab visible. Compare a desktop session with a software display separately.

The [shared garment stage](../apps/web/src/lib/rig3d/garment-stage.ts) requests a single-sampled WebGL buffer at twice the CSS dimensions and lets the browser filter the result for display. This avoids an expensive multisample path observed on software Firefox. A 510 × 301 view draws 1020 × 602 pixels. At high display densities the ratio of backing pixels to physical pixels is smaller. Edge coverage can differ from multisampling. The editor views share the existing Studio pixel budget and restore detail after interaction. Mesh density, pose updates and contact checks stay independent of these choices.

## Phase 6U · Finger contact

Version 1 shoulder bag profiles now use a grip fitted to the moving loop. The [compact example](../examples/body-mods/compact.js) uses the left hand and [Orchard](../examples/body-mods/orchard.js) uses the right. Registration, disposal and the portable action clock are unchanged. The [rig adapter](../apps/web/src/lib/rig3d/procedural-anime-rig.ts) applies finger articulation after the strap pass. The `band grip` diagnostic reports this additional CPU cost separately from `strap contact`. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the contact model, limits and test workflow.

## Phase 6T · Shoulder bag grip

The [compact example](../examples/body-mods/compact.js) uses the existing version 1 shoulder bag profile. Register a hand, cut, colours, dimensions and duration through `api.studio.registerHandlingProfile`. Keep the returned disposer when installing at runtime. No pose callback or per-character calibration is required. The fitted rig supplies arm and palm lengths. [Interactive clothing](INTERACTIVE-CLOTHING.md) describes how to preview the example, inspect the grip and test unusual proportions. The action sampler, garment serial and inventory events are unchanged.

## Phase 6S · Arm guidance and loop length

Shoulder bag profiles automatically participate in a bounded arm adjustment while worn and a length constraint while responding to clothing. The [guide](../apps/web/src/lib/rig3d/bag-arm-guide.ts) yields to external hand targets and explicit static poses. The host keeps motion transient. Providers retain their existing profile registration and disposer. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the solver order, limits and regression cases. For profiling, the existing `strap contact` counter covers the mesh solve. It excludes arm guidance and drawing.

## Phase 6R · Strap contact

Shoulder bag profiles now respond to the posed top and its visible lining. The [renderer adapter](../apps/web/src/lib/rig3d/shoulder-bag.ts) applies the same contact pass for an equipped copy and the removal preview. Existing providers get the behavior automatically. For profiling, open a build with `?studioProfile` before the URL fragment and read `window.__studioProfile.report()['strap contact']` after the preview. The counter includes CPU time for fit and buffer edits. GPU uploads and drawing have separate counters. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for scope and testing.

## Phase 6Q · One-handed bag profiles

The shared `studio.registerHandlingProfile` API accepts the `shoulder-bag` family. A profile chooses the carrying hand, shoulder side, cut, dimensions, timing and colors. The engine indexes tagged gear separately from wardrobe slots. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the Style 0.1.4 migration, capacity rules and [Orchard example](../examples/body-mods/orchard.js). The portable sampler `sampleShoulderBag(progress, reverse)` uses the same worn, held and resting endpoints as headwear.

## Phase 6P · Wearable accessories

Use `studio.registerHandlingProfile(definition)` to install a data-only accessory profile and `studio.handlingProfile(item)` to inspect its effective values. Keep the disposer for unloading the provider. The first family is headwear. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the field ranges, handling lifecycle and [Harbour source](../examples/body-mods/harbour.js). Gameplay retains ownership and the existing serial. The shared placement clock now drives both headwear and outerwear without changing timeline or save formats.

## Phase 6O · Alternate routes and visibility

The [room preview](../apps/web/src/components/GarmentPlacement.svelte) can explain a blocked destination and choose an open detour. The [journey renderer](../apps/web/src/lib/rig3d/garment-interior.ts) filters off-camera room parts while keeping the complete obstacle set for clearance checks. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the route inspection API and search bounds. Save, replay and timeline formats are unchanged.

## Phase 6N · Moving a garment between rooms

A [journey](../apps/web/src/lib/garment-journey.ts) connects projected rooms through aligned doorway stances. The preview retains the original rig and held garment. A single gameplay action changes the active room and moves the selected copy at confirmation. The shared editor history and timeline stay separate. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the door tags, action key, fallback and replay contracts.

## Phase 6M · Foot placement and carry clearance

[Room strides](../apps/web/src/lib/garment-stride.ts) keep the moving root and the two supporting feet in the same time sample. The [route planner](../apps/web/src/lib/garment-route.ts) exposes room-local stance planning separately from selecting a garment. The 3D adapter checks the held mesh and wrists during movement. None of these temporary values enter history, timelines, saves or replay. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the sampling contract and limitations.

## Phase 6L · Carry between surfaces

The room viewer can continue a pickup to another support while retaining the live rig and garment. The [route planner](../apps/web/src/lib/garment-route.ts) accepts a projected room and two stable surface IDs. It returns a sampled path or `undefined` if the target is occupied, missing or unreachable. The empty ID denotes floor. Only the final move uses a gameplay action. A provider can opt a placeable furniture definition into the same workflow using `garmentHeight`. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the furniture and replay contracts.

## Phase 6K · Shared 3D room and garment interaction

The [room overview](../apps/web/src/components/GarmentInterior.svelte) and [handling viewer](../apps/web/src/lib/rig3d/garment-placement.ts) use the same [room coordinates](../apps/web/src/lib/garment-space.ts). The layout remains separate from the Three.js adapter. No world transforms or rig state enter Studio documents, undo, playback or saves. The room workflow supports the existing marked spots, copy selectors and motion providers. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for the room contract, accessibility and fallback behavior.

## Phase 6J · Room garment selector

The [room dialog](../apps/web/src/components/GarmentRoom.svelte) and Profile use the same per-copy actions. Its [display coordinates](../apps/web/src/lib/garment-room.ts) are transient. Gameplay owns the room, surface, serial, saved look and equipment. Existing style 0.1.3 saves load directly. Mark spots as described in [Interactive clothing](INTERACTIVE-CLOTHING.md) to extend the map. The [viewer clock](../apps/web/src/lib/rig3d/garment-frame.ts) separates simulation updates from paint for placement and gifts. Native modal dialogs take priority over gameplay shortcuts.

## Phase 6I · Room placement and dressing

[Individual garments](../apps/web/src/components/GarmentPieces.svelte) now supports a reversible [placement preview](../apps/web/src/components/GarmentPlacement.svelte) of an owned copy. Both handoffs and placement use the same clothed stage. A native dialog owns focus, the render loop, cancellation, resize and resource disposal. Waiting for a decision suspends rendering. No preview frame enters Studio history. Gameplay commits through a live action on explicit confirmation.

The Studio floor pose remains local to the editing session. The optional home floor shortcut only resolves a confirmed floor copy. Named surfaces belong to gameplay. See [Interactive clothing](INTERACTIVE-CLOTHING.md) for custom spots, migration and selection by serial.

## Phase 6H · Refresh controls without losing independent edits

The [session](../apps/web/src/lib/studio/session.svelte.ts) stops active gestures and playback before replacing the definitions. For custom hosts, cancel the draft first, project the current committed source and original source into the new definitions, then call `doc = doc.rebind(registry, current, original)`. Subscribe to the returned [document](../apps/web/src/lib/studio/document.ts) and discard the retired instance. Keep the original baseline independent of edits.

Undo and redo are checked separately from the visible state outwards. Each patch must start at the expected value. Fields and dependencies must still exist with matching owners, versions and types. Both ends must pass load validation. If one part fails, the entire command and older overlapping changes in that direction are excluded. Independent commands, byte totals and available selections, favorites and recent fields survive. Opaque state setters such as timeline operations carry over only across compatible additive registry replacements. Editing a registry in place cancels previews and filters history conservatively, including dropping opaque setters. Version definitions whenever semantics change.

See [interactive clothing](INTERACTIVE-CLOTHING.md) for sleeve and grip metadata, cancellation and the gameplay boundary for two-character gifts. Studio undo never rolls back a completed gift.

## Phase 6G · Registered outerwear and saved copies

Use `api.studio.registerOuterwearPath` for a validated garment motion profile. Its disposer removes the installation. `api.studio.outerwearPathsOf()` returns the available profiles. The host applies them through the shared top style property. [Interactive clothing](INTERACTIVE-CLOTHING.md) documents the ranges, examples and limits.

For a carried copy, use the bundle's `planPieceLook(game, serial, look)` to stage a look or pass null to clear one. After confirmation, call `applyPieceLook(game, plan)` in the same game mutation. An error string indicates refusal. Refresh the plan if stock, the game or the available profiles changed. The [Look Studio chooser](../apps/web/src/components/PieceLooks.svelte) demonstrates grouped preview, withdrawal of pending changes and missing-provider handling.

## Phase 6F · Coats and individual belongings

Use **Clothing → Layers → Try coat** to try the second reversible outerwear path. The [interactive clothing guide](INTERACTIVE-CLOTHING.md) describes the shared sampler, individual garment selection, room placement and permanent gift confirmation. The [example appearance](../examples/body-mods/coat.studio.json) is safe to import without any inventory. Ownership stays in gameplay events. The only bridge from a preview is a separate, opt-in proposal when saving a look.

## Phase 6E · Dressing

Use **Clothing → Wear jacket → Take off** in a casual 3D preview. A held jacket waits for **Stow jacket**, **Place down** or **Put back**. Escape cancels. Only a completed layer change enters history. The original opening and cuffs return when the jacket goes back on. Choose **Instant** to skip motion.

See [interactive clothing](INTERACTIVE-CLOTHING.md) for the portable path sampler, motion adapter, opt-in Look Studio inventory proposal and current limitations. No inventory change is part of a Studio preset, imported key or undo entry.

## Phase 6D · Fabric motion

The shared preview offers **Clothing → Fabric** for skirts, dress panels and the travel cape. Wind, damping, fitted fallback and particle state are local to the preview. Only the garment choices use Studio history. See the [provider API and benchmark](INTERACTIVE-CLOTHING.md) and [cape preset](../examples/body-mods/breeze.studio.json).

## Phase 6C · Garment adjustments

Clothing → Adjust shares three additional Outfit properties across the Wizard, Look Studio and Animation Lab. The fitted procedural preview accepts pointer or touch drags and hand actions. Keyboard control, presets, undo and timeline sampling use the same numeric values. See [handle definitions, planner and limitations](INTERACTIVE-CLOTHING.md#6c--jacket-opening-and-sleeve-rolls) and [the example timeline](../examples/body-mods/jacket.timeline.json).

## Phase 6B · Clothing layers

Use **Clothing → Layers** to review fit, stored pieces and multi-piece changes. Dresses coordinate top and skirt without overwriting bottoms. Public garment providers can declare slots, layer order, alternative socket sets and required pieces. The document checks the entire patch before publishing changes. Read the [provider contract and demo](INTERACTIVE-CLOTHING.md) or try the [trail outfit](../examples/body-mods/trail.studio.json) in the two-provider demo.

## Phase 6A · Interactive clothing

Open **Clothing** in the procedural 3D preview. Pick an outer layer, use **Tug** for a transient pull or drop the piece on **Take off**. The top, bottoms and shoes use the Outfit registry, shared commands, appearance presets and step tracks in [a wardrobe timeline](../examples/body-mods/wardrobe.timeline.json). Pulls never change the saved character. See the [clothing contract and staged implementation plan](INTERACTIVE-CLOTHING.md) for provider registration, scope and verification.

Studio gives each open editor its own draft, original appearance, registry and undo stack. Open **Character** in Animation Lab, **Body & Anatomy** in Character Wizard or **Edit Body & Outfit** from Me. Search for a name or an identifier. Advanced shows the extended list. The star saves a favorite for this session. Select a category to reset its properties together. Modified compares explicit fields to the imported record, so explicitly setting an inherited value can count as a change.

Use arrow keys on a slider or enter a value and press Enter. Escape during a drag cancels the transaction. Undo uses Ctrl+Z or Command+Z. Redo uses Ctrl+Y or Ctrl+Shift+Z and their Command equivalents. Text and number boxes retain native undo. **Restore original** affects the registered appearance. In Look Studio **Compare original** changes only the preview, **Show edits** returns to the current draft and **Cancel** discards it. **Save Look** uses the existing visual and anatomy engine events. **Start life** remains the Wizard's creation boundary.

## Phase 5 appearance and animation timelines

### Edit and preview

1. Choose **Timeline** in the shared workspace. Save a look, adjust a property and save another. Alternatively open [three outfits](../examples/body-mods/outfit.timeline.json) via **Open timeline JSON**. The three keys land at 0, 1 and 4 seconds.
2. Drag **Blend looks** or choose a look beneath the stage. This edits the draft. Each pointer drag is one transaction. Escape before releasing cancels the drag. The marker indicates the last timeline position. A subsequent manual edit or property undo can make the current draft differ from that sample.
3. Use **Play** or **Reverse** for a temporary preview. Pause holds the current frame. **Keep frame** commits all changed properties together. **Revert preview** or Escape returns to the pre-playback draft. Playback has no automatic commit, including at an endpoint. A manual Studio command cancels playback before it runs. Closing the timeline, leaving the appearance panel or submitting the editor discards a temporary preview. A background tab pauses playback.
4. **Update** replaces a key with the current appearance and the optional new name in the input. Duplicate, move, update, remove, clear, import and timing changes use the shared undo stack. The outgoing duration moves with its key. A final key's override is dormant until there is a following key. The default interval and each override are 0.5–60 seconds. The menu offers common times and retains file-supplied values.
5. Filter **Progression curves** by name, keyword or stable ID. **Changing tracks only** hides matching values. Numeric fields honor the registered step. Linear, early, late and smooth warp the interval. Choices switch at its eased midpoint. **Step at end** holds until the next key. **Keep current** skips sampling that field but retains its data in the file. Sparse intervals without both endpoints skip the missing track. Exact keys apply the fields present there.

Use **Save timeline JSON** before closing the editor. Appearance files are limited to 32 looks and 128,000 bytes. Opening a file appends its keys as one command without changing appearance. Version 2 and 3 settings apply to the combined line. A version 1 append keeps existing settings. **Older editors → Export proportions v2** needs the original body dimensions and omits newer named Base choices and per-key timing. A sparse garment-only example therefore needs version 3.

### Pose sequence in Animation Lab

In **Sequence**, choose a duration and **Add Current Pose Step**. Capture another pose after changing the controls in the other tabs. Adjust durations or move steps, then try the position slider or click a step. Play resumes from the current time. Pause freezes the sequence clock. The stage has separate motion controls for breathing, physics and procedural movement. Stop or leaving the tab restores the Lab settings. With two or more available looks, enable **Follow appearance timeline**. Elapsed seconds divided by the total pose duration determine the fraction of the appearance timeline to show. Sequence looping owns the end behavior here. **Keep appearance frame** commits only the sampled appearance.

**Export JSON** writes the existing pose track to the text area. **Export with looks** writes a combined object with `format: "lifesim.sequence"`, `version: 1`, `sequence`, `follow` and `appearance` (version 3). Copy the text to preserve it. Paste a file and select **Load JSON**. Raw pose tracks replace only the steps and loop flag. A bundle replaces both tracks and the follow setting together. Undo restores both. Imports check the envelope, required IDs, step shape, known poses and furniture, durations, size and appearance values before replacement. Sequence files support up to 128 unique steps of 0.2–60 seconds each and 512,000 text characters. Use trusted files. Animation-specific values still depend on the installed rig and its extensions. Optional fields omitted from a pose step can retain earlier rig state. Scrubbing selects a step without simulating previous physics or replaying speech from its beginning.

### Portable API and file contract

[Timeline source](../apps/web/src/lib/studio/timeline.ts) uses only the registry. Import the module directly or use `globalThis.__LIFESIM_MOD_API__.studio.timeline`. The file version is independent of the mod API version. The following example uses an existing registry and a parsed file.

```ts
import { clock, readClip, sample, exportClip } from './timeline';
const line = readClip(data, registry);
const ruler = clock(line);
const values = sample(line, ruler.position(ruler.total / 2), registry);
const text = JSON.stringify(exportClip(line, registry), null, 2);
```

- `readClip(data, registry)` checks format, version, playback, key count, timing, known providers and values. `versions` maps stable IDs to definition versions and defaults to 1 per ID. Older property data needs a provider migration. Unsupported versions, unknown IDs and invalid values reject the file. No import executes mod code from a file. The application adapter [appearance.ts](../apps/web/src/lib/studio/appearance.ts) also accepts old body files through their v1/v2 reader, preserves absent dimensions and translates Base names to stable IDs.
- `trackIds(line)` enumerates referenced IDs. `insertKey` and `appendClip` return new lines. `clock(line)` exposes cumulative starts and total seconds, converts between seconds and fractional key indices, and advances with looping or endpoint clamping. `sample(line, index, registry)` returns scalar fields. Apply them through document validation. The active editor compares against the resolved starting appearance so returning to an implicit default can remove an override.
- `StudioDocument.editState(label, before, after, assign, patch?)` groups immutable session state with a property patch. The callback must be a synchronous, nonthrowing setter. Pass immutable, JSON-compatible data. Its estimated size counts against the same history budget. Large clips can evict older undo entries. The editor never writes these objects to a character snapshot.
- The session owns the [transport](../apps/web/src/lib/studio/transport.svelte.ts). The [timeline panel](../apps/web/src/components/StudioTimeline.svelte) and stage strip share it. The pose player handles elapsed time across step boundaries and reapplies the current step on rig replacement. The existing scheduler chooses a refit or rebuild. `?studioProfile#animation-lab` exposes aggregate measurements in `__studioProfile.report()`. Compare [fit only](../examples/body-mods/fit.timeline.json) against the outfit example. Sampling and geometry costs are distinct.

### Extensions and privacy

Use a registered scalar with `animatable: true`. In an anatomy extension, set `progression: true` on an eligible field or include it in `shapeSteps.fields`. Keep the extension and key stable. See [companion source](../examples/body-mods/companion.js) and [two companion looks](../examples/body-mods/companion.timeline.json). The example requires the matching provider. Missing providers block import and disable affected lines until restored or cleared. Text, developer controls, non-serializable properties, identity, pronouns, age and private notes stay out of capture. Body templates, chest profiles, facial hair, backdrop and Lab expression controls keep their separate workflows.

Shared exports omit private values, associated curve IDs and versions. Extensions are private by default. Only opt into public exports with `studio.share: true` for suitable fields. Adult-only providers stay private. A user can explicitly include private tracks for a local appearance file in an eligible session. Combined files always omit private appearance tracks. Labels, measurements, captured animation parameters and speech may identify a person. Review files before sharing. The game still saves only the applied character through existing game events.

Run `node_modules/.bin/vitest run apps/web/test/studio-timeline.test.ts` and `node_modules/.bin/playwright test e2e/studio-timeline.spec.ts` alongside the existing Studio suites. In the paired checkout run `npm run test:e2e` after rebuilding both editions.


## Phase 4 incremental rendering

### Try an outfit edit

Open the Lab’s **Character** tab with a clothed procedural character. Select **Outfit** and drag **Garment ease** or **Fabric tension**. The same fields are available in the Wizard and Look Studio. In Sculpt, select either field from the property menu to drag on the character. Try Escape during a drag, then a completed drag, Undo and Redo. The controls affect the fitted shells. Ease changes the offset along the body normals, including shared waist seams. Fabric tension changes the upper garment’s bridge blend. A rigid shoe, a separate skirt panel or an outfit with no affected top can show no visible change.

### Dispatch and compatibility

The document owns both fields, `lifesim.look.garmentEasePct` and `lifesim.look.garmentDrapePct`. Each ranges from −100 to 100 with neutral 0. Presets, save data, timeline keys, privacy rules, history and engine events are unchanged. Each has regional effects and a live preview strategy.

`StudioStage3D` compares the art, import, hook generation, custom signature and all remaining palette fields before taking the fast path. `rig.refitGarments(easePct, drapePct)` returns true for a supported exact refit or an unchanged pair. It rejects invalid inputs, an active body deformation, an unsupported hook or a disposed rig. The stage updates its cached palette signatures only on success. Combined structural edits, imported models and unsupported providers continue through the existing scheduler. The fast path already has final detail on every frame. It leaves the skeleton, springs, camera, character root, materials and undo boundaries intact.

The original garment builder creates a per-rig fit function for each adjustable shell. It retains the cut, vertex sources, waist mask, boundary adjacency and scratch space. Each pass starts from the evaluated body. It repeats the same three boundary smoothing passes, updates positions, UVs, normals and bounds and reapplies spring weights from their original binding. Tension alone skips shells without a bridge. Replacing the rig drops these private fit functions. The ordinary two-argument garment builder remains available.

### Extension contract

A rig hook may declare `garmentFitIndependent: true` when its mount, frame updates and geometry are independent of both settings. Leave it out if a provider reads fit values from the initial palette or depends on garment vertices. All eligible hooks must opt in for in-place refits. Other live extension values still use `liveCustomAnatomyKeys`. See the companion example. Older providers retain rebuild behavior, and older hosts can ignore this optional field.

Spring registrations within a hook publish painted weights together when the hook returns. Read the finished weights after mounting. Cleanup of a retired rig batches removals, restores the original positions and normals for retained attribute references, and releases the skeleton and tracked geometry once. Surface picking uses a per-press cache of skinned vertices for indexed meshes using the standard Three raycast. It recomputes posed bounds, preserves the actual hit object and discards temporary positions before the next pick. Custom raycasts retain their original behavior.

### Check the work

For repeatable measurements set Anatomy Detail to High. Auto can switch tiers and rebuild regional surfaces even when idle. Open the build with `?studioProfile#animation-lab`, wait for the clothed preview to settle and run `__studioProfile.reset()` in the browser console. Make a fit-only change and inspect `__studioProfile.report()`. Expect `garment refit` and no draft, full or regional build. A clothing style change can still replace the rig. Inspect subdivision, relaxation, fairing, heights and weights, stages, fold repair, buffer writes, corrective morphs and rebind separately on a detailed body edit. The subdivision counter is inside refinement. Rebinding follows the regional timer. Timers can overlap. Rebuilding a head fits every lock using the same skull grid. Corrective deltas retain separate output buffers. Only scratch arrays are shared. Fold repair checks all faces first, then can skip faces outside the previous pass’s affected welds and normal neighborhood.

Run `node_modules/.bin/vitest run apps/web/test/studio-incremental.test.ts` for buffer equivalence, preview transitions, disposal, extension fallback and picking across poses. The Outfit case in `e2e/studio-sculpt.spec.ts` checks dispatch, cancellation and history. Full surface and skeleton changes can still exceed the 150 ms refinement goal. The renderer does not lower its tessellation or validation settings to meet that goal.

## Phase 3 direct editing

Select **Sculpt** above the live procedural character in the Wizard’s **Body & Anatomy** step, Look Studio or the Lab’s **Character** tab. Expand the Wizard preview first on a small screen. Use the normal color pass and clear pinned or original comparisons. Imported models, flat previews and interior or port camera modes do not offer the tool.

- Tap a surface to select its default proportion. The ring marks the hit, the inspector shows the matching category and the selected row has a gold outline. Selection alone adds no history.
- Drag horizontally on the model to adjust the selected proportion. Left reduces it and right increases it. The first few pixels absorb tap jitter. Release for one undo entry or press Escape while dragging to cancel. Returning to the starting value preserves an inherited value.
- **Sculpt property** lists all 40 Base proportions and eligible extension sliders. Choosing a property fixes it for the next drags anywhere on a supported surface. Choose **Pick on model** for automatic targeting again. The dropdown, decrease and increase buttons and inspector all work without a pointer. With the viewport focused, use the left and right square bracket keys for single steps.
- Drag the background to orbit, Shift-drag to pan and use the wheel or zoom buttons to reframe. A second touch cancels the edit and hands control to the camera. In Sculpt mode a one-finger drag belongs to the viewport. Scroll the surrounding panels outside it. Switch Sculpt off for double-click focus and the normal orbit gesture.
- The tool edits the same proportion on both sides where the existing model has one shared value. It does not create mesh vertices, independent limb values, or animation keyframes. Use **Save look** to create a timeline point.

### Surface mapping

The stage sends one ray through the visible procedural rig on primary press. The first eligible visible mesh hit wins. A skinned triangle is classified by summed bone weights, while a rigid accessory may inherit a parent bone. The trunk fallback uses projection along the posed hip-to-neck axis. Upper and lower limbs, hands, feet, head, shoulders, chest, waist and hips have automatic targets. Clothing can intercept a pick and boundary triangles can choose a neighboring region. For fine control, choose a fixed property. The ring is a projected bone-local or attachment-local reference, so it can drift on soft tissue or show through a surface after a large rotation. It is excluded from exports, saves, pinned frames and history.

The renderer adapter in `lib/rig3d/studio-pick.ts` resolves a surface to an owner, registry region and stable property ID. `lib/studio/sculpt.ts` filters definitions, matches targets and quantizes movement using the registered range and step. `StudioSculpt.svelte` handles input, focus-preserving inspector reveal and frame coalescing. It submits previews to the current session and lets the existing stage scheduler handle draft and settled quality. Capture loss, pointer cancellation, window blur, leaving the tool and provider changes abandon the gesture. The camera is independent of appearance history.

### Mod surface example

Register a public slider with `studio: { region: 'Ears', share: true }`. In the attachment’s mount hook, tag the mesh or a parent common to its parts. Use a stable, unique object name to reattach the marker after a rig rebuild.

```js
group.name = 'example.companion';
group.userData.studioPick = {
  owner: 'example.companion',
  region: 'Ears',
  property: 'example.companion:size',
};
```

The nearest tag takes precedence. An omitted property selects the first eligible field in stable ID order for that owner and region. An explicit ID must match both. Missing, private, developer-only and unavailable fields are excluded. Never mark a sensitive field shareable just to make it draggable. The tag grants no access to a property. Keep private values out of object metadata. The companion example also tags articulated tail segments for length adjustment. Other eligible sliders need no mesh tags to work in fixed mode.

### Check direct editing

Run `npx vitest run apps/web/test/studio-sculpt.test.ts` from Base. Run `npx playwright test e2e/studio-sculpt.spec.ts` against a current build with the repository’s browser setup. For profiling, open the local build with `?studioProfile#animation-lab` and inspect the aggregate `surface pick` entry for raycast cost. It excludes inspection, reactive layout and eventual redraw. Measure those separately from input, renderer and build counters. No hit coordinates, values or character names enter that counter.

## Phase 2 workspace

The same workspace surrounds the live preview and inspector in **Character Wizard → Body & Anatomy**, **Me → Edit Body & Outfit** and **Animation Lab → Character**. Open the Wizard's identity step to draft from a prompt. The other steps retain guided creation, including face and clothing options. Look Studio keeps Compare original, Cancel and Save Look. Lab opens in the animation library and retains all of its playback and diagnostic tabs.

### Navigate

- Select a region to see its basic and advanced fields together. **Overview** clears filters and returns to the basic controls. Numbers beside regions count eligible definitions, including advanced properties. The inspector reports the number of results. **Clear filters** returns focus to search.
- Choose **Find** or use Ctrl+K or Command+K inside the application. This opens the character editor, removes category and mode restrictions and selects any existing search. Some browsers or desktop environments reserve the shortcut. The on-screen command works without it.
- In the navigation bar, use the arrow keys, Home and End to move focus, then Enter or Space to open the selection. In search, Escape clears the query. With an empty search Escape returns focus to the preceding control when it still exists.
- Use **Guided** to jump to the existing editor-specific character settings, **Presets** to open import and export, or **Timeline** to open transition authoring. The history strip remains within reach while scrolling. On short, narrow windows it scrolls with the content to leave room for editing.
- After saving a look, select a numbered item under the stage to preview it. Reordering, label editing and playback remain in Transition timeline. The same timeline code handles the stage strip. The strip disappears outside the appearance editor.
- The desktop layout selector offers **Balanced**, **Wide stage** and **Wide inspector**. At 960 CSS pixels or narrower the navigation bar scrolls horizontally. **Hide preview** makes more space for controls. **Show preview** restores the same stage. Short landscape displays between 680 and 960 CSS pixels keep the preview beside the controls. Scroll the preview pane independently to reach orbit, wear, camera, mesh or export tools.

### Integrator notes

`StudioWorkspace.svelte` accepts a viewport snippet and editor content. The editor supplies its page key, editing status and openEditor callback. A single element marked `data-studio-scroll` owns panel scrolling. The workspace stores panel offsets by page, keeps the selected region visible, and focuses only explicit navigation targets. The active appearance inspector supplies the search, guided, preset and timeline targets. Resizing changes the grid and preserves the mounted stage.

Inspector filters and the timeline binding live in the editor's session. They never enter a character, timeline, preset or gameplay event. The selected filters and layout persist across tabs within an open editor. Unsaved private notes, open disclosures and unimported preset text remain local to their mounted components. Leaving the editor discards these transient details.

Mod categories are derived from eligible definitions. Definitions marked developer stay out of ordinary navigation. Existing providers need no UI registration step. A registry change can remove a focused field. The inspector tries to move focus to a neighboring control or search. Unavailable providers never grant access through a region or shortcut.

The shared session's `choose`, `bodyPreset` and `chestProfile` helpers submit one property batch for guided choices. The original character adapter, eligibility checks and save events still own conversion and application. The Lab has a separate frame vocabulary and retains its profile-specific contour override. Swatches and specialist controls that still write their legacy view models use the existing bridge.

Test `e2e/studio-workspace.spec.ts` together with the Studio foundation and review specs. The workspace cases cover keyboard search and return, region navigation, one-command presets, independent drafts, scroll restoration, stage visibility and canvas identity, saved-look switching and layout changes. Verify the available editing height as well as horizontal overflow when changing toolbar or navigation sizes.

## Components and ownership

| File under apps/web/src | Responsibility |
| --- | --- |
| lib/studio/registry.ts | Portable definitions, validation, discovery, dependencies |
| lib/studio/document.ts | Sparse values, atomic commands, notifications, selection, history and JSON |
| lib/studio/timeline.ts | Portable appearance sampling, curves, durations and file validation |
| lib/studio/character.ts | Adapts visual options, body-shape limits and eligible optional fields |
| lib/studio/session.svelte.ts | Owns one document for the life of the editor, bridges guided changes, manages input and disposes listeners |
| components/StudioWorkspace.svelte | Region navigation, layout, panel memory, search shortcut and saved-look strip |
| components/StudioControl.svelte | Slider and number editor, choices, toggles, text fields and custom controls |
| components/StudioInspector.svelte and StudioHistory.svelte | Search, filters, original resets, history, preset preview and diagnostics |
| components/BodyShapeControls.svelte and AnatomyExtensionsPanel.svelte | Existing progression, extension stages, sections and measurement labels |
| components/StudioStage3D.svelte | Compares palette signatures, schedules the latest preview and replaces resources |
| lib/studio/profile.ts | Optional aggregate timings in the browser |

The first three files can be copied together with the `LICENSE` and `NOTICE` files (Apache-2.0) and compiled with ES2022 without DOM types, Svelte or Three.js. Their host supplies an optional measurement function. The public constructors are also on `globalThis.__LIFESIM_MOD_API__.studio` version 1. Creating a document here does not grant access to the current player's draft. Use the existing mod API to install properties in game editors.

### Portable example

```ts
import { Registry } from './registry';
import { StudioDocument } from './document';

const registry = new Registry();
const id = 'example.companion:length';
const remove = registry.register({
  owner: 'example.companion', id, version: 1,
  category: 'Companion', region: 'Tail', label: 'Tail length',
  type: 'number', control: 'slider', min: 55, max: 155, step: 1,
  default: 100, unit: '%', animatable: true, affects: ['attachment'],
});
const doc = new StudioDocument(registry, { [id]: 88 });
const unsubscribe = doc.subscribe(change => {
  // Feed change.ids and change.affects to your host adapter.
});
doc.begin('Lengthen tail');
doc.preview({ [id]: 95 });
doc.preview({ [id]: 114 });
doc.commit();
doc.undo(); // 88
doc.redo(); // 114
const preset = doc.copy([id]);
doc.reset(id);
doc.paste(preset);
unsubscribe();
doc.dispose();
remove();
```

### Definitions and queries

Use an owner prefix followed by a colon or dot. IDs and option IDs are stable data keys. Labels can change. Each registration batch validates before installing anything. Register version 1 scalar fields with finite numeric bounds, boolean toggles or string choices. `step` controls input increments. Validation accepts in-range intermediate samples between increments so old animation data can still interpolate. Use `validate(value, read)` for stricter rules. Return a reason to reject. `available(read)` also returns a reason, and `dependencies` lists required IDs. Both see the proposed batch. A missing dependency or cycle disables editing. Keep these functions pure.

`list(query, filter)` combines case-insensitive terms with exact metadata filters for owner, level, category, region, control or animation support. The index covers descriptions, help, labels, IDs, keywords, options and owner. Results sort by ID. `groups('category')`, `groups('region')`, `get(id)`, `disabled(id, read)`, `unregister(id)` and the returned disposer support discovery and removal. A registry change clears history to prevent old commands crossing eligibility boundaries. A provider change in an editor reprojects eligible fields from the local character. Unsupported provider definitions are omitted. Keep the original provider data in the source record.

The Definition type documents optional camera, localization, symmetry, preview and interpolation hints. Reserved control names such as vector and pair describe future presentations. Use separate scalar IDs and one setMany command for a vector today.

### Document and commands

- `read(id)` falls back to the registered default. `original` and `current` expose the sparse baseline and live values. Character controls show resolved palette values when no explicit value exists. Missing fields stay absent until edited.
- `set` and `setMany(patch, label)` validate before publishing. An undefined patch member removes an explicit override. `begin`, repeated `preview` or `setMany`, then `commit` publish one compact before/after entry. `cancel` and failed previews restore the previous draft. The editor updates its own preview only. Physics time itself is never rewound.
- `reset` restores one original unless its definition requests the registered default. `resetCategory`, `resetAll()` and `resetAll(true)` restore a group, the baseline and all defaults respectively. Selection, favorites and recent IDs are transient.
- `snapshot()` captures committed values with a revision and version. Compare using `difference(a.values, b.values)`. `restore(snapshot)` replaces registered values in one command. `clone()` shares definitions and carries the original baseline with fresh history. `serialize()` and `StudioDocument.parse(registry, text)` are for **local** document storage. An imported document starts a fresh baseline. Unknown namespaced scalar values round-trip. Only public presets are intended for sharing.
- `history` includes undo and redo counts, descriptions and an estimate based on UTF-16 JSON size. Configure `maxEntries` and `maxBytes` as constructor options. Defaults are 200 and 1 MiB. Oversized edits can be applied without retaining an undo entry. A new edit discards redo. `clear()` forgets history. Call `dispose()` on close.
- `subscribe` reports preview, cancellation, commit, undo, redo, registry and sample changes. A commit after a drag can repeat the preview IDs. The adapter compares the projected values before writing. The sample path follows the animation clock without generating history. Observers should avoid throwing and reentrant writes.

## Extend the live editor

Load trusted code through the normal preloaded add-on mechanism. This single script gives all three editors an additional slider. No central UI changes are required.

```js
(globalThis.__LIFESIM_PRELOADED_ADDONS__ ??= []).push(api => {
  if (!api.isModApiCompatible(1)) return;
  api.registerAnatomyExtension({
    id: 'example.fin', label: 'Fin controls',
    fields: [{
      key: 'length', label: 'Fin length', kind: 'slider',
      min: 20, max: 140, step: 1, unit: 'pct', defaultValue: 80,
      progression: true,
      studio: { region: 'Back', keywords: ['dorsal'], share: true, affects: ['attachment'] }
    }],
    studioPresets: [{ label: 'Short fin', values: { length: 45 } }]
  });
});
```

Read `example.fin:length` in a rig attachment to make it visible. Register the hook with the existing attachment API and declare only genuinely live keys. Dispose its resources. To uninstall, unregister the attachment and the anatomy extension by their respective IDs. The [companion source](../examples/body-mods/companion.js) includes an articulated tail, ear geometry, shape selection, length, tilt, curl, sway amplitude, stiffness and tint. **Copper fox** adds both attachments as one command. **Remove companion attachments** selects their absent variants. Speed and stiffness scale an illustrative clock-driven motion.

Fields can supply `studio.version`, `migrate(value, oldVersion)`, `validate`, `dependencies`, `available`, `keywords`, `region`, `camera`, `level` and `affects`. A custom browser control can use `studio.render(host, {id, label, value, set})`. Mount accessible elements into the supplied host, call set with a scalar, and return a cleanup function. The host remounts on value changes and falls back to a standard field after a mount exception. Scripts have the same trust as other installed mods. JSON imports never load scripts. The Health Dashboard shares field presentation while keeping its existing immediate identity event callback.

## Portable presets and compatibility

```json
{
  "format": "lifesim.studio",
  "version": 1,
  "requires": ["lifesim"],
  "versions": {"lifesim.look.forearmLenPct": 1},
  "values": {"lifesim.look.forearmLenPct": 108}
}
```

Use **Export appearance** for supported public values and resolved dimensions. **Export shown** restricts that set to a query or group. Open a local JSON file or paste text, preview, choose rows and apply. `copy(ids)`, `inspect(data)` and `paste(data, ids)` are the portable equivalents. Missing providers and private fields are skipped and counted. The owner list is informational. Actual field availability comes from the registry. Versions omitted from a property map mean 1. Older property versions require a provider migration. Future versions and invalid values fail atomically. The UI accepts up to 128,000 bytes from a file. Text, adult-only fields, unapproved extension values, identity, private descriptions and gameplay records stay out of shared presets. Measurements can still be identifying.

Existing save keys, decimal strings and event schemas remain unchanged. Version 3 is the default timeline export. Old unqualified extension values are fallback inputs. A new explicit edit uses the namespaced key. Timeline v1 and v2 retain their separate eligibility checks, opt-in tracks, labels, curves and missing-axis semantics in [body-shape.ts](../apps/web/src/lib/body-shape.ts). A timeline can contain sensitive opted-in visual details. Review labels before sharing. Animation Lab reproduction files retain scene and visual settings and user-written check notes. Treat those files as private. No telemetry service was added.

## Migration inventory

| Area | Current coverage |
| --- | --- |
| Body, chest, abdomen, frame, fitted clothing and facial proportions | All 40 numeric timeline axes in the registry, shared range and numeric controls in all editors. Existing quick measurement controls and face shortcuts use the same component. |
| Eligible extension fields | Standard controls, stage presets, history, resets and search. Progression remains opt-in. Sharing requires a separate opt-in. |
| Facial shapes, expression, hair, skin, garments and accessories | Option tables supply definitions. Existing swatches and guided selectors feed synchronous changes into the same history. Coupled profile and frame choices use the existing guided handlers. |
| Creation, gameplay and private fields | Identity, pronouns, voice, background, health, private notes and final engine application remain with their current owners. A whole Wizard character template may change nonappearance fields outside history. |
| Lab and advanced tools | Playback time, poses, camera, per-tooth conditions, detailed makeup, oral animation, physics, contacts, mesh checks and scene objects remain specialist tools. Appearance keyframes and pose sequence edits share the appearance undo stack. |

## Rendering, profiling and tests

Changes carry a list drawn from ui, material, transform, morph, skeleton, regional, physics, attachment and structural effects. UI-only extension changes are excluded from the 3D custom signature. The renderer decides which remaining changes are safe to apply live. It uses the existing per-frame queue, fast deformations and final refinement, falling back to rig replacement where bind or topology dependencies require it. Pose and camera persist across compatible changes. Physics state can restart after a structural replacement. There is no general in-place patcher for every material or bone.

Open a local build with `?studioProfile#animation-lab`. In Character, expand **Studio diagnostics** and refresh. The console provides `__studioProfile.reset()` and `__studioProfile.report()`. Counts and milliseconds are aggregate, nested and page-wide. Upload calls time WebGL submission on the CPU. GPU completion is asynchronous. The full build includes regional processing. Do not sum the nested timers. Use uninstrumented runs for latency comparisons.

```sh
npm run typecheck
node_modules/.bin/vitest run --maxWorkers=2
node --expose-gc --import tsx scripts/studio-bench.mjs
npm run build:html
node_modules/.bin/playwright test e2e/studio-sculpt.spec.ts e2e/studio-workspace.spec.ts e2e/studio-foundation.spec.ts e2e/studio-review.spec.ts e2e/character-studio-and-cutscenes.spec.ts
npm run sim -- 7 1 --quiet
```

Run benchmarks separately from browser and geometry jobs. The [body mod guide](MODDING-BODY-ANATOMY.md) covers geometry tests, stage installation and edition boundaries. The code uses the project license (Apache-2.0). Retain the shipped dependency and asset notices.

## Scene Studio

Choose **Scene Studio** on the LifeSim title screen or in Animation Lab. The editor opens a six-second conversation between Rowan, a centaur, and Mira, a human. Press Play to watch it. **Save** downloads an editable scene. Save before leaving or refreshing.

### Make a shot

1. Select a character by name and choose a **Drawing mode**. Try **Painted** on Rowan and **Anime cel** on Mira, then scrub through the conversation. Use **Apply to cast** to give every rig the selected mode.
2. Pick **Art direction**, then **Edit style**. A style can change the displayed scene without overwriting your source artwork. Photo-style results depend on the model and original art.
3. Drag the selected layer in the preview. Scrub to a later frame and change its position, size, rotation, action or expression. Transforms interpolate. Actions and expressions start on the key and persist to the next change. Appearance, view direction, parenting and visibility apply to the whole track.
4. Select **Camera & scene** to animate framing, change the duration or rate, hide floating lights, adjust warmth or choose a transparent backdrop. Shortening a shot discards later keys. On phones swipe the layer list horizontally and scroll down to the inspector.
5. Use the arrows to step or Space to play when the page has focus. Click a diamond to visit a key. Press the keyframe button to add or remove a key. Each track retains a starting key.

### Drawing modes

Each rig has its own drawing mode. Change modes at any point while editing to redraw the whole track using the same skeleton and keyframes. Drawn parts, imported sprites and the backdrop keep their original artwork. Save the scene to keep the cast’s drawing modes. A saved style contains the shared art direction.

| Mode | How it draws the character |
| --- | --- |
| Painted | Blended highlights, soft facial shading and fabric details |
| Anime cel | Sharp shadow shapes, expressive eyes and sculpted locks |
| Cut paper | Geometric pieces with overlapping edges and brass fasteners |
| Pixel art | An illustrated character with grouped shadows, simplified hair and crisp pixel edges |
| 2D ink | Linework with curved contours |
| 3D flat | An orthographic view of the model, with ink as a fallback if WebGL is unavailable |

The five 2D modes work without WebGL. Try **Pixel art** with **Modern Anime** for a pixel character against a detailed background. Choose **Pocket Arcade** to apply a pixel finish across the shot. Human and centaur are the first visually reviewed pair. Other body plans still need individual review.

### Pixel art

Select **Pixel art** or choose **3D flat** with **Retro Pixel Art** or **Modern Pixel Art**. Set **Pixel size** on the actor. **Auto** uses Fine (2 px) for the illustrated and modern modes, or Classic (3 px) for retro. Choose Chunky (4 px) for larger blocks. Sizes refer to the original actor at 100% scale. Zoom and actor transforms change the displayed size. **Portrait** draws a separate close view, so use **Full scene** to check the actual frame.

For a crisp character over a detailed backdrop, use **Modern Anime** and choose the actor's pixel size. For a shared grid, choose **Pocket Arcade**. Open **Edit style → Finish pixel size** to control the whole shot. Use **Edit actor style** for a finish applied to one character. A pixel finish takes precedence over the drawing mode’s pixel size. Switch the finish to **Original** to restore the saved size. If both actor and scene use a pixel finish, check both settings.

New Pocket Arcade scenes use **Fine** (2 px, 640 × 360). **Native** (1 px) keeps the palette and ink at full resolution. **Classic** (3 px) and **Chunky** (4 px) give a coarser look. Existing scenes and style files with the old pixel finish open at 4 px. Select Fine and save again to update them.

### Independent 2D and 3D styles

Select an actor and pick a drawing mode. **2D art style** applies to all the illustrated modes of that actor. **3D art style** applies to their 3D flat model. Each starts on **Follow scene** and keeps its own setting when you switch modes. Use **Edit actor style** to tune or load a style for the active actor and renderer. **Revert** restores the previous setting. **Apply to cast** changes drawing modes only.

**3D shader** offers Studio lighting, 2.5D Cel, Flat Drawn Anime, Comic Halftone, Watercolor Wash, Retro Pixel Art and Modern Pixel Art. Choose **Portrait** to inspect the model at close range. These shaders require WebGL. Without it the ink fallback uses the model's selected art style.

The actor's finish runs on that character first. The scene finish then affects the composite. To preserve independent colors, set the shared finish to **Original** under **Edit style**. For example, try a Painted actor with Rosewater next to a 3D model with Comic Halftone against the original harbor. The AI art dialog uses the selected style's instructions when you choose **Scene style prompts**.

### Mix character parts

In 2D ink, Painted, Anime cel or Pixel art, **2D parts** starts with Original. Try Mariner for straight bangs and a sailor collar, Courier for a swept fringe and hoodie, or Wayfarer for a clasped cloak and gloves. **Mix parts** lets you swap the face shape, eyes, fringe, hands or outfit separately. **Hair** controls the hair behind the fringe. Switch between Portrait and Full scene to see the whole drawing. Changing a part applies along the track and leaves the pose and timing intact.

**Save** keeps both actor styles, pixel size, shader and parts in the scene. **Save style** stores the active style's proportions, rendering settings, finish and prompts. Choose the parts and shader separately when reusing that style on another actor.

### Character design

Choose **2D ink**, **Painted**, **Anime cel** or **Pixel art** on a character. In the inspector, **Character design** changes the proportions of these drawing modes together. Actors following the scene share the design. Select a separate 2D art style before adjusting proportions for one actor. Start with Studio anime for an expressive face, Round cartoon for larger eyes and fuller cheeks, Graphic novel for sharper angles or Natural for smaller features. Cut paper, 3D flat and imported artwork keep their own shapes.

1. Select **Portrait** above the stage to see the selected character on a neutral background. The editor redraws the curves at close range. Adjust **View** for a different angle or step through an expression. View is saved with the character. Use **Face left** or **Face right** to keep the current front or side angle on the chosen side. **Front** resets the view to zero. From directly ahead or behind, a side button selects a three-quarter view. Changing designs preserves the view.
2. Open **Edit style → Character proportions** to adjust head size, cheeks, eye openness, hair volume and limb taper. **Fine adjustments** also controls line weight, eye size, highlights and color. Use **Before and after** to check the result against the opening frame.
3. **Save style** and **Save** both retain the design. Selecting another art direction keeps the proportions. Loading an entire style replaces them. Older scenes and style files use Studio anime proportions by default.
4. **Full scene** returns to the shot. Portrait is for inspection only. Frame and sheet exports use the original camera.

The vector drawing uses the same projected joints for all designs. The face turns with the view, and each sleeve or trouser leg has one continuous contour through the bend. The design changes how a pose is drawn. It leaves the skeleton, keyframes and attachment points in place.

### Mix and share styles

Start with Modern Anime, Graphic Comic, Anime Cel, Watercolor or Studio Photo. Five more starting points add a final image effect.

| Look | Treatment |
| --- | --- |
| Golden Hour | Amber rim light and stepped cel shadows |
| Indigo Press | Bold contours and halftone dots |
| Rosewater | Warm paper and translucent color |
| Midnight Ink | Two inks with directional hatching |
| Pocket Arcade | A 640 × 360 grid by default with adjustable pixel size and reduced color steps |

**Edit style** opens the workshop. Use the comparison slider to reveal the still captured when you opened it. Select **Revert** to restore the original style or **Done** to keep the edits. Changes to pose and layer placement are independent of the style.

- Copy the ink, lighting, face, hair or color settings from a different look. Try Golden Hour with the face from Anime Cel and the lighting from Rosewater. Each source copies values once. Fine adjustments let you customize the result.
- The finish affects drawn, generated and imported layers as well as all six drawing modes. Turn **Include backdrop** off to preserve its colors. **Original** skips the finishing pass. A pixel finish resamples edges. Effects leave the source image data intact.
- New actors use species colors where available. Switch the checkbox off to use the selected skin tone. Centaurs keep independent upper skin and coat controls. A taller rig receives extra headroom at the default framing. Poses retain their height throughout playback.
- **Save style** writes a small JSON file with the shared rendering controls, image prompts and studio finish. **Load style** applies it to this shot. Load only styles you trust and review their AI prompts before generating. Saving the scene includes the active style. Save a custom style before replacing it with another preset.
- In **Display settings**, use **Share style with Scene Studio** to import or export the shared character and prompt settings. In the workshop, **Use LifeSim settings** copies the current preference. The scene finish belongs to Scene Studio. Individual renderers use the settings they support. The AI prompt guides generation and cannot guarantee exact consistency.

### Create with your own artwork

- **Draw** has a transparent pad, pen color, brush size, eraser and undo. Use **Save frame & clear** between drawings, then add the last drawing to the scene.
- **Import** accepts PNG, JPEG or WebP. Use a transparent file for a clean cutout. Select several equal-sized frames in playback order, or choose **Sprite sheet** and enter columns, rows and frame count for one grid. Frames read left to right, then top to bottom. Set rate, direction, frame holds and pivot in the inspector.
- To build a puppet, draw parts top to bottom. Choose **Puppet part**, attach each piece to a rig, choose a joint and use **Fit along bone**. Adjust the pivot and scale. Hide the driver rig to show only your pieces. Attachments use the available joints, with manual placement for details. A single imported illustration remains a flat layer.
- Limits are four rigs, sixteen layers, sixteen files per sequence, twelve MB per source image, sixteen megapixels per sheet and 48 MB per scene. Shots have 2 to 720 frames.

### Generate motion with a language model

Select a character, image layer or camera and press **AI motion**. Use an OpenAI-compatible chat server with a base URL ending in `/v1`. For a local server use the loaded model ID or let the server identify its model. For a cloud server enter its HTTPS base URL, model and key. Enable server-side JSON schema only on servers that support it. The editor validates both modes.

Try “Start idle, sit at frame 32, smile while seated, then stand at frame 100. Keep the same position.” **Draft motion** sends your direction, initial transform and pose, layer kind, timing and animation instructions. Review the times, angles and actions. **Apply motion** replaces the selected track. Use **Undo AI motion** before changing scene structure to restore that track. You can also edit individual keys. Generated directions can be misinterpreted.

The private preview can supply a fixed desktop motion model through the same origin. The preview link selects that preset. A standalone copy uses the regular server fields.

### Generate art with an image model

Choose **AI art**, select a backdrop, cutout, puppet part or sprite sheet, then choose the provider. The dialog starts from the active AI & Art settings when available.

**Drawing instructions** starts with the selected character’s mode for Painted, Anime cel, Cut paper and Pixel art. Choose **Scene style prompts** to use your saved prompts instead. Check **Review style instructions** before you generate. The model may interpret the instructions differently from the rig renderer.

| Provider | Example base address | Setup |
| --- | --- | --- |
| ComfyUI | `http://127.0.0.1:8188` | Enter the exact checkpoint filename. |
| Stable Diffusion WebUI or Forge | `http://127.0.0.1:7860` | Enable its API and load the desired image model. |
| OpenAI-compatible images | `https://api.openai.com/v1` or a compatible local server | Supply an image model ID and any required key. The server must support image generations. |

Check the displayed destination before generating. The browser sends your prompt, art direction and generation settings. ComfyUI and WebUI can also receive the drawing pad as an image guide when you opt in. A request may incur fees and cancellation may leave work queued at the server. Keys entered here last for the dialog. Saved keys are reused only for the configured address. Neither the endpoint nor credentials are included in scene files.

**Localhost means the device running the browser.** When using a phone, use a reachable private image server that allows the preview origin, or open the standalone file on the model computer. HTTPS pages can block insecure connections. The desktop motion preset only routes motion requests. It does not install or start an image service.

Inspect each result before adding it. For isolated artwork, adjust the corner-color removal slider to remove the solid background. Set it to zero for an already transparent image. Generated sheets target four poses in a two-by-two grid and may need frame alignment or edge cleanup. Draw, import and manual animation all work offline.

### Save and export

**Open** loads a versioned scene JSON file with embedded artwork. Export the current frame as a 1280 × 720 PNG, the full scene as a ZIP of 4 × 4 sprite sheets, or a selected layer and its attached art on transparency. Cells are 480 × 270. Read `animation.json` for sheet filenames, rectangles and durations. Turn off **Show joints** before export unless you want the overlay.

### Included background

The harbor picture (`apps/web/src/lib/scene2d/harbor.webp`) was made for LifeSim on 2026-12-29 with FLUX.2 [klein] 4B, a model under Apache-2.0, run on our own computer with stable-diffusion.cpp (MIT). It was made from these words alone, without another picture to go by (seed 58, 4 steps, 1280 × 720):

> Hand-painted gouache illustration, wide landscape background for a gentle life simulation game, evening at a small harbour town, blue hour just after sunset. In the front, across the whole bottom quarter, a broad flat empty promenade of warm pale stone slabs with a few tufts of grass, seen at eye level. Behind it a very low stone wall. On the left and in the middle a calm open bay with soft light on the water and two small moored sailing boats, far mountains in periwinkle blue, a sky of apricot and peach clouds fading into violet. On the right a hillside of cream plaster cottages with terracotta tiled roofs, dark timber, a few lit windows reflected in the water, cypress trees. Far right in front an old iron street lantern with a warm glow. Dark leafy branches in the upper left corner. The centre is open, calm and light. No people, no animals, no writing. Rich brushwork, confident shapes, lyrical colour.
