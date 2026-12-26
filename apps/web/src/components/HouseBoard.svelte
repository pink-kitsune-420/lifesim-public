<script lang="ts">
  import {
    BUILDING,
    DEEPEST,
    drawingOf,
    estimate,
    HOUSE_CELL,
    HOUSE_EXTRAS,
    HOUSE_SLOTS,
    housesHere,
    LEAST,
    MOST_FLOORS,
    newHouse,
    partBook,
    partsFor,
    readyPlans,
    resized,
    sideLength,
    standing,
    tidyPlan,
    USE_NAMES,
    WIDEST,
    wontDo,
    type HousePlan,
    type HouseSide,
    type HouseSlot,
    type Opening,
    type RoomUse,
  } from '@lifesim/bundled';
  import { money } from '@lifesim/engine';
  import { untrack } from 'svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { resolveRenderStyleFromRender } from '../lib/rig3d/render-styles';
  import { session } from '../lib/session.svelte';
  import { worldStyleOf } from '../lib/world/world-style';
  import { ui } from '../lib/ui.svelte';
  import { drawnHouse } from '../lib/world/house-scene';
  import { hashText } from '../lib/world/prop-parts';
  import Pop from './Pop.svelte';
  import { paintOutdoorObject } from './world/prop-paint-2d';
  import { spinAbout } from './world/paint-spin-2d';

  // The drawing board: squares of ground with rooms on them, openings in the walls round the outside, what each part is
  // made of, and at once what it would look like, whether it would stand, and what it comes to.

  const game = session.game!;
  const who = game.player.id;
  const ready = readyPlans(game);
  const here = housesHere(game, who)[0];
  const copy = (p: HousePlan): HousePlan => structuredClone($state.snapshot(p) as HousePlan);
  let plan = $state<HousePlan>(copy(drawingOf(game, who) ?? here?.plan ?? ready[0]!.plan));
  let level = $state(0);
  let brush = $state(untrack(() => plan.floors[0]![0]![0]!));
  let from = $state<{ x: number; z: number } | null>(null);
  let over = $state<{ x: number; z: number } | null>(null);

  const NAMES: Record<HouseSlot, string> = { footing: 'Foundation', floor: 'Floors', wall: 'Outer walls', inner: 'Inner walls', roof: 'Roof', gutter: 'Gutters', stairs: 'Stairs', chimney: 'Chimney', wiring: 'Wiring', plumbing: 'Pipes' }; // prettier-ignore
  const TINT: Record<RoomUse, string> = { living: '#d9a45f', kitchen: '#7fa66a', bedroom: '#7c8fc4', bathroom: '#63a9b8', study: '#a884b8', workshop: '#b5735a', hall: '#9a9a8c' }; // prettier-ignore
  const USES = Object.keys(USE_NAMES) as RoomUse[];
  const CELLS = $derived(plan.floors[level]!.flatMap((row, z) => [...row].map((key, x) => ({ key, x, z }))));
  const letters = $derived([...new Set(plan.floors[level]!.join(''))]);
  const fault = $derived(wontDo(game, plan));
  const sums = $derived(fault ? null : estimate(game, newHouse(game, who, { x: 0, z: 0, district: '' }, copy(plan))));
  const strain = $derived(fault ? 0 : Math.max(...standing(plan, partBook(game)).strain.values()));
  const saved = $derived.by(() => {
    session.version;
    return JSON.stringify(drawingOf(game, who)) === JSON.stringify(plan);
  });
  const slots = $derived(HOUSE_SLOTS.filter((s) => partsFor(game, s).length && (s !== 'stairs' || plan.floors.length > 1)));

  const nameOf = (key: string) => {
    const use = plan.rooms[key]!;
    const same = Object.keys(plan.rooms).filter((k) => plan.rooms[k] === use);
    return same.length > 1 ? `${USE_NAMES[use]} ${same.indexOf(key) + 1}` : USE_NAMES[use];
  };
  function set(next: HousePlan) {
    plan = tidyPlan(next);
    level = Math.min(level, plan.floors.length - 1);
    if (!plan.floors[level]!.join('').includes(brush) && !plan.rooms[brush]) brush = plan.floors[level]![0]![0]!;
  }
  const spare = (taken: Iterable<string>): string => {
    const used = new Set(taken);
    return [...'abcdefghijklmnopqrstuvwxyz'].find((k) => !used.has(k))!;
  };
  function start(p: HousePlan) {
    level = 0;
    plan = copy(p);
    brush = plan.floors[0]![0]![0]!;
  }
  function size(w: number, d: number) {
    set(resized(copy(plan), w, d));
  }
  function floors(n: number) {
    const next = copy(plan);
    if (n < next.floors.length) {
      next.floors.length = n;
      next.open = Object.fromEntries(Object.entries(next.open).filter(([k]) => Number(k[0]) < n)) as HousePlan['open'];
    } else {
      // The same rooms again, so that every wall upstairs has one under it.
      const as = new Map<string, string>();
      const rows = next.floors[0]!.map((row) =>
        [...row]
          .map((key) => {
            if (!as.has(key)) {
              const to = spare([...Object.keys(next.rooms)]);
              as.set(key, to);
              next.rooms[to] = 'bedroom';
            }
            return as.get(key)!;
          })
          .join(''),
      );
      next.floors.push(rows);
      for (const [k, o] of Object.entries(next.open)) if (k.startsWith('0:') && o !== 'door') next.open[`1${k.slice(1)}`] = o;
    }
    set(next);
    if (n > 1) level = n - 1;
    brush = plan.floors[level]![0]![0]!;
  }
  function addRoom() {
    const key = spare(Object.keys(plan.rooms));
    plan.rooms[key] = 'bedroom';
    brush = key;
  }
  const within = (c: { x: number; z: number }) =>
    !!from &&
    !!over &&
    c.x >= Math.min(from.x, over.x) &&
    c.x <= Math.max(from.x, over.x) &&
    c.z >= Math.min(from.z, over.z) &&
    c.z <= Math.max(from.z, over.z);
  function paint(cells: { x: number; z: number }[]) {
    const next = copy(plan);
    const used = next.rooms[brush];
    if (!used) return;
    next.floors[level] = next.floors[level]!.map((row, z) =>
      [...row].map((key, x) => (cells.some((c) => c.x === x && c.z === z) ? brush : key)).join(''),
    );
    // The same room can't be upstairs as well.
    next.floors = next.floors.map((rows, l) =>
      l === level ? rows : rows.map((r) => r.replaceAll(brush, rows.join('').replaceAll(brush, '')[0] ?? brush)),
    );
    set(next);
  }
  function drop() {
    if (from && over) paint(CELLS.filter(within));
    from = over = null;
  }
  const ORDER: (Opening | null)[] = [null, 'window', 'wide', 'door'];
  function openUp(key: string) {
    const next = copy(plan);
    const may = level ? ORDER.slice(0, 3) : ORDER;
    const now = may[(may.indexOf(next.open[key] ?? null) + 1) % may.length];
    if (now) next.open[key] = now;
    else delete next.open[key];
    set(next);
  }
  function make(slot: HouseSlot, id: string) {
    const next = copy(plan);
    if (id) next.parts[slot] = id;
    else delete next.parts[slot];
    set(next);
  }
  function keep() {
    session.mutate((g) => g.emit('building.drawing', { who, plan: copy(plan) }));
  }

  /** One square on the board. */
  const U = 40;
  const walls = $derived(
    (['n', 'e', 's', 'w'] as HouseSide[]).flatMap((side) =>
      Array.from({ length: sideLength(plan, side) }, (_, i) => {
        const flat = side === 'n' || side === 's';
        const [x, y] = [flat ? i * U : side === 'w' ? 0 : plan.w * U, flat ? (side === 'n' ? 0 : plan.d * U) : i * U];
        const key = `${level}:${side}:${i}`;
        return { key, flat, x, y, is: plan.open[key] ?? null, side, i };
      }),
    ),
  );
  const SIDES = { n: 'Back', e: 'East', s: 'Front', w: 'West' };
  const SAYS = { window: 'a window', wide: 'a wide window', door: 'a door' };

  let canvas = $state<HTMLCanvasElement>();
  let turn = $state(-0.5);
  const style = $derived(resolveRenderStyleFromRender(currentArtStyle().render));
  $effect(() => {
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const [w, h] = [canvas.clientWidth * devicePixelRatio, canvas.clientHeight * devicePixelRatio];
    Object.assign(canvas, { width: w, height: h });
    const o = drawnHouse(game, copy(plan), hashText('board'));
    const s = Math.min(w / (Math.hypot(o.w, o.d) + 1.6), h / (o.h * 0.95 + Math.hypot(o.w, o.d) * 0.36 + 0.8));
    ctx.clearRect(0, 0, w, h);
    const proj = { s, ox: w / 2, oy: h - (Math.hypot(o.w, o.d) * 0.17 + 0.5) * s, kz: 0.34, ky: 0.94 };
    paintOutdoorObject(
      ctx,
      o,
      proj,
      { ink: style.lineArt.lineArtAmount > 0.1 ? style.lineArt.inkColor : null, daylight: 1, style: worldStyleOf(style) },
      0,
      spinAbout(turn, 0, 0),
    );
  });
</script>

<Pop title="Drawing board" sub="A house, on paper first" wide>
  <div class="board" data-testid="house-board">
    <div class="row" role="group" aria-label="Start from">
      {#each ready as r (r.ready.id)}
        <button type="button" title={r.ready.description} onclick={() => start(r.plan)}>{r.ready.label}</button>
      {/each}
      {#if here}<button type="button" onclick={() => start(here.plan)}>{here.name}</button>{/if}
    </div>

    <div class="cols">
      <section aria-label="Plan">
        <div class="row">
          {#each [['wide', plan.w, LEAST, WIDEST, (n: number) => size(n, plan.d)], ['deep', plan.d, LEAST, DEEPEST, (n: number) => size(plan.w, n)]] as const as [what, n, least, most, go] (what)}
            <span class="step">
              <button type="button" aria-label="Less {what}" disabled={n <= least} onclick={() => go(n - 1)}>−</button>
              <b>{n * HOUSE_CELL} m {what}</b>
              <button type="button" aria-label="More {what}" disabled={n >= most} onclick={() => go(n + 1)}>+</button>
            </span>
          {/each}
          {#each plan.floors as _, l (l)}
            <button type="button" aria-pressed={level === l} onclick={() => ((level = l), (brush = plan.floors[l]![0]![0]!))}>
              {l ? 'Upstairs' : 'Ground floor'}
            </button>
          {/each}
          {#if plan.floors.length < MOST_FLOORS}<button type="button" onclick={() => floors(plan.floors.length + 1)}>Add a floor</button>
          {:else}<button type="button" onclick={() => floors(plan.floors.length - 1)}>Take it off again</button>{/if}
        </div>
        <svg viewBox="-12 -12 {plan.w * U + 24} {plan.d * U + 34}" role="group" aria-label="Floor plan" onpointerup={drop} onpointerleave={drop}>
          {#each CELLS as c (`${c.x}:${c.z}`)}
            {@const lit = within(c)}
            <rect
              class="cell"
              role="button"
              tabindex="0"
              aria-label="Square {c.x + 1}, {c.z + 1}: {nameOf(c.key)}"
              x={c.x * U}
              y={c.z * U}
              width={U}
              height={U}
              fill={TINT[plan.rooms[lit ? brush : c.key] ?? 'hall']}
              fill-opacity={lit ? 0.95 : 0.7}
              onpointerdown={(e) => {
                (e.target as Element).releasePointerCapture?.(e.pointerId);
                from = over = { x: c.x, z: c.z };
              }}
              onpointerenter={() => from && (over = { x: c.x, z: c.z })}
              onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), paint([c]))}
            />
            {#if plan.floors[level]![c.z]![c.x + 1] !== undefined && plan.floors[level]![c.z]![c.x + 1] !== c.key}<line
                class="inner"
                x1={(c.x + 1) * U}
                x2={(c.x + 1) * U}
                y1={c.z * U}
                y2={(c.z + 1) * U}
              />{/if}
            {#if plan.floors[level]![c.z + 1] && plan.floors[level]![c.z + 1]![c.x] !== c.key}<line
                class="inner"
                x1={c.x * U}
                x2={(c.x + 1) * U}
                y1={(c.z + 1) * U}
                y2={(c.z + 1) * U}
              />{/if}
          {/each}
          {#each letters as key (key)}
            {@const mine = CELLS.filter((c) => c.key === key)}
            {@const x = (mine.reduce((n, c) => n + c.x + 0.5, 0) / mine.length) * U}
            {@const y = (mine.reduce((n, c) => n + c.z + 0.5, 0) / mine.length) * U}
            <text {x} y={y + 2}>{nameOf(key)}</text>
          {/each}
          {#each walls as w (w.key)}
            <g
              class="wall"
              role="button"
              tabindex="0"
              aria-label="{SIDES[w.side]} wall, part {w.i + 1}: {w.is ? SAYS[w.is] : 'closed'}"
              onclick={() => openUp(w.key)}
              onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openUp(w.key))}
            >
              <rect class="grab" x={w.x - (w.flat ? 0 : 8)} y={w.y - (w.flat ? 8 : 0)} width={w.flat ? U : 16} height={w.flat ? 16 : U} />
              <rect class="solid" x={w.x - (w.flat ? 0 : 2.5)} y={w.y - (w.flat ? 2.5 : 0)} width={w.flat ? U : 5} height={w.flat ? 5 : U} />
              {#if w.is}
                {@const long = w.is === 'wide' ? 28 : w.is === 'door' ? 14 : 16}
                <rect
                  class={w.is}
                  x={w.flat ? w.x + (U - long) / 2 : w.x - 3.5}
                  y={w.flat ? w.y - 3.5 : w.y + (U - long) / 2}
                  width={w.flat ? long : 7}
                  height={w.flat ? 7 : long}
                />
              {/if}
            </g>
          {/each}
          <text class="front" x={(plan.w * U) / 2} y={plan.d * U + 18}>Front</text>
        </svg>
        <p class="hint">Pick a room, then drag over the squares it should have. Click an outer wall to open it: window, wide window, door.</p>
        <ul class="rooms">
          {#each [...letters, ...(letters.includes(brush) ? [] : [brush])] as key (key)}
            <li class:on={brush === key}>
              <button
                type="button"
                aria-pressed={brush === key}
                aria-label="Draw {nameOf(key)}"
                style:background={TINT[plan.rooms[key]!]}
                onclick={() => (brush = key)}
              ></button>
              <select
                aria-label="What {nameOf(key)} is"
                value={plan.rooms[key]}
                onchange={(e) => ((plan.rooms[key] = e.currentTarget.value as RoomUse), (brush = key))}
              >
                {#each USES as u (u)}<option value={u}>{USE_NAMES[u]}</option>{/each}
              </select>
            </li>
          {/each}
          <li><button type="button" class="add" onclick={addRoom}>Another room</button></li>
        </ul>
      </section>

      <section aria-label="What it becomes">
        <canvas bind:this={canvas} aria-label="The finished house"></canvas>
        <label class="turn">Walk round it <input type="range" min="-3.14" max="3.14" step="0.05" bind:value={turn} /></label>
        <ul class="parts">
          {#each slots as slot (slot)}
            {@const choices = partsFor(game, slot)}
            {@const now = choices.find((p) => p.id === plan.parts[slot])}
            <li>
              <label>
                <span>{NAMES[slot]}</span>
                <select value={plan.parts[slot] ?? ''} onchange={(e) => make(slot, e.currentTarget.value)}>
                  {#if HOUSE_EXTRAS.includes(slot)}<option value="">None</option>{/if}
                  {#each choices as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
                </select>
              </label>
              <small>{now?.description ?? 'The house can do without.'}</small>
            </li>
          {/each}
        </ul>
      </section>
    </div>

    <footer>
      {#if fault}<p class="bad" role="status">{fault}</p>
      {:else if sums}
        <p role="status">
          <b>It will stand.</b> The hardest worked part carries {Math.round(strain * 100)}% of what it could. About {Math.round(sums.hours)} hours of work
          for one person{sums.goods ? `, ${money(sums.goods)} of material` : ''}{sums.hire ? `, and ${money(sums.hire)} more to have it built` : ''}.
          {#if game.stat(who, BUILDING) < 15}Your first walls won’t be your best.{/if}
        </p>
      {/if}
      <span class="row">
        <button type="button" class="primary" disabled={saved} onclick={keep}>{saved ? 'Kept' : 'Keep this drawing'}</button>
        <button type="button" onclick={() => ui.close()}>Done</button>
      </span>
      <small>Take it outside town to a level piece of land, and start there.</small>
    </footer>
  </div>
</Pop>

<style>
  .board {
    display: grid;
    gap: 0.8rem;
    font-size: 0.85rem;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  button,
  select {
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--sunken);
    color: inherit;
    font: inherit;
  }
  button:not(:disabled) {
    cursor: pointer;
  }
  button[aria-pressed='true'],
  button.primary:not(:disabled) {
    border-color: var(--sodium);
  }
  button:disabled {
    opacity: 0.55;
  }
  .step {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  svg {
    display: block;
    width: 100%;
    max-height: 21rem;
    margin-top: 0.5rem;
    touch-action: none;
    user-select: none;
  }
  .cell {
    cursor: crosshair;
    stroke: rgba(255, 255, 255, 0.14);
    stroke-width: 0.6;
  }
  .cell:focus-visible,
  .wall:focus-visible .solid {
    outline: none;
    stroke: var(--sodium);
    stroke-width: 2;
  }
  .inner {
    stroke: #2b2521;
    stroke-width: 2.4;
    pointer-events: none;
  }
  .wall {
    cursor: pointer;
  }
  .grab {
    fill: transparent;
  }
  .solid {
    fill: #2b2521;
  }
  .wall:hover .solid {
    fill: var(--sodium);
  }
  .window,
  .wide {
    fill: #a9d6ec;
    stroke: #2b2521;
  }
  .door {
    fill: #c9824b;
    stroke: #2b2521;
  }
  svg text {
    fill: #17120f;
    font-size: 7px;
    font-weight: 600;
    text-anchor: middle;
    pointer-events: none;
  }
  svg .front {
    fill: var(--muted);
    font-weight: 400;
  }
  .hint,
  small {
    color: var(--muted);
    font-size: 0.75rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rooms {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .rooms li {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.15rem;
    border: 1px solid transparent;
    border-radius: 9px;
  }
  .rooms li.on {
    border-color: var(--sodium);
  }
  .rooms li > button:not(.add) {
    width: 1.7rem;
    height: 1.7rem;
    padding: 0;
  }
  canvas {
    display: block;
    width: 100%;
    height: 13rem;
    border-radius: 10px;
    background: linear-gradient(#a9cfe4 0 62%, #86ae70 62%);
  }
  .turn {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0.4rem 0;
    color: var(--muted);
  }
  .turn input {
    flex: 1;
  }
  .parts {
    display: grid;
    gap: 0.4rem;
  }
  .parts label {
    display: grid;
    grid-template-columns: 6.5rem 1fr;
    align-items: center;
    gap: 0.4rem;
  }
  footer {
    display: grid;
    gap: 0.4rem;
    position: sticky;
    bottom: -1px;
    padding: 0.6rem 0;
    border-top: 1px solid var(--line);
    background: var(--asphalt);
  }
  footer p {
    margin: 0;
  }
  .bad {
    color: var(--bad, #ef7d6a);
  }
  @media (max-width: 760px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (pointer: coarse) {
    button,
    select {
      min-height: 44px;
    }
    .rooms li > button:not(.add) {
      width: 44px;
      height: 44px;
    }
  }
</style>
