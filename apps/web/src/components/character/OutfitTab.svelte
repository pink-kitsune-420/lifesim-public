<script lang="ts">
  import { CHARACTER_BODY_OPTIONS, CHARACTER_VISUAL_OPTIONS, garmentHandles, type CharacterVisualSpec } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';
  import DeclarativeControlPanel, { type FieldOverride } from '../DeclarativeControlPanel.svelte';
  import StudioControl from '../StudioControl.svelte';

  let {
    look,
    topChoices = CHARACTER_BODY_OPTIONS.topStyle,
    dressState = undefined,
    onDressStateChange = undefined,
    adultAddonEnabled = false,
    extraSlot = undefined,
    onAfterLookChange = undefined,
  }: {
    look: Partial<CharacterVisualSpec>;
    topChoices?: readonly { id: string; label: string }[];
    dressState?: 'clothed' | 'basewear' | 'uncensored';
    onDressStateChange?: (next: 'clothed' | 'basewear' | 'uncensored') => void;
    adultAddonEnabled?: boolean;
    extraSlot?: import('svelte').Snippet;
    onAfterLookChange?: () => void;
  } = $props();

  const studio = useStudio();

  function applyLook(label: string, patch: Partial<CharacterVisualSpec>) {
    onAfterLookChange?.();
    studio.choose(label, patch);
  }

  const outfitOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.topStyle': {
      label: 'Top style',
      value: look.topStyle ?? 'tee',
      options: topChoices,
      onChange: (v) => applyLook('Change top style', { topStyle: String(v) as CharacterVisualSpec['topStyle'] }),
    },
    'lifesim.look.outfitColor': {
      label: 'Top color',
      value: look.outfitColor ?? 'slate',
      options: CHARACTER_VISUAL_OPTIONS.outfitColor,
      onChange: (v) => applyLook('Change top color', { outfitColor: String(v) }),
    },
    'lifesim.look.bottomStyle': {
      label: 'Bottom style',
      value: look.bottomStyle ?? 'jeans',
      options: CHARACTER_BODY_OPTIONS.bottomStyle,
      onChange: (v) => applyLook('Change bottom style', { bottomStyle: String(v) as CharacterVisualSpec['bottomStyle'] }),
    },
    'lifesim.look.bottomColor': {
      label: 'Bottom color',
      value: look.bottomColor ?? 'denim',
      options: CHARACTER_BODY_OPTIONS.bottomColor,
      onChange: (v) => applyLook('Change bottom color', { bottomColor: String(v) }),
    },
    'lifesim.look.shoeStyle': {
      label: 'Shoes',
      value: look.shoeStyle ?? 'sneakers',
      options: CHARACTER_BODY_OPTIONS.shoeStyle,
      onChange: (v) => applyLook('Change shoes', { shoeStyle: String(v) as CharacterVisualSpec['shoeStyle'] }),
    },
    'lifesim.look.shoeColor': {
      label: 'Shoe color',
      value: look.shoeColor ?? 'white',
      options: CHARACTER_BODY_OPTIONS.shoeColor,
      onChange: (v) => applyLook('Change shoe color', { shoeColor: String(v) }),
    },
  });

  const accessoryOverrides = $derived<Record<string, FieldOverride>>({
    'lifesim.look.glasses': {
      label: 'Glasses',
      value: look.glasses ?? 'none',
      options: CHARACTER_VISUAL_OPTIONS.glasses,
      onChange: (v) => applyLook('Change glasses', { glasses: String(v) }),
    },
    'lifesim.look.earrings': {
      label: 'Earrings',
      value: look.earrings ?? 'none',
      options: CHARACTER_VISUAL_OPTIONS.earrings,
      onChange: (v) => applyLook('Change earrings', { earrings: String(v) }),
    },
  });
</script>

<div class="char-tab-stack">
  {#if dressState !== undefined && onDressStateChange}
    <div class="two-col">
      <label>
        <span>Wear mode</span>
        <select
          aria-label="Character wear mode"
          value={dressState}
          onchange={(e) => onDressStateChange(e.currentTarget.value as 'clothed' | 'basewear' | 'uncensored')}
        >
          <option value="clothed">Clothed</option>
          <option value="basewear">Basewear</option>
          {#if adultAddonEnabled}
            <option value="uncensored">Figure (18+ Add-on)</option>
          {/if}
        </select>
      </label>
    </div>
  {/if}

  <DeclarativeControlPanel
    ids={[
      'lifesim.look.topStyle',
      'lifesim.look.outfitColor',
      'lifesim.look.bottomStyle',
      'lifesim.look.bottomColor',
      'lifesim.look.shoeStyle',
      'lifesim.look.shoeColor',
    ]}
    variant="compact"
    columns="two-col"
    overrides={outfitOverrides}
    showRendererHints={true}
  />

  <section class="group-block" aria-label="Accessories">
    <h4>Accessories</h4>
    <DeclarativeControlPanel
      ids={['lifesim.look.glasses', 'lifesim.look.earrings']}
      variant="compact"
      columns="two-col"
      overrides={accessoryOverrides}
      showRendererHints={true}
    />
  </section>

  <section class="group-block" aria-label="Fit and wear">
    <h4>Fit &amp; wear</h4>
    <div class="slider-grid">
      <StudioControl id="lifesim.look.garmentEasePct" />
      <StudioControl id="lifesim.look.garmentDrapePct" />
      {#each garmentHandles as handle (handle.key)}
        <StudioControl id={'lifesim.look.' + handle.key} />
      {/each}
    </div>
  </section>

  {#if extraSlot}{@render extraSlot()}{/if}
</div>
