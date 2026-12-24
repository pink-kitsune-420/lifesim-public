import { describe, expect, it } from 'vitest';
import { Game, loadMods, type Id } from '@lifesim/engine';
import { bedsAt, bedsHere, BUNDLED_MODS, crops, DEFAULT_MODS, modsForSetting, seedOf, type Bed } from '@lifesim/bundled';
import { BED_D, BED_W, bedCare, bedParts, bedSpots, fieldLook } from '../src/lib/world/growing';
import { ALL_BEDS, interactablesNear } from '../src/lib/world/interactables';
import { WorldController } from '../src/lib/world/world-controller';

const player = { name: 'Wren', pronouns: 'she' as const, age: 27 };
const contentOf = (setting: string) => loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS)).content;
const medieval = contentOf('aldermere');
const STARTS = [
  ['aldermere', 'aldermere.cottage', ['withybrook.cottage', 'withybrook.farm']],
  ['town', 'town.cottage', []],
  ['city', 'city.new-in-town', ['riverside.park']],
] as const;
const start = () => Game.create(medieval, 'aldermere.cottage', { seed: 11, player });
const standBy = (g: Game, place: Id, n: number) => {
  // The town is the same in another life with the same seed; looking there leaves this one's place alone.
  const open = new WorldController(start()).getOpenWorld();
  const at = bedSpots(open, open.doorOf(place)!, bedsAt(g, place).length)[n]!;
  g.emit('world.position', { place: g.player.location, room: null, x: at.x + BED_W / 2 + 0.45, z: at.z, yaw: 0 });
  const c = new WorldController(g);
  c.step(1 / 30, {});
  return c;
};

describe('beds and fields in the world', () => {
  it.each(STARTS)('finds clear ground for every bed in %s, and leaves the ways open', (setting, scenario, places) => {
    const g = Game.create(contentOf(setting), scenario, { seed: 11, player });
    const open = new WorldController(g).getOpenWorld();
    for (const place of [...places, g.player.homeId!]) {
      const n = bedsAt(g, place).length;
      if (!n) continue;
      const door = open.doorOf(place)!;
      const spots = bedSpots(open, door, n);
      expect(spots, place).toHaveLength(n);
      for (const p of spots) {
        expect(Math.hypot(p.x - door.x, p.z - door.z), place).toBeLessThan(42);
        for (const dx of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) expect(open.blocked(p.x + dx * BED_W, p.z + dz * BED_D, 0.2)).toBe(false);
      }
      expect(bedSpots(open, door, n)).toBe(spots);
    }
  });

  it('offers what the bed beside you wants, the same as the rules allow', () => {
    const g = start();
    const place = 'withybrook.cottage';
    const beds = bedsAt(g, place);
    const as = (n: number, b: Partial<Bed>) => ({ ...beds[n]!, crop: 'carrots', ...b });
    g.emit('farming.beds', { beds: [as(0, { growth: 1 }), as(1, { growth: 0.4, water: 10 })] });
    const ctrl = standBy(g, place, 0);
    const near = interactablesNear(g, ctrl).filter((i) => i.kind === 'bed');
    expect(near[0]).toMatchObject({ id: `bed:${place}#0`, label: 'Carrots', verb: 'Pick' });
    ctrl.noteBeside(near.flatMap((i) => i.beside ?? []));
    g.emit('world.position', { place: g.player.location, room: null, x: 0, z: 0, yaw: 0, beside: near[0]!.beside });
    expect(bedsHere(g, g.player.id).map((b) => b.id)).toContain(`${place}#0`);
    expect(bedCare(g, `${place}#0`)!.choices.map((c) => c.key)).toContain(`farming.harvest||${place}#0`);
    // Where you choose instead of walking, one entry stands for them all.
    const listed = interactablesNear(g, ctrl, true).filter((i) => i.kind === 'bed');
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ target: ALL_BEDS });
    expect(listed[0]!.beside!.length).toBeGreaterThanOrEqual(4);
  });

  it('offers seed for an empty bed, and says where to get some without', () => {
    const g = start();
    const place = 'withybrook.cottage';
    g.emit('world.position', { place: g.player.location, room: null, x: 0, z: 0, yaw: 0, beside: [`${place}#2`] });
    expect(bedCare(g, `${place}#2`)).toMatchObject({ choices: [], none: expect.stringContaining('no seed') });
    g.give(g.player.id, seedOf('peas'), 1);
    expect(bedCare(g, `${place}#2`)!.choices.map((c) => c.key)).toEqual(['farming.sow||peas']);
  });

  it('draws every crop at every age without holes', () => {
    const g = start();
    for (const crop of crops(g)!.all())
      for (const growth of [0, 0.3, 0.8, 1])
        for (const dead of [false, true]) {
          const bed = { id: 'x#0', crop: crop.id, growth, water: 50, weeds: 60, health: 80, ...(dead ? { dead: true as const } : {}) };
          for (const p of bedParts(bed, crop, 0.5)) {
            expect(p.c).toMatch(/^#[0-9a-f]{6}$/);
            expect([p.x, p.y, p.z, p.w, p.h, p.d].every(Number.isFinite)).toBe(true);
            expect(Math.abs(p.x) + Math.abs(p.z)).toBeLessThan(BED_W + BED_D);
          }
        }
  });

  it('has fields round the village that change as weeks pass, and none of it is saved', () => {
    const g = start();
    const open = new WorldController(g).getOpenWorld();
    const door = open.doorOf('withybrook.cottage')!;
    const fields = open.near(door.x, door.z, 200).flatMap((c) => c.fields);
    expect(fields.length).toBeGreaterThan(3);
    const was = g.log.length;
    const looks = new Set<string>();
    for (let d = 0; d < 28; d++, g.world.time += 1440) looks.add(fieldLook(g, fields[0]!)!.key);
    expect(looks.size).toBeGreaterThan(8);
    expect(g.log.length).toBe(was);
  });
});
