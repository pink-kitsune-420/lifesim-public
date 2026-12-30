<script lang="ts">
  import {
    dispatchPlantFreight,
    dispatchesOf,
    economyRealismOf,
    installWorkstation,
    logisticsForWorld,
    workshopPlantOf,
    plantUtilityStatus,
    processesOf,
    queuePlantProcess,
    tickPlantProduction,
    workstationOf,
    workstationsOf,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let selectedWs = $state('ws.smelter');
  let selectedProc = $state<Record<string, string>>({});
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');

  const view = $derived.by(() => {
    session.version;
    const g = session.game!;
    const placeId = g.player.location;
    const place = g.world.places[placeId];
    const plantId = `plant:${placeId}`;
    const plant = workshopPlantOf(g.world, plantId);
    const realism = economyRealismOf(g);
    const logistics = logisticsForWorld(g.world, place?.district);
    const availWs = workstationsOf(g);
    const utils = plant ? plantUtilityStatus(g, plant) : null;
    const allProcs = processesOf(g, { includeShims: false });
    const pendingFreight = dispatchesOf(g.world).filter((d) => d.fromPlantId === plantId && !d.delivered);
    return {
      placeId,
      placeName: place?.name ?? placeId,
      plantId,
      plant,
      realism,
      logistics,
      availWs,
      utils,
      allProcs,
      pendingFreight,
    };
  });

  function say(msg: string, tone: 'ok' | 'err' = 'ok') {
    notice = msg;
    noticeTone = tone;
  }

  function installStation() {
    session.mutate((g) => {
      const seedStock: Record<string, number> =
        selectedWs === 'ws.smelter'
          ? { 'raw-ore': 4, 'coal-seam': 4, 'iron-ingot': 4 }
          : selectedWs === 'ws.kiln'
            ? { clay: 6, 'terrain.sand': 4 }
            : { 'scrap-metal': 6, 'salvage.wood': 4 };
      const res = installWorkstation(g, {
        plantId: view.plantId,
        placeId: view.placeId,
        name: `${view.placeName} Workshop`,
        defId: selectedWs,
        ownerId: g.player.id,
        seedStock,
      });
      if (res.ok) say(`Installed ${workstationOf(g, selectedWs)?.label ?? selectedWs}.`);
      else say(res.reason ?? 'Could not install workstation.', 'err');
    });
  }

  function queueAndRun(stationUid: string, defaultProcId: string) {
    const procId = selectedProc[stationUid] || defaultProcId;
    if (!procId) return;
    session.mutate((g) => {
      const q = queuePlantProcess(g, view.plantId, stationUid, procId, 1);
      if (!q.ok) {
        say(q.reason ?? 'Could not queue process.', 'err');
        return;
      }
      const tick = tickPlantProduction(g, view.plantId, 60);
      if (tick.haltedByUtility) {
        say(tick.haltedByUtility, 'err');
        return;
      }
      const out = Object.entries(tick.produced)
        .map(([id, n]) => `${n}× ${g.content.items.get(id)?.label ?? id}`)
        .join(', ');
      say(tick.batchesCompleted > 0 ? `Produced ${out || 'batch output'}.` : 'Queued batch (needs more time or inputs).');
    });
  }

  function sendFreight() {
    const stock = view.plant?.stock ?? {};
    const first = Object.entries(stock).find(([, n]) => n > 0);
    if (!first) return say('No stock available to dispatch.', 'err');
    session.mutate((g) => {
      const res = dispatchPlantFreight(g, {
        fromPlantId: view.plantId,
        toPlaceId: view.placeId,
        itemId: first[0],
        qty: Math.min(2, first[1]),
        actorId: g.player.id,
      });
      if (res.ok && res.dispatch) {
        const label = g.content.items.get(first[0])?.label ?? first[0];
        say(`Dispatched ${res.dispatch.qty}× ${label} via ${view.logistics.label}.`);
      } else {
        say(res.reason ?? 'Could not dispatch freight.', 'err');
      }
    });
  }
</script>

<div class="wp-card" data-testid="workshop-plant-panel">
  <div class="wp-head">
    <div>
      <strong>Modular Workshops &amp; Supply Graph</strong>
      <small>{view.placeName}</small>
    </div>
    <div class="wp-badges">
      <span class="wp-badge realism">{view.realism.toUpperCase()}</span>
      <span class="wp-badge">{view.logistics.label}</span>
    </div>
  </div>

  {#if view.utils}
    <div class="wp-utils" aria-label="Facility utilities">
      <span class:ok={view.utils.power} class:bad={!view.utils.power}>Power: {view.utils.power ? 'On' : 'Out'}</span>
      <span class:ok={view.utils.water} class:bad={!view.utils.water}>Water: {view.utils.water ? 'On' : 'Dry'}</span>
      <span class:ok={view.utils.fuel} class:bad={!view.utils.fuel}>Fuel: {view.utils.fuel ? 'Ready' : 'Out'}</span>
      <span class:ok={view.utils.vent} class:bad={!view.utils.vent}>Vent: {view.utils.vent ? 'Fitted' : 'None'}</span>
    </div>
  {/if}

  <div class="wp-install">
    <select bind:value={selectedWs} aria-label="Choose workstation">
      {#each view.availWs as ws (ws.id)}
        <option value={ws.id}>{ws.label}</option>
      {/each}
    </select>
    <button type="button" data-testid="plant-install-btn" onclick={installStation}>Install Station</button>
    {#if view.plant && Object.values(view.plant.stock).some((n) => n > 0)}
      <button type="button" data-testid="plant-freight-btn" onclick={sendFreight}>Dispatch Freight</button>
    {/if}
  </div>

  {#if view.plant && view.plant.stations.length > 0}
    <div class="wp-stations">
      {#each view.plant.stations as st (st.uid)}
        {@const def = session.game ? workstationOf(session.game, st.defId) : undefined}
        {@const compat = view.allProcs.filter((p) => !p.workstationTag || def?.tags.includes(p.workstationTag))}
        {@const activeProc = selectedProc[st.uid] ?? compat[0]?.id ?? ''}
        <div class="wp-st-row">
          <div>
            <strong>{def?.label ?? st.defId}</strong>
            <small>Queue: {st.queue.length}/{def?.queueCapacity ?? 4}</small>
          </div>
          <select
            aria-label="Process for {def?.label ?? st.defId}"
            value={activeProc}
            onchange={(e) => (selectedProc = { ...selectedProc, [st.uid]: e.currentTarget.value })}
          >
            {#each compat as p (p.id)}
              <option value={p.id}>{p.label}</option>
            {/each}
          </select>
          <button type="button" data-testid="plant-run-btn" onclick={() => queueAndRun(st.uid, compat[0]?.id ?? '')}>Run Batch</button>
        </div>
      {/each}
    </div>

    <div class="wp-stock">
      {#each Object.entries(view.plant.stock).filter(([, n]) => n > 0) as [id, n] (id)}
        <span class="wp-pill">{session.game?.content.items.get(id)?.label ?? id}: {n}</span>
      {/each}
    </div>
  {:else}
    <p class="wp-empty">No workstations installed here yet. Install a smelter, kiln, lathe, or bench to run supply-chain processes.</p>
  {/if}

  {#if view.pendingFreight.length > 0}
    <p class="wp-note ok">In transit: {view.pendingFreight.length} freight run(s) via {view.logistics.label}.</p>
  {/if}
  {#if notice}<p class="wp-note {noticeTone}" role="status">{notice}</p>{/if}
</div>

<style>
  .wp-card {
    display: grid;
    gap: 0.65rem;
    padding: 0.85rem;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.14));
    border-radius: 10px;
    background: var(--card, rgba(255, 255, 255, 0.04));
    min-width: 0;
  }
  .wp-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .wp-head small,
  .wp-st-row small {
    display: block;
    color: var(--muted, #9aa4b2);
  }
  .wp-badges,
  .wp-utils,
  .wp-stock {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .wp-badge,
  .wp-pill,
  .wp-utils span {
    font-size: 0.75rem;
    padding: 0.18rem 0.48rem;
    border-radius: 999px;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.18));
    background: rgba(255, 255, 255, 0.06);
  }
  .wp-badge.realism {
    font-weight: 700;
    color: #fbbf24;
    border-color: rgba(251, 191, 36, 0.4);
  }
  .wp-utils span.ok {
    color: #86efac;
    border-color: rgba(134, 239, 172, 0.4);
  }
  .wp-utils span.bad {
    color: #fca5a5;
    border-color: rgba(252, 165, 165, 0.4);
  }
  .wp-install,
  .wp-st-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .wp-install select,
  .wp-st-row select {
    flex: 1 1 160px;
    min-width: 0;
  }
  .wp-stations {
    display: grid;
    gap: 0.45rem;
  }
  .wp-st-row {
    padding: 0.5rem;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.16);
  }
  .wp-empty {
    margin: 0;
    font-size: 0.85rem;
    color: var(--muted, #9aa4b2);
  }
  .wp-note {
    margin: 0;
    font-size: 0.84rem;
  }
  .wp-note.ok {
    color: #86efac;
  }
  .wp-note.err {
    color: #fca5a5;
  }
</style>
