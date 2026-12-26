<script lang="ts">
  import { PAINT_SWATCHES, STOREYS, type FrameKind } from '@lifesim/bundled';
  import type { StreetState } from '../../lib/world/street.svelte';
  import type { BuildMode } from '../../lib/world/house-build.svelte';

  let { street }: { street: StreetState } = $props();
  const build = $derived(street.build);
  const cur = $derived(build.cursor);
  const parts = $derived(build.active ? build.partChoices() : []);

  const MODES: { id: BuildMode; label: string }[] = [
    { id: 'place', label: 'Place' },
    { id: 'work', label: 'Work' },
    { id: 'remove', label: 'Remove' },
    { id: 'paint', label: 'Paint' },
  ];

  const PIECES: { label: string; kind: FrameKind; opening?: 'none' | 'door' | 'window' | 'wide' }[] = [
    { label: 'Footing', kind: 'footing' },
    { label: 'Floor', kind: 'floor' },
    { label: 'Wall', kind: 'wall', opening: 'none' },
    { label: 'Door', kind: 'wall', opening: 'door' },
    { label: 'Window', kind: 'wall', opening: 'window' },
    { label: 'Wide win.', kind: 'wall', opening: 'wide' },
    { label: 'Low wall', kind: 'low' },
    { label: 'Post', kind: 'post' },
    { label: 'Beam', kind: 'beam' },
    { label: 'Stairs', kind: 'stairs' },
    { label: 'Ladder', kind: 'ladder' },
    { label: 'Roof', kind: 'roof' },
  ];

  const levelLabel = (lvl: number, kind: FrameKind): string => {
    if (kind === 'roof' && lvl >= 1) return lvl === 1 ? 'Roof (L1)' : `Roof (L${lvl})`;
    return lvl === 0 ? 'Ground' : lvl === 1 ? '2nd floor' : `Floor ${lvl + 1}`;
  };
  const dirLabel = (d: number) => ['N', 'E', 'S', 'W'][d % 4]!;
  const actLabel = $derived(build.mode === 'place' ? 'Place' : build.mode === 'work' ? 'Do step' : build.mode === 'remove' ? 'Take out' : 'Paint');
  const canAct = $derived(!!cur && !cur.reason && (build.mode !== 'place' || !!cur.piece) && (build.mode === 'place' || !!cur.targetId));
  const stepPct = $derived(cur?.stepInfo ? Math.round(cur.stepInfo.progress * 100) : 0);
</script>

<div class="build-hud" data-testid="build-hud" role="region" aria-label="Build by hand">
  <div class="row head">
    <div class="tabs" role="tablist" aria-label="Build mode">
      {#each MODES as m (m.id)}
        <button type="button" role="tab" aria-selected={build.mode === m.id} class:active={build.mode === m.id} onclick={() => build.setMode(m.id)}>
          {m.label}
        </button>
      {/each}
    </div>
    <div class="level">
      <button
        type="button"
        aria-label="Lower level"
        disabled={build.level <= (build.kind === 'roof' ? 1 : 0)}
        onclick={() => build.setLevel(build.level - 1)}
      >
        −
      </button>
      <span>{levelLabel(build.level, build.kind)}</span>
      <button
        type="button"
        aria-label="Upper level"
        disabled={build.level >= (build.kind === 'footing' ? 0 : build.kind === 'roof' ? STOREYS : STOREYS - 1)}
        onclick={() => build.setLevel(build.level + 1)}
      >
        +
      </button>
    </div>
    <button type="button" class="done" onclick={() => build.close()}>Done <span class="kbd">[Esc]</span></button>
  </div>

  {#if build.mode === 'place'}
    <div class="row palette" role="group" aria-label="Piece type">
      {#each PIECES as p (`${p.kind}:${p.opening ?? ''}`)}
        {@const on = build.kind === p.kind && (p.kind !== 'wall' || build.opening === (p.opening ?? 'none'))}
        <button type="button" class:active={on} onclick={() => build.setKind(p.kind, p.opening ?? 'none')}>{p.label}</button>
      {/each}
    </div>
    <div class="row sub">
      {#if parts.length > 1}
        <label class="mat">
          <span>Material</span>
          <select value={build.partId} onchange={(e) => build.setPart((e.currentTarget as HTMLSelectElement).value)}>
            {#each parts as pt (pt.id)}
              <option value={pt.id}>{pt.label}</option>
            {/each}
          </select>
        </label>
      {:else if parts[0]}
        <span class="chip">{parts[0].label}</span>
      {/if}
      <button type="button" onclick={() => build.rotate()}>Turn ({dirLabel(build.dir)}) <span class="kbd">[R]</span></button>
      {#if build.kind === 'roof'}
        <button type="button" class:active={build.pitched} onclick={() => build.togglePitched()}>
          {build.pitched ? 'Pitched' : 'Flat'}
        </button>
      {/if}
    </div>
  {:else if build.mode === 'work'}
    {#if cur?.stepInfo}
      {@const info = cur.stepInfo}
      <div class="step-box">
        <div class="step-head">
          <strong>{info.method.label}</strong>
          <span>Step {info.stepIndex + 1}/{info.totalSteps} · {cur.label}</span>
        </div>
        <div class="step-says">Next: {info.step.says}</div>
        <div class="bar" aria-label="Piece progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={stepPct}>
          <i style:width="{stepPct}%"></i>
        </div>
      </div>
    {:else}
      <div class="empty">No blueprint piece waiting. Switch to Place to add one.</div>
    {/if}
  {:else if build.mode === 'remove'}
    <div class="step-box">
      <strong>{cur?.label ?? 'Aim at a piece'}</strong>
      {#if cur?.falls.length}
        <div class="warn">Warning: {cur.falls.length} piece{cur.falls.length > 1 ? 's' : ''} above will come down with it!</div>
      {:else if cur?.targetId}
        <div class="muted">Removing built pieces salvages half the material.</div>
      {/if}
    </div>
  {:else if build.mode === 'paint'}
    <div class="row swatches" role="group" aria-label="Paint colour">
      {#each PAINT_SWATCHES as sw (sw.id)}
        <button
          type="button"
          class="swatch"
          class:active={build.swatch === sw.id}
          title={sw.label}
          aria-label={sw.label}
          onclick={() => build.setSwatch(sw.id)}
        >
          <i style:background={sw.c ?? 'linear-gradient(135deg, #c7b8a0 50%, #8c7a62 50%)'}></i>
          <span>{sw.label}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="row foot">
    <span class="status" class:bad={!!cur?.reason} role="status">
      {#if cur?.reason}
        {cur.reason}
      {:else if build.notice}
        {build.notice}
      {:else if cur}
        {cur.label}
      {/if}
    </span>
    <button type="button" class="primary" disabled={!canAct} onclick={() => build.act()}>
      {actLabel} <span class="kbd">[Enter]</span>
    </button>
  </div>
</div>

<style>
  .build-hud {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    width: min(100%, 42rem);
    padding: 0.5rem 0.65rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 94%, transparent);
    color: var(--paper);
    font-size: 0.78rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .head {
    justify-content: space-between;
  }
  .tabs,
  .level {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
  }
  .level span {
    min-width: 4.8rem;
    text-align: center;
    font-weight: 600;
  }
  .palette,
  .swatches {
    gap: 0.25rem;
  }
  .sub {
    justify-content: flex-start;
  }
  .mat {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  select {
    padding: 0.22rem 0.4rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: rgba(15, 23, 42, 0.85);
    color: var(--paper);
    font-size: 0.74rem;
  }
  .chip {
    padding: 0.2rem 0.45rem;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.08);
    color: var(--muted);
  }
  .step-box {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }
  .step-head {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .step-says,
  .muted,
  .empty {
    color: var(--muted);
  }
  .warn {
    color: #fbbf24;
    font-weight: 600;
  }
  .bar {
    height: 0.42rem;
    border-radius: 1rem;
    background: rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--sodium);
  }
  .swatch {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }
  .swatch i {
    width: 0.85rem;
    height: 0.85rem;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.4);
  }
  .foot {
    justify-content: space-between;
    gap: 0.5rem;
    padding-top: 0.15rem;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
  }
  .status {
    flex: 1;
    min-width: 8rem;
    color: var(--paper);
  }
  .status.bad {
    color: #fca5a5;
  }
  button {
    padding: 0.28rem 0.52rem;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.85);
    color: #f1f5f9;
    font-size: 0.74rem;
    cursor: pointer;
    white-space: nowrap;
  }
  button.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 25%, rgba(15, 23, 42, 0.9));
    font-weight: 600;
  }
  button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
    padding: 0.32rem 0.75rem;
  }
  button.done {
    border-color: rgba(255, 255, 255, 0.3);
  }
  button:disabled {
    opacity: 0.48;
    cursor: not-allowed;
  }
  @media (pointer: coarse) {
    .kbd {
      display: none;
    }
    button {
      min-height: 44px;
      min-width: 44px;
    }
  }
</style>
