<script lang="ts" module>
  import type { SceneExportFormat, SceneExportManifest } from '../../lib/export/scene-exporter';

  /** A finished file, and what there is to say about it. */
  export interface ExportedFile {
    blob: Blob;
    filename: string;
    manifest?: Pick<SceneExportManifest, 'stats'>;
    summary?: string;
  }
  /** Something else that can be saved: a file for LifeSim, a layered picture. */
  export interface ExtraExport {
    label: string;
    hint?: string;
    testid?: string;
    disabled?: boolean;
    make: () => ExportedFile | Promise<ExportedFile>;
  }
</script>

<script lang="ts">
  import { chooseExport, exportChoices, exportRequest, type ExportChoice, type ExportRequest } from '../../lib/export/export-choices.svelte';
  import { triggerBlobDownload } from '../../lib/export/scene-exporter';

  // Every export in LifeSim is made here: which program it is for, how it should look, and what came of it.

  let {
    make,
    formats = ['blender-zip', 'glb', 'stl'],
    options = ['textures', 'toon'],
    extras = [],
    testids = {},
    statusTestid = 'export-status',
    disabled = false,
  }: {
    make?: (request: ExportRequest) => Promise<ExportedFile>;
    formats?: readonly SceneExportFormat[];
    /** What there is to choose for this. */
    options?: readonly ExportChoice[];
    extras?: readonly ExtraExport[];
    testids?: Partial<Record<SceneExportFormat, string>>;
    statusTestid?: string;
    disabled?: boolean;
  } = $props();

  const PROGRAMS: Record<SceneExportFormat, { label: string; hint: string }> = {
    'blender-zip': { label: 'Blender', hint: 'A .zip with the model and a script that sets up the scene' },
    glb: { label: 'Godot, Unity and others', hint: 'One .glb file that most 3D programs open' },
    stl: { label: '3D printing', hint: 'An .stl with the shape only, in real size. Scale it down in your print program.' },
  };
  const CHOICES: Record<ExportChoice, { label: string; hint: string }> = {
    textures: { label: 'Surface pictures', hint: 'Brick, wood, tile and cloth as textures. Off: plain colours and a smaller file.' },
    whole: { label: 'Whole room', hint: 'Also the wall and ceiling the camera hides. It gets dark inside without lamps.' },
    toon: { label: 'Drawn look in Blender', hint: 'The setup script gives everything flat, two-step shading.' },
    middle: { label: 'Move to the middle', hint: 'Places everything around 0, 0, 0.' },
  };

  let busy = $state('');
  let result = $state<{ text: string; failed: boolean } | null>(null);

  const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  function about(file: ExportedFile): string {
    const s = file.manifest?.stats;
    return [
      size(file.blob.size),
      ...(s ? [`${s.meshCount.toLocaleString()} ${s.meshCount === 1 ? 'piece' : 'pieces'}`, `${s.triangleCount.toLocaleString()} triangles`] : []),
      ...(s?.boneCount ? [`${s.boneCount.toLocaleString()} bones`] : []),
      ...(file.summary ? [file.summary] : []),
    ].join(', ');
  }

  async function run(what: string, work: () => ExportedFile | Promise<ExportedFile>) {
    if (busy) return;
    busy = what;
    result = null;
    try {
      // Lets "Working on it" show before the page is busy.
      await new Promise((done) => setTimeout(done, 30));
      const file = await work();
      triggerBlobDownload(file.blob, file.filename);
      result = { text: `Saved ${file.filename} (${about(file)}).`, failed: false };
    } catch (e) {
      result = { text: `The export didn't work: ${(e as Error).message || String(e)}`, failed: true };
    } finally {
      busy = '';
    }
  }
</script>

<div class="export" data-testid="export-panel">
  {#if make && formats.length}
    <div class="choices" role="group" aria-label="Export options">
      {#each options as id (id)}
        <label title={CHOICES[id].hint}>
          <input
            type="checkbox"
            data-testid="export-option-{id}"
            checked={exportChoices[id]}
            onchange={(e) => chooseExport(id, e.currentTarget.checked)}
          />
          <span>{CHOICES[id].label}<small>{CHOICES[id].hint}</small></span>
        </label>
      {/each}
    </div>
    <div class="files" role="group" aria-label="Export for">
      {#each formats as format (format)}
        <button
          type="button"
          disabled={disabled || !!busy}
          data-testid={testids[format]}
          onclick={() => void run(format, () => make(exportRequest(format)))}
        >
          <strong>{busy === format ? 'Working on it…' : PROGRAMS[format].label}</strong>
          <small>{PROGRAMS[format].hint}</small>
        </button>
      {/each}
    </div>
  {/if}
  {#if extras.length}
    <div class="files" role="group" aria-label="Other files">
      {#each extras as it (it.label)}
        <button type="button" disabled={disabled || it.disabled || !!busy} data-testid={it.testid} onclick={() => void run(it.label, it.make)}>
          <strong>{busy === it.label ? 'Working on it…' : it.label}</strong>
          {#if it.hint}<small>{it.hint}</small>{/if}
        </button>
      {/each}
    </div>
  {/if}
  {#if result}
    <p class="result" class:failed={result.failed} role="status" data-testid={statusTestid}>{result.text}</p>
  {/if}
</div>

<style>
  .export {
    display: grid;
    gap: 0.7rem;
    min-width: 0;
    color: var(--paper);
    font-size: 0.8rem;
  }
  .choices,
  .files {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .choices label {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    cursor: pointer;
    font-weight: 600;
  }
  .choices input {
    width: 1rem;
    height: 1rem;
    margin: 0.1rem 0 0;
    flex: none;
    accent-color: var(--sodium);
  }
  small {
    display: block;
    font-size: 0.72rem;
    font-weight: 400;
    line-height: 1.35;
    color: var(--muted);
  }
  .files button {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.15rem;
    min-height: 2.75rem;
    padding: 0.55rem 0.7rem;
    border: 1px solid var(--glass-border);
    border-radius: var(--r-md);
    background: rgb(255 255 255 / 0.06);
    color: var(--paper);
    font: inherit;
    text-align: left;
    white-space: normal;
    cursor: pointer;
  }
  .files button:hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  .files button:focus-visible {
    outline: 2px solid var(--sodium);
    outline-offset: 1px;
  }
  .files button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .result {
    margin: 0;
    padding: 0.48rem 0.68rem;
    border: 1px solid color-mix(in srgb, var(--good) 52%, transparent);
    border-radius: var(--r-md);
    background: color-mix(in srgb, var(--good) 14%, transparent);
    overflow-wrap: anywhere;
  }
  .result.failed {
    border-color: color-mix(in srgb, var(--bad) 56%, transparent);
    background: color-mix(in srgb, var(--bad) 14%, transparent);
  }
</style>
