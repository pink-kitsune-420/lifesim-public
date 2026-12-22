<script lang="ts">
  import type { AnatomyTelemetry } from '../lib/rig3d';

  let { telemetry }: { telemetry: AnatomyTelemetry | null } = $props();

  const keyMuscles = $derived.by(() => {
    if (!telemetry) return [];
    const m = telemetry.muscles;
    return [
      { label: 'Orbicularis Oris', val: m.orbicularisOris },
      { label: 'Buccinator', val: m.buccinator },
      { label: 'Masseter', val: m.masseter },
      { label: 'SCM (Neck)', val: m.sternocleidomastoid },
      { label: 'Diaphragm', val: m.diaphragm },
      { label: 'Deltoid R', val: m.deltoidR },
      { label: 'Biceps R', val: m.bicepsR },
      { label: 'Forearm R', val: m.forearmFlexorsR },
      { label: 'Quadriceps', val: Math.max(m.quadricepsL, m.quadricepsR) },
    ];
  });
</script>

{#if telemetry}
  {@const c = telemetry.circulatory}
  {@const medium = c.respiratory?.medium ?? 'blood'}
  <section class="telemetry-panel" aria-label="Anatomy telemetry">
    {#if c.respiratory}
      <small>
        Simulated · {c.respiratory.pump} pump · {c.respiratory.exchange} exchange
        {#if c.carbonDioxideLoad !== undefined}
          · CO₂ load {c.carbonDioxideLoad.toFixed(2)}×{/if}
      </small>
    {/if}
    <div class="vitals-row">
      <div class="vital-card">
        <span class="vital-label">{c.respiratory?.pump === 'biological' ? 'Heart rate' : 'Pump rate'}</span>
        <strong>{c.respiratory?.pump === 'none' ? '—' : c.heartRateBpm + ' BPM'}</strong>
        <div class="pulse-bar" aria-hidden="true">
          <div class="pulse-fill" style={`width:${Math.round(telemetry.circulatory.pulseWave * 100)}%`}></div>
        </div>
      </div>
      <div class="vital-card">
        <span class="vital-label">{medium === 'blood' ? 'Flush / SpO₂' : medium === 'coolant' ? 'Coolant heat' : 'Medium'}</span>
        <strong>
          {medium === 'blood'
            ? Math.round(c.cheekFlush * 100) + '% · ' + c.bloodOxygenPct + '%'
            : medium === 'coolant'
              ? c.coolantHeat === undefined
                ? 'Standard'
                : Math.round(c.coolantHeat * 100) + '%'
              : medium}
        </strong>
        {#if c.carbonDioxideLoad !== undefined}<small>CO₂ load · {c.carbonDioxideLoad.toFixed(2)}×</small>{/if}
        <div class="pulse-bar" aria-hidden="true">
          <div class="pulse-fill flush" style={`width:${Math.round((medium === 'blood' ? c.facePerfusion : (c.coolantHeat ?? 0)) * 100)}%`}></div>
        </div>
      </div>
      <div class="vital-card">
        <span class="vital-label">{medium === 'coolant' ? 'Cooling cycle' : 'Respiration'}</span>
        <strong>
          {c.respiratory?.exchange === 'diffuse' ? 'Diffusion' : c.respiratory?.exchange === 'none' ? '—' : c.respirationRateBpm + ' /min'}
        </strong>
        <div class="pulse-bar" aria-hidden="true">
          <div
            class="pulse-fill resp"
            style={`width:${Math.round((0.5 - 0.5 * Math.cos(telemetry.circulatory.respirationPhase * Math.PI * 2)) * 100)}%`}
          ></div>
        </div>
      </div>
      <div class="vital-card">
        <span class="vital-label">Skeleton &amp; Oral Cavity</span>
        <strong>{telemetry.boneCount} bones · {telemetry.cavity.visemeId}</strong>
        <small>
          Mouth {telemetry.cavity.apertureWidthMm}×{telemetry.cavity.apertureHeightMm} mm · Throat {telemetry.cavity.pharynxDiameterMm} mm
          {#if telemetry.cavity.propInsertionMm > 0}
            · Insert {telemetry.cavity.propInsertionMm} mm
          {/if}
        </small>
      </div>
    </div>

    <div class="muscle-grid">
      {#each keyMuscles as km (km.label)}
        <div class="muscle-row">
          <span>{km.label}</span>
          <div class="m-bar"><div class="m-fill" style={`width:${Math.round(km.val * 100)}%`}></div></div>
          <output>{Math.round(km.val * 100)}%</output>
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  .telemetry-panel {
    display: grid;
    gap: 0.65rem;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--sunken);
    font-size: 0.78rem;
  }
  .vitals-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
    gap: 0.5rem;
  }
  .vital-card {
    display: grid;
    gap: 0.22rem;
    padding: 0.45rem 0.55rem;
    border-radius: 0.45rem;
    background: var(--raised);
    border: 1px solid var(--line);
  }
  .vital-label {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .vital-card small {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .pulse-bar,
  .m-bar {
    height: 0.32rem;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.22);
    overflow: hidden;
  }
  .pulse-fill {
    height: 100%;
    background: #ef4444;
    transition: width 80ms linear;
  }
  .pulse-fill.flush {
    background: #fb7185;
  }
  .pulse-fill.resp {
    background: #38bdf8;
  }
  .muscle-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
    gap: 0.35rem 0.75rem;
  }
  .muscle-row {
    display: grid;
    grid-template-columns: 6.4rem 1fr 2.4rem;
    align-items: center;
    gap: 0.4rem;
  }
  .muscle-row span {
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .m-fill {
    height: 100%;
    background: linear-gradient(90deg, #38bdf8, #f59e0b, #ef4444);
  }
  output {
    text-align: right;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
</style>
