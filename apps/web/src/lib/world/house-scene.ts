import { belongingsOf, belongingsStamp, layoutStamp, type Belongings } from './arranged-room';
import {
  CHUNK_METRES,
  crewMachineKindsForWorld,
  deliveryVehicleKindForWorld,
  designStamp,
  districtKitOf,
  exteriorDoor,
  frameBounds,
  homely,
  HOUSE_PARTS,
  HOUSE_UNIT,
  STOREY,
  architectureForTradition,
  houseBox,
  houseScaleTraditionOf,
  housesOf,
  isStandardTradition,
  lieOfHouse,
  scaleTraditionById,
  MACHINES,
  missionOf,
  ownedDesigns,
  workRemaining,
  worldKitOf,
  type BrigadeStyle,
  type BuildingPart,
  type ExtraSlot,
  type Fitting,
  type GroundLand,
  type House,
  type HouseDraft,
  type WorldKitId,
} from '@lifesim/bundled';
import type { Game, World } from '@lifesim/engine';
import type { InteriorDetail } from '../display';
import type { ActivityStation } from './activity-stations';
import type { LadderSpec } from './house-climb';
import { furnishHouse, type HouseFurnished, type HouseRoomZone } from './house-furnish';
import {
  frameParts,
  heapsOf,
  houseGeometry,
  houseSeed,
  houseStorey,
  plinthOf,
  scaffold,
  scaffoldGeometry,
  trestles,
  type HouseLook,
} from './house-parts';
import { siteMachineParts } from './machine-parts';
import { cargoVehicleParts } from './work-decks';
import { limb } from './plants';
import { isTree, type OutdoorChunk, type OutdoorObject } from './open-world';
import { buildingHazardOverlays, brigadeRigParts } from './hazard-props';
import { launchAnim } from './launch-anim.svelte';
import { padRocketSpecFor, rocketPadAssemblyParts, type RocketPadSpec } from './rocket-props';
import { box, buildProp, DEFAULT_PROP_COLORS, turnParts, type PropPart } from './prop-parts';
import { cleared, goneNow } from './small-parts';
import type { WorldAABB } from './world-interfaces';

// Houses people build, where they stand in the open world: the house itself out of its standing 1.5 m pieces, and the site around it.

const heapRow = (d: number) => Math.floor(d / 1.8) + 1;
const ROWS_APART = 2.9;

/** Changes when a piece somebody designed is changed while it stands there. */
const designsIn = (world: World, ids: readonly string[] | undefined): string =>
  (ids ?? []).flatMap((id) => (Object.hasOwn(ownedDesigns(world), id) ? [designStamp(ownedDesigns(world)[id]!.design)] : [])).join();

/** What a tile looks different for as its houses go up, change, are painted, or are furnished. */
export const houseLook = (world: World, cx: number, cy: number, interiorMode: InteriorDetail = 'high'): string =>
  Object.values(housesOf(world))
    .filter((h) => onTile(h, cx, cy))
    .map((h) => {
      const paint = Object.values(h.frame)
        .map((p) => p.c ?? '')
        .filter(Boolean)
        .join(',');
      const furn = h.place ? ((world.flags.furniture as Record<string, string[]> | undefined) ?? {})[h.place] : undefined;
      const furnRoom = h.place ? ((world.flags.furnitureRooms as Record<string, Record<string, string>> | undefined) ?? {})[h.place] : undefined;
      return [
        h.id,
        Object.keys(h.frame).length,
        workRemaining(h),
        h.working ?? '',
        Math.round(h.into * 10),
        paint,
        !!h.crew,
        h.place,
        interiorMode,
        JSON.stringify(furn ?? []),
        JSON.stringify(furnRoom ?? {}),
        designsIn(world, furn),
        h.place ? layoutStamp(world, h.place) : '',
        JSON.stringify(h.machines ?? []),
        h.deliveredAt ?? 0,
        JSON.stringify(h.stock),
        JSON.stringify(h.fittings ?? {}),
        h.gutterBlocked ? 1 : 0,
        h.breach?.pieceId ?? '',
        h.brigade ? `${h.brigade.style}:${h.brigade.arrivesAt}` : '',
        Object.keys(h.fire ?? {}).length,
        Object.values(h.damp ?? {}).filter((d) => d >= 10).length,
        Object.values(h.worn ?? {}).filter((w) => w < 95).length,
        lived(world, h),
        ...(h.buildingClass === 'launch-pad'
          ? (() => {
              const m = missionOf(world);
              const anim = launchAnim.active ? `${launchAnim.active.vehicleId}:${launchAnim.active.mode}` : 'idle';
              return [m ? `${m.id}:${m.vehicleId}:${m.phase}:${m.stageIndex}:${m.originGround}:${m.targetGround}:${anim}` : `none:${anim}`];
            })()
          : []),
      ].join('/');
    })
    .join('|');
const onTile = (h: House, cx: number, cy: number) => {
  const b = houseBox(h);
  return Math.floor(b.cx / CHUNK_METRES) === cx && Math.floor(b.cz / CHUNK_METRES) === cy;
};
const lived = (world: World, h: House): boolean => !!h.place && Object.values(world.characters).some((c) => c.homeId === h.place);

/** What a house can be made of, and what lies beside it, as the game has them. */
export interface Book {
  part(id: string | undefined): BuildingPart | undefined;
  tags(item: string): readonly string[];
  /** What the people in a place have there, and how they have arranged it. */
  belongings?(place: string, kit?: WorldKitId | null): Belongings;
  /** Changes when that does. Empty when there is nothing of theirs. */
  stampAt?(place: string): string;
}
const usual = new Map(HOUSE_PARTS.map((p) => [p.id, p]));
export const usualBook: Book = { part: (id) => usual.get(id ?? ''), tags: () => [] };
export const bookOf = (game: Game): Book => ({
  part: (id) => game.content.customRegistry<BuildingPart>('building-parts')?.get(id ?? ''),
  tags: (item) => game.content.items.get(item)?.tags ?? [],
  belongings: (place, kit) => belongingsOf(game, place, kit),
  stampAt: (place) => belongingsStamp(game, place),
});

const windowsIn = (world: World, district?: string): HouseLook['windows'] => {
  const kit = (district ? districtKitOf(world, district) : worldKitOf(world))?.id;
  return kit === 'medieval' || kit === 'fey' ? 'shutters' : kit === 'ruined' ? 'boards' : 'glass';
};
function lookOfHouse(world: World, h: House, book: Book, openDoors?: ReadonlySet<string>): HouseLook {
  const { low, high } = lieOfHouse(world, h);
  const trad = houseScaleTraditionOf(world, h);
  const architecture = isStandardTradition(trad) ? undefined : architectureForTradition(trad);
  const acceptedFits = isStandardTradition(trad) ? undefined : trad.acceptedFits;
  return {
    part: (id) => book.part(id),
    ...(h.fittings ? { fittings: h.fittings } : {}),
    fall: high - low,
    windows: windowsIn(world, h.district),
    light: !lived(world, h) ? null : h.fittings?.wiring?.done ? 'lamp' : 'candle',
    seed: houseSeed(h.id),
    houseId: h.id,
    unfinished: workRemaining(h) > 0,
    ...(openDoors ? { openDoors } : {}),
    ...(architecture ? { architecture } : {}),
    ...(acceptedFits ? { acceptedFits } : {}),
  };
}

const tall = (parts: readonly PropPart[]) => parts.reduce((m, p) => Math.max(m, p.y + p.h), 0);
/** A finished house draft as it would look, standing by itself. */
export function drawnHouse(game: Game, draft: HouseDraft, seed: number): OutdoorObject {
  const book = bookOf(game);
  const fittings: Partial<Record<ExtraSlot, Fitting>> = {};
  for (const [k, part] of Object.entries(draft.fittings ?? {})) if (part) fittings[k as ExtraSlot] = { part, done: true };
  const trad = draft.scaleTradition ? scaleTraditionById(game.content, draft.scaleTradition) : undefined;
  const architecture = trad && !isStandardTradition(trad) ? architectureForTradition(trad) : undefined;
  const parts = frameParts(
    draft.frame,
    {},
    {
      part: (id) => book.part(id),
      ...(Object.keys(fittings).length ? { fittings } : {}),
      fall: 0,
      windows: windowsIn(game.world),
      light: null,
      seed,
      ...(architecture ? { architecture } : {}),
    },
  );
  const b = frameBounds(draft.frame);
  const [w, d] = [(b.x1 - b.x0) * HOUSE_UNIT, (b.z1 - b.z0) * HOUSE_UNIT];
  return { id: 'drawn', kind: 'building', x: 0, y: 0, z: 0, w, d, h: tall(parts), parts, solid: true };
}
const NOTHING_IN: HouseFurnished = { parts: [], solids: [], stations: [], rooms: [], hydroSpots: [] };
/** A house and what stands about it, as individual solid pieces, climbable ladders, furniture, stations, and props in the world. */
export function houseObjects(
  world: World,
  h: House,
  book: Book,
  groundAt: (x: number, z: number) => number,
  openDoors?: ReadonlySet<string>,
  interiorMode: InteriorDetail = 'high',
  insideHouses?: ReadonlySet<string>,
): {
  things: OutdoorObject[];
  solids: WorldAABB[];
  ladders: LadderSpec[];
  houseDoors: { key: string; x: number; z: number }[];
  houseStations: ActivityStation[];
  houseRooms: HouseRoomZone[];
  houseFurnished: HouseFurnished;
  chimneys: { x: number; y: number; z: number; placeId?: string }[];
  hydroBays: { id: string; label: string; arcane: boolean; x: number; z: number }[];
  launchPads: { id: string; x: number; y: number; z: number; spec: RocketPadSpec }[];
} {
  const anyDoorOpen = !!openDoors && [...openDoors].some((k) => k.startsWith(`${h.id}:`));
  const isLivable = !!h.place || homely(h.frame);
  const showInterior =
    interiorMode === 'high' ? isLivable : interiorMode === 'medium' ? isLivable && (anyDoorOpen || !!insideHouses?.has(h.id)) : false;
  const look: HouseLook = { ...lookOfHouse(world, h, book, openDoors), ...(showInterior ? { clearGlass: true } : {}) };
  const b = houseBox(h);
  const y = lieOfHouse(world, h).low;
  const rawParts = frameParts(h.frame, h.draft, look);
  const furnished = showInterior
    ? cleared(
        furnishHouse(
          world,
          h,
          look,
          y,
          h.place ? book.belongings?.(h.place, (districtKitOf(world, h.district) ?? worldKitOf(world))?.id) : undefined,
        ),
        h.place ? goneNow(world, h.place) : undefined,
      )
    : NOTHING_IN;
  const plinth = plinthOf(look.fall);
  const storeyH = houseStorey(look);
  const roofTop = tall(rawParts);
  const overlays: PropPart[] = [];
  for (const fid of Object.keys(h.fire ?? {})) {
    const p = h.frame[fid];
    if (!p) continue;
    const lx = h.at.x + (p.x + 0.5) * HOUSE_UNIT - b.cx;
    const lz = h.at.z + (p.z + 0.5) * HOUSE_UNIT - b.cz;
    const ly = p.kind === 'roof' ? Math.max(plinth + p.level * storeyH + 0.35, roofTop - 0.55) : plinth + p.level * storeyH + 1.1;
    overlays.push(
      { s: 'ball', x: lx, y: ly + 0.4, z: lz, w: 0.72, h: 0.95, d: 0.72, c: '#ff7a29', glow: true },
      { s: 'ball', x: lx, y: ly + 0.85, z: lz, w: 0.42, h: 0.65, d: 0.42, c: '#ffd659', glow: true },
      { s: 'ball', x: lx + 0.12, y: ly + 1.8, z: lz - 0.1, w: 0.85, h: 0.75, d: 0.85, c: '#3d3c3a' },
      { s: 'ball', x: lx - 0.18, y: ly + 2.6, z: lz + 0.12, w: 1.05, h: 0.85, d: 1.05, c: '#4d4c49' },
    );
  }
  if (h.breach) {
    const p = h.frame[h.breach.pieceId];
    if (p) {
      const lx = h.at.x + (p.x + 0.5) * HOUSE_UNIT - b.cx;
      const lz = h.at.z + (p.z + 0.5) * HOUSE_UNIT - b.cz;
      const ly = p.kind === 'roof' ? Math.max(plinth + p.level * storeyH + 0.35, roofTop - 0.45) : plinth + p.level * storeyH + 1.3;
      overlays.push(
        { s: 'cyl', x: lx, y: ly, z: lz, w: 1.15, h: 0.16, d: 1.15, c: '#e05252', glow: true },
        { s: 'ball', x: lx, y: ly + 0.65, z: lz, w: 0.45, h: 0.65, d: 0.45, c: '#bfefff', glow: true },
      );
    }
  }
  const dampCount = Object.values(h.damp ?? {}).filter((d) => d >= 10).length;
  const worstWorn = Object.values(h.worn ?? {}).reduce((m, w) => Math.min(m, w), 100);
  if (h.gutterBlocked || dampCount > 0 || worstWorn < 75) {
    overlays.push(
      ...buildingHazardOverlays(b.w, b.d, roofTop, {
        ...(worstWorn < 75 ? { charred: 100 - worstWorn } : {}),
        ...(dampCount > 0 ? { damp: 50 } : {}),
        ...(h.gutterBlocked ? { gutterBlocked: true } : {}),
      }),
    );
  }
  const parts = [...rawParts, ...furnished.parts, ...overlays];
  const geom = houseGeometry(h, look, y);
  const key = `house:${h.id}`;
  const left = workRemaining(h);
  const openStamp = openDoors ? [...openDoors].filter((k) => k.startsWith(`${h.id}:`)).length : 0;
  const machineKinds: string[] = (h.machines ?? []).map((m) => m.kind);
  if (h.crew && left) {
    for (const k of crewMachineKindsForWorld(world, h)) if (!machineKinds.includes(k)) machineKinds.push(k);
  }
  const delivering =
    (h.deliveredAt !== undefined && world.time - h.deliveredAt >= 0 && world.time - h.deliveredAt <= 120) ||
    !!h.coming?.some((c) => c.at - world.time >= 0 && c.at - world.time <= 120);
  const paintHash = Object.entries(h.frame)
    .filter(([, p]) => p.c)
    .map(([k, p]) => `${k}=${p.c}`)
    .join(',');
  const furnCount = furnished.parts.length;
  const machineStamp = machineKinds.length ? houseSeed(machineKinds.join(',')) % 997 : 0;
  const hazardStamp = `${h.gutterBlocked ? 1 : 0}.${h.breach?.pieceId ?? ''}.${Object.keys(h.fire ?? {}).length}.${Object.values(h.damp ?? {}).filter((d) => d >= 10).length}.${h.brigade ? h.brigade.style : ''}`;
  const padSpec = h.buildingClass === 'launch-pad' && left === 0 ? padRocketSpecFor(world, h.district, h.place, true) : null;
  const padAnim = padSpec ? launchAnim.isAnimatingVehicle(padSpec.vehicleId) : false;
  const padStamp = padSpec ? `${padSpec.vehicleId}:${padSpec.phase}:${padSpec.role}:${padAnim ? 'a' : 's'}` : '';
  const stamp = `${Object.keys(h.frame).length}.${left}.${look.light ?? ''}.${openStamp}.${paintHash ? houseSeed(paintHash) % 997 : 0}.${machineStamp}.${delivering ? 1 : 0}.${showInterior ? `i${furnCount}:${h.place ? houseSeed(book.stampAt?.(h.place) ?? '') : ''}` : 'x'}.${interiorMode}.${hazardStamp}.${padStamp}.${h.scaleTradition ?? ''}`;
  const things: OutdoorObject[] = [
    {
      id: `${key}!${stamp}`,
      kind: 'building',
      x: b.cx,
      y,
      z: b.cz,
      w: b.w,
      d: b.d,
      h: tall(parts),
      parts,
      solid: false,
      houseFall: look.fall,
      ...(storeyH !== STOREY ? { houseStoreyH: storeyH } : {}),
      ...(h.place ? { placeId: h.place } : {}),
    },
  ];
  const solids: WorldAABB[] = [...geom.solids, ...furnished.solids];
  const ladders: LadderSpec[] = [...geom.ladders];
  const beside = (id: string, x: number, z: number, wide: number, deep: number, made: PropPart[], solid = true) =>
    things.push({ id: `${key}:${id}!${stamp}`, kind: 'site', x, y: groundAt(x, z), z, w: wide, d: deep, h: tall(made), parts: made, solid });
  const row = heapRow(b.d);
  heapsOf(h.stock, book.tags, look.seed).forEach((made, i) => {
    beside(`heap${i}`, b.maxX + 1.7 + Math.floor(i / row) * ROWS_APART, b.minZ + 0.8 + (i % row) * 1.8, 1.8, 1.1, made);
  });
  const door = exteriorDoor(h.frame) ?? exteriorDoor(h.draft);
  const dx = door ? h.at.x + (door.x + (door.axis === 'x' ? 0.5 : 0)) * HOUSE_UNIT : b.cx;
  const dz = door ? h.at.z + (door.z + (door.axis === 'z' ? 0.5 : 0)) * HOUSE_UNIT : b.maxZ;
  if (h.brigade) {
    const rigParts = brigadeRigParts(h.brigade.style as BrigadeStyle);
    beside('brigade', dx + 3.4, dz + 2.8, 2.2, 4.4, rigParts, true);
  }
  const anyBuilt = Object.keys(h.frame).length > 0;
  const builtWall = Object.values(h.frame).some((p) => p.kind === 'wall');
  const draftRoof = Object.values(h.draft).some((p) => p.kind === 'roof');
  if (left && anyBuilt) {
    if (builtWall && draftRoof) {
      const sx = b.minX - 0.85;
      const sy = groundAt(sx, b.cz);
      beside('scaffold', sx, b.cz, 1, b.d, scaffold({ d: b.d, storeys: b.storeys }, look.fall), false);
      const scaf = scaffoldGeometry(h.id, sx, b.cz, sy, { d: b.d, storeys: b.storeys }, look.fall);
      solids.push(...scaf.solids);
      ladders.push(scaf.ladder);
    }
    beside('trestles', b.minX + 1, b.maxZ + 2.6, 2.3, 0.8, trestles());
  }
  // Parked construction machines (explicitly hired/built, plus era crew machines while a crew is working).
  const machineSpots: { x: number; z: number; turns: number }[] = [
    { x: b.minX - 3.6, z: b.cz + 1.2, turns: 1 },
    { x: b.maxX + 4.4, z: b.maxZ - 0.6, turns: 3 },
    { x: b.cx - 2.6, z: b.maxZ + 4.2, turns: 2 },
    { x: b.cx + 2.8, z: b.maxZ + 4.2, turns: 2 },
  ];
  machineKinds.slice(0, machineSpots.length).forEach((kind, i) => {
    const def = MACHINES.find((m) => m.id === kind);
    const spot =
      kind === 'builder-bot'
        ? { x: b.minX + 1.8, z: b.maxZ + 2.1, turns: 2 }
        : kind === 'concrete-lorry'
          ? { ...machineSpots[i]!, turns: (machineSpots[i]!.turns + 2) % 4 }
          : machineSpots[i]!;
    const raw = siteMachineParts(kind);
    const parts = turnParts(raw, spot.turns);
    const swapped = spot.turns % 2 === 1;
    const w = kind === 'tower-crane' ? 3.2 : swapped ? (def?.d ?? 2.4) : (def?.w ?? 2.4);
    const d = kind === 'tower-crane' ? 3.2 : swapped ? (def?.w ?? 2.4) : (def?.d ?? 2.4);
    beside(`machine-${kind}-${i}`, spot.x, spot.z, w, d, parts, kind !== 'builder-bot');
  });
  // Briefly show the era delivery vehicle loaded with supplies right after a delivery arrives (or as it pulls up).
  if (delivering) {
    const dKind = deliveryVehicleKindForWorld(world);
    // The ox is off for a drink: its shafts lie on the ground.
    const shafts = dKind === 'ox-cart' ? [-0.46, 0.46].map((x) => limb(x, 0.68, 0.55, 0, -0.62, 1.5, 0.08, '#5a3d28', 0.95)) : [];
    const parts = turnParts([...cargoVehicleParts(dKind, { planks: 4, bricks: 2 }, book.tags), ...shafts], 3);
    beside('delivery', b.maxX + 4.8, b.maxZ + 4.8, 4.6, 2.2, parts, true);
  }
  const launchPads: { id: string; x: number; y: number; z: number; spec: RocketPadSpec }[] = [];
  if (padSpec) {
    const px = b.maxX + 2.6;
    const pz = b.cz;
    const py = groundAt(px, pz);
    beside(
      'rocket-stack',
      px,
      pz,
      5.6,
      5.6,
      rocketPadAssemblyParts(padSpec, padAnim || padSpec.phase === 'ascent' || padSpec.phase === 'transfer'),
      true,
    );
    launchPads.push({ id: `pad:${h.id}`, x: px, y: py, z: pz, spec: padSpec });
  }
  if (h.buildingClass === 'habitat-dome' && left === 0) {
    const distGround = world.districts[h.district]?.ground;
    const g = distGround ? (world.flags.grounds as Record<string, { kit?: string; land?: GroundLand }> | undefined)?.[distGround] : undefined;
    const arcane = g?.kit === 'fey' || g?.land?.grows === 'crystals';
    const kit = districtKitOf(world, h.district)?.id;
    beside(
      'isru',
      b.minX - 2.6,
      b.cz,
      3.0,
      2.4,
      buildProp(
        arcane ? 'aether-crucible' : 'isru-refinery',
        3.0,
        2.4,
        { ...DEFAULT_PROP_COLORS, ...(kit ? { kit } : {}), ...(g?.land ? { land: g.land } : {}) },
        look.seed,
      ),
      true,
    );
  }
  const chimneys: { x: number; y: number; z: number; placeId?: string }[] = [];
  if (h.fittings?.chimney?.done) {
    const chX = h.at.x + frameBounds(h.frame).x0 * HOUSE_UNIT - 0.42;
    const topY = y + tall(rawParts) - 0.05;
    chimneys.push({ x: chX, y: topY, z: b.cz, ...(h.place ? { placeId: h.place } : {}) });
  }
  return {
    things,
    solids,
    ladders,
    houseDoors: geom.houseDoors,
    houseStations: furnished.stations,
    houseRooms: furnished.rooms,
    houseFurnished: furnished,
    chimneys,
    hydroBays: furnished.hydroSpots,
    launchPads,
  };
}
const EARTH = '#a58a62';
/** A tile with the houses that stand on it: what grew there is gone, and the ground round a site is trodden bare. */
export function withHouses(
  world: World,
  c: OutdoorChunk,
  book: Book,
  season: (o: OutdoorObject) => PropPart[],
  openDoors?: ReadonlySet<string>,
  interiorMode: InteriorDetail = 'high',
  insideHouses?: ReadonlySet<string>,
): OutdoorChunk {
  const here = Object.values(housesOf(world)).filter((h) => onTile(h, c.cx, c.cy));
  if (!here.length) return c;
  const groundAt = (x: number, z: number) => c.land?.patch.at(x, z) ?? 0;
  const ground = [...c.ground];
  const objects: OutdoorObject[] = [];
  const solids: WorldAABB[] = [];
  const ladders: LadderSpec[] = [];
  const houseDoors: { key: string; x: number; z: number }[] = [];
  const houseStations: ActivityStation[] = [];
  const houseRooms: HouseRoomZone[] = [];
  const houseFurnished = new Map<string, HouseFurnished>();
  const chimneys = [...(c.chimneys ?? [])];
  const hydroBays = [...(c.hydroBays ?? [])];
  const launchPads = [...(c.launchPads ?? [])];
  const doors = [...c.doors];
  const cleared = (x: number, z: number, more: number) =>
    here.some((h) => {
      const b = houseBox(h);
      const heaps = Object.keys(h.stock).length;
      const hasPlant =
        !!h.machines?.length ||
        (!!h.crew && workRemaining(h) > 0) ||
        (h.deliveredAt !== undefined && world.time - h.deliveredAt >= 0 && world.time - h.deliveredAt <= 120) ||
        !!h.coming?.some((c) => c.at - world.time >= 0 && c.at - world.time <= 120);
      const hasPadRocket = h.buildingClass === 'launch-pad' && workRemaining(h) === 0;
      const west = hasPlant ? 6.0 : 1.6;
      const east = hasPadRocket ? 7.2 : hasPlant ? 7.0 : heaps ? 0.5 + ROWS_APART * Math.ceil(heaps / heapRow(b.d)) : 0.6;
      const south = hasPlant ? 6.8 : 2.6;
      return x > b.minX - west - more && x < b.maxX + east + more && z > b.minZ - 1 - more && z < b.maxZ + south + more;
    });
  for (const h of here) {
    const b = houseBox(h);
    const left = workRemaining(h);
    if (left) ground.push({ ...box(b.cx + 0.6, 0.012, b.cz + 0.7, b.w + 3.4, 0.01, b.d + 3.2, EARTH) });
    else if (h.buildingClass === 'launch-pad') {
      ground.push({ ...box(b.maxX + 2.6, 0.014, b.cz, 7.6, 0.012, 7.6, '#6d737c') });
    }
    const made = houseObjects(world, h, book, groundAt, openDoors, interiorMode, insideHouses);
    for (const o of made.things) objects.push({ ...o, parts: season(o) });
    solids.push(...made.solids);
    ladders.push(...made.ladders);
    houseDoors.push(...made.houseDoors);
    houseStations.push(...made.houseStations);
    houseRooms.push(...made.houseRooms);
    houseFurnished.set(h.id, made.houseFurnished);
    chimneys.push(...made.chimneys);
    hydroBays.push(...made.hydroBays);
    launchPads.push(...made.launchPads);
    for (const o of made.things)
      if (o.solid) solids.push({ minX: o.x - o.w / 2, maxX: o.x + o.w / 2, minZ: o.z - o.d / 2, maxZ: o.z + o.d / 2, baseM: o.y, heightM: o.h });
    const door = exteriorDoor(h.frame) ?? exteriorDoor(h.draft);
    const dx = door ? h.at.x + (door.x + (door.axis === 'x' ? 0.5 : 0)) * HOUSE_UNIT : b.cx;
    const dz = door ? h.at.z + (door.z + (door.axis === 'z' ? 0.5 : 0)) * HOUSE_UNIT : b.maxZ;
    if (!left) ground.push(box(dx, 0.012, dz + 1.5, 1.5, 0.01, 3, '#b7ab95'));
    if (h.place && interiorMode === 'low') doors.push({ placeId: h.place, label: h.name, x: dx, z: dz + 0.9, openAir: false });
  }
  const gone = c.objects.filter(
    (o) => (isTree(o) || !o.solid || o.kind === 'rock' || o.kind === 'bush') && !o.strung && cleared(o.x, o.z, isTree(o) ? 1.2 : 0.3),
  );
  const was = new Set(gone.map((o) => `${o.x.toFixed(2)}:${o.z.toFixed(2)}`));
  return {
    ...c,
    ground,
    land: c.land && { ...c.land, ground },
    objects: [...c.objects.filter((o) => !gone.includes(o)), ...objects],
    solids: [...c.solids.filter((b) => !was.has(`${((b.minX + b.maxX) / 2).toFixed(2)}:${((b.minZ + b.maxZ) / 2).toFixed(2)}`)), ...solids],
    doors,
    ladders,
    houseDoors,
    houseStations,
    houseRooms,
    houseFurnished,
    ...(chimneys.length ? { chimneys } : {}),
    ...(hydroBays.length ? { hydroBays } : {}),
    ...(launchPads.length ? { launchPads } : {}),
    puddles: c.puddles.filter((p) => !cleared(p.x, p.z, 0)),
  };
}
