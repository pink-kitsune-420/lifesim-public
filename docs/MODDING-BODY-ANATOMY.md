# Modding Body, Anatomy & Edition Add-Ons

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
