<script lang="ts">
  import {
    BODY_HAIR_PRESET_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    resolveModularHair,
    type CharacterVisualSpec,
    type FacialHairTrait,
    type MakeupConfig,
  } from '@lifesim/bundled';
  import type { OralAnimationInput } from '../../lib/rig3d';
  import { useStudio } from '../../lib/studio/session.svelte';
  import HeadFaceControls from '../HeadFaceControls.svelte';
  import IndividualFeatures from '../IndividualFeatures.svelte';
  import NailFinishControls from '../NailFinishControls.svelte';
  import GumControls from '../GumControls.svelte';

  let {
    look,
    oralState = undefined,
    onOralStateChange = undefined,
    makeupConfig = undefined,
    onMakeupChange = undefined,
    bodyHairPreset = $bindable<string | undefined>(),
    bodyHairEnabled = $bindable<boolean | undefined>(),
    onSyncFacialHair = undefined,
    onFocusCamera = undefined,
    onAfterLookChange = undefined,
    showSwatches = true,
  }: {
    look: Partial<CharacterVisualSpec>;
    oralState?: OralAnimationInput;
    onOralStateChange?: (next: OralAnimationInput) => void;
    makeupConfig?: MakeupConfig;
    onMakeupChange?: (next: MakeupConfig) => void;
    bodyHairPreset?: string;
    bodyHairEnabled?: boolean;
    onSyncFacialHair?: (val: FacialHairTrait | string) => void;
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
    <div class="swatch-groups">
      <div class="swatch-group">
        <span>Skin tone</span>
        <div class="swatches">
          {#each CHARACTER_VISUAL_OPTIONS.skin as opt (opt.id)}
            <button
              type="button"
              class="swatch-dot"
              class:on={look.skin === opt.id}
              style:--swatch={opt.swatch}
              title={opt.label}
              aria-label={`Skin tone: ${opt.label}`}
              aria-pressed={look.skin === opt.id}
              onclick={() => applyLook('Change skin tone', { skin: opt.id })}
            ></button>
          {/each}
        </div>
      </div>
      <div class="swatch-group">
        <span>Hair color</span>
        <div class="swatches">
          {#each CHARACTER_VISUAL_OPTIONS.hairColor as opt (opt.id)}
            <button
              type="button"
              class="swatch-dot"
              class:on={look.hairColor === opt.id}
              style:--swatch={opt.swatch}
              title={opt.label}
              aria-label={`Hair color: ${opt.label}`}
              aria-pressed={look.hairColor === opt.id}
              onclick={() => applyLook('Change hair color', { hairColor: opt.id })}
            ></button>
          {/each}
        </div>
      </div>
      <div class="swatch-group">
        <span>Eye color</span>
        <div class="swatches">
          {#each CHARACTER_VISUAL_OPTIONS.eyeColor as opt (opt.id)}
            <button
              type="button"
              class="swatch-dot"
              class:on={look.eyeColor === opt.id}
              style:--swatch={opt.swatch}
              title={opt.label}
              aria-label={`Eye color: ${opt.label}`}
              aria-pressed={look.eyeColor === opt.id}
              onclick={() => applyLook('Change eye color', { eyeColor: opt.id })}
            ></button>
          {/each}
        </div>
      </div>
    </div>
  {/if}

  <div class="two-col">
    <label>
      <span>Skin tone</span>
      <select
        aria-label="Skin tone"
        value={look.skin ?? 'peach'}
        onchange={(e) => applyLook('Change skin tone', { skin: e.currentTarget.value })}
      >
        {#each CHARACTER_VISUAL_OPTIONS.skin as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
      {#if look.coatColor && look.coatColor !== 'match-skin'}
        <small class="hint-row">
          Coat color is overriding skin tone.
          <button type="button" class="mini-reset" onclick={() => applyLook('Match coat to skin', { coatColor: 'match-skin' })}>
            Match skin
          </button>
        </small>
      {/if}
    </label>
    <label>
      <span>Hair style</span>
      <select
        aria-label="Hair style"
        value={look.hairStyle ?? 'wavy'}
        onchange={(e) => {
          const hairStyle = e.currentTarget.value;
          applyLook('Change hair style', { hairStyle, ...resolveModularHair({ hairStyle }) });
        }}
      >
        {#each CHARACTER_VISUAL_OPTIONS.hairStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Hair color</span>
      <select
        aria-label="Hair color"
        value={look.hairColor ?? 'espresso'}
        onchange={(e) => applyLook('Change hair color', { hairColor: e.currentTarget.value })}
      >
        {#each CHARACTER_VISUAL_OPTIONS.hairColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Facial hair</span>
      <select
        aria-label="Facial hair"
        value={look.facialHair ?? 'none'}
        onchange={(e) => {
          const val = e.currentTarget.value;
          onAfterLookChange?.();
          if (onSyncFacialHair) onSyncFacialHair(val);
          else studio.edit('lifesim.look.facialHair', val);
        }}
      >
        {#each CHARACTER_VISUAL_OPTIONS.facialHair as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Glasses</span>
      <select
        aria-label="Glasses"
        value={look.glasses ?? 'none'}
        onchange={(e) => applyLook('Change glasses', { glasses: e.currentTarget.value })}
      >
        {#each CHARACTER_VISUAL_OPTIONS.glasses as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Earrings</span>
      <select
        aria-label="Earrings"
        value={look.earrings ?? 'none'}
        onchange={(e) => applyLook('Change earrings', { earrings: e.currentTarget.value })}
      >
        {#each CHARACTER_VISUAL_OPTIONS.earrings as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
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
    {#if bodyHairPreset !== undefined && bodyHairEnabled !== undefined}
      <label>
        <span>Body hair density</span>
        <select aria-label="Body hair density" bind:value={bodyHairPreset}>
          {#each BODY_HAIR_PRESET_OPTIONS as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
        </select>
      </label>
      <label class="inline-check-row">
        <input type="checkbox" checked={!bodyHairEnabled} onchange={(e) => (bodyHairEnabled = !e.currentTarget.checked)} />
        <span>No Body Hair Growth</span>
      </label>
    {/if}
  </div>

  <HeadFaceControls
    {look}
    {oralState}
    {makeupConfig}
    {onMakeupChange}
    {onOralStateChange}
    onChange={(nextLook) => {
      onAfterLookChange?.();
      studio.choose('Edit head & face', nextLook);
    }}
  />

  <IndividualFeatures section="eyes" focus={onFocusCamera} {look} change={(patch) => applyLook('Edit optics', patch)} />

  <details class="char-adv">
    <summary>Nails, polish &amp; gum</summary>
    <div class="char-tab-stack adv-body">
      <NailFinishControls
        {look}
        change={(field, value) => {
          onAfterLookChange?.();
          studio.edit('lifesim.look.' + field, value);
        }}
      />
      <GumControls {look} change={(patch) => applyLook('Change gum', patch)} />
    </div>
  </details>
</div>
