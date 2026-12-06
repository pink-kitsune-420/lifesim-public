<script lang="ts">
  import { buildMenu, fmtHours } from '@lifesim/engine';
  import { MENU_ORDER } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';

  // The place name clicked (M14): what this place is, and the first things you can do here.
  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const place = g.place(g.player.location);
    const menu = buildMenu(
      g.options().filter((o) => o.listed && o.category !== 'Time'),
      MENU_ORDER,
    );
    const priority = (id: string) => (['core-life.cook', 'core-life.study', 'core-life.buy'].includes(id) ? 0 : 1);
    const here = [...menu.now, ...menu.more.flatMap(([, os]) => os)]
      .filter((o) => o.category !== 'Time' && (o.urgency ?? 0) >= 0)
      .sort((a, b) => priority(a.actionId) - priority(b.actionId))
      .slice(0, 4);
    const people = g.presentAt(place.id, g.player.id).length;
    const district = g.world.districts[place.district]?.name ?? '';
    const hours = place.hours ? (g.isOpen(place) ? `open ${fmtHours(place.hours)}` : `closed now (${fmtHours(place.hours)})`) : '';
    return {
      name: place.name,
      sub: [district, hours, people ? `${people} ${people === 1 ? 'person' : 'people'} here` : 'nobody else here'].filter(Boolean).join(' · '),
      description: place.description,
      here,
    };
  });
</script>

<Pop title={v.name} sub={v.sub}>
  {#if v.description}<p class="desc">{v.description}</p>{/if}
  {#if v.here.length}
    <p class="head">Here you can</p>
    <ul class="rows">
      {#each v.here as o (o.key)}<li><OptionRow option={o} /></li>{/each}
    </ul>
  {/if}
  <button class="all" onclick={(e) => ui.open('act', e.currentTarget)}>Everything here <span aria-hidden="true">›</span></button>
</Pop>

<style>
  .desc {
    margin: 0 0 0.9rem;
    font-family: var(--story);
    line-height: 1.55;
  }
  .head {
    margin: 0 0 0.4rem;
    font-size: var(--t-xs);
    font-weight: 700;
    color: var(--muted);
  }
  .rows {
    list-style: none;
    margin: 0 0 0.5rem;
    padding: 0;
    display: grid;
    gap: 0.4rem;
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
