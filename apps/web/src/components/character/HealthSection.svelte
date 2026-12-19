<script lang="ts">
  import type { CharacterVisualSpec } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import BodyMaterialControls from '../BodyMaterialControls.svelte';
  import StudioControl from '../StudioControl.svelte';

  let {
    look,
    onAfterLookChange = undefined,
  }: {
    look: Partial<CharacterVisualSpec>;
    onAfterLookChange?: () => void;
  } = $props();

  const studio = useStudio();
  // Circulation and temperature have no curated widget; they render from the registry here. Self-repair lives with the
  // skin marks it heals.
  const physiology = [
    ['circulatoryFluidId', 'Circulatory fluid'],
    ['thermoregulationMode', 'Temperature control'],
    ['internalOrganOverride', 'Internal organ set'],
  ] as const;
</script>

<div class="char-tab-stack">
  <BodyMaterialControls
    part="organs"
    {look}
    change={(patch) => {
      onAfterLookChange?.();
      studio.choose('Change organs', patch);
    }}
  />
  <div class="slider-grid" role="group" aria-label="Circulation and temperature">
    {#each physiology as [key, label] (key)}
      <StudioControl id={'lifesim.look.' + key} {label} />
    {/each}
  </div>
</div>
