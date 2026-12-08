<script lang="ts">
  interface NutrientRow {
    key: string;
    label: string;
    word: string;
    value: number;
    tone: string;
    remedy: string;
  }

  let {
    atHome,
    ownedSupps,
    realisticLabs,
    labsKnown,
    clinicName,
    nutrients,
    shownVitDNgMl,
    shownFerritin,
    onSipWater,
    onUseSupp,
  }: {
    atHome: boolean;
    ownedSupps: { id: string; label: string; qty: number }[];
    realisticLabs: boolean;
    labsKnown: boolean;
    clinicName: string;
    nutrients: NutrientRow[];
    shownVitDNgMl: number | null;
    shownFerritin: number | null;
    onSipWater: () => void;
    onUseSupp: (id: string) => void;
  } = $props();
</script>

<div class="nutr-actions">
  {#if atHome}
    <button type="button" class="hd-btn primary" onclick={onSipWater}>Drink glass of water (+24 Hydration)</button>
  {/if}
  {#each ownedSupps as s (s.id)}
    <button type="button" class="hd-btn" onclick={() => onUseSupp(s.id)}>Take {s.label} ({s.qty})</button>
  {/each}
</div>

{#if realisticLabs && !labsKnown}
  <p class="empty">
    In Realistic Labs mode, you feel thirst and energy directly; get a free blood panel at <strong>{clinicName}</strong> to see exact Vitamin D (ng/mL),
    Ferritin/B12, and nutrient percentages.
  </p>
{/if}

<ul class="meter-grid" aria-label="Vitamin and nutrient levels">
  {#each nutrients as n (n.key)}
    {@const unlocked = labsKnown || n.key === 'hydration'}
    <li class="meter-card {unlocked ? (n.tone === 'low' ? 'warn' : n.tone) : 'locked'}">
      <div class="mc-top">
        <strong>{n.label}</strong>
        <span class="mc-word">
          {#if unlocked}
            {n.word} · {n.value}%{#if n.key === 'vitD' && shownVitDNgMl}
              ({shownVitDNgMl} ng/mL){:else if n.key === 'ironB12' && shownFerritin}
              ({shownFerritin} ng/mL){/if}
          {:else}
            {n.value < 45 ? 'Feels low · Lab needed' : 'Lab test needed'}
          {/if}
        </span>
      </div>
      {#if unlocked}
        <meter min="0" max="100" low="30" optimum="80" value={n.value} aria-label={n.label}></meter>
      {/if}
      <small>{n.remedy}</small>
    </li>
  {/each}
</ul>

<style>
  .empty {
    margin: 0;
    color: var(--muted);
    font-size: var(--t-sm);
    line-height: 1.45;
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
    color: #171b24;
    border-color: transparent;
  }
  .meter-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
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
  .meter-card.locked {
    border-style: dashed;
    opacity: 0.92;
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
</style>
