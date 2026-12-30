<script lang="ts">
  import {
    combinedCargoCapacity,
    deckVehiclesOf,
    hitchDeckTrailer,
    hitchedTrailerOf,
    operateDeckMachine,
    structuresOf,
    unhitchDeckTrailer,
    worldPositionOf,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';

  let selectedMachine = $state('deck.digger');
  let notice = $state('');
  let noticeTone = $state<'ok' | 'err'>('ok');

  const view = $derived.by(() => {
    session.version;
    const g = session.game!;
    const placeId = g.player.location;
    const districtId = g.world.places[placeId]?.district;
    const fleet = deckVehiclesOf(g, { includeShims: false });
    const tractorUid = `fleet:${selectedMachine}`;
    const hitched = hitchedTrailerOf(g.world, tractorUid);
    const active = fleet.find((f) => f.id === selectedMachine) ?? fleet[0];
    const cap = combinedCargoCapacity(g, active?.id ?? selectedMachine, hitched ? 'deck.cargo-trailer' : undefined);
    const structures = structuresOf(g, { districtId }).slice(0, 6);
    const wp = worldPositionOf(g.world);
    return { fleet, active, tractorUid, hitched, cap, structures, districtId, wp };
  });

  function say(msg: string, tone: 'ok' | 'err' = 'ok') {
    notice = msg;
    noticeTone = tone;
  }

  function toggleHitch() {
    session.mutate((g) => {
      if (view.hitched) {
        unhitchDeckTrailer(g, view.tractorUid);
        say(`Unhitched cargo trailer from ${view.active?.label ?? selectedMachine}.`);
      } else {
        hitchDeckTrailer(g, view.tractorUid, 'deck.cargo-trailer');
        say(`Hitched Cargo Trailer to ${view.active?.label ?? selectedMachine}.`);
      }
    });
  }

  function operate() {
    const x = view.wp ? view.wp.x + 2.5 : 269;
    const z = view.wp ? view.wp.z + 2.5 : 88;
    const plantId = `plant:${session.game!.player.location}`;
    session.mutate((g) => {
      const res = operateDeckMachine(g, {
        specId: view.active?.id ?? selectedMachine,
        actorId: g.player.id,
        x,
        z,
        plantId,
      });
      say(res.notice, res.ok ? 'ok' : 'err');
    });
  }
</script>

<div class="sf-card" data-testid="structures-fleet-panel">
  <div class="sf-head">
    <div>
      <strong>Working Fleet &amp; Deck Machines</strong>
      <small>Shared Deck specs across cargo, excavation, lifting, and towing</small>
    </div>
    <span class="sf-cap">Capacity: {view.cap.slots} slots · {view.cap.maxKg} kg</span>
  </div>

  <div class="sf-controls">
    <select bind:value={selectedMachine} aria-label="Choose working machine">
      {#each view.fleet as m (m.id)}
        <option value={m.id}>{m.label} ({m.domain})</option>
      {/each}
    </select>
    <button type="button" data-testid="deck-hitch-btn" onclick={toggleHitch}>
      {view.hitched ? 'Unhitch Trailer' : 'Hitch Trailer'}
    </button>
    <button type="button" data-testid="machine-operate-btn" onclick={operate}>Operate Machine</button>
  </div>

  {#if view.active}
    <div class="sf-pills">
      {#each view.active.attachments as att (att)}
        <span class="sf-pill">{att}</span>
      {/each}
      <span class="sf-pill muted">{view.active.footprint.w}×{view.active.footprint.d} m · {view.active.speedKmh} km/h</span>
      {#if view.hitched}<span class="sf-pill ok">Trailer hitched</span>{/if}
    </div>
  {/if}

  {#if notice}<p class="sf-note {noticeTone}" role="status">{notice}</p>{/if}

  <div class="sf-divider"></div>

  <div class="sf-head">
    <div>
      <strong>District Structures Overview</strong>
      <small>Unified integrity &amp; utilities across town places, player houses, and plants</small>
    </div>
  </div>

  <div class="sf-struct-list">
    {#each view.structures as st (st.id)}
      <div class="sf-struct-row">
        <div>
          <strong>{st.name}</strong>
          <small>{st.source} · {st.materialId}{st.stationCount ? ` · ${st.stationCount} station(s)` : ''}</small>
        </div>
        <div class="sf-struct-badges">
          <span class="sf-pill" class:ok={st.integrityPct >= 75} class:bad={st.integrityPct < 50}>{st.integrityPct}%</span>
          <span class="sf-pill" class:ok={st.utilities.power} class:bad={!st.utilities.power}>P</span>
          <span class="sf-pill" class:ok={st.utilities.water} class:bad={!st.utilities.water}>W</span>
          <span class="sf-pill" class:ok={st.utilities.gas} class:bad={!st.utilities.gas}>G</span>
          <span class="sf-pill" class:ok={st.utilities.hvac === 'ok'} class:bad={st.utilities.hvac !== 'ok'}>{st.utilities.hvac}</span>
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .sf-card {
    display: grid;
    gap: 0.65rem;
    padding: 0.85rem;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.14));
    border-radius: 10px;
    background: var(--card, rgba(255, 255, 255, 0.04));
    min-width: 0;
  }
  .sf-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.4rem;
  }
  .sf-head small,
  .sf-struct-row small {
    display: block;
    color: var(--muted, #9aa4b2);
  }
  .sf-cap {
    font-size: 0.78rem;
    padding: 0.2rem 0.5rem;
    border-radius: 999px;
    border: 1px solid rgba(251, 191, 36, 0.4);
    color: #fbbf24;
  }
  .sf-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .sf-controls select {
    flex: 1 1 180px;
    min-width: 0;
  }
  .sf-pills,
  .sf-struct-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .sf-pill {
    font-size: 0.74rem;
    padding: 0.15rem 0.45rem;
    border-radius: 999px;
    border: 1px solid var(--border, rgba(255, 255, 255, 0.18));
    background: rgba(255, 255, 255, 0.06);
  }
  .sf-pill.ok {
    color: #86efac;
    border-color: rgba(134, 239, 172, 0.4);
  }
  .sf-pill.bad {
    color: #fca5a5;
    border-color: rgba(252, 165, 165, 0.4);
  }
  .sf-pill.muted {
    color: var(--muted, #9aa4b2);
  }
  .sf-note {
    margin: 0;
    font-size: 0.84rem;
  }
  .sf-note.ok {
    color: #86efac;
  }
  .sf-note.err {
    color: #fca5a5;
  }
  .sf-divider {
    height: 1px;
    background: var(--border, rgba(255, 255, 255, 0.12));
  }
  .sf-struct-list {
    display: grid;
    gap: 0.4rem;
  }
  .sf-struct-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem;
    padding: 0.45rem 0.55rem;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.16);
  }
</style>
