<script lang="ts">
  import {
    exportScene,
    triggerBlobDownload,
    type CharacterRigExportMode,
    type SceneExportFormat,
    type SceneExportInputs,
    type SceneExportLayer,
    type SceneExportOptions,
  } from '../../lib/export/scene-exporter';

  export interface CollectedExportScene {
    inputs: SceneExportInputs;
    defaults: Partial<SceneExportOptions>;
    isOutdoors: boolean;
    summary: {
      placeName: string;
      roomName: string | null;
      characterCount: number;
      artStyleId: string;
    };
  }

  let {
    open,
    onClose,
    collectScene,
  }: {
    open: boolean;
    onClose: () => void;
    collectScene: () => CollectedExportScene | null;
  } = $props();

  type TabId = 'scene' | 'characters' | 'buildings' | 'props' | 'world';
  let activeTab = $state<TabId>('scene');
  let rigMode = $state<CharacterRigExportMode>('rigged');
  let radiusM = $state<20 | 40 | 80>(40);
  let recenterToOrigin = $state(true);
  let useToonShading = $state(true);
  let layers = $state<Record<SceneExportLayer, boolean>>({
    characters: true,
    furniture: true,
    architecture: true,
    vehicles: true,
    cameraAndLights: true,
  });
  let busy = $state(false);
  let statusText = $state('');
  let statusTone = $state<'ok' | 'warn'>('ok');

  const snapshot = $derived.by(() => (open ? collectScene() : null));

  function onWindowKey(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  async function runExport(format: SceneExportFormat, characterOnly = false) {
    if (busy) return;
    const snap = collectScene();
    if (!snap) {
      statusTone = 'warn';
      statusText = 'No 3D scene is ready yet. Open a 3D view and try again.';
      return;
    }
    busy = true;
    statusTone = 'ok';
    statusText = format === 'blender-zip' ? 'Packing Blender bundle…' : `Exporting .${format}…`;
    try {
      const baseName = characterOnly
        ? `${snap.inputs.characters?.[0]?.name || 'character'}-pose`
        : snap.summary.roomName
          ? `${snap.summary.placeName}-${snap.summary.roomName}`
          : snap.summary.placeName;
      const res = await exportScene(snap.inputs, {
        ...snap.defaults,
        name: baseName,
        format,
        rigMode,
        recenterToOrigin,
        useToonShading,
        ...(snap.isOutdoors && !characterOnly ? { radiusM } : {}),
        layers: characterOnly ? { characters: true, furniture: false, architecture: false, vehicles: false, cameraAndLights: false } : { ...layers },
      });
      triggerBlobDownload(res.blob, res.filename);
      const kb = (res.byteLength / 1024).toFixed(res.byteLength >= 1024 * 1024 ? 0 : 1);
      const sizeLabel = res.byteLength >= 1024 * 1024 ? `${(res.byteLength / (1024 * 1024)).toFixed(2)} MB` : `${kb} KB`;
      statusText = `Exported ${res.filename} (${sizeLabel} · ${res.manifest.stats.triangleCount.toLocaleString()} tris · ${res.manifest.stats.meshCount} meshes)`;
    } catch (err) {
      statusTone = 'warn';
      statusText = `Export failed: ${(err as Error).message || String(err)}`;
    } finally {
      busy = false;
    }
  }

  function formatBytesLabel(tab: TabId): string {
    if (tab === 'scene') return 'Current Scene';
    if (tab === 'characters') return 'Characters';
    if (tab === 'buildings') return 'Buildings & Rooms';
    if (tab === 'props') return 'Props & Vehicles';
    return 'World / Pack';
  }
</script>

<svelte:window onkeydowncapture={onWindowKey} />

{#if open}
  <div
    class="ce-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div class="ce-modal" role="dialog" aria-modal="true" aria-label="Creator Export & Assets" data-testid="creator-export-modal">
      <header class="ce-head">
        <div>
          <h2>Creator Export &amp; Assets</h2>
          <p class="ce-sub">Export scenes, characters &amp; builds for Blender, Godot, Unity, or 3D printing.</p>
        </div>
        <button type="button" class="ce-close" aria-label="Close Creator Export" data-testid="creator-export-close" onclick={onClose}>×</button>
      </header>

      <div class="ce-tabs" role="tablist" aria-label="Export categories">
        {#each ['scene', 'characters', 'buildings', 'props', 'world'] as const as tab (tab)}
          <button
            type="button"
            role="tab"
            class="ce-tab"
            class:active={activeTab === tab}
            aria-selected={activeTab === tab}
            data-testid="export-tab-{tab}"
            onclick={() => {
              activeTab = tab;
              statusText = '';
            }}
          >
            {formatBytesLabel(tab)}
          </button>
        {/each}
      </div>

      <div class="ce-body">
        {#if activeTab === 'scene'}
          {#if snapshot}
            <div class="ce-summary">
              <span class="ce-pill">{snapshot.summary.placeName}{snapshot.summary.roomName ? ` · ${snapshot.summary.roomName}` : ''}</span>
              <span class="ce-pill">{snapshot.summary.characterCount} character(s)</span>
              <span class="ce-pill">{snapshot.isOutdoors ? 'Street Block' : 'Indoors'}</span>
            </div>

            {#if snapshot.isOutdoors}
              <div class="ce-section">
                <span class="ce-label">Nearby Block Radius</span>
                <div class="ce-pills" role="group" aria-label="Export block radius" data-testid="export-radius-group">
                  {#each [20, 40, 80] as const as r (r)}
                    <button type="button" class="ce-chip" class:active={radiusM === r} data-testid="export-radius-{r}" onclick={() => (radiusM = r)}>
                      {r}m
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="ce-section">
              <span class="ce-label">Include Layers</span>
              <div class="ce-checks">
                <label><input type="checkbox" bind:checked={layers.characters} /> Characters</label>
                <label><input type="checkbox" bind:checked={layers.furniture} /> Furniture &amp; Props</label>
                <label><input type="checkbox" bind:checked={layers.architecture} /> Architecture</label>
                <label><input type="checkbox" bind:checked={layers.vehicles} /> Vehicles</label>
                <label><input type="checkbox" bind:checked={layers.cameraAndLights} /> Camera &amp; Lights</label>
              </div>
            </div>

            <div class="ce-section">
              <span class="ce-label">Character Rig &amp; Options</span>
              <div class="ce-pills" role="group" aria-label="Character rig mode">
                <button type="button" class="ce-chip" class:active={rigMode === 'rigged'} onclick={() => (rigMode = 'rigged')}>
                  Rigged Armature
                </button>
                <button type="button" class="ce-chip" class:active={rigMode === 'baked-pose'} onclick={() => (rigMode = 'baked-pose')}>
                  Baked Static Mesh
                </button>
              </div>
              <div class="ce-checks">
                <label><input type="checkbox" bind:checked={recenterToOrigin} /> Recenter scene to (0, 0, 0)</label>
                <label><input type="checkbox" bind:checked={useToonShading} /> Toon/Cel shader in Blender script</label>
              </div>
            </div>

            <div class="ce-actions">
              <button
                type="button"
                class="ce-card-btn primary"
                disabled={busy}
                data-testid="export-blender-zip-btn"
                onclick={() => void runExport('blender-zip')}
              >
                <strong>Blender Bundle (.zip)</strong>
                <small>.glb + setup_in_blender.py + Collections + lighting</small>
              </button>
              <button type="button" class="ce-card-btn" disabled={busy} data-testid="export-scene-glb-btn" onclick={() => void runExport('glb')}>
                <strong>Universal 3D (.glb)</strong>
                <small>Godot, Unity, Unreal &amp; Blender glTF 2.0</small>
              </button>
              <button type="button" class="ce-card-btn" disabled={busy} data-testid="export-scene-stl-btn" onclick={() => void runExport('stl')}>
                <strong>3D Print Mesh (.stl)</strong>
                <small>Baked static watertight geometry</small>
              </button>
            </div>

            <p class="ce-tip">
              <strong>Blender quick start:</strong> Unzip bundle → Scripting workspace → open <code>setup_in_blender.py</code> → Run Script (or File → Import
              → glTF 2.0).
            </p>
          {:else}
            <p class="ce-empty">Open a 3D World scene to export the active room, characters, lighting, and camera.</p>
          {/if}
        {:else if activeTab === 'characters'}
          <p class="ce-empty">
            Quick-export the active player character right now. Cast batch export, T-pose toggle, and OC Passport pairing arrive in Export Slice 2.
          </p>
          <div class="ce-pills" role="group" aria-label="Character rig mode">
            <button type="button" class="ce-chip" class:active={rigMode === 'rigged'} onclick={() => (rigMode = 'rigged')}>Rigged Armature</button>
            <button type="button" class="ce-chip" class:active={rigMode === 'baked-pose'} onclick={() => (rigMode = 'baked-pose')}>
              Baked Static Mesh
            </button>
          </div>
          <div class="ce-actions">
            <button type="button" class="ce-card-btn primary" disabled={busy || !snapshot} onclick={() => void runExport('glb', true)}>
              <strong>Export Player (.glb)</strong>
              <small>Standard PBR + current pose</small>
            </button>
            <button type="button" class="ce-card-btn" disabled={busy || !snapshot} onclick={() => void runExport('stl', true)}>
              <strong>Export Player (.stl)</strong>
              <small>3D printable figurine mesh</small>
            </button>
          </div>
        {:else if activeTab === 'buildings'}
          <p class="ce-empty">
            Dedicated building blueprints (<code>.lifesim-building.json</code>) and HouseBoard round-trip export arrive in Export Slice 3. Meanwhile,
            use <strong>Current Scene</strong> with only <strong>Architecture</strong> and <strong>Furniture &amp; Props</strong> checked!
          </p>
        {:else if activeTab === 'props'}
          <p class="ce-empty">
            Searchable catalog export for individual furniture, kitchen fixtures, and vehicles centered at <code>(0, 0, 0)</code> arrives in Export Slice
            3.
          </p>
        {:else}
          <p class="ce-empty">
            Neighborhood block export combining a playable <code>lifesim-pack</code> JSON/ZIP with a simplified 3D town block arrives in Export Slice
            3, followed by custom <code>.glb</code> mesh override importing in Slice 4.
          </p>
        {/if}

        {#if statusText}
          <div class="ce-status" class:warn={statusTone === 'warn'} role="status" aria-live="polite" data-testid="creator-export-status">
            {statusText}
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .ce-backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    display: grid;
    place-items: center;
    padding: 0.75rem;
    background: rgb(6 9 16 / 0.72);
    backdrop-filter: blur(4px);
  }
  .ce-modal {
    width: min(40rem, 100%);
    max-height: min(88dvh, 46rem);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: var(--r-lg);
    border: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: var(--glass-blur);
    color: var(--paper);
    box-shadow: var(--glass-shadow);
  }
  .ce-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.75rem;
    padding: 0.85rem 1rem 0.65rem;
    border-bottom: 1px solid var(--glass-border);
  }
  .ce-head h2 {
    margin: 0;
    font-size: 1.02rem;
  }
  .ce-sub {
    margin: 0.16rem 0 0;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .ce-close {
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 1.05rem;
    line-height: 1;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
  }
  .ce-close:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ce-tabs {
    display: flex;
    gap: 0.24rem;
    padding: 0.5rem 1rem;
    overflow-x: auto;
    scrollbar-width: none;
    border-bottom: 1px solid var(--glass-border);
  }
  .ce-tabs::-webkit-scrollbar {
    display: none;
  }
  .ce-tab {
    flex: none;
    min-height: 32px;
    padding: 0.22rem 0.66rem;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: rgb(255 255 255 / 0.05);
    color: var(--muted);
    font-size: 0.74rem;
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
  }
  .ce-tab:hover {
    color: var(--paper);
    background: var(--glass-bg-hover);
  }
  .ce-tab.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  .ce-body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 0.85rem 1rem 1rem;
    display: grid;
    gap: 0.78rem;
    font-size: 0.78rem;
  }
  .ce-summary {
    display: flex;
    flex-wrap: wrap;
    gap: 0.36rem;
  }
  .ce-pill {
    padding: 0.2rem 0.6rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    font-size: 0.72rem;
    font-weight: 600;
  }
  .ce-section {
    display: grid;
    gap: 0.34rem;
  }
  .ce-label {
    font-size: 0.68rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.055em;
    color: var(--muted);
  }
  .ce-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }
  .ce-chip {
    min-height: 32px;
    padding: 0.2rem 0.66rem;
    border-radius: var(--r-pill);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font-size: 0.74rem;
    font-weight: 600;
    cursor: pointer;
  }
  .ce-chip:hover {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ce-chip.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
    font-weight: 700;
  }
  .ce-checks {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem 0.9rem;
  }
  .ce-checks label {
    display: inline-flex;
    align-items: center;
    gap: 0.36rem;
    font-size: 0.76rem;
    cursor: pointer;
  }
  .ce-actions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.45rem;
  }
  .ce-card-btn {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    gap: 0.16rem;
    min-height: 62px;
    padding: 0.56rem 0.72rem;
    border-radius: var(--r-md);
    border: 1px solid var(--glass-border);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    text-align: left;
    cursor: pointer;
    transition:
      background 0.14s ease,
      border-color 0.14s ease;
  }
  .ce-card-btn:not(.primary):hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .ce-card-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .ce-card-btn.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .ce-card-btn.primary:hover:enabled {
    background: var(--sodium);
    color: var(--ink-on-accent);
    filter: brightness(1.08);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--sodium) 40%, transparent);
  }
  .ce-card-btn strong {
    font-size: 0.8rem;
  }
  .ce-card-btn small {
    font-size: 0.68rem;
    color: var(--muted);
    line-height: 1.25;
  }
  .ce-card-btn.primary small {
    color: color-mix(in srgb, var(--ink-on-accent) 78%, transparent);
  }
  .ce-tip,
  .ce-empty {
    margin: 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.45;
  }
  .ce-tip code,
  .ce-empty code {
    color: var(--paper);
    font-size: 0.72rem;
  }
  .ce-status {
    padding: 0.48rem 0.68rem;
    border-radius: var(--r-md);
    border: 1px solid color-mix(in srgb, var(--good) 52%, transparent);
    background: color-mix(in srgb, var(--good) 14%, transparent);
    color: var(--paper);
    font-size: 0.74rem;
  }
  .ce-status.warn {
    border-color: color-mix(in srgb, var(--bad) 56%, transparent);
    background: color-mix(in srgb, var(--bad) 14%, transparent);
  }
  @media (max-width: 640px) {
    .ce-actions {
      grid-template-columns: 1fr;
    }
    .ce-tab,
    .ce-chip,
    .ce-close {
      min-height: var(--hud-touch-mobile);
    }
    .ce-close {
      min-width: var(--hud-touch-mobile);
    }
    .ce-card-btn {
      min-height: 54px;
    }
  }
</style>
