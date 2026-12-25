<script lang="ts">
  import { chartOf, chartRoutes, departureOf, flightFuel, flightTime, type SpaceFlight as Flight } from '@lifesim/bundled';
  import { fmtClock, fmtDay, money } from '@lifesim/engine';
  import { session } from '../lib/session.svelte';

  // The planets where they really are, and what it would take to fly to them: today, or some days from now.

  /** Whole days looked ahead. */
  let ahead = $state(0);
  let picked = $state<string | null>(null);
  const at = $derived.by(() => {
    session.version;
    return (session.game?.world.time ?? 0) + (chart0?.voyage ? 0 : ahead * 1440);
  });
  const chart0 = $derived.by(() => {
    session.version;
    return session.game ? chartOf(session.game) : null;
  });
  const chart = $derived(session.game && chart0 ? chartOf(session.game, at) : null);
  const routes = $derived.by(() => {
    session.version;
    return session.game && chart0 && !chart0.voyage ? chartRoutes(session.game, at) : [];
  });
  /** The one drawn: whichever was picked, or the first that goes round the star. */
  const route = $derived(routes.find((r) => r.to.id === picked) ?? routes.find((r) => r.path.length) ?? null);
  const plan = $derived.by(() => {
    session.version;
    const g = session.game;
    return g ? departureOf(g.world, g.player.location) : null;
  });

  /** Everything fits: a flight may swing out past the furthest planet. */
  const widest = $derived(
    Math.max(1, ...(chart?.planets.map((p) => p.far) ?? []), ...(chart?.voyage?.path ?? route?.path ?? []).map((p) => Math.hypot(p.x, p.y))),
  );
  const scale = $derived(86 / widest);
  // Up on the page is up on the chart, and planets go round the way clocks don't.
  const px = (n: number) => n * scale;
  const line = (path: { x: number; y: number }[]) => path.map((p) => `${px(p.x).toFixed(2)},${(-px(p.y)).toFixed(2)}`).join(' ');
  const ship = $derived.by(() => {
    const v = chart?.voyage;
    if (!v?.path.length) return null;
    const i = v.done * (v.path.length - 1);
    const [a, b] = [v.path[Math.floor(i)]!, v.path[Math.ceil(i)]!];
    const k = i % 1;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, i: Math.floor(i) };
  });
  const day = (t: number) => `${fmtDay(t)}, ${fmtClock(t)}`;
  const fuel = (f: Flight) => flightFuel(session.game!, session.game!.player.location, f);
  const cost = (f: Flight) => `${flightTime(f.minutes)} · ${money(fuel(f))} of fuel`;
</script>

{#if chart}
  <div class="chart" data-testid="star-chart">
    <svg viewBox="-100 -100 200 200" role="img" aria-label="{chart.star.name} and its planets, {day(at)}">
      <defs>
        <radialGradient id="star-glow">
          <stop offset="0" stop-color={chart.star.color ?? '#ffe2a8'} />
          <stop offset="0.3" stop-color={chart.star.color ?? '#ffe2a8'} stop-opacity="0.45" />
          <stop offset="1" stop-color={chart.star.color ?? '#ffe2a8'} stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle r="17" fill="url(#star-glow)" />
      <circle r="4.4" fill={chart.star.color ?? '#ffe2a8'} />
      <text class="name faint" y="11">{chart.star.name}</text>
      {#each chart.planets as p (p.id)}
        <circle class="orbit" r={px(p.far)} />
      {/each}
      {#if chart.voyage && ship}
        <polyline class="way" points={line(chart.voyage.path)} />
        {@const end = chart.voyage.path.at(-1)!}
        <circle class="meet" cx={px(end.x)} cy={-px(end.y)} r="4.6" />
        <polyline class="flown" points={line([...chart.voyage.path.slice(0, ship.i + 1), ship])} />
      {:else if route}
        <polyline class="way" points={line(route.path)} />
        {#if route.path.length}
          {@const end = route.path.at(-1)!}
          <circle class="meet" cx={px(end.x)} cy={-px(end.y)} r="4.6" />
        {/if}
      {/if}
      {#each chart.planets as p (p.id)}
        {@const about = chart.stations.filter((s) => s.around === p.id)}
        <g transform="translate({px(p.x)} {-px(p.y)})">
          {#if p.ring}<ellipse rx="5.6" ry="1.6" class="ring" style:stroke={p.ring} />{/if}
          <circle r="3.4" fill={p.color} />
          {#if chart.here === p.id}<circle class="here" r="5.4" />{/if}
          <text class="name" y="-6.5">{p.name}</text>
          {#each about as s, i (s.id)}
            <circle class="station" cx="6" cy={i * 5} r="1.2" />
            {#if chart.here === s.id}<circle class="here" cx="6" cy={i * 5} r="2.8" />{/if}
            <text class="name faint" class:left={px(p.x) < 30} class:right={px(p.x) >= 30} x={px(p.x) < 30 ? 10 : -6} y={i * 5 + 1.6}>{s.name}</text>
          {/each}
        </g>
      {/each}
      {#if ship}
        <circle class="ship" cx={px(ship.x)} cy={-px(ship.y)} r="2.2" />
      {/if}
    </svg>

    {#if chart.voyage}
      <p class="note">On the way to {chart.voyage.to}. Down on {day(chart.voyage.until)}.</p>
    {:else}
      <label class="ahead">
        <span>{ahead ? `In ${ahead} ${ahead === 1 ? 'day' : 'days'}: ${fmtDay(at)}` : 'Today'}</span>
        <input type="range" min="0" max="14" step="1" bind:value={ahead} aria-label="Days ahead" />
      </label>
      {#if routes.length}
        <ul>
          {#each routes as r (r.to.id)}
            <li>
              <button type="button" aria-pressed={route?.to.id === r.to.id} onclick={() => (picked = r.to.id)}>
                <strong>{r.to.label}</strong>
                <span>{r.now ? cost(r.now) : 'Out of reach on that day'}</span>
                {#if r.best && (!r.now || fuel(r.best) < fuel(r.now) * 0.85)}
                  <small>Best after that: {day(r.best.depart)} · {cost(r.best)}</small>
                {/if}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if plan}<p class="note">You plan to leave on {day(plan.at)}.</p>{/if}
    {/if}
  </div>
{/if}

<style>
  .chart {
    display: grid;
    gap: 0.6rem;
    padding: 0.6rem;
  }
  svg {
    width: 100%;
    max-height: min(26rem, 58vh);
    border-radius: var(--r-md);
    background: radial-gradient(circle, #141a33, #070915 75%);
  }
  .orbit {
    fill: none;
    stroke: #46517c;
    stroke-width: 0.5;
  }
  .name {
    fill: #e8ecf7;
    font-size: 5.4px;
    font-weight: 600;
    text-anchor: middle;
  }
  .faint {
    fill: #a9b4d2;
    font-weight: 400;
    font-size: 4.8px;
  }
  .left {
    text-anchor: start;
  }
  .right {
    text-anchor: end;
  }
  .way,
  .flown {
    fill: none;
    stroke: var(--sodium);
    stroke-width: 0.9;
    stroke-dasharray: 2.4 2;
  }
  .flown {
    stroke-dasharray: none;
    stroke-width: 1.3;
  }
  .meet,
  .here {
    fill: none;
    stroke: var(--sodium);
    stroke-width: 0.8;
  }
  .meet {
    stroke-dasharray: 1.6 1.4;
  }
  .ring {
    fill: none;
    stroke-width: 0.8;
  }
  .station {
    fill: #e8ecf7;
  }
  .ship {
    fill: #fff;
    stroke: var(--sodium);
    stroke-width: 0.8;
  }
  .ahead {
    display: grid;
    gap: 0.25rem;
    font-size: var(--t-sm);
  }
  .ahead input {
    width: 100%;
    accent-color: var(--sodium);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }
  li button {
    width: 100%;
    display: grid;
    gap: 0.1rem;
    text-align: left;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--sunken);
    color: var(--paper);
  }
  li button[aria-pressed='true'] {
    border-color: var(--sodium);
  }
  li span,
  .note {
    margin: 0;
    font-size: var(--t-sm);
  }
  li small {
    color: var(--muted);
    font-size: var(--t-xs);
  }
</style>
