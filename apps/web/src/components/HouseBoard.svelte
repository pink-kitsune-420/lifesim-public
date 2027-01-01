<script lang="ts">
  import { tick } from 'svelte';
  import {
    buildingCostOf,
    furnishingCost,
    type Furnishing,
    BUILDING,
    BUILDING_CLASSES,
    CARPENTRY,
    classCaps,
    classesFor,
    draftFromPlan,
    draftOfHouse,
    drawingOf,
    edgeOf,
    ELECTRICAL,
    eraProgressionMode,
    eraProgressOf,
    estimate,
    frameBounds,
    frameId,
    gableOver,
    HOUSE_EXTRAS,
    HOUSE_UNIT,
    houseHealthSummary,
    housesHere,
    housesOf,
    MASONRY,
    newHouse,
    partBook,
    partsFor,
    PLUMBING,
    readyBlueprints,
    readyPlans,
    resolveDistrictTradition,
    scaleTraditionsOf,
    standing,
    timelineSummary,
    USE_NAMES,
    usualParts,
    wontDo,
    type Axis,
    type BuildingClass,
    type ExtraSlot,
    type Frame,
    type HouseDraft,
    type HouseSide,
    type HouseSlot,
    type Opening,
    type Placed,
    type RoomUse,
  } from '@lifesim/bundled';
  import { money } from '@lifesim/engine';
  import { currentArtStyle } from '../lib/art-style.svelte';
  import { resolveRenderStyleFromRender } from '../lib/rig3d/render-styles';
  import { session } from '../lib/session.svelte';
  import { ui } from '../lib/ui.svelte';
  import { bookOf, drawnHouse, houseObjects } from '../lib/world/house-scene';
  import { layoutOfItem } from '../lib/export/building-layout';
  import { importCreatorFile } from '../lib/creator/creator-bundle';
  import { creatorLibrary } from '../lib/creator/creator-library';
  import { openBuilding, type OpenedBuilding } from '../lib/creator/building-files';
  import { buildPlaceBlueprint, exportBuildingBlueprintJson } from '../lib/export/asset-catalog-exporter';
  import { triggerBlobDownload } from '../lib/export/scene-exporter';
  import { hashText } from '../lib/world/prop-parts';
  import { worldStyleOf } from '../lib/world/world-style';
  import Pop from './Pop.svelte';
  import { spinAbout } from './world/paint-spin-2d';
  import { paintOutdoorObject } from './world/prop-paint-2d';

  // The drawing board: edits the house directly as 1.5 m pieces (`HouseDraft`), showing at once whether it stands, what it
  // costs and how it looks from every angle.

  type Tool = 'floor' | 'erase' | 'wall' | 'frame' | 'stairs';

  const game = session.game!;
  const who = game.player.id;
  const ready = readyPlans(game);
  const classList = classesFor(game);
  const scaleList = scaleTraditionsOf(game.content);
  const blueprints = readyBlueprints(game);
  const here = housesHere(game, who)[0];
  /** Where everything stands in the house here, as long as the drawing still is that house. */
  function layoutHere(drawing: HouseDraft) {
    if (!here || JSON.stringify(drawing.frame) !== JSON.stringify(draftOfHouse(here).frame)) return [];
    const house = houseObjects(game.world, here, bookOf(game), () => 0).things[0];
    return house ? layoutOfItem(house) : [];
  }
  const districtTrad = resolveDistrictTradition(game, game.world.places[game.player.location]?.district ?? '');
  const explicitScale = (id: string): string | undefined => (id === 'standard' && districtTrad.id === 'standard' ? undefined : id);
  const copy = (d: HouseDraft): HouseDraft => structuredClone($state.snapshot(d) as HouseDraft);
  const initialDraft = (): HouseDraft => {
    const saved = drawingOf(game, who);
    if (saved) return copy(saved);
    if (here) return copy(draftOfHouse(here));
    const base = draftFromPlan(ready[0]!.plan);
    return districtTrad.id !== 'standard' ? { ...base, scaleTradition: districtTrad.id } : base;
  };

  let draft = $state<HouseDraft>(initialDraft());
  let level = $state(0);
  let tool = $state<Tool>('floor');
  let roomUse = $state<RoomUse>('living');
  let from = $state<{ x: number; z: number } | null>(null);
  let over = $state<{ x: number; z: number } | null>(null);
  const caps = $derived(classCaps(draft.buildingClass));
  const era = timelineSummary(game.world, game);
  const eraMode = eraProgressionMode(game);
  const eraProg = eraMode !== 'off' ? eraProgressOf(game.world, game) : null;
  const ownedStructures = Object.values(housesOf(game.world)).filter((h) => h.own === who && Object.keys(h.frame).length > 0);

  const STRUCT_SLOTS: readonly HouseSlot[] = ['footing', 'floor', 'wall', 'post', 'beam', 'roof', 'stairs', 'ladder'];
  const NAMES: Record<HouseSlot, string> = {
    footing: 'Foundation',
    floor: 'Floors',
    wall: 'Walls',
    inner: 'Inner walls',
    post: 'Posts',
    beam: 'Beams',
    roof: 'Roof',
    stairs: 'Stairs',
    ladder: 'Ladders',
    gutter: 'Gutters',
    chimney: 'Chimney',
    wiring: 'Wiring',
    plumbing: 'Pipes',
  };
  const TINT: Record<RoomUse, string> = {
    living: '#d9a45f',
    kitchen: '#7fa66a',
    bedroom: '#7c8fc4',
    bathroom: '#63a9b8',
    study: '#a884b8',
    workshop: '#b5735a',
    hall: '#9a9a8c',
  };
  const USES = Object.keys(USE_NAMES) as RoomUse[];

  const defaults = usualParts(game);
  let palette = $state<Partial<Record<HouseSlot, string>>>({ ...defaults });
  const partFor = (slot: HouseSlot): string => {
    const inDraft = Object.values(draft.frame).find((p) => (p.kind === 'low' ? 'wall' : p.kind) === slot)?.part;
    return palette[slot] ?? inDraft ?? defaults[slot] ?? partsFor(game, slot)[0]?.id ?? slot;
  };

  const bounds = $derived(frameBounds(draft.frame));
  const storeys = $derived(bounds.storeys);
  const gx0 = $derived(Math.max(-caps.reach, bounds.x0 - 1));
  const gx1 = $derived(Math.min(caps.reach, bounds.x1 + 1));
  const gz0 = $derived(Math.max(-caps.reach, bounds.z0 - 1));
  const gz1 = $derived(Math.min(caps.reach, bounds.z1 + 1));
  const gw = $derived(Math.max(2, gx1 - gx0));
  const gd = $derived(Math.max(2, gz1 - gz0));

  const cells = $derived.by(() => {
    const out: { x: number; z: number }[] = [];
    for (let z = gz0; z < gz1; z++) for (let x = gx0; x < gx1; x++) out.push({ x, z });
    return out;
  });
  const edges = $derived.by(() => {
    const out: { x: number; z: number; axis: Axis; key: string }[] = [];
    for (let z = gz0; z <= gz1; z++) for (let x = gx0; x < gx1; x++) out.push({ x, z, axis: 'x', key: `x:${x}:${z}` });
    for (let z = gz0; z < gz1; z++) for (let x = gx0; x <= gx1; x++) out.push({ x, z, axis: 'z', key: `z:${x}:${z}` });
    return out;
  });
  const corners = $derived.by(() => {
    const out: { x: number; z: number; key: string }[] = [];
    for (let z = gz0; z <= gz1; z++) for (let x = gx0; x <= gx1; x++) out.push({ x, z, key: `${x}:${z}` });
    return out;
  });

  const fault = $derived(wontDo(game, draft));
  const sums = $derived(fault ? null : estimate(game, newHouse(game, who, { x: 0, z: 0, district: '' }, copy(draft))));
  const strain = $derived(fault ? 0 : Math.max(0, ...standing(draft.frame, partBook(game)).strain.values()));
  const saved = $derived.by(() => {
    session.version;
    return JSON.stringify(drawingOf(game, who)) === JSON.stringify(draft);
  });
  const structSlots = $derived(STRUCT_SLOTS.filter((s) => partsFor(game, s).length));
  const extraSlots = $derived(HOUSE_EXTRAS.filter((s) => partsFor(game, s).length));

  function start(d: HouseDraft) {
    level = 0;
    const prevScale = draft.scaleTradition;
    const next = copy(d);
    if (next.scaleTradition === undefined && prevScale !== undefined) next.scaleTradition = prevScale;
    draft = next;
    const nextPal = { ...defaults };
    for (const p of Object.values(draft.frame)) {
      const slot: HouseSlot = p.kind === 'low' ? 'wall' : p.kind;
      nextPal[slot] ??= p.part;
    }
    palette = nextPal;
  }

  function pickClass(cls: BuildingClass) {
    const bp = blueprints.find((b) => b.buildingClass === cls);
    if (bp) {
      start(bp.build(game));
    } else {
      draft = { ...copy(draft), buildingClass: cls };
    }
  }

  const pieceAt = (f: Frame, kind: Placed['kind'], lvl: number, x: number, z: number, axis?: Axis) => f[frameId({ kind, level: lvl, x, z, axis })];

  function paintRect(target: { x: number; z: number }[], erase: boolean) {
    const next = copy(draft);
    const f: Record<string, Placed> = { ...next.frame };
    const uses: Record<string, RoomUse> = { ...(next.uses ?? {}) };
    for (const c of target) {
      if (erase) {
        delete f[frameId({ kind: 'floor', level, x: c.x, z: c.z })];
        if (level === 0) delete f[frameId({ kind: 'footing', level: 0, x: c.x, z: c.z })];
        delete uses[`${level}:${c.x}:${c.z}`];
      } else {
        if (level === 0) {
          const fid = frameId({ kind: 'footing', level: 0, x: c.x, z: c.z });
          f[fid] ??= { kind: 'footing', level: 0, x: c.x, z: c.z, part: partFor('footing') };
        }
        const did = frameId({ kind: 'floor', level, x: c.x, z: c.z });
        f[did] = { kind: 'floor', level, x: c.x, z: c.z, part: partFor('floor') };
        uses[`${level}:${c.x}:${c.z}`] = roomUse;
      }
    }
    // Auto-place perimeter walls when painting new squares so rooms close naturally.
    if (!erase) {
      for (const c of target) {
        for (const side of ['n', 'e', 's', 'w'] as HouseSide[]) {
          const [nx, nz] = side === 'n' ? [c.x, c.z - 1] : side === 's' ? [c.x, c.z + 1] : side === 'w' ? [c.x - 1, c.z] : [c.x + 1, c.z];
          const e = edgeOf(c.x, c.z, side);
          const wid = frameId({ kind: 'wall', level, x: e.x, z: e.z, axis: e.axis });
          const hasNeighbor = !!f[frameId({ kind: 'floor', level, x: nx, z: nz })];
          if (!hasNeighbor && !f[wid]) f[wid] = { kind: 'wall', level, x: e.x, z: e.z, axis: e.axis, part: partFor('wall') };
          else if (hasNeighbor && uses[`${level}:${nx}:${nz}`] && uses[`${level}:${nx}:${nz}`] !== roomUse && !f[wid])
            f[wid] = { kind: 'wall', level, x: e.x, z: e.z, axis: e.axis, part: partFor('inner') };
        }
      }
    }
    next.frame = f;
    next.uses = uses;
    draft = next;
  }

  function cycleEdge(x: number, z: number, axis: Axis) {
    const next = copy(draft);
    const f: Record<string, Placed> = { ...next.frame };
    if (tool === 'frame') {
      const bid = frameId({ kind: 'beam', level, x, z, axis });
      if (f[bid]) delete f[bid];
      else f[bid] = { kind: 'beam', level, x, z, axis, part: partFor('beam') };
      next.frame = f;
      draft = next;
      return;
    }
    const wid = frameId({ kind: 'wall', level, x, z, axis });
    const cur = f[wid];
    const state = !cur ? 'none' : cur.kind === 'low' ? 'low' : (cur.opening ?? 'wall');
    const order = ['none', 'wall', 'window', 'wide', 'door', 'low'] as const;
    const nxt = order[(order.indexOf(state) + 1) % order.length]!;
    if (nxt === 'none') delete f[wid];
    else if (nxt === 'low') f[wid] = { kind: 'low', level, x, z, axis, part: partFor('wall') };
    else if (nxt === 'wall') f[wid] = { kind: 'wall', level, x, z, axis, part: cur?.part ?? partFor('wall') };
    else f[wid] = { kind: 'wall', level, x, z, axis, part: cur?.part ?? partFor('wall'), opening: nxt as Opening };
    next.frame = f;
    draft = next;
  }

  function togglePost(x: number, z: number) {
    const next = copy(draft);
    const f: Record<string, Placed> = { ...next.frame };
    const pid = frameId({ kind: 'post', level, x, z });
    if (f[pid]) delete f[pid];
    else f[pid] = { kind: 'post', level, x, z, part: partFor('post') };
    next.frame = f;
    draft = next;
  }

  function cycleStairs(x: number, z: number) {
    const next = copy(draft);
    const f: Record<string, Placed> = { ...next.frame };
    const sid = frameId({ kind: 'stairs', level, x, z });
    const cur = f[sid];
    const dirs: (HouseSide | null)[] = ['n', 'e', 's', 'w', null];
    const nxt = cur ? dirs[(dirs.indexOf(cur.to ?? 'n') + 1) % dirs.length]! : 'n';
    if (!nxt) delete f[sid];
    else f[sid] = { kind: 'stairs', level, x, z, to: nxt, part: partFor('stairs') };
    next.frame = f;
    draft = next;
  }

  function autoRoof() {
    const next = copy(draft);
    const f: Record<string, Placed> = {};
    for (const [id, p] of Object.entries(next.frame)) if (p.kind !== 'roof') f[id] = p;
    const topFloors = Object.values(f).filter((p) => p.kind === 'floor');
    if (topFloors.length) {
      const top = Math.max(...topFloors.map((p) => p.level));
      const squares = topFloors.filter((p) => p.level === top);
      const [x0, x1] = [Math.min(...squares.map((p) => p.x)), Math.max(...squares.map((p) => p.x)) + 1];
      const [z0, z1] = [Math.min(...squares.map((p) => p.z)), Math.max(...squares.map((p) => p.z)) + 1];
      for (const r of gableOver(x0, z0, x1 - x0, z1 - z0, top + 1, partFor('roof'))) f[frameId(r)] = r;
    }
    next.frame = f;
    draft = next;
  }

  function addStorey() {
    if (storeys >= caps.maxStoreys) return;
    const next = copy(draft);
    const f: Record<string, Placed> = {};
    const srcLevel = storeys - 1;
    for (const [id, p] of Object.entries(next.frame)) if (p.kind !== 'roof') f[id] = p;
    const uses: Record<string, RoomUse> = { ...(next.uses ?? {}) };
    for (const p of Object.values(next.frame)) {
      if (p.level !== srcLevel) continue;
      if (p.kind === 'floor') {
        const up: Placed = { ...p, level: srcLevel + 1 };
        f[frameId(up)] = up;
        uses[`${srcLevel + 1}:${p.x}:${p.z}`] = 'bedroom';
      } else if (p.kind === 'wall' && p.opening !== 'door') {
        const up: Placed = { ...p, level: srcLevel + 1 };
        f[frameId(up)] = up;
      }
    }
    next.frame = f;
    next.uses = uses;
    draft = next;
    level = srcLevel + 1;
    autoRoof();
  }

  function dropStorey() {
    if (storeys <= 1) return;
    const top = storeys - 1;
    const next = copy(draft);
    const f: Record<string, Placed> = {};
    for (const [id, p] of Object.entries(next.frame)) {
      if (p.kind === 'roof' || p.level < top) f[id] = p;
    }
    const uses: Record<string, RoomUse> = {};
    for (const [k, v] of Object.entries(next.uses ?? {})) if (Number(k.split(':')[0]) < top) uses[k] = v;
    next.frame = f;
    next.uses = uses;
    draft = next;
    level = Math.min(level, top - 1);
    autoRoof();
  }

  function make(slot: HouseSlot, id: string) {
    palette = { ...palette, [slot]: id };
    const next = copy(draft);
    if (HOUSE_EXTRAS.includes(slot as ExtraSlot)) {
      const fittings = { ...(next.fittings ?? {}) };
      if (id) fittings[slot as ExtraSlot] = id;
      else delete fittings[slot as ExtraSlot];
      next.fittings = fittings;
    } else if (id) {
      const f: Record<string, Placed> = {};
      for (const [k, p] of Object.entries(next.frame)) {
        const matches = p.kind === slot || (slot === 'wall' && p.kind === 'low');
        f[k] = matches ? { ...p, part: id } : p;
      }
      next.frame = f;
    }
    draft = next;
  }

  // A building from a file, or one kept in My Library.
  let libTick = $state(0);
  $effect(() => {
    void creatorLibrary.hydrate().then(() => libTick++);
    return creatorLibrary.subscribe(() => libTick++);
  });
  const kept = $derived.by(() => {
    libTick;
    return creatorLibrary.byKind('building').filter((r) => !!r.payload.houseDraft);
  });
  let opened = $state.raw<OpenedBuilding | null>(null);
  let openedPanel = $state<HTMLElement>();
  let said = $state('');
  let fileInput = $state<HTMLInputElement>();
  function open(raw: unknown) {
    const it = openBuilding(game, raw);
    if (typeof it === 'string') return void ((opened = null), (said = it));
    opened = it;
    said = it.notes.join(' ');
    start(it.draft);
    // On a phone it would open out of sight.
    void tick().then(() => openedPanel?.scrollIntoView({ block: 'center' }));
  }
  async function openFile(files: FileList | null | undefined) {
    const file = files?.[0];
    if (!file) return;
    const res = await importCreatorFile(file.name, await file.arrayBuffer());
    const rec = res.imported.find((r) => r.kind === 'building');
    if (rec) open(rec.payload);
    else said = res.errors[0] ?? 'There is no building in this file.';
    if (fileInput) fileInput.value = '';
  }
  const furnitureCost = $derived(draft.furnish ? furnishingCost(game, who, $state.snapshot(draft.furnish) as Furnishing) : 0);
  const notNow = $derived(
    fault ?? (buildingCostOf(game) ? 'Building costs something in this world. “What building costs” in the world settings changes that.' : ''),
  );
  /** Keep the drawing, and begin with it where there is land for it. */
  async function build(at: 'building.start||own' | 'building.ready||') {
    keep();
    const option = game.options(who, { action: at.split('||')[0]! }).find((q) => q.key === at);
    if (!option?.enabled) {
      const why = option?.reason ?? 'Go and stand where there is free land.';
      said = `The drawing is kept. ${why} Then choose “${at === 'building.ready||' ? 'Have your drawing stand here at once' : 'Start a house here'}”.`;
      return;
    }
    ui.close();
    await session.perform(at);
  }

  function keep() {
    session.mutate((g) => g.emit('building.drawing', { who, draft: copy(draft) }));
  }

  const within = (c: { x: number; z: number }) =>
    !!from &&
    !!over &&
    c.x >= Math.min(from.x, over.x) &&
    c.x <= Math.max(from.x, over.x) &&
    c.z >= Math.min(from.z, over.z) &&
    c.z <= Math.max(from.z, over.z);
  function drop() {
    if (from && over && (tool === 'floor' || tool === 'erase')) paintRect(cells.filter(within), tool === 'erase');
    from = over = null;
  }

  const U = 26;
  const px = (x: number) => (x - gx0) * U;
  const py = (z: number) => (z - gz0) * U;

  let canvas = $state<HTMLCanvasElement>();
  let turn = $state(-0.5);
  const style = $derived(resolveRenderStyleFromRender(currentArtStyle().render));
  $effect(() => {
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const [w, h] = [canvas.clientWidth * devicePixelRatio, canvas.clientHeight * devicePixelRatio];
    Object.assign(canvas, { width: w, height: h });
    const o = drawnHouse(game, copy(draft), hashText('board'));
    const span = Math.max(2, Math.hypot(o.w, o.d));
    const s = Math.min(w / (span + 1.8), h / (o.h * 0.95 + span * 0.36 + 0.8));
    ctx.clearRect(0, 0, w, h);
    const proj = { s, ox: w / 2, oy: h - (span * 0.17 + 0.5) * s, kz: 0.34, ky: 0.94 };
    paintOutdoorObject(
      ctx,
      o,
      proj,
      { ink: style.lineArt.lineArtAmount > 0.1 ? style.lineArt.inkColor : null, daylight: 1, style: worldStyleOf(style) },
      0,
      spinAbout(turn, 0, 0),
    );
  });
</script>

<Pop title="Drawing board" sub="Every piece on a 1.5 m grid · {era.label}" wide>
  <div class="board" data-testid="house-board">
    {#if era.isAlternate}
      <p class="hint" data-testid="house-board-timeline"><strong>{era.label}:</strong> {era.detail}</p>
    {/if}
    {#if eraProg?.nextAge}
      <div class="era-prog" data-testid="era-progress-pill" role="status">
        <span>Next era: <strong>{eraProg.nextAge.label}</strong> · {eraProg.pct}% ({eraProg.points}/{eraProg.target})</span>
        <div class="era-bar" aria-hidden="true"><div class="era-fill" style:width="{eraProg.pct}%"></div></div>
      </div>
    {/if}
    {#if ownedStructures.length}
      <div class="row health-strip" data-testid="structure-health-strip" aria-label="Owned structures health">
        {#each ownedStructures as sh (sh.id)}
          {@const hs = houseHealthSummary(game, sh)}
          <span class="h-chip {hs.status}">
            {sh.name}: {hs.status === 'sound'
              ? 'Sound'
              : hs.status === 'burning'
                ? `Burning (${hs.burningCount})`
                : hs.status === 'breached'
                  ? 'Breached'
                  : hs.status === 'damaged'
                    ? `Worn (${hs.damagedCount})`
                    : hs.gutterBlocked
                      ? 'Gutters blocked'
                      : `Damp (${hs.dampCount})`}
          </span>
        {/each}
      </div>
    {/if}
    <div class="row" role="group" aria-label="Building class">
      {#each classList as c (c.id)}
        <button type="button" title={c.description} aria-pressed={(draft.buildingClass ?? 'house') === c.id} onclick={() => pickClass(c.id)}>
          {c.label}
        </button>
      {/each}
    </div>
    <div class="row" role="group" aria-label="Scale & architecture">
      {#each scaleList as t (t.id)}
        <button
          type="button"
          title={t.description ?? t.label}
          aria-pressed={(draft.scaleTradition ?? districtTrad.id) === t.id}
          onclick={() => {
            const next = copy(draft);
            const scale = explicitScale(t.id);
            if (scale) next.scaleTradition = scale;
            else delete next.scaleTradition;
            draft = next;
          }}
        >
          {t.label}
        </button>
      {/each}
    </div>
    <div class="row" role="group" aria-label="Start from">
      {#each ready as r (r.ready.id)}
        <button type="button" title={r.ready.description} onclick={() => start(r.draft)}>{r.ready.label}</button>
      {/each}
      {#each blueprints as bp (bp.id)}
        <button type="button" title={bp.description} onclick={() => start(bp.build(game))}>{bp.label}</button>
      {/each}
      {#if here}<button type="button" onclick={() => start(draftOfHouse(here))}>{here.name}</button>{/if}
    </div>
    <div class="row" role="group" aria-label="From a file">
      <button type="button" onclick={() => fileInput?.click()}>Open a building file</button>
      <input
        hidden
        type="file"
        accept=".json,.zip"
        bind:this={fileInput}
        data-testid="building-file"
        onchange={() => void openFile(fileInput?.files)}
      />
      {#each kept as rec (rec.id)}
        <button type="button" title={rec.description} onclick={() => open(rec.payload)}>{rec.name}</button>
      {/each}
    </div>
    {#if said && !opened}<p class="hint" role="status">{said}</p>{/if}
    {#if opened}
      <div class="opened" data-testid="building-opened" bind:this={openedPanel}>
        <p>
          <strong>{opened.name}</strong>
          {opened.rooms}
          {opened.rooms === 1 ? 'room' : 'rooms'}{opened.pieces
            ? `, ${opened.pieces} ${opened.pieces === 1 ? 'piece' : 'pieces'} of furniture, set up once the house stands.`
            : '.'}
        </p>
        {#if said}<p class="hint" role="status">{said}</p>{/if}
        {#if furnitureCost}
          <label>
            <input
              type="checkbox"
              checked={!!draft.furnish?.buy}
              onchange={(e) =>
                (draft = { ...copy(draft), furnish: { ...($state.snapshot(draft.furnish) as Furnishing), buy: e.currentTarget.checked } })}
            />
            Buy the furniture that costs something ({money(furnitureCost)} in all). Otherwise it is left out.
          </label>
        {/if}
        <div class="row">
          <button type="button" class="primary" disabled={!!fault} title={fault ?? ''} onclick={() => void build('building.start||own')}>
            Build it
          </button>
          <button type="button" disabled={!!notNow} title={notNow} onclick={() => void build('building.ready||')}>Ready now</button>
        </div>
        {#if notNow}<p class="hint">{notNow}</p>{/if}
      </div>
    {/if}

    <div class="cols">
      <section aria-label="Plan">
        <div class="row">
          {#each Array.from({ length: storeys }, (_, l) => l) as l (l)}
            <button type="button" aria-pressed={level === l} onclick={() => (level = l)}>
              {l === 0 ? 'Ground' : `Floor ${l + 1}`}
            </button>
          {/each}
          {#if storeys < caps.maxStoreys}<button type="button" onclick={addStorey}>Add floor</button>{/if}
          {#if storeys > 1}<button type="button" onclick={dropStorey}>Drop top</button>{/if}
          <button type="button" onclick={autoRoof}>Auto-roof</button>
        </div>

        <div class="row tools" role="group" aria-label="Drawing tool">
          {#each [['floor', 'Floor'], ['erase', 'Erase'], ['wall', 'Walls & doors'], ['frame', 'Posts & beams'], ['stairs', 'Stairs']] as const as [id, label] (id)}
            <button type="button" aria-pressed={tool === id} onclick={() => (tool = id)}>{label}</button>
          {/each}
        </div>

        <svg viewBox="-14 -14 {gw * U + 28} {gd * U + 38}" role="group" aria-label="Piece grid" onpointerup={drop} onpointerleave={drop}>
          {#each cells as c (`${c.x}:${c.z}`)}
            {@const hasFloor = !!pieceAt(draft.frame, 'floor', level, c.x, c.z)}
            {@const lit = within(c)}
            {@const use = draft.uses?.[`${level}:${c.x}:${c.z}`] ?? 'living'}
            {@const st = pieceAt(draft.frame, 'stairs', level, c.x, c.z)}
            <rect
              class="cell"
              class:empty={!hasFloor}
              role="button"
              tabindex="0"
              aria-label="Square {c.x}, {c.z}"
              x={px(c.x)}
              y={py(c.z)}
              width={U}
              height={U}
              fill={lit ? (tool === 'erase' ? '#d46a6a' : TINT[roomUse]) : hasFloor ? TINT[use] : 'transparent'}
              fill-opacity={lit ? 0.85 : hasFloor ? 0.65 : 1}
              onpointerdown={(e) => {
                (e.target as Element).releasePointerCapture?.(e.pointerId);
                if (tool === 'floor' || tool === 'erase') from = over = { x: c.x, z: c.z };
                else if (tool === 'stairs') cycleStairs(c.x, c.z);
              }}
              onpointerenter={() => from && (tool === 'floor' || tool === 'erase') && (over = { x: c.x, z: c.z })}
              onkeydown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                if (tool === 'floor' || tool === 'erase') paintRect([c], tool === 'erase');
                else if (tool === 'stairs') cycleStairs(c.x, c.z);
              }}
            />
            {#if st}
              <text class="stairs" x={px(c.x) + U / 2} y={py(c.z) + U / 2 + 3}>
                {{ n: '↑', s: '↓', e: '→', w: '←' }[st.to ?? 'n']}
              </text>
            {/if}
          {/each}

          {#each edges as e (e.key)}
            {@const flat = e.axis === 'x'}
            {@const w = pieceAt(draft.frame, 'wall', level, e.x, e.z, e.axis)}
            {@const bm = pieceAt(draft.frame, 'beam', level, e.x, e.z, e.axis)}
            {#if w}
              <rect
                class={w.kind === 'low' ? 'low' : (w.opening ?? 'solid')}
                x={flat ? px(e.x) : px(e.x) - 2}
                y={flat ? py(e.z) - 2 : py(e.z)}
                width={flat ? U : 4}
                height={flat ? 4 : U}
              />
            {/if}
            {#if bm}
              <rect class="beam" x={flat ? px(e.x) : px(e.x) - 1.5} y={flat ? py(e.z) - 1.5 : py(e.z)} width={flat ? U : 3} height={flat ? 3 : U} />
            {/if}
            {#if tool === 'wall' || tool === 'frame'}
              <rect
                class="grab"
                role="button"
                tabindex="0"
                aria-label="{tool === 'frame' ? 'Beam' : 'Wall'} {e.x}, {e.z} {e.axis}"
                x={flat ? px(e.x) + 3 : px(e.x) - 6}
                y={flat ? py(e.z) - 6 : py(e.z) + 3}
                width={flat ? U - 6 : 12}
                height={flat ? 12 : U - 6}
                onclick={() => cycleEdge(e.x, e.z, e.axis)}
                onkeydown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), cycleEdge(e.x, e.z, e.axis))}
              />
            {/if}
          {/each}

          {#each corners as co (co.key)}
            {@const post = pieceAt(draft.frame, 'post', level, co.x, co.z)}
            {#if post}<circle class="post" cx={px(co.x)} cy={py(co.z)} r="3.5" />{/if}
            {#if tool === 'frame'}
              <circle
                class="grab-post"
                role="button"
                tabindex="0"
                aria-label="Post {co.x}, {co.z}"
                cx={px(co.x)}
                cy={py(co.z)}
                r="6"
                onclick={() => togglePost(co.x, co.z)}
                onkeydown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), togglePost(co.x, co.z))}
              />
            {/if}
          {/each}

          <text class="front" x={(gw * U) / 2} y={gd * U + 20}>
            Front ({bounds.x1 - bounds.x0} × {bounds.z1 - bounds.z0} squares · {((bounds.x1 - bounds.x0) * HOUSE_UNIT).toFixed(1)} × {(
              (bounds.z1 - bounds.z0) *
              HOUSE_UNIT
            ).toFixed(1)} m)
          </text>
        </svg>

        {#if tool === 'floor'}
          <div class="row uses" role="group" aria-label="Room type">
            {#each USES as u (u)}
              <button type="button" class="chip" aria-pressed={roomUse === u} onclick={() => (roomUse = u)}>
                <i style:background={TINT[u]}></i>{USE_NAMES[u]}
              </button>
            {/each}
          </div>
        {/if}

        <p class="hint">
          {#if tool === 'floor'}Pick a room type and drag squares to add floors (and footings on the ground).
          {:else if tool === 'erase'}Drag over squares to take them out.
          {:else if tool === 'wall'}Click any edge to cycle: empty → wall → window → wide → door → low wall.
          {:else if tool === 'frame'}Click corners for posts, edges for beams.
          {:else}Click a floor square to place stairs or turn them.{/if}
        </p>
      </section>

      <section aria-label="What it becomes">
        <canvas bind:this={canvas} aria-label="The finished house"></canvas>
        <label class="turn">Walk round it <input type="range" min="-3.14" max="3.14" step="0.05" bind:value={turn} /></label>
        <ul class="parts">
          {#each structSlots as slot (slot)}
            {@const choices = partsFor(game, slot)}
            {@const selected = partFor(slot)}
            {@const now = choices.find((p) => p.id === selected)}
            <li>
              <label>
                <span>{NAMES[slot]}</span>
                <select value={selected} onchange={(e) => make(slot, e.currentTarget.value)}>
                  {#each choices as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
                </select>
              </label>
              <small>{now?.description ?? ''}</small>
            </li>
          {/each}
          {#each extraSlots as slot (slot)}
            {@const choices = partsFor(game, slot)}
            {@const selected = draft.fittings?.[slot as ExtraSlot] ?? ''}
            {@const now = choices.find((p) => p.id === selected)}
            <li>
              <label>
                <span>{NAMES[slot]}</span>
                <select value={selected} onchange={(e) => make(slot, e.currentTarget.value)}>
                  <option value="">None</option>
                  {#each choices as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
                </select>
              </label>
              <small>{now?.description ?? 'The house can do without.'}</small>
            </li>
          {/each}
        </ul>
      </section>
    </div>

    <footer>
      {#if fault}<p class="bad" role="status">{fault}</p>
      {:else if sums}
        <p role="status">
          <b>It will stand.</b>
          {Object.keys(draft.frame).length} pieces. Hardest-worked part carries {Math.round(strain * 100)}% of what it could. About {Math.round(
            sums.hours,
          )} hours of work{sums.goods ? `, ${money(sums.goods)} of material` : ''}{sums.hire
            ? `, and ${money(sums.hire)} more to have it built`
            : ''}.
          {#if game.stat(who, BUILDING) < 15}Your first walls won’t be your best.{/if}
        </p>
        <p class="trades" role="note">
          Class: <b>{BUILDING_CLASSES[draft.buildingClass ?? 'house'].label}</b> (up to {caps.maxStoreys} floors, crew of {caps.crewSize}) · Carpentry {Math.floor(
            game.stat(who, CARPENTRY),
          )} · Masonry {Math.floor(game.stat(who, MASONRY))} · Electrical {Math.floor(game.stat(who, ELECTRICAL))} · Plumbing {Math.floor(
            game.stat(who, PLUMBING),
          )}
        </p>
      {/if}
      <span class="row">
        <button type="button" class="primary" disabled={saved} onclick={keep}>{saved ? 'Kept' : 'Keep this drawing'}</button>
        <button
          type="button"
          data-testid="house-export-blueprint-btn"
          onclick={() => {
            const snapDraft = copy(draft);
            const bp = buildPlaceBlueprint(game, game.player.location, {
              houseId: here?.id,
              houseDraft: snapDraft as unknown as Record<string, unknown>,
              ...(here ? { layout: layoutHere(snapDraft) } : {}),
            });
            const res = exportBuildingBlueprintJson(bp);
            triggerBlobDownload(res.blob, res.filename);
          }}
        >
          Export Blueprint (.json)
        </button>
        <button type="button" onclick={() => ui.close()}>Done</button>
      </span>
      <small>Take it outside town to a level piece of land, and start there.</small>
    </footer>
  </div>
</Pop>

<style>
  .opened {
    display: grid;
    gap: 0.4rem;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }
  .opened p {
    margin: 0;
  }
  .board {
    display: grid;
    gap: 0.8rem;
    font-size: 0.85rem;
  }
  .era-prog {
    display: grid;
    gap: 0.25rem;
    padding: 0.4rem 0.65rem;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--sunken);
    font-size: 0.78rem;
  }
  .era-bar {
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }
  .era-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--sodium);
  }
  .health-strip {
    gap: 0.35rem;
  }
  .h-chip {
    font-size: 0.72rem;
    padding: 0.14rem 0.5rem;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: var(--sunken);
  }
  .h-chip.sound {
    border-color: #4f9e6f;
    color: #b7ebd0;
  }
  .h-chip.damp,
  .h-chip.damaged {
    border-color: #b88a42;
    color: #ffe2ad;
  }
  .h-chip.burning,
  .h-chip.breached {
    border-color: #c7534a;
    color: #ffc5bf;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .tools {
    margin-top: 0.35rem;
  }
  .uses {
    margin-top: 0.35rem;
  }
  button,
  select {
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 7px;
    background: var(--sunken);
    color: inherit;
    font: inherit;
  }
  button.chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.78rem;
  }
  button.chip i {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 3px;
  }
  button:not(:disabled) {
    cursor: pointer;
  }
  button[aria-pressed='true'],
  button.primary:not(:disabled) {
    border-color: var(--sodium);
  }
  button:disabled {
    opacity: 0.55;
  }
  svg {
    display: block;
    width: 100%;
    max-height: 22rem;
    margin-top: 0.45rem;
    touch-action: none;
    user-select: none;
  }
  .cell {
    cursor: crosshair;
    stroke: rgba(255, 255, 255, 0.16);
    stroke-width: 0.6;
  }
  .cell.empty {
    stroke: rgba(255, 255, 255, 0.08);
    stroke-dasharray: 2 2;
  }
  .solid {
    fill: #2b2521;
    pointer-events: none;
  }
  .low {
    fill: #7f6c58;
    pointer-events: none;
  }
  .beam {
    fill: #b8844c;
    pointer-events: none;
  }
  .post {
    fill: #8d6844;
    stroke: #2b2521;
    stroke-width: 0.8;
    pointer-events: none;
  }
  .window,
  .wide {
    fill: #a9d6ec;
    stroke: #2b2521;
    stroke-width: 0.7;
    pointer-events: none;
  }
  .door {
    fill: #c9824b;
    stroke: #2b2521;
    stroke-width: 0.7;
    pointer-events: none;
  }
  .grab {
    fill: transparent;
    cursor: pointer;
  }
  .grab:hover {
    fill: rgba(240, 192, 100, 0.35);
  }
  .grab-post {
    fill: transparent;
    cursor: pointer;
  }
  .grab-post:hover {
    fill: rgba(240, 192, 100, 0.5);
  }
  svg .stairs {
    fill: #17120f;
    font-size: 11px;
    font-weight: 700;
    text-anchor: middle;
    pointer-events: none;
  }
  svg .front {
    fill: var(--muted);
    font-size: 8px;
    text-anchor: middle;
    pointer-events: none;
  }
  .hint,
  small {
    color: var(--muted);
    font-size: 0.75rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  canvas {
    display: block;
    width: 100%;
    height: 13rem;
    border-radius: 10px;
    background: linear-gradient(#a9cfe4 0 62%, #86ae70 62%);
  }
  .turn {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0.4rem 0;
    color: var(--muted);
  }
  .turn input {
    flex: 1;
  }
  .parts {
    display: grid;
    gap: 0.35rem;
    max-height: 17rem;
    overflow-y: auto;
  }
  .parts label {
    display: grid;
    grid-template-columns: 6rem 1fr;
    align-items: center;
    gap: 0.4rem;
  }
  footer {
    display: grid;
    gap: 0.4rem;
    position: sticky;
    bottom: -1px;
    padding: 0.6rem 0;
    border-top: 1px solid var(--line);
    background: var(--asphalt);
  }
  footer p {
    margin: 0;
  }
  .bad {
    color: var(--bad, #ef7d6a);
  }
  @media (max-width: 760px) {
    .cols {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (pointer: coarse) {
    button,
    select {
      min-height: 44px;
    }
  }
</style>
