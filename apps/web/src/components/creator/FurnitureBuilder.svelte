<script module lang="ts">
  const KEPT = 'lifesim.furnitureBuilder.v1';
</script>

<script lang="ts">
  import { onDestroy, onMount, untrack } from 'svelte';
  import { money } from '@lifesim/engine';
  import {
    BUILTIN_FURNITURE,
    FURNITURE_LIMITS,
    FURNITURE_USES,
    PROP_PART,
    architectureForTradition,
    artStylePresets,
    buildDesign,
    checkDesign,
    designCost,
    designPrice,
    designSize,
    designUses,
    designWeight,
    furnitureBookOf,
    ownedDesigns,
    readFurnitureDesign,
    resizeDesign,
    roomsOfPlace,
    scaleTraditionsOf,
    BUILTIN_SCALE_TRADITIONS,
    WORLD_KITS,
    whyNotFurnish,
    worldKitOf,
    type FurnitureDesign,
    type FurniturePart,
    type WorldKitId,
  } from '@lifesim/bundled';
  import { creatorLibrary, type CreatorAssetRecord } from '../../lib/creator/creator-library';
  import { importCreatorFile } from '../../lib/creator/creator-bundle';
  import {
    addPart,
    addSlot,
    copyOf,
    designFromProp,
    designOfRecord,
    dropUnusedSlots,
    duplicatePart,
    edit,
    findPart,
    libraryDraft,
    partLabel,
    redo,
    removePart,
    setSlot,
    settle,
    startEdits,
    toggleUse,
    turnPart,
    undo,
    updatePart,
    useKinds,
    useLabel,
    type Edits,
  } from '../../lib/creator/furniture-edit';
  import { draftFromWords, draftWithModel, type FurnitureDraft } from '../../lib/creator/furniture-draft';
  import { exportFurniture, furnitureFile, furniturePackFile } from '../../lib/creator/furniture-files';
  import { CREATOR_PROP_CATALOG } from '../../lib/export/asset-catalog-exporter';
  import { triggerBlobDownload } from '../../lib/export/scene-exporter';
  import { currentArtStyle } from '../../lib/art-style.svelte';
  import { endpointURL } from '../../lib/scene2d/art';
  import { session } from '../../lib/session.svelte';
  import FurnitureStage, { type FigurePose, type StageView } from './FurnitureStage.svelte';

  let { onStage }: { /** Take it to the Scene Studio. */ onStage?: (rec: CreatorAssetRecord) => void } = $props();

  const game = $derived(session.game);
  const book = $derived(game ? furnitureBookOf(game.content) : BUILTIN_FURNITURE);
  const traditions = $derived(game ? scaleTraditionsOf(game.content) : BUILTIN_SCALE_TRADITIONS);

  function first(): FurnitureDesign {
    try {
      const kept = localStorage.getItem(KEPT);
      const { design } = kept ? readFurnitureDesign(JSON.parse(kept), book) : { design: null };
      if (design) return design;
    } catch {
      // Nothing kept, or nothing that can be read: start afresh.
    }
    return copyOf((book.starters().find((s) => s.id === 'bench') ?? book.starters()[0]!).design);
  }
  let edits = $state.raw<Edits>(startEdits(untrack(first)));
  const design = $derived(edits.now);
  let selected = $state<string | null>(null);
  let note = $state('');
  /** A draft to look at, until it is taken or thrown away. */
  let offer = $state.raw<FurnitureDraft | null>(null);
  let stage = $state<FurnitureStage>();

  $effect(() => {
    const now = design;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(KEPT, JSON.stringify(now));
      } catch {
        // A full or closed store only costs the unsaved piece.
      }
    }, 300);
    return () => clearTimeout(t);
  });

  function change(next: FurnitureDesign, about?: string) {
    edits = edit(edits, next, about);
    if (selected && !findPart(next, selected)) selected = null;
  }
  function open(next: FurnitureDesign, said = '') {
    edits = edit(settle(edits), next);
    selected = null;
    offer = null;
    note = said;
  }
  export function openRecord(rec: CreatorAssetRecord): boolean {
    const it = designOfRecord(rec, book);
    if (it) open(it, `Opened ${it.name}.`);
    return !!it;
  }

  // ---- what it is looked at with
  let view = $state<StageView>(window.innerWidth < 700 ? '3d' : 'split');
  let artStyleId = $state(untrack(() => currentArtStyle()?.id ?? 'semi-realistic-anime'));
  const styles = artStylePresets();
  let world = $state<WorldKitId | ''>(untrack(() => (session.game && (worldKitOf(session.game.world)?.id as WorldKitId)) || ''));
  let room = $state(true);
  let pose = $state<FigurePose>('stand');
  let traditionId = $state('standard');
  const tradition = $derived(traditions.find((t) => t.id === traditionId) ?? traditions[0]!);
  const body = $derived(architectureForTradition(tradition));
  const shown = $derived(offer?.design ?? design);
  const canSit = $derived(designUses(shown, book).some((u) => u.kind === 'sit' || u.kind === 'lie'));

  const part = $derived(findPart(design, selected));
  const partDef = $derived(part && book.part(part.kind));
  const size = $derived(designSize(design, book));
  const kinds = $derived(useKinds(design, book));
  const issues = $derived(
    checkDesign(design, book, {
      seatHeightM: body.seatHeightM,
      doorW: body.doorWidthM,
      doorH: body.doorHeightM,
      longM: tradition.occupant.bodyPlan === 'quadruped' ? tradition.occupant.depthM : undefined,
    }),
  );
  const groups = $derived([...new Set(book.parts().map((p) => p.group))].map((g) => ({ g, parts: book.parts().filter((p) => p.group === g) })));
  const cm = (m: number) => Math.round(m * 1000) / 10;

  // ---- parts
  function put(kind: string) {
    if (!kind) return;
    const prop = kind.startsWith('prop:') ? CREATOR_PROP_CATALOG.find((e) => `prop:${e.id}` === kind) : undefined;
    const made = addPart(design, book, kind, prop && { kind: prop.kind, w: prop.defaultW, d: prop.defaultD });
    if (!made) {
      note = `A piece can have ${FURNITURE_LIMITS.parts} parts.`;
      return;
    }
    change(made.design);
    selected = made.part;
    note = '';
  }
  const set = (to: Partial<Omit<FurniturePart, 'id'>>, about: string) => part && change(updatePart(design, book, part.id, to), `${about}:${part.id}`);
  function copy() {
    const made = part && duplicatePart(design, book, part.id);
    if (!made) return;
    change(made.design);
    selected = made.part;
  }
  const drop = () => part && change(dropUnusedSlots(removePart(design, book, part.id)));
  const back = () => (edits = undo(edits));
  const again = () => (edits = redo(edits));
  $effect(() => {
    if (selected && !findPart(design, selected)) selected = null;
  });

  function key(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && (k === 'z' || k === 'y')) {
      if (k === 'y' || e.shiftKey) again();
      else back();
    } else if (mod || !part || offer) return;
    else {
      const step = e.shiftKey ? 0.1 : 0.01;
      const to: Record<string, () => void> = {
        arrowleft: () => set({ x: part.x - step }, 'move'),
        arrowright: () => set({ x: part.x + step }, 'move'),
        arrowup: () => set({ z: part.z - step }, 'move'),
        arrowdown: () => set({ z: part.z + step }, 'move'),
        pageup: () => set({ y: part.y + step }, 'move'),
        pagedown: () => set({ y: part.y - step }, 'move'),
        r: () => change(turnPart(design, book, part.id)),
        d: copy,
        delete: drop,
        backspace: drop,
        escape: () => (selected = null),
      };
      if (!to[k]) return;
      to[k]();
    }
    e.preventDefault();
  }

  // ---- a first version from words
  let words = $state('');
  const ai = untrack(() => (session.game?.content ?? session.preview.content).settings('ai'));
  let useModel = $state(false);
  let changeThis = $state(false);
  let url = $state(String(ai.endpoint || 'http://127.0.0.1:8080/v1'));
  let model = $state(String(ai.model || ''));
  let token = $state('');
  let strict = $state(ai.structured === 'json_schema');
  const server = $derived(endpointURL(url));
  const savedKey = $derived(!!server && server === endpointURL(String(ai.endpoint)) && !!ai.apiKey);
  let job = $state.raw<AbortController | null>(null);
  onDestroy(() => job?.abort());

  async function draft() {
    if (job || !words.trim()) return;
    note = '';
    selected = null;
    const plain = () => {
      offer = draftFromWords(words, book);
      if (!offer) note = `No kind of furniture I know is in that. Try one of these: ${book.starters().map((s) => s.label.toLowerCase()).join(', ')}.`; // prettier-ignore
    };
    if (!useModel) return plain();
    if (!server) {
      note = 'The address of the chat server isn’t complete.';
      return;
    }
    const attempt = (job = new AbortController());
    try {
      const made = await draftWithModel(
        { endpoint: server, model: model.trim(), apiKey: token.trim() || (savedKey ? String(ai.apiKey) : ''), strict },
        words,
        book,
        changeThis ? design : null,
        attempt.signal,
      );
      if (!attempt.signal.aborted) offer = made;
    } catch (e) {
      if (attempt.signal.aborted) return;
      const why = (e as Error).message;
      if (!changeThis) plain();
      note = offer && !changeThis ? `The model didn’t manage it (${why}), so this one is made from your words alone.` : why;
    } finally {
      job = null;
    }
  }

  // ---- the library
  let rev = $state(0);
  onMount(() => {
    void creatorLibrary.hydrate().then(() => rev++);
    return creatorLibrary.subscribe(() => rev++);
  });
  const mine = $derived.by(() => {
    void rev;
    return creatorLibrary.byKind('prop');
  });
  const saved = $derived(mine.find((r) => r.id === `furniture-${design.id}`));
  const unsaved = $derived(!saved || JSON.stringify(saved.payload.design) !== JSON.stringify(design));

  function save(): CreatorAssetRecord {
    const clean = design.name.trim() ? design : { ...design, name: 'Custom furniture' };
    const rec = creatorLibrary.save(libraryDraft(clean, book, stage?.picture()));
    note = `Saved ${rec.name} to My Library.`;
    return rec;
  }
  let file = $state<HTMLInputElement>();
  async function bringIn(files: FileList | null | undefined) {
    for (const f of [...(files ?? [])]) {
      const res = await importCreatorFile(f.name, await f.arrayBuffer());
      const it = res.imported.map((r) => designOfRecord(r, book)).find((d) => d);
      if (it) open(it);
      note = [...res.notes, ...res.errors].join(' ');
    }
    if (file) file.value = '';
  }

  // ---- into a life
  const homeId = $derived(game?.player.homeId ?? '');
  const home = $derived.by(() => {
    void session.version;
    return game?.world.places[homeId];
  });
  const rooms = $derived(home ? roomsOfPlace(home) : []);
  let roomId = $state('');
  const noHome = $derived.by(() => {
    void session.version;
    if (!game) return 'Open one of your lives first, then come back here.';
    if (session.shared) return 'Your own furniture only works in solo lives for now.';
    if (!homeId) return 'You have no home to put it in.';
    return whyNotFurnish(game, game.player.id, homeId);
  });
  const inLife = $derived.by(() => {
    void session.version;
    return !!game && Object.hasOwn(ownedDesigns(game.world), design.id);
  });
  const cost = $derived.by(() => {
    void session.version;
    return game ? designCost(game, design) : 0;
  });
  function putAtHome() {
    if (!game || noHome) return;
    save();
    let res = { ok: false, message: '' };
    session.mutate((g) => (res = buildDesign(g, g.player.id, homeId, $state.snapshot(design) as FurnitureDesign, roomId || undefined)));
    note = res.message;
  }

  // ---- files
  let busy = $state(false);
  async function exportAs(kind: string) {
    if (!kind || busy) return;
    busy = true;
    try {
      const kit = design.matchWorld && world ? world : null;
      const out =
        kind === 'design'
          ? furnitureFile(design)
          : kind === 'pack'
            ? furniturePackFile([design], design.name, book)
            : await exportFurniture(design, kind as 'glb' | 'blender-zip' | 'stl', book, kit);
      triggerBlobDownload(out.blob, out.filename);
      note = `Exported ${out.filename}.`;
    } catch (e) {
      note = `The export failed: ${(e as Error).message}`;
    } finally {
      busy = false;
    }
  }
</script>

{#snippet length(label: string, value: number, put: (m: number) => void, min: number = FURNITURE_LIMITS.minM, max: number = FURNITURE_LIMITS.maxM)}
  <label>
    {label}
    <input
      type="number"
      inputmode="decimal"
      step="1"
      min={cm(min)}
      max={cm(max)}
      value={cm(value)}
      onchange={(e) => {
        const n = e.currentTarget.valueAsNumber;
        if (Number.isFinite(n)) put(n / 100);
        // What was typed may have been out of bounds or no number at all.
        e.currentTarget.value = String(cm(value));
      }}
    />
  </label>
{/snippet}

<div class="fb" data-testid="furniture-builder">
  <div class="bar">
    <input
      class="name"
      aria-label="Name"
      maxlength="64"
      value={design.name}
      oninput={(e) => change({ ...design, name: e.currentTarget.value }, 'name')}
    />
    <button type="button" disabled={!edits.past.length || !!offer} onclick={back}>Undo</button>
    <button type="button" disabled={!edits.future.length || !!offer} onclick={again}>Redo</button>
    <span class="gap"></span>
    <button type="button" class="main" data-testid="furniture-save" disabled={!!offer} onclick={save}>
      {unsaved ? 'Save to My Library' : 'Saved'}
    </button>
    <select
      aria-label="Export"
      disabled={busy || !!offer}
      value=""
      onchange={(e) => (void exportAs(e.currentTarget.value), (e.currentTarget.value = ''))}
    >
      <option value="">{busy ? 'Exporting…' : 'Export…'}</option>
      <option value="design">LifeSim furniture (.json)</option>
      <option value="pack">LifeSim pack (.json)</option>
      <option value="glb">3D model (.glb)</option>
      <option value="blender-zip">Blender (.zip)</option>
      <option value="stl">3D print (.stl)</option>
    </select>
  </div>
  {#if note}<p class="note" role="status" data-testid="furniture-note">{note}</p>{/if}

  <div class="cols">
    <section class="side start" aria-label="Start">
      <h3>Describe it</h3>
      <textarea
        rows="2"
        maxlength="1200"
        aria-label="Describe a piece of furniture"
        placeholder="Low oak bench, 140 cm"
        bind:value={words}
        onkeydown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void draft();
          }
        }}></textarea>
      <label class="check"><input type="checkbox" bind:checked={useModel} />Ask an AI model</label>
      {#if useModel}
        <label class="check"><input type="checkbox" bind:checked={changeThis} />Change the piece I have open</label>
        <details>
          <summary>Model</summary>
          <label>Chat server<input value={url} oninput={(e) => ((url = e.currentTarget.value), (token = ''))} /></label>
          <label>Chat model<input bind:value={model} placeholder="Server default" /></label>
          <label>
            API key<input type="password" autocomplete="off" bind:value={token} placeholder={savedKey ? 'Saved for this address' : 'Optional'} />
          </label>
          <label class="check"><input type="checkbox" bind:checked={strict} />Server supports JSON schemas</label>
        </details>
      {/if}
      {#if job}
        <button type="button" onclick={() => job?.abort()}>Stop</button>
      {:else}
        <button type="button" data-testid="furniture-draft" disabled={!words.trim()} onclick={() => void draft()}>Make a draft</button>
      {/if}

      <h3>Start from</h3>
      <div class="chips">
        {#each book.starters() as s (s.id)}
          <button type="button" onclick={() => open(copyOf(s.design))}>{s.label}</button>
        {/each}
      </div>
      <select
        aria-label="Start from a built-in piece"
        value=""
        onchange={(e) => {
          const it = designFromProp(e.currentTarget.value);
          if (it) open(it);
          e.currentTarget.value = '';
        }}
      >
        <option value="">A built-in piece…</option>
        {#each CREATOR_PROP_CATALOG as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
      </select>

      <h3>My furniture</h3>
      {#if mine.length}
        <ul class="mine">
          {#each mine as r (r.id)}
            <li class:open={r.id === saved?.id}>
              <button
                type="button"
                class="pick"
                onclick={() =>
                  openRecord(r) || (note = `${r.name} is a finished model, without parts to change. It can be placed in the Scene Studio.`)}
              >
                {#if r.thumbnailDataUrl}<img src={r.thumbnailDataUrl} alt="" />{/if}
                <span>{r.name}<small>{r.description}</small></span>
              </button>
              <button type="button" aria-label={`Remove ${r.name} from My Library`} onclick={() => creatorLibrary.remove(r.id)}>✕</button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="quiet">What you save shows up here.</p>
      {/if}
      <button type="button" onclick={() => file?.click()}>Import…</button>
      <input
        hidden
        type="file"
        multiple
        accept=".json,.zip,.glb,.vrm"
        data-testid="furniture-import"
        bind:this={file}
        onchange={() => void bringIn(file?.files)}
      />
    </section>

    <section class="middle" aria-label="View">
      <div class="view">
        <div class="seg" role="group" aria-label="View">
          {#each [['split', 'Both'], ['3d', '3D'], ['2d', '2D']] as const as [id, label]}
            <button type="button" aria-pressed={view === id} onclick={() => (view = id)}>{label}</button>
          {/each}
        </div>
        <select aria-label="Art style" bind:value={artStyleId}>
          {#each styles as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
        </select>
        <select aria-label="World" bind:value={world}>
          <option value="">Modern world</option>
          {#each Object.keys(WORLD_KITS) as id (id)}<option value={id}>{WORLD_KITS[id as WorldKitId].label}</option>{/each}
        </select>
        <select aria-label="Made for" bind:value={traditionId}>
          {#each traditions as t (t.id)}<option value={t.id}>{t.label}</option>{/each}
        </select>
        <select aria-label="Person" bind:value={pose}>
          <option value="stand">Someone beside it</option>
          <option value="use" disabled={!canSit}>{canSit ? 'Someone using it' : 'Nobody can sit or lie on it'}</option>
          <option value="none">Nobody</option>
        </select>
        <label class="check"><input type="checkbox" bind:checked={room} />Room</label>
      </div>
      <div class="stagebox">
        <FurnitureStage
          bind:this={stage}
          bind:selected
          design={shown}
          {book}
          kit={world || null}
          {artStyleId}
          {view}
          {tradition}
          pose={pose === 'use' && !canSit ? 'stand' : pose}
          {room}
          locked={!!offer}
          onmove={(id, to) => change(updatePart(design, book, id, to), `drag:${id}`)}
          ondrop={() => (edits = settle(edits))}
          onkey={key}
        />
      </div>
      {#if offer}
        <div class="offer" role="status" data-testid="furniture-offer">
          <strong>Draft: {offer.design.name}</strong>
          <span>{offer.notes.join(' ')}</span>
          <button type="button" class="main" onclick={() => offer && open(offer.design)}>Use this</button>
          <button type="button" onclick={() => (offer = null)}>Discard</button>
        </div>
      {:else}
        <div class="check-list" data-testid="furniture-check">
          {#each issues as i, n (`${i.id}:${i.part ?? n}`)}
            <p>
              <span>{i.text}</span>
              {#if i.part}<button type="button" onclick={() => (selected = i.part!)}>Show</button>{/if}
              {#if i.fix}{@const fix = i.fix}<button type="button" class="main" onclick={() => change(fix.design)}>{fix.label}</button>{/if}
            </p>
          {:else}
            <p class="fine">It stands, holds together and fits through the door.</p>
          {/each}
        </div>
      {/if}
      <div class="use-it">
        <div>
          <label>
            Room
            <select bind:value={roomId} disabled={!!noHome}>
              <option value="">Wherever it suits</option>
              {#each rooms as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
            </select>
          </label>
          <button type="button" class="main" data-testid="furniture-home" disabled={!!noHome || !!offer} onclick={putAtHome}>
            {inLife ? 'Update it at home' : cost ? `Put in my home · ${money(cost)}` : 'Put in my home'}
          </button>
          <button type="button" disabled={!!offer} onclick={() => onStage?.(save())}>Use in Scene Studio</button>
        </div>
        {#if noHome}<p class="quiet" data-testid="furniture-no-home">{noHome}</p>{/if}
      </div>
    </section>

    <section class="side edit" aria-label="Parts" inert={!!offer}>
      <h3>Whole piece</h3>
      <div class="three">
        {@render length('Width cm', size.w, (m) => change(resizeDesign(design, { w: m }, book)))}
        {@render length('Depth cm', size.d, (m) => change(resizeDesign(design, { d: m }, book)))}
        {@render length('Height cm', size.h, (m) => change(resizeDesign(design, { h: m }, book)))}
      </div>
      <p class="quiet">About {designWeight(design, book)} kg · worth {money(designPrice(design, book))}</p>
      <fieldset>
        <legend>What it is for</legend>
        <div class="chips">
          {#each FURNITURE_USES as u (u)}
            <button type="button" aria-pressed={kinds.includes(u)} onclick={() => change(toggleUse(design, book, u))}>{useLabel(u)}</button>
          {/each}
        </div>
      </fieldset>

      <h3>Parts</h3>
      <ul class="parts">
        {#each design.parts as p (p.id)}
          <li>
            <button type="button" aria-pressed={selected === p.id} onclick={() => (selected = selected === p.id ? null : p.id)}>
              <i style:background={design.slots[p.slot]?.color}></i>{partLabel(p, book)}{p.mirror ? ' ×2' : ''}
              <small>{Math.round(cm(p.w))}×{Math.round(cm(p.d))}×{Math.round(cm(p.h))}</small>
            </button>
          </li>
        {/each}
      </ul>
      <select aria-label="Add a part" value="" onchange={(e) => (put(e.currentTarget.value), (e.currentTarget.value = ''))}>
        <option value="">Add a part…</option>
        {#each groups as { g, parts } (g)}
          <optgroup label={g}>
            {#each parts as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
          </optgroup>
        {/each}
        <optgroup label="Built-in pieces">
          {#each CREATOR_PROP_CATALOG as p (p.id)}<option value={`prop:${p.id}`}>{p.label}</option>{/each}
        </optgroup>
      </select>

      {#if part}
        <div class="part" data-testid="furniture-part">
          <h3>{partLabel(part, book)}</h3>
          <div class="three">
            {@render length('Width', part.w, (m) => set({ w: m }, 'w'))}
            {@render length('Depth', part.d, (m) => set({ d: m }, 'd'))}
            {@render length('Height', part.h, (m) => set({ h: m }, 'h'))}
            {@render length('Across', part.x, (m) => set({ x: m }, 'x'), -FURNITURE_LIMITS.maxM)}
            {@render length('Forward', part.z, (m) => set({ z: m }, 'z'), -FURNITURE_LIMITS.maxM)}
            {@render length('Up', part.y, (m) => set({ y: m }, 'y'), 0)}
          </div>
          {#each partDef?.options ?? [] as o (o.id)}
            {#if o.type === 'flag'}
              <label class="check">
                <input
                  type="checkbox"
                  checked={(part.opts?.[o.id] ?? o.default) === true}
                  onchange={(e) => set({ opts: { ...part.opts, [o.id]: e.currentTarget.checked } }, o.id)}
                />{o.label}
              </label>
            {:else}
              {@const v = Number(part.opts?.[o.id] ?? o.default)}
              <label>
                {o.label} · {o.max <= 0.5 ? `${cm(v)} cm` : v}
                <input
                  type="range"
                  min={o.min}
                  max={o.max}
                  step={o.step}
                  value={v}
                  oninput={(e) => set({ opts: { ...part.opts, [o.id]: e.currentTarget.valueAsNumber } }, `opt-${o.id}`)}
                  onchange={() => (edits = settle(edits))}
                />
              </label>
            {/if}
          {/each}
          <label>
            Made of
            <select value={part.slot} onchange={(e) => set({ slot: e.currentTarget.value }, 'slot')}>
              {#each Object.entries(design.slots) as [id, s] (id)}<option value={id}>{s.label}</option>{/each}
            </select>
          </label>
          {#if partDef?.recipe.some((r) => r.trim)}
            <label>
              Details
              <select value={part.trim ?? ''} onchange={(e) => set({ trim: e.currentTarget.value || undefined }, 'trim')}>
                <option value="">The same</option>
                {#each Object.entries(design.slots) as [id, s] (id)}<option value={id}>{s.label}</option>{/each}
              </select>
            </label>
          {/if}
          <div class="chips">
            <button type="button" onclick={() => part && change(turnPart(design, book, part.id))}>Turn</button>
            <button
              type="button"
              aria-pressed={!!part.mirror}
              disabled={part.kind === PROP_PART && !part.mirror && Math.abs(part.x) < 0.01}
              onclick={() => set({ mirror: part?.mirror ? undefined : true }, 'mirror')}
            >
              Mirror
            </button>
            <button type="button" onclick={copy}>Copy</button>
            <button type="button" disabled={design.parts.length < 2} onclick={drop}>Remove</button>
          </div>
        </div>
      {:else}
        <p class="quiet">Choose a part here or in the 3D view to change it.</p>
      {/if}

      <h3>Materials</h3>
      {#each Object.entries(design.slots) as [id, s] (id)}
        <div class="slot">
          <input
            type="color"
            aria-label={`Colour of ${s.label}`}
            value={s.color}
            oninput={(e) => change(setSlot(design, id, { color: e.currentTarget.value }), `color:${id}`)}
          />
          <input
            aria-label={`Name of ${s.label}`}
            maxlength="40"
            value={s.label}
            oninput={(e) => change(setSlot(design, id, { label: e.currentTarget.value }), `label:${id}`)}
          />
          <select
            aria-label={`Material of ${s.label}`}
            value={s.material}
            onchange={(e) => {
              const m = book.material(e.currentTarget.value);
              if (m) change(setSlot(design, id, { material: m.id, color: m.color }));
            }}
          >
            {#each book.materials() as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
          </select>
        </div>
      {/each}
      <button
        type="button"
        disabled={Object.keys(design.slots).length >= FURNITURE_LIMITS.slots}
        onclick={() => {
          const made = addSlot(design, book);
          if (made) change(made.design);
        }}
      >
        Another material
      </button>
      <label class="check">
        <input
          type="checkbox"
          checked={!!design.matchWorld}
          onchange={(e) => change({ ...design, matchWorld: e.currentTarget.checked || undefined })}
        />
        Use the materials of the world it is in
      </label>
    </section>
  </div>
</div>

<style>
  .fb {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
    min-width: 0;
    box-sizing: border-box;
    font-size: 13px;
  }
  .bar,
  .view,
  .chips,
  .use-it > div,
  .offer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .gap {
    flex: 1;
  }
  .name {
    flex: 1 1 180px;
    max-width: 340px;
    font-size: 15px;
    font-weight: 600;
  }
  .cols {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr) 290px;
    gap: 12px;
    align-items: start;
  }
  .side,
  .middle {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .side {
    background: #181e2b;
    border: 1px solid #2b3446;
    border-radius: 12px;
    padding: 12px;
  }
  .middle {
    position: sticky;
    top: 8px;
  }
  .stagebox {
    height: clamp(300px, 58vh, 720px);
  }
  h3 {
    margin: 6px 0 0;
    font-size: 13px;
  }
  h3:first-child {
    margin-top: 0;
  }
  p {
    margin: 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: #a9b6cc;
    font-size: 12px;
    min-width: 0;
  }
  .check {
    flex-direction: row;
    align-items: center;
    gap: 7px;
    min-height: 28px;
  }
  .check input {
    accent-color: #ffb64d;
  }
  input:not([type='checkbox'], [type='range'], [type='color']),
  select,
  textarea {
    background: #111622;
    color: #f4f1ea;
    border: 1px solid #3a4862;
    border-radius: 7px;
    padding: 6px 8px;
    font: inherit;
    font-size: 13px;
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
  }
  textarea {
    resize: vertical;
  }
  .name.name {
    font-size: 15px;
  }
  button {
    background: #232c3f;
    color: #f4f1ea;
    border: 1px solid #3a4862;
    border-radius: 7px;
    padding: 6px 10px;
    min-height: 32px;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button:disabled,
  select:disabled {
    opacity: 0.5;
    cursor: default;
  }
  button:focus-visible,
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible {
    outline: 2px solid #ffb64d;
    outline-offset: 1px;
  }
  .main,
  button[aria-pressed='true'] {
    background: #ffb64d;
    border-color: #ffb64d;
    color: #221704;
  }
  .seg {
    display: flex;
  }
  .seg button {
    border-radius: 0;
    margin-left: -1px;
  }
  .seg button:first-child {
    border-radius: 7px 0 0 7px;
    margin-left: 0;
  }
  .seg button:last-child {
    border-radius: 0 7px 7px 0;
  }
  .view select {
    max-width: 170px;
  }
  .note,
  .offer,
  .check-list p {
    background: #1d2433;
    border: 1px solid #34415a;
    border-radius: 9px;
    padding: 7px 10px;
  }
  .offer {
    border-color: #ffb64d;
  }
  .offer span {
    flex: 1 1 200px;
    color: #c9d3e4;
  }
  .check-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .check-list p {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .check-list span {
    flex: 1 1 200px;
  }
  .check-list .fine {
    color: #9fd3b0;
  }
  .quiet,
  small {
    color: #a9b6cc;
    font-size: 12px;
  }
  .use-it {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .use-it label {
    flex-direction: row;
    align-items: center;
  }
  .three {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
  }
  legend {
    padding: 0 0 4px;
    color: #a9b6cc;
    font-size: 12px;
  }
  .chips {
    gap: 5px;
  }
  .chips button {
    padding: 4px 9px;
    font-weight: 500;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .parts button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    text-align: left;
    font-weight: 500;
  }
  .parts small {
    margin-left: auto;
  }
  .parts button[aria-pressed='true'] small {
    color: #4d3408;
  }
  .parts i {
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.35);
  }
  .part {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border: 1px solid #ffb64d66;
    border-radius: 9px;
    padding: 10px;
  }
  .slot {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) minmax(0, 1fr);
    gap: 6px;
  }
  .slot input[type='color'] {
    width: 34px;
    height: 32px;
    padding: 2px;
    background: #111622;
    border: 1px solid #3a4862;
    border-radius: 7px;
  }
  .mine {
    max-height: 260px;
    overflow-y: auto;
  }
  .mine li {
    display: flex;
    gap: 4px;
  }
  .mine li.open .pick {
    border-color: #ffb64d;
  }
  .mine .pick {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 7px;
    text-align: left;
    padding: 4px 6px;
  }
  .mine img {
    flex: none;
    width: 44px;
    height: 33px;
    object-fit: cover;
    border-radius: 5px;
  }
  .mine small {
    display: block;
    font-weight: 400;
    font-size: 11px;
  }
  .mine span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 1080px) {
    .cols {
      grid-template-columns: minmax(0, 1fr) 270px;
    }
    .start {
      grid-column: 1 / -1;
      order: 2;
    }
  }
  @media (max-width: 700px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
    }
    .middle {
      position: static;
    }
    .stagebox {
      height: 62vh;
      min-height: 320px;
    }
    button,
    select,
    input:not([type='checkbox'], [type='range']) {
      min-height: 40px;
    }
  }
</style>
