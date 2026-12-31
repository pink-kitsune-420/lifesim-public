<script lang="ts">
  import { dayOf, owns } from '@lifesim/engine';
  import {
    dirtyDishesAt,
    interactionModeOf,
    openKitchenPickerLive,
    placeVenueKind,
    startBedLive,
    startCafeBarLive,
    startDeskLive,
    startGroomingLive,
    startSinkDishwashLive,
    startWorkstationLive,
    todaysScheduledRoutines,
    weatherOver,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { isWalkableWorldMode, ui } from '../lib/ui.svelte';
  import { isOnStreet } from '../lib/world/world-controller';

  interface Suggestion {
    id: string;
    label: string;
    hint: string;
    run: (el: HTMLElement) => void;
  }

  const info = $derived.by(() => {
    session.version;
    const g = session.game;
    if (!g) return null;
    const me = g.player;
    const place = g.place(me.location);
    const outdoors = isOnStreet(g);
    const atHome = !outdoors && owns(place, me.id) && place.tags.includes('home');
    const venue = !outdoors ? placeVenueKind(place, me.id) : null;
    const food = Math.round(g.stat(me.id, 'need.food'));
    const energy = Math.round(g.stat(me.id, 'need.energy'));
    const hygiene = Math.round(g.stat(me.id, 'need.hygiene'));
    const weather = weatherOver(g.world) as { id?: string; label?: string } | undefined;
    const raining = /rain|storm|drizzle/i.test(String(weather?.id ?? weather?.label ?? ''));
    const hasUmbrella = g.has(me.id, 'umbrella');
    const dishes = atHome && place.tags.includes('kitchen') ? dirtyDishesAt(g, place.id) : 0;
    const todayRoutines = todaysScheduledRoutines(g, me.id);
    const dayNum = dayOf(g.world.time) + 1;
    const opts = g.options(me.id);
    const shiftOpt = opts.find((o) => o.enabled && /^work\.(shift|clock-in|work)(\b|$)/i.test(o.actionId));
    const jobState = me.flags.job as { id?: string; owed?: number } | undefined;
    const jobDef = jobState?.id
      ? g.content.customRegistry<{ id: string; title: string; placeId: string; wagePerHour: number }>('jobs')?.get(jobState.id)
      : undefined;
    const hasJob = !!jobState || !!shiftOpt;

    const liveWorld = isWalkableWorldMode(ui.worldViewMode) && interactionModeOf(g) === 'live';

    const suggestions: Suggestion[] = [];

    if (atHome && food < 58 && place.tags.includes('kitchen')) {
      suggestions.push({
        id: 'cook',
        label: 'Cook a meal',
        hint: `Food ${food}%`,
        run: (el) => {
          if (liveWorld) {
            session.mutate((game) => {
              openKitchenPickerLive(game, game.player.id, place.id);
            });
          } else {
            ui.open('kitchen', el);
          }
        },
      });
    }
    if (atHome && energy < 40 && suggestions.length < 2) {
      suggestions.push({
        id: 'sleep',
        label: 'Sleep / Rest',
        hint: `Energy ${energy}%`,
        run: (el) => {
          if (liveWorld) {
            session.mutate((game) => {
              startBedLive(game, game.player.id, { mode: 'sleep' });
            });
          } else {
            ui.open('act', el);
          }
        },
      });
    }
    if (jobDef && me.location === jobDef.placeId && suggestions.length < 2) {
      suggestions.push({
        id: 'start-shift',
        label: 'Start Shift',
        hint: `${jobDef.title} · €${jobDef.wagePerHour}/h`,
        run: (el) => {
          if (liveWorld) {
            session.mutate((game) => {
              const p = game.place(game.player.location);
              if (p.tags.includes('cafe') || p.tags.includes('bar') || p.tags.includes('shop')) {
                startCafeBarLive(game, game.player.id, { mode: p.tags.includes('shop') ? 'shop-clerk' : 'barista' });
              } else if (p.tags.includes('office') || p.tags.includes('library') || p.tags.includes('study')) {
                startDeskLive(game, game.player.id, { mode: 'computer' });
              } else {
                startWorkstationLive(game, game.player.id);
              }
            });
          } else if (shiftOpt) {
            void session.perform(shiftOpt.key);
          } else {
            ui.open('act', el);
          }
        },
      });
    } else if (jobDef && me.location !== jobDef.placeId && suggestions.length < 2) {
      const workPlaceName = g.world.places[jobDef.placeId]?.name ?? jobDef.title;
      const travelOpt = opts.find(
        (o) =>
          o.enabled &&
          (o.actionId === 'core-life.travel' || o.actionId === 'core-life.arrive') &&
          (o.variant === jobDef.placeId || o.variant?.endsWith(`:${jobDef.placeId}`)),
      );
      suggestions.push({
        id: 'go-to-work',
        label: 'Go to Work',
        hint: workPlaceName,
        run: (el) => {
          if (travelOpt) void session.perform(travelOpt.key);
          else ui.open('act', el, { path: ['Go'] });
        },
      });
    } else if (shiftOpt && suggestions.length < 2) {
      suggestions.push({
        id: 'work-shift',
        label: 'Work Shift',
        hint: shiftOpt.label,
        run: () => void session.perform(shiftOpt.key),
      });
    } else if (!hasJob && suggestions.length < 2) {
      suggestions.push({
        id: 'find-work',
        label: 'Find Work',
        hint: 'Jobs & income',
        run: (el) => ui.openPause('jobs', el),
      });
    }
    if (raining && !hasUmbrella && suggestions.length < 2) {
      suggestions.push({
        id: 'rain',
        label: 'Raining outside',
        hint: 'Pack gear or check weather',
        run: (el) => ui.open('act', el),
      });
    }
    if (hygiene < 34 && atHome && suggestions.length < 2) {
      suggestions.push({
        id: 'wash',
        label: 'Freshen up',
        hint: `Hygiene ${hygiene}%`,
        run: (el) => {
          if (liveWorld) {
            session.mutate((game) => {
              startGroomingLive(game, game.player.id, { activity: 'shower' });
            });
          } else {
            ui.open('act', el);
          }
        },
      });
    }
    if (dishes >= 3) {
      suggestions.push({
        id: 'dishes',
        label: `Wash dishes (${dishes})`,
        hint: 'Clear sink',
        run: (el) => {
          if (liveWorld) {
            session.mutate((game) => {
              startSinkDishwashLive(game, game.player.id, place.id);
            });
          } else {
            ui.open('kitchen', el);
          }
        },
      });
    }
    if (venue && energy >= 22 && (todayRoutines.length > 0 || venue === 'gym' || venue === 'dojo') && suggestions.length < 2) {
      suggestions.push({
        id: 'train',
        label: venue === 'dojo' ? 'Dojo & Classes' : todayRoutines.length ? "Today's Workout" : 'Workout & Routines',
        hint: 'Interactive or Quick',
        run: (el) => ui.open('train', el),
      });
    }
    if (suggestions.length < 2) {
      suggestions.push({
        id: 'go',
        label: 'Explore Town (Go)',
        hint: 'Districts & venues',
        run: (el) => ui.open('act', el, { path: ['Go'] }),
      });
    }
    if (suggestions.length < 2) {
      suggestions.push({
        id: 'me',
        label: 'Skills & Profile',
        hint: 'Trees & stats',
        run: (el) => ui.openPause('me', el),
      });
    }

    return {
      dayNum,
      placeName: place.name,
      suggestions: suggestions.slice(0, 2),
    };
  });
</script>

{#if info && info.dayNum <= 3 && !ui.guideDismissed}
  <section class="guide-bar" data-testid="play-guide-bar" aria-label="Quick guide and suggested next steps">
    <div class="gb-top">
      <div class="gb-chips">
        <span class="gb-kicker">Day {info.dayNum} Guide</span>
        {#each info.suggestions as s (s.id)}
          <button type="button" class="gb-chip" onclick={(e) => s.run(e.currentTarget)}>
            <strong>{s.label}</strong>
            <span>{s.hint}</span>
          </button>
        {/each}
      </div>
      <button type="button" class="gb-dismiss" data-testid="play-guide-dismiss" onclick={() => ui.dismissGuide()} aria-label="Hide quick guide">
        Hide
      </button>
    </div>
  </section>
{/if}

<style>
  .guide-bar {
    margin: 0;
    padding: 0.26rem 0.75rem;
    border-bottom: 1px solid color-mix(in srgb, var(--sodium) 24%, var(--line));
    background: color-mix(in srgb, var(--raised) 88%, var(--sunken));
  }
  .gb-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    flex-wrap: wrap;
  }
  .gb-chips {
    display: flex;
    align-items: center;
    gap: 0.38rem;
    flex-wrap: wrap;
  }
  .gb-kicker {
    font-size: 0.7rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--sodium);
    margin-right: 0.15rem;
  }
  .gb-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 30px;
    padding: 0.22rem 0.6rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.76rem;
    cursor: pointer;
  }
  .gb-chip:hover {
    border-color: var(--sodium);
  }
  .gb-chip strong {
    font-weight: 700;
  }
  .gb-chip span {
    font-size: 0.7rem;
    color: var(--muted);
  }
  .gb-dismiss {
    min-height: 28px;
    padding: 0.16rem 0.52rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    font-size: 0.72rem;
    cursor: pointer;
  }
  .gb-dismiss:hover {
    color: var(--paper);
    border-color: var(--paper);
  }
  @media (max-width: 860px) {
    .guide-bar {
      padding: 0.22rem 0.5rem;
      margin: 0;
    }
    .gb-top {
      flex-wrap: nowrap;
    }
    .gb-chips {
      flex: 1;
      min-width: 0;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .gb-chips::-webkit-scrollbar {
      display: none;
    }
    .gb-chip,
    .gb-dismiss {
      flex: none;
      white-space: nowrap;
      min-height: 36px;
    }
  }
  @media (max-height: 440px) {
    .guide-bar {
      padding: 0.14rem 0.5rem;
    }
    .gb-chip,
    .gb-dismiss {
      min-height: 28px;
      padding: 0.12rem 0.5rem;
      font-size: 0.7rem;
    }
  }
</style>
