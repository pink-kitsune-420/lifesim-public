<script lang="ts">
  import { setEditionAddonEnabled, speciesCapabilitiesFor, type AnatomyModExtension, type MeasurementUnit, type RigPalette } from '@lifesim/bundled';
  import type { Fields } from '../../lib/body-shape';
  import AnatomyExtensionsPanel from '../AnatomyExtensionsPanel.svelte';

  interface EditionAddonEntry {
    addon: { id: string; label: string; description: string; ageGate?: number };
    enabled: boolean;
  }

  let {
    extensions,
    customAnatomy,
    palette,
    measureUnit = 'metric',
    endocrineSlot = undefined,
    installedAddons = [],
    onAddonToggled = undefined,
    modAttachmentsCount = 0,
    modAnimationsCount = 0,
    onOpenLibrary = undefined,
  }: {
    extensions: AnatomyModExtension[];
    customAnatomy: Fields;
    palette: RigPalette;
    measureUnit?: MeasurementUnit;
    endocrineSlot?: import('svelte').Snippet;
    installedAddons?: readonly EditionAddonEntry[];
    onAddonToggled?: (id: string, enabled: boolean) => void;
    modAttachmentsCount?: number;
    modAnimationsCount?: number;
    onOpenLibrary?: () => void;
  } = $props();

  let pendingAddon = $state<string | null>(null);

  const hasHiddenWearablesWhileClothed = $derived.by(() => {
    if (palette.dressState !== 'clothed') return false;
    const isSet = (v: unknown) => v !== undefined && v !== null && v !== false && v !== '' && v !== 'none';
    for (const [k, v] of Object.entries(customAnatomy)) {
      const bare = k.includes(':') ? k.slice(k.indexOf(':') + 1) : k;
      if (
        (bare === 'collarStyle' || bare === 'shibariHarness' || bare === 'blindfoldStyle' || bare === 'gagStyle' || bare === 'chastityStyle') &&
        isSet(v)
      ) {
        return true;
      }
      if ((bare === 'leashAttached' || bare === 'collarBell') && v === true) return true;
    }
    return false;
  });
</script>

<div class="char-tab-stack">
  {#if hasHiddenWearablesWhileClothed}
    <p class="empty-hint" role="note" data-testid="clothed-wearables-hint">
      Some fitted accessory wearables are hidden in Clothed mode. Switch Wear mode in Outfit to Figure (18+) to preview them.
    </p>
  {/if}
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

  {#if extensions.length > 0}
    <section class="block" aria-label="Installed body and roleplay extensions">
      {#if speciesCapabilitiesFor(palette).skeletal}
        <p class="empty-hint">
          This rig starts with bare bones. Some attachments need a skeletal override. Your settings stay saved when a fitting is unavailable.
        </p>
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
