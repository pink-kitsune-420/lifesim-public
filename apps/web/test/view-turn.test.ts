import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { framingAt, VIEWS_2D } from '../src/components/world/view-2d';
import { turnBody, turnBounds, turnBox, turnChunk, turnPlan, turnPoint, unturnPoint, type QuarterTurn } from '../src/lib/world/view-turn';
import { turnParts } from '../src/lib/world/prop-parts';
import { computeWalkMoveVector } from '../src/lib/world/walk-input';
import { WorldController } from '../src/lib/world/world-controller';

const TURNS: QuarterTurn[] = [0, 1, 2, 3];

describe('turning the drawn view', () => {
  it('goes there and back, and turns places, directions and shapes the same way', () => {
    for (const t of TURNS) {
      const there = turnPoint(3, -2, t);
      const back = unturnPoint(there.x, there.z, t);
      expect([back.x, back.z]).toEqual([3, -2]);
      // Someone facing the way they stand from the middle still does.
      const who = turnBody({ x: Math.sin(0.4), z: Math.cos(0.4), yawRad: 0.4 }, t);
      expect(Math.sin(who.yawRad)).toBeCloseTo(who.x);
      expect(Math.cos(who.yawRad)).toBeCloseTo(who.z);
      const [part] = turnParts([{ s: 'box', x: 3, y: 0, z: -2, w: 1, h: 1, d: 2, c: '#ffffff' }], t);
      const box = turnBox({ x: 3, z: -2, w: 1, d: 2 }, t);
      expect([part!.x, part!.z, part!.w, part!.d]).toEqual([box.x, box.z, box.w, box.d]);
      const b = turnBounds({ minX: 2.5, maxX: 3.5, minZ: -3, maxZ: -1 }, t);
      expect([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, b.maxX - b.minX, b.maxZ - b.minZ]).toEqual([box.x, box.z, box.w, box.d]);
    }
  });

  it('walks right on the screen when you press right, from every side', () => {
    for (const t of TURNS) {
      const move = computeWalkMoveVector({ right: true }, null, (-t * Math.PI) / 2);
      const seen = turnPoint(move.moveX, move.moveZ, t);
      expect(seen.x).toBeCloseTo(1);
      expect(seen.z).toBeCloseTo(0);
    }
  });

  it('keeps a furnished room and the street whole', () => {
    const { content } = loadMods(BUNDLED_MODS, DEFAULT_MODS);
    const game = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 25 } });
    game.advance(60);
    const ctrl = new WorldController(game);
    ctrl.goInside();
    ctrl.syncFromGame(true);
    const zone = ctrl.getZone();
    for (const t of TURNS) {
      const plan = turnPlan(zone.plan!, t);
      expect(turnPlan(zone.plan!, t)).toBe(plan);
      const b = turnBounds(zone.bounds, t);
      expect(plan.props).toHaveLength(zone.plan!.props.length);
      for (const p of plan.props) {
        expect(p.x > b.minX - 0.3 && p.x < b.maxX + 0.3 && p.z > b.minZ - 0.3 && p.z < b.maxZ + 0.3, `${p.id} ${t}`).toBe(true);
        // What hangs on a wall is still at that wall.
        const gap = { back: p.z - b.minZ, front: b.maxZ - p.z, left: p.x - b.minX, right: b.maxX - p.x };
        if (p.wall) expect(Math.abs(gap[p.wall]), `${p.id} ${p.wall} ${t}`).toBeLessThan(0.4);
      }
    }
    const [chunk] = ctrl.getOpenWorld().near(0, 0, 30);
    expect(turnChunk(chunk!, 1).objects).toHaveLength(chunk!.objects.length);
    expect(turnChunk(turnChunk(chunk!, 1), 3).objects.map((o) => [o.x, o.z, o.w, o.d])).toEqual(chunk!.objects.map((o) => [o.x, o.z, o.w, o.d]));
  });
});

describe('tilting the drawn view', () => {
  it('runs smoothly from the street to looking down on it', () => {
    expect(framingAt(VIEWS_2D['side-2d'].tilt).ky).toBe(1);
    expect(framingAt(VIEWS_2D['top-down'].tilt).kz).toBe(1);
    const steps = [0, 0.25, 0.5, 0.75, 1].map((t) => framingAt(t));
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i]!.kz).toBeGreaterThan(steps[i - 1]!.kz);
      expect(steps[i]!.ky).toBeLessThan(steps[i - 1]!.ky);
    }
    expect(framingAt(7)).toEqual(framingAt(1));
  });
});
