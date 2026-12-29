<script lang="ts">
  import { COLORS, drawingsOf, MOST_WORDS, toolOf, WIDTHS } from '@lifesim/bundled';
  import { session } from '../../lib/session.svelte';
  import { paintDrawing, paintStrokes, paintWall } from '../../lib/world/drawn-walls';
  import { paintName, signLook } from '../../lib/world/sign-painting';
  import type { WallState } from '../../lib/world/wall-drawing.svelte';

  // Close up to a wall or a sign, with something to draw with: with the mouse, a finger or a pen.
  let { wall }: { wall: WallState } = $props();
  const NAMES = ['Fine', 'Thin', 'Medium', 'Wide', 'Very wide'];
  const size = $derived(wall.size);
  /** Pixels in the picture, whatever size it is shown at. */
  const px = $derived(Math.min(480, 1400 / size.w));
  const [w, h] = $derived([Math.round(size.w * px), Math.round(size.h * px)]);
  let back = $state<HTMLCanvasElement>();
  let done = $state<HTMLCanvasElement>();
  let live = $state<HTMLCanvasElement>();
  let line: [number, number][] | null = null;
  let pen = -1;
  let due = 0;
  let words = $state('');

  // The wall itself, with what others have drawn there already.
  $effect(() => {
    const c = back?.getContext('2d');
    const at = wall.at;
    if (!c || !at) return;
    const game = session.game!;
    c.clearRect(0, 0, w, h);
    if (wall.onSign) {
      const { o } = at.spot;
      const kit = o.blueprint?.kit ?? '';
      const board = o.parts.find((p) => p.board);
      c.fillStyle = board?.c ?? '#3a2f2a';
      c.fillRect(0, 0, w, h);
      const look = signLook(kit, 0, o.blueprint?.category === 'home');
      paintName(c, w, h, wall.keepName ? (o.label ?? '') : '', look, null, 0);
      return;
    }
    const { spot } = at;
    paintWall(c, w, h, spot);
    for (const d of drawingsOf(game.world)) {
      if (d.sign || d.face !== spot.face || Math.hypot(d.x - spot.x, d.z - spot.z) > (d.w + spot.w) / 2) continue;
      const along = spot.face === 'z' ? d.x - spot.x : spot.face === '-z' ? spot.x - d.x : spot.face === 'x' ? spot.z - d.z : d.z - spot.z;
      c.save();
      c.translate((along + (spot.w - d.w) / 2) * px, h - (d.y + d.h - spot.y) * px);
      paintDrawing(c, d.w * px, d.h * px, { ...d, look: toolOf(game, d.tool)?.look ?? 'brush' });
      c.restore();
    }
  });
  $effect(() => {
    const c = done?.getContext('2d');
    if (!c || !wall.tool) return;
    c.clearRect(0, 0, w, h);
    paintStrokes(c, w, h, px, wall.strokes, wall.tool.look);
    live?.getContext('2d')?.clearRect(0, 0, w, h);
  });

  function showLine() {
    due = 0;
    const c = live?.getContext('2d');
    if (!c || !wall.tool) return;
    c.clearRect(0, 0, w, h);
    if (line) paintStrokes(c, w, h, px, [{ color: wall.color, width: wall.width, points: line }], wall.tool.look, wall.strokes.length);
  }
  const at = (e: PointerEvent): [number, number] => {
    const r = live!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map((v) => Math.min(1, Math.max(0, v))) as [number, number];
  };
  function down(e: PointerEvent) {
    if (e.button !== 0 || line || wall.full) return;
    e.preventDefault();
    live!.setPointerCapture(e.pointerId);
    pen = e.pointerId;
    line = [at(e)];
    due ||= requestAnimationFrame(showLine);
  }
  function move(e: PointerEvent) {
    if (!line || e.pointerId !== pen) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const one of all.length ? all : [e]) line.push(at(one));
    due ||= requestAnimationFrame(showLine);
  }
  function up(e: PointerEvent) {
    if (!line || e.pointerId !== pen) return;
    const points = line;
    line = null;
    wall.add(points);
  }
  function keys(e: KeyboardEvent) {
    // Nobody walks off by typing while they are at it.
    if (e.key === 'Tab' || ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement | null)?.closest('.drawing'))) return;
    e.stopPropagation();
    const typing = (e.target as HTMLElement | null)?.tagName === 'INPUT';
    if (e.key === 'Escape') wall.putAway();
    else if (!typing && e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) wall.undo();
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydowncapture={keys} />

<div class="veil" data-over-stage>
  <div class="drawing" role="dialog" aria-label="Drawing on the {wall.onSign ? 'sign' : 'wall'}" data-testid="drawing-hud">
    <div class="row head">
      {#if wall.at && wall.at.tools.length > 1}
        <label>
          With
          <select value={wall.tool?.id} disabled={wall.strokes.length > 0} onchange={(e) => wall.pick(e.currentTarget.value)}>
            {#each wall.at.tools as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
          </select>
        </label>
      {:else}<strong>{wall.tool?.label}</strong>{/if}
      {#if wall.at?.sign}
        <span class="pair" role="group" aria-label="What to draw on">
          <button type="button" aria-pressed={!wall.onSign} disabled={wall.strokes.length > 0} onclick={() => wall.surface(false)}>The wall</button>
          <button type="button" aria-pressed={wall.onSign} disabled={wall.strokes.length > 0} onclick={() => wall.surface(true)}>The sign</button>
        </span>
        {#if wall.onSign}
          <label><input type="checkbox" checked={wall.keepName} onchange={(e) => wall.setKeepName(e.currentTarget.checked)} /> Keep the name</label>
        {/if}
      {/if}
      <span class="grow"></span>
      <button type="button" disabled={!wall.strokes.length} title="Undo (Ctrl+Z)" onclick={() => wall.undo()}>Undo</button>
      <button type="button" disabled={!wall.strokes.length} onclick={() => wall.clear()}>Start over</button>
    </div>
    <div class="sheet" style:aspect-ratio="{size.w} / {size.h}" style:--ratio={size.w / size.h} class:shorter={wall.asks}>
      <canvas bind:this={back} width={w} height={h} aria-hidden="true"></canvas>
      <canvas bind:this={done} width={w} height={h} aria-hidden="true"></canvas>
      <canvas
        bind:this={live}
        width={w}
        height={h}
        class="live"
        data-testid="drawing-canvas"
        aria-label="Draw here"
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
      ></canvas>
    </div>
    <div class="row">
      <div class="colors" role="group" aria-label="Colour">
        {#each wall.tool?.colors ?? [] as c (c)}
          <button
            type="button"
            class="color"
            style:background={COLORS[c]}
            aria-label="Colour {COLORS[c]}"
            aria-pressed={wall.color === c}
            onclick={() => (wall.color = c)}
          ></button>
        {/each}
      </div>
      <div class="widths" role="group" aria-label="Width">
        {#each wall.tool?.widths ?? [] as k (k)}
          <button type="button" class="width" title={NAMES[k]} aria-label={NAMES[k]} aria-pressed={wall.width === k} onclick={() => (wall.width = k)}>
            <i style:width="{4 + Math.sqrt(WIDTHS[k]!) * 40}px"></i>
          </button>
        {/each}
      </div>
      <span class="grow"></span>
      <button type="button" onclick={() => wall.putAway()}>Not now</button>
      <button type="button" class="primary" disabled={!wall.strokes.length} onclick={() => wall.finish()}>
        Done{wall.minutes ? ` (${wall.minutes} min)` : ''}
      </button>
    </div>
    {#if wall.asks}
      <form
        class="row"
        onsubmit={(e) => {
          e.preventDefault();
          void wall.ask(words);
        }}
      >
        <input
          class="words"
          type="text"
          bind:value={words}
          maxlength={MOST_WORDS}
          placeholder="a fox asleep in the snow"
          aria-label="What it should be"
        />
        {#if wall.asking}
          <span role="status">Thinking it up…</span>
          <button type="button" onclick={() => wall.stopAsking()}>Stop</button>
        {:else}
          <button
            type="submit"
            disabled={wall.begun || !words.trim()}
            title={wall.begun ? 'You have begun something yourself. Start over first.' : null}
          >
            {wall.strokes.length && !wall.begun ? 'Think of another' : 'Think it up for me'}
          </button>
        {/if}
        <small>{wall.asks.own ? `Asks your own picture AI (${wall.asks.host})` : `Sends these words to ${wall.asks.host}`}</small>
      </form>
    {/if}
    {#if wall.notice || wall.full}<p role="status">{wall.notice ?? 'There is no room for more on this one.'}</p>{/if}
  </div>
</div>

<style>
  .veil {
    position: absolute;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: rgba(12, 9, 18, 0.35);
    pointer-events: auto;
  }
  .drawing {
    display: grid;
    gap: 0.5rem;
    max-width: calc(100% - 1.5rem);
    padding: 0.6rem;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--sunken) 96%, transparent);
    color: var(--paper);
    font-size: 0.82rem;
  }
  .row,
  .pair,
  .colors,
  .widths,
  label {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  .grow {
    flex: 1;
  }
  /* As large as the window has room for, and always the shape of the wall. */
  .sheet {
    position: relative;
    justify-self: center;
    width: min(calc(100vw - 3rem), 60rem, calc((100dvh - 15rem) * var(--ratio)));
    overflow: hidden;
    border-radius: 6px;
  }
  .sheet.shorter {
    width: min(calc(100vw - 3rem), 60rem, calc((100dvh - 18.5rem) * var(--ratio)));
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .live {
    cursor: crosshair;
    touch-action: none;
  }
  .words {
    flex: 1 1 14rem;
    min-width: 0;
    padding: 0.4rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  small {
    opacity: 0.75;
  }
  .colors {
    max-width: 30rem;
    gap: 0.25rem;
  }
  button,
  select {
    padding: 0.35rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  select option {
    color: #111;
  }
  button:disabled,
  select:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button[aria-pressed='true'] {
    border-color: var(--sodium);
    box-shadow: 0 0 0 1px var(--sodium);
  }
  .color {
    width: 1.6rem;
    height: 1.6rem;
    padding: 0;
    border-color: rgba(255, 255, 255, 0.3);
    border-radius: 50%;
  }
  .color[aria-pressed='true'] {
    box-shadow:
      0 0 0 2px var(--sunken),
      0 0 0 4px var(--sodium);
  }
  .width {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
  }
  .width i {
    aspect-ratio: 1;
    border-radius: 50%;
    background: currentColor;
  }
  .primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  p {
    margin: 0;
    color: var(--sodium);
  }
  @media (pointer: coarse) {
    button {
      min-width: 40px;
      min-height: 40px;
    }
  }
</style>
