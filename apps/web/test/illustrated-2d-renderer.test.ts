import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, blueprintFor, modsForSetting, settingScenarios } from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { decomposeCutawayLayers } from '../src/components/world/cutaway-sort';
import { framingAt } from '../src/components/world/view-2d';
import { px as projX, py as projY, type Projection2D } from '../src/components/world/prop-paint-2d';
import { turnPoint, unturnPoint, type QuarterTurn } from '../src/lib/world/view-turn';
import { actorBillboardTransform } from '../src/lib/world/actor-billboard-2d';
import { computeOrthoFrustum, cornersOf, orthoCameraPose } from '../src/lib/world/illustrated-2d-renderer';
import { buildRailTrackSlabs, buildTrainCarSpecs, type RailEra } from '../src/lib/world/rail-props';
import { stationMovers } from '../src/lib/world/station-movers';
import { OpenWorld } from '../src/lib/world/open-world';
import { plinthOf } from '../src/lib/world/house-parts';
import { buildNearModularShell } from '../src/lib/world/modular-building';

describe('v0.11 M2 — Orthographic WebGL Illustrated 2D Renderer & Native 2D Actors', () => {
  it('matches WorldStage2D px/py projection within 0.01 px across headings and tilts', () => {
    const cw = 1280;
    const ch = 720;
    const s = 42;
    const target = { x: 18.5, y: 1.2, z: -9.75 };
    const oxT = 612;
    const oyT = 438;
    const headingsDeg = [0, 45, 90, 180, 270];
    const tilts = [0, 0.5, 1];
    const samples = [
      { x: 18.5, y: 1.2, z: -9.75 },
      { x: 24.2, y: 1.2, z: -3.4 },
      { x: 11.8, y: 4.1, z: -15.6 },
      { x: 29.0, y: 2.8, z: -18.2 },
    ];

    for (const tilt of tilts) {
      const { ky, kz } = framingAt(tilt);
      const frustum = computeOrthoFrustum(cw, ch, oxT, oyT, s, ky, kz);
      for (const deg of headingsDeg) {
        const headingRad = (deg * Math.PI) / 180;
        const pose = orthoCameraPose(target, headingRad, ky, kz, 260);
        const cam = new THREE.OrthographicCamera(frustum.left, frustum.right, frustum.top, frustum.bottom, 1, 900);
        cam.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
        cam.lookAt(target.x, target.y, target.z);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();

        const turn: QuarterTurn = (((Math.round(headingRad / (Math.PI / 2)) % 4) + 4) % 4) as QuarterTurn;
        const off = headingRad - turn * (Math.PI / 2);
        const cos = Math.cos(off);
        const sin = Math.sin(off);
        const tTurn = turnPoint(target.x, target.z, turn);
        const proj: Projection2D = {
          s,
          ky,
          kz,
          ox: oxT - tTurn.x * s,
          oy: oyT - tTurn.z * s * kz + target.y * s * ky,
        };

        for (const p of samples) {
          const v = new THREE.Vector3(p.x, p.y, p.z).project(cam);
          const glX = (v.x * 0.5 + 0.5) * cw;
          const glY = (-v.y * 0.5 + 0.5) * ch;

          // Match WorldStage2D's quarter-turn + spin around target
          const pt = turnPoint(p.x, p.z, turn);
          const dx = pt.x - tTurn.x;
          const dz = pt.z - tTurn.z;
          const sx = tTurn.x + dx * cos + dz * sin;
          const sz = tTurn.z + dz * cos - dx * sin;
          const refX = projX(proj, sx);
          const refY = projY(proj, p.y, sz);

          expect(Math.abs(glX - refX), `tilt=${tilt} deg=${deg} x mismatch (${glX} vs ${refX})`).toBeLessThan(0.01);
          expect(Math.abs(glY - refY), `tilt=${tilt} deg=${deg} y mismatch (${glY} vs ${refY})`).toBeLessThan(0.01);
        }
      }
    }
  });

  it('orders rail ballast < sleepers < steel rails by both elevation y and array emit order', () => {
    const eras: RailEra[] = ['industrial', 'steampunk', 'vintage', 'modern', 'solarpunk', 'arcane'];
    for (const era of eras) {
      const slabs = buildRailTrackSlabs(0, 0, era);
      const ballast = slabs[0]!;
      const rails = slabs.filter((p) => p.d < 0.2 && p.w > 100);
      const sleepers = slabs.filter((p) => p !== ballast && !rails.includes(p));
      expect(rails.length).toBe(2);
      expect(sleepers.length).toBeGreaterThan(20);
      for (const sl of sleepers) {
        expect(ballast.y).toBeLessThan(sl.y);
        for (const r of rails) {
          expect(sl.y).toBeLessThan(r.y);
        }
      }
      const lastSleeperIdx = Math.max(...sleepers.map((sl) => slabs.indexOf(sl)));
      const firstRailIdx = Math.min(...rails.map((r) => slabs.indexOf(r)));
      expect(firstRailIdx).toBeGreaterThan(lastSleeperIdx);
    }
  });

  it('emits articulated per-car train movers with recessed underframes, flush exterior side bands, and terrain-referenced steam', () => {
    const eras: RailEra[] = ['industrial', 'steampunk', 'vintage', 'modern', 'solarpunk', 'arcane'];
    for (const era of eras) {
      const cars = buildTrainCarSpecs(era);
      expect(cars.length).toBeGreaterThanOrEqual(era === 'industrial' || era === 'steampunk' ? 4 : 3);
      for (const car of cars) {
        // Underframe recessed strictly inside wheels (wheel Z = ±0.88, wheel D = 0.12 -> inner face = 0.82)
        const frames = car.parts.filter((p) => p.s === 'box' && p.y >= 0.3 && p.y <= 0.7 && p.h <= 0.3);
        for (const fr of frames) {
          expect(fr.d, `${era}:${car.carId} frame depth must clear wheels`).toBeLessThanOrEqual(1.64);
        }
        // Decorative window/stripe bands emitted as twin flush exterior side strips (never cutting through the body)
        const strips = car.parts.filter((p) => p.s === 'box' && Math.abs(p.z) > 0.9 && p.d <= 0.05);
        if (car.carId !== 'loco' && car.carId !== 'tender') {
          expect(strips.length, `${era}:${car.carId} should emit flush exterior side bands`).toBeGreaterThanOrEqual(2);
        }
      }
    }

    // Verify stationMovers emits per-car movers without mutating game.rng
    const mods = modsForSetting(BUNDLED_MODS, 'ironbridge', DEFAULT_MODS, DEFAULT_MODS);
    const { content } = loadMods(BUNDLED_MODS, mods);
    const sc = settingScenarios(content, 'ironbridge')[0]!;
    const game = Game.create(content, sc.id, { seed: 7, player: { name: 'Wren', pronouns: 'she', age: 27 } });
    const before = structuredClone(game.world);
    const ow = new OpenWorld(game.world);
    ow.refresh();
    ow.chunk(0, 0);
    ow.chunk(1, 0);
    const rcChunk = [...ow.built()].find((c) => !!c.railCorridor);
    expect(rcChunk).toBeDefined();
    const rc = rcChunk!.railCorridor!;
    const movers = stationMovers(game.world, ow, rc.depotX, rc.z, 19);
    const carMovers = movers.filter((m) => m.id.startsWith(`train:${rcChunk!.key}:`));
    expect(carMovers.length).toBeGreaterThanOrEqual(3);
    const xs0 = carMovers.map((m) => m.x);
    const moversLater = stationMovers(game.world, ow, rc.depotX, rc.z, 25);
    const xs1 = moversLater.filter((m) => m.id.startsWith(`train:${rcChunk!.key}:`)).map((m) => m.x);
    expect(xs1).not.toEqual(xs0);
    const steam = movers.find((m) => m.id.startsWith(`train-steam:${rcChunk!.key}:`));
    if (steam) {
      const groundY = ow.groundAt(steam.x, rc.z);
      expect(steam.y).toBeGreaterThanOrEqual(groundY + 3.5);
    }
    expect(game.world).toEqual(before);
    expect(Game.replay(content, game.log).world).toEqual(game.world);
  });

  it('respects sloped houseFall plinth height and insets E/W exterior wall AABBs in cutaway-sort', () => {
    const bp = blueprintFor({ id: 'sloped-home', kit: 'modern', placeKind: 'home', w: 9, d: 7, storeys: 1 });
    const parts = buildNearModularShell(bp);
    const fall = 1.1;
    const expectedBase = plinthOf(fall);
    const wallParts = parts.filter((p) => p.houseLayer?.role === 'wall' && p.houseLayer.ext);
    const decomp = decomposeCutawayLayers(
      { x: 0, y: 0, z: 0, w: bp.footprint.w, d: bp.footprint.d, houseFall: fall, blueprint: bp },
      { behind: wallParts, front: [], level: 0 },
      0,
    );
    const west = decomp.wallGroups.find((g) => g.side === 'w');
    const east = decomp.wallGroups.find((g) => g.side === 'e');
    expect(west).toBeDefined();
    expect(east).toBeDefined();
    expect(west!.solid.y).toBeGreaterThanOrEqual(expectedBase - 0.01);
    expect(west!.solid.z - west!.solid.d / 2).toBeGreaterThan(-bp.footprint.d / 2 + 0.02);
    expect(east!.solid.z + east!.solid.d / 2).toBeLessThan(bp.footprint.d / 2 - 0.02);
  });

  it('keeps native 2D actor billboards strictly upright across all camera tilts and headings', () => {
    for (const tilt of [0, 0.5, 1]) {
      const { ky } = framingAt(tilt);
      for (const deg of [0, 45, 90, 180, 270]) {
        const headingRad = (deg * Math.PI) / 180;
        const tf = actorBillboardTransform({
          x: 12,
          y: 0.3,
          z: -8,
          headingRad,
          bwPx: 120,
          bhPx: 160,
          oxPx: 60,
          oyPx: 140,
          s: 40,
          ky,
        });
        expect(tf.rotX).toBe(0);
        expect(tf.rotZ).toBe(0);
        expect(tf.rotY).toBeCloseTo(-headingRad, 6);
        expect(tf.widthM).toBeCloseTo(3.0, 5);
        expect(tf.heightM).toBeCloseTo(160 / (40 * ky), 5);
        // Unturn sanity check remains exact for arbitrary anchors
        expect(unturnPoint(turnPoint(12, -8, 1).x, turnPoint(12, -8, 1).z, 1)).toEqual({ x: 12, z: -8 });
      }
    }
  });

  it('looks at all of the room one is in, up to its corners', () => {
    const at = cornersOf({ minX: 0, maxX: 6, minZ: 10, maxZ: 14 });
    expect(at).toHaveLength(4);
    expect(Math.min(...at.map((p) => p.x))).toBeCloseTo(0.3);
    expect(Math.max(...at.map((p) => p.z))).toBeCloseTo(13.7);
  });
});
