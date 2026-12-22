<script lang="ts">
  import {
    decodeMark,
    encodeMark,
    allMarkKinds as markKinds,
    markSlots,
    permanentMark,
    acceptsMark,
    repairPlan,
    resolveBiology,
    CHARACTER_ADAPTIVE_RIG_OPTIONS,
    type CharacterVisualSpec,
    type SkinMark,
    type SkinPoint,
  } from '@lifesim/bundled';
  import { resolveBodyPlanDescriptor } from '../lib/rig3d/body-plan';
  let {
    look,
    change,
    biologyProfile,
    elapsedDays = () => 0,
    armed = $bindable(false),
  }: {
    elapsedDays?: (slot: (typeof markSlots)[number]) => number;
    biologyProfile?: unknown;
    look: Partial<CharacterVisualSpec>;
    change: (patch: Partial<CharacterVisualSpec>) => void;
    armed: boolean;
  } = $props();
  let slot = $state<(typeof markSlots)[number]>('skinMark1');
  let current = $derived(decodeMark(look[slot]));
  let kind = $state<SkinMark['kind']>('tattoo');
  let color = $state('#35224e'),
    size = $state(48),
    angle = $state(0),
    days = $state(0);
  let hint = $state('');
  const names = [
    'Compass tattoo',
    'Scar',
    'Cut',
    'Laceration',
    'Puncture',
    'Maintained piercing',
    'Bruise',
    'Acne',
    'Eczema flare',
    'Local skin infection',
    'Surface scuff',
    'Gel clouding',
    'Freckles',
    'Mole',
    'Birthmark',
    'Adhesive bandage',
    'Gauze dressing',
  ];
  const palette: Partial<Record<SkinMark['kind'], [number, string]>> = {
    adhesive: [56, '#d7a77d'],
    gauze: [46, '#e9e5dc'],
    tattoo: [48, '#35224e'],
    piercing: [7, '#eab9ab'],
    puncture: [7, '#eab9ab'],
    bruise: [42, '#764263'],
    acne: [34, '#bc554d'],
    eczema: [42, '#af5746'],
    infection: [24, '#9c3430'],
    scuff: [38, '#c4d4e2'],
    clouding: [44, '#b9e9dc'],
    freckles: [64, '#7c482a'],
    mole: [5, '#583228'],
    birthmark: [27, '#944e3c'],
  };
  const plan = $derived(repairPlan({ ...look, biology: resolveBiology(look.speciesModel, biologyProfile) }));
  const medium = $derived(resolveBodyPlanDescriptor({ speciesModel: look.speciesModel, surfaceMedium: look.surfaceMedium }).surfaceMedium);

  function edit(patch: Partial<SkinMark>) {
    if (current) change({ [slot]: encodeMark({ ...current, ...patch }) });
    else {
      kind = patch.kind ?? kind;
      color = patch.color ?? color;
      size = patch.size ?? size;
      angle = patch.angle ?? angle;
      days = patch.days ?? days;
    }
  }
  export function place(point?: SkinPoint) {
    if (!point) {
      hint = 'Select an exposed body surface or fitted plate. Clothing, hair and separate accessories cannot hold a skin mark.';
      return;
    }
    change({ [slot]: encodeMark({ ...(current ?? { kind, color, size, angle, days }), ...point }) });
    armed = false;
    hint = '';
  }
  let mode = $derived(current?.kind ?? kind);
  let spare = $derived(markSlots.find((k) => !look[k]));
  function cover() {
    if (!current || !spare) return;
    const free = spare;
    change({
      [free]: encodeMark({
        ...current,
        kind: 'adhesive',
        color: '#d7a77d',
        size: Math.min(120, Math.max(30, Math.round(current.size * 1.3))),
        days: 0,
      }),
    });
    slot = free;
    armed = false;
    hint = 'Dressing added in a separate slot. The original mark keeps its age.';
  }
  let compatible = $derived(acceptsMark(mode, medium, plan));
</script>

<fieldset class="marks">
  <legend>Skin marks</legend>
  <label>
    Repair ability
    <select aria-label="Repair ability" value={look.repairAbility ?? 'auto'} onchange={(e) => change({ repairAbility: e.currentTarget.value })}>
      {#each CHARACTER_ADAPTIVE_RIG_OPTIONS.repairAbility as option}<option value={option.id}>{option.label}</option>{/each}
    </select>
  </label>
  <small>
    Body · {plan.tissue} · {plan.rate ? plan.rate + '× recovery' : 'manual care'}. Plates {plan.selfRepair ? 'self-repair' : 'need manual repair'}.
  </small>
  <label>
    Placement
    <select
      aria-label="Skin mark slot"
      value={slot}
      onchange={(e) => {
        slot = e.currentTarget.value as typeof slot;
        armed = false;
        hint = '';
      }}
    >
      {#each markSlots as key, i}
        {@const entry = decodeMark(look[key])}
        <option value={key}>{i + 1} · {entry ? names[markKinds.indexOf(entry.kind)] : 'Empty'}</option>
      {/each}
    </select>
  </label>
  <label>
    Design
    <select
      aria-label="Skin mark type"
      value={mode}
      onchange={(e) => {
        const k = e.currentTarget.value as SkinMark['kind'];
        const [size, color] = palette[k] ?? [48, '#eab9ab'];
        hint = '';
        edit({ kind: k, maintainedDays: undefined, days: 0, size, color });
      }}
    >
      {#each markKinds as k, i}<option value={k}>{names[i]}</option>{/each}
    </select>
  </label>
  <label>
    {mode === 'tattoo' ? 'Ink' : 'Tint'}
    <input aria-label="Skin mark color" type="color" value={current?.color ?? color} onchange={(e) => edit({ color: e.currentTarget.value })} />
  </label>
  <label>
    Size · {current?.size ?? size} mm
    <input
      aria-label="Skin mark size"
      type="range"
      min="2"
      max="120"
      value={current?.size ?? size}
      onchange={(e) => edit({ size: +e.currentTarget.value })}
    />
  </label>
  <label>
    Rotation · {current?.angle ?? angle}°
    <input
      aria-label="Skin mark angle"
      type="range"
      min="0"
      max="359"
      value={current?.angle ?? angle}
      onchange={(e) => edit({ angle: +e.currentTarget.value })}
    />
  </label>
  {#if !compatible}
    <small>Hidden on this body surface. Saved placements stay available when you change materials. Fitted parts use their own surface.</small>
  {/if}
  {#if mode === 'infection' || mode === 'eczema'}
    <small>
      {mode === 'eczema' ? 'The flare fades to a faint patch.' : 'This patch persists until removed.'} Visual only. No diagnosis or stat changes.
    </small>
  {/if}
  {#if !permanentMark(mode)}
    <label>
      {current?.maintainedDays === undefined ? 'Days since placement' : 'Days since removal'}
      <input
        aria-label="Skin mark days"
        type="number"
        min="0"
        max="730"
        value={current?.days ?? days}
        onchange={(e) => edit({ days: Math.min(730, Math.max(0, Math.round(+e.currentTarget.value))) })}
      />
    </label>
  {/if}
  <button
    type="button"
    aria-pressed={armed}
    onclick={() => {
      armed = !armed;
      hint = '';
    }}
  >
    {armed ? 'Cancel placement' : current ? 'Move mark' : 'Place on skin'}
  </button>
  {#if current && ['cut', 'puncture', 'laceration'].includes(mode)}
    <button type="button" disabled={!spare} onclick={cover}>{spare ? 'Cover with bandage' : 'Free a slot to add a bandage'}</button>
  {/if}
  {#if current?.kind === 'piercing'}
    <button type="button" onclick={() => edit({ kind: 'puncture', days: 0, maintainedDays: (current?.days ?? 0) + elapsedDays(slot) })}>
      Stop maintaining piercing
    </button>
  {/if}
  {#if current?.maintainedDays !== undefined}
    <small>
      Retired piercing · maintained for {current.maintainedDays}{current.maintainedDays === 730 ? '+' : ''}
      {current.maintainedDays === 1 ? 'day' : 'days'}. A small opening may remain.
    </small>
  {/if}
  {#if current}<button
      type="button"
      onclick={() => {
        change({ [slot]: '' });
        armed = false;
        hint = '';
      }}
    >
      Remove mark
    </button>{/if}
  <small role="status">
    {hint ||
      (armed
        ? 'Tap exposed skin, a tail, wing, fin, coil, tentacle or fitted plate in the 3D view.'
        : 'Small ear piercings can pass through the lobe. Other placements use surface marks. Use Remove mark for manual repairs. Changes to repair ability preview the entire age of the mark.')}
  </small>
</fieldset>

<style>
  .marks {
    grid-column: 1 / -1;
    font-size: 0.83rem;
    display: grid;
    gap: 0.45rem;
    min-width: 0;
    border: 1px solid #8796ab60;
    border-radius: 0.6rem;
    padding: 0.65rem;
  }
  label {
    display: grid;
    gap: 0.15rem;
    min-width: 0;
  }
  input,
  select {
    max-width: 100%;
    min-width: 0;
  }
  button[aria-pressed='true'] {
    outline: 2px solid currentColor;
  }
  small {
    line-height: 1.4;
  }
</style>
