<script lang="ts">
  import { fmtDuration, SLOTS, trendOf } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import SlotPanel from './SlotPanel.svelte';

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const stats = g.content.stats.all();
    const needs = stats
      .filter((s) => s.kind === 'need' && !s.hidden)
      .map((s) => {
        const value = Math.round(g.stat(me.id, s.id));
        // Higher is better for a need: going down is getting worse.
        const trend = trendOf(session.needSamples[s.id] ?? [], { t: g.world.time, v: g.stat(me.id, s.id) });
        return {
          id: s.id,
          label: s.label,
          value,
          word: s.describe?.(value) ?? '',
          trend: trend === 'down' ? 'getting worse' : trend === 'up' ? 'getting better' : '',
        };
      });
    const skills = stats
      .filter((s) => s.kind === 'skill' && !s.hidden)
      .map((s) => ({ label: s.label, value: g.stat(me.id, s.id) }))
      .filter((s) => s.value > 0)
      .sort((a, b) => b.value - a.value);
    const conditions = Object.entries(me.conditions)
      .filter(([, until]) => until > g.world.time)
      .map(([id, until]) => ({ def: g.content.conditions.get(id), left: until - g.world.time, id }));
    const items = Object.entries(me.inventory).map(([id, n]) => ({ label: g.content.items.get(id)?.label ?? id, n }));
    // Derived stats with a word for their value (mood: "good").
    const moods = g.content.derived
      .all()
      .filter((d) => d.describe)
      .map((d) => {
        const value = g.derived(me.id, d.id);
        return { id: d.id, label: d.label, value, word: d.describe!(value) };
      });
    const panels = g.panels(SLOTS.you, { viewer: me.id });
    return { name: me.name, needs, skills, conditions, items, moods, panels };
  });

  const level = (n: number) => (n < 15 ? 'crit' : n < 35 ? 'low' : 'ok');
</script>

<h2 class="name">{v.name}</h2>
{#each v.moods as m (m.id)}
  <p class="mood">
    {m.label === 'Mood' ? 'Feeling' : m.label}
    <strong>{m.word}</strong>
    {#if session.showNumbers}<span class="num">({Math.round(m.value)})</span>{/if}
  </p>
{/each}

<section aria-label="Needs">
  <ul class="needs">
    {#each v.needs as n (n.id)}
      <li class={level(n.value)}>
        <span class="label">{n.label}</span>
        <span class="bar" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow={n.value} aria-label={n.label}>
          <span style:width="{n.value}%"></span>
        </span>
        {#if session.showNumbers}<span class="num">{n.value}</span>{/if}
        {#if n.word}<span class="word">
            {n.word}{#if n.trend}<span class="trend {n.trend === 'getting worse' ? 'worse' : 'better'}">, {n.trend}</span>{/if}
          </span>{/if}
      </li>
    {/each}
  </ul>
</section>

{#if v.conditions.length}
  <section>
    <h3 class="col-heading">Right now</h3>
    <ul class="tags">
      {#each v.conditions as c (c.id)}
        <li class={c.def?.tone ?? 'neutral'} title={c.def?.description}>{c.def?.label ?? c.id} <span>{fmtDuration(c.left)}</span></li>
      {/each}
    </ul>
  </section>
{/if}

{#each v.panels as p (p.id)}
  <SlotPanel panel={p} />
{/each}

{#if v.items.length}
  <section>
    <h3 class="col-heading">You have</h3>
    <ul class="plain">
      {#each v.items as it (it.label)}<li>{it.label} <span class="muted">×{it.n}</span></li>{/each}
    </ul>
  </section>
{/if}

{#if v.skills.length}
  <section>
    <h3 class="col-heading">Skills</h3>
    <ul class="plain skills">
      {#each v.skills as s (s.label)}
        <li><span>{s.label}</span> <span class="lvl" title="{Math.round(s.value)} / 100">level {Math.floor(s.value / 10)}</span></li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .word {
    grid-column: 2 / -1;
    font-size: var(--t-xs);
    color: var(--muted);
    margin-top: -0.15rem;
  }
  .trend.worse {
    color: var(--warn);
  }
  .name {
    font-size: var(--t-xl);
  }
  .mood {
    margin: 0.1rem 0 1.1rem;
    color: var(--muted);
  }
  .mood strong {
    color: var(--paper);
  }
  section {
    margin-bottom: 1.4rem;
  }
  .needs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
  }
  .needs li {
    display: grid;
    grid-template-columns: 4.6rem 1fr 2rem;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--t-sm);
  }
  .bar {
    height: 0.5rem;
    background: var(--line);
    border-radius: 99px;
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--good);
    border-radius: 99px;
    transition: width 0.4s ease;
  }
  .low .bar span {
    background: var(--warn);
  }
  .crit .bar span {
    background: var(--bad);
  }
  .crit .label {
    color: var(--bad);
  }
  .num {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .tags {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .tags li {
    font-size: var(--t-xs);
    padding: 0.2rem 0.55rem;
    border-radius: 99px;
    border: 1px solid var(--line);
  }
  .tags li span {
    color: var(--muted);
  }
  .tags .good {
    border-color: color-mix(in srgb, var(--good) 50%, transparent);
  }
  .tags .bad {
    border-color: color-mix(in srgb, var(--bad) 50%, transparent);
  }
  .muted {
    color: var(--muted);
  }
  .plain {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--t-sm);
    display: grid;
    gap: 0.2rem;
  }
  .skills li {
    display: flex;
    justify-content: space-between;
  }
  .lvl {
    color: var(--muted);
  }
</style>
