<script lang="ts">
  import { fmtHours } from '@lifesim/engine';
  import type { ActionView } from '../lib/shortcuts';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { arranger } from '../lib/world/room-arrange.svelte';
  import OptionRow from './OptionRow.svelte';
  import Pop from './Pop.svelte';

  let { view }: { view: ActionView } = $props();

  /** Why this room can't be arranged, or null. */
  const no = $derived.by(() => {
    session.version;
    return arranger.ready ? arranger.whyNot() : null;
  });
  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const place = g.place(g.player.location);
    const people = g.presentAt(place.id, g.player.id).length;
    const district = g.world.districts[place.district]?.name ?? '';
    const hours = place.hours ? (g.isOpen(place) ? `open ${fmtHours(place.hours)}` : `closed now (${fmtHours(place.hours)})`) : '';
    return {
      name: place.name,
      sub: [district, hours, people ? `${people} ${people === 1 ? 'person' : 'people'} here` : 'nobody else here'].filter(Boolean).join(' · '),
      description: place.description,
      here: view.directNow.filter((o) => o.category !== 'Time').slice(0, 4),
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
  {#if arranger.ready}
    <button
      class="all"
      data-testid="place-arrange"
      disabled={no !== null}
      onclick={() => {
        arranger.start();
        ui.close();
      }}
    >
      Arrange this room{#if no}<small>{no}</small>{/if}
    </button>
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
  .all + .all {
    margin-top: 0.4rem;
  }
  .all small {
    display: block;
    font-weight: 400;
    color: var(--muted);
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
