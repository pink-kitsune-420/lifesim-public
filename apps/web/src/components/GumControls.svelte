<script lang="ts">
  import { CHARACTER_SPECIES_OPTIONS, type CharacterVisualSpec } from '@lifesim/bundled';
  import { DEFAULT_GUM_COLOR } from '../lib/rig3d/gum-motion';

  let { look, change }: { look: Partial<CharacterVisualSpec>; change: (patch: Partial<CharacterVisualSpec>) => void } = $props();
  const solo = $derived(look.bubbleGum === 'chew');
  const color = $derived(look.gumColor || DEFAULT_GUM_COLOR);
</script>

<label>
  <span>Bubble gum</span>
  <select aria-label="Bubble gum" value={look.bubbleGum ?? 'off'}
    onchange={(e) => change({ bubbleGum: e.currentTarget.value as CharacterVisualSpec['bubbleGum'] })}>
    {#each CHARACTER_SPECIES_OPTIONS.bubbleGum as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
  </select>
</label>
{#if look.bubbleGum && look.bubbleGum !== 'off'}
  <label>
    <span>{solo ? 'Chewing pace' : 'Chew before blowing'}</span>
    <select aria-label="Gum chewing pace" value={solo && (!look.gumChew || look.gumChew === 'off') ? 'regular' : look.gumChew ?? 'off'}
      onchange={(e) => change({ gumChew: e.currentTarget.value as CharacterVisualSpec['gumChew'] })}>
      {#each CHARACTER_SPECIES_OPTIONS.gumChew as opt (opt.id)}
        {#if !solo || opt.id !== 'off'}<option value={opt.id}>{opt.label}</option>{/if}
      {/each}
    </select>
  </label>
  <div class="gum-color">
    <label>Gum color
      <input type="color" aria-label="Gum color" value={color} onchange={(e) => change({ gumColor: e.currentTarget.value })} />
    </label>
    <input type="text" aria-label="Gum hex color" value={color} maxlength="7" spellcheck="false" pattern="#[0-9a-fA-F]{6}"
      onchange={(e) => {
        const hex = e.currentTarget.value.trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(hex)) change({ gumColor: hex });
        else e.currentTarget.value = color;
      }} />
    <button type="button" class="pill-btn" onclick={() => change({ gumColor: DEFAULT_GUM_COLOR })}>Reset pink</button>
  </div>
{/if}

<style>
  label { display: grid; gap: .3rem; min-width: 0; }
  select { max-width: 100%; min-width: 0; }
  .gum-color { display: flex; align-items: end; gap: .4rem; flex-wrap: wrap; }
  input[type='color'] { width: 4rem; height: 2rem; padding: 2px; }
  input[type='text'] { width: 6rem; font: inherit; }
</style>
