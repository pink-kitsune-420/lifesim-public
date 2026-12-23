<script lang="ts">
  import { HOME_MONITOR_ITEMS, type HomeMonitorKind } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';

  interface HormoneEntry {
    id: string;
    label: string;
    word: string;
    value: number;
    tone: string;
    hint: string;
  }

  interface HistoryEntry {
    at: number;
    sourceLabel: string;
    doctorNote: string;
  }

  let {
    atClinic,
    atSpecialist,
    clinicName,
    pharmacyName,
    realisticLabs,
    vitalsKnown,
    vitalsAgeHours,
    labsKnown,
    labsAgeHours,
    glucoseLive,
    ownedDevices,
    shownBp,
    shownHr,
    shownTemp,
    shownPeakFlow,
    shownE2,
    shownT,
    cycleMode,
    e2Target,
    tTarget,
    inTargetRange,
    hormones,
    history,
    fmtAge,
    onRunCheckup,
    onRunBloodwork,
    onRunSpecialist,
    onRunMonitor,
  }: {
    atClinic: boolean;
    atSpecialist: boolean;
    clinicName: string;
    pharmacyName: string;
    realisticLabs: boolean;
    vitalsKnown: boolean;
    vitalsAgeHours: number | null;
    labsKnown: boolean;
    labsAgeHours: number | null;
    glucoseLive: boolean;
    ownedDevices: { glucometer: boolean; bpCuff: boolean; peakFlow: boolean; thermometer: boolean };
    shownBp: string | null;
    shownHr: string | null;
    shownTemp: string | null;
    shownPeakFlow: string | null;
    shownE2: number | null | undefined;
    shownT: number | null | undefined;
    cycleMode: string;
    e2Target?: string;
    tTarget?: string;
    inTargetRange: boolean | undefined;
    hormones: HormoneEntry[];
    history: HistoryEntry[];
    fmtAge: (hours: number | null) => string;
    onRunCheckup: () => void;
    onRunBloodwork: () => void;
    onRunSpecialist: () => void;
    onRunMonitor: (kind: HomeMonitorKind) => void;
  } = $props();
</script>

<!-- GP Clinic Care & Home Monitoring Devices -->
<section class="clinic-box">
  <div class="clinic-head">
    <div>
      <strong>Doctor Visits &amp; Home Monitors</strong>
      {#if atClinic}
        <p class="clinic-sub">You're at {clinicName} right now — book a free checkup, bloodwork panel, or specialist consult.</p>
      {:else}
        <p class="clinic-sub">
          Visit <strong>{clinicName}</strong> for free physical checkups &amp; bloodwork to reveal exact hormone, vitamin, A1C, and BP numbers — or
          pick up home monitors at <strong>{pharmacyName}</strong>.
        </p>
      {/if}
    </div>
  </div>

  <div class="nutr-actions">
    {#if atClinic}
      <button type="button" class="hd-btn primary" onclick={onRunCheckup}>GP Physical &amp; Vitals Checkup (30m)</button>
      <button type="button" class="hd-btn primary" onclick={onRunBloodwork}>Bloodwork &amp; Hormone Panel (35m)</button>
    {/if}
    {#if atSpecialist}
      <button type="button" class="hd-btn" onclick={onRunSpecialist}>Endocrinology / Specialist Consult (45m)</button>
    {/if}
    {#if ownedDevices.glucometer}
      <button type="button" class="hd-btn" onclick={() => onRunMonitor('glucometer')}>{HOME_MONITOR_ITEMS.glucometer.short}</button>
    {/if}
    {#if ownedDevices.bpCuff}
      <button type="button" class="hd-btn" onclick={() => onRunMonitor('bp-cuff')}>{HOME_MONITOR_ITEMS['bp-cuff'].short}</button>
    {/if}
    {#if ownedDevices.peakFlow}
      <button type="button" class="hd-btn" onclick={() => onRunMonitor('peak-flow')}>{HOME_MONITOR_ITEMS['peak-flow'].short}</button>
    {/if}
    {#if ownedDevices.thermometer}
      <button type="button" class="hd-btn" onclick={() => onRunMonitor('thermometer')}>{HOME_MONITOR_ITEMS.thermometer.short}</button>
    {/if}
  </div>
</section>

<!-- Physical Vitals (BP, Pulse, Temp, Peak Flow) -->
<details class="sub-details" open={session.detailView === 'detailed'}>
  <summary class="sub-h-summary">
    Clinical Vitals {#if realisticLabs}· {vitalsKnown ? `Checked ${fmtAge(vitalsAgeHours)}` : 'GP checkup or home cuff needed'}{/if}
  </summary>
  <div class="vitals-grid">
    <div class="lab-card" class:locked={!shownBp}>
      <div class="mc-top">
        <strong>Blood Pressure</strong>
        <span class="mc-word">{shownBp ?? 'Not measured'}</span>
      </div>
      <small>{shownBp ? 'Optimal resting < 120/80 mmHg' : 'Check at GP clinic or with Home BP Cuff'}</small>
    </div>
    <div class="lab-card" class:locked={!shownHr}>
      <div class="mc-top">
        <strong>Resting Heart Rate</strong>
        <span class="mc-word">{shownHr ?? 'Not measured'}</span>
      </div>
      <small>{shownHr ? 'Normal adult range 55–90 bpm' : 'Measured during GP checkup or BP cuff'}</small>
    </div>
    <div class="lab-card" class:locked={!shownTemp}>
      <div class="mc-top">
        <strong>Body Temperature</strong>
        <span class="mc-word">{shownTemp ?? 'Not measured'}</span>
      </div>
      <small>{shownTemp ? 'Normal ~36.5–37.2°C' : 'Use a Digital Thermometer or see GP'}</small>
    </div>
    <div class="lab-card" class:locked={!shownPeakFlow}>
      <div class="mc-top">
        <strong>Lung Peak Flow</strong>
        <span class="mc-word">{shownPeakFlow ?? 'Not measured'}</span>
      </div>
      <small>{shownPeakFlow ? 'Clear airways > 420 L/min' : 'Check at GP or with Asthma Peak Flow Meter'}</small>
    </div>
  </div>
</details>

<!-- Hormone & Physiology Panel -->
<details class="sub-details" open={session.detailView === 'detailed'}>
  <summary class="sub-h-summary">
    Hormone &amp; Physiology Panel {#if realisticLabs}· {labsKnown
        ? `Lab panel ${fmtAge(labsAgeHours)}`
        : 'Requires GP bloodwork for exact values'}{/if}
  </summary>

  {#if cycleMode !== 'off'}
    <div class="lab-strip" aria-label="Sex hormone lab levels">
      <div class="lab-card" class:good={shownE2 !== null && inTargetRange !== false} class:locked={shownE2 === null}>
        <div class="mc-top">
          <strong>Estradiol (E2)</strong>
          <span class="mc-word">{shownE2 !== null ? `${shownE2} pg/mL` : 'Lab test needed'}</span>
        </div>
        <small>Target: {e2Target}</small>
      </div>
      <div class="lab-card" class:good={shownT !== null && inTargetRange !== false} class:locked={shownT === null}>
        <div class="mc-top">
          <strong>Testosterone (T)</strong>
          <span class="mc-word">{shownT !== null ? `${shownT} ng/dL` : 'Lab test needed'}</span>
        </div>
        <small>Target: {tTarget}</small>
      </div>
    </div>
  {/if}

  <ul class="meter-grid" aria-label="Hormone levels">
    {#each hormones as h (h.id)}
      {@const unlocked = labsKnown || (h.id === 'bloodSugar' && glucoseLive)}
      <li class="meter-card {unlocked ? h.tone : 'locked'}">
        <div class="mc-top">
          <strong>{h.label}</strong>
          <span class="mc-word">{unlocked ? `${h.word} · ${h.value}%` : `${h.word} · Lab needed`}</span>
        </div>
        {#if unlocked}
          <meter min="0" max="100" value={h.value} aria-label={h.label}></meter>
        {/if}
        <small>{unlocked ? h.hint : `Felt state: ${h.word.toLowerCase()}. Get GP bloodwork to see exact lab metrics.`}</small>
      </li>
    {/each}
  </ul>
</details>

<!-- Lab & Visit History -->
{#if history.length > 0}
  <details class="sub-details" open={session.detailView === 'detailed'}>
    <summary class="sub-h-summary">Recent Doctor Visits &amp; Lab History ({history.length})</summary>
    <ul class="ail-list">
      {#each history.slice(0, 5) as snap, idx (`${snap.at}-${idx}`)}
        <li class="ail-row good">
          <div>
            <strong>{snap.sourceLabel}</strong> · <span>{fmtAge(Math.floor((session.game!.world.time - snap.at) / 60))}</span>
            <small>{snap.doctorNote}</small>
          </div>
        </li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .clinic-box {
    padding: 0.55rem 0.68rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.45rem;
  }
  .clinic-sub {
    margin: 0.15rem 0 0;
    font-size: 0.74rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .sub-details {
    display: grid;
    gap: 0.4rem;
  }
  .sub-h-summary {
    cursor: pointer;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--paper);
  }
  .vitals-grid,
  .lab-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr));
    gap: 0.45rem;
  }
  .lab-card {
    padding: 0.5rem 0.65rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.15rem;
  }
  .lab-card.good {
    border-left: 3px solid var(--good);
  }
  .lab-card.locked,
  .meter-card.locked {
    border-style: dashed;
    opacity: 0.92;
  }
  .lab-card small {
    font-size: 0.72rem;
    color: var(--muted);
  }
  .meter-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr));
    gap: 0.5rem;
  }
  .meter-card {
    padding: 0.55rem 0.65rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
    display: grid;
    gap: 0.25rem;
  }
  .meter-card.warn {
    border-color: var(--warn);
  }
  .meter-card.good {
    border-left: 3px solid var(--good);
  }
  .mc-top {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.4rem;
    font-size: var(--t-xs);
  }
  .mc-top strong {
    color: var(--paper);
  }
  .mc-word {
    color: var(--sodium);
    font-weight: 700;
  }
  .meter-card meter {
    width: 100%;
    height: 0.45rem;
  }
  .meter-card small {
    font-size: 0.72rem;
    color: var(--muted);
    line-height: 1.35;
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
  .ail-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }
  .ail-row {
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border: 1px solid var(--line);
    font-size: var(--t-xs);
  }
  .ail-row.good {
    border-left: 3px solid var(--good);
  }
  @media (max-width: 640px) {
    .vitals-grid,
    .lab-strip,
    .meter-grid {
      grid-template-columns: 1fr;
    }
    .mc-top {
      flex-wrap: wrap;
    }
  }
  @media (max-height: 460px) {
    .clinic-box {
      padding: 0.45rem 0.55rem;
    }
  }
  @media (pointer: coarse) {
    .hd-btn {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
