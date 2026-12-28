import { afterEach, describe, expect, it, vi } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, worldPositionOf } from '@lifesim/bundled';
import { companyHere, sharedRoomId, shareWhereabouts } from '../src/lib/world/company';
import { onDeckToWorld } from '../src/lib/world/decks';
import { interactablesNear } from '../src/lib/world/interactables';
import { worldMultiplayer, type RemotePeerState } from '../src/lib/world/multiplayer-client';
import { RIDES } from '../src/lib/world/vehicles';
import { recordWorldPosition, WorldController } from '../src/lib/world/world-controller';

vi.mock('../src/lib/session.svelte', () => ({ session: { game: null } }));

const town = loadMods(BUNDLED_MODS, modsForSetting(BUNDLED_MODS, 'town', DEFAULT_MODS, DEFAULT_MODS)).content;
const SEA = { x: 112, z: 225 };
let now = 1000;

/** Two in the same town: us, and Robin with a cabin boat. */
function together() {
  const game = Game.create(town, 'town.cottage', { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const ctrl = new WorldController(game);
  ctrl.stepOutside();
  now += 20_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(worldMultiplayer, 'sendTransform').mockImplementation(() => {});
  worldMultiplayer.connected = true;
  worldMultiplayer.selfId = 'me';
  const robin = {
    id: 'robin',
    name: 'Robin',
    roomId: sharedRoomId(ctrl),
    ...SEA,
    yawRad: 0,
    posture: 'stand',
    locomotion: 'idle',
    wearMode: 'clothed',
    ride: { mode: 'launch', ...SEA, yaw: 0.4 },
    aboard: { of: '', x: 0, z: -1.7, yaw: 0 },
  } as unknown as RemotePeerState;
  worldMultiplayer.peers.set('robin', robin);
  const frames = (n: number, each?: () => void) => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      each?.();
      ctrl.step(1 / 60, {});
      shareWhereabouts(ctrl);
      companyHere(ctrl);
    }
  };
  return { game, ctrl, robin, frames };
}
/** Beside the boat, and then on it. */
function guestOn(at: ReturnType<typeof together>) {
  const { ctrl, game, frames } = at;
  frames(1);
  const by = onDeckToWorld({ ...SEA, yawRad: 0.4 }, { x: 2.2, z: -1 });
  ctrl.goTo(by.x, by.z);
  const offer = interactablesNear(game, ctrl).find((i) => i.id === 'deck:join:robin');
  expect(offer).toMatchObject({ verb: 'Go aboard', target: 'robin' });
  expect(ctrl.joinRide('robin')).toBe(true);
}
afterEach(() => {
  worldMultiplayer.connected = false;
  worldMultiplayer.selfId = null;
  worldMultiplayer.peers.clear();
  vi.restoreAllMocks();
});

describe('riding together', () => {
  it('shows what someone else rides, with them on it', () => {
    const { ctrl, robin, frames } = together();
    frames(2);
    expect(ctrl.getStreetMovers().find((m) => m.id === 'ride:robin')).toMatchObject({ x: SEA.x, z: SEA.z, deck: RIDES.launch!.deck });
    const [seen] = companyHere(ctrl);
    const at = onDeckToWorld({ ...SEA, yawRad: 0.4 }, { x: 0, z: -1.7 });
    expect(seen!.x).toBeCloseTo(at.x);
    expect(seen!.z).toBeCloseTo(at.z);
    expect(seen!.y).toBeCloseTo(RIDES.launch!.deck!.y);
    // On a bike they sit where the bike is; in a car nobody sees them.
    Object.assign(robin, { ride: { mode: 'bike', ...SEA, yaw: 0 }, aboard: undefined });
    frames(1);
    expect(companyHere(ctrl)[0]!.rides?.spec.mode).toBe('bike');
    robin.ride = { mode: 'car', ...SEA, yaw: 0 };
    frames(1);
    // Behind the wheel, where there are windows to see them through.
    const [driver] = companyHere(ctrl);
    expect(driver).toMatchObject({ id: 'robin', rides: { spec: { mode: 'car' } } });
    expect(ctrl.getStreetMovers().some((m) => m.model === 'ride:car')).toBe(true);
  });

  it('keeps everyone steady on the boards while it sails', () => {
    const at = together();
    const { ctrl, robin, frames } = at;
    guestOn(at);
    const stood = { ...ctrl.getDeck()!.aboard };
    const from = { ...ctrl.getPlayer() };
    const since = now;
    let steps = 0;
    frames(120, () => {
      // Word comes only every third frame.
      if (Math.round(now / (1000 / 60)) % 3 === 0) robin.ride = { ...robin.ride!, x: SEA.x + ((now - since) / 1000) * 6 };
      const [seen] = companyHere(ctrl);
      steps += seen!.distanceDeltaM ?? 0;
      expect(seen!.rides?.at).toMatchObject({ x: 0, z: -1.7 });
    });
    expect(steps).toBeLessThan(0.01);
    expect(ctrl.getPlayer().x - from.x).toBeGreaterThan(9);
    expect(ctrl.getDeck()!.aboard).toMatchObject({ x: stood.x, z: stood.z });
    expect(ctrl.getPlayer().speedMps).toBe(0);
  });

  it('tells the others whose deck we are on, and that the boat is not ours', () => {
    const at = together();
    guestOn(at);
    at.frames(1);
    const sent = vi.mocked(worldMultiplayer.sendTransform).mock.lastCall![0];
    expect(sent.ride).toBeUndefined();
    expect(sent.aboard).toMatchObject({ of: 'robin' });
    // No wheel to take, and nothing kept of the boat in our own life.
    Object.assign(at.ctrl.getDeck()!.aboard, RIDES.launch!.deck!.helm);
    at.frames(1);
    expect(interactablesNear(at.game, at.ctrl).some((i) => i.id === 'deck:helm')).toBe(false);
    at.ctrl.takeHelm();
    expect(at.ctrl.getHelm()).toBeNull();
    recordWorldPosition(at.game);
    const saved = worldPositionOf(at.game.world)!;
    expect(saved.ride).toBeUndefined();
    expect(saved.aboard).toBeUndefined();
    expect(Math.hypot(saved.x - at.ctrl.getPlayer().x, saved.z - at.ctrl.getPlayer().z)).toBeLessThan(0.1);
  });

  it('keeps guests aboard while the street changes its name', () => {
    const at = together();
    guestOn(at);
    const { roomId } = at.robin;
    at.robin.roomId = 'street:another';
    at.frames(20);
    expect(at.ctrl.getDeck()).not.toBeNull();
    at.robin.roomId = roomId;
    at.frames(200);
    expect(at.ctrl.getDeck()).not.toBeNull();
  });

  it('waits a moment for whoever drops out, and then lets their guests go', () => {
    const at = together();
    guestOn(at);
    worldMultiplayer.peers.clear();
    at.frames(60);
    expect(at.ctrl.getDeck()).not.toBeNull();
    at.frames(180);
    expect(at.ctrl.getRide()).toBeNull();
    expect(at.ctrl.takeNotice()).toMatch(/no longer there/);
  });
});
