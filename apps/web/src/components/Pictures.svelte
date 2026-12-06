<script lang="ts">
  import { onDestroy } from 'svelte';
  import { artOf, exportPack, importPack, readPack, worldOf, type ArtEntry } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { artTick, backgroundOn, setBackground } from '../lib/art-queue';

  // Pictures (T-1504): every picture this world needs, how many are made, a grid to look them over, one redone, and
  // the queue paused or carried on. Built on the engine's art registry: whichever mods make pictures fill it.
  let tick = $state(0);
  let kind = $state<'place' | 'person' | 'moment'>('place');
  let open = $state<string | null>(null);
  let note = $state<string | null>(null);
  let looking = $state(true);
  let background = $state(backgroundOn());
  const game = session.game!;
  const defs = game.content.art.all();

  let pending = false;
  const offs = defs.map(
    (d) =>
      d.onChange?.(() => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          tick++;
        });
      }) ?? (() => {}),
  );
  onDestroy(() => offs.forEach((off) => off()));

  // Look up what is already made, once, in the list's order (pictures are kept next to the saves).
  void (async () => {
    for (const item of artOf(game)) await game.content.art.get(item.by)?.find?.(item);
    looking = false;
    tick++;
  })();

  const v = $derived.by(() => {
    tick;
    session.version;
    const items = artOf(game);
    const url = (i: ArtEntry) => game.content.art.get(i.by)?.url?.(i.key);
    const st = defs.map((d) => d.status?.()).filter((s) => !!s);
    return {
      items,
      url,
      shown: items.filter((i) => i.kind === kind),
      made: items.filter((i) => url(i)).length,
      drawing: st.some((s) => s.drawing),
      waiting: st.reduce((n, s) => n + s.waiting, 0),
      paused: st.some((s) => s.paused),
      canDraw: st.some((s) => s.canDraw),
      error: st.find((s) => s.lastError)?.lastError ?? null,
      world: worldOf(game),
    };
  });
  const review = $derived(open ? v.items.find((i) => i.key === open) : undefined);

  function makeRest() {
    const seen = new Set(defs.flatMap((d) => d.seenNow?.(game) ?? []));
    const missing = v.items.filter((i) => !v.url(i));
    for (const d of defs) {
      const mine = missing.filter((i) => i.by === d.id);
      d.queue?.(
        mine.filter((i) => seen.has(i.key)),
        true,
      );
      d.queue?.(mine.filter((i) => !seen.has(i.key)));
    }
    if (v.paused) for (const d of defs) d.pause?.(false);
  }
  function pause(p: boolean) {
    for (const d of defs) d.pause?.(p);
  }
  async function redo(item: ArtEntry) {
    const d = game.content.art.get(item.by);
    if (!d?.redo) return;
    await d.redo(game, item.key);
    const fresh = artOf(game).find((i) => i.by === item.by && i.subject === item.subject && i.note === item.note);
    if (fresh) {
      d.queue?.([fresh], true);
      open = fresh.key;
    }
    tick++;
  }

  async function savePack() {
    const pack = await exportPack(game, { world: true });
    const blob = new Blob([JSON.stringify(pack)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${v.world}.art-pack.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    note = `Saved an art pack of ${pack.pictures.length} pictures.`;
  }
  async function loadPack(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const pack = readPack(JSON.parse(await file.text()));
      const r = await importPack(game, pack);
      note = `Imported ${r.added} pictures${r.kept ? `, and kept ${r.kept} of moments still to come` : ''}${r.unused ? ` (${r.unused} in the pack aren't on this world's list)` : ''}.`;
    } catch (err) {
      note = err instanceof Error ? err.message : String(err);
    }
    tick++;
  }
</script>

<div class="pictures">
  {#if review}
    {@const url = v.url(review)}
    <section class="review" aria-label="Picture: {review.label}">
      <div class="big">
        {#if url}<img src={url} alt="{review.label}, {review.note ?? ''}" />{:else}<span>{v.canDraw ? 'Being drawn…' : 'Not made yet'}</span>{/if}
      </div>
      <h3>{review.label}</h3>
      {#if review.note}<p class="muted">{review.note}</p>{/if}
      <div class="buttons">
        {#if v.canDraw && review.kind !== 'moment'}<button onclick={() => redo(review)}>Redo this picture</button>{/if}
        <button onclick={() => (open = null)}>All pictures</button>
      </div>
    </section>
  {:else}
    <section aria-label="Progress">
      <div class="progress" role="progressbar" aria-label="Pictures made" aria-valuemin="0" aria-valuemax={v.items.length} aria-valuenow={v.made}>
        <span style="width:{v.items.length ? (100 * v.made) / v.items.length : 0}%"></span>
      </div>
      <p role="status">
        {v.made} of {v.items.length} made{looking ? ' (looking…)' : ''}{v.drawing ? ' · drawing one' : ''}{v.waiting
          ? ` · ${v.waiting} waiting`
          : ''}{v.paused ? ' · paused' : ''}
      </p>
      {#if v.error}<p class="bad">Last problem: {v.error}</p>{/if}
      <div class="buttons">
        {#if v.canDraw}
          {#if v.made < v.items.length && !v.waiting && !v.drawing}<button onclick={makeRest}>Make the rest</button>{/if}
          {#if v.paused}<button onclick={() => pause(false)}>Go on</button>{:else if v.waiting || v.drawing}<button onclick={() => pause(true)}>
              Pause
            </button>{/if}
        {/if}
      </div>
      {#if v.canDraw}
        <label class="check">
          <input
            type="checkbox"
            checked={background}
            onchange={(e) => {
              background = e.currentTarget.checked;
              setBackground(background);
              if (background) artTick(game, true);
            }}
          />
          Make pictures in the background while you play (they wait while a character is answering)
        </label>
      {/if}
      <div class="buttons">
        {#if !v.canDraw}
          <p class="muted">No picture server is set up (Mods: Scene pictures, Portraits). Pictures from an art pack still show.</p>
        {/if}
      </div>
    </section>

    <div class="tabs" role="tablist" aria-label="Which pictures">
      <button role="tab" aria-selected={kind === 'place'} onclick={() => (kind = 'place')}>Places</button>
      <button role="tab" aria-selected={kind === 'person'} onclick={() => (kind = 'person')}>People</button>
      {#if v.items.some((i) => i.kind === 'moment')}
        <button role="tab" aria-selected={kind === 'moment'} onclick={() => (kind = 'moment')}>Moments</button>
      {/if}
    </div>
    <ul class="grid" aria-label={kind === 'place' ? 'Pictures of places' : kind === 'person' ? 'Portraits' : 'Pictures of moments'}>
      {#each v.shown as item (item.key)}
        {@const url = v.url(item)}
        <li>
          <button
            class="tile"
            class:missing={!url}
            class:portrait={item.kind === 'person'}
            aria-label="{item.label}{item.note ? `, ${item.note}` : ''}{url ? '' : ' (not made yet)'}"
            onclick={() => (open = item.key)}
          >
            {#if url}<img src={url} alt="" loading="lazy" />{/if}
            <span class="cap">{item.kind === 'person' ? item.label : `${item.label} · ${item.note ?? ''}`}</span>
          </button>
        </li>
      {/each}
    </ul>

    <section class="packs" aria-label="Art packs">
      <h3>Art packs</h3>
      <p class="muted">Take this world's pictures to another computer, or bring in ones made with <code>npm run art</code>.</p>
      <div class="buttons">
        <button onclick={savePack} disabled={!v.made}>Save an art pack</button>
        <label class="file">Import an art pack…<input type="file" accept=".json,application/json" onchange={loadPack} /></label>
      </div>
      {#if note}<p class="muted" role="status">{note}</p>{/if}
    </section>
  {/if}
</div>

<style>
  .pictures {
    display: grid;
    gap: 1rem;
  }
  .progress {
    height: 10px;
    border-radius: 5px;
    background: var(--k-tile, var(--raised));
    overflow: hidden;
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--k-accent, var(--sodium));
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .buttons button,
  .file,
  .tabs button {
    min-height: 2.5rem;
    padding: 0 0.85rem;
    border-radius: 10px;
    background: var(--k-tile, var(--raised));
    border: 1px solid var(--k-line, var(--line));
    color: var(--k-ink, var(--paper));
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    cursor: pointer;
  }
  .check {
    display: flex;
    gap: 0.5rem;
    align-items: flex-start;
    margin-top: 0.6rem;
    font-size: var(--t-sm);
  }
  .file input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .file:focus-within {
    outline: 2px solid var(--k-accent, var(--sodium));
  }
  .tabs {
    display: flex;
    gap: 0.4rem;
  }
  .tabs button[aria-selected='true'] {
    border-color: var(--k-accent, var(--sodium));
  }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.4rem;
  }
  .tile {
    position: relative;
    width: 100%;
    aspect-ratio: 3 / 2;
    padding: 0;
    border-radius: 8px;
    overflow: hidden;
    border: 1px solid var(--k-line, var(--line));
    background: var(--k-tile, var(--raised));
  }
  .tile.portrait {
    aspect-ratio: 1;
  }
  .tile.missing {
    border-style: dashed;
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .cap {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    font-size: 11px;
    padding: 2px 4px;
    background: rgb(0 0 0 / 0.55);
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .big {
    aspect-ratio: 3 / 2;
    border-radius: 10px;
    overflow: hidden;
    background: var(--k-tile, var(--raised));
    display: grid;
    place-items: center;
  }
  .big img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .bad {
    color: var(--bad, #e07a6a);
  }
  .muted {
    color: var(--k-muted, var(--muted));
  }
  h3 {
    margin: 0.5rem 0 0;
  }
</style>
