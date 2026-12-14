<script lang="ts">
  import { tick } from 'svelte';
  import { handlingProfile, type garmentPieces } from '@lifesim/bundled';
  import GarmentViewer from './GarmentViewer.svelte';
  import { session } from '../lib/session.svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { createPlacementScene } from '../lib/rig3d/garment-placement';

  import type { GarmentSpace } from '../lib/garment-space';
  import { projectHome, journeyObstacles } from '../lib/garment-journey';
  import { carryRoute, roomObstacles, carryRadius } from '../lib/garment-route';
  type Transfer = { destination?: string; id: string; label: string; key: string; reason?: string };
  let {
    transfers,
    ontransfer,
    piece,
    space,
    surfaceId,
    label,
    height,
    wearReason,
    oncancel,
    onfinish,
  }: {
    transfers: Transfer[];
    ontransfer: (key: string) => void;
    space?: GarmentSpace;
    surfaceId: string;
    piece: ReturnType<typeof garmentPieces>[number];
    label: string;
    height: number;
    wearReason?: string;
    oncancel: () => void;
    onfinish: (mode: 'place' | 'collect' | 'wear') => void;
  } = $props();
  let viewer: GarmentViewer;
  let next = $state<HTMLButtonElement>();
  let phase = $state<'blocked' | 'moving' | 'holding' | 'placed' | 'worn'>('moving');
  let message = $state('Preparing garment…');
  const profile = $derived(handlingProfile(piece.item));
  const bag = $derived(profile?.family === 'shoulder-bag' ? profile : undefined);
  const pickup = $derived(piece.kind === 'floor');
  let decide: ReturnType<typeof createPlacementScene>['decide'];
  let travel: ReturnType<typeof createPlacementScene>['travel'];
  let destination = $state<Transfer>();
  let choice = $state<string>();
  let position = $state.raw<{ x: number; z: number; yaw: number }>();
  const journeyTo = $derived(space && pickup ? projectHome(session.game!, space) : undefined);
  const routes = $derived(
    space
      ? transfers.map((t) => {
          const planned = !t.reason && t.destination ? journeyTo?.inspect(surfaceId, t.destination, t.id) : undefined;
          const journey = planned?.journey;
          const plan = t.destination ? journey : !t.reason ? carryRoute(space!, surfaceId, t.id) : undefined;
          const reason = t.reason ?? (plan ? undefined : (planned?.reason ?? 'No clear approach to ' + t.label) + '. Try Move without animation.');
          return { ...t, journey, plan, reason };
        })
      : [],
  );
  const picked = $derived(routes.find((t) => t.key === choice) ?? routes.find((t) => !t.reason) ?? routes[0]);
  const selected = $derived(picked?.reason ? undefined : picked);
  const sections = $derived(selected?.journey?.rooms);
  const via = $derived(
    sections && sections.length > 2
      ? ' via ' +
          sections
            .slice(1, -1)
            .map((r) => r.space.name)
            .join(' → ')
      : '',
  );
  const feedback = $derived.by(() => {
    if (phase !== 'holding' || !pickup || destination || !picked) return message;
    if (picked.reason) return picked.reason;
    if (picked.journey?.alternative) return 'Alternate route' + via + '.';
    return via ? 'Route' + via + '.' : message;
  });
  const obstacles = $derived(sections ? sections.flatMap(journeyObstacles) : space ? roomObstacles(space) : []);
  const bounds = $derived.by(() => {
    const rooms = sections ?? (space ? [{ x: 0, z: 0, space }] : []);
    const left = Math.min(...rooms.map((r) => r.x - r.space.width / 2)),
      top = Math.min(...rooms.map((r) => r.z - r.space.depth / 2));
    return [
      left,
      top,
      Math.max(...rooms.map((r) => r.x + r.space.width / 2)) - left,
      Math.max(...rooms.map((r) => r.z + r.space.depth / 2)) - top,
    ].join(' ');
  });
  const path = $derived(selected?.plan?.points ?? []);
  const dot = $derived(position ?? path[0]);
  const metres = $derived(path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.z - path[i]!.z), 0));
  function walk() {
    if (phase !== 'holding' || !selected || !travel?.(selected.id, selected.journey)) return;
    destination = selected;
    phase = 'moving';
    viewer.resume();
  }
  function move(action: 'place' | 'return') {
    if (phase !== 'holding') return;
    phase = 'moving';
    decide(action);
    viewer.resume();
  }
  function create(canvas: HTMLCanvasElement) {
    const scene = createPlacementScene(
      canvas,
      session.game!,
      piece,
      height,
      currentArtStyle().render,
      space ? { space, id: surfaceId, serial: piece.serial, skipWalk: window.matchMedia('(prefers-reduced-motion: reduce)').matches } : undefined,
    );
    travel = scene.travel;
    decide = scene.decide;
    return {
      redraw: scene.redraw,
      dispose: scene.dispose,
      advance(dt: number) {
        const state = scene.step(dt);
        if (destination) position = scene.position;
        if ('blocked' in state && state.blocked) {
          phase = 'blocked';
          const reason = 'reason' in state ? state.reason : 'The garment cannot pass safely.';
          message = reason + ' Cancel to choose another destination or move without animation.';
          return false;
        }
        if (state.result === 'cancel' || (state.result === 'placed' && pickup && !destination)) {
          oncancel();
          return false;
        }
        if (state.result === 'placed' || state.result === 'worn') {
          phase = state.result;
          message =
            state.result === 'placed'
              ? destination?.destination
                ? 'Move there with this copy and leave it at ' + destination.label + '?'
                : 'Leave this copy on the ' + (destination?.label ?? label).toLowerCase() + '?'
              : bag
                ? 'Use this copy as your active carry bag?'
                : 'Equip this copy? Your Look Studio appearance stays separate.';
        } else if (state.held) {
          phase = 'holding';
          message = destination
            ? 'Ready to set down at ' + destination.label + '.'
            : pickup && routes.length
              ? 'Take this copy, put it back or choose a destination.'
              : pickup
                ? 'Take this copy or return it to the ' + label.toLowerCase() + '?'
                : bag
                  ? 'Holding the strap in the ' + bag.hand + ' hand. The other hand is free.'
                  : 'Holding the garment with both hands.';
        } else {
          message = state.phase + (destination ? via : '') + '…';
          return true;
        }
        void tick().then(() => next?.focus());
        return false;
      },
    };
  }
</script>

<GarmentViewer
  bind:this={viewer}
  caption={(space ? space.name + ' · ' : '') + (destination ? label + ' → ' + destination.label : (pickup ? 'Pick up · ' : 'Place · ') + label)}
  title={piece.label + ' #' + piece.serial}
  description={space ? 'Handling ' + piece.label + ' in ' + space.name + ' at ' + label : 'Character handling ' + piece.label}
  message={feedback}
  {create}
  {oncancel}
>
  {#snippet overlay()}
    {#if space && dot && selected && ((phase === 'holding' && pickup) || destination)}
      <svg class="path" role="img" aria-label={'Route to ' + selected.label + via + ', ' + metres.toFixed(1) + ' metres'} viewBox={bounds}>
        {#each sections ?? [] as r}
          <rect x={r.x - r.space.width / 2} y={r.z - r.space.depth / 2} width={r.space.width} height={r.space.depth} fill="#21394f" />
        {/each}
        {#each obstacles as prop}
          <rect x={prop.x - prop.w / 2} y={prop.z - prop.d / 2} width={prop.w} height={prop.d} rx=".07" fill="#79869e" />
        {/each}
        <polyline points={path.map((p) => p.x + ',' + p.z).join(' ')} fill="none" stroke="#ffca69" stroke-width=".095" stroke-dasharray=".19 .09" />
        <circle cx={path.at(-1)!.x} cy={path.at(-1)!.z} r=".2" fill="none" stroke="#ffca69" stroke-width=".11" />
        <circle cx={dot.x} cy={dot.z} r=".19" stroke="#112235" stroke-width=".07" fill="#85ffe0" />
      </svg>
    {/if}
  {/snippet}
  {#snippet actions()}
    {#if phase === 'holding'}
      {#if pickup && !destination}
        <button type="button" onclick={() => move('place')}>Put back</button>
        <button type="button" disabled={!!wearReason} onclick={() => move('return')}>Put on</button>
        <button type="button" bind:this={next} class="give" onclick={() => onfinish('collect')}>Carry</button>
        {#if routes.length}
          <div class="route">
            <label>
              Destination{selected ? ' · ' + metres.toFixed(1) + ' m' + (selected.plan && selected.plan.radius < carryRadius ? ' · Narrow' : '') : ''}
              <select value={picked?.key} onchange={(e) => (choice = e.currentTarget.value)}>
                {#each routes as t}<option value={t.key}>{t.label}{t.reason ? ' · Unavailable' : ''}</option>{/each}
              </select>
            </label>
            <button type="button" disabled={!selected} onclick={walk}>Walk there</button>
          </div>
        {/if}
        {#if wearReason}<small>{wearReason}</small>{/if}
      {:else}
        {#if piece.equipped}<button type="button" onclick={() => move('return')}>Put back on</button>{/if}
        <button type="button" bind:this={next} class="give" onclick={() => move('place')}>Set down</button>
      {/if}
    {:else if phase === 'placed'}
      <button type="button" bind:this={next} class="give" onclick={() => (destination ? ontransfer(destination.key) : onfinish('place'))}>
        {destination ? 'Confirm move' : 'Confirm placement'}
      </button>
    {:else if phase === 'worn'}
      <button type="button" bind:this={next} class="give" onclick={() => onfinish('wear')}>Confirm wear</button>
    {/if}
  {/snippet}
</GarmentViewer>

<style>
  .path {
    position: absolute;
    right: 0.5rem;
    top: 0.5rem;
    width: 23%;
    max-height: 35%;
    box-sizing: border-box;
    padding: 0.22rem;
    border-radius: 0.42rem;
    border: 1px solid #93a5b477;
    background: #101b2be8;
    pointer-events: none;
  }
  .route {
    display: flex;
    align-items: end;
    gap: 0.6rem;
    width: 100%;
    border-top: 1px solid var(--line);
    padding-top: 0.55rem;
  }
  label {
    flex: 1;
    min-width: 0;
    font-size: 0.92rem;
  }
  select {
    display: block;
    width: 100%;
    min-height: 2.6rem;
    margin-top: 0.25rem;
    background: var(--raised);
    color: inherit;
    font: inherit;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    padding: 0.3rem;
  }
</style>
