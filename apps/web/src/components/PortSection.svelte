<script lang="ts">
  import type { CastMember } from '../lib/rig2d/illustrated-cast';
  import { isAdultHooksAllowed } from '@lifesim/bundled';
  import { onDestroy } from 'svelte';
  import { previewActions, previewModels, previewInput } from '../lib/rig2d/preview-contact';
  import type { Rig3DInstance } from '../lib/rig3d';
  import { drawSection } from '../lib/rig2d/port-section';
  let { id, creator, allowed, pair }: { id: string; pair: boolean; creator: boolean; allowed: boolean } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let depth = $state(0),
    axis = $state(90),
    selected = $state('');
  let ports = $state<string[]>([]);
  let available = $state(false);
  let previous: Rig3DInstance | undefined;
  let options = $state<ReturnType<typeof previewModels>>([]);
  let motion = $state<(typeof previewActions)[number]>('rest');
  let object = $state(''),
    open = $state(0),
    travel = $state(25),
    diameter = $state(12);
  let applied = '';
  let restore: (() => void) | undefined;
  onDestroy(() => restore?.());
  let member = $state(0);
  let count = $state(0);
  let small = $state(false);
  export function targetId() {
    return creator ? selected : id;
  }
  export function paintCast(actors: CastMember[]) {
    count = actors.length;
    if (member >= count) member = 0;
    const item = actors[member];
    if (!item) {
      available = false;
      return;
    }
    paint(item.rig, item.palette.dressState === 'uncensored' && isAdultHooksAllowed(item.palette.age ?? -1));
  }
  export function paint(model: Rig3DInstance, eligible = allowed) {
    if (!canvas) return;
    if (previous !== model) {
      restore = undefined;
      applied = '';
      previous = model;
      options = creator && allowed && model.adultContactsAllowed ? previewModels(model) : [];
      if (!options.some((item) => item.value === object)) object = '';
      ports =
        creator || pair ? (model.getOrifices?.() ?? []).filter((p) => !p.adultOnly || (eligible && model.adultContactsAllowed)).map((p) => p.id) : [];
      if (!ports.includes(selected)) selected = ports[0] ?? '';
    }
    if (creator && options.length && selected && allowed && model.adultContactsAllowed) {
      const key = JSON.stringify([selected, motion, object, open, travel, diameter]);
      if (key !== applied) {
        restore?.();
        const target = selected;
        const original = model.getOrificeState?.(target);
        restore = () =>
          model.setOrificeState?.(target, {
            ...original,
            contacts: original?.contacts ?? [],
            prop: original?.prop ?? { kind: 'none', objectProfileId: undefined },
          });
        model.setOrificeState?.(target, previewInput(motion, open, object, travel, diameter));
        applied = key;
      }
    }
    const port = model.getInspectionPort?.((creator || pair ? selected : id) || 'mouth');
    if (!port || (port.adultOnly && (!eligible || !model.adultContactsAllowed))) {
      available = false;
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    available = true;
    drawSection(canvas, port, depth / 100, axis);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="section"
  class:small
  onpointerdown={(e) => e.stopPropagation()}
  ondblclick={(e) => e.stopPropagation()}
  onwheel={(e) => e.stopPropagation()}
  onkeydown={(e) => e.stopPropagation()}
>
  <div class="row">
    <button type="button" onclick={() => (small = !small)}>{small ? 'Expand' : 'Shrink'}</button>
    {#if pair}
      <select aria-label="Section actor" bind:value={member}>
        {#each Array(count) as _, i}<option value={i}>Actor {String.fromCharCode(65 + i)}</option>{/each}
      </select>
    {/if}
    {#if (creator || pair) && ports.length}
      <select aria-label="Section target" bind:value={selected}>
        {#each ports as key}<option value={key}>{key}</option>{/each}
      </select>
    {:else}<strong>{id}</strong>{/if}
    <label>Depth {depth}% <input type="range" min="0" max="100" bind:value={depth} /></label>
    <label>Axis {axis}° <input type="range" min="0" max="180" bind:value={axis} /></label>
  </div>
  {#if creator && options.length && selected}
    <div class="row">
      <select aria-label="Preview motion" bind:value={motion}>
        {#each previewActions as action}<option>{action}</option>{/each}
      </select>
      <select aria-label="Preview model" bind:value={object}>
        {#each options as item}<option value={item.value}>{item.label}</option>{/each}
      </select>
      <label>Opening {open}% <input type="range" min="0" max="100" bind:value={open} /></label>
      {#if object}
        <label>Travel {travel} mm <input type="range" min="0" max="240" bind:value={travel} /></label>
        {#if !object.startsWith('profile/')}<label>Width {diameter} mm <input type="range" min="1" max="80" bind:value={diameter} /></label>{/if}
      {/if}
    </div>
  {/if}
  <canvas bind:this={canvas} hidden={!available} width="1200" height="480" aria-label="Live cross section and longitudinal contact profile"></canvas>
  {#if !available}<small>Choose an available opening to inspect.</small>{/if}
</div>

<style>
  select {
    max-width: 13rem;
    font-size: 0.76rem;
    padding: 0.25rem;
  }
  .section {
    position: absolute;
    cursor: auto;
    bottom: 1%;
    left: 50%;
    transform: translateX(-50%);
    background: #17202df7;
    color: #def5ff;
    border: 1px solid #556479;
    border-radius: 12px;
    width: min(96%, 660px);
    overflow: auto;
    max-height: 64%;
    padding: 0.4rem;
    z-index: 3;
    text-align: center;
  }
  .section.small {
    left: 0.6rem;
    transform: none;
    width: min(53%, 360px);
  }
  .row,
  label {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.75rem;
  }
  input {
    width: clamp(50px, 8vw, 120px);
    accent-color: #94f2d7;
  }
  canvas {
    width: 100%;
    vertical-align: top;
  }
</style>
