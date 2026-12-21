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
  function clear() {
    const patch: BoneMaterials = {};
    for (const k of exceptions) patch[k] = 'inherit';
    change(patch);
  }
</script>

{#if part === 'materials'}
  <details class="materials" open>
    <summary>Skin and bone materials</summary>
    <label>
      <span>Skin surface</span>
      <select aria-label="Skin surface" value={look.surfaceMedium ?? 'auto'} onchange={(e) => change({ surfaceMedium: e.currentTarget.value })}>
        {#each CHARACTER_ADAPTIVE_RIG_OPTIONS.surfaceMedium as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Skeleton default</span>
      <select
        aria-label="Skeleton default"
        value={look.boneMaterial ?? 'bone'}
        onchange={(e) => change({ boneMaterial: e.currentTarget.value as BoneMaterials['boneMaterial'] })}
      >
        {#each BONE_MATERIALS as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Bone or region</span>
      <select aria-label="Bone or region" bind:value={region}>
        {#each regions as k (k)}<option value={k}>{BONE_REGIONS[k]}{exceptions.includes(k) ? ' •' : ''}</option>{/each}
      </select>
    </label>
    <label>
      <span>Regional material</span>
      <select aria-label="Regional material" value={look[region] ?? 'inherit'} onchange={(e) => change({ [region]: e.currentTarget.value })}>
        {#each BONE_OVERRIDES as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
      </select>
    </label>
    {#if exceptions.length}
      <p>{exceptions.map((k) => BONE_REGIONS[k] + ' · ' + BONE_MATERIALS.find((m) => m.id === look[k])?.label).join(', ')}</p>
      <button type="button" class="pill-btn" onclick={clear}>Clear regional materials</button>
    {/if}
    <p>Bone finishes appear on the skeleton and in the 3D skeleton X-ray. A region keeps its own finish until cleared.</p>
  </details>
{:else}
  <details class="organ-controls" open>
    <summary>Internal organs and breathing</summary>
    {#if speciesCapabilitiesFor(look).skeletal}
      <p>This bone body has no lungs or circulatory pump. Saved organ choices stay available for other bodies.</p>
    {:else}
      <label>
        <span>Lung type</span>
        <select aria-label="Lung type" value={look.lungType ?? 'auto'} onchange={(e) => change({ lungType: e.currentTarget.value })}>
          {#each CHARACTER_ADAPTIVE_RIG_OPTIONS.lungType as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
        </select>
      </label>
      <label>
        <span>Heart or pump</span>
        <select aria-label="Heart or pump" value={look.pumpType ?? 'auto'} onchange={(e) => change({ pumpType: e.currentTarget.value })}>
          {#each CHARACTER_ADAPTIVE_RIG_OPTIONS.pumpType as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
        </select>
      </label>
      <label>
        <span>Abdominal organs</span>
        <select aria-label="Abdominal organs" value={look.abdominalType ?? 'auto'} onchange={(e) => change({ abdominalType: e.currentTarget.value })}>
          {#each CHARACTER_ADAPTIVE_RIG_OPTIONS.abdominalType as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
        </select>
      </label>
      <label>
        <span>Gas exchange</span>
        <select aria-label="Gas exchange" value={look.exchangeModel ?? 'standard'} onchange={(e) => change({ exchangeModel: e.currentTarget.value })}>
          {#each CHARACTER_ADAPTIVE_RIG_OPTIONS.exchangeModel as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
        </select>
      </label>
      <p>Inspect organs in X-Ray. Live telemetry uses fictional estimates. A radiator tracks heat instead of blood oxygen.</p>
    {/if}
  </details>
{/if}

<style>
  .materials,
  .organ-controls {
    grid-column: 1/-1;
    min-width: 0;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  label {
    display: grid;
    gap: 0.3rem;
    margin-top: 0.6rem;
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
  }
</style>
