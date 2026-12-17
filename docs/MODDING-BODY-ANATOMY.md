# Modding Body, Anatomy & Edition Add-Ons

## 7C.2 · Portable fields and inherited values

Use Studio's `appearancePreset` in `apps/web/src/lib/studio/appearance.ts` to export either a whole look or selected property IDs. The document resolves inherited values only after the registry has accepted the definition for export. Private, developer-only, non-serializable, unregistered and preset-disabled definitions do not contribute values, versions or dependency names. Inherited garment choices follow the same checks as edited ones.

Keep private settings in the local player profile. An extension can expose a public outfit choice by opting a suitable property into sharing. Text and adult-only controls remain private even when a provider has marked them shareable. Declaring a garment alone does not make its state portable.

`exportCharacterCard` in the engine projects a player onto the supported version 1 fields using `parseCharacterCard`. It rejects invalid required fields and excludes unknown and private player properties. A direct caller can still supply portable free text and a portrait. Review these fields before writing a file. The Wizard omits both by default. Visual descriptions use a neutral noun unless an explicit identity label is supplied to the description helper. No game save format or extension registration changed.

## 7C.1 · Checking a custom deformation

The optional `visitFace(face, quality, alignment, areaMm2)` callback on `inspectMeshQuality` in Base receives the original triangle ordinal, normalized shape quality, face alignment with the vertex normals, and area in square millimetres. Alignment can be `null` when an orientation cannot be computed. A selected triangle range retains the source ordinals. Supply a posed buffer with its posed normals for motion studies. A bind mesh alone misses failures at the sleeve or hip during a bend. See [Surface audit](STUDIO-SURFACE-AUDIT.md) for the fixed fixtures and repeat instructions.

This is an offline development helper. Normal play does not collect or export faces. A custom garment can provide a separate geometry and attach to the existing rig. It does not need to adopt the source vertex labels of the built-in sleeves.

## 7C · Nail surfaces on a shared rig

The optional `fingernails` and `toenails` fields in `CharacterVisualSpec` accept IDs from `NAIL_FINISHES`. Use `lifesim.look.fingernails` and `lifesim.look.toenails` for registered Studio edits. On the 3D rig, pass both current values when updating only the finish.

```ts
const finishes = { fingernails: 'rose', toenails: 'clear' } as const;
rig.setNailFinishes?.(finishes);
```

This call updates the material only. Keep the authored choices in the appearance or the next rig rebuild will restore the old values. Omitted entries render as natural. For a persistent change, pass the values through the usual visual spec and palette. Separate rigs own separate uniforms even if they share the same compiled shader.

`nail-beds.ts` holds topology data specific to the bundled welded mesh. It checks the source bone, follows adjacent facets and projects local coordinates before UV splitting. The normalized byte attribute stores the plate coordinates, coverage and hand or foot selector. Original indices and interpolated values survive refinement. A different topology needs its own mapping. Do not treat the bundled vertex numbers as an extension API.

`toe-support.ts` runs once on decoded source data. It removes trace weights belonging to the other leg, corrects the outer toe and spreads a few closely spaced edges before quantization. Keep original source ordering and any rights notices when making a compatible source asset.

## 7B · Bind data and posed elbows

For hand attachments, use the fitted wrist and finger transforms. Read the local distance from the wrist to the first middle-finger joint. The renderer preserves that length while correcting transverse scale on the welded hand and the descendant pivots. The forearm receives the same transition as the wrist paint. No identity or appearance preset lookup is required.

A deep elbow bend can make a weighted bone matrix nearly singular. The renderer temporarily represents the affected point in its primary bone frame when the ordinary inverse becomes unreliable. It stages positions, normals and any temporary weights on the existing mesh, restores them before the next update or refit, and never writes the change back to the decoded asset. Read posed points with the skinned mesh’s `getVertexPosition` and apply `matrixWorld` for world coordinates. Geometry buffers read between updates can include a live pose, grip, contact or corrective. Use the original bind data for persistent measurements.

The elbow pass follows the built-in skin and fitted arm panels. A separate rigid prop still follows its anchor. A third-party panel with arbitrary topology does not automatically receive a bend contour. Continue to use the registered garment and contact APIs. The private renderer helpers are free to change.

## 7A · Covered skin and fitted garments

Visible triangles are a rendering choice. A built-in clothing mask no longer removes the underlying skin neighbourhood from the pressure and edge strain solver. Keep using the existing contact hooks. Do not add another collision mesh or unmask a surface just to receive pressure. Remap original torso slots after refinement when reading current geometry. A cut, an intentionally missing surface or a detached part still needs its own valid mapping.

A flexible fitted garment can pass a copyable `contact.skinVertices` array and material gains to `registerGarment`. See [fitted panel registration](INTERACTIVE-CLOTHING.md). No new registration is required for a body extension. Use synthetic points on clothed adults for diagnostics and keep session-specific contact data out of shared presets.

## 6Z · Correctives that span a joint

A `Rig3DSurfaceRegionSpec` can opt into `includeBackfaces: true` for vertex membership inside its ellipse and depth window. A closed joint can then compress its inside wall and support the outside arc with one corrective. Keep the depth window tight and taper the displacement in the fitted frame. The default still filters by orientation. This option does not change triangle cuts, materials, subdivision thresholds or rendering sidedness.

The built-in knee checks for skin in front of the pivot on both segments. A one-sided sample retains the compression-only response. A complete knee follows the fitted bend from 0.45 to 1.9 radians. Corrective deltas are millimetres, and influences are dimensionless. See `apps/web/src/lib/rig3d/leg-bend.ts` and `apps/web/test/leg-bend.test.ts`.

Integrations that copy named targets onto additional surfaces can supply `extraMorphBytes(id)` to `createTorsoSurfaceRegions`. It returns an upper bound in bytes per target, in addition to the usual position-only appendage reservation. Target IDs use the existing `region:corrective` form. Budget selection preserves rank and registration order. Count a geometry used by both a surface and its outline once.

Neighboring soft bodies with the same skeletal parent can overlap where the vertex already uses the parent and two limbs. When a fifth distinct influence would be required, the common share of the two springs returns to their shared parent. Both limb contributions survive. The stronger spring keeps its excess. This local approximation prevents a discontinuous switch between limbs without adding a fifth GPU weight.

## 6Y.2 · Quality options for welded surfaces

An indexed attachment may opt into a small local shape correction when using `repairWelds`. Supply one representative vertex ID per vertex. Assign the same ID to coincident UV twins, including poles. A weld touching the first root row is pinned. Do not merge points on opposite faces of a thin sheet.

```ts
const gridOptions = {
  repairWelds: weldIds,
  minimumFaceQuality: 0.067,
  normalWeighting: 'sqrt-area' as const,
};
```

Spread these fields into the normal `registerSkinAppendage` specification. `minimumFaceQuality` is a target for 4√3 times the area divided by the sum of squared edge lengths. The default is zero. Finite values are clamped to 0–0.15. Folds take priority. A fully pinned face cannot be repaired. The solver keeps the existing iteration and per-step movement limits, never changes topology and only visits a changed grid. Use a gentle target and verify the resulting shape and seam motion on the actual asset.

`normalWeighting` defaults to `'area'`. The `'sqrt-area'` setting gives narrow triangles more influence beside a broad face on the indexed dynamic path. It keeps separate UV vertices and the existing `finalizeNormals` hook. Unsupported layouts use the renderer's standard normal computation. Neither option adds persistent data.

## 6Y · Fitted support and live morphs

The shared rig computes a sparse residual for the compressed end of the authored chest field. It relaxes displacements in reference coordinates with area-weighted neighbours. Positive cup weights use the original target alone. A pair of source sites follows the same morphs as the surrounding skin. The anchor blends toward the fitted site on a shallow surface so a change of slope cannot switch the anchor to a neighbouring ridge. These are surface landmarks, independent of which attachments are registered.

Read anchors from the current attachment context after a topology change. An attachment that requires a minimum number of samples inside a small patch can request local core refinement through the existing region specification. Test its occupied footprint and normals at each detail level. Preserve the coarse budget and the fallback for an unsupported region. Add-on geometry and activation remain the provider's responsibility.

The residual is an evaluation detail. Use the registered visual fields for editing, interpolation and snapshots. Do not store its derived weight or map identity and pronouns to geometry. For a live shape edit the fitted fabric uses the new support over the same cut and skeleton. End a drag with the normal document commit and refinement pass.

## Shaping the support gradient

A port can soften a local crease by adding `hipSupportBandsMm` and `hipInwardHold` alongside `hipSupportMm`.

```ts
ctx.registerPort({
  ...myPort,
  hipSupportMm: { x: 140, y: 190, z: 130 },
  hipSupportBandsMm: [{ x: 65, y: 80, z: 30, offsetY: -90, offsetZ: 60, amount: -0.1 }],
  hipInwardSupportMm: { x: 200, y: 210, z: 160 },
  hipInwardHold: 0.6,
});
```

Use positive finite radii and model-axis offsets from the port origin in millimetres. Each band adds a signed amount in [−1, 1] times a Gaussian of squared normalized distance. The sum tapers at the edge of the original main and front footprints and is clamped to [0, 1]. Bands are evaluated on bind and repaint. They cannot enlarge the original footprint.

The extra inward volume normally fades from −0.40 to −0.12 radians of abduction. A hold fraction in [0, 1] retains part of the extra influence through forward flexion, fading from −0.08 to +0.20 radians. Normal and held values combine by maximum. Both are bounded by the existing pose response and release fully on spread. Omitted fields preserve earlier behavior. Inspect a motion through neutral on both sides before increasing the hold. Use the hip support tests to check conservation, repaints and disposal.

## Animation Lab inspection and preview

Choose a still under Body & Poses to stop sequence playback. In Orifices, Preview target lists the inspection ports on the active rig. Select Track front, Track angle or Macro to follow a moving surface. Whole figure restores ordinary framing. Changing an attachment, clothing or permission can remove a target. The camera then falls back to the figure.

Use the existing rig inspection port hook to expose an eligible surface with its posed center, normal and size. Always return no port when access is unavailable. The camera consumes the current anchor each frame and leaves the authored pose, history and save alone. Restore the camera up vector on leaving the view. Test pivots, unsupported anchors and port depth with apps/web/test/stage-preview.test.ts.

Recessed meshes carry a normalized byte portDepth attribute. The STUDIO_CAVITY material variant attenuates interior light without writing over the surface color or film. The skinned outline expands once and tapers off during inspection. In the solo Lab floor view the shadow follows the hands and feet. It provides a depth cue only and does not constrain the rig or change contact detection.

## Pose support for skin near a hip

A port can request a local correction when a rotating thigh would carry nearby skin into its opening. For example, use `ctx.registerPort({ ...myPort, hipSupportMm: { x: 85, y: 140, z: 120 } })`. These are the three radii of an ellipsoid in model axes at the port's rest origin. Choose positive finite millimetres that cover the affected skin. Omit the field for ordinary skinning. A missing port, invalid radius or missing thigh binding leaves the correction inactive.

The binding uses the strongest zone at each rest vertex. Support is full inside half the radius, then fades smoothly to zero at the boundary. Each leg responds separately to flexion and inward movement in radians. Spreading the leg releases the flexion response. At most 98% of the local thigh influence moves to the hip. A vertex without a hip influence can lend an exactly zero-weight slot while loaded. On release the rig restores its original bone index. Other influences, including spring bones, stay in place. Vertices with four occupied slots and no hip keep their existing paint.

For strong inward rotation a port can also set `hipInwardSupportMm` alongside `hipSupportMm`. Use the same three positive, finite radii. The rig smoothly blends in any additional coverage between 0.12 and 0.40 radians of inward movement independently on each side. This field only extends the base zone. Overlapping zones use the strongest coverage at each endpoint. A missing or invalid extra zone leaves the base response intact.

The rig applies this after soft-tissue painting and before attachment edges sample the posed skin. The binding caches rest weights for each mesh, skips repeated inputs and releases them on removal. A new skin-weight attribute version from the host means a complete repaint. Always supply the full uncorrected weights when repainting. If you reassign slots, refresh the complete index attribute with its matching weights and mark both attributes for upload. A topology rebuild recreates the binding. The option changes no save fields or access policy.

### Relief across a crease

When opposing vertex normals would pull a sculpt through itself, supply an optional `heightFrameMix(u, v)` callback on the surface region. The same tangent coordinates in millimetres feed the height and direction functions. Zero follows the individual vertex normal. One follows the shared normal of the footprint. Intermediate values blend the two displacement vectors linearly, so the resulting length can be shorter on a sharp bend. Values clamp to the unit interval. Missing, nonfinite or throwing hints leave the ordinary displacement intact.

```ts
ctx.registerSurfaceRegion?.({
  ...myRegion,
  heightFrameMix: (u) => Math.exp(-((u / 12) ** 2)),
});
```

The rig bakes this field at rest before the geometry stages and fold repair. It introduces no per-frame callback. Rebuild the region when changing the field. See `apps/web/test/surface-regions.test.ts` for the interpolation and fallback checks.

Use `apps/web/test/hip-support.test.ts` for the neutral fixture. Test both short transitions and held poses in your mod. A wide support area can limit natural motion, so check neighbouring folds and the blend at the boundary.

## Wall orientation and curved openings

The builder derives wall winding from the orientation of the local surface frame. It uses that direction throughout the channel and reverses the shared rim edge on the skin side. This avoids independent face flips when a short, curved triangle points across the centreline. Keep a consistent angular parameter around each cross-section. A valid closed wall has two faces at every wall edge, traversing it in opposite directions, including at the cap and rim.

Test attachment motion on the deformed mesh. A good bind pose alone cannot validate a deep bend. Check nonadjacent faces within the wall, the wall against nearby openings and the wall against external skin separately. Mark any interval with different vertex indices as a topology change before interpolating.

## Moving skin around narrow ports

A `Rig3DPortSpec` can request `skirtRadiusMm` to leave room around a narrow rim that expands with contact. Choose a positive radius in millimetres, within the region footprint. The cut uses at least this radius on each axis, clamped to 3–25 mm. The solver keeps its own rest dimensions and tissue limits. Omit the field to retain the standard cut and deformation.

For example, a mod can call `ctx.registerPort({ ...myPort, skirtRadiusMm: 18 })`. With this option the surface writer limits extra rim displacement relative to angular spacing and carries surrounding skin outwards as the aperture opens. A coarse circumference of 16 samples or fewer uses at most one intermediate row to preserve the triangle budget. Higher resolutions can use three. These rows share the host mesh. Query `handle.vertexRange()` again after detail changes. Check the handle status before using the range and release the port and its region on failure or unmount.

Use the body port tests to verify contact motion and the shared edge. Extensions should also check their posed meshes against nearby surfaces across supported detail levels.

See [the Studio editing API](STUDIO.md) for searchable controls, transaction history, property migrations, opt-in sharing and a [minimal field extension](../examples/body-mods/fin.js).

The core repository ships as the clean **LifeSim Base Edition** (outfits, athletic wear, work uniforms, and studio basewear) with full trans, cis, nonbinary, and intersex identity configuration plus endocrine / 28-day cycle / HRT simulation.

Third-party fantasy, cybernetic, anatomical, or alternate-edition packages plug into Base Edition cleanly through three public extension APIs—keeping Base releases small, neutral, and conflict-free while external add-ons can live on separate Git hosts (e.g., **gitgud.io**, **itch.io**, or self-hosted **Forgejo/Gitea**). Characters under 18 remain protected at all times by `ADULT_AGE = 18` in `packages/engine/src/safety.ts`.

---

## 1. Edition Add-Ons (`registerEditionAddon`)

External add-on scripts can register an optional edition overlay via `registerEditionAddon` (or `globalThis.__LIFESIM_MOD_API__.registerEditionAddon` at runtime). Any add-on with `ageGate` requires an explicit opt-in confirmation from the player inside **Settings → Display** or **Character Studio**:

```ts
import { registerEditionAddon } from '@lifesim/bundled';

registerEditionAddon({
  id: 'example.alternate-edition',
  label: 'Alternate Anatomy Edition',
  description: 'Optional external edition package.',
  ageGate: 18,
  anatomyFieldLabel: 'Anatomical & reproductive profile',
  anatomyOptions: [...],
  extraWearModes: [{ id: 'figure', label: 'Figure Preview', dressState: 'uncensored' }],
  promptPolicy: 'relaxed',
});
```

---

## 2. Custom Anatomy Metadata (`registerAnatomyExtension`)

```ts
import { registerAnatomyExtension } from '@lifesim/bundled';

registerAnatomyExtension({
  id: 'my-mod.fantasy-traits',
  label: 'Fantasy & Cybernetic Traits',
  description: 'Optional extra anatomy fields rendered in Identity & Health.',
  adultOnly: false, // Set true to activate only when an age-gated EditionAddon is enabled
  fields: [
    {
      key: 'horns',
      label: 'Horn style',
      kind: 'select',
      options: [
        { id: 'none', label: 'None' },
        { id: 'antlers', label: 'Woodland Antlers' },
        { id: 'ram', label: 'Curved Ram' },
      ],
      defaultValue: 'none',
    },
    {
      key: 'cyberArm',
      label: 'Synthetic Left Arm',
      kind: 'toggle',
      defaultValue: false,
    },
  ],
});
```

Values chosen by the player persist on `IdentityAnatomyProfile.customAnatomy` via replay-safe `identity.anatomy.update` events.

---

## 3. Custom SVG Rig Layers (`registerRigBodyLayerHook`)

Every live character preview (`CharacterWizard`, `LookStudioModal`, `WorkoutStage`, `UniversalMinigameStage`, and `CutscenePlayerModal`) renders through `rigPaletteFromVisualSpec` and `characterRigPaletteOf`:

```ts
import { registerRigBodyLayerHook } from '@lifesim/bundled';

registerRigBodyLayerHook({
  id: 'my-mod.horn-layer',
  adultOnly: false,
  resolveLayers({ game, who, spec, dressState, context }) {
    return [
      {
        id: 'horn-crest',
        slot: 'accessory',
        shape: 'path',
        attrs: { d: 'M-10,-80 Q-16,-98 -4,-102', stroke: '#cbd5e1', 'stroke-width': 3, fill: 'none' },
      },
    ];
  },
});
```

- `dressState` is `'clothed'` by default across Base gameplay or `'basewear'` in Studio preview; enabled edition add-ons can also provide alternate `dressState` modes such as `'uncensored'`.
- `anchor` (optional) can be `'chest'`, `'hips'`, `'torso'`, or `'head'` to position declarative layer coordinates relative to the live character's computed skeleton geometry.
- `ctx` also provides `actorAge` and `customAnatomy` so add-ons respect `ADULT_AGE = 18` and custom anatomy preferences cleanly.
- Pre-load scripts running before `mount(App)` can push initializers into `globalThis.__LIFESIM_PRELOADED_ADDONS__`, or run after boot via `globalThis.__LIFESIM_MOD_API__`.
- **Versioned Mod Bridge (`MOD_API_VERSION = 1`)**: `globalThis.__LIFESIM_MOD_API__` exposes `MOD_API_VERSION`, `isModApiCompatible(minVersion, maxVersion?)`, `editionAddonsOf()`, `isEditionAddonEnabled(id)`, `setEditionAddonEnabled(id, enabled)`, `activeEditionAddon(age?)`, and `isAdultHooksAllowed(age?)` alongside all registration hooks.

### Animation Library clips

`registerRig3DAnimationHook` clips appear automatically in **Animation Lab → Library**, alongside built-in body and oral layers. Use a stable, namespaced `id`. Optional `category` (`body`, `oral`, `prop`, or `contact`), `description`, `source`, `tags`, and `cameraPreset` metadata improves discovery and preview framing; existing clips that only provide `id` and `label` continue to work. Selecting a clip toggles only the add-on animation layer, leaving the selected body and oral layers intact.

```ts
globalThis.__LIFESIM_MOD_API__.registerRig3DAnimationHook({
  id: "my-mod.wave",
  label: "Friendly wave",
  category: "body",
  description: "A short greeting gesture.",
  source: "My Animation Pack",
  tags: ["greeting", "gesture"],
  cameraPreset: "upper",
  apply(frame) {
    // Apply additive motion using frame.bonesByName and frame.elapsedSeconds.
  },
});
```

Unregister with `unregisterRig3DAnimationHook(id)` when the add-on is removed. Add-ons provide their own registration and clip implementation; the base UI discovers them only through the mod bridge.

## 4. Torso Surface Regions (`registerSurfaceRegion`)

3D attachment hooks can sculpt a small area of the skinned torso itself, so detail moves with skinning and never floats like an overlay mesh. Call `ctx.registerSurfaceRegion(spec)` from a `registerRig3DAttachmentHook` mount and dispose the returned handle on unmount. A region has an elliptical footprint on the skin, measured in millimetres in the anchor's tangent frame, and can add:

- **Local refinement** (`refineLevels` 0–3): midpoint subdivision from about 20 mm edges down to about 2.5 mm, with a crack-free transition band. The **Anatomy Detail** display setting caps it (Low 2, Medium/High/Ultra 3), and live rigs rebuild when the setting changes. Regions with `height` or `relax` default to curvature-adaptive refinement; use `refine: 'uniform'` for an explicit uniform density request or `refineCore` to force a dense centre.
- **Height** (`height(u, v, signals)` → mm): a signed relief along the skin normal, baked into the rest shape and faded at the footprint rim.
- **Relax** (`relax` 0–1): pulls the base skin toward a smooth surface fitted over the footprint before heights apply, so a small modelled feature under the region (a neutral body's own dome) does not stack with yours. The fit follows the skin around the feature (the footprint's outer part counts most), so the surrounding curve continues through the centre instead of flattening into a cap; it works best when the curve under the region is broad compared to the footprint. Skin that stands more than 0.8 mm proud of the fit counts less, so an off-centre feature does not lift the curve, and the blend fades over the outer 45 % of the footprint. Skin folded or creased over itself is unfolded in the tangent plane first; creased vertices facing away from the region still join it when most of their neighbours do, and in the inner half of a relax region every vertex joins and every triangle is unfolded whichever way it faces (a modelled knob's walls and pinched underside). Heights then apply along the relaxed skin's normals. Relax lowers skin by up to 12 mm but lifts it by at most about 8 mm, so surfaces under the skin are never pulled through. Set `relaxConvex: true` for a feature on skin that bulges outward: a crease or hollow next to the feature can otherwise bend the fit into a dish, so the skin sinks where the feature was. With it, any inward curve in the fit is straightened, and the region lifts skin up to about 13 mm, so a deep modelled hollow beside the feature is filled completely instead of leaving a step. For a large footprint whose skin curves differently across it, add `relaxSurface: 'thin-plate'`: the fit is then corrected by a thin-plate spline of what it misses in a band just inside the rim (0.78–1 of the radius), so the relaxed patch meets the surrounding skin in height and slope instead of reading as a flatter disc with a ring at its edge. It needs skin all the way round the rim band; otherwise the quadratic is used. `relaxSurface: 'low-pass'` fits no surface at all: it removes only detail narrower than `relaxScaleMm` (default 7 mm), keeping slopes and curvature (a local quadratic fit), so a modelled knob and the crease beside it go while a breast's dome, a broad mound or a muscle edge under the footprint keeps its shape, summit included. It hands back to the skin over a wide, smooth band (from 35 % of the radius out), so nothing it removed reappears as an arc at the rim. With `relaxConvex` it also never dips below a convex fit of the rim: skin in a valley under a muscle edge is lifted to the chest's curve, blended without a kink.
- **Tint** (`tint: [{ colorHex, weight(u, v) }]`): pigment layers that the skin shader blends in every art style.
- **Correctives** (`correctives: [{ id, delta(p, u, v, frame), driver(signals), priority? }]`): pose-driven GPU morph targets. `delta` returns a model-space offset in mm, and `driver` returns the influence for the current pose, which must be 0 at rest. If a preset cannot keep every corrective, higher `priority` survives first and ties keep registration order.

Anchors are `'pelvisAnterior'`, `'pelvisInferior'`, `'pelvisPosterior'`, `'perinealBridge'`, `'chestL'` and `'chestR'`, or any rest-pose `THREE.Vector3`. `chestL`/`chestR` sit on the body's own small modelled knob on the chest mound, at any chest size, so a detail centred there replaces it rather than landing beside it (pass `normal` too, or the nearest torso normal is used). In the tangent frame, `u` points to the character's left and `v` toward the head, or anterior where the normal points straight down. `ctx.getPoseSignals()` reports hip flexion, abduction, pelvic tilt, `cleftSpread01` and `thighGap01` each frame. Core ships one anatomy-neutral corrective, `core.gluteal-cleft`, which opens the gluteal cleft with hip flexion and abduction.

Refinement only appends vertices: every original torso vertex keeps its index, `ctx.torsoVertexRemap()` is the identity, and `deformTorsoVertices` keeps working. Regions marked `adultOnly: true` return `null` for characters under 18.

**Shaped skin and clean triangles.** A static sculpt (`ctx.deformTorsoVertices(id, fn, { pointwise: true })`) that moves each vertex by a pure function of its own rest position is *pointwise*. Base can then evaluate it at new points, and adaptive refinement splits a triangle wherever the sculpt bends the skin more than 0.3 mm away from the triangle's corners. A large shape is then drawn with fine triangles where it curves and its silhouette stays smooth, inside the same per-preset budgets. A region with `retriangulate: true` also flips edges to a Delaunay layout judged on the sculpted skin, which removes long slivers and fans. Flips never fold or crease the skin, never cross into another relax region, and never lower a triangle's rest shape quality much. Refinement never cuts an edge under 0.8 mm (`MIN_REFINE_EDGE_MM`). An appendage spec with `smoothUnderRoot: true` levels the skin under its root onto a quadratic fitted to the ring around it, so no pit or groove shows around the root. In outlined art styles, the torso's ink hull fades out around every appendage root (it comes back when the appendage is removed), so the root never shows ink flecks.

**Checking that a feature sits right.** Give a region `auditBulge: { innerMm, excludeMm? }` and its entry in the mesh-quality report gains `bulge`: whether the disc of `innerMm` round its centre (leaving out `excludeMm`, such as an appendage's root) rises above, follows or caves below the skin round it, measured on the shape as drawn. `riseMm` is its mean height above the surrounding skin carried on over it (fitted out to 1.8 × `innerMm`), and `diskSagMm`/`ringSagMm` how domed the disc and its surroundings are. `bulgeVerdict(report)` flags `low` (more than 0.3 mm below) and `flat` (less than half as domed as curved skin round it). `rig.inspectSurfaceBulge(regionId, options)` measures any region on demand, and the Lab's readout names the lowest audited centre. Measuring changes nothing.

**Seeing smoothness.** The stage's view bar has two inspection views besides Normal. **Zebra** draws reflection stripes: on smooth skin they run in even bands; a flat spot widens a band, a dent pinches it into a loop, a crease kinks it. **Curvature** colours domed skin warm, dished skin blue and flat skin pale, so a disc flatter than the skin round it shows as a pale patch. `createIsophoteMaterial()` and `createCurvatureMaterial()` are exported for your own scenes.

**Checking mesh quality.** `rig.inspectMeshQuality(regionId?)` counts, over the skin or one region, folded triangles (facing against their vertex normals), slivers, edges under 0.4 mm, vertex normals that disagree with their faces, and creases over 40°. Triangles hidden under appendage roots are counted apart as `covered`. Without an id it also breaks the counts down per region. **Animation Lab → Overlays & inspection** shows the same report. `inspectMeshQuality(geometry, options)` is exported for your own meshes.

```ts
globalThis.__LIFESIM_MOD_API__.registerRig3DAttachmentHook({
  id: "my-mod.birthmark",
  mount(ctx) {
    const region = ctx.registerSurfaceRegion?.({
      id: "my-mod.birthmark",
      anchor: "pelvisAnterior",
      centerOffsetMm: { u: 40, v: 30 },
      radiusMm: { u: 18, v: 12 },
      refineLevels: 1,
      tint: [{ colorHex: "#8a5a44", weight: (u, v) => Math.exp(-(u * u + v * v * 2) / 90) * 0.7 }],
      height: (u, v) => -0.4 * Math.exp(-(u * u) / 6 - (v * v) / 120), // a faint linear scar
    });
    return { dispose: () => region?.dispose() };
  },
});
```

### Independent shapes and timelines

The visual spec stores optional strings `chestContourPct` and `pectoralPct` (0–100) and `frameBlendPct` (−100 to 100). The palette carries numbers. Legacy saves use their old preset defaults until edited. An explicit frame stays fixed across contour edits. The frame changes the whole rig, including the face. Body frame presets and the visual frame slider are separate from the identity record. Existing namespaced mod targets still take precedence.

In the wizard's body step, Look Studio or Animation Lab's Character tab, open **Transition timeline**. Save a named look, change the shape and save the next. Click a saved look to return to it. **Update** replaces one with the current settings and uses the name box if filled in. The slider blends by position between consecutive looks. There are no required identities, medical inputs, fixed intervals or required endpoints.

The editor keeps up to 32 looks in memory. Save a version 3 appearance file before closing. Import appends validated keys. Only the applied draft enters game saves. See the [Studio guide](STUDIO.md#phase-5-appearance-and-animation-timelines) for file versions, public and private tracks, eligibility, timing and undo. Try [companion looks](../examples/body-mods/companion.timeline.json) with the example mod, or [outfits](../examples/body-mods/outfit.timeline.json) in Base. The file contains labels. Age, names and pronouns stay outside the sequence.

An `AnatomyModExtension` can declare `shapeSteps` with a selector `key`, a list of participating `fields` and ordered `choices`. Give each choice an `id` matching a selector option, a short `label`, a `description`, a 0–100 `contour` and `values` keyed by the extension's field names. Declare the selector and every participating slider or choice in the extension. Use numeric values to interpolate between defined endpoints. Categorical values switch at the curve midpoint. Supply both endpoints to animate a track. Use `preserveShapeDefaults` for inferred choices that should remain fixed when another property changes. Keep unrelated settings outside the field list. Only active extensions can supply stages. A timeline with unavailable fields requires its original mods.

### Smoothing a sculpted area

Two independent settings on a surface region are off by default. Use `normalSmoothing(u, v)` for a shading transition. It accepts local millimeters and returns a strength from 0 to 1. The filter shares normals across UV seams and reduces blending across sharp bends. Keep it weak near intentional creases or raised detail.

Use `skinSmoothing: true` when a sculpt compresses edges near a moving joint. Once per rebuild the rig redistributes existing influences along short edges, fades small weights and normalizes each weld before applying spring weights. The effect tapers at the footprint rim. It keeps the four-weight limit and the rest shape. Check close-fitting clothing and joint motion after enabling it.

### Anatomy Detail budgets and attachment sizing

Each preset bounds the whole body's additional surface geometry and morph storage. Port openings/canals and visible skin appendages spend from the same triangle allowance as region refinement; hidden or unmounted attachments reserve nothing.

| Per-preset limit | Low | Medium | High | Ultra |
| --- | ---: | ---: | ---: | ---: |
| Extra triangles | 3,000 | 8,000 | 20,000 | 45,000 |
| Appendage rings × radial segments | 6 × 12 | 9 × 20 | 12 × 28 | 16 × 36 |
| Morph correctives | 12 | 24 | 40 | 64 |
| Morph texture memory | 8 MiB | 16 MiB | 32 MiB | 64 MiB |
| Micro-relief slots | 1 | 2 | 2 | 2 + antialiasing |
| Skin-mark atlas (reserved) | 512 px | 1024 px | 2048 px | 2048 px |
| Body-hair tier (reserved) | `tint` | `shells3` | `cards-near` | `cards+shells` |

Read `ctx.style.detail.appendageSegments`, `reliefSlots` and `level` when building attachment geometry. The sizing object is updated in place when the preset or distance LOD changes; rebuild only the affected attachment and dispose its old geometry. Region correctives over the cap produce one warning. Appendages alone exceeding the triangle budget produce a separate warning.

Studio focus raises the smallest containing region by one level, within the whole-body budget. Focus and LOD rebuilds are throttled to one per 400 ms; distance LOD enters beyond 2.5 m and leaves under 2.0 m. Auto detail uses a 2 s median frame-time window, steps down above 20 ms and recovers after 10 s under 12 ms. `rig.getAnatomyFrameStats()` and `rig.getDetailState()` expose the same costs and state shown in **Animation Lab → Overlays & inspection**.

## 5. Body Ports, Contacts, Objects & Hands (`registerPort`)

A **port** is an opening in the torso skin with a canal behind it: any opening a mod defines, from a piercing channel to a medical stoma. Base ships no anatomy, only the machinery and an anatomy-neutral test port. Register a port from an attachment hook, inside a surface region you registered first:

```ts
globalThis.__LIFESIM_MOD_API__.registerRig3DAttachmentHook({
  id: "my-mod.port",
  mount(ctx) {
    const region = ctx.registerSurfaceRegion?.({ id: "my-mod.region", anchor: "pelvisAnterior", radiusMm: { u: 30, v: 35, depth: 40 }, refineLevels: 2 });
    const port = ctx.registerPort?.({
      id: "my-mod.port",
      regionId: "my-mod.region",
      rim: { restWidthMm: 10, restHeightMm: 6, shape: "ellipse" }, // or 'slit' / 'puckered' (pleats, pleatDepthMm)
      canal: {
        lengthMm: 50,
        maxLengthMm: 65, // how far the end can tent
        restRadiusMm: (s) => ({ a: 4, b: 3 }), // s = 0 at the rim … 1 at the end
        maxRadiusMm: (s) => 22,
        closedEnd: false, // true caps the canal with an apex; centerline?(s) bends it
      },
      tissue: { elasticity: 0.8, restingTone: 0.5, damping: 0.3, recoverySec: 1.5, friction: 0.5 },
      materials: { canalHex: "#c98a8a", deepHex: "#a86a6a", wetness: 0.5 },
    });
    return { dispose: () => { port?.dispose(); region?.dispose(); } };
  },
});
```

- **Geometry.** The rim is cut into the region's skin and welded watertight: the canal's ring 0 is the rim ring itself, and up to three skirt rings resample the removed skin between the rim and the cut, so curvature and texture carry on unbroken. The only open edge is the canal end, unless `closedEnd` is set. Canal triangles form a second material group on `torso_skin`, the character's own skin shader coloured by the port's tints. The canal is skinned to the hips and blends toward the rim skin (thighs) near the opening. Rings × radial samples come from **Anatomy Detail** (`canalRings` × `canalRadial`: 10×16 on Low up to 32×48 on Ultra) and rebuild live. `handle.status` is `'ready'`, `'missing-region'` or `'cut-failed'`; a failed cut leaves the skin untouched.
- **Contacts.** `handle.setContacts(contacts, channel)` replaces one channel's contacts, and the solver sees the union of all channels. Finger hands use `fingers:<source>`, the orifice controller `controller` and scenes `scene`, which is how two hands, a hand plus an object, or several mods share one port. A contact is `{ id, kind: 'finger' | 'object', depthMm, angle?, pullMm?, hook?, radiusMm?, profile?, rollDeg?, axisOffset? }`. Angles are in radians around the rim, with 0 = +u and π/2 = +v. A negative depth rests a fingertip on the skin beside the opening.
- **Solver.** Every canal ring is a polar radial field (`contact-solver.ts`):
  - a rest-tone spring, with clench and voluntary opening;
  - exclusion by finger capsules (8 mm by default) and object cross-sections, with taut tissue spanned between them (convex fill), so spread fingers stretch toward their angles;
  - hook pulls, strongest at the rim;
  - axial smoothing between rings;
  - viscoelastic recovery that returns fully to rest within `recoverySec`;
  - rim drag along the stroke from friction × (1 − wetness);
  - the `maxRadiusMm` cap, with tension rising steeply past 85 % stretch;
  - tenting of the canal end up to `maxLengthMm`.

  `handle.getMetrics()` reports `apertureMm { w, h }`, `depthMm`, `lengthMm`, `tensionPct`, `stretch01`, `contacts` (with `stopped` when a flange or oversize section holds an object back) and `endContact` / `endForce01`. The solver and vertex write for a port take well under 1.5 ms a frame.
- **The mouth** joins as an adapter (`id 'mouth'`) with the same contact API over the existing oral rig: contacts open the jaw and lips through the oral pose, and no mesh is rebuilt.

### Object profiles: any shape

An object is a profile: `section(sMm) → { a, b }` (the half-axes of an elliptical cross-section at distance `sMm` from the tip), plus optional `centerOffset(s)`, `rollAt(s)`, `rigidity` (0..1: how much tissue tone squeezes it), `vibration { hz, amplitudeMm }`, `flaredBase` and `tipStyle`. The solver wraps the canal around the section at every depth, within 0.5 mm. The built-ins are neutral: `finger-capsule`, `cylinder`, `tapered`, `oval`, `bead-chain`, `ribbed`, `speculum-dilator`, `bulb-stop`, `curved` and `flat-blade`. Register more as code or as JSON:

```ts
api.registerRig3DObjectProfile({
  id: "my-mod.knotted-rope",
  label: "Knotted rope",
  lengthMm: 160,
  stations: [{ sMm: 0, radiusMm: 5 }, { sMm: 30, radiusMm: 9 }, { sMm: 45, radiusMm: 5 }, { sMm: 160, radiusMm: 5 }],
  // optional: a/b per station for ovals, curveDeg + curvePlaneDeg, twistDeg, ribs { pitchMm, depthMm, fromMm, toMm },
  // rigidity, vibration, flaredBase, tipStyle: 'round' | 'taper' | 'blunt', colorHex, category, tags, adultOnly
});
```

Stations are joined by a monotone cubic, so the shape never overshoots between them, and untrusted JSON is clamped (`normalizeObjectShapeSpec`). Built-in ids can't be replaced. `ctx.registerObjectProfile(profileOrShape)` does the same from an attachment hook and returns an unregister function. Orifice props pick a profile with `objectProfileId`; the older `kind` / `diameterMm` props map onto an equivalent profile, so existing props keep their shape.

### Hands: self and examiner, one or two at a time

`rig.setPortFingers(source, spec)` puts a hand on a port. The sources are:

- `self-left` / `self-right`: the character's own arm reaches with 2-bone IK and the distal finger bones curl or extend. A port out of reach gets a shallower depth, and `reachable: false` in `rig.getPortFingers()`.
- `examiner-1` / `examiner-2`: a lightweight hand that rides the pelvis and wears the character's skin shader, or a nitrile glove with `gloved: true`.

A spec has `fingerCount` 1–4, an optional `thumb` on the rim, `spread` (`together`, `scissor`, `V-spread`, `ring` or `hook-pull`), `depthMm`, `pullMm`, `rollDeg` and `hook`. `twoHandStretch(portId, opts)` returns a mirrored pair (rolls r and r + 180°) for two hands stretching one port from opposite sides. Pass `sources: ['self-left', 'self-right']` for the character's own hands. Without the rig, `fingerContactsFor(spec)` gives the same contacts to pass to `handle.setContacts(…, 'fingers:my-mod')`.

### Scenes: any situation as data

`applyPortScene(rig, json, { actorAge })` applies a versioned JSON scene: per port, `openPct` / `clenchPct` / `wetness` / `action`, `hands`, `objects` (a `profileId`, or an inline `shape` registered as `scene:<sceneId>:<shapeId>`, plus `depthMm`, `rollDeg`, `pitchDeg` / `yawDeg` and `motion { kind: hold | stroke | pulse | twist | circle }`) and raw finger `contacts`. The scene replaces the contacts of the ports and hands it names and takes off hands it doesn't use. Its result lists what it applied and what it refused, with reasons. `normalizePortScene` validates untrusted JSON (AI output, saves, mods) without applying it. The same scene format covers a clinical inspection, a piercing aftercare check or any add-on situation.

### Age gate and the Base / add-on split

Ports, contacts, object profiles, shapes, hands and whole scenes accept `adultOnly: true`. For a character under 18, or with no enabled 18+ edition, `registerPort` returns `null`, adult contacts are dropped on every channel, adult profiles are invisible even when a caller asks for them, `setPortFingers` refuses and scenes report each refusal. The rig enforces the gate itself, so a misbehaving caller can't bypass it. Base stays anatomy-neutral. Explicit ports (pelvic anatomy) and explicit object presets belong in an add-on and are registered there as `adultOnly`.

## 6. Soft Tissue & Skin Contacts (`registerSoftBody`, `addSkinContact`)

Skin bounces with motion, dents under fingers, stretches when pulled and passes tension into the tissue around it. Everything is GPU-skinned: no per-frame CPU pass over the torso.

### Soft bodies: spring bones

`ctx.registerSoftBody(spec)` adds one spring bone under `spec.parentBone` and paints an ellipsoid of skin weights onto it. The new weights blend into the existing four influences and are renormalised. A spec (`Rig3DSoftBodySpec`) has:

- `id` and `parentBone`: registering an existing id (`chestL`, `gluteR`, ...) replaces that body;
- `anchor`, the rest centre of mass in torso bind space (metres), with an optional outward `normal`;
- `radiusMm { u, v, depth }`, the size of the painted ellipsoid;
- `massKg`, plus `stiffness` and `damping`, each a number or a per-axis `{ x, y, z }`; `dampingForRatio(k, m, ζ)` gives c from a damping ratio;
- `maxOffsetMm`, a soft clamp that eases in from 75 % of the limit;
- Optional `maxPaintStrain` limits the estimated slope of displacement across a spring’s ellipsoidal paint. For example, set it to `0.4` to reserve space for skeletal movement and chained bodies. The shorter of the two tangent radii controls the limit. A rotational body with a nonzero `surfaceDepthMm` has extra leverage at the skin, so its allowed anchor travel decreases. `softTravelLimitMm(spec)` returns the effective limit. Omit this field for the previous behavior. The estimate assumes a locally flat patch and an undisturbed falloff. Check actual posed triangles as well.
- optional `rotational`, which swings the tissue about its root instead of only sliding it;
- optional sphere `colliders` on other bones (upper arms against the chest, thighs against the glutes), `region` (`chest`, `glutes`, `belly`, `thighs` or `other`), `paintBones` and `adultOnly`;
- optional `parentBody`, the id of a registered body to chain under. The new spring bone hangs from that body's spring bone, so it rides the parent's swing and adds its own smaller, faster follow-through. Its painted weight comes only out of the parent body's share, so the skin around it keeps moving with the parent. Register the parent first. Removing or replacing the parent removes the chained body too, so register it again after replacing the parent. `getSoftBodies()` reports `parentBody`.

The solver is a semi-implicit spring/damper at a fixed `softTissueHz` with interpolation. It is driven by the parent bone's world acceleration and by gravity in the parent's frame, so tissue sags correctly lying down, on all fours or upside down. It settles in under 1.5 s and stays stable from 20 to 144 fps. The handle's `sampleLocal(restLocal, outPos, outQuat)` lets a mesh parented to the parent bone (a nipple, a piercing) follow the skin exactly; `update(patch)` changes parameters live and `dispose()` restores the original weights.

Base ships neutral presets: `chestL` / `chestR` (mass scales with chest size, flat for a flat chest), `gluteL` / `gluteR`, `belly` and `innerThighL` / `innerThighR`. Anatomy Detail `softTissueHz`, `softTissueBodies` (`breasts-glutes` or `all`) and `softTissueColliders` change live. `rig.setSoftTissueSettings({ secondaryMotion, jigglePct, firmness })` sets jiggle 0–150 % (100 % natural) and firmness per region. `Settings → Display → Secondary motion` turns it off, and so does reduced motion (the Display setting, or the device's under `system`). `rig.getSoftBodies()` reports each body's offset and state.

### Skin contacts

`rig.addSkinContact(contact)` presses, grabs, pinches or pulls the skin. A `Rig3DSkinContact` has an `id`, a `mode` (`press`, `grab`, `pinch` or `pull`), a `worldPoint` and `normal` (or `space: 'model'` for bind space), `radiusMm`, `depthMm`, `pullVector` (mm, for `pull`), `recoverySec`, `source` and `adultOnly`.

- A press is a Gaussian dent with a bulge ring that preserves volume within 10 %.
- A grab dents under each finger and the thumb and bulges between them.
- A pull drags the skin tangentially with an exponential falloff.
- Released contacts ease back to rest over `recoverySec`.

Spring bones take the low-frequency push, and the surface takes the local dent. Finger effectors outside a port and palms add contacts automatically; `rig.clearSkinContacts(source?)` releases them. Anatomy Detail `maxSkinContacts` caps how many act at once (0 turns them off). `rig.resolveSkinSite(name, offsetMm?)` returns a named site's point and normal: `belly`, `sternum`, `chestL`/`R`, `gluteL`/`R`, `innerThighL`/`R` and the pelvic anchors.

### Contact with objects and other bodies

Scenes can place solids against the body (T-2548). `rig.setSceneColliders(source, colliders)` replaces that source's list; pass `[]` to clear it. Each `Rig3DSceneCollider` has:

- an `id`;
- a `shape`: `sphere`, `capsule`, `cylinder`, `box` (a rounded box when `radiusMm` > 0) or `plane`. Sizes are in mm; capsules and cylinders run along local +Y, and a plane faces +Y;
- a `matrixWorld` (rigid, in metres);
- optional `regions` (soft-tissue groups it meets), `skin: false` (push the springs only) and `adultOnly`.

A solid does two things:

- **Pushes the springs.** Soft-tissue springs are pushed out of it, measured from the skin when the body sets `surfaceDepthMm`; a body's own bone colliders can take a `shape` and `rotationDeg` too.
- **Shapes the skin.** Where it meets the torso, it adds a `'shape'` skin contact. Skin inside the solid moves onto its surface with a 2 mm soft edge: a capsule leaves a groove along its length, and a box leaves a flat bed. Skin just outside it rises a little, so the push looks like soft tissue giving way rather than a dent punched in. Only skin facing the solid moves.

Bodies that list each other in `collidesWith` press together instead of passing through; for example, the chest pair does this when squeezed from the sides. Overlap they already have at rest is the baseline. Past it, both are pushed apart equally, and each one's skin flattens against the plane between them. `softTissue.pairContacts()` reports these contacts.

The Lab's held prop counts as a collider while it shows. `contactObjectShape`, `contactObjectAt`, `sidePressColliders` and `createColliderPreview` are the helpers behind Animation Lab → Soft tissue → **Contact objects**. The shapes' signed distances are exported as `colliderSignedDistanceMm` and `placedSignedDistanceMm`.

A stretched port rim spreads tension into its surface region, drawing the skin toward the opening and flattening folds, and relaxes over the port's `recoverySec`. Port scenes may carry `skinContacts` (`{ id, mode, site, offsetMm, radiusMm, depthMm, pullMm, recoverySec, adultOnly }`), and a scene may contain only skin contacts.

### Stretch-aware skin

Each touched or port vertex writes a `skinStretch` attribute: edge length against rest, signed, plus contact intensity. The skin shader (every art style, and `createMatchingSkinMaterial` for canals) reads it. Stretched skin blanches, turns slightly more translucent and less rough; compressed skin wrinkles; and flush concentrates where tension and contact are.

### Age gate

Soft bodies and skin contacts accept `adultOnly: true` and are refused under 18 or without an enabled 18+ edition. For a character under 18, Base also keeps chest presets flat, lightens the glutes and refuses skin contacts on the chest, glutes, inner thighs and pelvis. Base stays anatomy-neutral. Genital soft bodies (scrotum, labia fullness) belong in an add-on and are registered as `adultOnly`.

## A working body mod

[Companion forms](../examples/body-mods/companion.js) uses the public preloader and the game’s copy of Three.js.
Try it in a separate local file. From the repository root run

```sh
npm run build:html
node examples/body-mods/preview.mjs apps/web/dist/lifesim.html ../companion-demo.html
```

The helper requires a new output path. It also accepts a standalone edition built against this version of Base.
Open the preview in Animation Lab → Character. Find **Companion forms**, choose Pointed or Folded and move
the size and tilt sliders while changing poses. Original removes the extra ears. Opening an unmodified build
leaves the example unloaded. Only install scripts you trust. Preloaded JavaScript runs with game privileges.

### Adapting the example

1. Give each extension a stable ID. A field called `frame` on `example.companion` saves to
   `example.companion:frame`. Keep saved keys stable when changing display labels.
2. Add a slider with `bodyMorph` set to `frame`, `shoulders`, `waist`, `hips`, `muscle` or `build`.
   A saved finite number from −100 through 100 sets the signed shape weight. Zero selects the neutral
   target. Missing values keep the game’s calculated shape. Outliers clamp at either end. If two controls
   write the same target, the last registered field with a saved value wins. Use one owner per target.
3. Change the frame independently of pronouns and other identity choices. The shared shape drives the
   skin, joint placement and fitted clothes. Shape changes rebuild the rig. Reserve live keys for edits
   your attachment can apply in place, such as ear size and angle.
4. Parent accessories to a named bone. Convert model coordinates to that bone’s local frame, guard
   missing bones and dispose geometry and materials when the character is replaced. Use surface anchors
   for pieces that need to follow skin movement. A new silhouette that changes joints or topology needs
   its own weights, poses, clothing fit, collision tests and detail levels.
5. Test reload and removal with the same character. Check both detail levels, seated and moving poses,
   hats and hair. Include the asset source and redistribution terms with any new art. Keep edition-specific
   assets and gates in the separate extension. See [the example test](../apps/web/test/body-mod.test.ts).

## Appearance progression

Open **Transition timeline** in the wizard, Look Studio or Animation Lab. Save looks in the intended order, adjust the current body, then choose **Update** on a keyframe to replace it. Use the arrows to move it. Playback is local to the editor. A game save stores the applied appearance through the normal events. The sequence and optional private notes stay out of the save. Shared files include labels and all captured dimensions, including controls set to **Keep current**. Avoid personal labels.

The legacy [example timeline](../examples/body-mods/whole-body-looks.json) works in Base without an extension. Each point has an optional display label (use an empty string when omitted), numeric `shape` percentages and a `fields` object. The editor accepts up to 32 points and 128,000 bytes. Version 2 adds `playback` with `seconds` per interval (0.5–60), `loop` and `tracks`. Keys in `tracks` are shape names or namespaced extension field IDs. Values are `linear` (default), `early`, `late`, `smooth`, `hold` (step at the end) or `off` (leave the current setting alone). Named choices switch at the curve midpoint. Import appends points. A version 2 file supplies settings for the combined timeline. Legacy version 1 points leave absent new dimensions alone.

The shared TypeScript functions in [body-shape.ts](../apps/web/src/lib/body-shape.ts) can sample the same points from an animation clock. Pass only extensions available to this character in the active edition. For example, with the current palette and editor values in scope,

```ts
const { points, playback } = readProgression(JSON.parse(text), extensions);
const sample = advancePosition(0, elapsedSeconds, 1, points.length - 1, playback);
const patch = shapeAt(points, sample.position, extensions, values, palette, playback.tracks);
const preview = { ...currentLook, ...patch.look };
```

Use `patch.values` as the preview's custom fields. Rebuild from the current appearance to keep locked values. Do not emit a world event for each frame. The host editor applies the chosen look through the existing save flow.

A mod can add `progression: true` to a slider, toggle or option field. The companion example shares ear size, tilt and shape. A text field cannot opt in. Model only visual properties that can safely travel with the appearance. An extension can also declare `shapeSteps` with a selector key, a field list and choices containing id, label, description, contour and values. An unavailable extension prevents loading its fields. Import never installs a script.

The new local 3D fields are `ribWidthPct` and `ribDepthPct` (−100 to 100), `abdominalPct` and `bellySoftnessPct` (0 to 100). Omitted fields have zero effect. All are saved as decimal strings on CharacterVisualSpec. Abdominal relief follows muscle tone and both global and local softness. The 3D rig follows height, frame, torso, limbs, head size and selected face proportions. Character age is never a progression field.

## Bind pose and fitted layers

The rig applies the selected proportions after the original morph targets, before surface refinement and skeleton binding. The built-in skin, eyes, lashes, teeth, tongue, skirt, joint positions and fitted shells use the resulting coordinates. The rig aligns the lowest rest point with the floor. Individual lengths change overall stature. The height control scales the result vertically. Foot placement during motion still depends on the pose.

The exported `rigDimensions` in packages/bundled/src/procedural-art.ts defines each new field as a label, minimum, maximum and neutral value. Save the values as decimal strings. The palette and version 2 look capture use numbers. Positive arm or thigh balance adds width on the right while subtracting it on the left. Positive shoulder slope lowers the arm roots. Garment ease scales fitted shell offsets. Fabric tension changes the bridge over the sternum. Loose skirts retain their own weights. The companion example also demonstrates a nine-joint tail attached to the pelvis with absolute-clock sway and editable curl.

Use **Character → All proportions** to search by label. Use **Sequence → Follow appearance timeline** to advance the current looks with pose steps. Each pose gets a share of the appearance timeline proportional to its duration. Use **Export with looks** to copy both tracks into one JSON file or save the appearance separately.

## Contact scenes

In Animation Lab open **Orifices → Scene objects and grip**. Pick a controller, add a profile, then try a second copy. Export writes to the local text area. Apply accepts version 1 JSON. The [example](../examples/body-mods/two-profiles.json) combines two instances of the same shape with a skin press. Import only data you intend to use. Exported scene JSON describes the requested controls, without the live solver history.

```ts
import { applyPortScene, releasePortScene, createBodyCollisionGroup } from './rig3d';

const result = applyPortScene(rig, {
  version: 1,
  ports: [{
    portId: 'mouth',
    objects: [
      { id: 'left', profileId: 'tapered', depthMm: 14, grip: 'locked' },
      { id: 'right', profileId: 'tapered', depthMm: 10, grip: 'friction', grip01: 0.6 }
    ]
  }]
}, { actorAge });
const group = createBodyCollisionGroup('rehearsal');
// Once per tick, after posing everyone and before the next contact solve
group.update([rig, partner]);
const actual = rig.getPortMetrics?.('mouth')?.contacts;
// When leaving the scene
group.dispose();
releasePortScene(rig.root);
```

Inspect `result.refused` for unknown ports, missing profiles and age restrictions. Each port can carry four objects in scene JSON. Give objects unique IDs within a port. Duplicate object and skin IDs get suffixes. Use one entry per port. A registered profile can be shared. Inline shapes receive distinct registrations and are released when their owning scene ends. Shape stations use millimetres along the object with radius or ellipse half-axes. Scene objects follow the live centreline. Lateral clearance uses conservative bounds of sampled sections. `offsetMm`, `depthMm`, `blocked` and `stopped` report the solved configuration. A blocked object remains outside. Separate axial motions can still cause contact beyond the opening.

Free follows the requested depth. Friction damps depth changes according to tone, wetness, clench and grip strength. Locked holds the last achieved depth under the current limits. Switch to free to move again or remove to release. A replacement geometry or a rebuilt rig starts with fresh solver history. Simple scene shape colliders approximate the exposed length with three capsules. Multi-character collision groups use bone spans and proximity. They do not solve full mesh-to-mesh collisions or replace limb IK.

Attachment authors can provide `canal.bendMm()` returning tangential end offsets `{u,v}` for a registered port. The path uses a quadratic ramp from the fixed rim and a limit of 15% of rest length. Read the current pose through `ctx.getPoseSignals()`. For an existing continuous surface use `ctx.orificeUtils.createSurfaceBinding` with a solver specification and model-space socket, pass the binding to the standard controller and sample its rings in the mesh writer. `ctx.sceneSeparation(worldPoint, radiusMm)` returns a bounded displacement in world metres for a sphere on a mod attachment. Remove owned resources on disposal.

## Diagnostics

Run `node --import tsx scripts/body-sweep.mjs 1000 1831 /tmp/body-results` from Base. Open body-review.html for four rotatable edge-ratio samples, component timings, buffer sizes and downloadable looks for each seed. Reproduce with count 1 and the same seed. The report checks finite coordinates, floor alignment, garment skin transfer, the new saved fields and sampled edge collapse. Extreme nonzero ratios are diagnostics. These timings exclude full rig construction and drawing. **Scan posed skin for crossings** performs an on-demand check of the current torso with CPU vertex deformation. It lists triangle pairs for investigation, excludes coplanar overlap and includes intentional internal layers.

## Register a wearable piece

The [travel cape](../examples/body-mods/cape.js) registers one public select field with `studio.garment` set to `fabric`. Its attachment hook calls `ctx.registerGarment` with a mesh and the qualified field ID, and unregisters before freeing resources. The host supplies the piece selector, manipulation, history and appearance keys. Choose `rigid` for hard pieces. See [interactive clothing](INTERACTIVE-CLOTHING.md) for the two allowed values, geometry requirements, fallbacks and test workflow.

For multi-piece outfits, add `studio.wearable` and check `ctx.garmentMount?.(id)` before mounting. The [trail pack and bedroll](../examples/body-mods/trail-pack.js) declare slots and lower-layer requirements independently from the cape. See [the provider contract](INTERACTIVE-CLOTHING.md) for cut fallbacks and atomic changes.

## Live cross-section edits

For a registered body port or a binding from `orificeUtils.createSurfaceBinding`, keep the section parameters in the closure read by `canal.restRadiusMm(s)` and `canal.maxRadiusMm(s)`. After a value changes, call `binding.refreshSections?.()` once before the next solve. Sampling costs one pass over the polar grid. Both callbacks use millimetres. The solver preserves the current radii, channels and recovery state and approaches the revised rest shape during simulation. Each ring allows at least 0.5 mm above its largest rest radius.

Use this for internal section changes that preserve the rim, end attachment, length and tessellation. Rebuild structural changes through normal registration. Older hosts without this method need a remount to see a changed rest section.

### Sliding seams

For an appendage whose attachment slides along a solved port, set `snap: false` and provide `liveEdge(rootIndex)`. Return `{ a, b, t }` for two current torso vertex indices and a fraction from zero to one, or null while the surface is unavailable. Resolve indices from the current vertex range because detail changes can move it. Give each vertex a `contactRoots` index into the first root row. Its entire row inherits the blended endpoint weights, including active spring bones. The host samples the current torso morph and contact displacement once, avoiding a second application of the static weld.

A port's optional `afterContacts()` runs after the final rim repair and before attachments follow it. Use it to generate a new local grid from the current rim, then call the attachment handle's `update()` when its source changes. For split UV seams, `repairWelds` can map each vertex to a representative vertex index. This enables local folded-face correction on changed geometry. Groups containing a root stay pinned. If using custom smoothing, supply `finalizeNormals` to reconcile duplicate vertices.

### Motion style and bubble film

Set `motionStyle` on a visual look to `authored`, `natural` or `exaggerated`. Omitting it preserves authored motion. The rig applies this gain to expressive motion before hand placement and gait corrections. Authored contact targets, action permissions and joint limits remain independent. Reach, stretch, exercise and free-hand sip cycles use the same endpoints and duration. Natural smooths reversals with a quintic curve and Exaggerated holds each end longer. Shoulder movement scales independently of measured breathing. Individual clips with fixed poses or separate timing may not show a difference.

`bubbleGum` accepts `off`, `chew`, `classic`, `large`, `return` and `large-return`. The last two draw the membrane back in. Set `gumColor` with a six-digit hex string including #. The default is #f55098. The same color drives the wad, film, strands and residue. Set `gumChew` to `slow`, `regular` or `brisk` for three preparatory bites. Omit it or set it to `off` to preserve the original bubble timing. Chew only uses regular speed by default and never creates a film or transfer action. The emitter follows the sampled lip frame. An existing oral prop or engaged mouth controller takes priority. Resetting or disabling the emitter removes the fragments.

A rig attachment can inspect `ctx.bubbleFilm?.stats` for phase, seconds, radius in millimetres, nominal air volume and flow, launched fragments, stuck fragments and transfers. These values describe an animation model. The nominal volume is the sphere equivalent before folds. The posed surface is sampled at rupture. Ballistic paths bind to the first intersected front-facing triangle and follow its current vertices using barycentric coordinates. The simulation does not solve fluid pressure, moving obstacles during flight, or long-term material buildup.

## Body capabilities, skin and assistive equipment

Use the same character in the Look editor and in gameplay. Animation Lab can preview a different character without touching a save. The settings are optional strings in visualLook. Keep them unchanged on export even when the current body cannot show a particular feature.

- The core-life helpers resolveBiology, respiratoryPlan, abdominalPlan and repairPlan resolve actor defaults. A saved biology profile takes precedence over the inferred profile. Individual pump, exchange and abdominal choices take precedence over the profile. A skeleton cannot host these organs. An explicit skin or fitted part material has its own wound response. The dynamic preview integrates relative supply and demand in animation time. Its values are fictional and never change game health.
- In **Skin marks**, repairAbility can be auto, manual, standard, slow, rapid or self-repair. The final option enables mechanical repair on synthetic bodies and fitted plates. Tissue speed controls leave inert materials alone. In the medical system, service uses the repair method of applyFirstAid. Zone injuries have no left/right information, so only paired replacements change a whole region. An injury advances on future medical ticks. A preview mark is evaluated at its displayed age using the current settings.
- Use encodeMark, decodeMark and allMarkKinds. The original six IDs and the two-character retired channel codes stay stable. New one-character IDs occupy 6 through g in base 36. Eight independently anchored positions retain their own clocks. Cover with bandage copies the position into a free slot and leaves the wound clock intact. The two marks can then move independently. Freckles, moles and birthmarks stay in place. Eczema fades to a residual patch. A local infection stays until edited or removed. These optional marks have no random onset, diagnosis, contagion or automatic medical effects. Surface scuffs and gel clouding are material-specific.
- **Digestion and organ power** stays opt-in. On enabling it for the first time the abdomen supplies default routes. Reapply defaults explicitly after changing a profile to replace wiring without refilling cells or losing a meal. A depleted powered synthetic stage waits for charge. Passive routes still function. The organ bus accounts for its own load and charge separately from the character summary. Existing nutrition rules own stats.
- See characterOptions and irisTints for the supported saved fields. Each eye can inherit the base color and genetic pattern or select its own tint, iris shape and design. Central uses a fitted visor. Extra eyes use head-mounted sockets. These are visual designs, independent of perception settings.
- **Mobility and limb care** includes separate left and right wraps, casts and below-elbow or below-knee residual limbs with liners. Unchanged restores the original meshes and fitted parts. Keep the original skeleton for clip compatibility. Check the optional joint and socket.available before requesting contact. An absent grip cannot accept a prop. The manual wheelchair provides a seated preview on compatible two-legged bodies. Other furniture, incompatible actions and garment transfers may take over. Canes and crutches yield to occupied hands. Accessories do not change a disability, travel rules, vision or consent. Character motion and equipment are illustrative, with no load or collision guarantees.
