<script lang="ts">
  import {
    CHARACTER_ADAPTIVE_RIG_OPTIONS,
    BONE_REGIONS,
    BONE_MATERIALS,
    BONE_OVERRIDES,
    speciesCapabilitiesFor,
    type BoneMaterials,
    type BoneRegion,
    type CharacterVisualSpec,
  } from '@lifesim/bundled';
  import DeclarativeControlPanel, { type FieldOverride } from './DeclarativeControlPanel.svelte';
  import StudioControlField from './StudioControlField.svelte';

  let {
    look,
    change,
    part = 'materials',
  }: {
    look: Partial<CharacterVisualSpec>;
    change: (patch: Partial<CharacterVisualSpec>) => void;
    /** Skin & Marks draws the materials; Health & Physiology draws the organs. */
    part?: 'materials' | 'organs';
  } = $props();
  let region = $state<BoneRegion>('boneSkull');
  const regions = Object.keys(BONE_REGIONS) as BoneRegion[];
  const exceptions = $derived(regions.filter((k) => look[k] && look[k] !== 'inherit'));
  const isSkeletal = $derived(!!speciesCapabilitiesFor(look).skeletal);
  function clear() {
    const patch: BoneMaterials = {};
    for (const k of exceptions) patch[k] = 'inherit';
    change(patch);
  }

  const materialOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.surfaceMedium': {
      label: 'Skin surface',
      value: look.surfaceMedium ?? 'auto',
      options: CHARACTER_ADAPTIVE_RIG_OPTIONS.surfaceMedium,
      onChange: (v) => change({ surfaceMedium: String(v) }),
    },
    'lifesim.look.boneMaterial': {
      label: 'Skeleton default',
      value: look.boneMaterial ?? 'bone',
      options: BONE_MATERIALS,
      onChange: (v) => change({ boneMaterial: String(v) as BoneMaterials['boneMaterial'] }),
    },
  });

  const organOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.lungType': {
      label: 'Lung type',
      value: look.lungType ?? 'auto',
      options: CHARACTER_ADAPTIVE_RIG_OPTIONS.lungType,
      onChange: (v) => change({ lungType: String(v) }),
    },
    'lifesim.look.pumpType': {
      label: 'Heart or pump',
      value: look.pumpType ?? 'auto',
      options: CHARACTER_ADAPTIVE_RIG_OPTIONS.pumpType,
      onChange: (v) => change({ pumpType: String(v) }),
    },
    'lifesim.look.abdominalType': {
      label: 'Abdominal organs',
      value: look.abdominalType ?? 'auto',
      options: CHARACTER_ADAPTIVE_RIG_OPTIONS.abdominalType,
      onChange: (v) => change({ abdominalType: String(v) }),
    },
    'lifesim.look.exchangeModel': {
      label: 'Gas exchange',
      value: look.exchangeModel ?? 'standard',
      options: CHARACTER_ADAPTIVE_RIG_OPTIONS.exchangeModel,
      onChange: (v) => change({ exchangeModel: String(v) }),
    },
  });
</script>

{#if part === 'materials'}
  <details class="materials" open>
    <summary>Skin and bone materials</summary>
    <DeclarativeControlPanel
      ids={['lifesim.look.surfaceMedium', 'lifesim.look.boneMaterial']}
      variant="compact"
      columns="stack"
      overrides={materialOverrides}
      showRendererHints={true}
    />
    <label class="region-picker">
      <span>Bone or region</span>
      <select aria-label="Bone or region" bind:value={region}>
        {#each regions as k (k)}<option value={k}>{BONE_REGIONS[k]}{exceptions.includes(k) ? ' •' : ''}</option>{/each}
      </select>
    </label>
    <StudioControlField
      id={`lifesim.look.${region}`}
      variant="compact"
      label="Regional material"
      options={BONE_OVERRIDES}
      valueOverride={look[region] ?? 'inherit'}
      onChangeOverride={(v) => change({ [region]: String(v) })}
      showRendererHint={true}
    />
    {#if exceptions.length}
      <p>{exceptions.map((k) => BONE_REGIONS[k] + ' · ' + BONE_MATERIALS.find((m) => m.id === look[k])?.label).join(', ')}</p>
      <button type="button" class="pill-btn" onclick={clear}>Clear regional materials</button>
    {/if}
    <p>Bone finishes appear on the skeleton and in the 3D skeleton X-ray. A region keeps its own finish until cleared.</p>
  </details>
{:else}
  <details class="organ-controls" open>
    <summary>Internal organs and breathing</summary>
    <DeclarativeControlPanel
      ids={['lifesim.look.lungType', 'lifesim.look.pumpType', 'lifesim.look.abdominalType', 'lifesim.look.exchangeModel']}
      variant="compact"
      columns="stack"
      overrides={organOverrides}
    />
    {#if !isSkeletal}
      <p>Inspect organs in X-Ray. Live telemetry uses fictional estimates. A radiator tracks heat instead of blood oxygen.</p>
    {/if}
  </details>
{/if}

<style>
  .materials,
  .organ-controls {
    grid-column: 1/-1;
    min-width: 0;
    display: grid;
    gap: 0.45rem;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  label.region-picker {
    display: grid;
    gap: 0.3rem;
    margin-top: 0.25rem;
    font-size: 0.8rem;
  }
  select {
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }
  p {
    font-size: 0.85em;
    line-height: 1.5;
    opacity: 0.84;
    margin: 0;
  }
</style>
