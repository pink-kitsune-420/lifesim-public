<script lang="ts">
  import { ANTI_ANDROGEN_OPTIONS, HRT_ROUTES, type AntiAndrogen, type CycleMode, type CyclePhaseInfo, type HrtRoute } from '@lifesim/bundled';

  let {
    cycle,
    cycleOptions,
    hrtBagRefills,
    shownE2,
    shownT,
    clinicName,
    pharmacyName,
    onLogDose,
    onUnpackHrtRefill,
    onChooseCycle,
    onUpdateHrt,
  }: {
    cycle: CyclePhaseInfo;
    cycleOptions: ReadonlyArray<{ mode: CycleMode; label: string; desc: string }>;
    hrtBagRefills: number;
    shownE2: number | null | undefined;
    shownT: number | null | undefined;
    clinicName: string;
    pharmacyName: string;
    onLogDose: () => void;
    onUnpackHrtRefill: () => void;
    onChooseCycle: (mode: CycleMode) => void;
    onUpdateHrt: (patch: { route?: HrtRoute; antiAndrogen?: AntiAndrogen; progesterone?: boolean }) => void;
  } = $props();
</script>

<section class="cycle-box">
  <div class="cycle-head">
    <div>
      <strong>{cycle.label}</strong>
      <p class="cycle-phase">
        Status: <strong>{cycle.phase}</strong>{#if cycle.day}
          · Day {cycle.day} of 28{/if}{#if cycle.dosesLeft !== undefined}
          · {cycle.dosesLeft} doses on hand{/if}
      </p>
      <small>{cycle.summary}</small>
    </div>
    {#if cycle.mode === 'estrogen-hrt' || cycle.mode === 'testosterone-hrt'}
      <div class="row-actions">
        <button type="button" class="hd-btn primary" onclick={onLogDose}>
          {cycle.doseDue ? 'Take scheduled dose' : 'Log dose'}
        </button>
        {#if hrtBagRefills > 0}
          <button type="button" class="hd-btn" onclick={onUnpackHrtRefill}>Unpack pharmacy refill ({hrtBagRefills})</button>
        {/if}
      </div>
    {/if}
  </div>

  <div class="cycle-picker" role="group" aria-label="Cycle and HRT mode">
    {#each cycleOptions as opt (opt.mode)}
      <button
        type="button"
        class="cycle-btn"
        class:active={cycle.mode === opt.mode}
        aria-pressed={cycle.mode === opt.mode}
        onclick={() => onChooseCycle(opt.mode)}
      >
        <strong>{opt.label}</strong>
        <small>{opt.desc}</small>
      </button>
    {/each}
  </div>

  {#if cycle.mode === 'estrogen-hrt' || cycle.mode === 'testosterone-hrt'}
    {@const isE = cycle.mode === 'estrogen-hrt'}
    <div class="lab-strip">
      <div class="lab-card" class:good={shownE2 !== null && cycle.inTargetRange} class:locked={shownE2 === null}>
        <div class="mc-top">
          <strong>Estradiol (E2)</strong>
          <span class="mc-word">{shownE2 !== null ? `${shownE2} pg/mL` : 'Lab test needed'}</span>
        </div>
        <small>
          Target range: {cycle.e2Target}{#if shownE2 === null}
            · Visit {clinicName} for bloodwork{/if}
        </small>
      </div>
      <div class="lab-card" class:good={shownT !== null && cycle.inTargetRange} class:locked={shownT === null}>
        <div class="mc-top">
          <strong>Testosterone (T)</strong>
          <span class="mc-word">{shownT !== null ? `${shownT} ng/dL` : 'Lab test needed'}</span>
        </div>
        <small>
          Target range: {cycle.tTarget}{#if shownT === null}
            · Visit {clinicName} for bloodwork{/if}
        </small>
      </div>
    </div>

    <div class="sub-section">
      <h3 class="sub-h">Delivery Route</h3>
      <div class="pill-row" role="group" aria-label="HRT delivery route">
        {#each HRT_ROUTES.filter((r) => (isE ? r.forEstrogen : r.forTestosterone)) as r (r.id)}
          <button
            type="button"
            class="pill-btn"
            class:active={cycle.route === r.id}
            aria-pressed={cycle.route === r.id}
            onclick={() => onUpdateHrt({ route: r.id })}
          >
            <strong>{r.label}</strong>
            <small>{r.note}</small>
          </button>
        {/each}
      </div>
    </div>

    {#if isE}
      <div class="sub-section">
        <h3 class="sub-h">Anti-Androgen &amp; Progesterone</h3>
        <div class="pill-row" role="group" aria-label="Anti-androgen blocker">
          {#each ANTI_ANDROGEN_OPTIONS as aa (aa.id)}
            <button
              type="button"
              class="pill-btn"
              class:active={cycle.antiAndrogen === aa.id}
              aria-pressed={cycle.antiAndrogen === aa.id}
              onclick={() => onUpdateHrt({ antiAndrogen: aa.id })}
            >
              <strong>{aa.label}</strong>
              <small>{aa.desc}</small>
            </button>
          {/each}
        </div>
        <label class="toggle-row">
          <input
            type="checkbox"
            checked={!!cycle.progesterone}
            onchange={(e) => onUpdateHrt({ progesterone: (e.currentTarget as HTMLInputElement).checked })}
          />
          <span><strong>Evening Bioidentical Progesterone</strong> — gently supports nighttime melatonin &amp; calm sleep.</span>
        </label>
      </div>
    {/if}

    {#if cycle.lastLabSummary}
      <p class="lab-note"><strong>Latest GP Bloodwork:</strong> {cycle.lastLabSummary}</p>
    {:else}
      <p class="empty">
        Tip: Visit {clinicName} for free hormone bloodwork &amp; endocrinology consults, or refill scripts at {pharmacyName}.
      </p>
    {/if}

    {#if cycle.milestones?.length}
      <div class="sub-section">
        <h3 class="sub-h">HRT Milestones</h3>
        <ul class="mile-list">
          {#each cycle.milestones as m (m.id)}
            <li><strong>{m.label}</strong> — <span>{m.note}</span></li>
          {/each}
        </ul>
      </div>
    {/if}
  {/if}
</section>

<style>
  .cycle-box {
    display: grid;
    gap: 0.65rem;
  }
  .cycle-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.6rem;
    padding: 0.55rem 0.7rem;
    border-radius: var(--r-md);
    background: var(--sunken);
    border: 1px solid var(--line);
  }
  .cycle-phase {
    margin: 0.15rem 0;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .cycle-head small {
    font-size: 0.74rem;
    color: var(--muted);
  }
  .row-actions {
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
  .cycle-picker,
  .pill-row {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
    gap: 0.4rem;
  }
  .cycle-btn,
  .pill-btn {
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
  .cycle-btn strong,
  .pill-btn strong {
    font-size: var(--t-xs);
  }
  .cycle-btn small,
  .pill-btn small {
    font-size: 0.7rem;
    color: var(--muted);
    line-height: 1.3;
  }
  .cycle-btn.active,
  .pill-btn.active {
    background: var(--sodium);
    color: var(--ink-on-accent);
    border-color: transparent;
  }
  .cycle-btn.active small,
  .pill-btn.active small {
    color: color-mix(in srgb, var(--ink-on-accent) 82%, transparent);
  }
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
  .lab-card.locked {
    border-style: dashed;
    opacity: 0.92;
  }
  .lab-card small {
    font-size: 0.72rem;
    color: var(--muted);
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
  .sub-section {
    display: grid;
    gap: 0.35rem;
  }
  .sub-h {
    margin: 0;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--paper);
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
  .lab-note {
    margin: 0;
    padding: 0.45rem 0.6rem;
    border-radius: var(--r-sm);
    background: var(--sunken);
    border-left: 3px solid var(--good);
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .empty {
    margin: 0;
    font-size: var(--t-xs);
    color: var(--muted);
  }
  .mile-list {
    margin: 0;
    padding-left: 1.1rem;
    display: grid;
    gap: 0.25rem;
    font-size: var(--t-xs);
    color: var(--paper);
  }
  .mile-list span {
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .cycle-picker,
    .pill-row,
    .lab-strip {
      grid-template-columns: 1fr;
    }
    .mc-top {
      flex-wrap: wrap;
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
    .pill-btn,
    .toggle-row {
      min-height: var(--touch-min, 44px);
    }
  }
</style>
