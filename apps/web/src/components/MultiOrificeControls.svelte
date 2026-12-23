<script lang="ts">
  import type { Rig3DOrificeAction, Rig3DOrificeDefinition, Rig3DOrificeInput, Rig3DOrificeMetrics, Rig3DOrificePropKind } from '../lib/rig3d';

  export type OrificeChoreographyPresetId = 'rest-all' | 'breathe-all' | 'sync-stroke' | 'phase-wave';

  let {
    definitions,
    inputs,
    metrics,
    selectedId,
    simultaneous,
    phaseOffsets,
    extendedControls = false,
    mouthOwnerNotice = '',
    onSelect,
    onChange,
    onSyncAll,
    onResetAll,
    onApplyPreset,
    onModeChange,
    onPhaseOffsetsChange,
    onFocus,
  }: {
    definitions: Rig3DOrificeDefinition[];
    inputs: Record<string, Rig3DOrificeInput>;
    metrics: Record<string, Rig3DOrificeMetrics>;
    selectedId: string;
    simultaneous: boolean;
    phaseOffsets: boolean;
    extendedControls?: boolean;
    mouthOwnerNotice?: string;
    onSelect: (id: string) => void;
    onChange: (id: string, next: Partial<Rig3DOrificeInput>) => void;
    onSyncAll: () => void;
    onResetAll: () => void;
    onApplyPreset: (preset: OrificeChoreographyPresetId) => void;
    onModeChange: (enabled: boolean) => void;
    onPhaseOffsetsChange: (enabled: boolean) => void;
    onFocus: (definition: Rig3DOrificeDefinition) => void;
  } = $props();

  const allActions: { id: Rig3DOrificeAction; label: string; extendedOnly?: boolean }[] = [
    { id: 'rest', label: 'Rest' },
    { id: 'breathe', label: 'Breathe' },
    { id: 'dilate-hold', label: 'Open Hold' },
    { id: 'clench-pulse', label: 'Tone Pulse' },
    { id: 'stroke-slow', label: 'Cycle Slow' },
    { id: 'stroke-fast', label: 'Cycle Fast' },
    { id: 'deep-insert', label: 'Extended Depth', extendedOnly: true },
    { id: 'wave-ripple', label: 'Wave Ripple' },
  ];
  const actions = $derived(allActions.filter((a) => !a.extendedOnly || extendedControls));
  const allPropKinds: { id: Rig3DOrificePropKind; label: string; extendedOnly?: boolean }[] = [
    { id: 'none', label: 'None' },
    { id: 'cylinder', label: 'Cylinder' },
    { id: 'dilator', label: 'Tapered Rod' },
    { id: 'oval', label: 'Oval' },
    { id: 'anatomical-probe', label: 'Contoured Form', extendedOnly: true },
  ];
  const propKinds = $derived(allPropKinds.filter((p) => !p.extendedOnly || extendedControls));
  const propColors: { hex: string; label: string }[] = [
    { hex: '#b8c4d4', label: 'Slate Glass' },
    { hex: '#e2a3b7', label: 'Soft Rose' },
    { hex: '#8b9eb8', label: 'Steel Mist' },
    { hex: '#2e3440', label: 'Obsidian' },
  ];
  const uniqueDefinitions = $derived.by(() => {
    const seen = new Set<string>();
    return definitions.filter((def) => {
      if (seen.has(def.id)) return false;
      seen.add(def.id);
      return true;
    });
  });

  function stateFor(id: string): Rig3DOrificeInput {
    return inputs[id] ?? { enabled: true, openPct: 0, clenchPct: 0, wetness: 40, action: 'rest', phaseOffsetDeg: 0, prop: { kind: 'none' } };
  }

  function numberValue(event: Event): number {
    return (event.currentTarget as HTMLInputElement).valueAsNumber;
  }

  function stringValue(event: Event): string {
    return (event.currentTarget as HTMLInputElement | HTMLSelectElement).value;
  }
</script>

<div class="orifice-studio" data-testid="multi-orifice-studio">
  <div class="studio-heading">
    <div>
      <h3>Controller overview</h3>
      <p>Every body port registered by the active rig appears here automatically.</p>
    </div>
    <label class="mode-toggle">
      <input type="checkbox" checked={simultaneous} onchange={(e) => onModeChange((e.currentTarget as HTMLInputElement).checked)} />
      <span>Show all controllers</span>
    </label>
  </div>

  {#if definitions.length === 0}
    <p class="empty">Preparing the rig's port controllers…</p>
  {:else}
    <div class="orifice-badges" role="group" aria-label="Available ports">
      {#each uniqueDefinitions as definition (definition.id)}
        {@const metric = metrics[definition.id]}
        {@const state = stateFor(definition.id)}
        {@const isEnabled = state.enabled !== false}
        <button
          type="button"
          class:active={selectedId === definition.id}
          class:muted={!isEnabled}
          aria-pressed={selectedId === definition.id}
          aria-label={`Select ${definition.label} port`}
          onclick={() => onSelect(definition.id)}
        >
          <strong>{definition.label}</strong>
          <span>{isEnabled ? `${state.prop?.kind ?? 'none'} · ${(metric?.diameterMm ?? 0).toFixed(1)} mm` : 'Muted'}</span>
        </button>
      {/each}
    </div>

    <div class="sync-bar">
      <div class="sync-actions">
        <button type="button" onclick={onSyncAll}>Sync All Active Ports</button>
        <button type="button" onclick={onResetAll}>Reset All Ports</button>
      </div>
      <label class="mode-toggle">
        <input type="checkbox" checked={phaseOffsets} onchange={(e) => onPhaseOffsetsChange((e.currentTarget as HTMLInputElement).checked)} />
        <span>Phase Offset Choreography</span>
      </label>
    </div>

    <div class="preset-bar" role="group" aria-label="Multi-port motion presets">
      <button type="button" onclick={() => onApplyPreset('rest-all')}>Rest All</button>
      <button type="button" onclick={() => onApplyPreset('breathe-all')}>Breathe All</button>
      <button type="button" onclick={() => onApplyPreset('sync-stroke')}>Synced Cycle</button>
      <button type="button" onclick={() => onApplyPreset('phase-wave')}>Phase-Offset Wave</button>
    </div>

    <div class="orifice-cards">
      {#each uniqueDefinitions as definition (definition.id)}
        {@const state = stateFor(definition.id)}
        {@const metric = metrics[definition.id]}
        {@const isEnabled = state.enabled !== false}
        {#if simultaneous || selectedId === definition.id}
          <section class="orifice-card" class:disabled-card={!isEnabled} aria-label={`${definition.label} port controls`}>
            <header>
              <div class="header-left">
                <button type="button" class="card-title" onclick={() => onSelect(definition.id)}>{definition.label}</button>
                <label class="mode-toggle active-toggle">
                  <input
                    type="checkbox"
                    aria-label={`${definition.label} Active`}
                    checked={isEnabled}
                    onchange={(e) => onChange(definition.id, { enabled: (e.currentTarget as HTMLInputElement).checked })}
                  />
                  <span>Active</span>
                </label>
                {#if definition.category === 'pelvic'}
                  <label class="mode-toggle active-toggle" title="Naturally part slightly with hip spread & squat pose">
                    <input
                      type="checkbox"
                      aria-label={`${definition.label} Pose-driven opening`}
                      checked={state.poseOpenEnabled !== false}
                      onchange={(e) => onChange(definition.id, { poseOpenEnabled: (e.currentTarget as HTMLInputElement).checked })}
                    />
                    <span>Pose-driven opening</span>
                  </label>
                {/if}
              </div>
              <button type="button" class="focus-button" onclick={() => onFocus(definition)}>{definition.label} Camera</button>
            </header>
            <div class="telemetry" aria-label={`${definition.label} live telemetry`}>
              Dia {(metric?.diameterMm ?? 0).toFixed(1)} mm · Depth {(metric?.depthMm ?? 0).toFixed(1)} mm · Tension {Math.round(
                metric?.tensionPct ?? 0,
              )}% · Rim Drag {(metric?.rimDragMm ?? 0).toFixed(2)} mm
              {#if (metric?.gapeResidualMm ?? 0) > 0.1 || (metric?.radialEversionMm ?? 0) > 0.05 || (metric?.fatigue01 ?? 0) > 0.02}
                <br />
                Gape {(metric?.gapeResidualMm ?? 0).toFixed(1)} mm ({Math.round(metric?.gapeRecoverySecRemaining ?? 0)}s left) · Eversion {(
                  metric?.radialEversionMm ?? 0
                ).toFixed(2)} mm · Fatigue {Math.round((metric?.fatigue01 ?? 0) * 100)}%
              {/if}
            </div>
            {#if definition.id === 'mouth' && mouthOwnerNotice}
              <div class="owner-banner" role="status">{mouthOwnerNotice}</div>
            {/if}

            <div class="slider-grid">
              {#each [{ key: 'openPct', label: 'Aperture', value: state.openPct ?? 0 }, { key: 'clenchPct', label: 'Tone / Tension', value: state.clenchPct ?? 0 }, { key: 'wetness', label: 'Surface Gloss', value: state.wetness ?? 0 }] as slider (slider.key)}
                <label>
                  <span>{slider.label} <output>{Math.round(slider.value)}%</output></span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    aria-label={`${definition.label} ${slider.label}`}
                    value={slider.value}
                    oninput={(e) => onChange(definition.id, { enabled: true, [slider.key]: numberValue(e) })}
                  />
                </label>
              {/each}
            </div>

            <div class="action-chips" role="group" aria-label={`${definition.label} action wave`}>
              {#each actions as action (action.id)}
                <button
                  type="button"
                  aria-pressed={(state.action ?? 'rest') === action.id}
                  onclick={() => onChange(definition.id, { enabled: true, action: action.id })}
                >
                  {action.label}
                </button>
              {/each}
            </div>

            <div class="slider-grid compact-grid">
              <label>
                <span>Action Speed <output>{(state.actionSpeed ?? 1).toFixed(2)}×</output></span>
                <input
                  type="range"
                  aria-label={`${definition.label} Action Speed`}
                  min="0.25"
                  max="3"
                  step="0.05"
                  value={state.actionSpeed ?? 1}
                  oninput={(e) => onChange(definition.id, { enabled: true, actionSpeed: numberValue(e) })}
                />
              </label>
              <label>
                <span>Action Intensity <output>{Math.round((state.actionIntensity ?? 0.75) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label={`${definition.label} Action Intensity`}
                  min="0"
                  max="1"
                  step="0.05"
                  value={state.actionIntensity ?? 0.75}
                  oninput={(e) => onChange(definition.id, { enabled: true, actionIntensity: numberValue(e) })}
                />
              </label>
              <label>
                <span>Phase Offset <output>{Math.round(state.phaseOffsetDeg ?? 0)}°</output></span>
                <input
                  type="range"
                  aria-label={`${definition.label} Phase Offset`}
                  min="-180"
                  max="180"
                  step="5"
                  value={state.phaseOffsetDeg ?? 0}
                  oninput={(e) => onChange(definition.id, { enabled: true, phaseOffsetDeg: numberValue(e) })}
                />
              </label>
            </div>

            <div class="prop-grid">
              <label>
                <span>Parametric Prop</span>
                <select
                  aria-label={`${definition.label} Parametric Prop`}
                  value={state.prop?.kind ?? 'none'}
                  onchange={(e) => onChange(definition.id, { enabled: true, prop: { kind: stringValue(e) as Rig3DOrificePropKind } })}
                >
                  {#each propKinds as kind (kind.id)}<option value={kind.id}>{kind.label}</option>{/each}
                </select>
              </label>
              <label>
                <span>Hand Hold</span>
                <select
                  aria-label={`${definition.label} Hand Hold`}
                  value={state.prop?.handHeld ?? 'none'}
                  onchange={(e) => onChange(definition.id, { enabled: true, prop: { handHeld: stringValue(e) as 'none' | 'left' | 'right' } })}
                >
                  <option value="none">None</option>
                  <option value="left">Left Hand IK</option>
                  <option value="right">Right Hand IK</option>
                </select>
              </label>
              <label>
                <span>Prop Finish</span>
                <select
                  aria-label={`${definition.label} Prop Finish`}
                  value={state.prop?.colorHex ?? '#b8c4d4'}
                  onchange={(e) => onChange(definition.id, { enabled: true, prop: { colorHex: stringValue(e) } })}
                >
                  {#each propColors as swatch (swatch.hex)}<option value={swatch.hex}>{swatch.label}</option>{/each}
                </select>
              </label>
            </div>

            <details class="prop-advanced" open={!!state.prop?.kind && state.prop.kind !== 'none'}>
              <summary>Prop shape, orientation &amp; motion</summary>
              <div class="slider-grid compact-grid">
                {#each [{ key: 'diameterMm', label: 'Diameter', unit: 'mm', min: 6, max: 58, step: 1, value: state.prop?.diameterMm ?? 18 }, { key: 'aspectRatio', label: 'Aspect Ratio', unit: '', min: 0.55, max: 1.35, step: 0.05, value: state.prop?.aspectRatio ?? 1 }, { key: 'lengthMm', label: 'Length', unit: 'mm', min: 40, max: 240, step: 5, value: state.prop?.lengthMm ?? 120 }, { key: 'insertionDepthMm', label: 'Insertion Depth', unit: 'mm', min: 0, max: 150, step: 1, value: state.prop?.insertionDepthMm ?? 0 }, { key: 'pitchDeg', label: 'Pitch', unit: '°', min: -90, max: 90, step: 1, value: state.prop?.pitchDeg ?? 0 }, { key: 'yawDeg', label: 'Yaw', unit: '°', min: -90, max: 90, step: 1, value: state.prop?.yawDeg ?? 0 }] as control (control.key)}
                  <label>
                    <span>
                      {control.label}
                      <output>
                        {control.key === 'aspectRatio'
                          ? Number(control.value).toFixed(2)
                          : `${control.value}${control.unit ? ` ${control.unit}` : ''}`}
                      </output>
                    </span>
                    <input
                      type="range"
                      aria-label={`${definition.label} ${control.label}`}
                      min={control.min}
                      max={control.max}
                      step={control.step}
                      value={control.value}
                      oninput={(e) => onChange(definition.id, { enabled: true, prop: { [control.key]: numberValue(e) } })}
                    />
                  </label>
                {/each}
              </div>
              <div class="prop-toggles">
                <label class="mode-toggle animate-toggle">
                  <input
                    type="checkbox"
                    aria-label={`${definition.label} Animate Cycle`}
                    checked={state.prop?.animateMotion ?? false}
                    onchange={(e) =>
                      onChange(definition.id, { enabled: true, prop: { animateMotion: (e.currentTarget as HTMLInputElement).checked } })}
                  />
                  <span>Animate Cycle</span>
                </label>
                <label class="mode-toggle animate-toggle">
                  <input
                    type="checkbox"
                    aria-label={`${definition.label} Tapered Tip`}
                    checked={state.prop?.taperTip ?? true}
                    onchange={(e) => onChange(definition.id, { enabled: true, prop: { taperTip: (e.currentTarget as HTMLInputElement).checked } })}
                  />
                  <span>Tapered Tip</span>
                </label>
                <label class="mode-toggle animate-toggle">
                  <input
                    type="checkbox"
                    aria-label={`${definition.label} Flared Stop`}
                    checked={state.prop?.flareBase ?? true}
                    onchange={(e) => onChange(definition.id, { enabled: true, prop: { flareBase: (e.currentTarget as HTMLInputElement).checked } })}
                  />
                  <span>Flared Stop</span>
                </label>
              </div>
            </details>
          </section>
        {/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .orifice-studio,
  .orifice-cards,
  .orifice-card {
    display: grid;
    gap: 0.65rem;
  }
  .orifice-studio {
    min-width: 0;
  }
  .prop-advanced {
    display: grid;
    gap: 0.55rem;
    padding-top: 0.55rem;
    border-top: 1px solid var(--line);
  }
  .prop-advanced summary {
    cursor: pointer;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 650;
  }
  .prop-advanced[open] summary {
    margin-bottom: 0.55rem;
  }
  .studio-heading,
  .orifice-card header,
  .header-left,
  .sync-bar,
  .sync-actions,
  .preset-bar,
  .prop-toggles {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .sync-actions,
  .preset-bar,
  .prop-toggles {
    justify-content: flex-start;
  }
  h3,
  p {
    margin: 0;
  }
  h3 {
    font-size: 0.95rem;
  }
  p,
  .telemetry {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .orifice-badges,
  .action-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  button {
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
    color: inherit;
    padding: 0.38rem 0.6rem;
    cursor: pointer;
    font-size: 0.76rem;
  }
  button[aria-pressed='true'],
  .orifice-badges button.active {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .orifice-badges button.muted,
  .orifice-card.disabled-card {
    opacity: 0.68;
  }
  .orifice-badges button {
    display: grid;
    gap: 0.15rem;
    text-align: left;
  }
  .orifice-badges span {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .orifice-card {
    padding: 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--sunken);
  }
  .card-title {
    font-weight: 750;
  }
  .telemetry {
    font-variant-numeric: tabular-nums;
    padding: 0.35rem 0.45rem;
    background: var(--raised);
    border-radius: 0.35rem;
  }
  .slider-grid,
  .prop-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 0.5rem;
  }
  .compact-grid {
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  }
  label {
    display: grid;
    gap: 0.2rem;
    min-width: 0;
    font-size: 0.73rem;
  }
  label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.35rem;
  }
  input,
  select {
    min-width: 0;
    width: 100%;
    box-sizing: border-box;
  }
  .mode-toggle {
    display: inline-flex;
    align-items: center;
    width: auto;
    gap: 0.35rem;
  }
  .mode-toggle input {
    width: auto;
  }
  .animate-toggle {
    justify-self: start;
  }
  output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .owner-banner {
    padding: 0.45rem 0.65rem;
    border-radius: 0.55rem;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
    background: color-mix(in srgb, var(--accent) 10%, var(--surface));
    font-size: 0.78rem;
    line-height: 1.35;
  }
  .orifice-cards:has(.orifice-card:nth-child(2)) {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
    align-items: start;
  }
</style>
