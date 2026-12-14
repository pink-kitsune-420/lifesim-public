import { describe, it, expect } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  currentRoomOf,
  roomsOfPlace,
  enterRoom,
  npcLocationOf,
  garmentMoves,
  garmentPieces,
  planStudioGarment,
  applyStudioGarment,
  rigPaletteFromVisualSpec,
  outerwearPath,
  sampleOuterwear,
  DEFAULT_MODS,
  BUNDLED_MODS,
  homeContainerId,
  containerItemCount,
} from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { render } from './port-test-utils';

const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);
const item = 'wool-coat';
function create(n = 1) {
  const g = Game.create(content, 'city.new-in-town', { seed: 9, player: { name: 'Kai', pronouns: 'they', age: 26 } });
  g.emit('move', { who: g.player.id, to: g.player.homeId! });
  g.give(g.player.id, item, n);
  return g;
}
const copies = (g: Game) => garmentPieces(g).filter((p) => p.item === item);
const move = (g: Game, serial: number, mode: string) => garmentMoves(g).find((o) => o.move.serial === serial && o.move.mode === mode)!;
function replay(g: Game) {
  const result = Game.replay(content, g.log);
  expect(result.unknown).toEqual([]);
  expect(result.world).toEqual(g.world);
}
describe('Individual garments', () => {
  it('keeps the selected copy through pickup, closet storage, reload and replay', () => {
    const g = create(2),
      id = g.player.id;
    const [a, b] = copies(g);
    expect(a!.serial).not.toBe(b!.serial);
    const place = move(g, b!.serial, 'place');
    expect(g.perform(place.key).ok).toBe(true);
    expect(g.perform(place.key).ok).toBe(false);
    expect(g.has(id, item)).toBe(1);
    const loaded = Game.load(content, g.save()).game;
    expect(copies(loaded)).toMatchObject([
      { serial: a!.serial, kind: 'person' },
      { serial: b!.serial, kind: 'floor' },
    ]);
    expect(loaded.perform(move(loaded, b!.serial, 'wear').key).ok).toBe(true);
    expect(copies(loaded)[0]).toMatchObject({ serial: b!.serial, equipped: true });
    const unequip = loaded.options(id, { action: 'style.equip-garment' }).find((o) => o.variant === 'unequip:outerwear')!;
    expect(loaded.perform(unequip.key).ok).toBe(true);
    expect(copies(loaded).map((p) => p.serial)).toEqual([a!.serial]);
    const closet = homeContainerId(loaded.player.homeId!, 'closet');
    expect(containerItemCount(loaded, closet, item)).toBe(1);
    loaded.emit('storage.transfer', { who: id, from: closet, to: 'person', item, qty: 1 });
    expect(
      copies(loaded)
        .map((p) => p.serial)
        .sort(),
    ).toEqual([a!.serial, b!.serial].sort());
    replay(loaded);
  });
  it('migrates old counted items and closet storage deterministically without minting a garment', () => {
    const g = create(2),
      closet = homeContainerId(g.player.homeId!, 'closet');
    g.emit('storage.transfer', { who: g.player.id, from: 'person', to: closet, item, qty: 1 });
    const old = g.save();
    old.mods.find((m) => m.id === 'style')!.version = '0.1.0';
    delete old.world.flags['style.garments'];
    const { game, migrated } = Game.load(content, old);
    expect(migrated.some((s) => s.includes('garment'))).toBe(true);
    expect(copies(game)).toHaveLength(1);
    expect(game.has(game.player.id, item)).toBe(1);
    expect(containerItemCount(game, closet, item)).toBe(1);
    expect(Game.load(content, old).game.world.flags['style.garments']).toEqual(game.world.flags['style.garments']);
    expect(Game.load(content, game.save()).migrated).toEqual([]);
    replay(game);
  });
  it('offers placement only at home, rejects stale keys and protects other slots', () => {
    const g = create(),
      who = g.player.id;
    const serial = copies(g)[0]!.serial;
    const proposal = planStudioGarment(g, item, false, true)!;
    const other = Object.values(g.world.places).find((p) => !p.owner)!.id;
    g.emit('move', { who, to: other });
    expect(applyStudioGarment(g, proposal)).toBeTruthy();
    expect(move(g, serial, 'place').enabled).toBe(false);
    expect(g.perform(proposal.key).ok).toBe(false);
    g.emit('move', { who, to: g.player.homeId });
    const plan = planStudioGarment(g, item, false, true)!;
    expect(applyStudioGarment(g, plan)).toBeUndefined();
    g.emit('style.equip', { who, slot: 'outerwear', garment: 'denim-jacket' });
    expect(move(g, serial, 'wear').enabled).toBe(false);
    expect(g.perform(move(g, serial, 'collect').key).ok).toBe(true);
    expect(g.player.flags.worn).toMatchObject({ outerwear: 'denim-jacket' });
    replay(g);
  });
  it('binds a floor placement to the current interior and rejects pickup from another room', () => {
    const g = create(),
      who = g.player.id,
      serial = copies(g)[0]!.serial;
    const room = currentRoomOf(g)!;
    expect(g.perform(move(g, serial, 'place').key).ok).toBe(true);
    const old = move(g, serial, 'collect');
    expect(copies(g)[0]).toMatchObject({ interior: room.id, here: true });
    const next = roomsOfPlace(g.place(g.player.location)).find((r) => r.id !== room.id)!;
    enterRoom(g, g.player.location, next.id);
    expect(copies(g)[0]?.here).toBe(false);
    expect(g.perform(old.key).ok).toBe(false);
    expect(move(g, serial, 'collect').enabled).toBe(false);
    enterRoom(g, g.player.location, room.id);
    expect(g.perform(move(g, serial, 'collect').key).ok).toBe(true);
    expect(g.has(who, item)).toBe(1);
    replay(g);
  });
  it('does not equip a copy an outfit no longer owns', () => {
    const g = create(),
      who = g.player.id;
    g.emit('style.save-outfit', { who, outfit: { id: 'saved', name: 'Winter', slots: { outerwear: item } } });
    const m = move(g, copies(g)[0]!.serial, 'place');
    expect(g.perform(m.key).ok).toBe(true);
    const saved = g.options(who, { action: 'style.wear-saved' }).find((o) => o.variant === 'saved')!;
    expect(g.perform(saved.key).ok).toBe(true);
    expect(g.player.flags.worn).not.toHaveProperty('outerwear');
    expect(g.has(who, item)).toBe(0);
    replay(g);
  });
  it('requires a known, available, receptive person, rejects a departed recipient and transfers exactly once', () => {
    const g = create(2),
      who = g.player.id;
    const person = Object.values(g.world.characters).find(
      (c) => !c.isPlayer && !c.activity && !npcLocationOf(g, g.place(g.player.location), c.id)?.busy,
    )!;
    const id = person.id;
    const loc = npcLocationOf(g, g.place(g.player.location), id)!;
    enterRoom(g, g.player.location, loc.roomId);
    const serial = copies(g)[1]!.serial;
    const gift = () => garmentMoves(g).find((o) => o.move.serial === serial && o.move.recipient === id);
    g.emit('move', { who: id, to: g.player.location });
    expect(gift()).toBeUndefined();
    g.setRelFlag(who, id, 'knowsName', true);
    g.setRelFlag(id, who, 'knowsName', false);
    expect(gift()?.enabled).toBe(false);
    g.setRelFlag(id, who, 'knowsName', true);
    g.emit('relation.add', { from: id, to: who, deltas: { 'rel.trust': 50, 'rel.affection': 50, 'rel.tension': -50 } });
    g.emit('activity.set', { who: id, activity: { action: 'test', label: 'Working', from: g.world.time, until: g.world.time + 10 } });
    expect(gift()?.reason).toMatch(/busy|Join/);
    g.emit('activity.set', { who: id, activity: null });
    const elsewhere = roomsOfPlace(g.place(g.player.location)).find((r) => r.id !== loc.roomId)!;
    enterRoom(g, g.player.location, elsewhere.id);
    expect(gift()?.reason).toMatch(/Join/);
    enterRoom(g, g.player.location, loc.roomId);
    const key = gift()!.key;
    g.emit('move', { who: id, to: Object.keys(g.world.places).find((x) => x !== g.player.location) });
    expect(g.perform(key).ok).toBe(false);
    g.emit('move', { who: id, to: g.player.location });
    const accepted = gift()!;
    const before = g.has(id, item);
    expect(accepted.enabled).toBe(true);
    expect(g.perform(accepted.key).ok).toBe(true);
    expect(g.perform(accepted.key).ok).toBe(false);
    expect(g.has(who, item)).toBe(1);
    expect(g.has(id, item)).toBe(before + 1);
    expect(copies(g).some((p) => p.serial === serial)).toBe(false);
    replay(g);
  });
  it('preserves the same serial for linked dressing and leaves independent look changes alone', () => {
    const g = create(),
      serial = copies(g)[0]!.serial;
    expect(applyStudioGarment(g, planStudioGarment(g, item, true)!)).toBeUndefined();
    const proposal = planStudioGarment(g, item, false, true)!;
    expect(copies(g)[0]?.equipped).toBe(true);
    expect(applyStudioGarment(g, proposal)).toBeUndefined();
    expect(copies(g)[0]).toMatchObject({ serial, kind: 'floor', equipped: false });
    expect(applyStudioGarment(g, planStudioGarment(g, item, true)!)).toBeUndefined();
    expect(copies(g)[0]).toMatchObject({ serial, kind: 'person', equipped: true });
    replay(g);
  });
  it('removes retired serials and never reuses them', () => {
    const g = create(),
      serial = copies(g)[0]!.serial;
    g.give(g.player.id, item, -1);
    expect(copies(g)).toEqual([]);
    g.give(g.player.id, item);
    expect(copies(g)[0]!.serial).toBeGreaterThan(serial);
    replay(g);
  });
});
describe('Outerwear paths', () => {
  it('runs the open coat with cuffs, lapels and no closure target', () => {
    const path = outerwearPath('blazer')!;
    expect(sampleOuterwear(path, 0.25)).toMatchObject({ phase: 'Grip lapels', unzip: 0 });
    expect(outerwearPath('tee')).toBeUndefined();
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: path.style, leftCuffPct: '47' }), render);
    const results: string[] = [];
    try {
      expect(rig.root.getObjectByName('zipper_tab')).toBeUndefined();
      expect(rig.root.getObjectByName('jacket_lining')).toBeDefined();
      rig.beginDressing!(false, (r) => results.push(r));
      for (let i = 0; i < 26; i++) rig.update(0.1, i * 0.1);
      expect(rig.dressing!.phase).toBe('Holding coat');
      rig.dressing!.decide('return');
      for (let i = 0; i < 25; i++) rig.update(0.1, 3 + i * 0.1);
      expect(results).toEqual(['cancel']);
      expect(rig.adjustments?.current.leftCuffPct).toBe(47);
    } finally {
      rig.dispose();
    }
  });
});
