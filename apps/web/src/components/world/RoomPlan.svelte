<script lang="ts">
  import { arranger } from '../../lib/world/room-arrange.svelte';
  import type { StandingPiece } from '../../lib/world/arranged-room';

  // The room from above, to scale. The same draft as in the world: what moves here moves there.
  let svg = $state<SVGSVGElement | null>(null);
  const { w, d, inset, doors, built = [] } = $derived(arranger.space);
  const PAD = 0.35;
  const shown = $derived(
    arranger.pieces
      .filter((p) => !p.hidden)
      // What lies on the floor first, and what stands on something last.
      .sort((a, b) => (a.h < 0.1 ? 0 : 1) - (b.h < 0.1 ? 0 : 1) || (a.y ?? 0) - (b.y ?? 0) || b.w * b.d - a.w * a.d),
  );
  const poseOf = (p: StandingPiece) => (p.key === arranger.selected && arranger.pose ? arranger.pose : p);
  const at = (e: PointerEvent) => {
    const m = svg!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x, z: p.y };
  };
  /** Along its longer side, and never upside down. */
  const upright = (turn: number, deep: boolean) => {
    const seen = (((deep ? 90 : 0) - turn) % 180) + (((deep ? 90 : 0) - turn) % 180 <= -90 ? 180 : 0);
    return (seen > 90 ? seen - 180 : seen) + turn;
  };
  const cm = (m: number) => Math.round(m * 100);
  function grab(e: PointerEvent, p: StandingPiece) {
    e.stopPropagation();
    arranger.select(p.key);
    if (p.fixed) return;
    svg?.setPointerCapture(e.pointerId);
    arranger.grab(0, at(e));
  }
  function key(e: KeyboardEvent, p: StandingPiece) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      arranger.select(arranger.selected === p.key ? null : p.key);
    } else if (arranger.selected === p.key && arranger.press(e, true)) e.stopPropagation();
  }
  const it = $derived(arranger.chosen);
  const pose = $derived(arranger.pose);
  const number = (e: Event) => Number((e.currentTarget as HTMLInputElement).value);
</script>

<div class="room-plan" data-testid="room-plan">
  <svg
    bind:this={svg}
    viewBox="{-w / 2 - PAD} {-d / 2 - PAD} {w + PAD * 2} {d + PAD * 2}"
    role="group"
    aria-label="{arranger.name} from above, {w.toFixed(1)} by {d.toFixed(1)} metres"
    onpointerdown={() => arranger.miss()}
    onpointermove={(e) => arranger.dragging && arranger.drag(at(e))}
    onpointerup={() => arranger.drop()}
    onpointercancel={() => arranger.drop()}
  >
    <rect class="wall" x={-w / 2 - 0.1} y={-d / 2 - 0.1} width={w + 0.2} height={d + 0.2} rx="0.04" />
    <rect class="floor" x={-w / 2 + inset} y={-d / 2 + inset} width={w - inset * 2} height={d - inset * 2} />
    {#each Array.from({ length: Math.ceil(w) - 1 }, (_, i) => i + 1) as i (i)}<line
        class="metre"
        x1={-w / 2 + i}
        x2={-w / 2 + i}
        y1={-d / 2}
        y2={d / 2}
      />{/each}
    {#each Array.from({ length: Math.ceil(d) - 1 }, (_, i) => i + 1) as i (i)}<line
        class="metre"
        y1={-d / 2 + i}
        y2={-d / 2 + i}
        x1={-w / 2}
        x2={w / 2}
      />{/each}
    {#each built as b, i (i)}
      {#if !b.way}
        <g class="built">
          <rect x={b.x - b.w / 2} y={b.z - b.d / 2} width={b.w} height={b.d} />
          <text x={b.x} y={b.z} font-size="0.18">{b.label}</text>
        </g>
      {/if}
    {/each}
    {#each doors as door, i (i)}
      <circle class="door" cx={Math.max(-w / 2, Math.min(w / 2, door.x))} cy={Math.max(-d / 2, Math.min(d / 2, door.z))} r="0.28">
        <title>Door</title>
      </circle>
    {/each}
    {#each shown as p (p.key)}
      {@const q = poseOf(p)}
      {@const deep = Math.max(p.d, 0.08)}
      <g
        class="piece"
        class:fixed={p.fixed}
        class:flat={p.h < 0.1}
        class:chosen={p.key === arranger.selected}
        transform="translate({q.x} {q.z}) rotate({-q.turn})"
        role="button"
        tabindex={p.fixed ? -1 : 0}
        aria-pressed={p.key === arranger.selected}
        aria-label={p.fixed ? `${p.label}, part of the building` : p.label}
        onpointerdown={(e) => grab(e, p)}
        onkeydown={(e) => key(e, p)}
      >
        <rect x={-p.w / 2} y={-deep / 2} width={p.w} height={deep} rx="0.05" />
        {#if !p.fixed && p.h >= 0.1}<line class="front" x1={-p.w * 0.3} x2={p.w * 0.3} y1={deep / 2 - 0.05} y2={deep / 2 - 0.05} />{/if}
        {#if Math.max(p.w, deep) > 0.6}
          <text
            transform="rotate({upright(q.turn, p.w < deep)})"
            font-size={Math.min(0.2, Math.min(p.w, deep) * 0.7, (Math.max(p.w, deep) / p.label.length) * 1.5)}
          >
            {p.label}
          </text>
        {/if}
      </g>
    {/each}
    {#each arranger.lines as l, i (i)}
      {#if l.x !== undefined}<line class="snap" x1={l.x} x2={l.x} y1={-d / 2} y2={d / 2} />{/if}
      {#if l.z !== undefined}<line class="snap" y1={l.z} y2={l.z} x1={-w / 2} x2={w / 2} />{/if}
    {/each}
  </svg>
  {#if it && pose}
    <div class="numbers">
      <label>
        From the left <input type="number" step="1" value={cm(pose.x + w / 2)} onchange={(e) => arranger.moveTo({ x: number(e) / 100 - w / 2 })} /> cm
      </label>
      <label>
        From the back <input type="number" step="1" value={cm(pose.z + d / 2)} onchange={(e) => arranger.moveTo({ z: number(e) / 100 - d / 2 })} /> cm
      </label>
      <label>
        Turned <input
          type="number"
          step="1"
          value={Math.round(pose.turn * 10) / 10}
          disabled={!!it.wall}
          onchange={(e) => arranger.moveTo({ turn: number(e) })}
        /> °
      </label>
      <span class="size">{cm(it.w)} × {cm(it.d)} cm</span>
    </div>
  {/if}
</div>

<style>
  .room-plan {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  svg {
    width: 100%;
    max-height: min(46vh, 24rem);
    touch-action: none;
    user-select: none;
  }
  .wall {
    fill: var(--line);
  }
  .floor {
    fill: var(--sunken);
  }
  .metre {
    stroke: var(--line);
    stroke-width: 0.008;
    opacity: 0.6;
  }
  .door {
    fill: color-mix(in srgb, var(--sodium) 45%, transparent);
  }
  .built rect {
    fill: color-mix(in srgb, var(--line) 55%, transparent);
  }
  .built {
    pointer-events: none;
  }
  .piece {
    cursor: grab;
  }
  .piece rect {
    fill: #64748b;
    stroke: #cbd5e1;
    stroke-width: 0.02;
  }
  .piece.flat rect {
    fill: color-mix(in srgb, #64748b 35%, transparent);
    stroke-dasharray: 0.08 0.05;
  }
  .piece.fixed {
    cursor: default;
    opacity: 0.5;
  }
  .piece.chosen rect {
    fill: color-mix(in srgb, var(--sodium) 55%, #334155);
    stroke: var(--sodium);
    stroke-width: 0.045;
  }
  .piece:focus-visible {
    outline: none;
  }
  .piece:focus-visible rect {
    stroke: #fff;
    stroke-width: 0.05;
  }
  .front {
    stroke: #f8fafc;
    stroke-width: 0.035;
    stroke-linecap: round;
  }
  text {
    fill: #f8fafc;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    font-weight: 600;
  }
  .snap {
    stroke: var(--sodium);
    stroke-width: 0.02;
    stroke-dasharray: 0.1 0.06;
  }
  .numbers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 0.8rem;
    align-items: center;
  }
  .numbers label {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  input {
    width: 4.4rem;
    padding: 0.2rem 0.35rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--sunken);
    color: var(--paper);
    font-size: 0.78rem;
  }
  .size {
    color: var(--muted);
  }
  @media (pointer: coarse) {
    input {
      min-height: 44px;
      font-size: 1rem;
    }
  }
  @media (max-width: 640px) {
    svg {
      max-height: 27vh;
    }
    .numbers {
      flex-wrap: nowrap;
    }
    .numbers label {
      flex: 1;
      flex-wrap: wrap;
      font-size: 0.72rem;
    }
    .size {
      display: none;
    }
  }
</style>
