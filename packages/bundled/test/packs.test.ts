import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Game, hm, loadMods, MINUTES_PER_DAY, type SaveFile } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, packToMod, readPackBytes } from '../src';

// T-801: a data-only JSON pack adds a café and two people to Linden City, with no code and no build step.
const json = JSON.parse(readFileSync(new URL('../../../examples/packs/tea-room.json', import.meta.url), 'utf8')) as Record<string, unknown>;
const day = (n: number, h: number, m = 0) => n * MINUTES_PER_DAY + hm(h, m);
const until = (g: Game, t: number) => g.advance(t - g.world.time);
const player = { name: 'Alex', pronouns: 'they' as const, age: 24 };

function withPack(pack = json) {
  const r = packToMod(pack);
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return loadMods([...BUNDLED_MODS, r.mod], [...DEFAULT_MODS, r.mod.id]).content;
}

describe('JSON mod packs', () => {
  it('the example pack: a tea room and two people in a new game, open for business', () => {
    const content = withPack();
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const g = Game.create(content, 'city.new-in-town', { seed: 1, player });
    expect(g.world.places['tea-room.shop']?.name).toBe('The Copper Kettle');
    expect(g.char('tea-room.agnes').name).toBe('Agnes Pell');
    expect(g.char('tea-room.femi').age).toBe(26);
    expect(g.rel('tea-room.agnes', 'tea-room.femi').flags.knowsName).toBe(true);
    // Saturday afternoon: both at work, tea and cake on the menu, a job to apply for.
    until(g, day(5, 14));
    expect(g.char('tea-room.agnes').location).toBe('tea-room.shop');
    expect(g.char('tea-room.femi').location).toBe('tea-room.shop');
    g.emit('stats.set', {
      who: 'player',
      values: { money: 100, 'need.food': 60, 'need.energy': 80, 'need.fun': 60, 'need.hygiene': 80, 'need.social': 60 },
    });
    g.emit('move', { who: 'player', to: 'tea-room.shop' });
    const tea = g.options().find((o) => o.label.startsWith('Order pot of earl grey'));
    expect(tea?.enabled, tea?.reason).toBe(true);
    g.perform(tea!.key);
    expect(g.log.some((e) => e.type === 'narrate' && /Bone china/.test(e.data.text))).toBe(true);
    expect(g.options().some((o) => o.actionId === 'work.apply' && o.variant === 'tea-room.weekend-server')).toBe(true);
    expect(g.options().some((o) => o.target === 'tea-room.agnes')).toBe(true);
    // Agnes isn't there on Monday morning; she's feeding the ducks.
    until(g, day(7, 11));
    expect(g.char('tea-room.agnes').location).toBe('riverside.park');
    expect(g.runtimeProblems).toEqual([]);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
    const { game } = Game.load(content, JSON.parse(JSON.stringify(g.save())) as SaveFile);
    expect(game.world).toEqual(g.world);
  });

  it('pack actions are optional and use the same age and world checks when selected or performed directly', () => {
    const id = 'tea-room.dance';
    expect(loadMods(BUNDLED_MODS, DEFAULT_MODS).content.actions.has(id)).toBe(false);
    const content = withPack();
    const meet = (romance: boolean) => {
      const game = Game.create(content, 'city.new-in-town', { seed: 1, player, options: { 'social.romance': romance } });
      const adult = game.char('tea-room.femi');
      game.emit('move', { who: adult.id, to: game.player.location });
      // Adults-only sim: a minor can never be added through events, so inject one directly to prove this guard still fails closed.
      game.world.characters.visitor = { ...structuredClone(adult), id: 'visitor', age: 17 };
      return game;
    };
    const g = meet(true);
    const eligible = g.options().filter((o) => o.actionId === id);
    const adult = eligible.find((o) => o.target === 'tea-room.femi')!;
    expect(adult.enabled).toBe(true);
    expect(eligible.some((o) => o.target === 'visitor')).toBe(false);
    expect(g.options('visitor').some((o) => o.actionId === id)).toBe(false);
    const before = g.world.time;
    expect(g.perform(`${id}|visitor|`).ok).toBe(false);
    expect(g.world.time).toBe(before);
    expect(g.perform(adult.key).ok).toBe(true);
    expect(g.world.time).toBe(before + 10);
    expect(g.log.some((e) => e.type === 'narrate' && e.data.text.includes('share a slow dance.'))).toBe(true);
    const replayed = Game.replay(content, g.log).world;
    expect(replayed.characters.visitor).toBeUndefined();
    delete g.world.characters.visitor;
    expect(replayed).toEqual(g.world);
    const off = meet(false);
    expect(off.options().find((o) => o.key === adult.key)).toMatchObject({ enabled: false });
    expect(off.perform(adult.key).ok).toBe(false);
  });

  it('a month with the pack: residents and pack people live side by side', () => {
    const g = Game.create(withPack(), 'city.new-in-town', { seed: 3, player });
    until(g, day(30, 8));
    expect(g.runtimeProblems).toEqual([]);
    expect(Game.replay(g.content, g.log).world).toEqual(g.world);
  });

  it('mistakes are reported with where they are, and nothing loads', () => {
    const bad = structuredClone(json) as Record<string, any>;
    bad.id = 'Tea Room';
    bad.version = '1';
    bad.actions[0].minutes = 1.5;
    bad.actions[0].category = 'Romnace';
    bad.places[0].hours.open = '25:00';
    bad.people[0].pronouns = 'it';
    bad.people[1].id = 'femi';
    bad.people[1].routine[0].days = ['funday'];
    bad.items.push({ ...bad.items[0] });
    bad.jobs[0].wage = 0;
    const r = packToMod(bad);
    expect(r.ok).toBe(false);
    const errors = (r as { errors: string[] }).errors.join('\n');
    for (const m of [
      /^id: must be lowercase/m,
      /^version: must look like 0\.1\.0/m,
      /^places\[0\]\.hours: must be/m,
      /^people\[0\]\.pronouns/m,
      /people\[1\]: id "femi" must start with/m,
      /people\[1\]\.routine\[0\]\.days/m,
      /items\[2\]: ".*earl-grey" is used twice/m,
      /jobs\[0\]\.wage/m,
    ])
      expect(errors).toMatch(m);
    expect(packToMod('just a string')).toEqual({ ok: false, errors: ['The file is not a JSON object.'] });
  });

  it('content that does not fit the world is skipped and reported, the rest still loads', () => {
    const odd = structuredClone(json) as Record<string, any>;
    odd.requires = {};
    odd.places.push({ id: 'tea-room.annex', name: 'Annex', district: 'nowhere', kind: 'shop', tags: [], description: '' });
    // Harrow Bay has no Old Town: the tea room can't go anywhere.
    const r = packToMod(odd);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.errors.join('\n'));
    const content = loadMods([...BUNDLED_MODS, r.mod], [...DEFAULT_MODS.filter((m) => m !== 'city'), 'town', 'tea-room']).content;
    const g = Game.create(content, 'town.cottage', { seed: 1, player });
    expect(g.world.places['tea-room.shop']).toBeUndefined();
    expect(g.world.characters['tea-room.agnes']).toBeUndefined();
    expect(g.runtimeProblems.map((p) => p.message).join(' ')).toMatch(/doesn't fit this world/);
  });
});

describe('pack files', () => {
  /** A minimal zip writer for the test (deflated with Node's zlib). */
  async function zip(files: Record<string, string>, deflate = true): Promise<Uint8Array> {
    const { deflateRawSync } = await import('node:zlib');
    const parts: Buffer[] = [];
    const central: Buffer[] = [];
    let offset = 0;
    for (const [name, text] of Object.entries(files)) {
      const raw = Buffer.from(text);
      const data = deflate ? deflateRawSync(raw) : raw;
      const nameB = Buffer.from(name);
      const head = Buffer.alloc(30);
      head.writeUInt32LE(0x04034b50, 0);
      head.writeUInt16LE(20, 4);
      head.writeUInt16LE(deflate ? 8 : 0, 8);
      head.writeUInt32LE(data.length, 18);
      head.writeUInt32LE(raw.length, 22);
      head.writeUInt16LE(nameB.length, 26);
      const dir = Buffer.alloc(46);
      dir.writeUInt32LE(0x02014b50, 0);
      dir.writeUInt16LE(deflate ? 8 : 0, 10);
      dir.writeUInt32LE(data.length, 20);
      dir.writeUInt32LE(raw.length, 24);
      dir.writeUInt16LE(nameB.length, 28);
      dir.writeUInt32LE(offset, 42);
      parts.push(head, nameB, data);
      central.push(dir, nameB);
      offset += head.length + nameB.length + data.length;
    }
    const cd = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(files).length, 8);
    end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(cd.length, 12);
    end.writeUInt32LE(offset, 16);
    return new Uint8Array(Buffer.concat([...parts, cd, end]));
  }

  it('a pack as plain JSON or inside a zip (deflated or stored) reads the same', async () => {
    const text = JSON.stringify(json);
    expect(await readPackBytes(new TextEncoder().encode(text))).toEqual(json);
    expect(await readPackBytes(await zip({ 'README.txt': 'hi', 'tea/pack.json': text }))).toEqual(json);
    expect(await readPackBytes(await zip({ 'tea-room.json': text }, false))).toEqual(json);
    await expect(readPackBytes(await zip({ 'README.txt': 'hi' }))).rejects.toThrow(/no \.json pack/);
    await expect(readPackBytes(new TextEncoder().encode('{ nope'))).rejects.toThrow(/isn't valid JSON/);
  });
});
