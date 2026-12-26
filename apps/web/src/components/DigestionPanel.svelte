<script lang="ts">
  import {
    bathroomUrgencyOf,
    digestiveDefaults,
    DIGESTIVE_MODULES,
    configureDigestion,
    chargeOrgans,
    digestionOf,
    portionMass,
    sanitationAtDistrict,
    useBathroom,
    type DigestiveSettings,
    type DigestiveModule,
    type Feed,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  const state = $derived.by(() => {
    session.version;
    const g = session.game!;
    return digestionOf(g, g.player.id);
  });
  const defaults = $derived.by(() => {
    session.version;
    const g = session.game!;
    return digestiveDefaults(g, g.player.id);
  });
  const urgency = $derived.by(() => {
    session.version;
    const g = session.game!;
    return bathroomUrgencyOf(g, g.player.id);
  });
  const districtSanitation = $derived.by(() => {
    session.version;
    const g = session.game!;
    const dist = g.world.places[g.player.location]?.district;
    return sanitationAtDistrict(g.world, dist);
  });
  function choose(patch: DigestiveSettings) {
    session.mutate((g) => configureDigestion(g, g.player.id, patch));
  }
  const names: Record<DigestiveModule, string> = { stomach: 'Stomach', intestine: 'Intestinal filter', recycler: 'Waste recycler' };
  const roles: Record<DigestiveModule, string> = {
    stomach: 'Breaks down food faster',
    intestine: 'Increases uptake and recovers fiber',
    recycler: 'Reclaims liquid and solid waste',
  };
  function route(m: DigestiveModule, feed: Feed) {
    choose({ wiring: { [m]: feed } });
  }
  const grams = (mass: number) => (mass > 0 && mass < 1 ? '<1 g' : Math.round(mass) + ' g');
  const stages = $derived(
    state?.enabled
      ? ([
          ['Mouth', portionMass(state.mouth)],
          ['Esophagus', portionMass(state.esophagus)],
          ['Stomach', portionMass(state.stomach)],
          ['Small intestine', portionMass(state.intestine)],
          ['Colon', portionMass(state.colon)],
          ['Bowel', state.bowel],
          ['Bladder', state.bladder],
        ] as const)
      : [],
  );
  const full = $derived(Math.max(1, ...stages.map((s) => s[1])));
</script>

<section data-digestion aria-label="Digestion and organ power">
  <label class="toggle">
    <input
      type="checkbox"
      aria-label="Simulate digestion"
      disabled={defaults.abdomen === 'none'}
      checked={state?.enabled ?? false}
      onchange={(e) => choose({ enabled: e.currentTarget.checked })}
    />
    <span><strong>Digestion &amp; organ power</strong><small>Optional for this character. Turning it off pauses transit and power use.</small></span>
  </label>
  {#if defaults.abdomen === 'none'}<small>This body has no digestive tract. Stored portions stay paused.</small>{/if}
  {#if state?.enabled}
    <div class="grid">
      <div>
        <h4>Digestive tract</h4>
        <button type="button" onclick={() => choose({ synthetic: defaults.synthetic, wiring: defaults.wiring })}>
          Use {defaults.abdomen} defaults
        </button>
        <small>Resets processing and wiring. Stored charge and portions stay in place.</small>
        <label class="row">
          Processing
          <select
            aria-label="Processing"
            value={state.synthetic ? 'synthetic' : 'biological'}
            onchange={(e) => choose({ synthetic: e.currentTarget.value === 'synthetic' })}
          >
            <option value="biological">Biological</option>
            <option value="synthetic">Synthetic</option>
          </select>
        </label>
        <small>
          {state.synthetic ? 'Fuel cell converts food to charge. Standby uses 18 W.' : 'Food and drinks move through the tract as game time passes.'}
        </small>
        {#if !state.synthetic}
          <label class="toggle gas">
            <input
              type="checkbox"
              aria-label="Simulate flatulence"
              checked={state.gas}
              onchange={(e) => choose({ gas: e.currentTarget.checked })}
            />Simulate flatulence
          </label>
          {#if state.gas}<small>Fermentation gas · {state.gasMass.toFixed(3)} g · {state.vents} releases</small>{/if}
        {/if}
        <div class="track">
          {#each stages as [name, value]}
            <div class="stage">
              <span>{name}</span><span class="rail"><span style:width={(100 * value) / full + '%'}></span></span><output>{grams(value)}</output>
            </div>
          {/each}
        </div>
        <small>
          Estimated serving mass · {grams(state.absorbed)} absorbed · {grams(state.recovered)} reclaimed · {grams(state.discharged)} discharged
        </small>
        {#if urgency.urgency !== 'none'}
          <small>Restroom urgency: {urgency.urgency} (bladder {Math.round(urgency.bladderPct)}%, bowel {Math.round(urgency.bowelPct)}%)</small>
        {/if}
        {#if districtSanitation}
          <small>Routes to: {districtSanitation.label} ({Math.round(districtSanitation.fill)}% full)</small>
        {/if}
        <button type="button" disabled={state.bladder + state.bowel < 0.01} onclick={() => session.mutate((g) => useBathroom(g, g.player.id))}>
          Use bathroom
        </button>
      </div>
      <div>
        <h4>Organ upgrades</h4>
        <div class="row">Organ bus <output>{state.bus.wh.toFixed(1)} / {state.bus.capacity} Wh</output></div>
        <progress aria-label="Body battery" max={state.bus.capacity} value={state.bus.wh}></progress>
        {#each DIGESTIVE_MODULES as m}
          {@const feed = state.wiring[m]}
          {@const source = feed === 'bus' ? state.bus : state.cells[m]}
          <div class="module">
            <label class="row">
              {names[m]}
              <select aria-label={names[m] + ' power'} value={feed} onchange={(e) => route(m, e.currentTarget.value as Feed)}>
                <option value="passive">{m === 'recycler' ? 'Off' : 'Standard'}</option>
                <option value="bus">Body wiring</option>
                <option value="cell">Local battery</option>
              </select>
            </label>
            <small>{roles[m]}{feed === 'cell' ? ' · ' + source.wh.toFixed(1) + ' / ' + source.capacity + ' Wh' : ''}</small>
            {#if feed !== 'passive' && source.wh <= 0}<small class="empty">
                No charge · {m === 'recycler' ? 'waste accumulates' : state.synthetic ? 'processing paused' : 'standard processing'}
              </small>{/if}
          </div>
        {/each}
        <button type="button" onclick={() => session.mutate((g) => chargeOrgans(g, g.player.id))}>Recharge · 30 min</button>
        <small>Storage and power estimates use game rules. Medical presets leave these choices alone.</small>
      </div>
    </div>
  {/if}
</section>

<style>
  section {
    background: #222933;
    border: 1px solid #444c59;
    border-radius: 10px;
    padding: 0.8rem;
    color: #f4efe8;
    font-size: 0.87rem;
    container-type: inline-size;
  }
  .toggle,
  .row,
  .stage {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .row {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .toggle {
    cursor: pointer;
  }
  .gas {
    margin-top: 0.6rem;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.35rem;
    margin-top: 0.85rem;
    border-top: 1px solid #414955;
  }
  @container (max-width:640px) {
    .grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.15rem;
    }
  }
  h4 {
    margin: 0.8rem 0;
    color: #efbf87;
    font-size: 0.94rem;
  }
  small {
    display: block;
    margin-top: 0.25rem;
    color: #b6c1d1;
    line-height: 1.4;
  }
  .empty {
    color: #ffb489;
  }
  .module {
    margin: 0.55rem 0;
  }
  .track {
    margin: 0.85rem 0;
  }
  .stage {
    font-size: 0.8rem;
    margin: 0.4rem 0;
  }
  .stage > span:first-child {
    width: 7.5rem;
  }
  .rail {
    display: block;
    flex: 1;
    height: 0.36rem;
    background: #434d59;
    border-radius: 0.25rem;
    overflow: hidden;
  }
  .rail span {
    display: block;
    height: 100%;
    background: #dc9d76;
  }
  output {
    font-variant-numeric: tabular-nums;
    min-width: 3.4rem;
    text-align: right;
  }
  button,
  select {
    border: 1px solid #626c7a;
    color: inherit;
    background: #353e4d;
    padding: 0.4rem 0.55rem;
    border-radius: 6px;
    font: inherit;
    cursor: pointer;
  }
  button {
    margin: 0.65rem 0 0.25rem;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  progress {
    width: 100%;
    height: 0.7rem;
    accent-color: #6dbdb1;
  }
</style>
