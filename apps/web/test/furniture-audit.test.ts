import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BUILDING_STYLE_PACKS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  blueprintFor,
  cancelHomeLive,
  cancelLiveInteraction,
  liveInteractionOf,
  startGroomingLive,
  type BuildingVisualKit,
} from '@lifesim/bundled';
import { Game, loadMods } from '@lifesim/engine';
import { buildProp, type PropColors, type PropKind } from '../src/lib/world/prop-parts';
import { eraPropOverride } from '../src/lib/world/era-props';
import { WorldController } from '../src/lib/world/world-controller';
import { actPerch, perchFor, SEAT_SURFACE } from '../src/lib/world/perches';
import { actPlaceFor } from '../src/lib/world/player-act';
import { bathSoakJoints, bedLieJoints } from '../src/lib/world/fallen-pose';
import { LiveStation3DProps } from '../src/lib/world/live-station-raycast';
import { buildModularInterior } from '../src/lib/world/modular-building';
import type { PlacedProp } from '../src/lib/world/scene-plan';

const prop = (kind: PropKind, x: number, z: number, w: number, d: number, h: number, turns = 0): PlacedProp => ({
  id: `${kind}-${x}-${z}`,
  kind,
  x,
  y: 0,
  z,
  w,
  d,
  h,
  turns,
  parts: [],
  solid: true,
});

describe('comprehensive furniture animation & position audit', () => {
  it('matches SEAT_SURFACE heights to real built prop geometry within ±0.03m', () => {
    // Check actual top surface of seat cushion / mattress / bowl rim / tray / belt / mat
    const cases: { kind: PropKind; w: number; d: number; expected: number; match: (y0: number, y1: number, cx: number, cz: number) => boolean }[] = [
      { kind: 'chair', w: 0.5, d: 0.5, expected: SEAT_SURFACE.chair!, match: (_y0, y1, _x, z) => Math.abs(z) < 0.05 && y1 > 0.44 && y1 < 0.52 },
      { kind: 'stool', w: 0.4, d: 0.4, expected: SEAT_SURFACE.stool!, match: (_y0, y1) => y1 > 0.65 && y1 < 0.74 },
      { kind: 'sofa', w: 2.2, d: 0.9, expected: SEAT_SURFACE.sofa!, match: (_y0, y1, _x, z) => z > 0.02 && y1 > 0.43 && y1 < 0.51 },
      { kind: 'armchair', w: 0.9, d: 0.9, expected: SEAT_SURFACE.armchair!, match: (_y0, y1, _x, z) => z > 0.02 && y1 > 0.43 && y1 < 0.51 },
      { kind: 'bench', w: 1.6, d: 0.5, expected: SEAT_SURFACE.bench!, match: (_y0, y1, _x, z) => Math.abs(z) < 0.1 && y1 > 0.42 && y1 < 0.5 },
      { kind: 'bed', w: 1.6, d: 2.0, expected: SEAT_SURFACE.bed!, match: (_y0, y1, _x, z) => Math.abs(z) < 0.2 && y1 > 0.45 && y1 < 0.55 },
      { kind: 'toilet', w: 0.45, d: 0.68, expected: SEAT_SURFACE.toilet!, match: (_y0, y1, _x, z) => z > 0 && y1 > 0.37 && y1 < 0.45 },
      { kind: 'shower', w: 1.0, d: 1.0, expected: SEAT_SURFACE.shower!, match: (y0, y1) => y0 === 0 && y1 > 0.07 && y1 < 0.14 },
      { kind: 'treadmill', w: 0.85, d: 1.9, expected: SEAT_SURFACE.treadmill!, match: (_y0, y1) => y1 > 0.15 && y1 < 0.2 },
      { kind: 'mat', w: 0.7, d: 1.8, expected: SEAT_SURFACE.mat!, match: (_y0, y1) => y1 > 0.02 && y1 < 0.05 },
    ];
    for (const c of cases) {
      const parts = buildProp(c.kind, c.w, c.d);
      const hits = parts.filter((p) => c.match(p.y, p.y + p.h, p.x, p.z));
      expect(hits.length, `${c.kind} seat part missing`).toBeGreaterThan(0);
      const top = Math.max(...hits.map((p) => p.y + p.h));
      expect(Math.abs(top - c.expected), `${c.kind}: built top ${top} vs SEAT_SURFACE ${c.expected}`).toBeLessThanOrEqual(0.03);
    }
  });

  it('builds bathtub as a hollow basin with recessed translucent water instead of an opaque solid box', () => {
    const parts = buildProp('bath', 1.7, 0.8);
    // No opaque box fills the interior cavity above the 0.08m floor
    const solidFill = parts.find((p) => !p.glass && p.w > 1.2 && p.d > 0.5 && p.y + p.h > 0.2 && p.y < 0.3);
    expect(solidFill).toBeUndefined();
    const water = parts.find((p) => p.glass && p.w > 1.2 && p.d > 0.4);
    expect(water).toBeDefined();
    expect(water!.y).toBeGreaterThan(0.3);
    expect(water!.y).toBeLessThan(0.5);
  });

  it('auto-faces dining chairs toward long-table and island props', () => {
    const longTable = prop('long-table', 0, 0, 2.4, 1.0, 0.75);
    const chair = prop('chair', 0, 0.9, 0.5, 0.5, 0.9, 0); // facing away initially (+Z)
    const p = actPerch(actPlaceFor('seat-idle'), { x: 0, z: 0.9 }, [longTable, chair], [], (x, z) => ({ x, z }), false, {
      target: { x: 0, z: 0.9 },
    });
    // Should rotate toward long-table at (0, 0) -> yaw ≈ π (facing -Z)
    expect(Math.cos(p.yaw)).toBeLessThan(-0.9);
  });

  it('perches toilet-seat directly on the toilet and mirror-vanity in front of the vanity', () => {
    const toilet = prop('toilet', 2, 0, 0.45, 0.68, 0.78);
    const sink = prop('sink', 0, 0, 0.8, 0.6, 0.91);
    const vanity = prop('vanity', -2, 0, 0.9, 0.55, 0.83);
    const tp = actPerch(actPlaceFor('toilet-seat'), { x: 0, z: 0 }, [sink, toilet], [], (x, z) => ({ x, z }));
    expect(tp.posture).toBe('sit');
    expect(Math.abs(tp.x - 2)).toBeLessThan(0.15);
    expect(tp.on?.surface).toBe(SEAT_SURFACE.toilet);

    const vp = actPerch(actPlaceFor('mirror-vanity'), { x: -2, z: 0.6 }, [sink, vanity], [], (x, z) => ({ x, z }));
    expect(vp.posture).toBe('stand');
    expect(Math.abs(vp.x - -2)).toBeLessThan(0.2);
  });

  it('attaches exact surface metadata on NPC perchFor results and centers beds for pillows', () => {
    const stool = prop('stool', 1, 1, 0.4, 0.4, 0.7);
    const bed = prop('bed', 0, 0, 1.6, 2.0, 0.6);
    const npcStool = perchFor(
      { id: 's', label: 'Stool', x: 1, z: 1, posture: 'sit', tags: ['sit'] } as never,
      { x: 1, z: 1 },
      [stool],
      [],
      (x, z) => ({
        x,
        z,
      }),
    );
    expect(npcStool.on?.surface).toBe(SEAT_SURFACE.stool);
    const npcBed = perchFor({ id: 'b', label: 'Bed', x: 0, z: 0, posture: 'lie', tags: ['bed'] } as never, { x: 0, z: 0 }, [bed], [], (x, z) => ({
      x,
      z,
    }));
    expect(npcBed.on?.surface).toBe(SEAT_SURFACE.bed);
    expect(Math.abs(npcBed.z)).toBeLessThan(0.05);
  });

  it('keeps bedLieJoints and bathSoakJoints finite, elevated, and bounded inside furniture dimensions', () => {
    for (const mode of ['lying', 'lying-reclined', 'sleeping', 'stretching'] as const) {
      const j = bedLieJoints(mode);
      for (const [k, v] of Object.entries(j)) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), `${mode}.${k}`).toBe(true);
        expect(v.y, `${mode}.${k} below mattress`).toBeGreaterThanOrEqual(0.05);
        expect(Math.abs(v.z), `${mode}.${k} outside bed length`).toBeLessThanOrEqual(0.95);
      }
    }
    const bath = bathSoakJoints();
    for (const [k, v] of Object.entries(bath)) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z), `bath.${k}`).toBe(true);
      expect(v.y, `bath.${k} below tub floor`).toBeGreaterThanOrEqual(0.08);
      expect(Math.abs(v.z), `bath.${k} outside tub length`).toBeLessThanOrEqual(0.7);
    }
  });

  it('exposes toilet in modular bathroom workProps and spawns zero pedestal or mirror for toilet grooming', () => {
    const kit = Object.keys(BUILDING_STYLE_PACKS)[0] as BuildingVisualKit;
    const bp = blueprintFor({ id: 'audit-bath-house', category: 'home', placeKind: 'home', kit, w: 10.5, d: 7.5, storeys: 2 });
    const interior = buildModularInterior(bp, 0, 0, 0);
    expect(interior.workProps.some((p) => p.kind === 'toilet')).toBe(true);

    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const scenario = content.scenarios.all()[0]!;
    const game = Game.create(content, scenario.id, { seed: 777, player: { name: 'Casey', pronouns: 'they', age: 26 } });
    const pid = game.player.id;
    const scene = new THREE.Scene();
    const liveProps = new LiveStation3DProps();
    startGroomingLive(game, pid, { activity: 'toilet', seatKind: 'toilet' });
    const live = liveInteractionOf(game.world, pid)!;
    liveProps.sync(scene, game, live, { x: 0, y: 0, z: 0, yawRad: 0 }, { perch: null });
    expect(liveProps.group.children.length).toBe(0);
    liveProps.sync(
      scene,
      game,
      live,
      { x: 0, y: 0, z: 0, yawRad: 0 },
      {
        perch: {
          x: 0,
          z: 0,
          yaw: 0,
          posture: 'sit',
          on: { kind: 'toilet', surface: 0.41, reach: { x: 0, z: 0 }, foot: { x: 0, z: 0, w: 0.45, d: 0.68 }, turns: 0, yaw: (0 * Math.PI) / 2 },
        },
      },
    );
    expect(liveProps.group.children.length).toBe(0);
    liveProps.dispose(scene);
    cancelHomeLive(game, pid);
    cancelLiveInteraction(game, pid);
  });

  it('builds hollow 4-wall era bathtubs with recessed translucent water for medieval, industrial, and arcane eras', () => {
    const colors: PropColors = { wood: '#7a5433', woodDark: '#5c4028', fabric: '#8b7355', accent: '#3b82f6', trim: '#5c4028' };
    for (const era of ['medieval', 'industrial', 'arcane'] as const) {
      const parts = eraPropOverride('bath', 1.6, 0.78, colors, era);
      expect(parts, `${era} bath override missing`).not.toBeNull();
      const solidFill = parts!.find((p) => !p.glass && p.w > 1.2 && p.d > 0.5 && p.y + p.h > 0.2 && p.y < 0.3);
      expect(solidFill, `${era} bath still has opaque solid fill`).toBeUndefined();
      const water = parts!.find((p) => p.glass && p.w > 1.2 && p.d > 0.4);
      expect(water, `${era} bath missing translucent water`).toBeDefined();
      expect(water!.y).toBeGreaterThan(0.3);
      expect(water!.y).toBeLessThan(0.5);
    }
    const medievalParts = buildProp('bath', 1.6, 0.78, { ...colors, kit: 'medieval' });
    expect(medievalParts.find((p) => !p.glass && p.w > 1.2 && p.d > 0.5 && p.y + p.h > 0.2 && p.y < 0.3)).toBeUndefined();
    const medWater = medievalParts.find((p) => p.glass && p.w > 1.2 && p.d > 0.4);
    expect(medWater).toBeDefined();
    expect(medWater!.y).toBeGreaterThan(0.3);
    expect(medWater!.y).toBeLessThan(0.5);
  });

  it('keeps open-world player inside the bathroom room when cancelling a live station act', () => {
    const { content } = loadMods(
      BUNDLED_MODS,
      DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
    );
    const scenario = content.scenarios.all()[0]!;
    const game = Game.create(content, scenario.id, { seed: 112, player: { name: 'Casey', pronouns: 'they', age: 26 } });
    const ctrl = new WorldController(game);
    const homeId = game.player.homeId!;
    expect(ctrl.walkIntoBuildingRoom(homeId, 'bathroom')).toBe(true);
    const p0 = ctrl.getPlayer();
    const startRoom = ctrl.getOpenWorld().buildingAt(p0.x, p0.z, p0.y);
    expect(startRoom?.room.roomId).toBe('bathroom');
    const startY = p0.y;

    const assertStillInBathroom = (stepLabel: string) => {
      const p = ctrl.getPlayer();
      const rm = ctrl.getOpenWorld().buildingAt(p.x, p.z, p.y);
      expect(rm?.room.roomId, `${stepLabel}: room`).toBe('bathroom');
      expect(p.y, `${stepLabel}: elevation`).toBe(startY);
    };

    ctrl.setAct(actPlaceFor('shower-booth'));
    for (let i = 0; i < 60; i++) ctrl.step(0.05, {});
    assertStillInBathroom('shower-active');
    ctrl.setAct(null);
    assertStillInBathroom('shower-cancel');

    ctrl.setAct(actPlaceFor('toilet-seat'));
    for (let i = 0; i < 60; i++) ctrl.step(0.05, {});
    assertStillInBathroom('toilet-active');
    ctrl.setAct(null);
    assertStillInBathroom('toilet-cancel');

    ctrl.setAct(actPlaceFor('mirror-vanity'));
    for (let i = 0; i < 60; i++) ctrl.step(0.05, {});
    assertStillInBathroom('mirror-active');
  });
});
