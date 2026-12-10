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
