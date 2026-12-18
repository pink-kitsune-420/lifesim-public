<script lang="ts">
  import { CHARACTER_BODY_OPTIONS, CHARACTER_VISUAL_OPTIONS, type CharacterVisualSpec } from '@lifesim/bundled';
  import { useStudio } from '../../lib/studio/session.svelte';

  let {
    look,
    topChoices = CHARACTER_BODY_OPTIONS.topStyle,
    dressState = undefined,
    onDressStateChange = undefined,
    adultAddonEnabled = false,
    appearanceNote = undefined,
    onAppearanceNoteChange = undefined,
    extraSlot = undefined,
    onAfterLookChange = undefined,
  }: {
    look: Partial<CharacterVisualSpec>;
    topChoices?: readonly { id: string; label: string }[];
    dressState?: 'clothed' | 'basewear' | 'uncensored';
    onDressStateChange?: (next: 'clothed' | 'basewear' | 'uncensored') => void;
    adultAddonEnabled?: boolean;
    appearanceNote?: string;
    onAppearanceNoteChange?: (next: string) => void;
    extraSlot?: import('svelte').Snippet;
    onAfterLookChange?: () => void;
  } = $props();

  const studio = useStudio();

  function applyLook(label: string, patch: Partial<CharacterVisualSpec>) {
    onAfterLookChange?.();
    studio.choose(label, patch);
  }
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

  <div class="two-col">
    <label>
      <span>Top style</span>
      <select
        aria-label="Top style"
        value={look.topStyle ?? 'tee'}
        onchange={(e) => applyLook('Change top style', { topStyle: e.currentTarget.value as CharacterVisualSpec['topStyle'] })}
      >
        {#each topChoices as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Top color</span>
      <select
        aria-label="Top color"
        value={look.outfitColor ?? 'slate'}
        onchange={(e) => applyLook('Change top color', { outfitColor: e.currentTarget.value })}
      >
        {#each CHARACTER_VISUAL_OPTIONS.outfitColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Bottom style</span>
      <select
        aria-label="Bottom style"
        value={look.bottomStyle ?? 'jeans'}
        onchange={(e) => applyLook('Change bottom style', { bottomStyle: e.currentTarget.value as CharacterVisualSpec['bottomStyle'] })}
      >
        {#each CHARACTER_BODY_OPTIONS.bottomStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Bottom color</span>
      <select
        aria-label="Bottom color"
        value={look.bottomColor ?? 'denim'}
        onchange={(e) => applyLook('Change bottom color', { bottomColor: e.currentTarget.value })}
      >
        {#each CHARACTER_BODY_OPTIONS.bottomColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Shoes</span>
      <select
        aria-label="Shoes"
        value={look.shoeStyle ?? 'sneakers'}
        onchange={(e) => applyLook('Change shoes', { shoeStyle: e.currentTarget.value as CharacterVisualSpec['shoeStyle'] })}
      >
        {#each CHARACTER_BODY_OPTIONS.shoeStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
    <label>
      <span>Shoe color</span>
      <select
        aria-label="Shoe color"
        value={look.shoeColor ?? 'white'}
        onchange={(e) => applyLook('Change shoe color', { shoeColor: e.currentTarget.value })}
      >
        {#each CHARACTER_BODY_OPTIONS.shoeColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
      </select>
    </label>
  </div>

  {#if appearanceNote !== undefined && onAppearanceNoteChange}
    <label class="full">
      <span>Appearance note <small>(optional detail for AI scenes &amp; dialogue)</small></span>
      <input
        type="text"
        value={appearanceNote}
        maxlength="180"
        placeholder="e.g. paint smudges on knuckles, silver hoop earrings…"
        oninput={(e) => onAppearanceNoteChange(e.currentTarget.value)}
      />
    </label>
  {/if}

  {#if extraSlot}{@render extraSlot()}{/if}
</div>
