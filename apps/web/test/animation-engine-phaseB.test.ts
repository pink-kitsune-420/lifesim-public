import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  createClipSampleOut,
  evaluateEasing,
  evaluateTrackSample,
  getBuiltinClip,
  registerAnimationClip,
  unregisterAnimationClip,
} from '../src/lib/rig3d/animation-clip';
import '../src/lib/rig3d/builtin-clips';
import { createSkeletonCrossFader } from '../src/lib/rig3d/animation-mixer';
import { resolveBodyMotion } from '../src/lib/rig3d/body-motion';
import { createSpring1D, createSpringChain, SPRING_PRESETS } from '../src/lib/rig3d/secondary-springs';
import { buildProceduralAnimeRig } from '../src/lib/rig3d/procedural-anime-rig';
import { evaluateRig2DFrame } from '../src/lib/rig2d/rig2d-skeleton';

const style = resolveArtStyle('modern-anime-cel').render;

function lowestFootY(rig: ReturnType<typeof buildProceduralAnimeRig>): number {
  const names = ['lFoot', 'rFoot', 'lToe', 'rToe'];
  const wp = new THREE.Vector3();
  let low = Infinity;
  rig.root.updateMatrixWorld(true);
  for (const n of names) {
    const obj = rig.root.getObjectByName(n);
    if (obj) {
      obj.getWorldPosition(wp);
      low = Math.min(low, wp.y);
    }
  }
  return low;
}

describe('Phase B: AnimationClip engine, cross-fader, BodyPlan matrix, springs & 2D sync', () => {
  it('evaluates all easing curves cleanly with cyclic loop continuity and registry support', () => {
    for (const kind of ['linear', 'smoothstep', 'easeInOutCubic', 'easeOutBack', 'hermite', 'quintic'] as const) {
      expect(evaluateEasing(0, kind)).toBeCloseTo(0, 5);
      expect(evaluateEasing(1, kind)).toBeCloseTo(1, 5);
      expect(Number.isFinite(evaluateEasing(0.5, kind))).toBe(true);
    }

    const dance = getBuiltinClip('dance')!;
    expect(dance).toBeDefined();
    const outStart = createClipSampleOut();
    const outEnd = createClipSampleOut();
    evaluateTrackSample(dance.tracks.hips!, 0, dance.durationSec, true, 'authored', outStart);
    evaluateTrackSample(dance.tracks.hips!, dance.durationSec, dance.durationSec, true, 'authored', outEnd);
    expect(outEnd.rot[0]).toBeCloseTo(outStart.rot[0], 4);
    expect(outEnd.rot[1]).toBeCloseTo(outStart.rot[1], 4);
    expect(outEnd.pos[1]).toBeCloseTo(outStart.pos[1], 4);

    // Hermite tangent interpolation
    const hermiteOut = createClipSampleOut();
    evaluateTrackSample(
      [
        { t: 0, rot: [0, 0, 0], ease: 'hermite', outTangent: [1, 0, 0] },
        { t: 1, rot: [0.5, 0, 0], inTangent: [0, 0, 0] },
      ],
      0.5,
      1,
      false,
      'authored',
      hermiteOut,
    );
    expect(hermiteOut.hasRot).toBe(true);
    expect(hermiteOut.rot[0]).toBeGreaterThan(0.2);
    expect(hermiteOut.rot[0]).toBeLessThan(0.5);

    // Custom registration + cleanup
    const unregister = registerAnimationClip({
      id: 'dance',
      durationSec: 1,
      loop: true,
      layer: 'full',
      tracks: { spine: [{ t: 0, rot: [0.42, 0, 0] }] },
    });
    expect(getBuiltinClip('dance')?.durationSec).toBe(1);
    unregister();
    unregisterAnimationClip('dance');
    expect(getBuiltinClip('dance')?.durationSec).toBe(dance.durationSec);
  });

  it('cross-fades skeletons along shortest quaternion arc without NaN or snaps', () => {
    const bones = [new THREE.Bone(), new THREE.Bone()];
    bones[0]!.quaternion.setFromEuler(new THREE.Euler(0, 0.2, 0));
    const hipFrom = new THREE.Vector3(0, 0.9, 0);
    const fader = createSkeletonCrossFader(2);
    fader.begin(bones, hipFrom, 0.25);

    bones[0]!.quaternion.setFromEuler(new THREE.Euler(0, -0.4, 0));
    const hipTarget = new THREE.Vector3(0, 0.7, 0);
    const smoothQ = [new THREE.Quaternion(), new THREE.Quaternion()];
    const smoothHip = new THREE.Vector3();

    expect(fader.step(0.125, bones, hipTarget.clone(), smoothQ, smoothHip)).toBe(true);
    expect(smoothHip.y).toBeCloseTo(0.8, 3);
    expect(smoothQ[0]!.length()).toBeCloseTo(1, 5);

    expect(fader.step(0.125, bones, hipTarget.clone(), smoothQ, smoothHip)).toBe(true);
    expect(fader.active).toBe(false);
    expect(smoothHip.y).toBeCloseTo(0.7, 3);
  });

  it('keeps biped expressive transitions bounded and feet grounded across clips', () => {
    const human = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ speciesModel: 'human', heightPct: '100' }, { age: 24, dressState: 'clothed' }),
      style,
    );
    try {
      const bones: THREE.Object3D[] = [];
      human.root.traverse((o) => {
        if (o instanceof THREE.Bone) bones.push(o);
      });
      const hips = human.root.getObjectByName('hips')!;
      let prevQ = bones.map((b) => b.quaternion.clone());
      let prevHipY = hips.position.y;
      let maxBoneDeg = 0;
      let maxHipDelta = 0;
      let t = 0;
      let first = true;
      for (const [loop, n] of [
        ['idle', 10],
        ['dance', 20],
        ['exercise', 20],
        ['turn', 20],
        ['idle', 20],
      ] as const) {
        human.setAnimationState?.({ bodyLoop: loop });
        for (let f = 0; f < n; f++) {
          human.update(1 / 30, (t += 1 / 30));
          human.root.updateMatrixWorld(true);
          if (!first) {
            for (let i = 0; i < bones.length; i++) {
              const deg = (bones[i]!.quaternion.angleTo(prevQ[i]!) * 180) / Math.PI;
              if (deg > maxBoneDeg) maxBoneDeg = deg;
            }
            maxHipDelta = Math.max(maxHipDelta, Math.abs(hips.position.y - prevHipY));
          }
          first = false;
          prevQ = bones.map((b) => b.quaternion.clone());
          prevHipY = hips.position.y;
        }
      }
      expect(maxBoneDeg).toBeLessThan(20);
      expect(maxHipDelta).toBeLessThan(0.045);

      const restLow = lowestFootY(human);
      for (const loop of ['dance', 'exercise', 'turn', 'flirting', 'stretching', 'cooking'] as const) {
        human.setAnimationState?.({ bodyLoop: loop });
        for (let f = 0; f < 30; f++) {
          human.update(1 / 30, (t += 1 / 30));
          if (f >= 15) {
            const rel = lowestFootY(human) - restLow;
            expect(rel, `${loop} f=${f}`).toBeGreaterThanOrEqual(-0.008);
            expect(rel, `${loop} f=${f}`).toBeLessThanOrEqual(0.012);
          }
        }
      }
    } finally {
      human.dispose();
    }
  });

  it('prevents non-biped floor sinking during expressive upright actions', () => {
    for (const plan of ['quadruped', 'serpentine', 'arachnid', 'aquatic-fin', 'cecaelia-tentacles'] as const) {
      const m = resolveBodyMotion(plan, 'exercise');
      expect(m.bipedalLegs).toBe(false);
      expect(m.hipDropScale).toBe(0);
    }
    for (const spec of [
      { id: 'centaur', pal: rigPaletteFromVisualSpec({ speciesModel: 'centaur', heightPct: '100' }, { age: 24, dressState: 'clothed' }) },
      { id: 'lamia-naga', pal: rigPaletteFromVisualSpec({ speciesModel: 'lamia-naga', heightPct: '100' }, { age: 24, dressState: 'clothed' }) },
      { id: 'merfolk', pal: rigPaletteFromVisualSpec({ speciesModel: 'merfolk', heightPct: '100' }, { age: 24, dressState: 'clothed' }) },
      {
        id: 'arachnid',
        pal: {
          ...rigPaletteFromVisualSpec({ speciesModel: 'human', heightPct: '100' }, { age: 24, dressState: 'clothed' }),
          lowerBody: 'arachnid' as const,
        },
      },
    ]) {
      const species = spec.id;
      const rig = buildProceduralAnimeRig(spec.pal, style);
      try {
        const hips = rig.root.getObjectByName('hips')!;
        let t = 10;
        const baseHipY = (() => {
          rig.setAnimationState?.({ bodyLoop: 'idle' });
          for (let f = 0; f < 5; f++) rig.update(1 / 30, (t += 1 / 30));
          return hips.position.y;
        })();
        for (const loop of ['dance', 'exercise', 'turn', 'stretching'] as const) {
          rig.setAnimationState?.({ bodyLoop: loop });
          for (let f = 0; f < 30; f++) {
            rig.update(1 / 30, (t += 1 / 30));
            if (f >= 10) {
              // Hip should never plunge straight through the floor as biped squats used to do.
              expect(hips.position.y, `${species}:${loop} f=${f}`).toBeGreaterThan(baseHipY - 0.12);
              const contacts = rig.getStageContacts?.() ?? [];
              if (contacts.length && species === 'centaur') {
                expect(Math.min(...contacts.map((p) => p.y)), `${species}:${loop}`).toBeGreaterThan(-0.02);
              }
            }
          }
        }
      } finally {
        rig.dispose();
      }
    }
  });

  it('runs deterministic damped springs and animates bilateral ears + tail on anthro-feline', () => {
    const s = createSpring1D(SPRING_PRESETS.ear);
    expect(s.step(0, 0)).toBe(0);
    const v1 = s.step(0.2, 1 / 60);
    // Paused frame produces exact same output
    expect(s.step(0.2, 0)).toBe(v1);
    for (let i = 0; i < 60; i++) s.step(0.2, 1 / 60);
    expect(s.value).toBeCloseTo(0.2, 2);

    const chain = createSpringChain(3, SPRING_PRESETS.tail);
    const out = chain.step([0.1, 0.2, 0.3], 1 / 60, 0.5);
    expect(out.length).toBe(3);
    expect(Array.from(out).every(Number.isFinite)).toBe(true);

    const cat = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ speciesModel: 'anthro-feline', heightPct: '100' }, { age: 24, dressState: 'clothed' }),
      style,
    );
    try {
      const earL = cat.root.getObjectByName('species_ear_L')!;
      const earR = cat.root.getObjectByName('species_ear_R')!;
      let tailObj: THREE.Object3D | undefined;
      cat.root.traverse((o) => {
        if (!tailObj && /^tail0$/.test(o.name)) tailObj = o;
      });
      const ls: number[] = [];
      const rs: number[] = [];
      const ts: number[] = [];
      let t = 0;
      for (const [loop, n] of [
        ['idle', 15],
        ['run', 25],
        ['idle', 25],
      ] as const) {
        cat.setAnimationState?.({ bodyLoop: loop });
        for (let f = 0; f < n; f++) {
          cat.update(1 / 30, (t += 1 / 30));
          ls.push(earL.rotation.z);
          rs.push(earR.rotation.z);
          if (tailObj) ts.push(tailObj.rotation.y);
        }
      }
      const span = (a: number[]) => Math.max(...a) - Math.min(...a);
      expect(span(ls)).toBeGreaterThan(0.02);
      expect(span(rs)).toBeGreaterThan(0.02);
      expect(span(ts)).toBeGreaterThan(0.05);
    } finally {
      cat.dispose();
    }
  });

  it('syncs 2D puppet breath, blink, gaze, and jaw directly from live 3D motion state', () => {
    const pal = rigPaletteFromVisualSpec({ speciesModel: 'human' }, { age: 24, dressState: 'clothed' });
    const liveMotion = {
      bodyLoop: 'dance' as const,
      motionTime: 1.5,
      breathWave: 0.77,
      blinkL: 0.85,
      blinkR: 0.15,
      gazeYaw: 0.25,
      gazePitch: -0.1,
      eyeSquint: 0.2,
      jawOpen: 0.55,
      tailEnergy: 1.25,
      wingEnergy: 0.8,
    };
    const frame = evaluateRig2DFrame({
      palette: pal,
      pose: Object.values(BUILTIN_POSES)[0]!,
      stageWidth: 400,
      stageHeight: 500,
      elapsedSeconds: 0.1,
      liveMotion,
    });
    expect(frame.face.blinkL).toBeCloseTo(0.85, 3);
    expect(frame.face.blinkR).toBeCloseTo(0.15, 3);
    expect(frame.face.jawOpen).toBeCloseTo(0.55, 3);
    expect(frame.face.gazeX).toBeCloseTo(0.5, 3);
    expect(frame.face.gazeY).toBeCloseTo(-0.2, 3);
  });
});
