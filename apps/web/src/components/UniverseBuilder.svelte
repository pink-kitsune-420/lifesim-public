<script lang="ts">
  import {
    chibiPresetsOf,
    compileUniversePack,
    generateStarSystem,
    packToMod,
    scaleTraditionsOf,
    settingsIn,
    simulateHistory,
    snapshotHistoryAt,
    SPECIES_ENCLAVES,
    TECH_AGES,
    TECH_TIMELINES,
    TECH_TRACKS,
    UNIVERSE_TEMPLATES,
    type SpeciesEnclaveId,
    type SpeciesSettlementsConfig,
    type StarPreset,
    type TechTrack,
    type UniverseBlueprint,
    type UniverseMagicThemeId,
    type UniverseTone,
  } from '@lifesim/bundled';
  import { cycleDialogTab } from '../lib/dialog-tab';
  import { session } from '../lib/session.svelte';

  let {
    onClose,
    onLaunched,
  }: {
    onClose: () => void;
    onLaunched?: (scenarioId: string) => void;
  } = $props();

  const STEPS = [
    { id: 'world', label: 'World & Calendar' },
    { id: 'tech', label: 'Tech & Magic' },
    { id: 'system', label: 'Star System' },
    { id: 'history', label: 'History & Drop-In' },
    { id: 'launch', label: 'Launch & Export' },
  ] as const;
  type StepId = (typeof STEPS)[number]['id'];

  const TRACK_LABELS: Record<TechTrack, string> = {
    power: 'Power',
    water: 'Water',
    gas: 'Gas',
    comms: 'Comms',
    materials: 'Materials',
    transport: 'Transport',
    building: 'Building',
    medicine: 'Medicine',
    automation: 'Automation',
  };

  let step = $state<StepId>('world');
  let bp = $state<UniverseBlueprint>(structuredClone(UNIVERSE_TEMPLATES[0]!));
  let dropInYear = $state(UNIVERSE_TEMPLATES[0]!.calendarStartYear);
  let statusMsg = $state<string | null>(null);
  let busy = $state(false);

  const availableTraditions = $derived(scaleTraditionsOf(session.preview.content));
  const availableChibiPresets = $derived(chibiPresetsOf(session.preview.content));
  const starSystem = $derived(generateStarSystem(bp));
  const chronicle = $derived(simulateHistory({ ...bp, dropInYear }, starSystem));
  const snapshot = $derived(snapshotHistoryAt(chronicle, dropInYear));
  const compiled = $derived(compileUniversePack({ ...bp, dropInYear }));
  const validation = $derived(
    packToMod(
      compiled.packJson,
      settingsIn(session.allMods).map((m) => m.id),
    ),
  );

  function applyTemplate(tpl: UniverseBlueprint) {
    bp = structuredClone(tpl);
    dropInYear = tpl.calendarStartYear;
    statusMsg = null;
  }

  function randomizeSeed() {
    bp.seed = Math.floor(Math.random() * 90000) + 100;
    statusMsg = null;
  }

  function setTrackOverride(track: TechTrack, value: string) {
    const next = { ...(bp.techTracks ?? {}) };
    if (!value) delete next[track];
    else next[track] = value;
    bp.techTracks = Object.keys(next).length ? next : undefined;
  }

  function settlementModeValue(): 'default' | SpeciesSettlementsConfig['mode'] {
    return bp.speciesSettlements?.mode ?? 'default';
  }

  function setSettlementMode(mode: string) {
    if (mode === 'default') bp.speciesSettlements = undefined;
    else if (mode === 'off') bp.speciesSettlements = { mode: 'off' };
    else if (mode === 'auto') bp.speciesSettlements = { mode: 'auto' };
    else if (mode === 'custom') {
      bp.speciesSettlements = {
        mode: 'custom',
        enclaves: bp.speciesSettlements?.enclaves?.length
          ? [...bp.speciesSettlements.enclaves]
          : ['centaur-village', 'harpy-roost', 'serpentine-hollow'],
      };
    }
  }

  function toggleEnclave(id: SpeciesEnclaveId) {
    const current = new Set<SpeciesEnclaveId>(bp.speciesSettlements?.enclaves ?? []);
    if (current.has(id)) current.delete(id);
    else current.add(id);
    bp.speciesSettlements = { mode: 'custom', enclaves: [...current] };
  }

  function traditionLabel(id: string): string {
    return availableTraditions.find((t) => t.id === id)?.label ?? id;
  }

  function fmtYr(y: number): string {
    return `${Math.abs(Math.round(y))} ${bp.calendarEraSuffix || 'CE'}`;
  }

  function orbitPos(idx: number, count: number): { r: number; cx: number; cy: number } {
    const r = count <= 1 ? 0 : 28 + (idx / Math.max(1, count - 1)) * 78;
    const angle = (starSystem.bodies[idx]?.ground.orbit?.turn ?? idx * 0.27) * Math.PI * 2;
    return { r, cx: 130 + Math.cos(angle) * r, cy: 118 + Math.sin(angle) * r };
  }

  async function installPack(): Promise<{ ok: boolean; scenarioId: string }> {
    const scenarioId = `${compiled.packId}.start`;
    const blob = new Blob([JSON.stringify(compiled.packJson, null, 2)], { type: 'application/json' });
    const ok = await session.importPack(blob);
    if (!ok) {
      statusMsg = session.packErrors[0] ?? 'Could not validate generated universe pack.';
      return { ok: false, scenarioId };
    }
    return { ok: true, scenarioId };
  }

  async function saveOnly() {
    busy = true;
    statusMsg = null;
    try {
      const res = await installPack();
      if (res.ok) statusMsg = `Saved "${bp.name}" to your game packs and selected it on the title screen.`;
    } finally {
      busy = false;
    }
  }

  async function createAndPlay() {
    busy = true;
    statusMsg = null;
    try {
      const res = await installPack();
      if (!res.ok) return;
      await session.newGame(res.scenarioId, { name: 'Alex', pronouns: 'they', age: 25 });
      onLaunched?.(res.scenarioId);
      onClose();
    } finally {
      busy = false;
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(compiled.packJson, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${compiled.packId}.lifesim-pack.json`;
    a.click();
    URL.revokeObjectURL(url);
    statusMsg = `Exported ${compiled.packId}.lifesim-pack.json.`;
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      onClose();
    }
  }}
/>

<div class="ub-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onClose()}>
  <div class="ub-modal" use:cycleDialogTab role="dialog" aria-modal="true" aria-label="Universe Builder" data-testid="universe-builder">
    <header class="ub-head">
      <div>
        <h2>Universe Builder</h2>
        <p class="ub-sub">Configure history, tech tracks, magic, and star systems — compiles straight into a shareable pack.</p>
      </div>
      <button type="button" class="ub-close" onclick={onClose}>Close</button>
    </header>

    <div class="ub-steps" role="tablist" aria-label="Universe Builder steps">
      {#each STEPS as s, i (s.id)}
        <button
          type="button"
          role="tab"
          aria-selected={step === s.id}
          class:on={step === s.id}
          data-testid="ub-step-{s.id}"
          onclick={() => (step = s.id)}
        >
          <span>{i + 1}</span>
          {s.label}
        </button>
      {/each}
    </div>

    <div class="ub-body">
      {#if step === 'world'}
        <section class="ub-section">
          <h3>Start from a template</h3>
          <div class="ub-templates">
            {#each UNIVERSE_TEMPLATES as tpl (tpl.id)}
              <button type="button" class="ub-tpl" class:on={bp.id === tpl.id && bp.name === tpl.name} onclick={() => applyTemplate(tpl)}>
                <strong>{tpl.name}</strong>
                <small>{tpl.tagline}</small>
              </button>
            {/each}
          </div>
          <div class="ub-grid">
            <label>
              <span>Universe name</span>
              <input type="text" maxlength="48" bind:value={bp.name} data-testid="ub-name" />
            </label>
            <label>
              <span>Seed</span>
              <div class="ub-inline">
                <input type="number" bind:value={bp.seed} />
                <button type="button" class="ub-btn" onclick={randomizeSeed}>Randomize</button>
              </div>
            </label>
            <label>
              <span>Visual kit</span>
              <select bind:value={bp.worldKit}>
                <option value="modern">Modern streets</option>
                <option value="medieval">Medieval timber &amp; stone</option>
                <option value="ruined">Ruined / salvage</option>
                <option value="sci-fi">Sci-fi</option>
                <option value="station">Orbital station</option>
                <option value="otherworld">Alien frontier</option>
                <option value="lunar">Lunar outpost</option>
                <option value="martian">Martian outpost</option>
                <option value="fey">Fey twilight glade</option>
              </select>
            </label>
            <label>
              <span>Tone</span>
              <select bind:value={bp.tone}>
                {#each ['grounded', 'adventurous', 'mythic', 'hard-scifi', 'cozy'] as t (t)}
                  <option value={t as UniverseTone}>{t}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>World scale &amp; architecture</span>
              <select
                value={bp.scaleTradition ?? 'standard'}
                onchange={(e) => (bp.scaleTradition = (e.currentTarget as HTMLSelectElement).value)}
                data-testid="ub-world-scale"
              >
                <option value="standard">Standard (~1.70 m)</option>
                <option value="chibi">Chibi (~1.33 m)</option>
                <option value="species-driven">Species-driven (per body &amp; residents)</option>
                <option value="cosmopolitan">Cosmopolitan (Multi-species)</option>
                {#each availableTraditions.filter((t) => t.id !== 'standard' && t.id !== 'chibi' && t.id !== 'cosmopolitan') as tr (tr.id)}
                  <option value={tr.id}>{tr.label}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Cast style (default residents)</span>
              <select
                value={bp.castStyle ?? 'match-art'}
                onchange={(e) => {
                  const v = (e.currentTarget as HTMLSelectElement).value;
                  bp.castStyle = v === 'match-art' ? undefined : v;
                }}
                data-testid="ub-cast-style"
              >
                <option value="match-art">Follow art style (default)</option>
                <option value="regular">Regular proportions</option>
                <option value="chibi-rounded">Chibi · Rounded</option>
                <option value="chibi-compact">Chibi · Compact</option>
                {#each availableChibiPresets.filter((p) => p.id !== 'rounded' && p.id !== 'compact') as cp (cp.id)}
                  <option value={cp.id}>{cp.label}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Species settlements &amp; enclaves</span>
              <select
                value={settlementModeValue()}
                onchange={(e) => setSettlementMode((e.currentTarget as HTMLSelectElement).value)}
                data-testid="ub-settlement-mode"
              >
                <option value="default">Auto (from world scale)</option>
                <option value="auto">Hub + auto species enclaves</option>
                <option value="custom">Pick species enclaves…</option>
                <option value="off">Single scale only</option>
              </select>
            </label>
            <label>
              <span>Calendar year</span>
              <input
                type="number"
                bind:value={bp.calendarStartYear}
                onchange={() => {
                  dropInYear = bp.calendarStartYear;
                }}
              />
            </label>
            <label>
              <span>Era suffix</span>
              <input type="text" maxlength="8" bind:value={bp.calendarEraSuffix} placeholder="CE / TA / GC" />
            </label>
          </div>
          {#if bp.speciesSettlements?.mode === 'custom'}
            <div class="ub-enclave-picker" role="group" aria-label="Choose species settlements">
              {#each SPECIES_ENCLAVES as enclave (enclave.id)}
                {@const active = bp.speciesSettlements.enclaves?.includes(enclave.id) ?? false}
                <button
                  type="button"
                  class="ub-enclave-btn"
                  class:on={active}
                  aria-pressed={active}
                  data-testid="ub-enclave-{enclave.id}"
                  onclick={() => toggleEnclave(enclave.id)}
                >
                  <strong>{enclave.label}</strong>
                  <span class="ub-pill">{enclave.scaleTradition}</span>
                </button>
              {/each}
            </div>
          {/if}
          {#if compiled.summary.districtTraditions.length > 1 || compiled.summary.districtTraditions.some((d) => d.scaleTradition !== 'standard')}
            <div class="ub-dist-preview" data-testid="ub-district-traditions">
              <h3>Districts &amp; architecture traditions</h3>
              <ul class="ub-dist-list">
                {#each compiled.summary.districtTraditions as d (d.id)}
                  <li>
                    <strong>{d.name}</strong>
                    <span class="ub-pill">{traditionLabel(d.scaleTradition)}</span>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
        </section>
      {:else if step === 'tech'}
        <section class="ub-section">
          <h3>Technology era, timeline &amp; magic</h3>
          <div class="ub-grid">
            <label>
              <span>Base technology age</span>
              <select bind:value={bp.techAge} data-testid="ub-tech-age">
                {#each TECH_AGES as a (a.id)}
                  <option value={a.id}>{a.label} ({a.years})</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Alternate-history timeline</span>
              <select bind:value={bp.techTimeline} data-testid="ub-tech-timeline">
                {#each TECH_TIMELINES as tl (tl.id)}
                  <option value={tl.id}>{tl.label}</option>
                {/each}
              </select>
            </label>
            <label>
              <span>Magic level</span>
              <select bind:value={bp.magicLevel}>
                <option value="none">None</option>
                <option value="rare">Rare &amp; subtle</option>
                <option value="common">Common / guild-integrated</option>
              </select>
            </label>
            <label>
              <span>Magic theme</span>
              <select bind:value={bp.magicThemeId}>
                <option value="plain">Plain</option>
                <option value="hearth">Hedge / hearth magic</option>
                <option value="circuit">Field technology</option>
                <option value="arcane-guild">Guild Arcana (custom)</option>
                <option value="astral">Astral Weaving (custom)</option>
              </select>
            </label>
          </div>

          <h3>Domain track overrides</h3>
          <div class="ub-tracks">
            {#each TECH_TRACKS as track (track)}
              <label>
                <span>{TRACK_LABELS[track]}</span>
                <select value={bp.techTracks?.[track] ?? ''} onchange={(e) => setTrackOverride(track, (e.currentTarget as HTMLSelectElement).value)}>
                  <option value="">Timeline default</option>
                  {#each TECH_AGES as a (a.id)}
                    <option value={a.id}>{a.label}</option>
                  {/each}
                </select>
              </label>
            {/each}
          </div>
        </section>
      {:else if step === 'system'}
        <section class="ub-section">
          <div class="ub-system-head">
            <label class="ub-check">
              <input type="checkbox" bind:checked={bp.starSystem.enabled} />
              <span>Enable multi-body star system &amp; off-world travel</span>
            </label>
            {#if bp.starSystem.enabled}
              <label>
                <span>Preset</span>
                <select bind:value={bp.starSystem.preset}>
                  {#each ['earth-like', 'frontier', 'arcane-spheres', 'binary-exotic'] as p (p)}
                    <option value={p as StarPreset}>{p}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Worlds ({bp.starSystem.planetCount})</span>
                <input type="range" min="1" max="7" bind:value={bp.starSystem.planetCount} />
              </label>
            {/if}
          </div>

          <div class="ub-system-layout">
            <svg class="ub-orbit-svg" viewBox="0 0 260 236" role="img" aria-label="Orbital diagram of {starSystem.star.name}">
              <rect width="260" height="236" rx="10" fill="#101520" />
              {#each starSystem.bodies as body, idx (body.id)}
                {@const p = orbitPos(idx, starSystem.bodies.length)}
                {#if p.r > 0}
                  <circle cx="130" cy="118" r={p.r} fill="none" stroke="rgba(180,200,235,0.22)" stroke-dasharray="3 3" />
                {/if}
              {/each}
              <circle cx="130" cy="118" r="13" fill={starSystem.star.color ?? '#ffe9b0'} />
              <text x="130" y="142" text-anchor="middle" fill="#cfd6e3" font-size="9">{starSystem.star.name}</text>
              {#each starSystem.bodies as body, idx (body.id)}
                {@const p = orbitPos(idx, starSystem.bodies.length)}
                {@const selected = (bp.starSystem.startBodyIndex ?? 0) === idx}
                <g
                  role="button"
                  tabindex="0"
                  aria-label="Select {body.name} as starting world"
                  onclick={() => (bp.starSystem.startBodyIndex = idx)}
                  onkeydown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      bp.starSystem.startBodyIndex = idx;
                    }
                  }}
                  style="cursor:pointer"
                >
                  {#if body.ground.seen?.ring}
                    <ellipse cx={p.cx} cy={p.cy} rx="12" ry="4" fill="none" stroke={body.ground.seen.ring} stroke-width="1.4" />
                  {/if}
                  <circle
                    cx={p.cx}
                    cy={p.cy}
                    r={selected ? 8 : 6}
                    fill={body.ground.seen?.color ?? '#6aa2d4'}
                    stroke={selected ? '#f4b860' : '#dbe3ef'}
                    stroke-width={selected ? 2 : 0.9}
                  />
                  <text x={p.cx} y={p.cy - 10} text-anchor="middle" fill="#e8ecf5" font-size="8.5">{body.name}</text>
                </g>
              {/each}
            </svg>

            <ul class="ub-bodies">
              {#each starSystem.bodies as body, idx (body.id)}
                <li class:on={(bp.starSystem.startBodyIndex ?? 0) === idx}>
                  <button type="button" onclick={() => (bp.starSystem.startBodyIndex = idx)}>
                    <strong>{body.name}</strong>
                    <span class="ub-pill">{body.kind}</span>
                    <small>{Math.round((body.ground.pull ?? 1) * 100)}% g · {body.ground.air ?? 'open'} air</small>
                    {#if (bp.starSystem.startBodyIndex ?? 0) === idx}<em class="ub-start-tag">Start world</em>{/if}
                  </button>
                </li>
              {/each}
            </ul>
          </div>
        </section>
      {:else if step === 'history'}
        <section class="ub-section">
          <div class="ub-grid">
            <label>
              <span>History span</span>
              <select
                bind:value={bp.historySpanYears}
                onchange={() => {
                  dropInYear = Math.max(bp.calendarStartYear - bp.historySpanYears, Math.min(bp.calendarStartYear, dropInYear));
                }}
              >
                <option value={200}>200 years</option>
                <option value={500}>500 years</option>
                <option value={1200}>1,200 years</option>
                <option value={3000}>3,000 years</option>
              </select>
            </label>
            <label>
              <span>Drop-in year: <strong>{fmtYr(dropInYear)}</strong></span>
              <input type="range" min={chronicle.startYear} max={chronicle.endYear} bind:value={dropInYear} data-testid="ub-drop-year" />
            </label>
          </div>

          <div class="ub-snap-cards">
            <div><small>Era reached</small><strong>{snapshot.eraLabel}</strong></div>
            <div><small>Tech level</small><strong>{TECH_AGES.find((a) => a.id === snapshot.ageId)?.label ?? snapshot.ageId}</strong></div>
            <div><small>Active factions</small><strong>{snapshot.survivingFactions.length}</strong></div>
            <div><small>Ruins on record</small><strong>{snapshot.ruins.length}</strong></div>
          </div>

          <h3>Chronicle up to {fmtYr(dropInYear)}</h3>
          <ul class="ub-chronicle">
            {#each [...snapshot.visibleEvents].reverse().slice(0, 12) as ev (ev.id)}
              <li>
                <span class="ub-yr">{fmtYr(ev.year)}</span>
                <div>
                  <strong>{ev.title}</strong>
                  <p>{ev.summary}</p>
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {:else}
        <section class="ub-section">
          <h3>Ready to launch: {bp.name}</h3>
          <div class="ub-snap-cards">
            <div><small>Worlds</small><strong>{compiled.summary.bodies}</strong></div>
            <div><small>Places</small><strong>{compiled.summary.places}</strong></div>
            <div><small>Regions</small><strong>{compiled.summary.regions}</strong></div>
            <div><small>Routes</small><strong>{compiled.summary.routes}</strong></div>
            <div><small>Factions</small><strong>{compiled.summary.factions}</strong></div>
            <div><small>Ruins</small><strong>{compiled.summary.ruins}</strong></div>
            <div><small>Chronicle entries</small><strong>{compiled.summary.loreCount}</strong></div>
            <div><small>Drop-in year</small><strong>{compiled.summary.dropInLabel}</strong></div>
          </div>

          {#if compiled.summary.regionPreview.length > 0 || compiled.summary.routePreview.length > 0}
            <div class="ub-atlas-preview" data-testid="ub-launch-atlas">
              <h3>World Atlas &amp; routes</h3>
              <ul class="ub-dist-list">
                {#each compiled.summary.regionPreview as rg (rg.id)}
                  <li>
                    <strong>{rg.name}</strong>
                    <span class="ub-pill">{rg.playable ? 'Playable' : 'Regional'}</span>
                    <span class="ub-pill">{Math.round(rg.tariffRate * 100)}% tariff</span>
                  </li>
                {/each}
              </ul>
              {#if compiled.summary.routePreview.length > 0}
                <ul class="ub-route-list">
                  {#each compiled.summary.routePreview as rt (rt.id)}
                    <li>
                      <strong>{rt.fromName} → {rt.toName}</strong>
                      <span class="ub-pill">{rt.mode}</span>
                      <span class="ub-route-meta">{rt.distanceKm} km · {rt.travelMinutes} min</span>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}

          {#if compiled.summary.districtTraditions.length > 0}
            <h3>Districts &amp; architecture traditions</h3>
            <ul class="ub-dist-list" data-testid="ub-launch-district-traditions">
              {#each compiled.summary.districtTraditions as d (d.id)}
                <li>
                  <strong>{d.name}</strong>
                  <span class="ub-pill">{traditionLabel(d.scaleTradition)}</span>
                </li>
              {/each}
            </ul>
          {/if}

          {#if !validation.ok}
            <p class="ub-err" role="alert">Validation errors: {validation.errors.join(' · ')}</p>
          {:else}
            <p class="ub-ok">Pack validated cleanly (`{compiled.packId}`) — ready to play, save, export, or host.</p>
          {/if}
          {#if statusMsg}<p class="ub-note" role="status">{statusMsg}</p>{/if}

          <div class="ub-launch-row">
            <button type="button" class="primary" disabled={!validation.ok || busy} data-testid="ub-create-play" onclick={createAndPlay}>
              Create &amp; Play Now
            </button>
            <button type="button" class="ub-btn" disabled={!validation.ok || busy} onclick={saveOnly}>Save to Game Packs</button>
            <button type="button" class="ub-btn" disabled={!validation.ok} onclick={exportJson}>Export Pack JSON</button>
          </div>
        </section>
      {/if}
    </div>

    <footer class="ub-foot">
      <button
        type="button"
        class="ub-btn"
        disabled={step === STEPS[0].id}
        onclick={() => {
          const i = STEPS.findIndex((s) => s.id === step);
          if (i > 0) step = STEPS[i - 1]!.id;
        }}
      >
        ← Back
      </button>
      <span class="ub-foot-meta">{compiled.summary.bodies} world(s) · {fmtYr(dropInYear)}</span>
      {#if step !== STEPS[STEPS.length - 1]!.id}
        <button
          type="button"
          class="primary"
          onclick={() => {
            const i = STEPS.findIndex((s) => s.id === step);
            if (i < STEPS.length - 1) step = STEPS[i + 1]!.id;
          }}
        >
          Next →
        </button>
      {:else}
        <button type="button" class="primary" disabled={!validation.ok || busy} onclick={createAndPlay}>Launch</button>
      {/if}
    </footer>
  </div>
</div>

<style>
  .ub-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(8, 10, 16, 0.78);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0.75rem;
    z-index: calc(var(--z-wizard) + 1);
  }
  .ub-modal {
    width: min(56rem, 100%);
    max-height: min(92vh, 52rem);
    display: flex;
    flex-direction: column;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    color: var(--paper);
    overflow: hidden;
  }
  .ub-head,
  .ub-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--line);
    background: var(--raised);
  }
  .ub-foot {
    border-bottom: 0;
    border-top: 1px solid var(--line);
  }
  .ub-head h2 {
    margin: 0;
    font-size: var(--t-lg);
  }
  .ub-sub,
  .ub-foot-meta {
    margin: 0.15rem 0 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .ub-close,
  .ub-btn {
    background: var(--sunken);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.45rem 0.8rem;
    font-size: var(--t-sm);
    font-weight: 600;
    cursor: pointer;
  }
  .ub-btn:hover:enabled,
  .ub-close:hover {
    border-color: var(--sodium);
  }
  .ub-steps {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0.55rem 1rem;
    border-bottom: 1px solid var(--line);
  }
  .ub-steps button {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    background: transparent;
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 0.3rem 0.7rem;
    font-size: var(--t-xs);
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
  }
  .ub-steps button.on {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 20%, transparent);
    color: var(--paper);
  }
  .ub-steps button span {
    display: inline-flex;
    width: 1.15rem;
    height: 1.15rem;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: var(--raised);
    font-size: 0.68rem;
  }
  .ub-body {
    flex: 1;
    overflow: auto;
    padding: 0.9rem 1rem;
  }
  .ub-section h3 {
    margin: 0.35rem 0 0.55rem;
    font-size: var(--t-sm);
    color: var(--sodium);
  }
  .ub-templates {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.5rem;
    margin-bottom: 0.9rem;
  }
  .ub-tpl {
    text-align: left;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
  }
  .ub-tpl.on {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 16%, var(--raised));
  }
  .ub-tpl strong {
    display: block;
    font-size: var(--t-sm);
  }
  .ub-tpl small {
    display: block;
    font-size: 0.72rem;
    color: var(--muted);
    margin-top: 0.15rem;
  }
  .ub-grid,
  .ub-tracks {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 0.65rem 0.85rem;
    margin-bottom: 0.8rem;
  }
  .ub-tracks {
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
  }
  .ub-grid label,
  .ub-tracks label,
  .ub-system-head label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .ub-grid input,
  .ub-grid select,
  .ub-tracks select,
  .ub-system-head select {
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.42rem 0.55rem;
    font-size: var(--t-sm);
  }
  .ub-inline {
    display: flex;
    gap: 0.4rem;
  }
  .ub-inline input {
    flex: 1;
    min-width: 0;
  }
  .ub-system-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
    margin-bottom: 0.75rem;
  }
  .ub-check {
    flex-direction: row !important;
    align-items: center;
    gap: 0.45rem !important;
    color: var(--paper) !important;
  }
  .ub-system-layout {
    display: grid;
    grid-template-columns: minmax(14rem, 19rem) 1fr;
    gap: 0.9rem;
    align-items: start;
  }
  @media (max-width: 680px) {
    .ub-system-layout {
      grid-template-columns: 1fr;
    }
  }
  .ub-orbit-svg {
    width: 100%;
    height: auto;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
  }
  .ub-bodies {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .ub-bodies button {
    width: 100%;
    text-align: left;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.55rem;
    padding: 0.48rem 0.7rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--raised);
    color: var(--paper);
    cursor: pointer;
  }
  .ub-bodies li.on button {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 16%, var(--raised));
  }
  .ub-pill {
    font-size: 0.68rem;
    padding: 0.1rem 0.35rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    color: var(--muted);
  }
  .ub-start-tag {
    font-style: normal;
    margin-inline-start: auto;
    font-size: 0.7rem;
    font-weight: 700;
    color: var(--sodium);
  }
  .ub-snap-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: 0.5rem;
    margin: 0.7rem 0;
  }
  .ub-snap-cards div {
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .ub-snap-cards small {
    display: block;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .ub-chronicle {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
    max-height: 15rem;
    overflow: auto;
  }
  .ub-chronicle li {
    display: grid;
    grid-template-columns: 5.5rem 1fr;
    gap: 0.65rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .ub-yr {
    font-size: 0.74rem;
    font-weight: 700;
    color: var(--sodium);
  }
  .ub-chronicle p {
    margin: 0.15rem 0 0;
    font-size: 0.76rem;
    color: var(--muted);
  }
  .ub-ok {
    color: #7ee0a8;
    font-size: var(--t-sm);
  }
  .ub-err {
    color: var(--bad);
    font-size: var(--t-sm);
  }
  .ub-note {
    font-size: var(--t-xs);
    color: var(--sodium);
  }
  .ub-launch-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    margin-top: 0.75rem;
  }
  .ub-enclave-picker {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin: 0.25rem 0 0.75rem;
  }
  .ub-enclave-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--raised);
    color: var(--paper);
    font-size: var(--t-xs);
    cursor: pointer;
  }
  .ub-enclave-btn.on {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 18%, var(--raised));
  }
  .ub-dist-preview {
    margin-top: 0.35rem;
  }
  .ub-dist-list {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 0.5rem;
  }
  .ub-dist-list li {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.28rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--raised);
    font-size: var(--t-xs);
  }
  .ub-atlas-preview {
    margin-top: 0.45rem;
  }
  .ub-route-list {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    gap: 0.35rem;
  }
  .ub-route-list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--raised);
    font-size: var(--t-xs);
  }
  .ub-route-meta {
    color: var(--muted);
    margin-left: auto;
  }
</style>
