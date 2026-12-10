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

- **Local refinement** (`refineLevels` 0–2): midpoint subdivision from about 20 mm edges down to about 5 mm, with a crack-free transition band. The **Anatomy Detail** display setting caps it (Low 0, Medium 1, High/Ultra 2) and live rigs rebuild when the setting changes.
- **Height** (`height(u, v, signals)` → mm): a signed relief along the skin normal, baked into the rest shape and faded at the footprint rim.
- **Tint** (`tint: [{ colorHex, weight(u, v) }]`): pigment layers that the skin shader blends in every art style.
- **Correctives** (`correctives: [{ id, delta(p, u, v), driver(signals) }]`): pose-driven GPU morph targets. `delta` returns a model-space offset in mm, and `driver` returns the influence for the current pose, which must be 0 at rest.

Anchors are `'pelvisAnterior'`, `'pelvisInferior'`, `'pelvisPosterior'`, `'perinealBridge'`, `'chestL'` and `'chestR'`, or any rest-pose `THREE.Vector3` (pass `normal` too, or the nearest torso normal is used). In the tangent frame, `u` points to the character's left and `v` toward the head, or anterior where the normal points straight down. `ctx.getPoseSignals()` reports hip flexion, abduction, pelvic tilt, `cleftSpread01` and `thighGap01` each frame. Core ships one anatomy-neutral corrective, `core.gluteal-cleft`, which opens the gluteal cleft with hip flexion and abduction.

Refinement only appends vertices: every original torso vertex keeps its index, `ctx.torsoVertexRemap()` is the identity, and `deformTorsoVertices` keeps working. Regions marked `adultOnly: true` return `null` for characters under 18.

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
