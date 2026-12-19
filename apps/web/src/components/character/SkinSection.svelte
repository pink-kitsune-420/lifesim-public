<script lang="ts">
  import { CHARACTER_SPECIES_OPTIONS, CHARACTER_VISUAL_OPTIONS, type CharacterVisualSpec, type markSlots } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import BodyMaterialControls from '../BodyMaterialControls.svelte';
  import SkinMarks from '../SkinMarks.svelte';
  import Swatches from './Swatches.svelte';

  let {
    look,
    biologyProfile = undefined,
    markElapsedDays = undefined,
    markTool = $bindable<SkinMarks | undefined>(),
    marking = $bindable(false),
    onAfterLookChange = undefined,
    showSwatches = true,
  }: {
    look: Partial<CharacterVisualSpec>;
    biologyProfile?: unknown;
    markElapsedDays?: (slot: (typeof markSlots)[number]) => number;
    markTool?: SkinMarks;
    marking?: boolean;
    onAfterLookChange?: () => void;
    showSwatches?: boolean;
  } = $props();

  const studio = useStudio();
  function applyLook(label: string, patch: Partial<CharacterVisualSpec>) {
    onAfterLookChange?.();
    studio.choose(label, patch);
  }
</script>

<div class="char-tab-stack">
  {#if showSwatches}
    <Swatches
      label="Skin tone"
      options={CHARACTER_VISUAL_OPTIONS.skin}
      value={look.skin}
      pick={(id) => applyLook('Change skin tone', { skin: id })}
    />
  {/if}

  <div class="two-col">
    <label>
      <span>Skin tone</span>
      <select aria-label="Skin tone" value={look.skin ?? 'peach'} onchange={(e) => applyLook('Change skin tone', { skin: e.currentTarget.value })}>
        {#each CHARACTER_VISUAL_OPTIONS.skin as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
      {#if look.coatColor && look.coatColor !== 'match-skin'}
        <small class="hint-row">
          Coat color is overriding skin tone.
          <button type="button" class="mini-reset" onclick={() => applyLook('Match coat to skin', { coatColor: 'match-skin' })}> Match skin </button>
        </small>
      {/if}
    </label>
    <label>
      <span>Freckles &amp; Glow</span>
      <select
        aria-label="Freckles & Glow"
        value={look.freckles ?? 'none'}
        onchange={(e) => applyLook('Change freckles', { freckles: e.currentTarget.value })}
      >
        {#each CHARACTER_VISUAL_OPTIONS.freckles as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Cheek tattoo</span>
      <select
        aria-label="Cheek tattoo"
        value={look.tattooStyle ?? 'none'}
        onchange={(e) => applyLook('Change cheek tattoo', { tattooStyle: e.currentTarget.value as CharacterVisualSpec['tattooStyle'] })}
      >
        {#each CHARACTER_SPECIES_OPTIONS.tattooStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
  </div>

  <BodyMaterialControls part="materials" {look} change={(patch) => applyLook('Change body materials', patch)} />

  <SkinMarks
    bind:this={markTool}
    bind:armed={marking}
    {look}
    {biologyProfile}
    elapsedDays={markElapsedDays}
    change={(patch) => studio.choose('Edit skin mark', patch)}
  />
</div>
