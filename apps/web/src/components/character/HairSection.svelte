<script lang="ts">
  import {
    BODY_HAIR_PRESET_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    resolveModularHair,
    type CharacterVisualSpec,
    type FacialHairTrait,
  } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import DeclarativeControlPanel, { type FieldOverride } from '../DeclarativeControlPanel.svelte';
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

  const hairOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.hairStyle': {
      label: 'Hair style',
      value: look.hairStyle ?? 'wavy',
      options: CHARACTER_VISUAL_OPTIONS.hairStyle,
      onChange: (v) => {
        const hairStyle = String(v);
        applyLook('Change hair style', { hairStyle, ...resolveModularHair({ hairStyle }) });
      },
    },
    'lifesim.look.hairColor': {
      label: 'Hair color',
      value: look.hairColor ?? 'espresso',
      options: CHARACTER_VISUAL_OPTIONS.hairColor,
      onChange: (v) => applyLook('Change hair color', { hairColor: String(v) }),
    },
    'lifesim.look.facialHair': {
      label: 'Facial hair',
      value: look.facialHair ?? 'none',
      options: CHARACTER_VISUAL_OPTIONS.facialHair,
      onChange: (v) => {
        const val = String(v);
        onAfterLookChange?.();
        if (onSyncFacialHair) onSyncFacialHair(val);
        else studio.edit('lifesim.look.facialHair', val);
      },
    },
  });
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

  <DeclarativeControlPanel
    ids={['lifesim.look.hairStyle', 'lifesim.look.hairColor', 'lifesim.look.facialHair']}
    variant="compact"
    columns="two-col"
    overrides={hairOverrides}
    showRendererHints={true}
  />

  {#if bodyHairPreset !== undefined && bodyHairEnabled !== undefined}
    <div class="two-col">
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
    </div>
  {/if}
</div>
