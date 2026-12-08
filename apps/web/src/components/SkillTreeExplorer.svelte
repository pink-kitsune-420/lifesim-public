<script lang="ts">
  import { practiceSkillNode, skillTreeReport, type SkillTreeReport } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';

  let { domain = undefined }: { domain?: string } = $props();

  let selectedId = $state<string>('');
  let note = $state('');

  const data = $derived.by(() => {
    session.version;
    const g = session.game!;
    const trees = skillTreeReport(g, g.player.id, domain);
    const active: SkillTreeReport | null = trees.find((t) => t.tree.id === selectedId) ?? trees[0] ?? null;
    return { trees, active };
  });

  function doPractice(treeId: string, nodeId: string) {
    session.mutate((g) => {
      const r = practiceSkillNode(g, g.player.id, treeId, nodeId);
      note = r.message;
    });
  }
</script>

{#if data.active}
  <div class="skill-explorer" aria-label="Universal skill mastery trees">
    {#if data.trees.length > 1}
      <div class="sk-strip" role="tablist" aria-label="Skill domains">
        {#each data.trees as tr (tr.tree.id)}
          {@const isSel = data.active.tree.id === tr.tree.id}
          <button
            type="button"
            role="tab"
            aria-selected={isSel}
            class="sk-pill"
            class:active={isSel}
            style:--sk-accent={tr.tree.accent}
            onclick={() => (selectedId = tr.tree.id)}
          >
            <span class="sk-dot" aria-hidden="true"></span>
            <span>{tr.tree.shortLabel}</span>
            <small>{tr.practicedNodes}/{tr.totalNodes}</small>
          </button>
        {/each}
      </div>
    {/if}

    {#if note}
      <p class="sk-note" role="status">{note}</p>
    {/if}

    <div class="sk-head" style:--sk-accent={data.active.tree.accent}>
      <div>
        <h4>{data.active.tree.label} · Lv.{data.active.skillLevelValue}</h4>
        <p>{data.active.tree.subtitle}</p>
      </div>
      <div class="sk-stats">
        <span class="sk-chip">{data.active.practicedNodes}/{data.active.totalNodes} practiced</span>
        {#if data.active.masteredNodes > 0}
          <span class="sk-chip good">★ {data.active.masteredNodes} mastered</span>
        {/if}
      </div>
    </div>

    <ol class="sk-trunk" style:--sk-accent={data.active.tree.accent}>
      {#each data.active.tiers as tier, tIdx (tier.key)}
        <li class="sk-branch">
          <div class="sk-tier-head">
            <span class="sk-num">{tIdx + 1}</span>
            <div>
              <strong>{tier.label}</strong>
              <small>{tier.tagline}</small>
            </div>
          </div>

          <ul class="sk-nodes">
            {#each tier.nodes as node (node.def.id)}
              <li class="sk-node {node.status}">
                <div class="sn-top">
                  <strong>{node.def.label}</strong>
                  <span class="st-pill {node.status}">
                    {#if node.status === 'mastered'}★ Mastered
                    {:else if node.status === 'practiced'}{node.count}/{node.masteryTarget}
                    {:else if node.status === 'ready'}Ready
                    {:else}Locked{/if}
                  </span>
                </div>
                <p class="sn-desc">{node.def.summary}</p>
                <small class="sn-perk">{node.def.perkNote}</small>
                {#if !node.canPractice && node.reason}
                  <small class="sn-warn">{node.reason}</small>
                {/if}
                <div class="sn-actions">
                  <button
                    type="button"
                    class="sn-btn primary"
                    disabled={!node.canPractice}
                    onclick={() => doPractice(data.active!.tree.id, node.def.id)}
                  >
                    Practice ({node.def.minutes}m)
                  </button>
                  {#if node.def.minigameHook === 'kitchen'}
                    <button type="button" class="sn-btn" onclick={() => ui.open('kitchen')}>Open Kitchen…</button>
                  {:else if node.def.minigameHook === 'train'}
                    <button type="button" class="sn-btn" onclick={() => ui.open('train')}>Open Training…</button>
                  {/if}
                </div>
              </li>
            {/each}
          </ul>
        </li>
      {/each}
    </ol>
  </div>
{/if}

<style>
  .skill-explorer {
    display: grid;
    gap: 0.65rem;
  }
  .sk-strip {
    display: flex;
    gap: 0.35rem;
    overflow-x: auto;
    scrollbar-width: thin;
    padding-bottom: 0.1rem;
  }
  .sk-pill {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    min-height: 32px;
    padding: 0.25rem 0.62rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .sk-pill.active {
    border-color: var(--sk-accent, var(--sodium));
    background: color-mix(in srgb, var(--sk-accent, var(--sodium)) 18%, var(--raised));
  }
  .sk-pill small {
    font-size: 0.68rem;
    color: var(--muted);
  }
  .sk-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--sk-accent, var(--sodium));
  }
  .sk-note {
    margin: 0;
    padding: 0.38rem 0.58rem;
    border-radius: 8px;
    border-left: 3px solid var(--sodium);
    background: var(--sunken);
    font-size: 0.74rem;
  }
  .sk-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.52rem 0.68rem;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, var(--sk-accent, var(--sodium)) 40%, var(--line));
    background: color-mix(in srgb, var(--sk-accent, var(--sodium)) 8%, var(--raised));
  }
  .sk-head h4 {
    margin: 0;
    font-size: 0.9rem;
  }
  .sk-head p {
    margin: 0.14rem 0 0;
    font-size: 0.74rem;
    color: var(--muted);
  }
  .sk-stats {
    display: flex;
    gap: 0.28rem;
  }
  .sk-chip {
    padding: 0.16rem 0.48rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: 0.69rem;
    font-weight: 600;
    color: var(--muted);
  }
  .sk-chip.good {
    color: var(--good, #86efac);
  }
  .sk-trunk {
    list-style: none;
    margin: 0;
    padding: 0 0 0 0.7rem;
    border-left: 2px solid color-mix(in srgb, var(--sk-accent, var(--sodium)) 45%, var(--line));
    display: grid;
    gap: 0.8rem;
  }
  .sk-branch {
    display: grid;
    gap: 0.42rem;
  }
  .sk-tier-head {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .sk-num {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--sk-accent, var(--sodium));
    color: #151922;
    font-size: 0.72rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .sk-tier-head strong {
    display: block;
    font-size: 0.82rem;
  }
  .sk-tier-head small {
    display: block;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .sk-nodes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 0.45rem;
  }
  .sk-node {
    display: grid;
    gap: 0.3rem;
    padding: 0.55rem 0.65rem;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--raised);
  }
  .sk-node.locked {
    opacity: 0.68;
  }
  .sk-node.mastered {
    border-color: color-mix(in srgb, var(--good, #4ade80) 50%, var(--line));
  }
  .sn-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.35rem;
  }
  .sn-top strong {
    font-size: 0.82rem;
  }
  .st-pill {
    padding: 0.1rem 0.42rem;
    border-radius: 999px;
    font-size: 0.66rem;
    font-weight: 700;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--muted);
  }
  .st-pill.practiced {
    color: var(--sodium);
  }
  .st-pill.mastered {
    color: var(--good, #86efac);
  }
  .sn-desc {
    margin: 0;
    font-size: 0.73rem;
    color: var(--muted);
    line-height: 1.35;
  }
  .sn-perk {
    font-size: 0.7rem;
    color: var(--paper);
  }
  .sn-warn {
    font-size: 0.7rem;
    color: var(--warn, #fbbf24);
  }
  .sn-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
    margin-top: 0.1rem;
  }
  .sn-btn {
    min-height: 30px;
    padding: 0.22rem 0.56rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }
  .sn-btn.primary {
    background: var(--sodium);
    color: #171b24;
    border-color: transparent;
    font-weight: 700;
  }
  .sn-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
</style>
