import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  BUILTIN_FURNITURE,
  BUNDLED_MODS,
  DEFAULT_MODS,
  boxOfSolids,
  buildDesign,
  checkDesign,
  designPrice,
  designSize,
  designSolids,
  designUses,
  furnitureAt,
  furnitureBookOf,
  furnitureInPlace,
  homeStorageSummary,
  ownedDesigns,
  packUpFurniture,
  packToMod,
  placeFurnitureInRoom,
  readFurnitureDesign,
  resizeDesign,
  scrapDesign,
  setSandboxRules,
  slotsInWorld,
  type FurnitureDef,
  type FurnitureDesign,
} from '@lifesim/bundled';

const starter = (id: string): FurnitureDesign => structuredClone(BUILTIN_FURNITURE.starters().find((s) => s.id === id)!.design);
const own = (id: string, as = `design.${id}`): FurnitureDesign => ({ ...starter(id), id: as });
const life = (options: Record<string, string> = {}) => {
  const g = Game.create(loadMods(BUNDLED_MODS, DEFAULT_MODS).content, 'city.new-in-town', {
    seed: 21,
    player: { name: 'Alex', pronouns: 'they', age: 24 },
    options,
  });
  return { g, home: g.player.homeId! };
};

describe('furniture designs', () => {
  it('has sound starting points: clean, standing, usable and with no faults', () => {
    for (const { id, design } of BUILTIN_FURNITURE.starters()) {
      const read = readFurnitureDesign(JSON.parse(JSON.stringify(design)));
      expect(read.notes, id).toEqual([]);
      expect(read.design, id).toEqual(design);
      expect(checkDesign(design), id).toEqual([]);
      expect(boxOfSolids(designSolids(design)).minY, id).toBeCloseTo(0, 3);
      expect(designUses(design).length, id).toBeGreaterThan(0);
      expect(designPrice(design), id).toBeGreaterThan(5);
    }
  });

  it('keeps sizes, counts and keys within bounds whatever the file says', () => {
    const wild = readFurnitureDesign({
      name: 'x'.repeat(500),
      slots: { __proto__: { material: 'wood' }, constructor: { material: 'wood' }, a: { material: 'nope', color: 'red' } },
      parts: [
        ...Array.from({ length: 80 }, () => ({ kind: 'legs', w: 1e9, h: -4, d: 0.5, x: 99, y: -3, z: 0, slot: 'toString', opts: { t: 50 } })),
        { kind: 'top', w: Infinity },
      ],
    });
    const d = wild.design!;
    expect(d.name).toHaveLength(64);
    expect(d.parts).toHaveLength(48);
    expect(new Set(d.parts.map((p) => p.id)).size).toBe(48);
    expect(d.parts[0]).toMatchObject({ w: 6, h: 0.01, x: 6, y: 0, slot: 'a', opts: { t: 0.16 } });
    expect(Object.keys(d.slots)).toEqual(['a']);
    expect(d.slots.a!.material).toBe('wood');
    expect(designSolids(d).length).toBeLessThanOrEqual(360);
    for (const bad of [
      null,
      4,
      [],
      'x',
      {},
      { parts: [] },
      { format: 'other', parts: [{ kind: 'legs' }] },
      { version: 9, parts: [{ kind: 'legs' }] },
    ])
      expect(readFurnitureDesign(bad).design).toBeNull();
  });

  it('shows a part from a missing pack as a block instead of losing it', () => {
    const { design, notes } = readFurnitureDesign({ parts: [{ kind: 'gone.rocker', w: 0.5, h: 0.2, d: 0.6 }] });
    expect(notes.join()).toContain('gone.rocker');
    expect(designSolids(design!)).toMatchObject([{ s: 'box', w: 0.5, h: 0.2, d: 0.6 }]);
  });

  it('turns and mirrors parts', () => {
    const base = {
      ...starter('chair'),
      parts: [{ id: 'a', kind: 'seat', x: 0.4, y: 0, z: 0, w: 0.2, h: 0.1, d: 0.6, slot: 'wood', mirror: true as const }],
    };
    expect(designSolids(base).map((s) => s.x)).toEqual([0.4, -0.4]);
    const lamp = { ...base, parts: [{ id: 'a', kind: 'armrest', x: 0, y: 0, z: 0, w: 0.6, h: 0.3, d: 0.1, turns: 1 as const, slot: 'wood' }] };
    const b = boxOfSolids(designSolids(lamp));
    expect(b.maxX - b.minX).toBeCloseTo(0.6);
    expect(b.maxZ - b.minZ).toBeCloseTo(0.1);
  });

  it('resizes to what was asked without making boards thicker', () => {
    const table = resizeDesign(starter('table'), { w: 2.2, h: 0.9, d: 1 });
    const size = designSize(table);
    expect(size.w).toBeCloseTo(2.2, 2);
    expect(size.h).toBeCloseTo(0.9, 2);
    expect(size.d).toBeCloseTo(1, 2);
    expect(table.parts.find((p) => p.kind === 'top')!.h).toBe(0.035);
    expect(checkDesign(table).filter((i) => i.id !== 'door')).toEqual([]);
  });

  it('says what is wrong in practice, and each fix puts it right', () => {
    const chair = starter('chair');
    const loose = { ...chair, parts: [...chair.parts, { id: 'z', kind: 'block', x: 0, y: 1.6, z: 0, w: 0.2, h: 0.2, d: 0.2, slot: 'wood' }] };
    const floating = checkDesign(loose).find((i) => i.id === 'floating')!;
    expect(floating.part).toBe('z');
    expect(checkDesign(floating.fix!.design).some((i) => i.id === 'floating')).toBe(false);

    const hung = { ...chair, parts: chair.parts.map((p) => ({ ...p, y: p.y + 0.5 })) };
    expect(checkDesign(checkDesign(hung).find((i) => i.id === 'off-ground')!.fix!.design)).toEqual([]);

    const tall = resizeDesign(chair, { h: 2 });
    const high = checkDesign(tall).find((i) => i.id === 'seat-height')!;
    expect(checkDesign(high.fix!.design).some((i) => i.id === 'seat-height')).toBe(false);
    expect(checkDesign(chair, undefined, { seatHeightM: 0.26 }).some((i) => i.id === 'seat-height')).toBe(true);

    expect(checkDesign(chair, undefined, { longM: 2.1 }).some((i) => i.id === 'body')).toBe(true);
    expect(checkDesign(starter('bed'), undefined, { longM: 2.1 }).some((i) => i.id === 'body')).toBe(false);

    const arm = { ...chair, parts: [...chair.parts, { id: 'z', kind: 'block', x: 1.2, y: 0.42, z: 0, w: 2, h: 0.3, d: 0.4, slot: 'wood' }] };
    expect(checkDesign(arm).map((i) => i.id)).toContain('tips');
    expect(checkDesign(resizeDesign(starter('table'), { w: 4, h: 1.5, d: 3 })).map((i) => i.id)).toContain('door');
  });

  it('takes on the materials of its world only when asked', () => {
    const lamp = starter('lamp');
    expect(slotsInWorld(lamp, 'medieval')).toBe(lamp.slots);
    expect(slotsInWorld({ ...lamp, matchWorld: true }, 'medieval').metal!.material).toBe('iron');
    expect(slotsInWorld({ ...lamp, matchWorld: true }, 'modern').metal!.material).toBe('metal');
  });

  it('puts a design in the home, keeps its own copy, and replays', () => {
    const { g, home } = life();
    const before = furnitureAt(g, home).length;
    const storage = homeStorageSummary(g, g.player.id).find((s) => s.kind === 'general')!.capacity;
    const shelf = own('bookcase');
    expect(buildDesign(g, g.player.id, home, shelf).ok).toBe(true);
    expect(buildDesign(g, g.player.id, home, own('sofa')).ok).toBe(true);
    expect(buildDesign(g, g.player.id, home, own('sofa', 'design.sofa-2')).ok).toBe(true);
    // Designs sit side by side: a second sofa pushes nothing out.
    expect(furnitureAt(g, home)).toHaveLength(before + 3);
    expect(furnitureInPlace(g, home).find((f) => f.id === 'design.sofa')).toMatchObject({ label: 'Sofa', name: 'a sofa', slot: 'seating' });
    expect(homeStorageSummary(g, g.player.id).find((s) => s.kind === 'general')!.capacity).toBeGreaterThan(storage);

    const wider = resizeDesign(shelf, { w: 1.6 });
    expect(buildDesign(g, g.player.id, home, wider)).toMatchObject({ ok: true, message: 'Updated a bookcase.' });
    expect(furnitureAt(g, home)).toHaveLength(before + 3);
    expect(ownedDesigns(g.world)['design.bookcase']!.design).toEqual(wider);

    expect(packUpFurniture(g, home, 'design.sofa').ok).toBe(true);
    expect(furnitureAt(g, home)).not.toContain('design.sofa');
    expect(placeFurnitureInRoom(g, g.player.id, home, 'design.sofa').ok).toBe(true);
    expect(scrapDesign(g, 'design.sofa-2').ok).toBe(true);
    expect(furnitureAt(g, home)).not.toContain('design.sofa-2');
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    // A save is text: nothing in it may be lost on the way.
    expect(JSON.parse(JSON.stringify(g.world.flags.furnitureDesigns))).toEqual(g.world.flags.furnitureDesigns);
  });

  it('can cost money, once, unless shopping is free', () => {
    const { g, home } = life({ 'home.designs': 'paid' });
    const stool = own('stool');
    const price = designPrice(stool);
    const cash = g.stat(g.player.id, 'money');
    expect(cash).toBeGreaterThan(price);
    expect(buildDesign(g, g.player.id, home, stool).ok).toBe(true);
    expect(g.stat(g.player.id, 'money')).toBe(cash - price);
    expect(buildDesign(g, g.player.id, home, { ...stool, name: 'Low stool' }).ok).toBe(true);
    expect(g.stat(g.player.id, 'money')).toBe(cash - price);
    expect(buildDesign(g, g.player.id, home, { ...own('bed'), price: 99_999 })).toMatchObject({ ok: false });
    setSandboxRules(g, { freeShopping: true });
    expect(buildDesign(g, g.player.id, home, { ...own('bed'), price: 99_999 }).ok).toBe(true);
  });

  it('only furnishes what is yours', () => {
    const { g } = life();
    const shop = Object.values(g.world.places).find((p) => p.public && !p.owner)!;
    const res = buildDesign(g, g.player.id, shop.id, own('chair'));
    expect(res.ok).toBe(false);
    expect(ownedDesigns(g.world)).toEqual({});
  });
});

describe('furniture in packs', () => {
  const pack = (more: Record<string, unknown>) => ({ format: 'lifesim-pack', id: 'oak', name: 'Oak', version: '1.0.0', ...more });
  const part = { id: 'oak.rocker', label: 'Rockers', size: { w: 0.5, h: 0.06, d: 0.8 }, recipe: [{ s: 'box', x: [-0.5, 0.02], w: 0.04, h: [1], d: [1] }, { s: 'box', x: [0.5, -0.02], w: 0.04, h: [1], d: [1] }] }; // prettier-ignore
  const bog = { id: 'oak.bog', label: 'Bog oak', color: '#2b2320', surface: 'wood', price: 4, weight: 0.9 };
  const rocking = { ...starter('chair'), slots: { wood: { label: 'Wood', material: 'oak.bog', color: '#2b2320' } }, parts: [...starter('chair').parts, { kind: 'oak.rocker', x: 0, y: 0, z: 0 }] }; // prettier-ignore

  it('adds parts, materials, starting points and designed furniture to the same system', () => {
    const res = packToMod(
      pack({
        furnitureParts: [part],
        furnitureMaterials: [bog],
        furnitureStarters: [{ id: 'oak.rocking', label: 'Rocking chair', words: ['rocking chair'], design: rocking }],
        furniture: [
          { id: 'oak.chair', label: 'Oak rocker', price: 90, design: rocking },
          { id: 'oak.long', label: 'Long table', price: 90, look: { shape: 'long-table', w: 2.2, d: 0.9 } },
        ],
      }),
    );
    expect(res.ok ? [] : res.errors).toEqual([]);
    if (!res.ok) return;
    const { content } = loadMods([...BUNDLED_MODS, res.mod], [...DEFAULT_MODS, 'oak']);
    const [chair, long] = ['oak.chair', 'oak.long'].map((id) => content.customRegistry<FurnitureDef>('furniture')!.require(id));
    const book = furnitureBookOf(content);
    expect(book.material('oak.bog')?.label).toBe('Bog oak');
    expect(book.starters().at(-1)?.label).toBe('Rocking chair');
    expect(designSolids(chair!.design!, book).filter((s) => s.slot === 'wood' && s.h === 0.06 && s.w === 0.04)).toHaveLength(2);
    expect(chair).toMatchObject({ slot: 'seating', design: { id: 'oak.chair', name: 'Oak rocker' } });
    expect(chair!.design!.parts.at(-1)).toMatchObject({ kind: 'oak.rocker', w: 0.5, h: 0.06, d: 0.8 });
    expect(long!.look).toEqual({ shape: 'long-table', w: 2.2, d: 0.9 });
  });

  it('explains what is wrong with a part', () => {
    const res = packToMod(pack({ furnitureParts: [{ ...part, recipe: [{ s: 'cone', w: 1, h: 1, d: 1 }, { s: 'box', w: [1, 0, 'x'], h: 1, d: 1 }] }] })); // prettier-ignore
    expect(res.ok).toBe(false);
    if (!res.ok) expect(JSON.stringify(res.errors)).toMatch(/must be box, cyl or ball.*must be metres/);
  });
});
