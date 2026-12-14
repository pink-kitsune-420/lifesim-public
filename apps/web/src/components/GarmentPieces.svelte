<script lang="ts">
  import { tick, onDestroy } from 'svelte';
  import GarmentPlacement from './GarmentPlacement.svelte';
  import { placementPath } from '../lib/rig3d/garment-placement';
  import GarmentHandoff from './GarmentHandoff.svelte';
  import { handlingProfile, onOuterwearChange, garmentRooms, garmentSurfaces, garmentMoves, garmentPieces } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import type { GarmentSpace } from '../lib/garment-space';
  let {
    at,
    space,
    carried,
    onCarry,
    onRelocate,
    arrived,
  }: {
    arrived?: number;
    onRelocate?: (id: string, serial: number) => void;
    at?: string;
    space?: GarmentSpace;
    carried?: number;
    onCarry?: (serial: number | undefined) => void;
  } = $props();
  let selector = $state<HTMLSelectElement>();
  let target = $state('');
  let preview = $state<{ key: string; wear?: string }>();
  let selected = $state<number>();
  let recipient = $state('');
  let handoff = $state('');
  let confirm = $state('');
  let status = $state('');
  const inventory = $derived.by(() => {
    void session.version;
    const game = session.game!;
    const all = garmentPieces(game);
    const targets = garmentSurfaces(game);
    const local = all.filter((p) => p.here && (p.support?.id ?? '') === at);
    const pieces = at === undefined ? all : at && !targets.some((t) => t.id === at) ? [] : [...local, ...all.filter((p) => p.kind === 'person')];
    return { rooms: at === undefined ? [] : garmentRooms(game), targets, pieces, moves: garmentMoves(game), game };
  });
  // An occupied spot opens on its contents. At an empty destination
  // keep the copy just retrieved, regardless of inventory reordering.
  const piece = $derived(
    inventory.pieces.find((p) => p.serial === (selected ?? arrived ?? (inventory.pieces[0]?.here ? undefined : carried))) ?? inventory.pieces[0],
  );
  const moves = $derived(inventory.moves.filter((o) => o.move.serial === piece?.serial));
  const support = $derived(piece?.kind === 'floor' ? piece.support : inventory.targets.find((s) => s.id === (at ?? target)));
  const move = $derived(
    moves.find((o) => (piece?.kind === 'floor' ? o.move.mode === 'collect' : o.move.mode === 'place' && o.move.surface === support?.id)),
  );
  const transfers = $derived(
    at === undefined
      ? []
      : moves
          .filter((o) => o.move.mode === 'relocate' || o.move.mode === 'deliver')
          .map((o) => {
            const { surface, destination } = o.move;
            const room = destination ? inventory.rooms.find((r) => r.id === destination) : undefined;
            const name = (room?.targets ?? inventory.targets).find((t) => t.id === surface)?.label ?? 'Floor';
            return {
              id: surface ?? '',
              destination,
              key: o.key,
              label: room ? room.name + ' · ' + name : name,
              reason: o.enabled ? undefined : (o.reason ?? 'Unavailable'),
            };
          }),
  );
  const wear = $derived(moves.find((o) => o.move.mode === 'wear'));
  let profileRevision = $state(0);
  onDestroy(onOuterwearChange(() => profileRevision++));
  const path = $derived.by(() => {
    void profileRevision;
    return piece && (handlingProfile(piece.item) ?? placementPath(piece));
  });
  $effect(() => {
    if (preview && (preview.key !== move?.key || !move.enabled || preview.wear !== wear?.key)) {
      preview = undefined;
      status = 'The move changed. Review this garment again.';
    }
  });
  function complete(mode: 'place' | 'wear' | 'collect') {
    if (!preview) return;
    const key = mode === 'wear' ? preview.wear : preview.key;
    preview = undefined;
    if (key) perform(key);
  }
  const offers = $derived(moves.filter((o) => o.move.mode === 'give'));
  const offer = $derived(offers.find((o) => o.move.recipient === recipient));
  $effect(() => {
    if (handoff && (offer?.key !== handoff || !offer.enabled)) {
      handoff = confirm = '';
      status = 'The offer changed. You still own this copy.';
    }
  });
  function clear() {
    handoff = '';
    preview = undefined;
    target = '';
    recipient = confirm = status = '';
  }
  function perform(key: string) {
    const action = moves.find((o) => o.key === key);
    if (!action?.enabled || (action.move.mode === 'give' && confirm !== key)) return;
    const label = action.label;
    if (at !== undefined) {
      selected = action.move.serial;
      void tick().then(() => selector?.focus());
    }
    session.mutate((g) => {
      const result = g.perform(key);
      if (result.ok && at !== undefined) {
        const relocate = action.move.mode === 'relocate' || action.move.mode === 'deliver';
        onCarry?.(action.move.mode === 'place' || relocate ? undefined : action.move.serial);
        if (relocate) onRelocate?.(action.move.surface ?? '', action.move.serial);
      }
      status = result.ok ? label + '.' : (result.reason ?? 'Please review the garment again.');
    });
    confirm = recipient = '';
    target = '';
  }
</script>

{#if piece || status}
  <section aria-label="Individual garments" class="pieces">
    {#if piece}
      {#if at === undefined}<div class="head">
          <strong>Individual garments</strong>
          <span>{inventory.pieces.filter((p) => p.kind === 'floor').length} placed at home</span>
        </div>{/if}
      <label>
        {at === undefined ? 'Garment' : 'Choose a copy'}
        <select
          bind:this={selector}
          aria-label="Individual garment"
          value={piece.serial}
          onchange={(e) => {
            clear();
            selected = Number(e.currentTarget.value);
          }}
        >
          {#each inventory.pieces as p (p.serial)}
            <option value={p.serial}>
              {p.label} #{p.serial} · {p.equipped
                ? 'Worn'
                : p.kind === 'floor'
                  ? at !== undefined
                    ? 'Here'
                    : p.roomName + ' · ' + (p.support?.label ?? 'floor')
                  : 'Carried'}{p.look ? ' · Saved look' : ''}
            </option>
          {/each}
        </select>
      </label>
      {#if piece.bag}
        <small>Setting down a bag changes available capacity. Your belongings stay with you. Picking up a bag can activate it automatically.</small>
      {/if}
      {#if at === undefined && piece.kind === 'person' && inventory.targets.length}
        <label>
          Place on
          <select
            aria-label="Placement surface"
            value={support?.id ?? ''}
            onchange={(e) => {
              clear();
              target = e.currentTarget.value;
            }}
          >
            <option value="">Home floor</option>
            {#each inventory.targets as surface}
              <option value={surface.id}>{surface.label}{surface.occupied ? ' · Occupied' : ''}</option>
            {/each}
          </select>
        </label>
      {/if}
      <div class="actions">
        {#if path && move?.enabled}
          <button
            type="button"
            onclick={() => {
              if (move) {
                confirm = recipient = status = '';
                preview = { key: move.key, wear: wear?.key };
              }
            }}
          >
            {piece.kind === 'floor' ? 'Pick up in 3D' : 'Place in 3D'}
          </button>
        {/if}
        {#each moves.filter((o) => o.move.mode !== 'give' && o.move.mode !== 'relocate' && o.move.mode !== 'deliver' && (o.move.mode !== 'place' || o.move.surface === support?.id)) as option (option.key)}
          <button type="button" disabled={!option.enabled} onclick={() => perform(option.key)}>
            {option.move.mode === 'place'
              ? support
                ? 'Place on ' + support.label
                : piece.equipped
                  ? 'Take off and place at home'
                  : 'Place on home floor'
              : option.move.mode === 'collect'
                ? 'Pick up'
                : 'Pick up and wear'}
          </button>
          {#if !option.enabled}<small>{option.reason}</small>{/if}
        {/each}
      </div>
      {#if transfers.length}
        <details>
          <summary>Move without animation</summary>
          {#if transfers.some((t) => t.destination)}<small>Choosing another room takes you there with this garment.</small>{/if}
          <div class="actions">
            {#each transfers as t (t.key)}
              <button type="button" disabled={!!t.reason} onclick={() => perform(t.key)}>Move to {t.label}</button>
              {#if t.reason}<small>{t.reason}</small>{/if}
            {/each}
          </div>
        </details>
      {/if}
      {#if preview && preview.key === move?.key}
        <GarmentPlacement
          {piece}
          {space}
          surfaceId={support?.id ?? ''}
          height={support?.height ?? 0}
          label={support?.label ?? 'floor'}
          wearReason={wear?.enabled ? undefined : (wear?.reason ?? 'Wear unavailable')}
          oncancel={() => (preview = undefined)}
          {transfers}
          ontransfer={(key) => {
            if (preview && transfers.some((t) => t.key === key && !t.reason)) {
              preview = undefined;
              perform(key);
            }
          }}
          onfinish={complete}
        />
      {/if}
      {#if !path && piece.look}<small>Install the saved outerwear profile for 3D handling. Instant actions keep its look.</small>{/if}
      {#if at === undefined && piece.kind === 'person' && !piece.equipped}
        {#if offers.length}
          <label>
            Offer to
            <select
              aria-label="Offer garment to"
              value={recipient}
              onchange={(e) => {
                recipient = e.currentTarget.value;
                confirm = status = '';
              }}
            >
              <option value="">Choose someone here</option>
              {#each offers as o}<option value={o.move.recipient}>{inventory.game.char(o.move.recipient!).name}</option>{/each}
            </select>
          </label>
          {#if offer}
            {#if !offer.enabled}<small>{offer.reason}</small>
            {:else if confirm === offer.key}
              {#if handoff === offer.key}
                <GarmentHandoff
                  {piece}
                  recipient={offer.move.recipient!}
                  oncancel={() => {
                    handoff = '';
                  }}
                  onfinish={() => {
                    const key = handoff;
                    handoff = '';
                    perform(key);
                  }}
                />
              {/if}
              <p>{offer.label}? They will own this copy. This gift cannot be undone.</p>
              <div class="actions">
                <button type="button" onclick={clear}>Keep garment</button><button type="button" onclick={() => perform(offer.key)}>
                  Confirm gift
                </button>
                <button type="button" onclick={() => (handoff = offer!.key)}>Hand over in 3D</button>
              </div>
            {:else}<button type="button" onclick={() => (confirm = offer.key)}>Review gift</button>{/if}
          {/if}
        {:else}<small>Meet someone you know to offer this piece as a gift.</small>{/if}
      {/if}
      <small>These actions change belongings. Edit your visual outfit separately in Look Studio.</small>
    {/if}
    {#if status}<p role="status">{status}</p>{/if}
  </section>
{:else if at !== undefined}<p>Nothing here. Pick up a garment at another spot first.</p>{/if}

<style>
  summary {
    cursor: pointer;
    padding: 0.35rem 0;
  }
  .pieces {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.65rem;
    min-width: 0;
    padding: 0.85rem;
    margin: 0.6rem 0 1rem;
    border: 1px solid var(--line);
    border-radius: var(--r-sm);
    background: var(--sunken);
    font-size: var(--t-sm);
  }
  .head,
  .actions,
  label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
  }
  label {
    min-width: 0;
  }
  .head {
    justify-content: space-between;
  }
  select,
  button {
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--line);
    font: inherit;
    border-radius: var(--r-sm);
    padding: 0.4rem 0.65rem;
    min-height: 2.4rem;
    max-width: 100%;
  }
  select {
    min-width: 0;
    flex: 1 1 13rem;
  }
  @media (max-width: 480px) {
    select {
      flex-basis: 100%;
    }
  }
  button {
    cursor: pointer;
    font-weight: 600;
  }
  button:hover:not(:disabled) {
    border-color: currentColor;
  }
  button:disabled {
    cursor: default;
    opacity: 0.6;
  }
  small,
  span {
    color: var(--muted);
    font-size: 0.9em;
  }
  p {
    margin: 0;
  }
</style>
