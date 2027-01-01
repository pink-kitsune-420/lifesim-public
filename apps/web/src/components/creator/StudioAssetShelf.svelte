<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { creatorLibrary, type CreatorAssetKind, type CreatorAssetRecord } from '../../lib/creator/creator-library';
  import { importCreatorFile } from '../../lib/creator/creator-bundle';

  let {
    open = $bindable(false),
    filterKind = 'all',
    onUseAsset,
    onStatus,
  }: {
    open?: boolean;
    filterKind?: CreatorAssetKind | 'all';
    onUseAsset?: (rec: CreatorAssetRecord) => void;
    onStatus?: (msg: string) => void;
  } = $props();

  let activeKind = $state<CreatorAssetKind | 'all'>('all');
  let query = $state('');
  let rev = $state(0);
  let dragOver = $state(false);
  let fileInput = $state<HTMLInputElement | undefined>();

  $effect(() => {
    activeKind = filterKind;
  });

  const unsub = creatorLibrary.subscribe(() => (rev += 1));
  onMount(() => {
    void creatorLibrary.hydrate().then(() => (rev += 1));
  });
  onDestroy(() => unsub());

  const items = $derived.by(() => {
    void rev;
    const base =
      activeKind === 'character'
        ? creatorLibrary.allCharacters()
        : activeKind === 'all'
          ? [...creatorLibrary.allCharacters(), ...creatorLibrary.list().filter((r) => r.kind !== 'character')]
          : creatorLibrary.byKind(activeKind);
    const q = query.trim().toLowerCase();
    return base.filter((r) => !q || r.name.toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q)));
  });

  async function handleFiles(files: FileList | null | undefined) {
    if (!files?.length) return;
    let total = 0;
    for (const file of Array.from(files)) {
      const buf = await file.arrayBuffer();
      const res = await importCreatorFile(file.name, buf);
      total += res.imported.length;
      if (res.notes.length) onStatus?.(res.notes[0]!);
      else if (res.errors.length) onStatus?.(res.errors[0]!);
    }
    if (total > 0) rev += 1;
  }
</script>

{#if open}
  <aside
    class="sas"
    class:drag={dragOver}
    data-testid="studio-asset-shelf"
    aria-label="Modular Creator Asset Shelf"
    ondragover={(e) => {
      e.preventDefault();
      dragOver = true;
    }}
    ondragleave={() => (dragOver = false)}
    ondrop={(e) => {
      e.preventDefault();
      dragOver = false;
      void handleFiles(e.dataTransfer?.files);
    }}
  >
    <div class="sas-head">
      <strong>Asset Shelf</strong>
      <div class="sas-head-actions">
        <button type="button" class="sas-btn" onclick={() => fileInput?.click()}>Import</button>
        <button type="button" class="sas-btn" aria-label="Close Asset Shelf" onclick={() => (open = false)}>×</button>
      </div>
      <input hidden type="file" multiple accept=".zip,.json,.glb,.vrm" bind:this={fileInput} onchange={() => void handleFiles(fileInput?.files)} />
    </div>

    <input class="sas-search" type="search" placeholder="Search library…" bind:value={query} />

    <div class="sas-kinds" role="tablist" aria-label="Filter library by type">
      {#each [['all', 'All'], ['character', 'Chars'], ['animation', 'Anims'], ['prop', 'Props'], ['room', 'Rooms'], ['building', 'Builds'], ['world', 'Worlds']] as [k, label]}
        <button
          type="button"
          role="tab"
          aria-selected={activeKind === k}
          class:active={activeKind === k}
          onclick={() => (activeKind = k as CreatorAssetKind | 'all')}
        >
          {label}
        </button>
      {/each}
    </div>

    <div class="sas-list">
      {#if items.length === 0}
        <p class="sas-empty">
          No items yet. Save from any tab or drop a <code>.lifesim-bundle.zip</code>, <code>.json</code>, or <code>.glb</code> here.
        </p>
      {:else}
        {#each items as item (item.id)}
          <div class="sas-item">
            <div class="sas-info">
              <span class="sas-badge">{item.kind}</span>
              <strong>{item.name}</strong>
              {#if item.description}<small>{item.description}</small>{/if}
            </div>
            <div class="sas-actions">
              <label class="sas-toggle" title="Auto-active in Solo play">
                <input
                  type="checkbox"
                  checked={item.enabled}
                  onchange={(e) => {
                    creatorLibrary.toggleEnabled(item.id, e.currentTarget.checked);
                    onStatus?.(`${e.currentTarget.checked ? 'Enabled' : 'Disabled'} ${item.name} in Solo`);
                  }}
                />
                Solo
              </label>
              {#if onUseAsset}
                <button type="button" class="sas-btn amber" onclick={() => onUseAsset(item)}>Use</button>
              {/if}
            </div>
          </div>
        {/each}
      {/if}
    </div>
  </aside>
{/if}

<style>
  .sas {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 280px;
    max-width: 100%;
    padding: 10px;
    background: #141821;
    border-left: 1px solid #2b3446;
    color: #f4f1ea;
    min-height: 0;
    overflow: hidden;
    box-sizing: border-box;
  }
  .sas.drag {
    outline: 2px dashed #ffb64d;
    outline-offset: -4px;
  }
  .sas-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }
  .sas-head-actions {
    display: flex;
    gap: 4px;
  }
  .sas-search {
    background: #1d2330;
    color: #f4f1ea;
    border: 1px solid #334057;
    border-radius: 7px;
    padding: 6px 8px;
    font-size: 12px;
    width: 100%;
    box-sizing: border-box;
  }
  .sas-kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .sas-kinds button {
    background: #1d2330;
    color: #b7c3d8;
    border: 1px solid #2d384d;
    border-radius: 999px;
    padding: 3px 8px;
    font-size: 11px;
    cursor: pointer;
  }
  .sas-kinds button.active {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
    font-weight: 700;
  }
  .sas-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow-y: auto;
    min-height: 0;
    flex: 1 1 auto;
  }
  .sas-empty {
    font-size: 12px;
    color: #9aa8bf;
    padding: 12px 6px;
    line-height: 1.45;
  }
  .sas-item {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: #1d2330;
    border: 1px solid #2b3446;
    border-radius: 9px;
  }
  .sas-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .sas-info strong {
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sas-info small {
    font-size: 11px;
    color: #9aa8bf;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sas-badge {
    align-self: flex-start;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 1px 6px;
    border-radius: 999px;
    background: #273146;
    color: #ffb64d;
    font-weight: 700;
  }
  .sas-actions {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }
  .sas-toggle {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: #cbd5e1;
  }
  .sas-btn {
    background: #262f42;
    color: #f4f1ea;
    border: 1px solid #3a4761;
    border-radius: 6px;
    padding: 3px 8px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .sas-btn.amber {
    background: #ffb64d;
    color: #221704;
    border-color: #ffb64d;
  }
  @media (max-width: 760px) {
    .sas {
      width: 100%;
      border-left: 0;
      border-top: 1px solid #2b3446;
      max-height: 44vh;
    }
  }
</style>
