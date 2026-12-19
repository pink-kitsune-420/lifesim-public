<script lang="ts">
  import {
    BODY_HAIR_PRESET_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    resolveModularHair,
    type CharacterVisualSpec,
    type FacialHairTrait,
  } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import Swatches from './Swatches.svelte';

  let {
    look,
    bodyHairPreset = $bindable<string | undefined>(),
    bodyHairEnabled = $bindable<boolean | undefined>(),
    onSyncFacialHair = undefined,
    onAfterLookChange = undefined,
    showSwatches = true,
  }: {
    look: Partial<CharacterVisualSpec>;
    bodyHairPreset?: string;
    bodyHairEnabled?: boolean;
    onSyncFacialHair?: (val: FacialHairTrait | string) => void;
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
      label="Hair color"
      options={CHARACTER_VISUAL_OPTIONS.hairColor}
      value={look.hairColor}
      pick={(id) => applyLook('Change hair color', { hairColor: id })}
    />
  {/if}

  <div class="two-col">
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
</div>
