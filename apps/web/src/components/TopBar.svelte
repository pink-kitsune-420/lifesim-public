<script lang="ts">
  import { observer } from '../lib/observer.svelte';
  import { visibleNeeds } from '../lib/needs';
  import { workspace } from '../lib/workspace.svelte';
  import { buildTree, fmtClock, money, WEEKDAYS, dayOf, weekdayOf, minuteOfDay, trendOf } from '@lifesim/engine';
  import { MENU_ORDER } from '@lifesim/bundled';
  import { resolvePins } from '../lib/pins';
  import { LOOK_ICONS, pauseNotes } from '../lib/pause';
  import { session } from '../lib/session.svelte';
  import { skyAt } from '../lib/sky';
  import { ui } from '../lib/ui.svelte';

  /** A need shows as a chip only when it matters (below this). */
  const CHIP_BELOW = 35;

  const v = $derived.by(() => {
    session.version;
    const g = session.game!;
    const me = g.player;
    const t = g.world.time;
    const weather = g.world.flags.weather as { id: string; label: string; line: string } | undefined;
    const mood = g.content.derived
      .all()
      .filter((d) => d.describe)
      .map((d) => ({ id: d.id, label: d.label, value: g.derived(me.id, d.id), word: d.describe!(g.derived(me.id, d.id)) }))[0];
    const needs = visibleNeeds(g, session.needSamples).sort((a, b) => a.priority - b.priority);
    const chips = needs.filter((n) => n.priority < CHIP_BELOW / 100).map((n) => ({ ...n, worse: n.trend === 'getting worse' }));
    return {
      clock: fmtClock(t),
      day: `${WEEKDAYS[weekdayOf(t)]}, day ${dayOf(t) + 1}`,
      weather,
      money: money(g.stat(me.id, 'money')),
      sky: skyAt(minuteOfDay(t), weather?.id),
      mood,
      chips,
      attention: needs[0],
      look: g.look().look,
      unseen: pauseNotes(g).filter((n) => !session.seen.includes(n.key)).length,
      // Pinned shortcuts that can be done here and now (T-1405).
      pins: session.pins.length ? resolvePins(buildTree(g, g.options(), MENU_ORDER), session.pins) : [],
    };
  });

  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
</script>

<header class="top" style:--sky-top={v.sky.top} style:--sky-horizon={v.sky.horizon} style:--sky-ink={v.sky.ink}>
  <div class="when">
    <span class="clock">{v.clock}</span>
    <span class="day">{v.day}</span>
    {#if v.weather}
      <span class="weather"><strong>{v.weather.label}.</strong> <span class="line">{v.weather.line}</span></span>
    {/if}
  </div>
  <div class="state">
    {#if v.weather}<span class="weather-word" aria-hidden="true">{v.weather.label} ·</span>{/if}
    {#if v.mood}
      <span class="mood">
        {v.mood.label === 'Mood' ? 'Feeling' : v.mood.label}
        <strong>{v.mood.word}</strong>{#if session.showNumbers}<span class="num"> ({Math.round(v.mood.value)})</span>{/if}
      </span>
    {/if}
    {#if v.attention && !v.chips.length}<span class="attention">{v.attention.label} · {v.attention.word || v.attention.value}</span>{/if}
    <button
      class="status-control"
      aria-expanded={ui.narrow ? ui.pop?.kind === 'stats' : !!workspace.data.panels.find((p) => p.id === 'life.stats')?.open}
      onclick={(e) =>
        ui.narrow
          ? ui.open('stats', e.currentTarget)
          : workspace.update('life.stats', { open: !workspace.data.panels.find((p) => p.id === 'life.stats')?.open })}
    >
      Stats
    </button>
    {#each v.chips as c (c.id)}
      <button
        class="chip"
        class:crit={c.value < 15}
        aria-expanded={ui.pop?.kind === 'need' && ui.pop.id === c.id}
        aria-label="{c.label}: {c.word}{c.worse ? ', getting worse' : ''}. Ways to fix it"
        onclick={(e) => ui.open('need', e.currentTarget, { id: c.id })}
      >
        {cap(c.word)}{#if session.showNumbers}&nbsp;{Math.round(c.value)}{/if}
      </button>
    {/each}
    {#each v.pins as p (p.id)}
      <button class="pin" title="Pinned shortcut" onclick={() => (ui.close(), void session.perform(p.option.key))}>
        <span aria-hidden="true">★</span>
        {p.label}
      </button>
    {/each}
  </div>
  <div class="end">
    {#if observer.enabled}<button
        data-observer-private
        class="status-control"
        aria-label="Stop playtest recording"
        onclick={() => observer.setEnabled(false)}
      >
        Recording
      </button>{/if}
    <button class="status-control" data-layout-opener onclick={(e) => ui.open('layout', e.currentTarget)}>Layout</button>
    <span class="wallet"><span class="visually-hidden">Money: </span>{v.money}</span>
    <button
      class="pause"
      aria-label="{v.look.title} (pause screen){v.unseen ? `, ${v.unseen} new` : ''}"
      onclick={(e) => ui.openPause('home', e.currentTarget)}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d={LOOK_ICONS[v.look.icon] ?? LOOK_ICONS.menu} />
      </svg>
      <span class="pause-label">{v.look.title}</span>
      {#if v.unseen}<span class="badge" aria-hidden="true">{v.unseen}</span>{/if}
    </button>
  </div>
</header>

<style>
  .top {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
    padding: 0.6rem 1.5rem;
    color: var(--sky-ink);
    background: linear-gradient(180deg, var(--sky-top), var(--sky-horizon));
    transition: background 1.2s ease;
  }
  .attention {
    font-size: var(--t-sm);
  }
  .status-control {
    color: inherit;
    border: 1px solid currentColor;
    border-radius: 0.5rem;
    background: transparent;
    font-weight: 700;
    min-height: 2rem;
    padding: 0 0.5rem;
  }
  .when {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    min-width: 0;
  }
  .clock {
    font-family: var(--story);
    font-weight: 600;
    font-size: 2rem;
    line-height: 1;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
  }
  .day {
    font-weight: 700;
    white-space: nowrap;
  }
  .weather {
    font-size: var(--t-sm);
    min-width: 0;
  }
  .state {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .weather-word {
    display: none;
    font-size: var(--t-sm);
    font-weight: 700;
  }
  .mood {
    font-size: var(--t-sm);
    white-space: nowrap;
  }
  .chip {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0 0.75rem;
    min-height: 2rem;
    border-radius: 99px;
    border: 0;
    background: #1c2029;
    color: #f0c46a;
    white-space: nowrap;
  }
  .pin {
    font-size: var(--t-xs);
    font-weight: 700;
    padding: 0 0.75rem;
    min-height: 2rem;
    border-radius: 99px;
    border: 1px solid rgb(28 32 41 / 0.35);
    background: rgb(255 255 255 / 0.45);
    color: #1c2029;
    white-space: nowrap;
  }
  .chip.crit {
    color: #ff9a85;
  }
  .end {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-left: auto;
  }
  .wallet {
    font-weight: 700;
    font-size: 1.125rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .pause {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 700;
    color: var(--paper);
    background: #1c2029;
    border: 0;
    border-radius: 10px;
    padding: 0 0.9rem;
    min-height: 2.75rem;
  }
  .badge {
    position: absolute;
    top: -6px;
    right: -6px;
    min-width: 20px;
    height: 20px;
    border-radius: 10px;
    background: var(--sodium);
    color: #1c2029;
    font-size: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 5px;
  }
  @media (max-width: 860px) {
    .end {
      gap: 0.35rem;
    }
    .status-control {
      font-size: var(--t-xs);
    }
    .day {
      font-size: var(--t-sm);
    }
    .when {
      gap: 0.35rem;
    }
    .top {
      padding: 0.5rem 1rem;
      padding-top: calc(0.5rem + env(safe-area-inset-top));
      gap: 0.35rem 0.6rem;
    }
    .clock {
      font-size: 1.6rem;
    }
    .weather {
      display: none;
    }
    .weather-word {
      display: inline;
    }
    .end {
      order: 2;
    }
    .state {
      order: 3;
      width: 100%;
    }
    .pause {
      padding-inline: 0.65rem;
      gap: 0.3rem;
      font-size: var(--t-sm);
    }
  }
  @media (max-width: 520px) {
    .when {
      flex-direction: column;
      gap: 0;
    }
    .day {
      font-size: var(--t-xs);
    }
  }
</style>
