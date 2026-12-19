<script lang="ts">
  import type { CharacterVisualSpec } from '@lifesim/bundled';
  import type { OralAnimationInput } from '../../lib/rig3d';
  import { useStudio } from '../../lib/studio/session.svelte';
  import HeadFaceControls from '../HeadFaceControls.svelte';
  import NailFinishControls from '../NailFinishControls.svelte';
  import GumControls from '../GumControls.svelte';

  let {
    look,
    oralState = undefined,
    onOralStateChange = undefined,
    onAfterLookChange = undefined,
    onOpenMotion = undefined,
  }: {
    look: Partial<CharacterVisualSpec>;
    oralState?: OralAnimationInput;
    onOralStateChange?: (next: OralAnimationInput) => void;
    onAfterLookChange?: () => void;
    /** Where this screen keeps mouth motion, when it is not on this page. */
    onOpenMotion?: () => void;
  } = $props();

  const studio = useStudio();
  function applyLook(label: string, patch: Partial<CharacterVisualSpec>) {
    onAfterLookChange?.();
    studio.choose(label, patch);
  }
</script>

<div class="char-tab-stack">
  <HeadFaceControls part="mouth" {look} {oralState} {onOralStateChange} onChange={(nextLook) => applyLook('Edit mouth & teeth', nextLook)} />
  {#if !onOralStateChange && onOpenMotion}
    <p class="hint-row">
      Mouth motion is animation, kept in Poses &amp; Motion.
      <button type="button" class="mini-reset" onclick={onOpenMotion}>Open Poses &amp; Motion</button>
    </p>
  {/if}
  <GumControls {look} change={(patch) => applyLook('Change gum', patch)} />
  <section class="group-block" aria-label="Nails">
    <h4>Nails &amp; polish</h4>
    <NailFinishControls
      {look}
      change={(field, value) => {
        onAfterLookChange?.();
        studio.edit('lifesim.look.' + field, value);
      }}
    />
  </section>
</div>
