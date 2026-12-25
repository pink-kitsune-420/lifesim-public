<script lang="ts">
  import type { Stroke } from '@lifesim/bundled';
  import { shortActorLabel } from './world-stage-state';
  import type { FightState } from '../../lib/world/fight.svelte';

  // The bout that is on: the score, both people's breath, and a button for each move. The same in every view.
  // `told` is what the last move came to, for views that take turns.
  let { fight, compact = false, told = '' }: { fight: FightState; compact?: boolean; told?: string } = $props();

  const STROKES: { id: Stroke; key: string }[] = [
    { id: 'high', key: 'J' },
    { id: 'side', key: 'K' },
    { id: 'low', key: 'L' },
    { id: 'thrust', key: 'I' },
  ];
  /** Where it is coming from matters more than what it is called. */
  const FROM: Record<Stroke, string> = { high: 'High', side: 'From the side', low: 'Low', thrust: 'Straight at you' };
  /** A bow is drawn for as long as the button is down, and looses when it is let go. */
  const drawn = (stroke: Stroke) => ({
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      fight.strike(stroke, true);
    },
    onpointerup: () => fight.loose(),
    onpointercancel: () => fight.loose(),
    onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && fight.strike(stroke, true),
    onkeyup: () => fight.loose(),
    onblur: () => fight.loose(),
  });
  /** Up for as long as it is held. */
  const held = (guard: 'shield-high' | 'shield-low') => ({
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      fight.guard(guard, true);
    },
    onpointerup: () => fight.guard(guard, false),
    onpointercancel: () => fight.guard(guard, false),
    onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && fight.guard(guard, true),
    onkeyup: () => fight.guard(guard, false),
    onblur: () => fight.guard(guard, false),
  });
</script>

{#if fight.view}
  {@const v = fight.view}
  {@const fires = !!v.range && (!!v.range.mag || v.range.heat !== null)}
  <div
    class="fight"
    class:compact
    role="group"
    aria-label="{v.real ? 'Fighting' : 'Sparring with'} {v.foe}"
    data-testid="fight"
    bind:clientHeight={fight.height}
  >
    <div class="score">
      <div class="side">
        <span>
          You {#if v.to}<strong>{v.touches.you}</strong>{/if}
        </span>
        <meter min="0" max="100" low="20" high="45" optimum="100" value={v.breath.you} aria-label="Your breath: {v.breath.you} of 100"></meter>
        {#if v.real}{@render state('you', 'Your')}{/if}
      </div>
      <small class="to">
        {v.real ? 'In earnest' : v.to ? `First to ${v.to}` : `${v.touches.you} ${v.touches.you === 1 ? 'hit' : 'hits'}`}
      </small>
      {#if v.to || v.real}
        <div class="side them">
          <span>
            {#if v.to}<strong>{v.touches.them}</strong>{/if}
            {shortActorLabel(v.foe, true)}
          </span>
          <meter min="0" max="100" low="20" high="45" optimum="100" value={v.breath.them} aria-label="{v.foe}'s breath: {v.breath.them} of 100"
          ></meter>
          {#if v.real}{@render state('them', `${v.foe}'s`)}{/if}
        </div>
      {/if}
      <button type="button" class="stop" onclick={() => fight.stop()}>{v.real ? 'Run' : 'Stop'}</button>
    </div>
    <p class="said" class:coming={v.coming || v.casting}>
      {v.coming
        ? `${FROM[v.coming]}!`
        : v.casting
          ? `Casting: ${v.casting}. Hit them, and it is spoiled!`
          : v.said ||
            (v.range?.chance && v.live
              ? `Hold to aim, let go to ${fires ? 'fire' : 'loose'}.`
              : v.live
                ? v.to || v.real
                  ? 'Watch the hands, not the eyes.'
                  : 'It won’t hit back.'
                : told || ' ')}
    </p>
    {#if v.range}
      <p class="range" data-testid="fight-range">
        <span>{v.range.gap} m away{v.range.behind ? ', with something in between' : ''}</span>
        {#if v.range.chance}
          <span class:spent={!!v.range.reason}>
            {v.range.reason ??
              (v.range.heat !== null
                ? v.range.heat
                  ? `${v.range.heat}% hot`
                  : 'Cool'
                : v.range.mag
                  ? `${v.range.mag.left} of ${v.range.mag.of} in it`
                  : v.range.drawn
                    ? 'Drawn'
                    : 'Ready')}{v.range.ammo === null ? '' : ` · ${v.range.ammo} ${v.range.what}${v.range.ammo === 1 ? '' : 's'} left`}
          </span>
        {/if}
      </p>
    {/if}
    <div class="moves">
      {#each STROKES as s (s.id)}
        {@const aims = v.live && v.range?.chance && v.range.gap >= 2}
        <button
          type="button"
          title={aims ? `Hold to aim, let go to ${fires ? 'fire' : 'loose'}` : undefined}
          {...aims ? drawn(s.id) : { onclick: () => fight.strike(s.id) }}
        >
          {v.strokes[s.id]}{#if v.range?.chance && v.range.gap >= 2}<small class="chance">{v.range.chance[s.id]}%</small>{/if}{#if v.live}<kbd
              aria-hidden="true"
            >
              {s.key}
            </kbd>{/if}
        </button>
      {/each}
      {#if v.range?.mag && v.live}
        <button
          type="button"
          disabled={v.range.mag.left >= Math.min(v.range.mag.of, v.range.ammo ?? v.range.mag.of)}
          onclick={() => fight.move('load')}
        >
          Reload<kbd aria-hidden="true">R</kbd>
        </button>
      {/if}
      {#if v.range && v.range.heat !== null && (v.live || v.range.heat >= 10)}
        <button type="button" disabled={v.range.heat < 5} onclick={() => fight.move('load')}>
          Vent{#if v.live}<kbd aria-hidden="true">R</kbd>{/if}
        </button>
      {/if}
      {#if v.range && !v.live}
        {#if v.range.mag && v.range.mag.left < v.range.mag.of}<button type="button" onclick={() => fight.move('load')}>Reload</button>{/if}
        {#if v.range.spans && !v.range.loaded}<button type="button" onclick={() => fight.move('load')}>Make ready</button>{/if}
        {#if v.range.gap >= 2}<button type="button" onclick={() => fight.move('close')}>Close in</button>{/if}
        <button type="button" onclick={() => fight.move('away')}>Get away</button>
        {#if v.range.gap >= 2 && !v.range.behind}<button type="button" onclick={() => fight.move('cover')}>Take cover</button>{/if}
      {/if}
      {#if v.to || v.real}
        {#if v.live}
          <button type="button" title="Hold" {...held('shield-high')}>{v.guards[0]}<kbd aria-hidden="true">F</kbd></button>
          <button type="button" title="Hold" {...held('shield-low')}>{v.guards[1]}<kbd aria-hidden="true">C</kbd></button>
        {:else}
          <button type="button" onclick={() => fight.guard('shield-high', true)}>Guard</button>
        {/if}
        <button type="button" onclick={() => fight.hop()}>
          Step back{#if v.live}<kbd aria-hidden="true">Space</kbd>{/if}
        </button>
      {/if}
      {#if v.styles.length > 1}
        <select
          aria-label="Way of fighting"
          value={v.style}
          onchange={(e) => {
            fight.style(e.currentTarget.value);
            e.currentTarget.value = fight.view?.style ?? '';
            e.currentTarget.blur();
          }}
        >
          {#each v.styles as s (s.id)}
            <option value={s.id} disabled={!!s.reason} title={s.reason}>{s.label}</option>
          {/each}
        </select>
      {/if}
    </div>
    {#if v.tricks.length}
      <div class="moves tricks" role="group" aria-label="Spells">
        {#if v.focus}<small>{v.focus.label}: {v.focus.left}</small>{/if}
        {#each v.tricks as t, i (t.key)}
          <button type="button" style:--tint={t.tint} disabled={!!t.reason} title={t.reason ?? `Costs ${t.note}`} onclick={() => fight.trick(t.key)}>
            {t.label}{#if v.live && i < 9}<kbd aria-hidden="true">{i + 1}</kbd>{/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

{#snippet state(side: 'you' | 'them', whose: string)}
  {@const v = fight.view!}
  <div class="state">
    <meter min="0" max="100" low="45" high="75" optimum="0" value={v.dazed[side]} aria-label="{whose} head: {v.dazed[side]} of 100 dazed"></meter>
    <small>
      {v.dazed[side] >= 70 ? 'Reeling' : v.dazed[side] >= 35 ? 'Dazed' : 'Clear-headed'}{#if v.blood[side] < 96}, <span class="blood">
          {v.blood[side] < 70 ? 'bleeding badly' : 'bleeding'}
        </span>{/if}
    </small>
  </div>
{/snippet}

<style>
  .fight {
    pointer-events: auto;
    width: min(100%, 56rem);
    padding: 0.3rem 0.6rem 0.4rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 90%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  .score {
    display: flex;
    align-items: end;
    gap: 0.8rem;
  }
  .side {
    flex: 1;
    display: grid;
    gap: 0.15rem;
  }
  .them {
    text-align: right;
  }
  .side strong {
    font-size: 1.15rem;
  }
  .them meter {
    transform: scaleX(-1);
  }
  meter {
    width: 100%;
    height: 0.6rem;
  }
  .to {
    color: var(--muted);
    white-space: nowrap;
  }
  .said {
    min-height: 1.3em;
    margin: 0.15rem 0;
    text-align: center;
  }
  .range {
    display: flex;
    justify-content: center;
    gap: 1rem;
    margin: 0;
    color: var(--muted);
    font-size: 0.92em;
  }
  .spent {
    color: var(--sodium);
  }
  .chance {
    margin-left: 0.3rem;
    color: var(--sodium);
  }
  .coming {
    color: var(--sodium);
    font-weight: 700;
  }
  .moves {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.3rem;
  }
  .moves button {
    min-height: 2.1rem;
    padding: 0.2rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: color-mix(in srgb, var(--paper) 9%, transparent);
    color: inherit;
    white-space: nowrap;
    touch-action: none;
    user-select: none;
    cursor: pointer;
  }
  .moves button:active {
    background: color-mix(in srgb, var(--paper) 24%, transparent);
  }
  .moves button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  kbd {
    margin-left: 0.35rem;
    color: var(--muted);
    font-size: 0.72em;
  }
  @media (pointer: coarse) {
    .moves button {
      min-height: 44px;
    }
    kbd {
      display: none;
    }
  }
  .tricks {
    align-items: center;
    margin-top: 0.3rem;
  }
  .tricks button {
    border-color: var(--tint, var(--line));
  }
  .tricks small,
  .state small {
    color: var(--muted);
  }
  .state {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .them .state {
    flex-direction: row-reverse;
  }
  .state meter {
    flex: 1;
    height: 0.35rem;
  }
  .blood {
    color: #e58a8a;
  }
  .moves select {
    min-height: 2.1rem;
    max-width: 10rem;
  }
  .stop {
    align-self: center;
    padding: 0.3rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: none;
    color: inherit;
    cursor: pointer;
  }
</style>
