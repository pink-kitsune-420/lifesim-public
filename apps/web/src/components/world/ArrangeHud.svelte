<script lang="ts">
  import { furnitureBookOf, roomStartersOf, worldKitOf, type RoomTemplate } from '@lifesim/bundled';
  import { money } from '@lifesim/engine';
  import { onDestroy } from 'svelte';
  import { importCreatorFile } from '../../lib/creator/creator-bundle';
  import { keepRoom, newRoomId, roomFile, roomOfRecord } from '../../lib/creator/room-files';
  import { triggerBlobDownload } from '../../lib/export/scene-exporter';
  import { creatorLibrary } from '../../lib/creator/creator-library';
  import { designOfRecord } from '../../lib/creator/furniture-edit';
  import { session } from '../../lib/session.svelte';
  import { addablesFor } from '../../lib/world/room-addables';
  import { arranger } from '../../lib/world/room-arrange.svelte';
  import RoomPlan from './RoomPlan.svelte';

  // Arranging the room you are in: drag things about in the world or on the floor plan, and save it all at once.
  const it = $derived(arranger.chosen);
  const total = $derived(arranger.bill?.total ?? 0);
  const toBuy = $derived(
    (arranger.bill?.lines ?? [])
      .filter((l) => l.each && l.more > l.fetched)
      .map((l) => (l.more - l.fetched > 1 ? `${l.more - l.fetched} × ${l.label}` : l.label))
      .join(', '),
  );
  const saveFile = (t: RoomTemplate) => {
    const { blob, filename } = roomFile(t);
    triggerBlobDownload(blob, filename);
  };
  let sure = $state(false);
  let find = $state('');
  let libTick = $state(0);
  void creatorLibrary.hydrate().then(() => libTick++);
  onDestroy(creatorLibrary.subscribe(() => libTick++));
  const rooms = $derived.by(() => {
    libTick;
    const { game } = session;
    if (!arranger.choosing || !game) return [];
    const book = furnitureBookOf(game.content);
    const kit = worldKitOf(game.world)?.id ?? 'modern';
    const mine = creatorLibrary.byKind('room').flatMap((r) => {
      const t = roomOfRecord(r, book);
      return t ? [{ t, rec: r.id }] : [];
    });
    const fits = (t: RoomTemplate) => Number(!t.kits?.length || t.kits.includes(kit)) + Number(t.use === arranger.kind);
    const ready = roomStartersOf(game.content)
      .filter((t) => !t.kits?.length || t.kits.includes(kit))
      .map((t) => ({ t, rec: '' }));
    return [
      { id: 'mine', title: 'My rooms', items: mine },
      { id: 'ready', title: 'Rooms to start from', items: ready.sort((a, b) => fits(b.t) - fits(a.t)) },
    ].filter((g) => g.items.length);
  });
  let keepAs = $state('');
  let kept = $state('');
  let fileInput = $state<HTMLInputElement>();
  function keep() {
    const name = keepAs.trim() || arranger.name;
    const t = arranger.template(newRoomId(name), name);
    if (!t) return void (kept = 'There is nothing in this room to keep.');
    keepRoom(t);
    kept = `${t.name} is in My Library.`;
    keepAs = '';
  }
  async function open(files: FileList | null | undefined) {
    const file = files?.[0];
    if (!file) return;
    const res = await importCreatorFile(file.name, await file.arrayBuffer());
    kept = res.notes[0] ?? res.errors[0] ?? '';
    if (fileInput) fileInput.value = '';
  }
  const groups = $derived.by(() => {
    libTick;
    session.version;
    const { game } = session;
    if (!arranger.adding || !game) return [];
    const book = furnitureBookOf(game.content);
    const library = session.shared ? [] : creatorLibrary.byKind('prop').flatMap((r) => (r.payload.design ? (designOfRecord(r, book) ?? []) : []));
    const said = find.trim().toLowerCase();
    return addablesFor(game, arranger.place, library)
      .map((g) => ({ ...g, items: g.items.filter((i) => !said || i.label.toLowerCase().includes(said)) }))
      .filter((g) => g.items.length);
  });
  function key(e: KeyboardEvent) {
    // With Ctrl, which the views leave to the browser.
    if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    if (k === 'y' || e.shiftKey) arranger.redo();
    else arranger.undo();
  }
</script>

<svelte:window onkeydown={key} />

<div class="arrange-hud" class:with-plan={arranger.plan} data-testid="arrange-hud" role="region" aria-label="Arrange {arranger.name}">
  <div class="row head">
    <strong class="title">Arrange {arranger.name}</strong>
    <div class="tools edit">
      <button
        type="button"
        aria-pressed={arranger.adding}
        class:active={arranger.adding}
        onclick={() => ((arranger.adding = !arranger.adding), (arranger.choosing = false))}
      >
        Add
      </button>
      <button
        type="button"
        aria-pressed={arranger.choosing}
        class:active={arranger.choosing}
        onclick={() => ((arranger.choosing = !arranger.choosing), (arranger.adding = false), (kept = ''))}
      >
        Rooms
      </button>
      <button type="button" aria-pressed={arranger.plan} class:active={arranger.plan} onclick={() => (arranger.plan = !arranger.plan)}>
        Floor plan
      </button>
      <button
        type="button"
        aria-pressed={arranger.snap}
        class:active={arranger.snap}
        title="Line things up with walls and each other"
        onclick={() => (arranger.snap = !arranger.snap)}
      >
        Snap
      </button>
      <button type="button" disabled={!arranger.undos} onclick={() => arranger.undo()}>Undo</button>
      <button type="button" disabled={!arranger.redos} onclick={() => arranger.redo()}>Redo</button>
    </div>
    <div class="tools">
      <button type="button" onclick={() => arranger.cancel()}>Cancel</button>
      <button type="button" class="primary" onclick={() => arranger.done()}>{total ? `Done · ${money(total)}` : 'Done'}</button>
    </div>
  </div>

  {#if arranger.adding}
    <div class="add" data-testid="arrange-add">
      <input type="search" placeholder="Find furniture" aria-label="Find furniture" bind:value={find} />
      {#each groups as g (g.id)}
        <h4>{g.title}</h4>
        <div class="items">
          {#each g.items as item (item.id)}
            <button type="button" class="item" onclick={() => arranger.add(item)}>
              {#if item.picture}<img src={item.picture} alt="" />{/if}
              <span>{item.label}</span>
              <small>{item.note}</small>
            </button>
          {/each}
        </div>
      {:else}
        <p class="muted">Nothing by that name.</p>
      {/each}
    </div>
  {/if}

  {#if arranger.choosing}
    <div class="add" data-testid="arrange-rooms">
      <div class="row">
        <input class="keep" type="text" maxlength="80" placeholder={arranger.name} aria-label="Name for this room" bind:value={keepAs} />
        <button type="button" onclick={keep}>Save this room</button>
        <button type="button" onclick={() => fileInput?.click()}>Open a file</button>
        <input hidden type="file" accept=".json,.zip" bind:this={fileInput} data-testid="room-file" onchange={() => void open(fileInput?.files)} />
      </div>
      {#if kept}<p class="muted" role="status">{kept}</p>{/if}
      {#each rooms as g (g.id)}
        <h4>{g.title}</h4>
        <div class="items">
          {#each g.items as { t, rec } (rec || t.id)}
            <div class="room">
              <button type="button" class="item" title={t.description} onclick={() => arranger.use(t)}>
                <svg viewBox="{-t.layout.w / 2 - 0.1} {-t.layout.d / 2 - 0.1} {t.layout.w + 0.2} {t.layout.d + 0.2}" aria-hidden="true">
                  <rect class="floor" x={-t.layout.w / 2} y={-t.layout.d / 2} width={t.layout.w} height={t.layout.d} />
                  {#each t.layout.pieces as p (p.key)}
                    <rect
                      class:flat={p.of === 'rug'}
                      x={-p.w / 2}
                      y={-Math.max(0.08, p.d) / 2}
                      width={p.w}
                      height={Math.max(0.08, p.d)}
                      rx="0.06"
                      transform="translate({p.x} {p.z}) rotate({-p.turn})"
                    />
                  {/each}
                </svg>
                <span>{t.name}</span>
                <small>{t.layout.w.toFixed(1)} × {t.layout.d.toFixed(1)} m</small>
              </button>
              {#if rec}
                <div class="row">
                  <button type="button" aria-label="Download {t.name}" onclick={() => saveFile(t)}>File</button>
                  <button type="button" aria-label="Remove {t.name} from My Library" onclick={() => creatorLibrary.remove(rec)}>Remove</button>
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
    </div>
  {/if}

  {#if arranger.plan}<RoomPlan />{/if}

  {#if it}
    <div class="row chosen" data-testid="arrange-chosen">
      <strong class="name">{it.label}</strong>
      {#if !it.wall}
        <button type="button" aria-label="Turn left 15 degrees" title="15° (Shift+R the other way)" onclick={() => arranger.turn(-15)}>−15°</button>
        <button type="button" onclick={() => arranger.turn(90)}>Turn <span class="kbd">[R]</span></button>
        <button type="button" aria-label="Turn right 15 degrees" title="15° (Shift+R)" onclick={() => arranger.turn(15)}>+15°</button>
      {/if}
      <button type="button" onclick={() => arranger.copy()}>Copy <span class="kbd">[C]</span></button>
      <button type="button" onclick={() => arranger.remove()}>{it.own ? 'Pack up' : 'Put away'} <span class="kbd">[Del]</span></button>
    </div>
  {/if}

  {#if total}
    <div class="row" data-testid="arrange-bill">
      <span>To buy: {toBuy}. Together {money(total)}.</span>
      <button type="button" onclick={() => arranger.leaveGaps()}>Leave these out</button>
    </div>
  {/if}

  {#if arranger.away.length}
    <details class="away">
      <summary>Put away ({arranger.away.length})</summary>
      <div class="row">
        {#each arranger.away as p (p.key)}<button type="button" class="chip" title="Put it back" onclick={() => arranger.putBack(p.key)}>
            {p.label} ↩
          </button>{/each}
      </div>
    </details>
  {/if}

  {#if arranger.warnings.length}
    <ul class="warnings" data-testid="arrange-warnings">
      {#each arranger.warnings.slice(0, 4) as w (w.id)}<li>{w.text}</li>{/each}
      {#if arranger.warnings.length > 4}<li>And {arranger.warnings.length - 4} more.</li>{/if}
    </ul>
  {/if}

  <div class="row foot">
    <span class="status" role="status">
      {#if arranger.notice}{arranger.notice}{:else if it}{it.label}: drag it to move it<span class="keys">, or use the arrow keys</span>.{:else}Tap a
        piece of furniture to move it.{/if}
    </span>
    {#if arranger.arranged}
      {#if sure}
        <span>Forget this arrangement?</span>
        <button type="button" onclick={() => ((sure = false), arranger.reset())}>Yes, start over</button>
        <button type="button" onclick={() => (sure = false)}>No</button>
      {:else}
        <button type="button" title="Let the room arrange itself again" onclick={() => (sure = true)}>Start over</button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .arrange-hud {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    width: min(100%, 44rem);
    max-height: 72vh;
    overflow: auto;
    padding: 0.5rem 0.65rem;
    border: 1px solid var(--sodium);
    border-radius: 10px;
    background: color-mix(in srgb, var(--sunken) 94%, transparent);
    color: var(--paper);
    font-size: 0.8rem;
  }
  .row,
  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem;
  }
  .head {
    justify-content: space-between;
  }
  .name {
    margin-right: 0.3rem;
  }
  .add {
    max-height: 32vh;
    overflow: auto;
  }
  .add input[type='search'] {
    width: 100%;
  }
  .add input {
    padding: 0.3rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--sunken);
    color: var(--paper);
  }
  h4 {
    margin: 0.5rem 0 0.25rem;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .away summary {
    cursor: pointer;
    color: var(--muted);
    padding: 0.2rem 0;
  }
  .keep {
    flex: 1;
    min-width: 8rem;
  }
  .room {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }
  .item svg {
    width: 100%;
    height: 4.6rem;
  }
  .item rect {
    fill: #94a3b8;
  }
  .item rect.floor {
    fill: var(--sunken);
    stroke: var(--line);
    stroke-width: 0.05;
  }
  .item rect.flat {
    fill: #475569;
  }
  .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.2rem, 1fr));
    gap: 0.35rem;
  }
  .item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    padding: 0.35rem;
    white-space: normal;
  }
  .item img {
    width: 3.4rem;
    height: 3.4rem;
    object-fit: contain;
  }
  small,
  .muted {
    color: var(--muted);
  }
  .warnings {
    margin: 0;
    padding-left: 1.1rem;
    color: var(--warn);
  }
  .foot {
    justify-content: space-between;
    padding-top: 0.2rem;
    border-top: 1px solid var(--line);
  }
  .status {
    flex: 1;
    min-width: 9rem;
  }
  button {
    padding: 0.28rem 0.55rem;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 7px;
    background: rgba(15, 23, 42, 0.85);
    color: #f1f5f9;
    font-size: 0.76rem;
    cursor: pointer;
    white-space: nowrap;
  }
  button.active {
    border-color: var(--sodium);
    background: color-mix(in srgb, var(--sodium) 25%, rgba(15, 23, 42, 0.9));
  }
  button.primary {
    border-color: transparent;
    background: var(--sodium);
    color: var(--ink-on-accent);
    font-weight: 700;
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .head {
    position: sticky;
    top: -0.5rem;
    z-index: 1;
    margin: -0.5rem -0.65rem 0;
    padding: 0.5rem 0.65rem 0.1rem;
    background: var(--sunken);
  }
  /* Beside the room rather than on top of it, where there is the width for it. */
  @media (min-width: 1000px) {
    .with-plan {
      align-self: flex-start;
      width: 27rem;
    }
    .with-plan .title {
      flex: 1;
    }
    .with-plan .edit {
      order: 1;
      width: 100%;
    }
  }
  @media (pointer: coarse) {
    .kbd,
    .keys {
      display: none;
    }
    button {
      min-height: 44px;
      min-width: 44px;
    }
  }
  @media (max-width: 640px) {
    .arrange-hud {
      width: 100%;
      max-height: 58vh;
    }
    .title {
      flex: 1;
    }
    .edit {
      order: 1;
      width: 100%;
    }
    .edit button,
    .chosen button {
      flex: 1 1 auto;
      padding-inline: 0.3rem;
    }
    .edit,
    .chosen {
      flex-wrap: nowrap;
    }
    .name {
      display: none;
    }
  }
</style>
