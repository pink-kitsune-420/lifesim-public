import { describe, expect, it } from 'vitest';
import { SolidPhysics } from '../src/lib/physics/solid';
import { freshGait, gaitBody } from '../src/lib/world/gait-body';
import { gettingUp, liesHow, ownJoints, Ragdoll, unsteady, upAfter, type Flung } from '../src/lib/world/ragdoll';
import type { Joints } from '../src/lib/world/fallen-pose';

const still: Flung = () => ({ x: 0, y: 0, z: 0 });
const BONES = [['lHip', 'lKnee'], ['lKnee', 'lAnkle'], ['rHip', 'rKnee'], ['rKnee', 'rAnkle'], ['lShoulder', 'lElbow'], ['lElbow', 'lWrist'], ['rShoulder', 'rElbow'], ['rElbow', 'rWrist'], ['lHip', 'rHip'], ['neck', 'head'], ['neck', 'lShoulder']] as const; // prettier-ignore
const long = (j: Joints, [a, b]: readonly [keyof Joints, keyof Joints]) => Math.hypot(j[a].x - j[b].x, j[a].y - j[b].y, j[a].z - j[b].z);
const standing = gaitBody(freshGait());
function drop(
  flung: Flung,
  o: { at?: { x: number; y: number; z: number; yawRad: number }; tall?: number; seconds?: number; also?: SolidPhysics } = {},
) {
  const at = o.at ?? { x: 0, y: 0, z: 0, yawRad: 0 };
  const doll = new Ragdoll('body:a', standing, at, { tall: o.tall ?? 1, kg: 70, flung });
  const world = o.also ?? new SolidPhysics([], { ground: () => ({ y: 0 }) });
  for (const s of doll.solids) world.add(s);
  for (const l of doll.links) world.link(l);
  const pose = (id: string) => world.bodies.get(id)?.pose() ?? null;
  const first = doll.joints(pose)!;
  let [worst, lowest] = [0, Infinity];
  let asleep: number | null = null;
  for (let i = 0; i < (o.seconds ?? 8) * 60 && asleep === null; i++) {
    world.step(1 / 60);
    const j = doll.joints(pose)!;
    for (const b of BONES) worst = Math.max(worst, Math.abs(long(j, b) - long(first, b)));
    // Knees and hips are parts of two things each: how far those have come apart.
    lowest = Math.min(lowest, ...Object.values(j).map((p) => p.y));
    if (!world.awake) asleep = i / 60;
  }
  return { doll, world, first, last: doll.joints(pose)!, worst, lowest, asleep };
}

describe('a body that falls', () => {
  it('starts exactly as it was drawn', () => {
    const at = { x: 3, y: 1, z: -2, yawRad: 0.7 };
    const { doll, world } = drop(still, { at, tall: 1.1, seconds: 0 });
    const own = ownJoints(
      doll.joints((id) => world.bodies.get(id)!.pose())!,
      at,
      1.1,
    );
    for (const [key, p] of Object.entries(standing))
      for (const a of ['x', 'y', 'z'] as const) expect(own[key as keyof Joints][a]).toBeCloseTo(p![a], 5);
  });
  it.each([
    ['tripping', (h: number) => ({ x: 0, y: 0, z: 2.6 * (h / 1.2) })],
    ['knocked back', (h: number) => ({ x: 0, y: 0, z: -2.2 * (h / 1.2) })],
    ['pushed aside', (h: number) => ({ x: 2.4 * (h / 1.2), y: 0, z: 0 })],
    ['thrown', () => ({ x: 3, y: 4, z: 3 })],
    ['hit very hard', () => ({ x: 14, y: 3, z: 0 })],
  ] as const)('%s: ends up on the floor in one piece, and lies still', (_, flung) => {
    const { last, worst, lowest, asleep } = drop(flung);
    expect(asleep).not.toBeNull();
    expect(asleep!).toBeLessThan(6);
    expect(last.neck.y).toBeLessThan(0.45);
    expect((last.lHip.y + last.rHip.y) / 2).toBeLessThan(0.4);
    expect(worst).toBeLessThan(0.1);
    expect(lowest).toBeGreaterThan(-0.06);
  });
  it('falls the way it was pushed, and the same way every time', () => {
    const go: Flung = (h) => ({ x: 0, y: 0, z: 2.6 * (h / 1.2) });
    const [a, b] = [drop(go), drop(go)];
    expect(a.last).toEqual(b.last);
    expect(a.last.head.z).toBeGreaterThan(0.5);
    expect(liesHow(a.last).prone).toBe(true);
    const back = drop((h) => ({ x: 0, y: 0, z: -2.6 * (h / 1.2) }));
    expect(back.last.head.z).toBeLessThan(-0.5);
    expect(liesHow(back.last).prone).toBe(false);
  });
  it('bends its knees and elbows only the way they go', () => {
    for (const way of [1, -1]) {
      const { last } = drop((h) => ({ x: 0.6, y: 1, z: way * 3 * (h / 1.2) }));
      for (const s of ['l', 'r'] as const) {
        const [hip, knee, ankle] = [last[`${s}Hip`], last[`${s}Knee`], last[`${s}Ankle`]];
        const d = Math.hypot(hip.x - ankle.x, hip.y - ankle.y, hip.z - ankle.z);
        expect(d).toBeGreaterThan(0.25);
        expect(Math.hypot(hip.x - knee.x, hip.y - knee.y, hip.z - knee.z)).toBeCloseTo(0.43, 1);
      }
    }
  });
  it('gets up again from either side without a jump, and never through the floor', () => {
    for (const z of [3, -3]) {
      const { last } = drop((h) => ({ x: 0, y: 0, z: z * (h / 1.2) }));
      const how = liesHow(last);
      const lay = ownJoints(last, { x: how.x, y: 0, z: how.z, yawRad: how.yawRad }, 1);
      let was = gettingUp(lay, how.prone, 0);
      expect(was.neck.y).toBeCloseTo(lay.neck.y, 5);
      for (let t = 1 / 60; t < upAfter(how.prone) + 0.1; t += 1 / 60) {
        const now = gettingUp(lay, how.prone, t);
        for (const key of ['neck', 'lWrist', 'rWrist', 'lAnkle', 'rAnkle', 'lKnee', 'rKnee'] as const) {
          expect(Math.hypot(now[key].x - was[key].x, now[key].y - was[key].y, now[key].z - was[key].z), `${key} at ${t}`).toBeLessThan(0.12);
          expect(now[key].y, `${key} at ${t}`).toBeGreaterThan(-0.05);
        }
        was = now;
      }
      expect(was.neck.y).toBeCloseTo(standing.neck!.y, 2);
    }
  });
});

describe('somebody off balance', () => {
  it('goes that way with the upper body, and keeps both feet where they are', () => {
    const j = unsteady(standing, { ahead: 0.4, aside: 0 }) as unknown as Joints;
    const was = standing as unknown as Joints;
    expect(j.neck.z).toBeGreaterThan(was.neck.z + 0.1);
    for (const a of ['x', 'y', 'z'] as const) expect(j.lAnkle[a]).toBeCloseTo(was.lAnkle[a], 6);
    expect(long(j, ['lHip', 'lKnee'])).toBeCloseTo(0.43, 3);
    const side = unsteady(standing, { ahead: 0, aside: -0.4 }) as unknown as Joints;
    expect(side.head.x).toBeLessThan(was.head.x - 0.1);
    expect(unsteady(standing, { ahead: 0, aside: 0 })).toBe(standing);
  });
});
