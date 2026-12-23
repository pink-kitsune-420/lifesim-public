<script lang="ts">
  import { formatGlucose, type DiabetesMode, type GlucoseUnit, type HomeMonitorKind } from '@lifesim/bundled';

  interface DiabetesView {
    mode: DiabetesMode;
    modeLabel: string;
    tone: string;
    formatted: string;
    trend: { label: string; arrow: string };
    band: string;
    bandWord: string;
    hint: string;
    unit: GlucoseUnit;
    timeInRangePct: number;
    insulinOnBoard: number;
    insulinDoses: number;
    dailyMedLabel: string;
    dailyMedDue: boolean;
    metforminTabs: number;
    glucoseTabs: number;
    cgmWorn: boolean;
  }

  let {
    diabetes,
    diabetesOptions,
    glucoseLive,
    glucoseKnown,
    labsKnown,
    glucometerOwned,
    lastFingerstickMgDl,
    fingerstickAgeHours,
    lastBloodworkMgDl,
    labsAgeHours,
    shownA1c,
    diabBagSupplies,
    fmtAge,
    onChooseDiabetes,
    onChooseUnit,
    onRunMonitor,
    onDoseRapid,
    onDoseDaily,
    onChewGlucoseTab,
    onUnpackSupplies,
    onSetCgm,
  }: {
    diabetes: DiabetesView;
    diabetesOptions: ReadonlyArray<{ mode: DiabetesMode; label: string; desc: string }>;
    glucoseLive: boolean;
    glucoseKnown: boolean;
    labsKnown: boolean;
    glucometerOwned: boolean;
    lastFingerstickMgDl?: number;
    fingerstickAgeHours: number | null;
    lastBloodworkMgDl?: number;
    labsAgeHours: number | null;
    shownA1c: number | null;
    diabBagSupplies: number;
    fmtAge: (hours: number | null) => string;
    onChooseDiabetes: (mode: DiabetesMode) => void;
    onChooseUnit: (unit: GlucoseUnit) => void;
    onRunMonitor: (kind: HomeMonitorKind) => void;
    onDoseRapid: (units: number) => void;
    onDoseDaily: () => void;
    onChewGlucoseTab: () => void;
    onUnpackSupplies: () => void;
    onSetCgm: (worn: boolean) => void;
  } = $props();
</script>

<section class="cycle-box">
  <div class="cycle-picker" role="group" aria-label="Diabetes profile">
    {#each diabetesOptions as opt (opt.mode)}
      <button
        type="button"
        class="cycle-btn"
        class:active={diabetes.mode === opt.mode}
        aria-pressed={diabetes.mode === opt.mode}
        onclick={() => onChooseDiabetes(opt.mode)}
      >
        <strong>{opt.label}</strong>
        <small>{opt.desc}</small>
      </button>
    {/each}
  </div>

  <div class="glucose-hero {glucoseKnown ? diabetes.tone : 'ok'}">
    <div>
      <span class="gh-eyebrow">
        {glucoseLive ? 'Live CGM Blood Glucose' : 'Blood Glucose'} · {diabetes.modeLabel}
      </span>
      <div class="gh-reading">
        {#if glucoseLive}
          <strong>{diabetes.formatted}</strong>
          <span class="gh-arrow" title={diabetes.trend.label}>{diabetes.trend.arrow}</span>
          <span class="gh-band">{diabetes.bandWord}</span>
        {:else if glucoseKnown && lastFingerstickMgDl !== undefined}
          <strong>{formatGlucose(lastFingerstickMgDl, diabetes.unit)}</strong>
          <span class="gh-band">Fingerstick · {fmtAge(fingerstickAgeHours)}</span>
        {:else if labsKnown && lastBloodworkMgDl !== undefined}
          <strong>{formatGlucose(lastBloodworkMgDl, diabetes.unit)}</strong>
          <span class="gh-band">GP Lab · {fmtAge(labsAgeHours)}</span>
        {:else}
          <strong>Unmeasured</strong>
          <span class="gh-band">Wear CGM or use Glucometer</span>
        {/if}
      </div>
      <small>{diabetes.hint}</small>
    </div>
    <div class="gh-metrics">
      <div class="unit-switch" role="group" aria-label="Glucose display units">
        <button type="button" class:active={diabetes.unit === 'mgdl'} onclick={() => onChooseUnit('mgdl')}>mg/dL</button>
        <button type="button" class:active={diabetes.unit === 'mmol'} onclick={() => onChooseUnit('mmol')}>mmol/L</button>
      </div>
      {#if diabetes.mode !== 'none'}
        <div class="gh-mini">
          {#if glucoseLive}
            <span>Time in Range: <strong>{diabetes.timeInRangePct}%</strong></span>
          {/if}
          <span>
            Est. A1C: <strong>{shownA1c !== null ? `${shownA1c}%` : 'GP lab needed'}</strong>
          </span>
          {#if diabetes.insulinOnBoard > 0}
            <span>Active Insulin: <strong>{diabetes.insulinOnBoard}u</strong></span>
          {/if}
        </div>
      {/if}
    </div>
  </div>

  {#if diabetes.mode !== 'none'}
    <div class="nutr-actions">
      {#if glucometerOwned}
        <button type="button" class="hd-btn" onclick={() => onRunMonitor('glucometer')}>Check Fingerstick Glucose</button>
      {/if}
      <button type="button" class="hd-btn primary" onclick={() => onDoseRapid(3)}>
        Take Rapid Insulin (3u) · {diabetes.insulinDoses} left
      </button>
      <button type="button" class="hd-btn" class:primary={diabetes.dailyMedDue} onclick={onDoseDaily}>
        Take {diabetes.dailyMedLabel}
        {#if diabetes.mode === 'type2'}
          ({diabetes.metforminTabs} left){/if}
        {#if diabetes.dailyMedDue}
          · Due{/if}
      </button>
      <button type="button" class="hd-btn" class:primary={diabetes.band === 'low'} onclick={onChewGlucoseTab}>
        Eat Glucose Tab (+38 mg/dL) · {diabetes.glucoseTabs} left
      </button>
      {#if diabBagSupplies > 0}
        <button type="button" class="hd-btn" onclick={onUnpackSupplies}>Unpack Pharmacy Supplies ({diabBagSupplies})</button>
      {/if}
    </div>

    <label class="toggle-row">
      <input type="checkbox" checked={diabetes.cgmWorn} onchange={(e) => onSetCgm((e.currentTarget as HTMLInputElement).checked)} />
      <span><strong>Wear CGM Sensor</strong> — displays live glucose &amp; trend arrow in the HUD bar and glycemic load on kitchen meals.</span>
    </label>
  {:else}
    <p class="empty">
      Enable Type 1 or Type 2 Diabetes above to track meal carbs &amp; glycemic load, insulin/Metformin dosing, glucose tablets, CGM alerts, and GP
      A1C checkups.
    </p>
  {/if}
</section>

<style>
  .cycle-box {
    display: grid;
    gap: 0.65rem;
  }
  .cycle-picker {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.4rem;
  }
  .cycle-btn {
    text-align: left;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-md);
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    display: grid;
    gap: 0.12rem;
    cursor: pointer;
  }
  .cycle-btn strong {
    font-size: var(--t-xs);
  }
  .cycle-btn small {
    font-size: 0.7rem;
    color: var(--muted);
    line-height: 1.3;
  }
  .cycle-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .cycle-btn.active small {
    color: color-mix(in srgb, var(--ink-on-accent) 82%, transparent);
  }
  .glucose-hero {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.65rem 0.75rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .glucose-hero.good {
    border-left: 4px solid var(--good);
  }
  .glucose-hero.ok {
    border-left: 4px solid var(--sodium);
  }
  .glucose-hero.warn {
    border-left: 4px solid var(--warn);
  }
  .gh-eyebrow {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  .gh-reading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.45rem;
    margin: 0.15rem 0;
  }
  .gh-reading strong {
    font-size: 1.35rem;
    color: var(--paper);
  }
  .gh-arrow {
    font-size: 1.15rem;
    color: var(--sodium);
    font-weight: 700;
  }
  .gh-band {
    padding: 0.12rem 0.45rem;
    border-radius: 999px;
    background: var(--raised);
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--paper);
  }
  .glucose-hero small {
    font-size: 0.74rem;
    color: var(--muted);
  }
  .gh-metrics {
    display: grid;
    gap: 0.35rem;
    align-content: start;
    justify-items: end;
  }
  .unit-switch {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 999px;
    overflow: hidden;
  }
  .unit-switch button {
    border: 0;
    background: var(--raised);
    color: var(--muted);
    padding: 0.2rem 0.55rem;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
  }
  .unit-switch button.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
  }
  .gh-mini {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .gh-mini strong {
    color: var(--paper);
  }
  .nutr-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .hd-btn {
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--paper);
    border-radius: var(--r-sm);
    padding: 0.3rem 0.65rem;
    font-size: var(--t-xs);
    font-weight: 700;
    cursor: pointer;
  }
  .hd-btn:hover {
    border-color: var(--sodium);
  }
  .hd-btn.primary {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .toggle-row {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
    color: var(--paper);
    cursor: pointer;
  }
  .empty {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .cycle-picker {
      grid-template-columns: 1fr;
    }
    .gh-metrics {
      justify-items: start;
    }
  }
  @media (max-height: 460px) {
    .cycle-box {
      gap: 0.45rem;
    }
  }
  @media (pointer: coarse) {
    .hd-btn,
    .cycle-btn,
    .unit-switch button,
    .toggle-row {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
