<script lang="ts">
  import { CHARACTER_SPECIES_OPTIONS, type CharacterVisualSpec } from '@lifesim/bundled';
  import { DEFAULT_GUM_COLOR } from '../lib/rig3d/gum-motion';
  import DeclarativeControlPanel, { type FieldOverride } from './DeclarativeControlPanel.svelte';
  import type { FieldSlotArgs } from './StudioControlField.svelte';

  let { look, change }: { look: Partial<CharacterVisualSpec>; change: (patch: Partial<CharacterVisualSpec>) => void } = $props();
  const solo = $derived(look.bubbleGum === 'chew');
  const color = $derived(look.gumColor || DEFAULT_GUM_COLOR);

  const overrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.bubbleGum': {
      label: 'Bubble gum',
      value: look.bubbleGum ?? 'off',
      options: CHARACTER_SPECIES_OPTIONS.bubbleGum,
      onChange: (v) => change({ bubbleGum: String(v) as CharacterVisualSpec['bubbleGum'] }),
    },
    'lifesim.look.gumChew': {
      label: solo ? 'Chewing pace' : 'Chew before blowing',
      value: solo && (!look.gumChew || look.gumChew === 'off') ? 'regular' : (look.gumChew ?? 'off'),
      options: CHARACTER_SPECIES_OPTIONS.gumChew.filter((opt) => !solo || opt.id !== 'off'),
      onChange: (v) => change({ gumChew: String(v) as CharacterVisualSpec['gumChew'] }),
    },
    'lifesim.look.gumColor': {
      label: 'Gum color',
      value: color,
      colorFallback: DEFAULT_GUM_COLOR,
      onChange: (v) => change({ gumColor: String(v) }),
      slot: gumColorSlot,
    },
  });
</script>

{#snippet gumColorSlot({ disabledReason, set }: FieldSlotArgs)}
  <div class="gum-color">
    <label>
      Gum color
      <input type="color" aria-label="Gum color" disabled={!!disabledReason} value={color} onchange={(e) => set(e.currentTarget.value)} />
    </label>
    <input
      type="text"
      aria-label="Gum hex color"
      disabled={!!disabledReason}
      value={color}
      maxlength="7"
      spellcheck="false"
      pattern="#[0-9a-fA-F]{6}"
      onchange={(e) => {
        const hex = e.currentTarget.value.trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(hex)) set(hex);
        else e.currentTarget.value = color;
      }}
    />
    <button type="button" class="pill-btn" disabled={!!disabledReason} onclick={() => set(DEFAULT_GUM_COLOR)}>Reset pink</button>
  </div>
{/snippet}

<DeclarativeControlPanel
  ids={['lifesim.look.bubbleGum', 'lifesim.look.gumChew', 'lifesim.look.gumColor']}
  variant="compact"
  columns="stack"
  {overrides}
  showRendererHints={true}
/>

<style>
  label {
    display: grid;
    gap: 0.3rem;
    min-width: 0;
    font-size: 0.8rem;
  }
  .gum-color {
    display: flex;
    align-items: end;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  input[type='color'] {
    width: 4rem;
    height: 2rem;
    padding: 2px;
  }
  input[type='text'] {
    width: 6rem;
    font: inherit;
  }
</style>
