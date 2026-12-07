<script lang="ts">
  import { dayOf, fmtClock, SLOTS, WEEKDAYS } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';
  import SlotPanel from './SlotPanel.svelte';

  // A mod's diary (T-1104), if one is on; otherwise the memories, day by day.
  let query = $state('');
  const diary = $derived.by(() => {
    session.version;
    const g = session.game!;
    return g.panels(SLOTS.journal, { viewer: g.world.playerId, query });
  });

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const mine = g.memoriesOf(g.player.id).slice().reverse();
    const days: { day: number; items: { t: number; text: string; salience: number }[] }[] = [];
    for (const m of mine) {
      const d = dayOf(m.t);
      const day = query.trim().match(/^(?:day\s*)?(\d+)$/i);
      if (day ? Number(day[1]) !== d + 1 : !m.text.toLowerCase().includes(query.trim().toLowerCase())) continue;
      if (days.at(-1)?.day !== d) days.push({ day: d, items: [] });
      days.at(-1)!.items.push({ t: m.t, text: m.text, salience: m.salience });
    }
    return days;
  });
</script>

<div class="journal scroll">
  <p class="intro">What you'll remember. The people you meet keep their own memories of you.</p>
  <label>Find a day or person <input type="search" bind:value={query} placeholder="Day 3 or a name" /></label>
  {#if query && !diary.length && !v.length}<p>No matching memories.</p>{/if}
  {#each diary as p (p.id)}
    <div class="diary"><SlotPanel panel={p} heading="h2" /></div>
  {/each}
  {#each diary.length ? [] : v as d (d.day)}
    <section>
      <h2>{WEEKDAYS[d.day % 7]}, day {d.day + 1}</h2>
      <ul>
        {#each d.items as m (m.t + m.text)}
          <li class:big={m.salience >= 6}><time>{fmtClock(m.t)}</time>{m.text}</li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .journal {
    flex: 1;
    min-height: 0;
    padding: 1.25rem 1.5rem 2rem;
  }
  .diary {
    max-width: 40rem;
    font-family: var(--story);
    line-height: 1.6;
  }
  .intro {
    color: var(--muted);
    font-size: var(--t-sm);
    margin: 0 0 1.25rem;
  }
  section {
    margin-bottom: 1.5rem;
    max-width: 40rem;
  }
  h2 {
    font-size: var(--t-sm);
    color: var(--faint);
    margin-bottom: 0.5rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    font-family: var(--story);
    line-height: 1.6;
    margin-bottom: 0.4rem;
    display: grid;
    grid-template-columns: 3.25rem 1fr;
  }
  li.big {
    font-weight: 600;
  }
  time {
    font-family: var(--ui);
    font-size: var(--t-xs);
    color: var(--faint);
    padding-top: 0.25rem;
    font-variant-numeric: tabular-nums;
  }
</style>
