import { describe, expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Mesh, type SkinnedMesh, Vector3, Vector4 } from 'three';
import { BUILTIN_POSES, handlingProfile, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { inspectCrossings, inspectMeshQuality } from '../src/lib/rig3d/mesh-quality';
import { strapSteps } from '../src/lib/rig3d/strap-contact';
import { render } from './port-test-utils';

// Compare both palms in wrist space and check the actual posed skin.
function palm(skin: SkinnedMesh, side: 'l' | 'r') {
  const { bones } = skin.skeleton;
  const bone = (name: string) => bones.find((b) => b.name === side + name)!;
  const wrist = bone('Hand'),
    forward = bone('Middle1').position.clone().normalize();
  const across = bone('Pinky1').position.clone().sub(bone('Index1').position).normalize();
  const normal = across
    .clone()
    .cross(forward)
    .normalize()
    .multiplyScalar(side === 'l' ? 1 : -1);
  const g = skin.geometry,
    indices = g.getAttribute('skinIndex'),
    weights = g.getAttribute('skinWeight'),
    n = g.getAttribute('normal');
  const ids: number[] = [],
    remap = new Map<number, number>();
  const distal = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((name) => bones.indexOf(bone(name + '2')));
  const pads = distal.map(() => [] as number[]);
  let error = 0;
  for (let i = 0; i < indices.count; i++) {
    let owned = false,
      total = 0;
    for (let j = 0; j < 4; j++) {
      const w = weights.getComponent(i, j),
        index = indices.getComponent(i, j);
      if (w <= 0) continue;
      total += w;
      const name = bones[index]!.name;
      if (name[0] === side && /^(Hand|Index|Middle|Ring|Pinky|Thumb)/.test(name.slice(1))) owned = true;
      if (w > 0.8 && distal.includes(index)) pads[distal.indexOf(index)]!.push(i);
    }
    if (owned) {
      remap.set(i, ids.length);
      ids.push(i);
      error = Math.max(error, Math.abs(total - 1));
    }
  }
  expect(error).toBeLessThan(0.00001);
  expect(ids.length).toBeGreaterThanOrEqual(1685);
  const faces: number[] = [],
    index = g.index!.array;
  for (let i = 0; i < index.length; i += 3) {
    const face = [0, 1, 2].map((k) => remap.get(index[i + k]!));
    if (face.every((x): x is number => x !== undefined)) faces.push(...face);
  }
  const geo = new BufferGeometry();
  const positions = new Float32BufferAttribute(new Float32Array(ids.length * 3), 3),
    normals = positions.clone();
  geo.setAttribute('position', positions);
  geo.setAttribute('normal', normals);
  geo.setIndex(faces);
  const mesh = new Mesh(geo),
    p = new Vector3(),
    dir = new Vector4();
  function check(band?: Mesh) {
    for (const [k, i] of ids.entries()) {
      skin.getVertexPosition(i, p);
      positions.setXYZ(k, p.x, p.y, p.z);
      skin.applyBoneTransform(i, dir.set(n.getX(i), n.getY(i), n.getZ(i), 0)).normalize();
      normals.setXYZ(k, dir.x, dir.y, dir.z);
    }
    expect(inspectMeshQuality(geo).folded).toBe(0);
    expect(inspectCrossings(mesh).count).toBe(0);
    if (!band) return;
    const ap = band.geometry.getAttribute('position'),
      offset = ap.count - 4 * (strapSteps + 1);
    const all = new Float32BufferAttribute(new Float32Array(positions.array.length + (ap.count - offset) * 3), 3);
    all.array.set(positions.array);
    const transform = skin.matrixWorld.clone().invert().multiply(band.matrixWorld);
    for (let j = offset; j < ap.count; j++) {
      p.fromBufferAttribute(ap, j);
      expect(band.geometry.boundingBox!.containsPoint(p)).toBe(true);
      p.applyMatrix4(transform);
      all.setXYZ(j - offset + ids.length, p.x, p.y, p.z);
    }
    geo.setAttribute('position', all);
    geo.setIndex(faces.concat(Array.from(band.geometry.index!.array.slice(-24 * strapSteps), (i) => i - offset + ids.length)));
    expect(inspectCrossings(mesh).count).toBe(0);
    geo.setAttribute('position', positions);
    geo.setIndex(faces);
  }
  function tips() {
    const frame = wrist.matrixWorld.clone().invert().multiply(skin.matrixWorld);
    return pads.map((vertices) => {
      expect(vertices.length).toBeGreaterThan(10);
      const centre = new Vector3();
      for (const v of vertices) centre.add(skin.getVertexPosition(v, p));
      centre.divideScalar(vertices.length).applyMatrix4(frame);
      return new Vector3(centre.dot(across), centre.dot(forward), centre.dot(normal));
    });
  }
  return {
    check,
    tips,
    dispose() {
      geo.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
      else mesh.material.dispose();
    },
  };
}

describe('Fitted hand articulation', () => {
  it.each([{}, { handPct: '80', frameBlendPct: '100' }, { handPct: '120', frameBlendPct: '-100' }])(
    'mirrors both palms through opposition and closure for %j',
    (look) => {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec(look, { age: 32, dressState: 'clothed' }), render);
      const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
      const left = palm(skin, 'l'),
        right = palm(skin, 'r');
      try {
        rig.applyPose(BUILTIN_POSES['squat-stand']!);
        let t = 0;
        for (const pose of ['open', 'pinch', 'fist', 'point', 'peace', 'relaxed'] as const) {
          rig.setAnimationState!({ bodyLoop: 'pose-static', leftHandPose: pose, rightHandPose: pose });
          for (let i = 1; i <= 30; i++) {
            rig.update(1 / 60, (t += 1 / 60));
            if (i !== 4 && i !== 30) continue;
            rig.root.updateMatrixWorld(true);
            left.check();
            right.check();
            const l = left.tips(),
              r = right.tips();
            for (let j = 0; j < l.length; j++) expect(l[j]!.distanceTo(r[j]!)).toBeLessThan(0.001);
            if (i === 30 && pose === 'pinch') expect(l[0]!.distanceTo(l[1]!)).toBeLessThan(0.064);
          }
        }
      } finally {
        left.dispose();
        right.dispose();
        rig.dispose();
      }
    },
  );
  it.each(['left', 'right'] as const)('fits the band to the %s hand and releases the pad', (hand) => {
    const side = hand === 'left' ? 'l' : 'r',
      other = hand === 'left' ? 'r' : 'l';
    const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
    const rig = buildProceduralAnimeRig(
      {
        ...rigPaletteFromVisualSpec({ handPct: side === 'l' ? '80' : '120', topStyle: 'blazer' }, { age: 32, dressState: 'clothed' }),
        handlingBag: { profile, stowed: false },
      },
      render,
    );
    const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
    const owned = palm(skin, side);
    const pad = rig.root.getObjectByName(side + 'HandPad')!;
    try {
      expect(rig.root.getObjectByName(other + 'HandPad')).toBeUndefined();
      const d = rig.dressing!;
      let time = 0;
      const tick = (dt: number) => {
        rig.update(dt, (time += dt));
        rig.root.updateMatrixWorld(true);
      };
      for (let i = 0; i < 4; i++) tick(0.05);
      d.handle!('worn', 0.8, () => {});
      for (let i = 0; i < 49; i++) tick(profile.seconds / 44);
      expect(d.held).toBe(true);
      owned.check(d.movingMesh!);
      expect(pad.position.length()).toBeGreaterThan(0);
      expect(pad.position.length()).toBeLessThan(0.02);
      d.cancel();
      tick(0.05);
      expect(pad.position.length()).toBe(0);
    } finally {
      owned.dispose();
      rig.dispose();
    }
  });
});
