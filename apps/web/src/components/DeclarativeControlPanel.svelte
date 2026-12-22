<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useStudio } from '../lib/studio/session.svelte';
  import type { ControlContext, Value } from '../lib/studio/registry';
  import type { ControlGroup } from '../lib/studio/sections';
  import StudioControlField, { type FieldOption, type FieldSlotArgs } from './StudioControlField.svelte';

  export interface FieldOverride {
    label?: string;
    options?: readonly FieldOption[];
    extraOption?: FieldOption;
    value?: Value;
    onChange?: (value: Value) => void;
    hint?: string;
    statusNote?: string;
    disabledReason?: string;
    measurement?: string;
    focus?: () => void;
    colorFallback?: string;
    hidden?: boolean;
    slot?: Snippet<[FieldSlotArgs]>;
    footerSlot?: Snippet;
  }

  let {
    ids = undefined,
    category = undefined,
    group = undefined,
    owner = undefined,
    variant = 'compact',
    columns = 'two-col',
    searchable = false,
    searchPlaceholder = 'Filter controls…',
    showRendererHints = false,
    overrides = {},
    readContext = undefined,
    headerSlot = undefined,
    footerSlot = undefined,
  }: {
    ids?: readonly string[];
    category?: string;
    group?: ControlGroup;
    owner?: string;
    variant?: 'compact' | 'inspector';
    columns?: 'two-col' | 'slider-grid' | 'stack';
    searchable?: boolean;
    searchPlaceholder?: string;
    showRendererHints?: boolean;
    overrides?: Record<string, FieldOverride>;
    readContext?: ControlContext;
    headerSlot?: Snippet;
    footerSlot?: Snippet;
  } = $props();

  const studio = useStudio();
  let query = $state('');
  const ctx = $derived<ControlContext>(readContext ?? { renderer: studio.view.renderer });
  const readFn = (k: string) => studio.value(k);

  const visibleIds = $derived.by(() => {
    const base = ids
      ? ids.filter((id) => !!studio.registry.get(id))
      : studio.registry
          .list(searchable ? query : '', {
            ...(category ? { category } : {}),
            ...(group ? { group } : {}),
            ...(owner ? { owner } : {}),
          })
          .filter((d) => d.level !== 'developer')
          .map((d) => d.id);
    const q = searchable && ids ? query.trim().toLowerCase() : '';
    return base.filter((id) => {
      const ov = overrides[id];
      if (ov?.hidden) return false;
      if (!studio.registry.visible(id, readFn, ctx)) return false;
      if (q) {
        const d = studio.registry.get(id);
        const text = `${id} ${ov?.label ?? d?.label ?? ''} ${d?.description ?? ''} ${(d?.keywords ?? []).join(' ')}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  });
</script>

<div class="dcp-root" data-declarative-panel data-group={group} data-category={category}>
  {#if headerSlot}{@render headerSlot()}{/if}
  {#if searchable}
    <input class="dcp-search" type="search" aria-label={searchPlaceholder} placeholder={searchPlaceholder} bind:value={query} />
  {/if}
  <div class={columns === 'slider-grid' ? 'slider-grid' : columns === 'stack' ? 'dcp-stack' : 'two-col'}>
    {#each visibleIds as id (id)}
      {@const ov = overrides[id]}
      <StudioControlField
        {id}
        {variant}
        label={ov?.label}
        options={ov?.options}
        extraOption={ov?.extraOption}
        valueOverride={ov?.value}
        onChangeOverride={ov?.onChange}
        disabledReasonOverride={ov?.disabledReason}
        hint={ov?.hint}
        statusNote={ov?.statusNote}
        measurement={ov?.measurement}
        focus={ov?.focus}
        colorFallback={ov?.colorFallback}
        context={ctx}
        showRendererHint={showRendererHints}
        slot={ov?.slot}
        footerSlot={ov?.footerSlot}
      />
    {/each}
  </div>
  {#if footerSlot}{@render footerSlot()}{/if}
</div>

<style>
  .dcp-root {
    display: grid;
    gap: 0.55rem;
    min-width: 0;
  }
  .dcp-stack {
    display: grid;
    gap: 0.65rem;
    min-width: 0;
  }
  .dcp-search {
    min-width: 0;
    width: 100%;
    padding: 0.45rem 0.65rem;
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    font: inherit;
    font-size: 0.82rem;
  }
</style>
