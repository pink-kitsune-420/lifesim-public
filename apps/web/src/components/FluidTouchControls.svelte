<script lang="ts">
  import type { FluidQualityMode, PortFluidReservoirState } from '../lib/rig3d';

  export type FluidTouchToolId = 'emit' | 'lick' | 'wipe' | 'insert';

  export interface FluidProfileOption {
    id: string;
    label: string;
    colorHex: string;
    opacity: number;
    viscosity: number;
  }

  let {
    mode = 'dynamic',
    activeTool = 'emit',
    touchToolActive = false,
    fluidType = 'clear',
    brushRadiusMm = 14,
    emissionIntensity = 75,
    viscosityOverride = 'auto',
    fluidOptions = [],
    reservoirs = [],
    portLabels = {},
    activeTexels = 0,
    onModeChange,
    onToolChange,
    onToggleViewportTool,
    onFluidTypeChange,
    onBrushRadiusChange,
    onEmissionIntensityChange,
    onViscosityOverrideChange,
    onFillPort,
    onDrainPort,
    onToggleLeak,
    onPulseRelease,
    onCleanAll,
    onApplyDefaultRegion,
  }: {
    mode?: FluidQualityMode;
    activeTool?: FluidTouchToolId;
    touchToolActive?: boolean;
    fluidType?: string;
    brushRadiusMm?: number;
    emissionIntensity?: number;
    viscosityOverride?: string;
    fluidOptions?: FluidProfileOption[];
    reservoirs?: PortFluidReservoirState[];
    portLabels?: Record<string, string>;
    activeTexels?: number;
    onModeChange?: (mode: FluidQualityMode) => void;
    onToolChange?: (tool: FluidTouchToolId) => void;
    onToggleViewportTool?: (active: boolean) => void;
    onFluidTypeChange?: (id: string) => void;
    onBrushRadiusChange?: (mm: number) => void;
    onEmissionIntensityChange?: (pct: number) => void;
    onViscosityOverrideChange?: (val: string) => void;
    onFillPort?: (portId: string) => void;
    onDrainPort?: (portId: string) => void;
    onToggleLeak?: (portId: string, enabled: boolean) => void;
    onPulseRelease?: () => void;
    onCleanAll?: () => void;
    onApplyDefaultRegion?: (site: 'mouth' | 'upper' | 'lower') => void;
  } = $props();

  const defaultOptions: FluidProfileOption[] = [
    { id: 'clear', label: 'Clear Moisture / Saliva', colorHex: '#edf6fb', opacity: 0.16, viscosity: 0.3 },
    { id: 'gloss-gel', label: 'Gloss Gel / Lubricant', colorHex: '#e6f3fa', opacity: 0.24, viscosity: 0.56 },
    { id: 'creamy', label: 'Opaque Emulsion', colorHex: '#f5f2e8', opacity: 0.78, viscosity: 0.62 },
    { id: 'synth-glow', label: 'Bioluminescent Synth', colorHex: '#38e8ff', opacity: 0.68, viscosity: 0.45 },
  ];
  const resolvedOptions = $derived(fluidOptions.length ? fluidOptions : defaultOptions);
  const tools: { id: FluidTouchToolId; label: string; hint: string }[] = [
    { id: 'emit', label: 'Emit', hint: 'Deposit fluid onto skin' },
    { id: 'lick', label: 'Lick', hint: 'Clear thick fluid & leave light sheen' },
    { id: 'wipe', label: 'Wipe', hint: 'Wipe & dry touched surface' },
    { id: 'insert', label: 'Insert', hint: 'Fill nearest body port reservoir' },
  ];
</script>

<div class="fluid-panel" data-testid="fluid-touch-controls">
  <div class="section-box">
    <div class="row">
      <strong>Surface &amp; cavity fluid simulation</strong>
      <small class="badge">{activeTexels} active regions</small>
    </div>
    <div class="btn-strip" role="group" aria-label="Fluid simulation mode">
      {#each [['off', 'Off'], ['sheen', 'Sheen'], ['dynamic', 'Dynamic Drips & Leak']] as [id, label]}
        <button type="button" class="pill-btn" aria-pressed={mode === id} onclick={() => onModeChange?.(id as FluidQualityMode)}>
          {label}
        </button>
      {/each}
    </div>
  </div>

  <div class="section-box">
    <div class="row">
      <strong>Direct 3D touch &amp; brush tool</strong>
      <button type="button" class="pill-btn" aria-pressed={touchToolActive} onclick={() => onToggleViewportTool?.(!touchToolActive)}>
        {touchToolActive ? 'Viewport Touch: On' : 'Enable Viewport Touch'}
      </button>
    </div>
    <div class="btn-strip" role="group" aria-label="Touch interaction verb">
      {#each tools as tool (tool.id)}
        <button
          type="button"
          class="pill-btn"
          title={tool.hint}
          aria-pressed={activeTool === tool.id}
          onclick={() => {
            onToolChange?.(tool.id);
            if (!touchToolActive) onToggleViewportTool?.(true);
          }}
        >
          {tool.label}
        </button>
      {/each}
    </div>
    <p class="hint">
      Click or drag directly on the 3D character to <strong>{tools.find((t) => t.id === activeTool)?.label}</strong>.
    </p>

    <div class="two-col">
      <label>
        <span>Fluid profile</span>
        <select aria-label="Fluid profile" value={fluidType} onchange={(e) => onFluidTypeChange?.(e.currentTarget.value)}>
          {#each resolvedOptions as opt (opt.id)}
            <option value={opt.id}>{opt.label}</option>
          {/each}
        </select>
      </label>
      <label>
        <span>Viscosity</span>
        <select aria-label="Fluid viscosity" value={viscosityOverride} onchange={(e) => onViscosityOverrideChange?.(e.currentTarget.value)}>
          <option value="auto">Auto (Profile)</option>
          <option value="watery">Watery / Fast Drip</option>
          <option value="lubricant">Moderate Gel</option>
          <option value="thick">Thick / Slow Cling</option>
          <option value="viscous">High Viscosity</option>
        </select>
      </label>
      <label>
        <span>Brush radius <output>{brushRadiusMm} mm</output></span>
        <input
          type="range"
          aria-label="Touch brush radius"
          min="6"
          max="45"
          step="1"
          value={brushRadiusMm}
          oninput={(e) => onBrushRadiusChange?.(e.currentTarget.valueAsNumber)}
        />
      </label>
      <label>
        <span>Intensity <output>{emissionIntensity}%</output></span>
        <input
          type="range"
          aria-label="Fluid emission intensity"
          min="10"
          max="200"
          step="5"
          value={emissionIntensity}
          oninput={(e) => onEmissionIntensityChange?.(e.currentTarget.valueAsNumber)}
        />
      </label>
    </div>

    <div class="btn-strip" role="group" aria-label="Quick surface actions">
      <button type="button" class="pill-btn" onclick={() => onPulseRelease?.()}>Pulse / Release</button>
      <button type="button" class="pill-btn" onclick={() => onApplyDefaultRegion?.('mouth')}>Apply near Mouth</button>
      <button type="button" class="pill-btn" onclick={() => onApplyDefaultRegion?.('upper')}>Apply on Chest</button>
      <button type="button" class="pill-btn" onclick={() => onApplyDefaultRegion?.('lower')}>Apply on Lower</button>
      <button type="button" class="pill-btn clean" onclick={() => onCleanAll?.()}>Clean &amp; Dry All</button>
    </div>
  </div>

  <div class="section-box">
    <strong>Internal cavity reservoirs &amp; leaking</strong>
    {#if reservoirs.length === 0}
      <p class="hint">
        No filled reservoirs yet — use <strong>Insert</strong> or <strong>Fill</strong> below to test gravity-aware leaking and gaping efflux.
      </p>
    {:else}
      <div class="reservoir-list">
        {#each reservoirs as res (res.portId)}
          <div class="reservoir-row">
            <div>
              <strong>{portLabels[res.portId] ?? res.portId}</strong>
              <span class="meta">
                {res.volumeMl.toFixed(1)} / {res.capacityMl.toFixed(0)} mL · Leak {res.leakRateMlPerSec.toFixed(2)} mL/s
              </span>
            </div>
            <div class="btn-strip">
              <button type="button" class="pill-btn" onclick={() => onFillPort?.(res.portId)}>+Fill</button>
              <button type="button" class="pill-btn" onclick={() => onDrainPort?.(res.portId)}>Drain</button>
              <label class="inline-check">
                <input type="checkbox" checked={res.leakEnabled} onchange={(e) => onToggleLeak?.(res.portId, e.currentTarget.checked)} />
                <span>Leak</span>
              </label>
            </div>
          </div>
        {/each}
      </div>
    {/if}
    {#if Object.keys(portLabels).length > 0 && reservoirs.length < Object.keys(portLabels).length}
      <div class="btn-strip">
        {#each Object.entries(portLabels) as [pid, plabel] (pid)}
          {#if !reservoirs.some((r) => r.portId === pid)}
            <button type="button" class="pill-btn" onclick={() => onFillPort?.(pid)}>Fill {plabel}</button>
          {/if}
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .fluid-panel {
    display: grid;
    gap: 0.7rem;
  }
  .section-box {
    display: grid;
    gap: 0.55rem;
    padding: 0.7rem;
    border: 1px solid var(--line);
    border-radius: 0.6rem;
    background: var(--sunken);
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .badge,
  .meta,
  .hint {
    font-size: 0.76rem;
    color: var(--muted);
    margin: 0;
  }
  .btn-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.36rem;
  }
  .two-col {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    gap: 0.55rem 0.7rem;
  }
  .two-col label {
    display: grid;
    gap: 0.22rem;
    font-size: 0.8rem;
  }
  .two-col label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.4rem;
  }
  .reservoir-list {
    display: grid;
    gap: 0.45rem;
  }
  .reservoir-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.45rem;
    padding: 0.4rem 0.55rem;
    border-radius: 0.45rem;
    border: 1px solid color-mix(in srgb, var(--line) 80%, transparent);
    background: var(--raised);
  }
  .reservoir-row .meta {
    display: block;
  }
  .pill-btn.clean {
    border-color: color-mix(in srgb, var(--warn, #e89b45) 55%, var(--line));
  }
</style>
