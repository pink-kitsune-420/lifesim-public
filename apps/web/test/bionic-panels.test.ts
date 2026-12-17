import * as T from 'three';
import { it, expect } from 'vitest';
import { decodeMark, encodeMark, rigPaletteFromVisualSpec, resolveArtStyle, BUILTIN_POSES } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { skinPoint } from '../src/lib/rig3d/skin-pick';

const preset = {
  leftArmSlot: 'bionic-chrome',
  rightArmSlot: 'synth-skin',
  leftLegSlot: 'crystal-prosthetic',
  rightLegSlot: 'bionic-matte',
  handsSlot: 'chitin-armor',
  feetSlot: 'translucent-acrylic',
  torsoChassisSlot: 'bionic-chrome',
  spineExoskeletonSlot: 'bionic-matte',
} as const;
const rigAt = (heightPct: string) =>
  buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ ...preset, heightPct }, { age: 24, dressState: 'basewear' }),
    resolveArtStyle('soft-anime-cel').render,
  );

it.each(['82', '100', '118'])('fits and skins all eight slots with consistent bind winding at height %s', (height) => {
  const rig = rigAt(height);
  try {
    let count = 0,
      min = Infinity,
      error = 0,
      aspect = 0;
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3(),
      n = new T.Vector3(),
      tmp = new T.Vector3();
    rig.root.traverse((obj) => {
      if (!(obj instanceof T.Mesh) || !obj.name.startsWith('bionic_')) return;
      count++;
      expect(obj).toBeInstanceOf(T.SkinnedMesh);
      const g: T.BufferGeometry = obj.geometry;
      const p = g.getAttribute('position'),
        w = g.getAttribute('skinWeight'),
        norm = g.getAttribute('normal'),
        idx = g.index!.array;
      expect(idx.length).toBeGreaterThan(0);
      for (let i = 0; i < p.count; i++) error = Math.max(error, Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1));
      for (let k = 0; k < idx.length; k += 3) {
        const i = idx[k]!,
          j = idx[k + 1]!,
          l = idx[k + 2]!;
        a.fromBufferAttribute(p, i);
        b.fromBufferAttribute(p, j);
        c.fromBufferAttribute(p, l);
        const longest = Math.max(a.distanceToSquared(b), a.distanceToSquared(c), b.distanceToSquared(c));
        n.fromBufferAttribute(norm, i).add(tmp.fromBufferAttribute(norm, j)).add(tmp.fromBufferAttribute(norm, l));
        const cross = b.sub(a).cross(c.sub(a));
        min = Math.min(min, cross.dot(n));
        aspect = Math.max(aspect, (0.8660254 * longest) / cross.length());
      }
    });
    expect(count).toBe(48);
    expect(min).toBeGreaterThan(0);
    expect(error).toBeLessThan(1e-6);
    expect(aspect).toBeLessThan(40);
  } finally {
    rig.dispose();
  }
});

it('keeps a saved plate mark attached to its rest face during elbow and knee correction', () => {
  const rig = rigAt('118');
  try {
    const get = (key: string) => rig.root.getObjectByName('bionic_' + key) as T.SkinnedMesh;
    function save(mesh: T.SkinnedMesh) {
      const [a, b, c] = mesh.geometry.index!.array;
      const hit = skinPoint({
        object: mesh,
        point: new T.Vector3(),
        distance: 0,
        faceIndex: 0,
        face: { a: a!, b: b!, c: c!, normal: new T.Vector3(), materialIndex: 0 },
        barycoord: new T.Vector3(0.25, 0.5, 0.25),
      })!;
      expect(hit.anchor?.part).toBe('plate');
      const encoded = encodeMark({ ...hit, kind: 'laceration', size: 120, angle: 359, color: '#562255', days: 730 });
      expect(encoded.length).toBeLessThanOrEqual(48);
      expect(encodeMark(decodeMark(encoded)!)).toBe(encoded);
      return encoded;
    }
    const parts = ['l_forearm', 'l_elbow_joint', 'r_knee_joint', 'torso_sternum_core', 'spine_vertebra_1'].map(get);
    const marks = parts.map(save);
    const joints = parts.slice(1, 3);
    const baseline = joints.map((mesh) => mesh.geometry.getAttribute('position').array.slice());
    rig.applyPose(BUILTIN_POSES['sprint-left']!);
    for (let i = 0; i < 8; i++) rig.update(1 / 60, i / 60);
    expect(parts.map(save)).toEqual(marks);
    for (const [i, m] of joints.entries()) {
      const attr = m.geometry.getAttribute('position');
      let max = 0;
      for (let j = 0; j < attr.array.length; j++) max = Math.max(max, Math.abs(attr.array[j]! - baseline[i]![j]!));
      expect(max).toBeGreaterThan(0.001);
    }
  } finally {
    rig.dispose();
  }
});
