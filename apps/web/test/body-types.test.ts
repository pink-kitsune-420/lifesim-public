import { describe, expect, it } from 'vitest';
import {
  BODY_TYPE_LIMITS,
  BODY_TYPES,
  BUILTIN_POSES,
  FACE_TYPES,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  type ArtStyleRender,
} from '@lifesim/bundled';
import { targetsOfBody } from '../src/lib/rig3d/anime-body-shape';
import type { JointWorldMap } from '../src/lib/rig3d/rig3d-types';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { evaluateUniversalHuman, faceDifference, getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { bodyPaletteForStyle } from '../src/lib/rig3d/anime-body-shape';
import { body2DOf, CHIBI_SHAPE, chibiShape, reshapeJoints } from '../src/lib/rig2d/body-2d';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';
import { fallenJoints } from '../src/lib/world/fallen-pose';
import { freshGait, gaitBody, stepGait } from '../src/lib/world/gait-body';
import { jointsFromPose } from '../src/lib/world/pose-joints';

type V = { x: number; y: number; z: number };
type Joints = Record<string, V>;
const far = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const lowest = (j: Joints) => Math.min(...Object.values(j).map((v) => v.y));
const pal = rigPaletteFromVisualSpec({}, { actorId: 's', age: 30 });
const shapeOf = (id: string) => BODY_TYPES.find((t) => t.id === id)!.shape as Record<string, number>;
const dressed = (style: string, body?: string, face?: string): ArtStyleRender => {
  const { render } = resolveArtStyle(style);
  const f = FACE_TYPES.find((t) => t.id === face);
  return {
    ...render,
    ...(body ? { body: { id: body, shape: shapeOf(body) } } : {}),
    ...(f ? { face: { id: f.id, shape: { ...f.shape } as Record<string, number>, ...(f.like ? { like: f.like } : {}) } } : {}),
  };
};

describe('body types', () => {
  it('hold a mod to what a figure can be posed and dressed at', () => {
    const wild = targetsOfBody({ head: 9, legs: -3, torso: Number.NaN, wings: 4 });
    expect(wild.head).toBe(BODY_TYPE_LIMITS.head[1]);
    expect(wild.leg).toBe(BODY_TYPE_LIMITS.legs[0]);
    expect(wild.torso).toBe(1);
  });

  it('keep the same proportions in every art style', () => {
    const of = (style: string) => {
      const { actorId: _, ...p } = bodyPaletteForStyle(pal, resolveStyleProfile(dressed(style, 'storybook')));
      return [p.headScale, p.legLenScale, p.torsoLenScale, p.neckPct];
    };
    expect(of('editorial-realism')).toEqual(of('soft-anime-cel'));
  });

  it('leave the chin clear of the throat, however big the head and short the neck', () => {
    const asset = getUniversalHumanAsset();
    const { render } = resolveArtStyle('semi-realistic-anime');
    const profile = resolveStyleProfile({ ...render, body: { id: 'n', shape: {} } });
    const plain = evaluateUniversalHuman(pal, render, profile);
    // Down the middle of the throat, from the collar to under the chin.
    const throat: number[] = [];
    for (let v = 0; v < asset.meta.vertexCount; v++) {
      const [x, y, z] = [0, 1, 2].map((k) => plain.bodyPos[v * 3 + k]!) as [number, number, number];
      if (Math.abs(x) < 0.004 && y > 1.38 && y < 1.488 && z > 0.05 && z < 0.1) throat.push(v);
    }
    throat.sort((a, b) => plain.bodyPos[a * 3 + 1]! - plain.bodyPos[b * 3 + 1]!);
    expect(throat.length).toBeGreaterThan(6);
    for (const [headScale, neckLenPct] of [
      [1.42, 85],
      [1.42, 100],
      [1.27, 104],
      [1.8, 80],
    ] as const) {
      const ev = evaluateUniversalHuman({ ...pal, headScale, neckLenPct }, render, profile);
      const ys = throat.map((v) => ev.bodyPos[v * 3 + 1]!);
      for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!, `${headScale} ${neckLenPct} #${i}`).toBeGreaterThan(0.001);
    }
  });
});

describe('body types in 2D', () => {
  const poses: [string, Joints][] = [
    ['standing', jointsFromPose(BUILTIN_POSES['studio-stand']!) as unknown as Joints],
    ['walking', gaitBody(freshGait(3)) as unknown as Joints],
    ['fallen', fallenJoints(false) as unknown as Joints],
    ['face down', fallenJoints(true) as unknown as Joints],
  ];

  it('change the lengths of a pose and nothing else', () => {
    for (const { id, shape } of BODY_TYPES) {
      const b = body2DOf(shape as Record<string, number>)!;
      for (const [name, was] of poses) {
        const now = reshapeJoints(was as unknown as JointWorldMap, b) as unknown as Joints;
        const who = `${id} ${name}`;
        for (const [from, to, k] of [
          ['lHip', 'lKnee', b.leg],
          ['rKnee', 'rAnkle', b.leg],
          ['lShoulder', 'lElbow', b.upperArm],
          ['rElbow', 'rWrist', b.foreArm],
          ['lHip', 'rHip', b.hip],
          ['lShoulder', 'rShoulder', b.shoulder],
          ['lEye', 'rEye', b.head],
        ] as const) {
          expect(far(now[from]!, now[to]!), `${who} ${to}`).toBeCloseTo(far(was[from]!, was[to]!) * k, 5);
          const dot = (['x', 'y', 'z'] as const).reduce((n, a) => n + (now[to]![a] - now[from]![a]) * (was[to]![a] - was[from]![a]), 0);
          expect(dot / (far(now[from]!, now[to]!) * far(was[from]!, was[to]!)), `${who} ${to}`).toBeCloseTo(1, 5);
        }
        expect(lowest(now), who).toBeCloseTo(lowest(was), 6);
      }
    }
  });

  it('are left alone when nobody chose one', () => {
    const joints = poses[0]![1] as unknown as JointWorldMap;
    expect(reshapeJoints(joints, body2DOf(undefined))).toBe(joints);
    const frame = (body?: Record<string, number>) =>
      evaluateRig2DFrame({ pose: BUILTIN_POSES['studio-stand']!, palette: pal, stageWidth: 400, stageHeight: 600, elapsedSeconds: 1, body });
    const [none, natural] = [frame(), frame({})];
    for (const [key, p] of Object.entries(none.joints)) {
      const q = natural.joints[key as keyof typeof natural.joints];
      expect(Math.hypot(p.x - q.x, p.y - q.y), key).toBeLessThan(0.7);
    }
    expect(natural.headRadiusPx).toBeCloseTo(none.headRadiusPx, 5);
  });

  it('stand on the ground and are as many heads tall as they say', () => {
    const heads = (id: string) => {
      const f = evaluateRig2DFrame({
        pose: BUILTIN_POSES['studio-stand']!,
        palette: pal,
        stageWidth: 400,
        stageHeight: 600,
        groundY: 550,
        figureHeightPx: 420,
        elapsedSeconds: 1,
        body: shapeOf(id),
      });
      const foot = Math.max(f.joints.lAnkle.y, f.joints.rAnkle.y);
      expect(550 - foot, id).toBeGreaterThan(0);
      expect(550 - foot, id).toBeLessThan(420 * 0.07);
      return (550 - f.joints.head.y + f.headRadiusPx) / (2 * f.headRadiusPx);
    };
    expect(heads('storybook')).toBeLessThan(5.2);
    expect(heads('anime')).toBeGreaterThan(5.4);
    expect(heads('anime')).toBeLessThan(6.6);
    expect(heads('long-legged')).toBeGreaterThan(heads('natural'));
    expect(heads('heroic')).toBeGreaterThan(heads('natural'));
  });

  it('walk without sliding on legs of any length', () => {
    const DT = 1 / 60;
    for (const id of ['storybook', 'long-legged'])
      for (const speed of [0.9, 1.5, 2]) {
        const b = body2DOf(shapeOf(id))!;
        const g = freshGait();
        let [z, slid, flat] = [0, 0, 0];
        const was: Record<string, number | null> = { l: null, r: null };
        for (let t = 0; t < 4; t += DT) {
          stepGait(g, DT, (speed * DT) / b.leg, 0, 0);
          z += speed * DT;
          const j = reshapeJoints(gaitBody(g), b) as unknown as Joints;
          for (const side of ['l', 'r']) {
            const a = j[`${side}Ankle`]!;
            const at = t > 1.5 && a.y < 0.0715 ? z + a.z : null;
            if (at !== null && was[side] !== null) {
              slid += Math.abs(at - was[side]!);
              flat += DT;
            }
            was[side] = at;
          }
        }
        expect(flat, `${id} ${speed}`).toBeGreaterThan(1);
        expect(slid / flat / speed, `${id} ${speed}`).toBeLessThan(0.05);
      }
  });
});

describe('the chibi in 2D', () => {
  const PX = 420;
  const draw = (body: Readonly<Record<string, number>> | undefined, more: Partial<Parameters<typeof evaluateRig2DFrame>[0]> = {}) =>
    evaluateRig2DFrame({
      pose: BUILTIN_POSES['studio-stand']!,
      palette: pal,
      stageWidth: 400,
      stageHeight: 600,
      groundY: 550,
      figureHeightPx: PX,
      elapsedSeconds: 1,
      body,
      ...more,
    });
  const heads = (f: ReturnType<typeof draw>) => (550 - f.joints.head.y + f.headRadiusPx) / (2 * f.headRadiusPx);

  it('is about three heads tall with its chin above its shoulders, not a big head on an ordinary body', () => {
    for (const f of [draw(CHIBI_SHAPE), draw(undefined, { representationMode: 'chibi' })]) {
      expect(heads(f)).toBeGreaterThan(2.8);
      expect(heads(f)).toBeLessThan(3.7);
      expect(f.joints.head.y + f.headRadiusPx).toBeLessThan(f.joints.neck.y + 0.03 * PX);
      expect(f.joints.lHip.y - f.joints.lShoulder.y).toBeGreaterThan(0.12 * PX);
    }
  });

  it('comes on smoothly as the camera tilts, from whatever body somebody has', () => {
    for (const own of [undefined, shapeOf('storybook'), shapeOf('long-legged')]) {
      expect(chibiShape(own, 0)).toBe(own);
      expect(chibiShape(own, 1)).toBe(CHIBI_SHAPE);
      let was = draw(own);
      for (let k = 0.02; k <= 1.001; k += 0.02) {
        const f = draw(chibiShape(own, k));
        for (const j of ['head', 'neck', 'lWrist', 'lKnee', 'lHip'] as const)
          expect(Math.abs(f.joints[j].y - was.joints[j].y), `${j} at ${k}`).toBeLessThan(0.02 * PX);
        expect(Math.abs(f.headRadiusPx - was.headRadiusPx)).toBeLessThan(0.006 * PX);
        was = f;
      }
    }
    // The same amount is the same object, so a figure that isn't changing isn't worked out again.
    expect(chibiShape(undefined, 0.5)).toBe(chibiShape(undefined, 0.5));
  });

  it('wears its hair to the same place on its body', () => {
    expect(draw(undefined).hairReach).toBeUndefined();
    expect(draw({}).hairReach).toBeCloseTo(1, 5);
    const long = (f: ReturnType<typeof draw>) => f.headRadiusPx * (0.74 + 1.99 * (f.hairReach ?? 1));
    const end = (f: ReturnType<typeof draw>) => (f.joints.head.y + long(f) - f.joints.neck.y) / (f.joints.hips.y - f.joints.neck.y);
    expect(end(draw(CHIBI_SHAPE))).toBeLessThan(end(draw(undefined)) + 0.25);
  });
});

describe('face types', () => {
  it('leave every face its cheeks and a chin, in every art style', () => {
    const asset = getUniversalHumanAsset();
    const front = [...new Set(asset.headSrc)];
    for (const style of ['semi-realistic-anime', 'soft-anime-cel', 'editorial-realism'])
      for (const { id } of FACE_TYPES)
        for (const faceShape of ['oval', 'square', 'heart'] as const) {
          const render = dressed(style, undefined, id);
          const ev = evaluateUniversalHuman({ ...pal, frameBlendPct: 90, faceShape }, render, resolveStyleProfile(render));
          const at = (v: number, k: number) => ev.bodyPos[v * 3 + k]!;
          const lip = at(asset.lipRings[0]![0]!, 1);
          const drop = ev.eyeCenterL.y - lip;
          const width = (h: number) => {
            let most = 0;
            for (const v of front)
              if (Math.abs((at(v, 1) - lip) / drop - h) < 0.09 && at(v, 2) > ev.eyeCenterL.z - 0.55 * drop) most = Math.max(most, Math.abs(at(v, 0)));
            return most / drop;
          };
          const who = `${style} ${id} ${faceShape}`;
          expect(width(0) / width(0.5), who).toBeGreaterThan(0.64);
          expect(width(-0.4), who).toBeGreaterThan(0.325);
          expect(width(-0.4), who).toBeLessThan(width(0));
        }
  });

  it('show in drawn heads as the difference from an ordinary anime face', () => {
    expect(faceDifference(undefined)).toBeNull();
    const by = (id: string) => faceDifference(dressed('semi-realistic-anime', undefined, id).face)!;
    expect(Object.values(by('modern-anime')).every((n) => Math.abs(n) < 1e-9)).toBe(true);
    expect(by('heroic').chinWidth).toBeGreaterThan(0.5);
    expect(by('sharp').eyesTilt).toBeGreaterThan(0.1);
    expect(by('storybook').eyesSize).toBeLessThan(0);
  });
});
