<script lang="ts">
  import { bodyZoneDef, exerciseTreeReport, stepMinutes, type ExerciseDef, type ExerciseTreeReport } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let {
    queueIds = [],
    onStartGuided,
    onQuickRun,
    onToggleQueue,
  }: {
    queueIds?: string[];
    onStartGuided: (def: ExerciseDef) => void;
    onQuickRun: (def: ExerciseDef) => void;
    onToggleQueue: (id: string) => void;
  } = $props();

  let selectedTreeId = $state<string>('tree.calisthenics');

  const data = $derived.by(() => {
    session.version;
    const g = session.game!;
    const trees = exerciseTreeReport(g, g.player.id);
    const active: ExerciseTreeReport = trees.find((t) => t.tree.id === selectedTreeId) ?? trees[0]!;
    return { trees, active };
  });

  const fmtSec = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m${s % 60 ? ` ${s % 60}s` : ''}` : `${s}s`);
</script>

<div class="tree-explorer" aria-label="Training methods and exercise progression trees">
  <!-- Clean Training Method Selector Strip -->
  <div class="method-strip" role="tablist" aria-label="Training methods">
    {#each data.trees as tr (tr.tree.id)}
      {@const isSel = data.active.tree.id === tr.tree.id}
      <button
        type="button"
        role="tab"
        aria-selected={isSel}
        class="method-pill"
        class:active={isSel}
        style:--m-accent={tr.tree.accent}
        onclick={() => (selectedTreeId = tr.tree.id)}
      >
        <span class="m-dot" aria-hidden="true"></span>
        <span>{tr.tree.shortLabel}</span>
        <small>{tr.practicedNodes}/{tr.totalNodes}</small>
      </button>
    {/each}
  </div>

  <!-- Active Method Overview Banner -->
  <div class="method-head" style:--m-accent={data.active.tree.accent}>
    <div>
      <h4>{data.active.tree.label}</h4>
      <p>{data.active.tree.subtitle}</p>
    </div>
    <div class="mh-stats">
      <span class="mh-chip">{data.active.readyNodes} ready here</span>
      {#if data.active.masteredNodes > 0}
        <span class="mh-chip good">★ {data.active.masteredNodes} mastered</span>
      {/if}
    </div>
  </div>

  <!-- Visual Foundation -> Intermediate -> Advanced Progression Tree -->
  <ol class="tier-trunk" style:--m-accent={data.active.tree.accent}>
    {#each data.active.tiers as tier, tIdx (tier.key)}
      <li class="tier-branch">
        <div class="tier-head">
          <span class="tier-num">{tIdx + 1}</span>
          <div>
            <strong>{tier.label}</strong>
            <small>{tier.tagline}</small>
          </div>
        </div>

        <ul class="node-grid">
          {#each tier.nodes as node (node.def.id)}
            {@const inQueue = queueIds.includes(node.def.id)}
            {@const mins = stepMinutes(node.def, {
              exerciseId: node.def.id,
              sets: node.def.defaultSets,
              reps: node.def.defaultReps,
              seconds: node.def.defaultSeconds,
              restSec: node.def.defaultRestSec,
            })}
            <li class="tree-node {node.status}" class:queued={inQueue}>
              <div class="tn-top">
                <strong>{node.def.label}</strong>
                <span class="st-pill {node.status}">
                  {#if node.status === 'mastered'}★ Mastered
                  {:else if node.status === 'practiced'}Practiced
                  {:else if node.status === 'ready'}Ready
                  {:else}Needs gear{/if}
                </span>
              </div>

              <div class="tn-meta">
                <span>
                  {node.def.defaultSets}×{node.def.mode === 'reps' ? `${node.def.defaultReps}` : fmtSec(node.def.defaultSeconds ?? 60)} · ~{mins}m
                </span>
                {#each node.targets.primary.slice(0, 3) as zid (zid)}
                  <span class="z-chip">{bodyZoneDef(session.game!, zid)?.shortLabel ?? zid}</span>
                {/each}
              </div>

              {#if !node.avail.canDo}
                <small class="tn-warn">{node.avail.reason}</small>
              {:else if node.overload.soreWarning}
                <small class="tn-warn">⚠ {node.overload.soreWarning}</small>
              {:else if node.pr}
                <small class="tn-hint">↗ {node.overload.suggestion}</small>
              {/if}

              <div class="tn-actions">
                <button type="button" class="tn-btn primary" disabled={!node.avail.canDo} onclick={() => onStartGuided(node.def)}>
                  Start Sets ★
                </button>
                <button type="button" class="tn-btn" disabled={!node.avail.canDo} onclick={() => onQuickRun(node.def)}>Quick</button>
                {#if node.avail.canDo}
                  <button type="button" class="tn-btn" class:queued-btn={inQueue} onclick={() => onToggleQueue(node.def.id)}>
                    {inQueue ? '✓ Queued' : '+ Queue'}
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      </li>
    {/each}
  </ol>
</div>

<style>
  .tree-explorer {
    display: grid;
    gap: 0.65rem;
  }
  .method-strip {
    display: flex;
    gap: 0.35rem;
    overflow-x: auto;
    scrollbar-width: thin;
    padding-bottom: 0.12rem;
  }
  .method-pill {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 34px;
    padding: 0.28rem 0.65rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .method-pill.active {
    border-color: var(--m-accent, var(--sodium));
    background: color-mix(in srgb, var(--m-accent, var(--sodium)) 18%, var(--raised));
  }
  .method-pill small {
    font-size: 0.68rem;
    color: var(--muted);
    font-weight: 600;
  }
  .m-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--m-accent, var(--sodium));
  }
  .method-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.55rem;
    flex-wrap: wrap;
    padding: 0.55rem 0.72rem;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--m-accent, var(--sodium)) 40%, var(--line));
    background: color-mix(in srgb, var(--m-accent, var(--sodium)) 8%, var(--raised));
  }
  .method-head h4 {
    margin: 0;
    font-size: 0.92rem;
  }
  .method-head p {
    margin: 0.14rem 0 0;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .mh-stats {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
  }
  .mh-chip {
    padding: 0.16rem 0.48rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: 0.69rem;
    font-weight: 600;
    color: var(--muted);
  }
  .mh-chip.good {
    color: var(--good, #86efac);
    border-color: color-mix(in srgb, var(--good, #4ade80) 45%, var(--line));
  }
  .tier-trunk {
    list-style: none;
    margin: 0;
    padding: 0 0 0 0.7rem;
    border-left: 2px solid color-mix(in srgb, var(--m-accent, var(--sodium)) 45%, var(--line));
    display: grid;
    gap: 0.85rem;
  }
  .tier-branch {
    position: relative;
    display: grid;
    gap: 0.45rem;
  }
  .tier-head {
    display: flex;
    align-items: center;
    gap: 0.48rem;
  }
  .tier-num {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--m-accent, var(--sodium));
    color: #151922;
    font-size: 0.72rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .tier-head strong {
    display: block;
    font-size: 0.82rem;
  }
  .tier-head small {
    display: block;
    font-size: 0.71rem;
    color: var(--muted);
  }
  .node-grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
    gap: 0.45rem;
  }
  .tree-node {
    display: grid;
    gap: 0.34rem;
    padding: 0.55rem 0.65rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .tree-node.locked {
    opacity: 0.68;
  }
  .tree-node.mastered {
    border-color: color-mix(in srgb, var(--good, #4ade80) 50%, var(--line));
  }
  .tree-node.queued {
    border-color: var(--sodium);
  }
  .tn-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.35rem;
  }
  .tn-top strong {
    font-size: 0.82rem;
    line-height: 1.25;
  }
  .st-pill {
    flex-shrink: 0;
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    font-size: 0.65rem;
    font-weight: 700;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
  }
  .st-pill.ready {
    color: var(--paper);
  }
  .st-pill.practiced {
    color: var(--sodium);
    border-color: color-mix(in srgb, var(--sodium) 45%, var(--line));
  }
  .st-pill.mastered {
    color: var(--good, #86efac);
    border-color: color-mix(in srgb, var(--good, #4ade80) 50%, var(--line));
  }
  .tn-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .z-chip {
    padding: 0.08rem 0.38rem;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--m-accent, var(--sodium)) 40%, var(--line));
    color: var(--paper);
    font-size: 0.67rem;
    font-weight: 600;
  }
  .tn-hint {
    font-size: 0.7rem;
    color: var(--good, #86efac);
    font-weight: 600;
  }
  .tn-warn {
    font-size: 0.7rem;
    color: var(--warn, #fbbf24);
  }
  .tn-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin-top: 0.1rem;
  }
  .tn-btn {
    min-height: 30px;
    padding: 0.22rem 0.54rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }
  .tn-btn.primary {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
    font-weight: 700;
  }
  .tn-btn.queued-btn {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 18%, var(--raised));
  }
  .tn-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
</style>
