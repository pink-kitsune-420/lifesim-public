<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import type { Place, RoomDef } from '@lifesim/engine';
  import {
    onOuterwearChange,
    visualSpecFromCharacter,
    garmentPieces,
    garmentSurfaces,
    resolveInteriorMapAsset,
    type FloorplanLayout,
    type PlacedFurnitureView,
  } from '@lifesim/bundled';
  import { garmentColor, garmentTargets, garmentPins } from '../lib/garment-room';
  import { session } from '../lib/session.svelte';
  import { garmentSpace } from '../lib/garment-space';
  import GarmentInterior from './GarmentInterior.svelte';
  import GarmentPieces from './GarmentPieces.svelte';

  let {
    place,
    layout,
    room,
    furniture,
    onclose,
  }: { place: Place; layout: FloorplanLayout | null; room?: RoomDef; furniture: PlacedFurnitureView[]; onclose: () => void } = $props();
  let sheet: HTMLDialogElement;
  let carried = $state<number>();
  let arrival = $state<{ id: string; serial: number }>();
  let chosen = $state<string>();
  let width = $state(0),
    height = $state(0);
  const plan = $derived(layout?.rooms.find((r) => r.room.id === room?.id));
  const art = $derived(layout && plan && resolveInteriorMapAsset(place, layout, { activeRoomId: room?.id, placedFurniture: furniture }).svgUrl);
  const color = $derived.by(() => {
    void session.version;
    return visualSpecFromCharacter(session.game!.player).outfitColor;
  });
  let profileRevision = $state(0);
  onDestroy(onOuterwearChange(() => profileRevision++));
  const targets = $derived.by(() => {
    void profileRevision;
    void session.version;
    const game = session.game!;
    return garmentTargets(garmentSurfaces(game), garmentPieces(game), room, plan);
  });
  const current = $derived(targets.find((t) => t.id === chosen) ?? targets.find((t) => t.copies.length) ?? targets[0]!);
  const space = $derived(garmentSpace(room?.name ?? place.name, room?.kind ?? '', plan ? (plan.aspect ?? plan.w / plan.h) : 1.25, targets, color));
  let show3d = $state(false);
  let failed = $state(false);
  let projected = $state<{ x: number; y: number }[]>([]);
  const in3d = $derived(show3d && !!space && !failed);
  const pins = $derived(garmentPins(in3d ? projected : targets, width, height, in3d ? 32 : 0));
  onMount(() => {
    const dialog = sheet;
    dialog.showModal();
    chosen = current.id;
    return () => dialog.close();
  });
</script>

<dialog
  bind:this={sheet}
  aria-labelledby="roomGarmentsTitle"
  oncancel={(e) => {
    e.preventDefault();
    onclose();
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') e.stopPropagation();
  }}
>
  <header>
    <div>
      <small>Room garments</small>
      <h2 id="roomGarmentsTitle">{room?.name ?? place.name}</h2>
    </div>
    <div class="switch">
      {#if space}<button type="button" aria-pressed={in3d} disabled={failed} onclick={() => (show3d = !show3d)}>3D room</button>{/if}
      <button type="button" onclick={onclose}>Done</button>
    </div>
  </header>
  <div class="body">
    <div>
      {#if failed}<p role="status">3D view unavailable. You can still use the plan and instant actions.</p>
      {:else if !space}<p>Using the plan and close-up preview. There is too little clear space for a walk.</p>{/if}
      <div class="map" class:in3d bind:clientWidth={width} bind:clientHeight={height}>
        {#if in3d && space}
          {#key space}
            <GarmentInterior {space} project={(points) => (projected = points)} choose={(id) => (chosen = id)} unavailable={() => (failed = true)} />
          {/key}
        {/if}
        <svg class="leaders" width="100%" height="100%" aria-hidden="true">
          {#if !in3d}
            {#if plan && art && layout}
              <svg viewBox="{plan.x} {plan.y} {plan.w} {plan.h}" preserveAspectRatio="none">
                <image href={art} x="0" y="0" width={layout.width} height={layout.height} preserveAspectRatio="none" />
              </svg>
            {:else}
              {#each targets as t}
                {#if t.id}<rect
                    x="{t.x * 100}%"
                    y="{t.y * 100}%"
                    transform="translate(-43,-20)"
                    width="86"
                    height="40"
                    rx="6"
                    fill="#ad7954"
                    stroke="#4b352f"
                    stroke-width="4"
                  />{/if}
              {/each}
            {/if}
          {/if}
          {#each pins as { pin, px, py }}
            {#if pin}<line x1={px} y1={py} x2={pin.x} y2={pin.y} stroke="#172535" stroke-width="4" /><circle
                cx={px}
                cy={py}
                r="4"
                fill="#ffd482"
                stroke="#172535"
                stroke-width="2"
              />{/if}
          {/each}
        </svg>
        {#each targets as t, i (t.id)}
          {@const pin = pins[i]?.pin}
          {@const first = t.copies[0]}
          {#if pin}
            <button
              class="pin"
              type="button"
              style:left={pin.x + 'px'}
              style:top={pin.y + 'px'}
              title={t.label}
              aria-label={'Select ' + t.label + ' · ' + (t.copies.length ? t.copies.length + ' placed' : 'Empty')}
              aria-pressed={current === t}
              onclick={() => (chosen = t.id)}
            >
              {#if first}
                <svg viewBox="0 0 36 36" width="34" height="34" aria-hidden="true" stroke-linejoin="round">
                  <path
                    d="M12 4L4 9 2 24 8 26 10 18 9 32H27L26 18 28 26 34 24 32 9 24 4Z"
                    fill={garmentColor(first, color)}
                    stroke="white"
                    stroke-width="1.6"
                  />
                  <path d="M12 4L18 12 24 4M18 12V32M11 24L15 22M21 22L25 24" fill="none" stroke="white" stroke-width="1.6" />
                </svg>
              {:else}<span aria-hidden="true">+</span>{/if}
              <b>{i + 1}</b>
            </button>
          {/if}
        {/each}
      </div>
      <div class="options">
        {#each targets as t, i (t.id)}
          <button type="button" aria-pressed={current === t} onclick={() => (chosen = t.id)}>
            {i + 1} · {t.label} <small>{t.copies.length ? t.copies.length + ' placed' : 'Empty'}</small>
          </button>
        {/each}
      </div>
    </div>
    <section>
      <h3>{current.label}</h3>
      {#if current.copies.length}
        <ul>
          {#each current.copies as copy (copy.serial)}
            <li><i style:background={garmentColor(copy, color)}></i>{copy.label} #{copy.serial}</li>
          {/each}
        </ul>
      {:else}<p>Select a worn or carried garment to leave here.</p>{/if}
      {#key JSON.stringify([room?.id, current.id])}<GarmentPieces
          arrived={arrival?.id === current.id ? arrival.serial : undefined}
          onRelocate={(id, serial) => {
            chosen = id;
            arrival = { id, serial };
            void tick().then(() => sheet.querySelector<HTMLSelectElement>('select[aria-label="Individual garment"]')?.focus());
          }}
          at={current.id}
          {space}
          {carried}
          onCarry={(serial) => {
            arrival = undefined;
            carried = serial;
          }}
        />{/key}
    </section>
  </div>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(54rem, 96vw);
    max-height: 94dvh;
    overflow: auto;
    background: var(--panel);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    padding: clamp(0.85rem, 2vw, 1.35rem);
    font-size: var(--t-sm);
    white-space: normal;
  }
  dialog::backdrop {
    background: #060b15cb;
  }
  header,
  .options,
  li {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  header {
    justify-content: space-between;
    margin-bottom: 1rem;
  }
  h2,
  h3,
  p,
  ul {
    margin: 0;
  }
  h2 {
    font-size: 1.35rem;
  }
  h3 {
    font-size: 1.1rem;
  }
  header small {
    color: var(--sodium);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  p,
  ul {
    margin-top: 0.4rem;
    color: var(--muted);
    list-style: none;
    padding: 0;
  }
  i {
    display: inline-block;
    width: 0.92rem;
    height: 0.92rem;
    border: 1px solid currentColor;
    border-radius: 50%;
    flex: none;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 1.2rem;
  }
  .switch {
    display: flex;
    gap: 0.5rem;
    flex: none;
  }
  .leaders {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .in3d .pin {
    background: #172535ed;
  }
  .map {
    height: clamp(13rem, 41vh, 21rem);
    position: relative;
    isolation: isolate;
    background: repeating-linear-gradient(95deg, #cfb493 0 18px, #c1a887 18px 19px);
    border: 2px solid var(--line);
    border-radius: var(--r-sm);
    overflow: hidden;
  }
  button {
    font: inherit;
    font-weight: 600;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    min-height: 44px;
    padding: 0.45rem 0.75rem;
    cursor: pointer;
  }
  button:is(:hover, [aria-pressed='true']) {
    border-color: var(--sodium);
    color: var(--sodium);
  }
  button:focus-visible {
    outline: 3px solid var(--sodium);
    outline-offset: 2px;
  }
  .pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    padding: 0;
    background: #172535;
    color: white;
    border: 2px solid #fff;
    box-shadow: 0 3px 10px #0007;
  }
  .pin[aria-pressed='true'] {
    border-color: #ffc36a;
    box-shadow:
      0 0 0 3px #172535,
      0 4px 10px #0006;
  }
  .pin span {
    font-size: 1.65rem;
    line-height: 1;
  }
  b {
    position: absolute;
    right: -5px;
    top: -6px;
    border-radius: 50%;
    font-size: 0.8rem;
    line-height: 1.15rem;
    min-width: 1.15rem;
    background: #fff;
    color: #172535;
  }
  [aria-pressed='true'] b {
    background: #ffc36a;
  }
  .options {
    flex-wrap: wrap;
    margin-top: 0.75rem;
  }
  .options button {
    flex: auto;
    overflow-wrap: anywhere;
  }
  .options small {
    display: block;
    color: var(--muted);
  }
  @media (max-width: 690px) {
    .body {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.85rem;
    }
    .map {
      height: clamp(10rem, 28vh, 15rem);
    }
  }
</style>
