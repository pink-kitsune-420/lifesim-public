import { describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  animalsOf,
  takeMount,
  BUNDLED_MODS,
  cargoOf,
  DEFAULT_MODS,
  loadCargoFromBag,
  modsForSetting,
  ROVER_DEFS,
  settingScenarios,
  trafficModeOf,
  trafficOf,
  type CargoKind,
} from '@lifesim/bundled';
import { deckParts, keepOnDeck, lookedInto, onDeckToWorld, takesGuests, walkDeck, worldToDeck } from '../src/lib/world/decks';
import { interactablesNear } from '../src/lib/world/interactables';
import { buildPartsMesh, createWorldMaterials } from '../src/lib/world/prop-mesh';
import { busDeck, camperDeck, hoverShuttleDeck, railCarDeck, stagecoachDeck } from '../src/lib/world/land-decks';
import { trafficDeckOf } from '../src/lib/world/street-traffic';
import { CARGO_PREFIX } from '../src/lib/world/street-things';
import { CART_RIDE, RIDES, teamOf } from '../src/lib/world/vehicles';
import { leyDeck, roverDeck, workDeck } from '../src/lib/world/work-decks';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

vi.mock('../src/lib/session.svelte', () => ({ session: { game: null } }));

const KINDS: readonly CargoKind[] = ['handcart', 'ox-cart', 'steam-wagon', 'lorry', 'hauler', 'digger'];
const LOADED = { log: 6, bricks: 8, 'building-stone': 8, hay: 6 };
const city = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS)).content;

/** Out in the street, next to one of these. */
function beside(kind: CargoKind) {
  const game = Game.create(city, settingScenarios(city, 'city')[0]!.id, { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const put = { uid: 'mine', kind, own: game.player.id, at: game.player.location, since: game.world.time };
  game.emit('building.cargo', { put });
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  const id = `${CARGO_PREFIX}mine`;
  const thing = ctrl.getLooseThings().find((t) => t.id === id)!;
  const verbs = () => interactablesNear(game, ctrl).map((i) => `${i.verb} ${i.label}`);
  return { game, ctrl, id, thing, verbs };
}

describe('working vehicles', () => {
  it('are all made the same way as everything else that is ridden', () => {
    for (const kind of [...KINDS, 'surface-rover', 'ley-carriage']) expect(RIDES[kind]?.deck, kind).toBeDefined();
    expect(CART_RIDE.deck).toBeDefined();
    for (const p of [...KINDS.flatMap((k) => deckParts(workDeck(k, LOADED))), ...deckParts(roverDeck()), ...deckParts(leyDeck())])
      for (const n of [p.x, p.y, p.z, p.w, p.h, p.d, ...(p.top ?? []), ...(p.lean ?? [])]) expect(Number.isFinite(n)).toBe(true);
  });

  it('fit in the room they are given on the road', () => {
    for (const kind of [...KINDS, 'surface-rover', 'ley-carriage']) {
      const { deck, w, d } = RIDES[kind]!;
      for (const p of deckParts(deck!)) {
        if (p.lean) continue;
        expect(Math.abs(p.x) + p.w / 2, `${kind} across`).toBeLessThan(w / 2 + 0.32);
        expect(Math.abs(p.z) + p.d / 2, `${kind} along`).toBeLessThan(d / 2 + 0.75);
      }
    }
    for (const kind of ['surface-rover', 'ley-carriage'] as const) {
      const { w, d } = ROVER_DEFS[kind];
      expect([RIDES[kind]!.w, RIDES[kind]!.d]).toEqual([w, d]);
    }
  });

  it('leave room to stand, loaded or not, and nobody ends up inside the load', () => {
    for (const kind of ['ox-cart', 'steam-wagon', 'lorry', 'hauler'] as const)
      for (const items of [{}, LOADED]) {
        const deck = workDeck(kind, items);
        const inside = (p: { x: number; z: number }) =>
          deck.fixtures.some((f) => f.solid && Math.abs(p.x - f.x) < f.w / 2 + 0.2 && Math.abs(p.z - f.z) < f.d / 2 + 0.2);
        let at = keepOnDeck(deck, { x: 0, z: 0 });
        for (const to of [
          { x: 0.9, z: 3 },
          { x: -0.9, z: -3 },
          { x: 0.9, z: -3 },
          { x: 0, z: 0 },
        ]) {
          at = walkDeck(deck, at, to);
          expect(inside(at), `${kind} ${JSON.stringify(at)}`).toBe(false);
          expect(at.z, kind).toBeGreaterThan(deck.sides[0]![0]);
          expect(at.z, kind).toBeLessThan(deck.sides.at(-1)![0]);
        }
      }
  });

  it('take somebody in from any side, and never put them outside again', () => {
    const all = [
      ...(['ox-cart', 'steam-wagon', 'lorry', 'hauler'] as const).flatMap((k) => [workDeck(k), workDeck(k, LOADED)]),
      ...[roverDeck(), leyDeck(), busDeck(), camperDeck(), hoverShuttleDeck(), stagecoachDeck('#5c3a21', true), railCarDeck()],
    ];
    all.forEach((deck, n) => {
      const [stern, bow] = [deck.sides[0]![0], deck.sides.at(-1)![0]];
      for (let x = -3; x <= 3; x += 0.5)
        for (let z = stern - 2; z <= bow + 2; z += 0.25) {
          const at = keepOnDeck(deck, { x, z });
          const where = `deck ${n} from ${x},${z}`;
          expect(at.z, where).toBeGreaterThanOrEqual(stern + 0.2);
          expect(at.z, where).toBeLessThanOrEqual(bow - 0.2);
          const stuck = deck.fixtures.find((f) => f.solid && Math.abs(at.x - f.x) < f.w / 2 + 0.1 && Math.abs(at.z - f.z) < f.d / 2 + 0.1);
          expect(stuck, where).toBeUndefined();
        }
    });
  });

  it('show what is on them', () => {
    // A log lies flat, and is there all the same.
    const mats = createWorldMaterials({ cel: true, ink: '#222222' });
    buildPartsMesh([{ parts: deckParts(workDeck('lorry', { log: 6 })), x: 0, y: 0, z: 0 }], mats, { bevel: 0.03 }).traverse((o) => {
      const at = (o as never as { geometry?: { attributes: { position: { array: Float32Array } } } }).geometry;
      if (at) expect(at.attributes.position.array.every(Number.isFinite)).toBe(true);
    });
    for (const kind of KINDS) expect(deckParts(workDeck(kind, LOADED)).length, kind).toBeGreaterThan(deckParts(workDeck(kind)).length);
    // Asked for twice, it is the same one, so nothing is built again.
    expect(workDeck('lorry', { log: 1, hay: 2 })).toBe(workDeck('lorry', { hay: 2, log: 1 }));
  });

  it('let somebody walk from the wheel to the back of a rover', () => {
    for (const deck of [roverDeck(), leyDeck()]) {
      const back = walkDeck(deck, keepOnDeck(deck, { x: 0, z: 0.5 }), { x: 0, z: -3 });
      expect(back.z).toBeLessThan(-0.6);
      expect(walkDeck(deck, back, { x: 0, z: 3 }).z).toBeGreaterThan(0.6);
    }
  });
});

describe('driving them', () => {
  it('a lorry: into the cab, along the street, out onto the back, and down', () => {
    const { ctrl, thing, verbs } = beside('lorry');
    expect(ctrl.mount(thing.spec!, thing)).toBe(true);
    const ride = ctrl.getRide()!;
    expect(ctrl.getDeck()).toBeNull();
    expect(lookedInto(ride)).toBe(true);
    const { helm, y } = thing.spec!.deck!;
    expect(worldToDeck(ride.state, ctrl.getPlayer()).x).toBeCloseTo(helm.x, 3);
    expect(ctrl.getPlayer().posture).toBe('sit');
    for (let i = 0; i < 20; i++) ctrl.step(0.05, { throttle: 1 });
    expect(ride.state.speed).toBeGreaterThan(1);
    ctrl.leaveHelm();
    expect(ctrl.getDeck()).toBeNull();
    expect(ctrl.dismount()).toBe(false);
    for (let i = 0; i < 80; i++) ctrl.step(0.05, { throttle: 0 });
    expect(verbs()).toEqual(expect.arrayContaining(['Get out Flatbed lorry', 'Climb onto The back']));
    ctrl.leaveHelm();
    const aboard = ctrl.getDeck()!.aboard;
    expect(aboard.z).toBeLessThan(0.6);
    expect(ctrl.getPlayer().posture).toBe('stand');
    expect(ctrl.getPlayer().y).toBeCloseTo(ctrl.groundAt(ride.state.x, ride.state.z) + y, 1);
    expect(verbs()).toContain('Take it The wheel');
    // Over on the other side, the seat beside it.
    aboard.x = -aboard.x;
    ctrl.step(0.05, {});
    expect(verbs()).toContain('Sit down The passenger seat');
    ctrl.takeHelm();
    ctrl.leaveHelm();
    ctrl.takeHelm();
    expect(ctrl.getDeck()).toBeNull();
    expect(ctrl.dismount()).toBe(true);
    expect(ctrl.getPlayer().posture).toBe('stand');
  });

  it('a handcart is pulled on foot, between its handles', () => {
    const { ctrl, thing, verbs } = beside('handcart');
    ctrl.mount(thing.spec!, thing);
    const ride = ctrl.getRide()!;
    let walked = 0;
    for (let i = 0; i < 40; i++) {
      ctrl.step(0.05, { throttle: 1 });
      walked += ctrl.getPlayer().distanceDeltaM ?? 0;
    }
    const me = ctrl.getPlayer();
    expect(me.posture).toBe('stand');
    expect(me.locomotion).toBe('walk');
    expect(walked).toBeGreaterThan(0.5);
    expect(me.y).toBeCloseTo(ctrl.groundAt(ride.state.x, ride.state.z), 1);
    expect(Math.hypot(me.x - ride.state.x, me.z - ride.state.z)).toBeCloseTo(thing.spec!.deck!.helm.z, 2);
    expect(verbs()).toContain('Let go Handcart');
    expect(takesGuests(thing.spec!.deck!)).toBe(false);
    expect(ctrl.dismount()).toBe(true);
  });

  it('a digger has one seat, and nowhere to climb over to', () => {
    const { ctrl, thing, verbs } = beside('digger');
    ctrl.mount(thing.spec!, thing);
    expect(verbs()).toContain('Get out Mini digger');
    expect(verbs().some((v) => v.startsWith('Climb'))).toBe(false);
    ctrl.leaveHelm();
    expect(ctrl.getDeck()).toBeNull();
    expect(takesGuests(thing.spec!.deck!)).toBe(false);
  });

  it('an ox cart has its ox before it and its driver on the bench', () => {
    const { game, ctrl, thing } = beside('ox-cart');
    ctrl.mount(thing.spec!, thing);
    ctrl.step(0.05, {});
    const { state, spec } = ctrl.getRide()!;
    const team = teamOf(spec)!;
    const ox = ctrl.getAnimals().find((a) => a.pulls === 'mine')!;
    expect(worldToDeck(state, ox).z).toBeGreaterThan(team.pin.z + 0.6);
    const me = ctrl.getPlayer();
    const bench = onDeckToWorld(state, spec.deck!.helm);
    expect(Math.hypot(me.x - bench.x, me.z - bench.z)).toBeLessThan(0.01);
    expect(cargoOf(game.world).mine).toBeDefined();
  });

  it('is loaded where it stands, and looks it', () => {
    const { game, ctrl, id, thing } = beside('lorry');
    game.give(game.player.id, 'log', 1);
    expect(loadCargoFromBag(game, game.player.id, 'mine', 'log', 1).ok).toBe(true);
    ctrl.syncFromGame(true);
    const now = ctrl.getLooseThings().find((t) => t.id === id)!;
    expect(now.key).not.toBe(thing.key);
    expect(now.parts.length).toBeGreaterThan(thing.parts.length);
  });
});

describe('the horse and cart', () => {
  const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'aldermere', DEFAULT_MODS, DEFAULT_MODS));
  it('wait together where they are left, the horse still in the shafts', () => {
    const game = Game.create(content, settingScenarios(content, 'aldermere')[0]!.id, {
      seed: 11,
      player: { name: 'Wren', pronouns: 'she', age: 27 },
    });
    const me = game.player.id;
    const at = game.player.location;
    game.setFlag(me, 'cart', { at: null });
    const needs = { food: 90, coat: 90, rest: 90, company: 90 };
    const horse = {
      id: 'mine',
      kind: 'horse',
      name: 'Bramble',
      coat: 'bay',
      owner: me,
      home: at,
      at,
      cart: true,
      needs,
      since: game.world.time,
      bonds: { [me]: { v: 80, day: 0, today: 0 } },
    };
    game.emit('animals.set', { animal: horse });
    const ctrl = new WorldController(game);
    ctrl.stepOutside();
    const together = () => {
      ctrl.step(0.05, {});
      const cart = ctrl.getLooseThings().find((t) => t.spec?.animal === 'mine')!;
      expect(cart, 'the cart').toBeDefined();
      const seen = ctrl.getAnimals().filter((a) => a.id === 'mine');
      expect(seen, 'one horse').toHaveLength(1);
      const team = teamOf(CART_RIDE)!;
      const local = worldToDeck(cart, seen[0]!);
      expect(local.x).toBeCloseTo(0, 1);
      expect(local.z).toBeCloseTo(team.pin.z + team.at[0]!.z, 1);
      return { cart, horse: seen[0]! };
    };
    const first = together();
    for (let i = 0; i < 100; i++) ctrl.step(0.1, {});
    expect(together().horse).toMatchObject({ x: first.horse.x, z: first.horse.z });

    // Up on the box, and it is one and the same cart.
    expect(ctrl.mount(first.cart.spec!, first.cart)).toBe(true);
    takeMount(game, me, 'mine');
    recordWorldPosition(game);
    ctrl.step(0.05, {});
    expect(ctrl.getLooseThings().some((t) => t.spec?.animal === 'mine')).toBe(false);
    expect(ctrl.getAnimals().filter((a) => a.id === 'mine')).toHaveLength(1);

    // Down again: neither has gone anywhere.
    const { x, z } = ctrl.getRide()!.state;
    expect(ctrl.dismount()).toBe(true);
    recordWorldPosition(game);
    const left = together();
    expect(Math.hypot(left.cart.x - x, left.cart.z - z)).toBeLessThan(0.1);
    Object.assign(ctrl.getPlayer(), onDeckToWorld(left.cart, { x: 1.3, z: 0 }));
    const near = interactablesNear(game, ctrl);
    expect(near.find((i) => i.kind === 'vehicle' && i.spec?.animal === 'mine')).toMatchObject({ verb: 'Drive', blocked: null });
    // Nobody pushes a cart with a horse before it.
    expect(near.some((i) => i.kind === 'shove' && i.id === 'shove:cart')).toBe(false);

    // Unhitched, the cart stays and can be pushed, and the horse goes its own way.
    const { cart: _, ...free } = animalsOf(game.world).mine!;
    game.setFlag(me, 'cart', { at: free.at, spot: free.spot! });
    game.emit('animals.set', { animal: free });
    ctrl.step(0.05, {});
    expect(ctrl.getLooseThings().find((t) => t.id === 'cart')).toMatchObject({ x: left.cart.x, z: left.cart.z, label: 'Cart' });
    expect(ctrl.getLooseThings().find((t) => t.id === 'cart')!.spec).toBeUndefined();
  });
});

describe('traffic in other worlds', () => {
  it('goes by on the same decks, with somebody at the wheel of everything open', () => {
    const modes = new Set<string>();
    for (const m of BUNDLED_MODS.filter((q) => q.tags?.includes('setting'))) {
      const { content } = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, m.id, DEFAULT_MODS, DEFAULT_MODS));
      const [scenario] = settingScenarios(content, m.id);
      if (!scenario) continue;
      const game = Game.create(content, scenario.id, { seed: 5, player: { name: 'Wren', pronouns: 'she', age: 27 } });
      const mode = trafficModeOf(game.world);
      if (mode === 'none' || modes.has(mode)) continue;
      modes.add(mode);
      const ctrl = new WorldController(game);
      ctrl.stepOutside();
      for (let i = 0; i < 40; i++) ctrl.step(0.1, {});
      const me = ctrl.getPlayer();
      const people = ctrl.getNpcsInRoom();
      const movers = ctrl.getStreetMovers();
      for (const c of trafficOf(game.world).cars.filter((q) => Math.hypot(q.x - me.x, q.z - me.z) < 70)) {
        const mover = movers.find((q) => q.id === `car:${c.id}`)!;
        expect(mover.parts.length, mode).toBeGreaterThan(5);
        const ride = trafficDeckOf(game, c);
        if (!ride) expect(mover.model, mode).toMatch(/^cyclist/);
        else if (!ride.deck.low) {
          const driver = people.find((q) => q.id === (c.driverId ?? `carter:${c.id}`) || q.id === `carter:${c.id}`)!;
          expect(driver, `${mode} ${mover.model}`).toBeDefined();
          expect(worldToDeck(ride.at, driver).z, mode).toBeCloseTo(ride.deck.helm.z, 2);
        }
      }
    }
    expect([...modes]).toEqual(expect.arrayContaining(['modern', 'vintage', 'medieval-cart', 'steam-carriage', 'steampunk', 'solarpunk', 'arcane']));
  }, 60_000);
});
