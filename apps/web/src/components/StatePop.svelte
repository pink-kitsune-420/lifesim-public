<script lang="ts">
  import { fmtDuration, type ActionOption } from '@lifesim/engine';
  import { needRemedies } from '@lifesim/bundled';
  import { conditionEffects } from '../lib/character-effects';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';

  let { id }: { id: string } = $props();

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const def = g.content.conditions.get(id);
    const until = me.conditions[id] ?? 0;
    const left = Math.max(0, until - g.world.time);
    const effects = def ? conditionEffects(g.content, def) : [];

    // Surface 1-click contextual remedies declaratively from remedyTags (mod-agnostic).
    const seen = new Set<string>();
    const fixes: { option: ActionOption; label: string; note: string }[] = [];
    const options = g.options().filter((o) => o.listed && o.enabled);

    for (const tag of def?.remedyTags ?? []) {
      if (tag.startsWith('need.')) {
        for (const f of needRemedies(g, tag)) {
          if (seen.has(f.leaf.option.key)) continue;
          seen.add(f.leaf.option.key);
          fixes.push({ option: f.leaf.option, label: f.leaf.label, note: f.leaf.note ?? '' });
          if (fixes.length >= 4) break;
        }
      } else {
        const needle = tag.toLowerCase();
        for (const o of options) {
          if (seen.has(o.key)) continue;
          if (o.actionId.toLowerCase().includes(needle) || o.label.toLowerCase().includes(needle)) {
            seen.add(o.key);
            fixes.push({ option: o, label: o.label, note: o.note ?? '' });
            if (fixes.length >= 4) break;
          }
        }
      }
      if (fixes.length >= 4) break;
    }

    return {
      title: def?.label ?? id,
      tone: def?.tone ?? 'neutral',
      sub: left > 0 ? `${fmtDuration(left)} remaining` : 'No longer active',
      description: def?.description ?? '',
      remedyHint: def?.remedyHint ?? '',
      effects,
      fixes,
      canClear: !!me.flags.sandbox || session.debugMode,
      active: left > 0,
    };
  });

  function clearInSandbox() {
    session.mutate((g) => g.removeCondition(g.player.id, id));
    ui.close();
  }
</script>

<Pop title={v.title} sub={v.sub}>
  {#if v.description}<p class="desc">{v.description}</p>{/if}

  {#if v.effects.length}
    <div class="section">
      <h4>Active effects</h4>
      <ul class="effects">
        {#each v.effects as ef (ef.text)}
          <li class={ef.tone}>{ef.text}</li>
        {/each}
      </ul>
    </div>
  {/if}

  {#if v.remedyHint}
    <p class="hint">{v.remedyHint}</p>
  {/if}

  {#if v.fixes.length}
    <div class="section">
      <h4>Do something about it now</h4>
      <ul class="rows">
        {#each v.fixes as f (f.option.key)}
          <li><OptionRow option={f.option} label={f.label} note={f.note} /></li>
        {/each}
      </ul>
    </div>
  {/if}

  <div class="foot">
    {#if v.canClear && v.active}
      <button type="button" class="clear-btn" onclick={clearInSandbox}>Clear state</button>
    {/if}
    <button type="button" class="all" onclick={(e) => ui.open('act', e.currentTarget)}>
      Everything you can do <span aria-hidden="true">›</span>
    </button>
  </div>
</Pop>

<style>
  .desc {
    margin: 0 0 0.65rem;
    font-size: var(--t-sm);
    color: var(--paper);
    line-height: 1.45;
  }
  .section {
    margin-bottom: 0.7rem;
  }
  h4 {
    margin: 0 0 0.35rem;
    font-size: var(--t-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }
  .effects {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .effects li {
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    font-size: var(--t-xs);
    font-weight: 600;
    background: var(--sunken);
    border: 1px solid var(--line);
    color: var(--paper);
  }
  .effects li.good {
    color: var(--good);
  }
  .effects li.bad {
    color: var(--bad);
  }
  .hint {
    margin: 0 0 0.75rem;
    font-size: var(--t-xs);
    color: var(--muted);
    line-height: 1.4;
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  .foot {
    display: grid;
    gap: 0.45rem;
  }
  .clear-btn,
  .all {
    width: 100%;
    min-height: 2.6rem;
    text-align: left;
    font-weight: 700;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 0.45rem 0.85rem;
    cursor: pointer;
  }
  .clear-btn {
    color: var(--sodium);
  }
  .clear-btn:hover,
  .all:hover {
    border-color: var(--sodium);
  }
</style>
