<script lang="ts">
  import { setEditionAddonEnabled, type AnatomyModExtension, type MeasurementUnit, type RigPalette } from '@lifesim/bundled';
  import type { Fields } from '../../lib/body-shape';
  import { preserveDefaults } from '../../lib/body-shape';
  import AnatomyExtensionsPanel from '../AnatomyExtensionsPanel.svelte';

  interface EditionAddonEntry {
    addon: { id: string; label: string; description: string; ageGate?: number };
    enabled: boolean;
  }

  let {
    extensions,
    customAnatomy,
    onCustomAnatomyChange = undefined,
    palette,
    measureUnit = 'metric',
    endocrineSlot = undefined,
    installedAddons = [],
    onAddonToggled = undefined,
    pronouns = undefined,
    onPronounsChange = undefined,
    age = undefined,
    onAgeChange = undefined,
    onIndependentLook = undefined,
    modAttachmentsCount = 0,
    modAnimationsCount = 0,
    onOpenLibrary = undefined,
  }: {
    extensions: AnatomyModExtension[];
    customAnatomy: Fields;
    onCustomAnatomyChange?: (next: Fields) => void;
    palette: RigPalette;
    measureUnit?: MeasurementUnit;
    endocrineSlot?: import('svelte').Snippet;
    installedAddons?: readonly EditionAddonEntry[];
    onAddonToggled?: (id: string, enabled: boolean) => void;
    pronouns?: string;
    onPronounsChange?: (next: string) => void;
    age?: number;
    onAgeChange?: (next: number) => void;
    onIndependentLook?: () => void;
    modAttachmentsCount?: number;
    modAnimationsCount?: number;
    onOpenLibrary?: () => void;
  } = $props();

  let pendingAddon = $state<string | null>(null);
</script>

<div class="char-tab-stack">
  {#if installedAddons.length > 0}
    <div class="panel-box">
      <strong>Installed Edition Add-ons</strong>
      <div class="chip-strip">
        {#each installedAddons as ea (ea.addon.id)}
          {#if ea.enabled}
            <button
              type="button"
              class="chip-btn"
              onclick={() => {
                setEditionAddonEnabled(ea.addon.id, false);
                pendingAddon = null;
                onAddonToggled?.(ea.addon.id, false);
              }}
            >
              Disable {ea.addon.label}
            </button>
          {:else if !ea.addon.ageGate}
            <button
              type="button"
              class="chip-btn"
              onclick={() => {
                setEditionAddonEnabled(ea.addon.id, true);
                onAddonToggled?.(ea.addon.id, true);
              }}
            >
              Enable {ea.addon.label}
            </button>
          {:else if pendingAddon === ea.addon.id}
            <button
              type="button"
              class="chip-btn active"
              onclick={() => {
                setEditionAddonEnabled(ea.addon.id, true);
                pendingAddon = null;
                onAddonToggled?.(ea.addon.id, true);
              }}
            >
              I confirm I am {ea.addon.ageGate}+ — Enable {ea.addon.label}
            </button>
            <button type="button" class="chip-btn" onclick={() => (pendingAddon = null)}>Cancel</button>
          {:else}
            <button type="button" class="chip-btn" onclick={() => (pendingAddon = ea.addon.id)}>
              Enable {ea.addon.label} ({ea.addon.ageGate}+)…
            </button>
          {/if}
        {/each}
      </div>
    </div>
  {/if}

  {#if endocrineSlot}{@render endocrineSlot()}{/if}

  {#if pronouns !== undefined && onPronounsChange}
    <div class="two-col">
      <label>
        <span>Pronouns</span>
        <input
          type="text"
          aria-label="Character pronouns"
          maxlength="40"
          value={pronouns}
          onchange={(e) => {
            onCustomAnatomyChange?.(preserveDefaults(extensions, customAnatomy, palette));
            onIndependentLook?.();
            onPronounsChange(e.currentTarget.value.trim());
          }}
        />
      </label>
      {#if age !== undefined && onAgeChange}
        <label>
          <span>Adult age <output>{age}</output></span>
          <input
            type="range"
            aria-label="Adult age"
            min="18"
            max="85"
            value={age}
            oninput={(e) => onAgeChange(e.currentTarget.valueAsNumber)}
          />
        </label>
      {/if}
    </div>
  {/if}

  {#if extensions.length > 0}
    <section class="block" aria-label="Installed body and roleplay extensions">
      {#if palette.speciesModel === 'skeleton'}
        <p class="empty-hint">This rig starts with bare bones. Some attachments need a skeletal override. Your settings stay saved when a fitting is unavailable.</p>
      {/if}
      <AnatomyExtensionsPanel speciesId={palette.speciesModel ?? 'human'} {extensions} values={customAnatomy} unit={measureUnit} />
    </section>
  {:else}
    <p class="empty-hint">No active anatomy extensions for the current age or edition settings.</p>
  {/if}

  {#if (modAttachmentsCount > 0 || modAnimationsCount > 0) && onOpenLibrary}
    <div class="panel-box">
      <strong>External 3D Mod Hooks ({modAttachmentsCount} meshes · {modAnimationsCount} animations)</strong>
      <p>Animation clips are available in Poses &amp; Motion alongside the built-in layers.</p>
      <button type="button" class="chip-btn" onclick={onOpenLibrary}>Open Poses &amp; Motion</button>
    </div>
  {/if}
</div>
