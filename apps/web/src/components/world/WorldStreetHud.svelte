<script lang="ts">
  import AnimalCare from './AnimalCare.svelte';
  import ArrangeHud from './ArrangeHud.svelte';
  import BuildHud from './BuildHud.svelte';
  import FightHud from './FightHud.svelte';
  import DrawingHud from './DrawingHud.svelte';
  import FishingHud from './FishingHud.svelte';
  import HandsHud from './HandsHud.svelte';
  import HoldHud from './HoldHud.svelte';
  import HoldButton from './HoldButton.svelte';
  import HeldPanel from './HeldPanel.svelte';
  import LiveInteractionHud from './LiveInteractionHud.svelte';
  import TensePanel from './TensePanel.svelte';
  import PutPicker from './PutPicker.svelte';
  import SpellBook from './SpellBook.svelte';
  import { liveInteractionOf, TETHER_M } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import type { Interactable } from '../../lib/world/interactables';
  import type { StreetState } from '../../lib/world/street.svelte';

  // What you can do right here: use what's in reach, go through a door, get about. The same in every walkable view.
  let { street, notice = null, onUse }: { street: StreetState; notice?: string | null; onUse: (thing: Interactable) => void } = $props();
  // Room for three; putting something down stays on offer beside a table full of things.
  const uniqueReach = $derived.by(() => {
    const seen = new Set<string>();
    return street.reach.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
  });
  const top = $derived(uniqueReach.find((i) => i.kind === 'surface'));
  const nearest = $derived(
    top ? [...uniqueReach.filter((i) => i !== top).slice(0, 2), top] : uniqueReach.slice(0, street.space ? 5 : street.drone ? 4 : 3),
  );
  /** Taking hold of furniture has a key of its own, so it stays on offer as well. */
  const piece = $derived(uniqueReach.find((i) => i.id === 'shove:piece'));
  const prompts = $derived.by(() => {
    // With something in hand there is less to offer: setting it down is on the panel already, and furniture takes both hands.
    const inHand = street.hands.now;
    if (inHand) return inHand.aiming || inHand.phase !== 'carried' ? [] : uniqueReach.filter((i) => i !== piece && i.kind !== 'surface').slice(0, 2);
    return piece && !nearest.includes(piece) ? [...nearest.slice(0, 2), piece] : nearest;
  });
  /** The one X is for. */
  const holds = $derived(street.keyed('x') ? null : street.reach.find((i) => i.hold));
  /** The one Z is for. */
  const inHands = $derived(street.reach.find((i) => i.kind === 'item'));
  const going = $derived(street.busy || !!session.timedActivity);
  const hasLive = $derived(Boolean(session.version >= 0 && session.game && liveInteractionOf(session.game.world, session.game.player.id)));
  const keys = $derived(street.airKeys);
  /** Goes on for as long as it is held. */
  const held = (way: 1 | -1) => ({
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      keys.hold(way, true);
    },
    onpointerup: () => keys.hold(way, false),
    onpointercancel: () => keys.hold(way, false),
    onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && keys.hold(way, true),
    onkeyup: () => keys.hold(way, false),
    onblur: () => keys.hold(way, false),
  });
  const steady = {
    onpointerdown: (e: PointerEvent) => {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      keys.steady = true;
    },
    onpointerup: () => (keys.steady = false),
    onpointercancel: () => (keys.steady = false),
    onkeydown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (keys.steady = true),
    onkeyup: () => (keys.steady = false),
    onblur: () => (keys.steady = false),
  };
</script>

{#if street.wall.at}<DrawingHud wall={street.wall} />{/if}
<div class="reach" class:arranging={street.arrange.active}>
  <LiveInteractionHud />
  {#if !street.fight.view}
    <div class="street-bar" data-over-stage class:above={street.craft || street.drone} role="group" aria-label="Getting around">
      {#if street.under && street.under.breath !== null}
        {@const left = Math.round(street.under.breath * 100)}
        <span class="breath" class:low={left < 30} role="meter" aria-label="Breath" aria-valuemin="0" aria-valuemax="100" aria-valuenow={left}>
          Breath <i style:--left="{left}%"></i>
        </span>
      {/if}
      {#if street.treeM !== null}
        <span class="speed">{street.treeM} m up</span>
        <button type="button" title="Hold to climb (W or Space)" {...held(1)}>Up</button>
        <button type="button" title="Hold to climb down (S or C)" {...held(-1)}>Down</button>
      {:else if street.drone}
        {@const left = Math.round(street.drone.charge * 100)}
        <span class="breath" class:low={left < 25} role="meter" aria-label="Battery" aria-valuemin="0" aria-valuemax="100" aria-valuenow={left}>
          Battery <i style:--left="{left}%"></i>
        </span>
      {/if}
      {#if street.adrift && street.adrift.air !== null}
        {@const left = Math.round(street.adrift.air * 100)}
        <span
          class="breath"
          class:low={left < 25}
          role="meter"
          aria-label="Air in the suit"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={left}
        >
          Air <i style:--left="{left}%"></i>
        </span>
      {/if}
      {#if street.caster && !street.riding && !street.flying}
        <button type="button" onclick={() => (street.magic ? (street.magic = null) : street.openSpells())}>Spells</button>
      {/if}
      {#if street.wall.offer && !street.riding && !street.flying}
        {@const o = street.wall.offer}
        {#if o.tool}
          <button type="button" disabled={going} title="{o.tool.verb} on the wall in front of you" onclick={() => street.wall.begin()}>
            {o.tool.verb} here
          </button>
        {/if}
        {#if o.scrub}
          <button type="button" disabled={going} title="Get the drawing here off the wall" onclick={() => street.wall.scrub()}>Scrub off</button>
        {/if}
      {/if}
      {#if !street.riding && !street.flying && !street.swimming && !street.adrift && !street.drone && street.treeM === null && street.inOpenStreet}
        <button type="button" disabled={!!street.air.jump} title={street.air.jump ?? 'Jump (Space)'} onclick={() => keys.tapJump()}>Jump</button>
      {/if}
      {#if street.drone}
        <span class="speed">{street.drone.label} · {street.drone.metres} m away{street.drone.homing ? ' · coming back' : ''}</span>
        {#if street.drone.flies}
          <button type="button" title="Hold to climb (Space)" {...held(1)}>Up</button>
          <button type="button" title="Hold to sink (C)" {...held(-1)}>Down</button>
        {/if}
      {:else if street.adrift}
        <span class="speed">{street.adrift.metres} m from the lock</span>
        <button type="button" title="Hold to go up (Space)" {...held(1)}>Up</button>
        <button type="button" title="Hold to go down (C)" {...held(-1)}>Down</button>
        <button type="button" title="Hold to stop where you are (Shift)" {...steady}>Hold still</button>
        <button type="button" onclick={() => street.reelIn()}>{street.adrift.line ? 'Reel in' : 'Fly back'}</button>
        <button
          type="button"
          aria-pressed={street.adrift.line}
          disabled={!street.adrift.line && street.adrift.metres > TETHER_M}
          title={street.adrift.line
            ? `The line is ${TETHER_M} m long. Off it you can go further.`
            : `Clip on again within ${TETHER_M} m of the lock.`}
          onclick={() => street.toggleLine()}
        >
          {street.adrift.line ? 'Unclip' : 'Clip on'}
        </button>
      {:else if street.flying}
        <span class="speed">Flying · {street.heightM} m up</span>
        <button type="button" title="Hold to climb (Space)" {...held(1)}>Up</button>
        <button type="button" title="Hold to sink (C)" {...held(-1)}>Down</button>
        <button type="button" title="Come down (Space twice)" onclick={() => keys.tapFly()}>Land</button>
      {:else if street.diving}
        <span class="speed">{street.under?.metres ? `${street.under.metres} m down` : 'Just under'}</span>
        <button type="button" title="Hold to swim up (Space)" {...held(1)}>Up</button>
        <button type="button" title="Hold to go deeper (C)" {...held(-1)}>Down</button>
      {:else if street.swimming}
        <button type="button" title="Hold to dive (C)" {...held(-1)}>Dive</button>
      {:else if !street.inOpenStreet}
        {#if !street.held}<button type="button" onclick={() => street.goOutside()}>Go outside</button>{/if}
      {:else if street.riding}
        <span class="speed">
          {street.riding} · {street.speedKmh} km/h{street.space
            ? street.space === 'course'
              ? ' · on course'
              : ' · open space'
            : ''}{street.altitude === null ? '' : ` · ${street.altitude} m up`}
        </span>
        {#if street.craft && !street.aboard && street.space !== 'course'}
          <span class="pair">
            <button type="button" title="Hold to climb (Space)" {...held(1)}>Up</button>
            <button type="button" title="Hold to come down (C)" {...held(-1)}>Down</button>
            {#if street.space}<button type="button" title="Hold to stop where you are (Shift)" {...steady}>Hold still</button>{/if}
          </span>
        {/if}
        {#if street.aboard && !street.seated && !street.guest && (!street.craft || street.altitude !== null || street.space === 'near')}
          <button type="button" onclick={() => street.setCruise(!street.cruising)}>
            {street.space
              ? street.cruising
                ? 'Hold still'
                : 'Drift on'
              : street.craft
                ? street.cruising
                  ? street.craft === 'plane'
                    ? 'Circle here'
                    : 'Hover here'
                  : 'Fly on'
                : street.cruising
                  ? 'Stop her'
                  : street.afloat
                    ? 'Sail on'
                    : 'Drive on'}
          </button>
        {/if}
        {#if street.altitude === null && !street.space}
          <button type="button" onclick={() => street.getOff()}>{street.afloat || street.craft || street.seated ? 'Get out' : 'Get off'}</button>
        {/if}
      {:else}
        {#if street.air.fly}
          <button
            type="button"
            disabled={!!street.air.fly.reason}
            title={street.air.fly.reason ?? `${street.air.fly.label}: take off (Space twice)`}
            onclick={() => keys.tapFly()}
          >
            Fly
          </button>
        {/if}
        {#each street.drones as d (d.id)}
          <button
            type="button"
            disabled={!!d.reason}
            title={d.reason ?? `Send out the ${d.label.toLowerCase()}`}
            onclick={() => street.sendOut(d.id)}
          >
            {d.label}
          </button>
        {/each}
        {#each street.rides as r (r.uid ?? r.spec.animal ?? r.spec.mode)}
          <button
            type="button"
            disabled={!!r.reason}
            title={r.reason ?? (r.spec.animal ? `Ride ${r.spec.label}` : `Ride the ${r.spec.label.toLowerCase()}`)}
            onclick={() => street.ride(r)}
          >
            {r.spec.animal ? `Ride ${r.spec.label}` : r.spec.label}
          </button>
        {/each}
      {/if}
    </div>
  {/if}
  <FishingHud angling={street.angling} />
  {#if street.fight.view}<FightHud fight={street.fight} />{:else if street.arrange.active}<ArrangeHud />{:else if street.build.active}<BuildHud
      {street}
    />{:else if street.tense}<TensePanel {street} />{:else if street.magic}<SpellBook {street} />{:else if street.putting}<PutPicker
      {street}
    />{:else if street.caring}<AnimalCare {street} />{:else if street.held}<HeldPanel {street} />{/if}
  <div class="prompts" class:wide={!!street.held} data-over-stage>
    {#if notice}<div class="notice" role="status">{notice}</div>{/if}
    {#if street.holding && !street.tense && !street.fight.view}<HoldHud
        {street}
        held={street.holding}
      />{:else if street.hands.now && !street.tense && !street.fight.view && !street.build.active && !street.arrange.active}<HandsHud
        hands={street.hands}
      />{/if}
    {#each street.holding || street.build.active || street.arrange.active || street.wall.at || street.putting || street.caring || street.magic || street.fight.view || street.tense || street.angling.view || hasLive ? [] : prompts as thing (thing.id)}
      <div class="prompt" data-testid={thing.kind === 'door' || thing.kind === 'station' ? `world-${thing.kind}-prompt` : 'world-prompt'}>
        <span>
          <strong>{thing.label}</strong>
          {#if thing.blocked ?? thing.detail}<small>{thing.blocked ?? thing.detail}</small>{/if}
        </span>
        <button type="button" class="primary" disabled={!!thing.blocked || (going && thing.kind === 'door')} onclick={() => onUse(thing)}>
          {#if thing === street.keyed('e')}<span class="kbd" aria-hidden="true">[E]</span>
          {:else if thing === street.keyed('x')}<span class="kbd" aria-hidden="true">[X]</span>
          {:else if thing === piece}<span class="kbd" aria-hidden="true">[G]</span>{/if}
          {thing.verb}
        </button>
        {#if thing.hold && thing.target}
          <HoldButton {street} who={thing.target} label={thing.hold} name={thing.label} hint={thing === holds ? 'X' : null} />
        {/if}
        {#if thing.kind === 'item' && thing.target && !street.hands.now}
          <button type="button" title="Take it in your hands" onclick={() => street.hands.take(thing.target!)}>
            {#if thing === inHands}<span class="kbd" aria-hidden="true">[Z]</span>{/if} Hold
          </button>
          <button type="button" title="Push it away, or over (Shift + Z)" onclick={() => street.hands.push(thing.target!)}>Push</button>
        {/if}
        {#if thing.more}<button type="button" onclick={() => street.more(thing)}>{thing.more}</button>{/if}
      </div>
    {/each}
  </div>
</div>

<style>
  /* Sits above the Actions / Go / Map / Log toolbar. */
  .reach {
    position: absolute;
    left: 0.65rem;
    right: 0.65rem;
    bottom: 3.35rem;
    z-index: 5;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    pointer-events: none;
  }
  .reach button,
  .prompt {
    pointer-events: auto;
  }
  /* Side by side, so they don't cover the character's feet. */
  .prompts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.4rem;
    max-width: min(100%, 44rem);
  }
  .prompts.wide {
    max-width: min(100%, 70rem);
  }
  .prompt {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    max-width: 100%;
    padding: 0.42rem 0.72rem;
    border: 1px solid var(--glass-border-accent);
    border-radius: var(--r-md);
    background: var(--glass-bg-live);
    color: var(--paper);
    font-size: 0.82rem;
    box-shadow: var(--glass-live-shadow);
    transition:
      transform 0.12s ease,
      border-color 0.12s ease;
  }
  .prompt:hover {
    transform: translateY(-1px);
    border-color: var(--sodium);
  }
  .kbd {
    display: inline-block;
    padding: 0.04rem 0.28rem;
    margin-right: 0.28rem;
    border-radius: 4px;
    background: rgba(15, 23, 42, 0.22);
    font-size: 0.7rem;
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .prompt small {
    display: block;
    color: var(--muted);
  }
  .notice {
    order: -1;
    padding: 0.3rem 0.68rem;
    border: 1px solid var(--glass-border);
    border-radius: var(--r-pill);
    background: var(--glass-bg-live);
    color: var(--paper);
    font-size: 0.76rem;
    box-shadow: var(--glass-live-shadow);
  }
  .breath {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.58rem;
    border: 1px solid var(--glass-border);
    border-radius: var(--r-pill);
    background: var(--glass-bg-live);
    color: var(--paper);
    font-size: 0.74rem;
    box-shadow: var(--glass-live-shadow);
  }
  .breath i {
    width: 5.5rem;
    height: 0.45rem;
    border-radius: 1rem;
    background: linear-gradient(90deg, #7fd4ec var(--left), color-mix(in srgb, var(--paper) 18%, transparent) var(--left));
  }
  .breath.low i {
    background: linear-gradient(90deg, #ef7d6a var(--left), color-mix(in srgb, var(--paper) 18%, transparent) var(--left));
  }
  .street-bar {
    position: absolute;
    right: 0;
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.28rem;
    max-width: 30%;
  }
  /* More to press, so it goes above the prompts and not beside them. */
  .street-bar.above {
    position: static;
    align-self: flex-end;
    max-width: 100%;
  }
  .pair {
    display: inline-flex;
    gap: inherit;
  }
  button,
  .speed {
    min-height: 36px;
    padding: 0.28rem 0.68rem;
    border: 1px solid var(--glass-border);
    border-radius: var(--r-pill);
    background: var(--glass-bg-live);
    color: var(--paper);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
    box-shadow: var(--glass-live-shadow);
    transition:
      background 0.14s ease,
      border-color 0.14s ease;
  }
  button:hover:enabled {
    background: var(--glass-bg-hover);
    border-color: var(--sodium);
  }
  button {
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  button.primary:hover:enabled {
    background: color-mix(in srgb, var(--sodium) 90%, white);
    border-color: transparent;
  }
  @media (pointer: coarse) {
    .kbd {
      display: none;
    }
    button {
      min-height: 44px;
      min-width: 44px;
    }
    .reach {
      bottom: 3.9rem;
    }
  }
  /* On a narrow screen the prompts stack above the ways to get about, clear of the joystick. */
  @media (max-width: 640px) {
    .reach {
      flex-direction: column-reverse;
      align-items: flex-end;
      left: 6.25rem;
      bottom: 3.6rem;
    }
    button {
      min-height: var(--hud-touch-mobile);
    }
    .prompts {
      flex-direction: column;
      flex-wrap: nowrap;
      align-items: flex-end;
    }
    .prompt {
      padding: 0.32rem 0.55rem;
      font-size: 0.76rem;
    }
    /* One with many buttons doesn't fit beside the day's hints, so it goes above them. */
    .prompts:has(> .prompt:last-child button:nth-of-type(3)) {
      margin-bottom: 3.1rem;
    }
    .street-bar {
      position: static;
      max-width: 100%;
    }
  }
  .reach.arranging {
    left: 0.5rem;
    right: 0.5rem;
  }
</style>
