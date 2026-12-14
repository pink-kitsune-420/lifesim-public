<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import type * as THREE from 'three';
  import type { Rig3DInstance } from '../lib/rig3d';
  import { surfaceAt, surfaceMarker } from '../lib/rig3d/studio-pick';
  import { sculptFields, resolveSurface, sculptValue, stepValue, type SculptField } from '../lib/studio/sculpt';
  import { useStudio } from '../lib/studio/session.svelte';

  let { active = $bindable(false), gesture }: { active: boolean; gesture: (pointer: number | null) => void } = $props();
  const studio = useStudio();
  const view = studio.view;
  let bar: HTMLDivElement;
  let locked = $state('');
  let miss = $state(false);
  const fields = $derived(active ? sculptFields(studio.registry, studio.value) : []);
  const selected = $derived(fields.find((d) => d.id === view.target));
  const value = $derived(selected ? Number(studio.value(selected.id)) : 0);
  const groups = $derived.by(() => {
    const out = new Map<string, SculptField[]>();
    for (const d of fields) {
      if (!out.has(d.category)) out.set(d.category, []);
      out.get(d.category)!.push(d);
    }
    return [...out];
  });
  let marker: ReturnType<typeof surfaceMarker> | undefined;
  let drag: { pointer: number; field: SculptField; x: number; width: number; start: number; stored: number | undefined; last: number } | undefined;
  let frame = 0;
  let dx = 0;

  function choose(d: SculptField) {
    miss = false;
    studio.selectSurface(d.id);
    void tick().then(() => {
      if (!bar?.isConnected || view.target !== d.id) return;
      const pane = bar.closest('.studio-workspace')?.querySelector<HTMLElement>('[data-studio-scroll]');
      const row = pane?.querySelector<HTMLElement>('.grid [data-property="' + CSS.escape(d.id) + '"]');
      if (pane && row) {
        const history = pane.querySelector('.history');
        const top = pane.getBoundingClientRect().top;
        const offset = (history?.clientHeight ?? 0) + 34;
        const y = row.getBoundingClientRect().top - top;
        if (y < offset || y + row.clientHeight > pane.clientHeight - 8) pane.scrollTop += y - offset;
      }
    });
  }
  function lock(id: string) {
    cancel();
    marker = undefined;
    locked = id;
    const d = fields.find((d) => d.id === id);
    if (d) choose(d);
    else clear();
  }
  function clear() {
    marker = undefined;
    locked = '';
    miss = false;
    studio.selectSurface('');
  }
  function toggle() {
    cancel();
    clear();
    active = !active;
  }
  $effect(() => {
    if (view.target && !selected) {
      cancel();
      clear();
    }
  });

  export function project(root: THREE.Object3D, camera: THREE.Camera) {
    return marker?.(root, camera);
  }
  export function start(e: PointerEvent, hit: THREE.Intersection, rig: Rig3DInstance, width: number) {
    const surface = surfaceAt(hit, rig.getJointWorldPositions());
    const d = surface && resolveSurface(fields, surface.target);
    if (!surface || !d) {
      miss = true;
      return;
    }
    const field = locked && selected ? selected : d;
    marker = surfaceMarker(surface.anchor, hit.point);
    choose(field);
    const start = Number(studio.value(field.id));
    const stored = studio.doc.current[field.id] as number | undefined;
    studio.begin(field.id, e, cancel);
    if (!studio.ownsGesture(e.pointerId)) return;
    drag = { pointer: e.pointerId, field, start, stored, x: e.clientX, width, last: start };
    gesture(e.pointerId);
  }
  function apply() {
    frame = 0;
    if (!drag || !studio.ownsGesture(drag.pointer)) return;
    const v = sculptValue(drag.field, drag.start, dx, drag.width);
    if (drag.last === v) return;
    drag.last = v;
    // Returning to an inherited value must also restore its absence in the source.
    studio.previewSurface(drag.field.id, v === drag.start ? drag.stored : v);
  }
  export function move(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return false;
    dx = e.clientX - drag.x;
    if (!frame) frame = requestAnimationFrame(apply);
    return true;
  }
  export function finish(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (e.type !== 'pointerup') return cancel();
    if (frame) cancelAnimationFrame(frame);
    dx = e.clientX - drag.x;
    apply();
    studio.endSurface(drag.pointer, false);
    drag = undefined;
    gesture(null);
  }
  export function busy() {
    return !!drag;
  }
  export function cancel() {
    if (!drag) return;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    studio.endSurface(drag.pointer, true);
    drag = undefined;
    gesture(null);
  }
  export function nudge(steps: number) {
    if (!selected || drag) return;
    const next = stepValue(selected, value, steps);
    if (next !== value) studio.edit(selected.id, next);
  }
  onDestroy(() => {
    cancel();
    if (active) clear();
    active = false;
  });
</script>

<div class="sculpt-bar" role="group" aria-label="Direct editing" bind:this={bar}>
  <button type="button" class="mode" aria-pressed={active} onclick={toggle} title="Select and adjust proportions on the character">
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.6" fill="none">
      <circle cx="10" cy="10" r="6" /><path d="M10 0v6m0 8v6M0 10h6m8 0h6" />
    </svg>Sculpt
  </button>
  {#if active}
    <select aria-label="Sculpt property" value={locked} onchange={(e) => lock(e.currentTarget.value)}>
      <option value="">{selected && !locked ? 'Auto · ' + selected.label : 'Pick on model'}</option>
      {#each groups as [name, defs]}
        <optgroup label={name}>
          {#each defs as d (d.id)}<option value={d.id}>{d.label}</option>{/each}
        </optgroup>
      {/each}
    </select>
    <button type="button" disabled={!selected || value <= selected.min} onclick={() => nudge(-1)} aria-label="Decrease sculpt value">−</button>
    <output aria-label="Sculpt value">{selected ? String(value) + (selected.unit ?? '') : '—'}</output>
    <button type="button" disabled={!selected || value >= selected.max} onclick={() => nudge(1)} aria-label="Increase sculpt value">+</button>
    <small role="status">
      {miss
        ? 'No eligible control here. Pick another surface.'
        : locked
          ? 'Fixed property · Drag on the model or use − and +'
          : 'Pick a region · Drag left or right to adjust · Esc cancels'}
    </small>
  {:else}
    <span class="sculpt-hint">Adjust proportions on the model</span>
  {/if}
</div>

<style>
  @media (max-width: 640px) {
    .sculpt-hint {
      display: none;
    }
  }
  .sculpt-bar {
    display: flex;
    align-items: center;
    gap: 0.28rem;
    flex-wrap: wrap;
    font-size: 0.78rem;
    color: var(--muted);
    min-width: 0;
  }
  .sculpt-bar button,
  .sculpt-bar select {
    font: inherit;
    color: var(--paper);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.3rem;
    min-height: 2.1rem;
    min-width: 2.1rem;
    cursor: pointer;
  }
  .sculpt-bar .mode {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-weight: 650;
    padding-inline: 0.55rem;
  }
  .sculpt-bar .mode[aria-pressed='true'] {
    border-color: var(--sodium);
    color: var(--sodium);
    background: var(--sodium-dim);
  }
  .sculpt-bar button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .sculpt-bar select {
    flex: 1 1 5rem;
    min-width: 4rem;
    max-width: 100%;
  }
  .sculpt-bar output {
    font-variant-numeric: tabular-nums;
    color: var(--paper);
    min-width: 3rem;
    text-align: center;
  }
  small {
    width: 100%;
    font-size: 0.75rem;
  }
  span {
    flex: 1;
    line-height: 1.1;
  }
</style>
