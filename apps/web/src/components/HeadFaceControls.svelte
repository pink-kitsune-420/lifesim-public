<script lang="ts">
  import {
    CHARACTER_DENTAL_OPTIONS,
    CHARACTER_FACE_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    headOutlinePath,
    parseDentalTeethMap,
    serializeDentalTeethMap,
    toothLabel,
    VISIBLE_LOWER_TEETH,
    VISIBLE_UPPER_TEETH,
    type CharacterVisualSpec,
    type DentalAlignment,
    type EnamelCareId,
    type FaceShapeId,
    type OrthodonticStyle,
    type ToothCondition,
  } from '@lifesim/bundled';
  import type { OralAnimationInput, OralAnimationMode } from '../lib/rig3d';

  let {
    look,
    onChange,
    oralState = undefined,
    onOralStateChange = undefined,
  }: {
    look: CharacterVisualSpec;
    onChange: (next: CharacterVisualSpec) => void;
    oralState?: OralAnimationInput;
    onOralStateChange?: (next: OralAnimationInput) => void;
  } = $props();

  const sliders = [
    { key: 'headPct', label: 'Head size', min: 86, max: 114 },
    { key: 'jawWidthPct', label: 'Jaw width', min: 80, max: 120 },
    { key: 'chinLengthPct', label: 'Chin length', min: 80, max: 120 },
    { key: 'eyeSizePct', label: 'Eye size', min: 85, max: 118 },
  ] as const;
  const features = [
    { key: 'eyeShape', label: 'Eye shape' },
    { key: 'browShape', label: 'Brow shape' },
    { key: 'noseStyle', label: 'Nose profile' },
    { key: 'lipFullness', label: 'Lip shape' },
  ] as const;

  const oralModes: { id: OralAnimationMode; label: string }[] = [
    { id: 'auto', label: 'Auto' },
    { id: 'speaking', label: 'Speaking' },
    { id: 'yawn', label: 'Yawn' },
    { id: 'wide-open', label: 'Wide Open' },
  ];

  const toothCycle: ToothCondition[] = ['healthy', 'chipped', 'gold-crown', 'missing'];
  const teethMap = $derived(parseDentalTeethMap(look.dentalTeeth));

  function setPopsicleMode(mode: 'lick' | 'suck') {
    if (oralState?.popsicleMode === mode) {
      onOralStateChange?.({
        ...oralState,
        mode: 'auto',
        jawOpen: -1,
        lipOpen: -1,
        lipPurse: 0,
        strawDiameterMm: 0,
        popsicleMode: 'none',
        tongueOut: -1,
        tongueLift: 0,
      });
      return;
    }
    onOralStateChange?.({
      ...oralState,
      mode: 'rest',
      jawOpen: mode === 'lick' ? 0.48 : 0.28,
      lipOpen: mode === 'lick' ? 0.32 : 0,
      lipPurse: mode === 'lick' ? 0.2 : 0.9,
      strawDiameterMm: 0,
      popsicleMode: mode,
      tongueOut: mode === 'lick' ? -1 : 0.1,
      tongueLift: 0,
    });
  }

  function cycleTooth(num: number) {
    const cur = teethMap[num] ?? 'healthy';
    const nextCond = toothCycle[(toothCycle.indexOf(cur) + 1) % toothCycle.length]!;
    const nextMap = { ...teethMap };
    if (nextCond === 'healthy') delete nextMap[num];
    else nextMap[num] = nextCond;
    onChange({ ...look, dentalTeeth: serializeDentalTeethMap(nextMap) });
  }

  function toothBadge(cond: ToothCondition | undefined): string {
    if (cond === 'chipped' || cond === 'cracked') return 'chp';
    if (cond === 'gold-crown') return 'au';
    if (cond === 'missing') return '×';
    if (cond === 'crowned' || cond === 'implant') return 'crn';
    if (cond === 'filled') return 'fil';
    return '';
  }
</script>

<section class="head-editor" aria-label="Head and face">
  <h3>Head &amp; face</h3>
  <fieldset>
    <legend>Face shape</legend>
    <div class="shape-choices">
      {#each CHARACTER_FACE_OPTIONS.faceShape as shape (shape.id)}
        <button
          type="button"
          aria-pressed={(look.faceShape ?? 'oval') === shape.id}
          onclick={() => onChange({ ...look, faceShape: shape.id as FaceShapeId })}
        >
          <svg viewBox="10 7 80 106" aria-hidden="true"><path d={headOutlinePath(shape.id, 'front', 0)} /></svg>
          {shape.label}
        </button>
      {/each}
    </div>
  </fieldset>
  <div class="features">
    {#each sliders as item (item.key)}
      <label>
        <span>{item.label} <output>{look[item.key] ?? 100}%</output></span>
        <input
          type="range"
          aria-label={item.label}
          aria-valuetext={(look[item.key] ?? 100) + '%'}
          min={item.min}
          max={item.max}
          value={Number(look[item.key] ?? 100)}
          oninput={(e) => onChange({ ...look, [item.key]: e.currentTarget.value })}
        />
      </label>
    {/each}
  </div>
  <div class="features">
    {#each features as feature (feature.key)}
      <label>
        <span>{feature.label}</span>
        <select value={look[feature.key]} onchange={(e) => onChange({ ...look, [feature.key]: e.currentTarget.value })}>
          {#each CHARACTER_FACE_OPTIONS[feature.key] as choice (choice.id)}<option value={choice.id}>{choice.label}</option>{/each}
        </select>
      </label>
    {/each}
  </div>

  <details class="oral-dental-details">
    <summary>Expression, Mouth, Throat &amp; Teeth</summary>
    <div class="oral-dental-body">
      <div class="features">
        <label>
          <span>Expression</span>
          <select value={look.expression ?? 'calm'} onchange={(e) => onChange({ ...look, expression: e.currentTarget.value })}>
            {#each CHARACTER_VISUAL_OPTIONS.expression as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Dental alignment</span>
          <select
            value={look.dentalAlignment ?? 'natural'}
            onchange={(e) => onChange({ ...look, dentalAlignment: e.currentTarget.value as DentalAlignment })}
          >
            {#each CHARACTER_DENTAL_OPTIONS.alignment as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Enamel shade</span>
          <select value={look.enamelCare ?? 'natural'} onchange={(e) => onChange({ ...look, enamelCare: e.currentTarget.value as EnamelCareId })}>
            {#each CHARACTER_DENTAL_OPTIONS.enamelCare as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
        <label>
          <span>Braces / Aligner</span>
          <select
            value={look.orthodontics ?? 'none'}
            onchange={(e) => onChange({ ...look, orthodontics: e.currentTarget.value as OrthodonticStyle })}
          >
            {#each CHARACTER_DENTAL_OPTIONS.orthodontics as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
          </select>
        </label>
      </div>

      {#if onOralStateChange}
        <div class="oral-controls">
          <div class="oral-modes" role="group" aria-label="Oral animation mode">
            {#each oralModes as mode (mode.id)}
              <button
                type="button"
                aria-pressed={(oralState?.mode ?? 'auto') === mode.id}
                onclick={() => onOralStateChange({ ...oralState, mode: mode.id, popsicleMode: 'none' })}
              >
                {mode.label}
              </button>
            {/each}
            <button
              type="button"
              onclick={() => onOralStateChange({ ...oralState, popsicleMode: 'none', swallowTrigger: (oralState?.swallowTrigger ?? 0) + 1 })}
            >
              Swallow
            </button>
          </div>
          <div class="features">
            <label>
              <span>
                Jaw open
                <output>{oralState?.jawOpen !== undefined && oralState.jawOpen >= 0 ? Math.round(oralState.jawOpen * 100) + '%' : 'Auto'}</output>
              </span>
              <input
                type="range"
                aria-label="Jaw open"
                min="-5"
                max="100"
                value={oralState?.jawOpen !== undefined && oralState.jawOpen >= 0 ? Math.round(oralState.jawOpen * 100) : -5}
                oninput={(e) => {
                  const v = Number(e.currentTarget.value);
                  onOralStateChange({ ...oralState, jawOpen: v < 0 ? -1 : v / 100 });
                }}
              />
            </label>
            <label>
              <span>Lip opening <output>{(oralState?.lipOpen ?? -1) < 0 ? 'Auto' : Math.round(oralState!.lipOpen! * 100) + '%'}</output></span>
              <input
                type="range"
                aria-label="Lip opening"
                min="-1"
                max="100"
                value={Math.max(-1, Math.round((oralState?.lipOpen ?? -1) * 100))}
                oninput={(e) =>
                  onOralStateChange({
                    ...oralState,
                    lipOpen: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100,
                    strawDiameterMm: 0,
                    popsicleMode: 'none',
                  })}
              />
            </label>
            <label>
              <span>Lip purse <output>{Math.round((oralState?.lipPurse ?? 0) * 100)}%</output></span>
              <input
                type="range"
                aria-label="Lip purse"
                min="0"
                max="100"
                value={Math.round((oralState?.lipPurse ?? 0) * 100)}
                oninput={(e) => onOralStateChange({ ...oralState, lipPurse: e.currentTarget.valueAsNumber / 100 })}
              />
            </label>
            <div class="oral-modes" role="group" aria-label="Lip contact">
              <button type="button" onclick={() => onOralStateChange({ ...oralState, lipOpen: 0, strawDiameterMm: 0, popsicleMode: 'none' })}>
                Snap lips closed
              </button>
              <button
                type="button"
                aria-pressed={(oralState?.strawDiameterMm ?? 0) > 0}
                onclick={() =>
                  onOralStateChange({ ...oralState, lipOpen: 0, strawDiameterMm: oralState?.strawDiameterMm ? 0 : 6, popsicleMode: 'none' })}
              >
                Seal around straw
              </button>
              <button
                type="button"
                onclick={() => onOralStateChange({ ...oralState, lipOpen: -1, lipPurse: 0, strawDiameterMm: 0, popsicleMode: 'none', tongueOut: -1 })}
              >
                Release lips
              </button>
            </div>
            <div class="oral-modes" role="group" aria-label="Popsicle interaction">
              <button type="button" aria-pressed={oralState?.popsicleMode === 'lick'} onclick={() => setPopsicleMode('lick')}>Lick popsicle</button>
              <button type="button" aria-pressed={oralState?.popsicleMode === 'suck'} onclick={() => setPopsicleMode('suck')}>Suck popsicle</button>
            </div>
            {#if oralState?.strawDiameterMm}
              <label>
                <span>Straw diameter <output>{oralState.strawDiameterMm} mm</output></span>
                <input
                  type="range"
                  aria-label="Straw diameter"
                  min="4"
                  max="12"
                  value={oralState.strawDiameterMm}
                  oninput={(e) => onOralStateChange({ ...oralState, strawDiameterMm: e.currentTarget.valueAsNumber })}
                />
              </label>
            {/if}
            <label>
              <span>
                Throat expansion
                <output>
                  {oralState?.throatExpansion !== undefined && oralState.throatExpansion >= 0
                    ? Math.round(oralState.throatExpansion * 100) + '%'
                    : 'Auto'}
                </output>
              </span>
              <input
                type="range"
                aria-label="Throat expansion"
                min="-5"
                max="100"
                value={oralState?.throatExpansion !== undefined && oralState.throatExpansion >= 0 ? Math.round(oralState.throatExpansion * 100) : -5}
                oninput={(e) => {
                  const v = Number(e.currentTarget.value);
                  onOralStateChange({ ...oralState, throatExpansion: v < 0 ? -1 : v / 100 });
                }}
              />
            </label>
            <label>
              <span>
                Tongue extend
                <output>{oralState?.tongueOut !== undefined && oralState.tongueOut >= 0 ? Math.round(oralState.tongueOut * 100) + '%' : '0%'}</output>
              </span>
              <input
                type="range"
                aria-label="Tongue extend"
                min="0"
                max="100"
                value={oralState?.tongueOut !== undefined && oralState.tongueOut >= 0 ? Math.round(oralState.tongueOut * 100) : 0}
                oninput={(e) => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueOut: Number(e.currentTarget.value) / 100 })}
              />
            </label>
            <label>
              <span>
                Tongue curl
                <output>{Math.round((oralState?.tongueLift ?? 0) * 100)}%</output>
              </span>
              <input
                type="range"
                aria-label="Tongue curl"
                min="-100"
                max="100"
                value={Math.round((oralState?.tongueLift ?? 0) * 100)}
                oninput={(e) => onOralStateChange({ ...oralState, popsicleMode: 'none', tongueLift: Number(e.currentTarget.value) / 100 })}
              />
            </label>
          </div>
        </div>
      {/if}

      <div class="dental-chart">
        <div class="dental-chart-head">
          <span>Tooth chart (tap a tooth to cycle Healthy → Chipped → Gold → Missing)</span>
          {#if look.dentalTeeth}
            <button type="button" class="reset-teeth" onclick={() => onChange({ ...look, dentalTeeth: undefined })}>Reset teeth</button>
          {/if}
        </div>
        <div class="tooth-row" aria-label="Upper teeth #2 to #15">
          {#each VISIBLE_UPPER_TEETH as num (num)}
            {@const cond = teethMap[num]}
            <button type="button" class="tooth-chip" data-cond={cond ?? 'healthy'} title={toothLabel(num)} onclick={() => cycleTooth(num)}>
              <span>{num}</span>
              {#if cond}<small>{toothBadge(cond)}</small>{/if}
            </button>
          {/each}
        </div>
        <div class="tooth-row" aria-label="Lower teeth #31 to #18">
          {#each VISIBLE_LOWER_TEETH as num (num)}
            {@const cond = teethMap[num]}
            <button type="button" class="tooth-chip" data-cond={cond ?? 'healthy'} title={toothLabel(num)} onclick={() => cycleTooth(num)}>
              <span>{num}</span>
              {#if cond}<small>{toothBadge(cond)}</small>{/if}
            </button>
          {/each}
        </div>
      </div>
    </div>
  </details>
</section>

<style>
  .head-editor {
    display: grid;
    gap: 0.85rem;
    min-width: 0;
  }
  h3 {
    margin: 0;
  }
  fieldset {
    padding: 0;
    margin: 0;
    border: 0;
    min-width: 0;
  }
  legend,
  label > span {
    font-weight: 600;
    font-size: 0.84rem;
  }
  legend {
    margin-bottom: 0.35rem;
  }
  .shape-choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(5.3rem, 100%), 1fr));
    gap: 0.35rem;
  }
  button {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.18rem;
    padding: 0.4rem 0.15rem;
    font-size: 0.77rem;
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    color: inherit;
    background: var(--sunken);
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  svg {
    width: 1.55rem;
    height: 2rem;
    fill: currentColor;
    fill-opacity: 0.16;
    stroke: currentColor;
    stroke-width: 3;
  }
  button[aria-pressed='true'] svg {
    color: var(--accent);
    fill-opacity: 0.4;
  }
  .features {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.65rem 0.9rem;
  }
  label {
    display: grid;
    min-width: 0;
    gap: 0.18rem;
  }
  label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.35rem;
  }
  output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    font-weight: normal;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  input {
    margin: 0;
    accent-color: var(--accent);
  }
  .oral-dental-details {
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    background: var(--sunken);
    padding: 0.45rem 0.65rem;
  }
  .oral-dental-details summary {
    cursor: pointer;
    font-weight: 650;
    font-size: 0.84rem;
    user-select: none;
  }
  .oral-dental-body {
    display: grid;
    gap: 0.75rem;
    margin-top: 0.65rem;
  }
  .oral-modes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-bottom: 0.55rem;
  }
  .oral-modes button {
    flex: none;
    padding: 0.32rem 0.65rem;
    font-size: 0.76rem;
    cursor: pointer;
  }
  .dental-chart {
    display: grid;
    gap: 0.35rem;
  }
  .dental-chart-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .reset-teeth {
    flex: none;
    padding: 0.15rem 0.45rem;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .tooth-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.22rem;
  }
  .tooth-chip {
    flex: none;
    min-width: 1.9rem;
    padding: 0.22rem 0.25rem;
    font-size: 0.7rem;
    line-height: 1.1;
    cursor: pointer;
    border-radius: 0.38rem;
  }
  .tooth-chip small {
    font-size: 0.6rem;
    color: var(--accent);
  }
  .tooth-chip[data-cond='missing'] {
    opacity: 0.48;
    border-style: dashed;
  }
  .tooth-chip[data-cond='gold-crown'] {
    border-color: #eab308;
  }
  .tooth-chip[data-cond='chipped'] {
    border-color: #fb923c;
  }
</style>
