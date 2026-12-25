import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BODY_TYPES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

/** Someone going straight ahead for eight seconds, and what their feet and hips did after the first two. */
function stroll(speed: number, loop: 'walk' | 'run', body?: string) {
  const { render } = resolveArtStyle();
  const shape = BODY_TYPES.find((t) => t.id === body)?.shape as Record<string, number> | undefined;
  const rig = buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({}, { actorId: 'stroller', age: 30 }),
    ...(body && shape ? [{ ...render, body: { id: body, shape } }] : []),
  );
  const dt = 1 / 60;
  const bone = (name: string): THREE.Object3D => {
    let found: THREE.Object3D | undefined;
    rig.root.traverse((o) => {
      if (!found && (o as THREE.Bone).isBone && o.name.endsWith(name)) found = o;
    });
    return found!;
  };
  const [toes, hips] = [[bone('lToe'), bone('rToe')], bone('hips')];
  const track: { toes: THREE.Vector3[]; hips: number }[] = [];
  for (let i = 0; i < 480; i++) {
    rig.root.position.z += speed * dt;
    rig.setAnimationState?.({
      bodyLoop: loop,
      locomotion: { speedMps: speed, forwardSpeedMps: speed, strafeSpeedMps: 0, distanceDeltaM: speed * dt, energy01: 0.8, mood01: 0.7 },
    });
    rig.update?.(dt, i * dt);
    rig.root.updateMatrixWorld(true);
    if (i >= 120) track.push({ toes: toes.map((t) => t.getWorldPosition(new THREE.Vector3())), hips: hips.getWorldPosition(new THREE.Vector3()).y });
  }
  const ground = Math.min(...track.flatMap((f) => f.toes.map((t) => t.y))) + 0.008;
  const lower = (f: (typeof track)[number]) => (f.toes[0]!.y < f.toes[1]!.y ? 0 : 1);
  let [slid, covered, steps] = [0, 0, 0];
  for (let i = 1; i < track.length; i++) {
    const [was, now] = [track[i - 1]!, track[i]!];
    const foot = lower(now);
    if (foot !== lower(was)) steps++;
    else if (now.toes[foot]!.y < ground && was.toes[foot]!.y < ground) {
      slid += Math.abs(now.toes[foot]!.z - was.toes[foot]!.z);
      covered += speed * dt;
    }
  }
  const heights = track.map((f) => f.hips);
  rig.dispose();
  return {
    pace: (steps / (track.length * dt)) * 60,
    slid: slid / covered,
    bob: Math.max(...heights) - Math.min(...heights),
    jolt: Math.max(...heights.slice(1).map((h, i) => Math.abs(h - heights[i]!))),
  };
}

describe('walking and running in 3D', () => {
  for (const [speed, loop, slowest, quickest] of [
    [0.8, 'walk', 70, 115],
    [1.4, 'walk', 100, 135],
    [2.05, 'walk', 125, 165],
    [2.6, 'walk', 135, 180],
    [3.4, 'run', 145, 190],
    [5.2, 'run', 150, 205],
  ] as const)
    it(`${loop}s at ${speed} m/s with feet that stay where they land, at a pace people have`, () => {
      const { pace, slid, bob, jolt } = stroll(speed, loop);
      expect(slid).toBeLessThan(0.1);
      expect(pace).toBeGreaterThan(slowest);
      expect(pace).toBeLessThan(quickest);
      expect(bob).toBeLessThan(loop === 'run' ? 0.1 : 0.05);
      // The hips glide: nothing gives way as a foot lands or leaves.
      expect(jolt).toBeLessThan(loop === 'run' ? 0.02 : 0.009);
    });

  for (const body of ['storybook', 'long-legged', 'heroic'])
    it(`keeps its feet where they land in a ${body} body`, () => {
      for (const [speed, loop] of [
        [1.4, 'walk'],
        [3.4, 'run'],
      ] as const) {
        const { pace, slid, jolt } = stroll(speed, loop, body);
        expect(slid, loop).toBeLessThan(0.1);
        expect(pace, loop).toBeGreaterThan(90);
        expect(pace, loop).toBeLessThan(235);
        expect(jolt, loop).toBeLessThan(loop === 'run' ? 0.024 : 0.01);
      }
    });
});
