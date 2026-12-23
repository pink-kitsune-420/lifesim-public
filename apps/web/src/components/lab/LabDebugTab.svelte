<script lang="ts">
  import type { AnatomyTelemetry } from '../../lib/rig3d';
  import type { reviewMesh } from '../../lib/rig3d/studio-review';
  import AnatomyTelemetryPanel from '../AnatomyTelemetryPanel.svelte';

  type ReviewMetrics = NonNullable<ReturnType<typeof reviewMesh>>;

  let {
    checkFile = $bindable<HTMLInputElement | undefined>(),
    openCheck,
    checkMesh,
    lastCheck,
    liveReview,
    hasMesh,
    reviewMessage = $bindable(''),
    testNote = $bindable(''),
    saveCheck,
    debugJsonDraft = $bindable(''),
    loadDebugSnapshot,
    debugStatus,
    telemetry,
    captureDebugSnapshot,
    copyDebugSnapshot,
    downloadDebugSnapshot,
    onSwitch2D,
  }: {
    checkFile: HTMLInputElement | undefined;
    openCheck: (input: HTMLInputElement) => void;
    checkMesh: () => void;
    lastCheck: { metrics: ReviewMetrics; snapshot: unknown } | null;
    liveReview: ReviewMetrics | null;
    hasMesh: boolean | undefined;
    reviewMessage: string;
    testNote: string;
    saveCheck: () => void;
    debugJsonDraft: string;
    loadDebugSnapshot: () => void;
    debugStatus: string;
    telemetry: AnatomyTelemetry | null;
    captureDebugSnapshot: () => void;
    copyDebugSnapshot: () => void;
    downloadDebugSnapshot: () => void;
    onSwitch2D?: () => void;
  } = $props();
</script>

<div class="panel-stack">
  <div class="workspace-intro">
    <h3>Debug &amp; reproduce</h3>
    <p>Check the current skin and compare the numbers as you edit. Use Pin view for a visual comparison.</p>
    {#if onSwitch2D}
      <div class="btn-strip" style="margin-top: 0.45rem;">
        <button type="button" class="pill-btn" data-testid="lab-dev-2d-parity" onclick={onSwitch2D}>2D Puppet &amp; Sprite Parity</button>
      </div>
    {/if}
  </div>
  <section class="review-panel" aria-label="Mesh checks">
    <div class="snapshot-heading">
      <h3>Mesh checks</h3>
      <div class="btn-strip">
        <input
          hidden
          type="file"
          accept=".json,application/json"
          aria-label="Check file"
          bind:this={checkFile}
          onchange={(e) => openCheck(e.currentTarget)}
        />
        <button type="button" class="pill-btn" onclick={() => checkFile?.click()}>Open JSON</button>
        <button type="button" class="pill-btn" onclick={checkMesh}>{lastCheck ? 'Update check' : 'Run check'}</button>
      </div>
    </div>
    {#if liveReview}
      <div class="review-line" class:warning={!!liveReview.issues.length}>
        {liveReview.issues.join(' · ') || 'No folds detected · within budget'}
      </div>
      <table>
        <thead><tr><th>Skin</th><th>Live</th><th>Last check</th></tr></thead>
        <tbody>
          <tr>
            <th>Detail</th><td>{liveReview.level}{liveReview.far ? ' · far' : ''}</td><td>
              {lastCheck ? lastCheck.metrics.level + (lastCheck.metrics.far ? ' · far' : '') : '—'}
            </td>
          </tr>
          <tr><th>Folded faces</th><td>{liveReview.folded}</td><td>{lastCheck?.metrics.folded ?? '—'}</td></tr>
          <tr>
            <th>Extra triangles</th><td>{liveReview.triangles.toLocaleString()}</td><td>
              {lastCheck?.metrics.triangles.toLocaleString() ?? '—'}
            </td>
          </tr>
          <tr>
            <th>Morph memory</th><td>{(liveReview.morphBytes / 1048576).toFixed(2)} MiB</td><td>
              {lastCheck ? (lastCheck.metrics.morphBytes / 1048576).toFixed(2) + ' MiB' : '—'}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        Budget for {liveReview.level} detail · {liveReview.triangleBudget.toLocaleString()} triangles and {liveReview.morphBudget / 1048576} MiB.
        {liveReview.contactsEnabled ? '' : 'Contacts are off at this level.'}
      </p>
      {#if liveReview.far}<p class="warning">Distance has reduced detail. Move closer for surface checks.</p>{/if}
      {#if lastCheck && (lastCheck.metrics.level !== liveReview.level || lastCheck.metrics.far !== liveReview.far)}<p class="warning">
          Detail changed since the last check. Match it before comparing counts.
        </p>{/if}
      {#if liveReview.regions.length}
        <details>
          <summary>Live surface regions ({liveReview.regions.length})</summary>
          <table>
            <thead><tr><th>Region</th><th>Folds</th><th>Rise</th></tr></thead>
            <tbody>
              {#each liveReview.regions as row (row.id)}<tr>
                  <th>{row.id}</th><td>{row.folded}</td><td>{row.rise === null ? '—' : row.rise.toFixed(3) + ' mm'}</td>
                </tr>{/each}
            </tbody>
          </table>
          <p>A dash means the surface fit was unavailable.</p>
        </details>
      {/if}
    {:else}<p>{hasMesh ? 'Waiting for a settled 3D model.' : 'Select a 3D skin view on the built-in model to check the mesh.'}</p>{/if}
    <p>Counts cover visible torso geometry before bone animation. Check motion, clothing and shading by eye.</p>
    {#if reviewMessage}<p role="status">{reviewMessage}</p>{/if}
    {#if lastCheck}
      <label>Test note<input aria-label="Test note" placeholder="What did you notice?" maxlength="600" bind:value={testNote} /></label>
      <div class="btn-strip">
        <button type="button" class="pill-btn" onclick={saveCheck}>Save check JSON</button>
        <button
          type="button"
          class="pill-btn"
          onclick={() => {
            debugJsonDraft = JSON.stringify(lastCheck?.snapshot, null, 2);
            loadDebugSnapshot();
            reviewMessage = debugStatus;
          }}
        >
          Restore check
        </button>
      </div>
      <p>Includes captured character settings, camera and note. Pinned images stay in this tab.</p>
    {/if}
  </section>
  <AnatomyTelemetryPanel {telemetry} />
  <section class="snapshot-panel" aria-label="Animation state snapshot">
    <div class="snapshot-heading">
      <div>
        <h3>State snapshot</h3>
        <p>Character, animation, camera, body ports, playback, and sequence · version 1</p>
      </div>
      <button type="button" class="pill-btn" onclick={() => captureDebugSnapshot()}>Capture current state</button>
    </div>
    <div class="btn-strip">
      <button type="button" class="pill-btn" onclick={copyDebugSnapshot}>Copy JSON</button>
      <button type="button" class="pill-btn" onclick={downloadDebugSnapshot}>Download JSON</button>
      <button type="button" class="pill-btn" disabled={!debugJsonDraft.trim()} onclick={loadDebugSnapshot}>Load JSON</button>
    </div>
    <label>
      <span>Animation state JSON</span>
      <textarea rows="14" aria-label="Animation state JSON" spellcheck="false" bind:value={debugJsonDraft}></textarea>
    </label>
    <p class="snapshot-status" role="status">{debugStatus}</p>
  </section>
</div>
