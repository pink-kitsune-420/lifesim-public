<script lang="ts">
  import { CHARACTER_VISUAL_OPTIONS, type CharacterVisualSpec, type MakeupConfig } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import HeadFaceControls from '../HeadFaceControls.svelte';
  import IndividualFeatures from '../IndividualFeatures.svelte';
  import Swatches from './Swatches.svelte';

  let {
    look,
    makeupConfig = undefined,
    onMakeupChange = undefined,
    onFocusCamera = undefined,
    onAfterLookChange = undefined,
    showSwatches = true,
  }: {
    look: Partial<CharacterVisualSpec>;
    makeupConfig?: MakeupConfig;
    onMakeupChange?: (next: MakeupConfig) => void;
    onFocusCamera?: (mode: 'face' | 'full') => void;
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
      label="Eye color"
      options={CHARACTER_VISUAL_OPTIONS.eyeColor}
      value={look.eyeColor}
      pick={(id) => applyLook('Change eye color', { eyeColor: id })}
    />
  {/if}

  <HeadFaceControls part="face" {look} {makeupConfig} {onMakeupChange} onChange={(nextLook) => applyLook('Edit head & face', nextLook)} />

  <IndividualFeatures section="eyes" focus={onFocusCamera} {look} change={(patch) => applyLook('Edit optics', patch)} />
</div>
