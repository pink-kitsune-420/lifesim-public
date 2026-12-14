<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { garmentHandles, handleSupported, type HandleKey } from '@lifesim/bundled';
  import type { Rig3DInstance } from '../lib/rig3d/rig3d-types';
  import type * as THREE from 'three';
  import type { GarmentMotion } from '../lib/rig3d/garment-motion';
  import { useStudio } from '../lib/studio/session.svelte';
  let {
    active = $bindable(false),
    fabricEnabled = $bindable(true),
    motion,
    currentRig,
    style,
  }: {
    fabricEnabled: boolean;
    currentRig: () => Rig3DInstance | null;
    style?: string;
    active: boolean;
    motion: () => GarmentMotion | undefined;
  } = $props();
  const studio = useStudio();
  const outfit = $derived(studio.wardrobe.resolve(studio.value));
  const layers = $derived(studio.registry.list().filter((d) => d.garment && !d.private && d.level !== 'developer' && outfit.has(d.id)));
  let panel = $state<HTMLDialogElement>();
  let selected = $state('lifesim.look.topLayer');
  let review = $state(false);
  const stack = $derived([...outfit.values()].reverse().filter((p) => layers.some((d) => d.id === p.id)));
  const label = (id: string) => outfit.get(id)?.label ?? id;
  const plan = $derived.by(() => {
    try {
      const patch = studio.wardrobe.plan(studio.value, selected);
      const reason = Object.keys(patch)
        .map((id) => studio.registry.disabled(id, studio.value))
        .find(Boolean);
      return { patch, reason };
    } catch (e) {
      return { patch: {} as Record<string, 'removed' | 'worn'>, reason: e instanceof Error ? e.message : 'Unavailable' };
    }
  });
  const effects = $derived(Object.entries(plan.patch));
  $effect(() => {
    if (!outfit.has(selected) || !studio.registry.get(selected)) {
      cancel();
      panel?.close();
      selected = 'lifesim.look.topLayer';
    }
  });

  const item = $derived(layers.find((d) => d.id === selected));
  const removed = $derived(studio.value(selected) === 'removed');
  const unavailable = $derived(plan.reason);
  let status = $state('');
  let adjust = $state(false);
  let showFabric = $state(false);
  let panels = $state(0);
  let frozen = $state(false);
  function toggleFabric() {
    cancel();
    adjust = false;
    showFabric = !showFabric;
  }
  function trySkirt() {
    cancel();
    studio.run((d) => d.setMany({ 'lifesim.look.bottomStyle': 'skirt', 'lifesim.look.bottomLayer': 'worn' }, 'Wear skirt'));
    if (!studio.error) selected = 'lifesim.look.bottomLayer';
  }
  function gust(side: 1 | -1) {
    cancel();
    const fabric = currentRig()?.fabric;
    if (fabric?.gust(side)) {
      status = 'Breeze · ' + (side === 1 ? 'toward the left hand' : 'toward the right hand');
      messageTimer = setTimeout(() => (status = ''), 1050);
    }
  }
  let handleKey = $state<HandleKey>('jacketOpenPct');
  const handles = $derived.by(() => {
    void studio.paths;
    return garmentHandles.filter((h) => handleSupported(h.key, style));
  });
  const handle = $derived(handles.find((h) => h.key === handleKey) ?? handles[0]);
  const top = $derived(selected === 'lifesim.look.topLayer' && !removed && !unavailable);
  const editing = $derived(adjust && top && !!handle);
  const property = $derived('lifesim.look.' + handle?.key);
  const amount = $derived(handle ? Number(studio.value(property)) : 0);
  let instant = $state(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  let dressing = $state(false);
  let held = $state(false);
  const outer = $derived(studio.paths.find((p) => p.style === style));
  const placed = $derived(!!style && studio.view.floorStyle === style);
  let stopButton = $state<HTMLButtonElement>();
  const jacket = $derived(selected === 'lifesim.look.topLayer' && !!outer);
  $effect(() => {
    if (!outer || !placed || studio.value('lifesim.look.topLayer') !== 'removed') studio.view.floorStyle = '';
  });
  let working = $state(false);
  let progress = $state(0);
  const displayed = $derived(working ? progress : amount);
  let handleDrag: { pointer: number; start: number; y: number; key: HandleKey } | undefined;
  function adjustTop(wear = false) {
    cancel();
    showFabric = false;
    if (wear) {
      studio.edit('lifesim.look.topStyle', 'jacket');
      adjust = true;
      return;
    }
    adjust = !adjust;
  }
  function applyAction() {
    cancel();
    const rig = currentRig(),
      h = handle,
      id = property,
      to = amount < 50 ? 100 : 0;
    if (!h || !rig || studio.track.preview) return;
    const commit = () => studio.run((d) => d.setMany({ [id]: to }, to ? h.increase + ' · ' + h.label : h.decrease + ' · ' + h.label));
    if (instant) {
      commit();
      return;
    }
    try {
      if (!rig.beginGarmentAction) throw Error('Wait for the fitted garment or use Instant.');
      progress = amount;
      working = true;
      rig.beginGarmentAction(h.key, to, (success, message) => {
        working = false;
        status = message;
        if (success && rig === currentRig() && !studio.track.preview) commit();
      });
    } catch (e) {
      working = false;
      status = e instanceof Error ? e.message : 'Action unavailable.';
    }
  }
  export function frame() {
    if (grip && (!grip.owns() || !active || studio.track.preview || removed)) {
      grip.cancel();
      grip = undefined;
      status = '';
    }
    const path = currentRig()?.dressing;
    if (dressing && path) {
      held = path.held;
      status = path.phase + (held ? ' · Choose where it goes' : ' · Esc cancels');
    } else if (path?.stowed) path.setFloor(placed);

    if (showFabric && active) {
      const fabric = currentRig()?.fabric;
      panels = fabric?.count ?? 0;
      frozen = !!currentRig()?.fabricPaused?.();
    }
    if (working) {
      const action = currentRig()?.adjustments;
      status = action?.phase ?? '';
      progress = Math.round(action?.progress ?? amount);
    }
  }
  $effect(() => {
    const doc = studio.doc;
    return doc.subscribe(() => {
      if (grip) cancel();
      if (dressing) currentRig()?.dressing?.cancel();
      if (working) currentRig()?.adjustments?.cancel();
    });
  });
  function finishHandle(abort: boolean) {
    if (!handleDrag) return;
    const pointer = handleDrag.pointer;
    handleDrag = undefined;
    studio.endSurface(pointer, abort);
    status = '';
  }
  function beginHandle(e: PointerEvent, key: HandleKey) {
    cancel();
    handleKey = key;
    const id = 'lifesim.look.' + key;
    studio.begin(id, e, () => finishHandle(true));
    if (studio.ownsGesture(e.pointerId)) {
      handleDrag = { pointer: e.pointerId, start: Number(studio.value(id)), y: e.clientY, key };
    }
  }
  function input(value: number) {
    if (working) cancel();
    studio.edit(property, Math.round(value));
  }
  let over = $state(false);
  let drop = $state<HTMLButtonElement>();
  let messageTimer: ReturnType<typeof setTimeout> | undefined;
  let drag: { id: number; source: GarmentMotion; x: number; y: number; width: number; flexible: boolean } | undefined;
  function toggle() {
    cancel();
    status = '';
    active = !active;
  }
  function showLayers(confirm = false) {
    cancel();
    review = confirm;
    if (!panel?.open) panel?.showModal();
  }
  function change() {
    cancel();
    if (!item || unavailable || studio.track.preview) return;
    if (effects.length > 1) return showLayers(true);
    startChange();
  }
  function startChange() {
    if (!jacket || instant) return applyChange();
    const rig = currentRig();
    if (!rig?.beginDressing || rig.dressing?.stowed !== removed) {
      status = 'Wait for the fitted outer layer or use Instant.';
      return;
    }
    panel?.close();
    try {
      rig.beginDressing(placed, (result, message) => {
        const restoreFocus = stopButton?.parentElement?.contains(document.activeElement);
        dressing = held = false;
        status = message;
        if (result !== 'cancel' && rig === currentRig() && !studio.track.preview) {
          applyChange();
          if (!studio.error) studio.view.floorStyle = result === 'placed' ? (style ?? '') : '';
        }
        if (restoreFocus) void tick().then(() => drop?.focus({ preventScroll: true }));
      });
      dressing = true;
      void tick().then(() => stopButton?.focus({ preventScroll: true }));
    } catch (e) {
      status = e instanceof Error ? e.message : 'Dressing unavailable.';
    }
  }
  function applyChange() {
    if (!item || unavailable || studio.track.preview || !effects.length) return;
    const action = removed ? 'Put on ' : 'Take off ';
    studio.run((doc) => {
      const patch = Object.fromEntries(
        effects.map(([id, value]) => [
          id,
          studio.original(id) === value && (doc.original[id] ?? doc.registry.get(id)?.default) === value ? doc.original[id] : value,
        ]),
      );
      doc.setMany(patch, action + label(selected));
    });
    if (!studio.error) panel?.close();
  }
  let grip = $state.raw<ReturnType<GarmentMotion['hold']>>();
  let side = $state<'left' | 'right'>('right');
  let tension = $state(65),
    lift = $state(0),
    slide = $state(0);
  function holdPiece() {
    cancel();
    adjust = showFabric = false;
    grip = motion()?.hold(selected, side);
    if (!grip) {
      status = 'Choose a flexible piece with a movable panel.';
      return;
    }
    grip.move(tension / 100, lift / 100, slide / 100);
    status = grip.hand ? 'Holding · the ' + grip.hand + ' hand follows when free · Esc cancels' : 'Holding fabric · no hand anchor · Esc cancels';
  }
  function dropGrip() {
    grip?.release();
    grip = undefined;
    status = '';
  }
  function tug() {
    cancel();
    messageTimer = setTimeout(() => (status = ''), 1550);
    status = motion()?.tug(selected)
      ? 'Pulling ' + item?.label.toLowerCase() + ' · release is automatic'
      : 'This piece is rigid or unavailable on this rig.';
  }
  export function cancel() {
    grip?.cancel();
    grip = undefined;
    if (dressing) currentRig()?.dressing?.cancel();
    finishHandle(true);
    if (working) currentRig()?.adjustments?.cancel();
    clearTimeout(messageTimer);
    if (active) motion()?.cancel();
    drag?.source.cancel();
    drag = undefined;
    over = false;
    status = '';
  }
  export function retrieve() {
    if (!placed || dressing || !active) return false;
    selected = 'lifesim.look.topLayer';
    change();
    return true;
  }
  export function start(e: PointerEvent, hit: THREE.Intersection, width: number) {
    if (hit.object.name === 'jacket_in_motion' && retrieve()) return;
    cancel();
    const source = motion(),
      id = source?.property(hit.object);
    if (!source || !id || !layers.some((d) => d.id === id)) {
      status = 'Pick a worn outer layer or use the list.';
      return;
    }
    selected = id;
    if (studio.track.preview || studio.registry.disabled(id, studio.value) || studio.value(id) !== 'worn') {
      status = 'Finish playback or choose another layer.';
      return;
    }
    if (editing) {
      const key = currentRig()?.adjustments?.pick(hit.object, hit.face?.a ?? -1);
      if (key) beginHandle(e, key);
      else status = 'Drag the front closure or a forearm, or use the slider.';
      return;
    }
    const flexible = !!hit.face && source.start(hit.object, hit.face.a);
    drag = { id: e.pointerId, source, x: e.clientX, y: e.clientY, width, flexible };
    status = flexible ? 'Pull outward · release to settle or drop on Take off' : 'Rigid piece · drop on Take off';
  }
  function inside(e: PointerEvent) {
    const box = drop?.getBoundingClientRect();
    return !!box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
  }
  export function move(e: PointerEvent) {
    if (handleDrag?.pointer === e.pointerId) {
      const direction = handleDrag.key === 'jacketOpenPct' ? 1 : -1;
      studio.previewSurface(
        'lifesim.look.' + handleDrag.key,
        Math.round(Math.min(100, Math.max(0, handleDrag.start + direction * (e.clientY - handleDrag.y)))),
      );
      return true;
    }
    if (!drag || drag.id !== e.pointerId) return false;
    if (drag.source !== motion()) {
      cancel();
      return true;
    }
    over = inside(e);
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.flexible) drag.source.pull(Math.hypot(dx, dy) / Math.max(50, drag.width * 0.17), -dy / 60, dx / 60);
    return true;
  }
  export function finish(e: PointerEvent) {
    if (handleDrag?.pointer === e.pointerId) return finishHandle(e.type !== 'pointerup');
    if (!drag || drag.id !== e.pointerId) return;
    if (e.type !== 'pointerup' || drag.source !== motion()) return cancel();
    if (inside(e)) return change();
    drag.source.release();
    drag = undefined;
    over = false;
    status = '';
  }
  function escape(e: KeyboardEvent) {
    if (panel?.open && e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      panel?.close();
      return;
    }
    if (active && e.key === 'Escape' && (dressing || working || handleDrag || drag || motion()?.active)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    }
  }
  onDestroy(() => {
    cancel();
    active = false;
  });
</script>

<svelte:window onkeydowncapture={escape} />
<div class="wardrobe" role="group" aria-label="Clothing interaction">
  <button class="mode" type="button" aria-pressed={active} onclick={toggle} title="Pick, pull or take off an outer layer">
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linejoin="round" stroke-width="1.7">
      <path d="M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z" />
    </svg>Clothing
  </button>
  {#if active}
    {#if dressing}
      <button type="button" bind:this={stopButton} onclick={cancel}>Stop</button>
      {#if held}
        <button type="button" onclick={() => currentRig()?.dressing?.decide('stow')}>Stow {outer?.name}</button>
        <button type="button" onclick={() => currentRig()?.dressing?.decide('place')}>Place down</button>
        <button type="button" onclick={() => currentRig()?.dressing?.decide('return')}>Put back</button>
      {/if}
    {:else}
      <select
        aria-label="Clothing piece"
        value={selected}
        onchange={(e) => {
          cancel();
          selected = e.currentTarget.value;
        }}
      >
        {#each layers as d (d.id)}<option value={d.id}>{outfit.get(d.id)?.label === 'Dress' ? 'Dress' : d.label}</option>{/each}
      </select>
      <button
        type="button"
        onclick={tug}
        disabled={removed || !!unavailable || !!studio.track.preview || item?.garment === 'rigid' || !!outfit.get(selected)?.problem}
        title="Preview a tug on flexible fabric"
      >
        Tug
      </button>
      <button
        type="button"
        disabled={!grip && (removed || !!unavailable || !!studio.track.preview || item?.garment === 'rigid' || !!outfit.get(selected)?.problem)}
        onclick={() => (grip ? dropGrip() : holdPiece())}
        title="Hold flexible fabric for fine adjustment"
      >
        {grip ? 'Release' : 'Grab'}
      </button>
      <button type="button" class:over bind:this={drop} onclick={change} disabled={!item || !!unavailable || !!studio.track.preview}>
        {removed ? 'Put on' : 'Take off'}
      </button>
      <button type="button" aria-haspopup="dialog" title="Review clothing layers" onclick={() => showLayers()}>Layers</button>
      <button type="button" aria-pressed={showFabric} onclick={toggleFabric}>Fabric</button>
      {#if top}
        {#if handles.length}
          <button type="button" aria-pressed={editing} disabled={!!studio.track.preview} onclick={() => adjustTop()}>Adjust</button>
        {/if}
        {#if style !== 'jacket'}
          <button type="button" disabled={!!studio.track.preview} onclick={() => adjustTop(true)}>Wear jacket</button>
        {/if}
      {/if}
      {#if grip}
        <div class="handles grip" role="group" aria-label="Fabric grip">
          {#if grip.hand}<select
              aria-label="Gripping hand"
              value={side}
              onchange={(e) => {
                side = e.currentTarget.value === 'left' ? 'left' : 'right';
                holdPiece();
              }}
            >
              <option value="right">Right hand</option><option value="left">Left hand</option>
            </select>{/if}
          <label>
            Pull <input
              type="range"
              min="0"
              max="100"
              value={tension}
              oninput={(e) => {
                tension = e.currentTarget.valueAsNumber;
                grip?.move(tension / 100, lift / 100, slide / 100);
              }}
            /><output>{tension}%</output>
          </label>
          <label>
            Lift <input
              type="range"
              min="-100"
              max="100"
              value={lift}
              oninput={(e) => {
                lift = e.currentTarget.valueAsNumber;
                grip?.move(tension / 100, lift / 100, slide / 100);
              }}
            /><output>{lift}%</output>
          </label>
          <label>
            Slide <input
              type="range"
              min="-100"
              max="100"
              value={slide}
              oninput={(e) => {
                slide = e.currentTarget.valueAsNumber;
                grip?.move(tension / 100, lift / 100, slide / 100);
              }}
            /><output>{slide}%</output>
          </label>
        </div>
      {/if}
      {#if showFabric}
        <div class="fabric" role="group" aria-label="Fabric simulation">
          <label><input type="checkbox" bind:checked={fabricEnabled} onchange={() => cancel()} />Fabric motion</label>
          {#if style !== 'dress' && (studio.value('lifesim.look.bottomStyle') !== 'skirt' || studio.value('lifesim.look.bottomLayer') === 'removed')}
            <button type="button" disabled={!!studio.track.preview} onclick={trySkirt}>Wear skirt</button>
          {/if}
          <button type="button" disabled={!panels || !fabricEnabled || frozen || !!studio.track.preview} onclick={() => gust(1)}>Breeze</button>
          <button type="button" disabled={!panels || !fabricEnabled || frozen || !!studio.track.preview} onclick={() => gust(-1)}>
            Reverse breeze
          </button>
          <button
            type="button"
            disabled={!panels || !fabricEnabled}
            onclick={() => {
              cancel();
              currentRig()?.fabric?.reset();
            }}
          >
            Settle
          </button>
        </div>
      {/if}
      {#if editing && handle}
        <div class="handles" role="group" aria-label="Garment adjustments">
          <select
            aria-label="Garment handle"
            value={handle.key}
            disabled={working || !!studio.track.preview}
            onchange={(e) => {
              cancel();
              handleKey = e.currentTarget.value as HandleKey;
            }}
          >
            {#each handles as h}<option value={h.key}>{h.label}</option>{/each}
          </select>
          <input
            type="range"
            aria-label="Handle position"
            aria-valuetext={displayed + '%'}
            disabled={working || !!studio.track.preview}
            min="0"
            max="100"
            step="1"
            value={displayed}
            onpointerdown={(e) => studio.begin(property, e)}
            oninput={(e) => input(e.currentTarget.valueAsNumber)}
          />
          <output>{Math.round(displayed)}%</output>
          <button type="button" class="action" disabled={!!studio.track.preview} onclick={() => (working ? cancel() : applyAction())}>
            {working ? 'Stop' : amount < 50 ? handle.increase : handle.decrease}
          </button>
          <label><input type="checkbox" disabled={working} bind:checked={instant} />Instant</label>
        </div>
      {/if}
      {#if jacket && !editing}
        <label class="instant"><input type="checkbox" bind:checked={instant} />Instant</label>
      {/if}
    {/if}
    <small role="status">
      {studio.track.preview
        ? 'Keep or revert the timeline preview first.'
        : unavailable ||
          status ||
          (!removed && outfit.get(selected)?.problem) ||
          (showFabric
            ? !panels
              ? 'Wear a skirt, dress or cape to try fabric motion.'
              : !fabricEnabled
                ? 'Motion off · fitted shape only'
                : frozen
                  ? 'Resume motion to try a breeze.'
                  : panels + ' moving ' + (panels === 1 ? 'panel' : 'panels') + ' · Drag to pull, release to settle'
            : '') ||
          (editing && handle ? 'Drag ' + handle.direction + ' on the ' + (handle.anchor === 'zipper' ? 'zipper' : 'cuff') + ' · Esc cancels' : '') ||
          (removed
            ? placed && jacket
              ? 'On the studio floor · Put on to retrieve'
              : 'Style saved · Put on to wear it again'
            : item?.garment === 'rigid'
              ? 'Rigid piece · select or take off'
              : 'Drag fabric to pull · drop on Take off · Esc cancels')}
    </small>
    <dialog bind:this={panel} aria-label="Clothing layers" onclose={() => (review = false)}>
      <header>
        <strong>{review ? 'Review outfit change' : 'Clothing layers'}</strong>
        <button type="button" onclick={() => panel?.close()}>Close</button>
      </header>
      {#if review}
        <p>These pieces change together in one undo step.</p>
        {#each effects as [id, state]}
          <div class="change"><span>{label(id)}</span><b>{state === 'worn' ? 'Put on' : 'Take off'}</b></div>
        {/each}
        {#if unavailable || studio.error}<p role="alert">{unavailable || studio.error}</p>{/if}
        <footer>
          <button type="button" onclick={() => panel?.close()}>Keep outfit</button>
          <button type="button" class="confirm" disabled={!!unavailable || !!studio.track.preview || !effects.length} onclick={startChange}>
            Apply changes
          </button>
        </footer>
      {:else}
        {#if top}
          <div class="change">
            <strong>Try outerwear</strong>
            {#each studio.paths as path}
              <button
                type="button"
                disabled={!!studio.track.preview || style === path.style}
                onclick={() => {
                  studio.edit('lifesim.look.topStyle', path.style);
                  if (!studio.error) {
                    showFabric = false;
                    adjust = true;
                    panel?.close();
                  }
                }}
              >
                Try {path.name}
              </button>
            {/each}
          </div>
        {/if}
        <p>Outer layers first. Select a piece to inspect its fit.</p>
        <div class="pieces">
          {#each stack as piece (piece.id)}
            <button type="button" class="piece" aria-pressed={selected === piece.id} onclick={() => (selected = piece.id)}>
              <span>{piece.label}<small>Layer {piece.layer} · {piece.covers.join(' / ')}</small></span>
              <b>{piece.stowed ? 'Stored' : !piece.worn ? 'Off' : piece.problem ? 'Unavailable' : 'Worn'}</b>
            </button>
          {/each}
        </div>
        {@const current = outfit.get(selected)}
        {#if current}
          <p class="fit">
            {current.label} · {current.material} · {current.symmetry ?? 'center'}
            {#if current.mount}<br />{current.mount.cut} cut · {current.mount.sockets.join(' + ')}{/if}
            {#if current.requires?.length}<br />Requires {current.requires.map(label).join(', ')}{/if}
            {#if current.stowed || current.problem || unavailable}<br />{current.stowed || current.problem || unavailable}{/if}
          </p>
          {#if studio.error}<p role="alert">{studio.error}</p>{/if}
          <footer>
            <button type="button" class="confirm" disabled={!!unavailable || !!studio.track.preview} onclick={change}>
              {removed ? 'Put on' : 'Take off'}
              {current.label}{effects.length > 1 ? '…' : ''}
            </button>
          </footer>
        {/if}
      {/if}
    </dialog>
  {/if}
</div>

<style>
  .pieces {
    max-height: min(46dvh, 24rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0 0.2rem;
  }
  .pieces button:focus-visible {
    outline: 2px solid var(--sodium);
    outline-offset: -2px;
  }
  @media (max-height: 680px) {
    .pieces {
      max-height: calc(86dvh - 16.25rem);
      min-height: 6rem;
    }
    dialog .piece {
      padding: 0.32rem 0.55rem;
    }
    dialog p {
      margin: 0.55rem 0;
    }
  }
  .fabric,
  .handles {
    display: flex;
    gap: 0.4rem;
    width: 100%;
    align-items: center;
    flex-wrap: wrap;
  }
  .handles select {
    max-width: 10rem;
    flex: 1 1 6rem;
  }
  .handles input[type='range'] {
    accent-color: var(--sodium);
    flex: 1 1 5rem;
    min-width: 3rem;
    width: 5rem;
  }
  .handles output {
    font-variant-numeric: tabular-nums;
    min-width: 2.3rem;
  }
  .instant,
  .fabric label,
  .handles label {
    display: flex;
    gap: 0.15rem;
    align-items: center;
  }
  .grip label {
    flex: 1 1 9rem;
    min-width: 0;
  }
  .grip output {
    width: 3rem;
    text-align: right;
  }
  .handles .action {
    background: var(--sodium);
    color: #201707;
    padding-inline: 0.6rem;
  }
  @media (max-width: 520px) {
    .fabric,
    .handles {
      order: 2;
    }
    .wardrobe > button {
      padding: 0.22rem;
    }
  }
  dialog {
    box-sizing: border-box;
    width: min(26rem, 94vw);
    max-height: 86dvh;
    overflow: auto;
    background: var(--raised);
    color: var(--paper);
    border: 1px solid var(--line);
    border-radius: 0.85rem;
    padding: 1rem;
    font-size: 0.88rem;
    box-shadow: 0 1rem 4rem #0007;
    overflow-wrap: anywhere;
  }
  dialog::backdrop {
    background: #060d1bbc;
  }
  header,
  footer,
  .change,
  button.piece {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.55rem;
  }
  header strong {
    font-size: 1.08rem;
  }
  .change {
    padding: 0.8rem 0;
    border-bottom: 1px solid var(--line);
  }
  footer {
    justify-content: flex-end;
    margin-top: 0.85rem;
    flex-wrap: wrap;
  }
  button.piece {
    width: 100%;
    text-align: left;
    padding: 0.6rem 0.75rem;
    margin: 0.35rem 0;
  }
  .piece small {
    display: block;
    margin-top: 0.28rem;
    font-weight: 400;
  }
  dialog p {
    color: var(--muted);
    line-height: 1.5;
  }
  dialog b {
    color: var(--sodium);
    white-space: nowrap;
  }
  dialog button {
    padding-inline: 0.72rem;
  }
  button.confirm {
    background: var(--sodium);
    color: #171b23;
  }
  @media (max-width: 520px) {
    .wardrobe > select {
      order: 1;
      flex-basis: 100%;
    }
    .wardrobe > small {
      order: 2;
    }
  }

  .wardrobe {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-wrap: wrap;
    font-size: 0.78rem;
    min-width: 0;
  }
  button,
  select {
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    color: var(--paper);
    font: inherit;
    min-width: 0;
    padding: 0.32rem;
    cursor: pointer;
    min-height: 2.1rem;
  }
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.28rem;
    font-weight: 650;
  }
  select {
    flex: 1 1 5rem;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  button[aria-pressed='true'] {
    border-color: var(--sodium);
    color: var(--sodium);
    background: var(--sodium-dim);
  }
  button.over {
    background: var(--sodium);
    color: #111826;
  }
  small {
    width: 100%;
    color: var(--muted);
    line-height: 1.15;
    font-size: 0.76rem;
  }
</style>
