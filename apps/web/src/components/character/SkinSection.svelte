<script lang="ts">
  import { CHARACTER_SPECIES_OPTIONS, CHARACTER_VISUAL_OPTIONS, type CharacterVisualSpec, type markSlots } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import BodyMaterialControls from '../BodyMaterialControls.svelte';
  import DeclarativeControlPanel, { type FieldOverride } from '../DeclarativeControlPanel.svelte';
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

  const skinOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.skin': {
      label: 'Skin tone',
      value: look.skin ?? 'peach',
      options: CHARACTER_VISUAL_OPTIONS.skin,
      onChange: (v) => applyLook('Change skin tone', { skin: String(v) }),
      footerSlot: coatOverrideNote,
    },
    'lifesim.look.freckles': {
      label: 'Freckles & Glow',
      value: look.freckles ?? 'none',
      options: CHARACTER_VISUAL_OPTIONS.freckles,
      onChange: (v) => applyLook('Change freckles', { freckles: String(v) }),
    },
    'lifesim.look.tattooStyle': {
      label: 'Cheek tattoo',
      value: look.tattooStyle ?? 'none',
      options: CHARACTER_SPECIES_OPTIONS.tattooStyle,
      onChange: (v) => applyLook('Change cheek tattoo', { tattooStyle: String(v) as CharacterVisualSpec['tattooStyle'] }),
    },
  });
</script>

{#snippet coatOverrideNote()}
  {#if look.coatColor && look.coatColor !== 'match-skin'}
    <small class="hint-row">
      Coat color is overriding skin tone.
      <button type="button" class="mini-reset" onclick={() => applyLook('Match coat to skin', { coatColor: 'match-skin' })}> Match skin </button>
    </small>
  {/if}
{/snippet}

<div class="char-tab-stack">
  {#if showSwatches}
    <Swatches
      label="Skin tone"
      options={CHARACTER_VISUAL_OPTIONS.skin}
      value={look.skin}
      pick={(id) => applyLook('Change skin tone', { skin: id })}
    />
  {/if}

  <DeclarativeControlPanel
    ids={['lifesim.look.skin', 'lifesim.look.freckles', 'lifesim.look.tattooStyle']}
    variant="compact"
    columns="two-col"
    overrides={skinOverrides}
    showRendererHints={true}
  />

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
