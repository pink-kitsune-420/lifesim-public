import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting, onRoad } from '@lifesim/bundled';
import { atmosphereAudio } from '../src/lib/world/atmosphere-audio';
import { carDeck } from '../src/lib/world/car-parts';
import { CraftMesh } from '../src/lib/world/craft-3d';
import { lookedInto, sideInTheWay } from '../src/lib/world/decks';
import { busDeck } from '../src/lib/world/land-decks';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { Forerunners } from '../src/lib/world/shaders-ready';
import { bump, touching } from '../src/lib/world/shove';
import { rideLookKey, rideSpecFromLook } from '../src/lib/world/street-things';
import { buildTransitStopsForMapChunk, transitVehiclesForStops, type TransitStop } from '../src/lib/world/transit-lines';
import { RIDES } from '../src/lib/world/vehicles';
import { WorldController } from '../src/lib/world/world-controller';

function bootSetting(setting: string) {
  const mods = modsForSetting(BUNDLED_MODS, setting, DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === setting)!;
  return Game.create(content, sc.id, { seed: 7, player: { name: 'Wren', pronouns: 'she', age: 26 } });
}

describe('Phase 3 vehicle leftovers', () => {
  it('places bus steering wheel on the left (+X) and passenger door on the right/curb (-X) for right-hand traffic', () => {
    const bus = busDeck('#2563eb', '#f8fafc');
    expect(bus.helm.x).toBeGreaterThan(0);
    // Passenger door side (-X) should match the curb side of onRoad shelters.
    const zRoad = { axis: 'z' as const, line: 100 };
    const busPt = onRoad(zRoad, 50, 2);
    const shelterPt = onRoad(zRoad, 50, 6);
    expect(shelterPt.x - busPt.x).toBeLessThan(0);
    // Right cabin wall (-X) must have a split door gap where passengers enter, while left wall (+X) stays continuous.
    const rightSide = bus.cabin!.sides.find((s) => s.nx === -1)!;
    const leftSide = bus.cabin!.sides.find((s) => s.nx === 1)!;
    const coversDoor = (p: { z: number; d: number; y: number; h: number }) =>
      p.y < 1.2 && p.y + p.h > 0.7 && p.z - p.d / 2 <= 3.0 && p.z + p.d / 2 >= 3.0;
    expect(rightSide.parts.some(coversDoor)).toBe(false);
    expect(leftSide.parts.some(coversDoor)).toBe(true);
  });

  it('opens the 3D car roof and rear wall from behind/above via lookedInto and CraftMesh', () => {
    const deck = carDeck({ body: 'saloon', w: 1.8, d: 4, paint: '#4f7ea8' });
    expect(lookedInto({ spec: { deck }, aboard: null })).toBe(true);
    const mats = createWorldMaterials({ cel: false, ink: '#222222' });
    const craft = new CraftMesh(deck, mats);
    craft.place({ x: 0, y: 0, z: 0, yawRad: 0 }, 0, 0, 0, 0);
    expect(craft.look({ x: 0, z: -6 })).toBe(true);
    const roofGroup = craft.group.children[1] as THREE.Group;
    expect(roofGroup.visible).toBe(false);
    // Rear cabin wall (nz === -1) is facing the eye at z = -6.
    const rearSide = deck.cabin!.sides.find((s) => s.nz === -1)!;
    expect(sideInTheWay(rearSide, 0, { x: 0, z: -1 })).toBe(true);
    craft.dispose();
    mats.dispose();
  });

  it('respects sound toggle for vehicle bump audio and returns closing speed from bump()', () => {
    const a = { id: 'a', x: 0, z: 0, yaw: 0, w: 1.8, d: 4, mass: 1200, vx: 0, vz: 6, spin: 0, rolls: 2 };
    const b = { id: 'b', x: 0, z: 3.9, yaw: 0, w: 1.8, d: 4, mass: 1200, vx: 0, vz: 0, spin: 0, rolls: 2 };
    const hit = touching(a, b);
    expect(hit).not.toBeNull();
    expect(bump(a, b, hit!)).toBeGreaterThan(5);

    const wasEnabled = atmosphereAudio.isEnabled;
    atmosphereAudio.setEnabled(false);
    expect(atmosphereAudio.playVehicleBump(0.8)).toBe(false);
    atmosphereAudio.setEnabled(wasEnabled);
  });

  it('syncs custom peer vehicle paint, wear, body, and mods via rideSpecFromLook', () => {
    const redWorn = rideSpecFromLook('car', {
      kind: 'car',
      body: 'saloon',
      paint: '#dc2626',
      wear: 2,
      mods: ['cargo-rack'],
    });
    const blueClean = rideSpecFromLook('car', {
      kind: 'car',
      body: 'hatch',
      paint: '#1d4ed8',
      wear: 0,
    });
    expect(redWorn).not.toBeNull();
    expect(blueClean).not.toBeNull();
    expect(redWorn!.deck).not.toBe(RIDES.car!.deck);
    expect(redWorn!.deck).not.toBe(blueClean!.deck);
    expect(rideLookKey('car', { body: 'saloon', paint: '#dc2626', wear: 2 })).not.toBe(
      rideLookKey('car', { body: 'hatch', paint: '#1d4ed8', wear: 0 }),
    );
  });

  it('pauses a transit stop clock via secondsFor and halts the omnibus cleanly before a standing player', () => {
    const stop: TransitStop = {
      id: 'transit-stop:0:0',
      mode: 'stagecoach',
      label: 'Market Coach Post',
      route: 'Line 1',
      district: 'market',
      x: 94,
      z: 50,
      yaw: Math.PI / 2,
      roadX: 98,
      roadZ: 50,
      roadAxis: 'z',
      roadLine: 100,
      roadFrom: 0,
      roadTo: 120,
      stopS: 60,
      laneOff: 2,
      roadYaw: 0,
      fare: 2,
    };
    const v0 = transitVehiclesForStops(
      [stop],
      0,
      () => 0,
      () => 12,
    )[0]!;
    const vSame = transitVehiclesForStops(
      [stop],
      99,
      () => 0,
      () => 12,
    )[0]!;
    expect(vSame.z).toBeCloseTo(v0.z, 5);

    const game = bootSetting('aldermere');
    const ctrl = new WorldController(game);
    ctrl.stepOutside();
    const stops = ctrl.getTransitStops(400);
    expect(stops.length).toBeGreaterThan(0);
    // Advance once to populate transit clocks and find a moving omnibus.
    ctrl.step(0.05, {});
    const vStart = ctrl.getTransitVehicles().find((v) => v.mode === 'stagecoach') ?? ctrl.getTransitVehicles()[0]!;
    expect(vStart).toBeTruthy();
    const before = { x: vStart.x, z: vStart.z };
    // Place the player right in front of the omnibus path (beyond its horses/front).
    const aheadX = vStart.x + Math.sin(vStart.yawRad) * (vStart.d / 2 + 2.5);
    const aheadZ = vStart.z + Math.cos(vStart.yawRad) * (vStart.d / 2 + 2.5);
    const playerObj = (ctrl as unknown as { player: { x: number; z: number } }).player;
    playerObj.x = aheadX;
    playerObj.z = aheadZ;
    for (let i = 0; i < 6; i++) ctrl.step(0.05, {});
    const vBlocked = ctrl.getTransitVehicles().find((v) => v.id === vStart.id)!;
    expect(Math.hypot(vBlocked.x - before.x, vBlocked.z - before.z)).toBeLessThan(0.05);
    expect(buildTransitStopsForMapChunk).toBeTypeOf('function');
  });

  it('pre-warms vehicle, glass, double-sided leaf, smoke, and ink shaders via Forerunners.warmWorld', () => {
    const mats = createWorldMaterials({ cel: true, ink: '#18181b' });
    const runners = new Forerunners();
    runners.warmWorld(mats);
    const warmGrp = runners.group.getObjectByName('forerunners-world');
    expect(warmGrp).toBeTruthy();
    expect(warmGrp!.children.length).toBeGreaterThanOrEqual(8);
    runners.dispose();
    mats.dispose();
  });
});
