import {
  BUNDLED_MODS,
  CHUNK_METRES,
  DEFAULT_MODS,
  drawHouses,
  exteriorDoor,
  findLand,
  frameId,
  gableOver,
  HOUSE_UNIT,
  houseBox,
  houseFits,
  housesOf,
  lieOfHouse,
  loadCargoFromBag,
  modsForSetting,
  newHouse,
  readyPlans,
  setWorldPosition,
  STOREY,
  totalPieces,
  workRemaining,
  type House,
  type Placed,
} from '@lifesim/bundled';
import { Game, loadMods, type Content } from '@lifesim/engine';
import { describe, expect, it } from 'vitest';
import { DISPLAY_DEFAULT, readDisplay } from '../src/lib/display';
import { crewHere } from '../src/lib/world/house-crew';
import { draftOutlineParts, frameParts, piecePreviewParts, plinthOf, splitHouseCut } from '../src/lib/world/house-parts';
import { bookOf, houseLook, houseObjects } from '../src/lib/world/house-scene';
import { housesAbout } from '../src/lib/world/house-site';
import { interactablesNear } from '../src/lib/world/interactables';
import { OpenWorld } from '../src/lib/world/open-world';
import { CARGO_PREFIX, parkedVehicles } from '../src/lib/world/street-things';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

const content = (setting?: string): Content =>
  loadMods(BUNDLED_MODS, setting ? modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS) : DEFAULT_MODS).content;
const CITY = content();
const player = { name: 'Wren Hale', pronouns: 'she' as const, age: 27 };
const OPTIONS = { 'world.season-days': '0', 'world.first-season': 'summer', 'world.weather': 'clear' };
const start = (c = CITY, scenario = 'city.new-in-town') => Game.create(c, scenario, { seed: 11, player, options: OPTIONS });

/** A house of a ready plan on the first free land by a district, with only so many pieces still to come. */
function put(g: Game, district: string, left = 0, plan = 'cottage'): House {
  const ready = readyPlans(g).find((p) => p.ready.id === plan)!;
  const spot = findLand(g.world, district, ready.plan.w, ready.plan.d)!;
  const h = newHouse(g, g.player.id, spot, ready.draft);
  const entries = Object.entries(h.draft);
  const keep = left ? entries.slice(-left) : [];
  const built = left ? entries.slice(0, -left) : entries;
  const fittings = h.fittings ? Object.fromEntries(Object.entries(h.fittings).map(([k, v]) => [k, v && { ...v, done: left === 0 }])) : undefined;
  g.emit('building.house', {
    house: {
      ...h,
      frame: Object.fromEntries(built),
      draft: Object.fromEntries(keep),
      ...(fittings ? { fittings } : {}),
    },
  });
  return housesOf(g.world)[h.id]!;
}
const look = (g: Game) => {
  const open = new OpenWorld(g.world, undefined, bookOf(g));
  open.refresh();
  return open;
};

describe('a house of your own in the world', () => {
  for (const [setting, scenario, district] of [
    [undefined, 'city.new-in-town', 'riverside'],
    ['town', 'town.cottage', 'harbour'],
    ['aldermere', 'aldermere.cottage', 'withybrook'],
    ['wrenfield', 'wrenfield.the-row', 'the-row'],
    ['farlight', 'farlight.marigold', 'landing'],
  ] as const)
    it(`${scenario}: stands on open land, whole, with solid walls and open doorway`, () => {
      const g = start(setting ? content(setting) : CITY, scenario);
      for (const plan of readyPlans(g)) expect(findLand(g.world, district, plan.plan.w, plan.plan.d), plan.ready.id).toBeTruthy();
      const h = put(g, district);
      const b = houseBox(h);
      const cw = Math.ceil(b.w / 3);
      const cd = Math.ceil(b.d / 3);
      expect(houseFits(g.world, b.cx, b.cz, cw, cd)).not.toBe(true);
      expect(houseFits(g.world, b.cx, b.cz, cw, cd, h.id)).toBe(true);
      const open = look(g);
      const near = open.near(b.cx, b.cz, 20).flatMap((c) => c.objects);
      const within = near.filter((o) => Math.abs(o.x - b.cx) < b.w / 2 && Math.abs(o.z - b.cz) < b.d / 2);
      expect(within.map((o) => o.kind)).toEqual(['building']);
      expect(within[0]!.parts.length).toBeGreaterThan(30);
      expect(within[0]!.parts.every((p) => [p.x, p.y, p.z, p.w, p.h, p.d].every(Number.isFinite))).toBe(true);
      // Solid exterior north wall blocks walking through it.
      const base = plinthOf(lieOfHouse(g.world, h).high - lieOfHouse(g.world, h).low);
      const groundFloorY = lieOfHouse(g.world, h).low + base;
      expect(open.blocked(b.cx, b.minZ, 0.34, groundFloorY, 'foot')).toBe(true);
      // Open front doorway lets the player walk straight through.
      const door = exteriorDoor(h.frame)!;
      const dx = h.at.x + (door.x + 0.5) * HOUSE_UNIT;
      const dz = h.at.z + door.z * HOUSE_UNIT;
      expect(open.blocked(dx, dz, 0.34, groundFloorY, 'foot')).toBe(false);
    });

  it('can be begun from open ground, not from a café table, and costs no time to offer', () => {
    const g = start();
    const offered = (place: string) => {
      g.emit('move', { who: g.player.id, to: place });
      return g.options(g.player.id).some((o) => o.actionId === 'building.start');
    };
    expect(offered('riverside.park')).toBe(true);
    expect(offered('oldtown.cafe')).toBe(false);
    offered('riverside.park');
    const from = performance.now();
    for (let i = 0; i < 200; i++) findLand(g.world, 'riverside', 2, 2);
    expect(performance.now() - from).toBeLessThan(100);
  });

  it('goes up piece by piece where everyone can see it', () => {
    const g = start();
    const h = put(g, 'riverside', 12);
    const b = houseBox(h);
    const open = look(g);
    const house = () =>
      open
        .near(b.cx, b.cz, 20)
        .flatMap((c) => c.objects)
        .find((o) => o.id.startsWith(`house:${h.id}!`))!;
    const before = house();
    const nextIds = Object.keys(h.draft).slice(0, 6);
    g.emit('building.house', { id: h.id, done: nextIds, into: 0, use: {} });
    expect(Object.keys(housesOf(g.world)[h.id]!.draft)).toHaveLength(6);
    open.refresh();
    expect(house().id).not.toBe(before.id);
    expect(house().parts.length).toBeGreaterThanOrEqual(before.parts.length);
  });

  it('is on the map with piece-accurate footprints', () => {
    const g = start();
    const h = put(g, 'riverside');
    const b = houseBox(h);
    const { cx, cy } = look(g).chunkAt(b.cx, b.cz);
    expect(drawHouses({ cx, cy }, [h])).toContain('<rect');
    expect(drawHouses({ cx: cx + 3, cy }, [h])).toBe('');

    const f: Record<string, Placed> = {};
    const add = (p: Placed) => (f[frameId(p)] = p);
    for (let z = 0; z < 4; z++)
      for (let x = 0; x < (z < 2 ? 4 : 2); x++) {
        add({ kind: 'footing', level: 0, x, z, part: 'footing.concrete' });
        add({ kind: 'floor', level: 0, x, z, part: 'floor.boards' });
      }
    for (const r of [...gableOver(0, 0, 4, 2, 1, 'roof.tiles'), ...gableOver(0, 2, 2, 2, 1, 'roof.tiles')]) add(r);
    const custom: House = { ...h, id: 'custom', frame: f, draft: {} };
    const svg = drawHouses({ cx, cy }, [custom]);
    expect((svg.match(/<rect /g) ?? []).length).toBe(12);
    expect(totalPieces(custom)).toBeGreaterThan(20);
  });
});

describe('walking inside, multi-storey headroom, stairs, ladders and falls', () => {
  it('allows standing under upper floors, on upper floors, on the roof, and walking up stairs', () => {
    const g = start();
    const h = put(g, 'riverside', 0, 'two-storey');
    const open = look(g);
    const { low, high } = lieOfHouse(g.world, h);
    const base = plinthOf(high - low);
    const y0 = low + base;
    const y1 = y0 + STOREY;

    // Pick an open ground-floor square that also has an upper floor directly overhead.
    const sq =
      Object.values(h.frame).find(
        (p) =>
          p.kind === 'floor' &&
          p.level === 0 &&
          h.frame[`floor:1:${p.x}:${p.z}`] &&
          !Object.values(h.frame).some(
            (w) =>
              (w.kind === 'wall' || w.kind === 'low') &&
              w.level === 0 &&
              ((w.axis === 'x' && w.x === p.x && (w.z === p.z || w.z === p.z + 1)) ||
                (w.axis === 'z' && w.z === p.z && (w.x === p.x || w.x === p.x + 1))),
          ),
      ) ?? Object.values(h.frame).find((p) => p.kind === 'floor' && p.level === 0 && h.frame[`floor:1:${p.x}:${p.z}`])!;
    const sx = h.at.x + (sq.x + 0.5) * HOUSE_UNIT;
    const sz = h.at.z + (sq.z + 0.5) * HOUSE_UNIT;

    // Ground floor under upper floor has full headroom and picks level 0 height.
    expect(open.blocked(sx, sz, 0.25, y0, 'foot')).toBe(false);
    expect(open.floorAt(sx, sz, y0)).toBeCloseTo(y0, 2);
    // Upper floor at the exact same (x, z) picks level 1 height.
    expect(open.floorAt(sx, sz, y1)).toBeCloseTo(y1, 2);
    // Roof above level 1 is higher still.
    expect(open.floorAt(sx, sz, y1 + STOREY + 4)).toBeGreaterThan(y1 + STOREY - 0.1);

    // Stairs rise smoothly from level 0 to level 1 without blocking.
    const flight = Object.values(h.frame).find((p) => p.kind === 'stairs')!;
    const [dx, dz] = flight.to === 'n' ? [0, -1] : flight.to === 's' ? [0, 1] : flight.to === 'e' ? [1, 0] : [-1, 0];
    const fx0 = h.at.x + (flight.x + 0.5) * HOUSE_UNIT - dx * (HOUSE_UNIT / 2);
    const fz0 = h.at.z + (flight.z + 0.5) * HOUSE_UNIT - dz * (HOUSE_UNIT / 2);
    let fy = y0;
    for (let i = 1; i <= 20; i++) {
      const dist = (i / 20) * 2.95;
      const px = fx0 + dx * dist;
      const pz = fz0 + dz * dist;
      expect(open.blocked(px, pz, 0.34, fy, 'foot')).toBe(false);
      const nextY = open.floorAt(px, pz, fy + 0.42);
      expect(nextY).toBeGreaterThanOrEqual(fy - 0.05);
      fy = nextY;
    }
    expect(fy).toBeGreaterThan(y0 + STOREY * 0.75);
  });

  it('provides climbable scaffold and placed ladders, detects hard falls, and restores upper-storey saves', () => {
    const g = start();
    const h = put(g, 'riverside', 12, 'cottage');
    const b = houseBox(h);
    const ladder: Placed = { kind: 'ladder', level: 0, x: 0, z: 0, axis: 'x', part: 'ladder.wood' };
    g.emit('building.house', { id: h.id, put: ladder, built: true });
    setWorldPosition(g, { place: g.player.location, room: null, x: b.minX - 0.85, z: b.maxZ + 0.8, yaw: Math.PI });
    const ctrl = new WorldController(g);
    const open = ctrl.getOpenWorld();
    const ladders = open.laddersNear(b.cx, b.cz, 12);
    expect(ladders.some((l) => l.kind === 'scaffold')).toBe(true);
    expect(ladders.some((l) => l.kind === 'ladder')).toBe(true);

    // Climb the scaffold ladder to the top and step off onto the deck.
    const scaf = ladders.find((l) => l.kind === 'scaffold')!;
    expect(ctrl.climbLadder(scaf)).toBe(true);
    expect(ctrl.onLadder?.kind).toBe('scaffold');
    for (let i = 0; i < 40 && ctrl.onLadder; i++) ctrl.step(0.1, { moveX: 0, moveZ: 0, rise: 1, ahead: 1 });
    expect(ctrl.onLadder).toBeNull();
    expect(ctrl.getPlayer().y).toBeGreaterThan(scaf.y0 + 1.5);

    // Stepping off high ground triggers a hard fall (`takeFall`).
    const gFall = start();
    setWorldPosition(gFall, { place: gFall.player.location, room: null, x: b.maxX + 6, z: b.maxZ + 6, yaw: 0, up: 3.5 });
    const fallCtrl = new WorldController(gFall);
    let drop: number | null = null;
    for (let i = 0; i < 40 && drop === null; i++) {
      fallCtrl.step(0.05, { moveX: 0, moveZ: 0 });
      drop = fallCtrl.takeFall();
    }
    expect(drop).not.toBeNull();
    expect(drop!).toBeGreaterThan(2.8);

    // Saving while standing on an upper storey restores height on reload.
    const g2 = start();
    const h2 = put(g2, 'riverside', 0, 'two-storey');
    const sq2 = Object.values(h2.frame).find((p) => p.kind === 'floor' && p.level === 1)!;
    const ux = h2.at.x + (sq2.x + 0.5) * HOUSE_UNIT;
    const uz = h2.at.z + (sq2.z + 0.5) * HOUSE_UNIT;
    const { low, high } = lieOfHouse(g2.world, h2);
    const upM = low + plinthOf(high - low) + STOREY - new OpenWorld(g2.world, undefined, bookOf(g2)).groundAt(ux, uz);
    setWorldPosition(g2, { place: g2.player.location, room: null, x: ux, z: uz, yaw: 0, up: upM });
    recordWorldPosition(g2);
    const loaded = Game.load(CITY, g2.save()).game;
    const restoredCtrl = new WorldController(loaded);
    expect(restoredCtrl.getPlayer().y).toBeGreaterThan(low + STOREY * 0.8);
  });

  it('merges adjacent floors and solid walls into seamless continuous slabs and wall spans', () => {
    const g = start();
    const book = bookOf(g);
    const frame: Record<string, Placed> = {};
    for (let x = 0; x < 4; x++) {
      for (let z = 0; z < 4; z++) {
        frame[`footing:0:${x}:${z}`] = { kind: 'footing', level: 0, x, z, part: 'footing.concrete' };
        frame[`floor:0:${x}:${z}`] = { kind: 'floor', level: 0, x, z, part: 'floor.boards' };
      }
    }
    // 3 solid north walls, plus a window wall on the south side surrounded by 2 solid walls.
    frame['wall:0:0:0:x'] = { kind: 'wall', level: 0, x: 0, z: 0, axis: 'x', part: 'wall.frame' };
    frame['wall:0:1:0:x'] = { kind: 'wall', level: 0, x: 1, z: 0, axis: 'x', part: 'wall.frame' };
    frame['wall:0:2:0:x'] = { kind: 'wall', level: 0, x: 2, z: 0, axis: 'x', part: 'wall.frame' };
    frame['wall:0:0:4:x'] = { kind: 'wall', level: 0, x: 0, z: 4, axis: 'x', part: 'wall.frame' };
    frame['wall:0:1:4:x'] = { kind: 'wall', level: 0, x: 1, z: 4, axis: 'x', part: 'wall.frame', opening: 'window' };
    frame['wall:0:2:4:x'] = { kind: 'wall', level: 0, x: 2, z: 4, axis: 'x', part: 'wall.frame' };
    const parts = frameParts(frame, {}, { part: (id) => book.part(id), fall: 0, windows: 'glass', light: null, seed: 7 });
    // 4x4 floors merge into 1 continuous slab (6 m x 6 m x 0.1 m).
    const floorSlabs = parts.filter((p) => p.s === 'box' && Math.abs(p.h - 0.1) < 0.001 && p.w >= 5.9 && p.d >= 5.9);
    expect(floorSlabs).toHaveLength(1);
    // 3 contiguous solid north walls merge into 1 full-length wall body (4.5 m).
    const longWall = parts.filter((p) => p.s === 'box' && p.h > 2.5 && Math.abs(p.w - 4.5) < 0.01);
    expect(longWall).toHaveLength(1);
    // South wall merges its opening piers directly into the neighbouring solid walls (no 0.27 m pier slivers).
    const pierSlivers = parts.filter((p) => p.s === 'box' && p.h > 2.5 && p.w > 0.2 && p.w < 0.35 && p.d > 0.15);
    expect(pierSlivers).toHaveLength(0);
    // Both continuous spans flanking the 0.96 m window measure 1.77 m (1.5 + 0.27).
    const flankingSpans = parts.filter((p) => p.s === 'box' && p.h > 2.5 && Math.abs(p.w - 1.77) < 0.02);
    expect(flankingSpans).toHaveLength(2);
  });

  it('builds hand-build preview/draft outlines and invalidates chunk look key when painted', () => {
    const g = start();
    const h = put(g, 'riverside', 6, 'cottage');
    const preview = piecePreviewParts({ kind: 'wall', level: 0, x: 0, z: 0, axis: 'x', opening: 'door', part: 'wall.frame' }, 0, '#22c55e');
    expect(preview.length).toBeGreaterThanOrEqual(3);
    const outlines = draftOutlineParts(h, 0);
    expect(outlines.length).toBeGreaterThan(0);

    const b = houseBox(h);
    const cx = Math.floor(b.cx / CHUNK_METRES);
    const cy = Math.floor(b.cz / CHUNK_METRES);
    const before = houseLook(g.world, cx, cy);
    const wallId = Object.keys(h.frame).find((k) => k.startsWith('wall:'))!;
    g.emit('building.house', { id: h.id, paint: { piece: wallId, c: '#5c728a' } });
    const after = houseLook(g.world, cx, cy);
    expect(after).not.toBe(before);
  });
});

describe('seeing inside a modular house (Step 4)', () => {
  it('cuts away only roofs, upper floors and near walls when standing inside, and leaves roof & clear views intact', () => {
    const g = start();
    const h = put(g, 'riverside', 0, 'two-storey');
    const b = houseBox(h);
    const { low, high } = lieOfHouse(g.world, h);
    const fall = high - low;
    const base = plinthOf(fall);
    const parts = frameParts(h.frame, h.draft, { part: (id) => bookOf(g).part(id), fall, windows: 'glass', light: null, seed: 3 });
    const obj = { x: b.cx, y: low, z: b.cz, w: b.w, d: b.d, h: parts.reduce((m, p) => Math.max(m, p.y + p.h), 0), parts, houseFall: fall };

    // Outside in front of the house: nothing cut away.
    expect(splitHouseCut(obj, { x: b.cx, y: low, z: b.maxZ + 3 }, { x: 0, z: 1 })).toBeNull();

    // Standing inside on ground floor (level 0), camera looking from the south (+Z):
    const groundCut = splitHouseCut(obj, { x: b.cx, y: low + base, z: b.cz }, { x: 0, z: 1 });
    expect(groundCut).not.toBeNull();
    const kept = [...groundCut!.behind, ...groundCut!.front];
    expect(kept.some((p) => p.houseLayer?.role === 'roof')).toBe(false);
    expect(kept.some((p) => p.houseLayer?.role === 'floor' && p.houseLayer.level >= 1)).toBe(false);
    expect(kept.some((p) => p.houseLayer?.role === 'wall' && p.houseLayer.level >= 1)).toBe(false);
    expect(kept.some((p) => p.houseLayer?.role === 'base')).toBe(true);
    // Back (north) exterior walls remain visible behind the player.
    expect(kept.some((p) => p.houseLayer?.role === 'wall' && p.houseLayer.level === 0 && p.z < -0.5)).toBe(true);

    // Standing inside on upper floor (level 1): upper floor slab & level-1 back walls stay solid, roof removed.
    const upperCut = splitHouseCut(obj, { x: b.cx, y: low + base + STOREY, z: b.cz }, { x: 0, z: 1 });
    expect(upperCut).not.toBeNull();
    const upperKept = [...upperCut!.behind, ...upperCut!.front];
    expect(upperKept.some((p) => p.houseLayer?.role === 'roof')).toBe(false);
    expect(upperKept.some((p) => p.houseLayer?.role === 'floor' && p.houseLayer.level === 1)).toBe(true);
    expect(upperKept.some((p) => p.houseLayer?.role === 'wall' && p.houseLayer.level === 1 && p.z < -0.5)).toBe(true);

    // Standing on top of the roof: whole house stays 100% intact.
    expect(splitHouseCut(obj, { x: b.cx, y: low + obj.h + 0.1, z: b.cz }, { x: 0, z: 1 })).toBeNull();

    // Gable end-wall triangles sit cleanly clear of roof prism end faces (no coplanar z-fighting).
    const gables = parts.filter((p) => p.s === 'gable');
    const mainRoof = gables.find((p) => p.w > 2 && p.d > 2);
    const endTris = gables.filter((p) => p !== mainRoof);
    if (mainRoof && endTris.length) {
      const endX = mainRoof.w / 2;
      for (const t of endTris) expect(Math.abs(t.x) - t.w / 2).toBeGreaterThan(endX - 0.001);
    }
  });
});

describe('what there is to do at a building site', () => {
  const at = (left: number) => {
    const g = start();
    const h = put(g, 'riverside', left);
    const b = houseBox(h);
    g.give(g.player.id, 'spade', 1);
    setWorldPosition(g, { place: g.player.location, room: null, x: b.cx + 1, z: b.maxZ + 2, yaw: Math.PI });
    return { g, h, b, ctrl: new WorldController(g) };
  };
  it('offers the house, and not a flower bed in the middle of it', () => {
    const { g, h, ctrl } = at(9);
    const all = interactablesNear(g, ctrl);
    expect(all.find((i) => i.kind === 'house')?.beside).toContain(`house:${h.id}`);
    expect(all.some((i) => i.kind === 'plot')).toBe(false);
  });
  it('is nobody else’s to build on', () => {
    const { g, h, ctrl } = at(9);
    const other = Object.values(g.world.characters).find((c) => !c.isPlayer)!;
    g.emit('building.house', { house: { ...h, own: other.id } });
    expect(housesAbout(g, ctrl, false).some((i) => i.kind === 'house')).toBe(false);
  });
  it('has the hired crew at it in working hours, outside the walls, and nobody at night', () => {
    const { g, h, b, ctrl } = at(60);
    expect(workRemaining(h)).toBeGreaterThan(0);
    g.setStats(g.player.id, { money: 50000 });
    expect(crewHere(g, ctrl)).toEqual([]);
    g.emit('building.house', { id: h.id, patch: { crew: { since: g.world.time, bill: 0 } } });
    while (Math.floor((g.world.time % 1440) / 60) !== 10) g.advance(15);
    const crew = crewHere(g, ctrl);
    expect(crew).toHaveLength(3);
    for (const c of crew) expect(Math.abs(c.x - b.cx) > b.w / 2 || Math.abs(c.z - b.cz) > b.d / 2).toBe(true);
    while (Math.floor((g.world.time % 1440) / 60) !== 22) g.advance(15);
    expect(crewHere(g, ctrl)).toEqual([]);
  });

  it('draws construction machines on site and updates cargo vehicle beds visually across all settings', () => {
    for (const [setting, scenario, district, machineKind, cargoKind] of [
      [undefined, 'city.new-in-town', 'riverside', 'crane', 'lorry'],
      ['aldermere', 'aldermere.cottage', 'withybrook', 'hand-crane', 'ox-cart'],
      ['wrenfield', 'wrenfield.the-row', 'the-row', 'hand-crane', 'handcart'],
      ['farlight', 'farlight.marigold', 'landing', 'builder-bot', 'hauler'],
    ] as const) {
      const g = start(setting ? content(setting) : CITY, scenario);
      const h = put(g, district, 12, 'cabin');
      const b = houseBox(h);
      g.emit('building.house', {
        id: h.id,
        patch: {
          machines: [{ id: `m-${machineKind}`, kind: machineKind, since: g.world.time }],
          deliveredAt: g.world.time,
        },
      });
      const built = houseObjects(g.world, housesOf(g.world)[h.id]!, bookOf(g), () => 0);
      expect(
        built.things.some((t) => t.id.includes(`machine-${machineKind}`)),
        `${scenario} machine`,
      ).toBe(true);
      expect(
        built.things.some((t) => t.id.includes(':delivery!')),
        `${scenario} delivery`,
      ).toBe(true);

      g.emit('building.cargo', {
        put: {
          uid: `cv-${setting ?? 'city'}`,
          kind: cargoKind,
          own: g.player.id,
          at: g.player.location,
          spot: { x: b.cx + 2, z: b.maxZ + 3, yaw: 0 },
          since: g.world.time,
        },
      });
      setWorldPosition(g, { place: g.player.location, room: null, x: b.cx + 2, z: b.maxZ + 3, yaw: 0 });
      const open = look(g);
      const emptyThing = parkedVehicles(g, open).find((t) => t.id === `${CARGO_PREFIX}cv-${setting ?? 'city'}`)!;
      expect(emptyThing, `${scenario} cargo vehicle`).toBeTruthy();
      g.give(g.player.id, 'log', 1);
      g.give(g.player.id, 'bricks', 1);
      expect(loadCargoFromBag(g, g.player.id, `cv-${setting ?? 'city'}`, 'log', 1).ok).toBe(true);
      expect(loadCargoFromBag(g, g.player.id, `cv-${setting ?? 'city'}`, 'bricks', 1).ok).toBe(true);
      const loadedThing = parkedVehicles(g, open).find((t) => t.id === `${CARGO_PREFIX}cv-${setting ?? 'city'}`)!;
      expect(loadedThing.parts.length).toBeGreaterThan(emptyThing.parts.length);
      expect(loadedThing.key).not.toBe(emptyThing.key);
    }
  });
});

describe('Step 6: live in what you built & dynamic walk-in interiors', () => {
  it('validates interiorDetail display setting and defaults to high', () => {
    expect(DISPLAY_DEFAULT.interiorDetail).toBe('high');
    expect(readDisplay(JSON.stringify({ interiorDetail: 'medium' })).interiorDetail).toBe('medium');
    expect(readDisplay(JSON.stringify({ interiorDetail: 'low' })).interiorDetail).toBe('low');
    expect(readDisplay(JSON.stringify({ interiorDetail: 'bogus' })).interiorDetail).toBe('high');
  });

  it('furnishes finished houses with clear glass & stations in high mode across all 4 settings, updates live on home.furnish', () => {
    for (const [setting, scenario, district] of [
      [undefined, 'city.new-in-town', 'riverside'],
      ['aldermere', 'aldermere.cottage', 'withybrook'],
      ['wrenfield', 'wrenfield.the-row', 'the-row'],
      ['farlight', 'farlight.marigold', 'landing'],
    ] as const) {
      const g = start(setting ? content(setting) : CITY, scenario);
      const h = put(g, district, 0, 'cabin');
      const b = houseBox(h);
      const place = {
        id: `house.${h.id}`,
        name: h.name,
        district,
        kind: 'home',
        viewpoint: 'interior',
        tags: ['home', 'own-house'],
        description: 'Built.',
        public: false,
        owner: g.player.id,
        rooms: [{ id: 'living', name: 'Living room', kind: 'living', description: '', tags: ['relax'], at: { x: 0, z: 0, w: b.w, d: b.d } }],
      };
      g.emit('place.add', { place });
      g.emit('building.house', { id: h.id, patch: { place: place.id } });
      const open = look(g);
      open.setInteriorMode('high');
      const chunk = open.chunkAt(b.cx, b.cz);
      const obj = chunk.objects.find((o) => o.id.startsWith(`house:${h.id}!`))!;
      expect(
        obj.parts.some((p) => p.houseLayer?.role === 'floor'),
        `${scenario} furnished`,
      ).toBe(true);
      if (setting !== 'aldermere' && setting !== 'wrenfield') {
        expect(
          obj.parts.some((p) => p.glass === true),
          `${scenario} clear glass`,
        ).toBe(true);
      }
      expect(chunk.houseStations?.length, `${scenario} stations`).toBeGreaterThan(0);
      expect(
        chunk.doors.some((d) => d.placeId === place.id),
        `${scenario} no teleport door in high`,
      ).toBe(false);

      // Adding owned furniture updates the house chunk immediately.
      const beforeCount = obj.parts.length;
      const furnReg = g.content.customRegistry<{ id: string; slot: string }>('furniture');
      const item = furnReg?.all().find((f) => f.slot === 'decor' || f.slot === 'storage');
      if (item) {
        g.emit('home.furnish', { place: place.id, item: item.id });
        g.emit('home.placeInRoom', { place: place.id, item: item.id, room: 'living' });
        open.refresh();
        const after = open.chunkAt(b.cx, b.cz).objects.find((o) => o.id.startsWith(`house:${h.id}!`))!;
        expect(after.parts.length, `${scenario} owned furniture`).not.toBe(beforeCount);
      }
    }
  });

  it('dynamically loads interior on door open in medium mode and uses classic room door in low mode', () => {
    const g = start();
    const h = put(g, 'riverside', 0, 'cabin');
    const b = houseBox(h);
    const placeId = `house.${h.id}`;
    g.emit('place.add', {
      place: {
        id: placeId,
        name: h.name,
        district: 'riverside',
        kind: 'home',
        viewpoint: 'interior',
        tags: ['home', 'own-house'],
        description: 'Built.',
        public: false,
        owner: g.player.id,
        rooms: [{ id: 'living', name: 'Living room', kind: 'living', description: '', tags: ['relax'], at: { x: 0, z: 0, w: b.w, d: b.d } }],
      },
    });
    g.emit('building.house', { id: h.id, patch: { place: placeId } });
    const open = look(g);

    // Medium mode: closed -> no interior stations, opaque glass.
    open.setInteriorMode('medium');
    const closedChunk = open.chunkAt(b.cx, b.cz);
    expect(closedChunk.houseStations ?? []).toHaveLength(0);
    const closedObj = closedChunk.objects.find((o) => o.id.startsWith(`house:${h.id}!`))!;
    expect(closedObj.parts.some((p) => p.glass === true)).toBe(false);

    // Open the door -> dynamically loads clear glass & furniture stations.
    const doorKey = closedChunk.houseDoors![0]!.key;
    open.setDoorOpen(doorKey, true);
    const openChunk = open.chunkAt(b.cx, b.cz);
    expect(openChunk.houseStations!.length).toBeGreaterThan(0);
    expect(openChunk.objects.find((o) => o.id.startsWith(`house:${h.id}!`))!.parts.some((p) => p.glass === true)).toBe(true);

    // Close the door -> unloads again.
    open.setDoorOpen(doorKey, false);
    expect(open.chunkAt(b.cx, b.cz).houseStations ?? []).toHaveLength(0);

    // Low mode: keeps classic teleport door, zero outdoor interior stations.
    open.setInteriorMode('low');
    const lowChunk = open.chunkAt(b.cx, b.cz);
    expect(lowChunk.doors.some((d) => d.placeId === placeId)).toBe(true);
    expect(lowChunk.houseStations ?? []).toHaveLength(0);
  });

  it('keeps the player in the open world when inside a livable modular house in high mode', () => {
    const g = start();
    const h = put(g, 'riverside', 0, 'cabin');
    const b = houseBox(h);
    const placeId = `house.${h.id}`;
    g.emit('place.add', {
      place: {
        id: placeId,
        name: h.name,
        district: 'riverside',
        kind: 'home',
        viewpoint: 'interior',
        tags: ['home', 'own-house'],
        description: 'Built.',
        public: false,
        owner: g.player.id,
        rooms: [{ id: 'living', name: 'Living room', kind: 'living', description: '', tags: ['relax'], at: { x: 0, z: 0, w: b.w, d: b.d } }],
      },
    });
    g.emit('building.house', { id: h.id, patch: { place: placeId } });
    const base = plinthOf(lieOfHouse(g.world, h).high - lieOfHouse(g.world, h).low);
    setWorldPosition(g, { place: g.player.location, room: null, x: b.cx, z: b.cz, up: base, yaw: 0 });
    const ctrl = new WorldController(g);
    ctrl.getOpenWorld().setInteriorMode('high');
    ctrl.syncFromGame(false);
    expect(ctrl.isOutside).toBe(true);
    expect(ctrl.getZone().label).toContain('Living room');
    expect(ctrl.getZone().stations.some((s) => s.id.startsWith(`house:${h.id}:`))).toBe(true);
  });
});
