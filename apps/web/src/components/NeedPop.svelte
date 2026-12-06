<script lang="ts">
  import { buildTree, searchTree, trendOf } from '@lifesim/engine';
  import { MENU_ORDER } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';

  // A need chip clicked (M14): how it is going, and ways to fix it here and now.
  let { id }: { id: string } = $props();

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const def = g.content.stats.get(id);
    const value = g.stat(g.player.id, id);
    const trend = trendOf(session.needSamples[id] ?? [], { t: g.world.time, v: value });
    const word = def?.describe?.(value) ?? '';
    // What answers to the need's words ("food", "hungry": eat, cook...), here first; a trip only when nothing here does.
    const found = searchTree(g, buildTree(g, g.options(), MENU_ORDER), `${def?.label ?? ''} ${word}`).filter((f) => f.leaf.option.enabled);
    const here = found.filter((f) => f.trail[0] !== 'Go');
    const fixes = (here.length ? here : found.filter((f) => f.trail.length === 2)).slice(0, 4).map((f) => f.leaf);
    return {
      title: `${def?.label ?? id}: ${word}`,
      sub: `${trend === 'down' ? 'Getting worse.' : trend === 'up' ? 'Getting better.' : ''} Ways to fix it:`.trim(),
      fixes,
    };
  });
</script>

<Pop title={v.title} sub={v.sub}>
  {#if v.fixes.length}
    <ul class="rows">
      {#each v.fixes as l (l.option.key)}<li><OptionRow option={l.option} label={l.label} note={l.note ?? ''} /></li>{/each}
    </ul>
  {:else}
    <p class="none">Nothing here helps with that. Somewhere else might.</p>
  {/if}
  <button class="all" onclick={(e) => ui.open('act', e.currentTarget)}>Everything you can do <span aria-hidden="true">›</span></button>
</Pop>

<style>
  .rows {
    list-style: none;
    margin: 0 0 0.5rem;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .none {
    color: var(--muted);
    margin: 0 0 0.75rem;
  }
  .all {
    width: 100%;
    min-height: 2.75rem;
    text-align: left;
    font-weight: 700;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
  }
</style>
