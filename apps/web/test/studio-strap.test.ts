import { describe, it, expect } from 'vitest';
import { Line3, MeshBasicMaterial, Triangle, BufferGeometry, Float32BufferAttribute, Box3, Mesh, Ray, Vector3 as V } from 'three';
import { handlingProfile, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { bagMesh, fittedBag } from '../src/lib/rig3d/shoulder-bag';
import { createStrapContact, strapSteps } from '../src/lib/rig3d/strap-contact';
import { render } from './port-test-utils';

const count = (strapSteps + 1) * 4;
// Independent of the solver. Test the four longitudinal rails against
// actual skinned triangles, including both windings of the sleeve.
function crosses(shell: Mesh, bag: Mesh, volumes: Box3[] = []) {
  const p = bag.geometry.getAttribute('position');
  const rails = Array.from({ length: count }, (_, i) => new V().fromBufferAttribute(p, p.count - count + i));
  const box = new Box3().setFromPoints(rails);
  const local = bag.matrixWorld.clone().invert().multiply(shell.matrixWorld);
  const points = Array.from({ length: shell.geometry.getAttribute('position').count }, (_, i) =>
    shell.getVertexPosition(i, new V()).applyMatrix4(local),
  );
  const index = shell.geometry.index!.array,
    triangle = new Box3(),
    ray = new Ray(),
    hit = new V();
  for (let i = 0; i < index.length; i += 3) {
    const a = points[index[i]!]!,
      b = points[index[i + 1]!]!,
      c = points[index[i + 2]!]!;
    triangle.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
    if (volumes.some((volume) => volume.intersectsBox(triangle) && volume.intersectsTriangle(new Triangle(a, b, c)))) return true;
    if (!box.intersectsBox(triangle)) continue;
    for (let k = 4; k < rails.length; k++) {
      ray.origin.copy(rails[k - 4]!);
      const length = ray.direction.subVectors(rails[k]!, ray.origin).lengthSq();
      ray.direction.normalize();
      if (ray.intersectTriangle(a, b, c, false, hit) && hit.distanceToSquared(ray.origin) <= length) return true;
    }
  }
  return false;
}

describe('Shoulder contact', () => {
  it.each(['canvas-tote', 'messenger-bag'] as const)('clears the shell through walk, lift and return for %s', (item) => {
    const profile = handlingProfile(item);
    const rig = buildProceduralAnimeRig({ ...rigPaletteFromVisualSpec({ topStyle: 'parka' }), handlingBag: { profile, stowed: false } }, render);
    try {
      const d = rig.dressing!,
        moving = d.movingMesh!;
      const worn = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
      const shell = rig.root.getObjectByName('torso_clothing') as Mesh;
      const p = worn.geometry.getAttribute('position');
      const original = p.array.slice();
      const last = (p.count - 4) * 3;
      let clock = 0;
      function run(n: number, dt = 0.05) {
        for (let i = 0; i < n; i++) {
          clock += dt;
          rig.update(dt, clock);
          if (i % 5 !== 0 && i !== n - 1) continue;
          rig.root.updateMatrixWorld(true);
          const bag = worn.visible ? worn : moving;
          expect(bag.visible).toBe(true);
          expect(bag.geometry.getAttribute('position')).toBe(p);
          expect(crosses(shell, bag)).toBe(false);
          const start = (p.count - count) * 3;
          for (const j of [start, last]) {
            // The seam is attached to the rigid hardware in either pose.
            expect(p.array[j]).toBeCloseTo(original[j]!, 6);
            expect(p.array[j + 1]).toBeCloseTo(original[j + 1]!, 6);
            expect(p.array[j + 2]).toBeCloseTo(original[j + 2]!, 6);
          }
        }
      }
      run(4);
      rig.setAnimationState?.({ bodyLoop: 'walk' });
      run(24);
      expect(p.array.slice(-count * 3)).not.toEqual(original.slice(-count * 3));
      expect(p.array.slice(0, -count * 3)).toEqual(original.slice(0, -count * 3));
      rig.setAnimationState?.({ bodyLoop: 'idle' });
      run(6);
      d.handle!('worn', 0.8, () => {});
      run(44, profile.seconds / 44);
      run(6);
      expect(d.held).toBe(true);
      d.decide!('return');
      run(44, profile.seconds / 44);
      run(4);
      expect(worn.visible).toBe(true);
      expect(d.active).toBe(false);
    } finally {
      rig.dispose();
    }
  });
  it('recomputes from the authored loop without drift and releases a hidden shell', () => {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle: 'blazer' }), render);
    const shell = rig.root.getObjectByName('torso_clothing') as import('three').SkinnedMesh;
    const bones = shell.skeleton.bones;
    const rest = bones.map((b) => b.getWorldPosition(new V()));
    const { mesh, contact } = fittedBag(rig.root, bones, rest, handlingProfile('canvas-tote'));
    try {
      const p = mesh.geometry.getAttribute('position');
      const sample = () => [...mesh.matrixWorld.elements, ...p.array.slice(-3 * count)];
      contact();
      const first = sample();
      for (let i = 0; i < 8; i++) contact();
      expect(sample()).toEqual(first);
      shell.visible = false;
      contact();
      expect(sample()).not.toEqual(first);
      shell.visible = true;
      contact();
      expect(sample()).toEqual(first);
      expect(mesh.geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
    } finally {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      rig.dispose();
    }
  });
  it('updates an ordinary worn bag in a transformed room without a dressing action', () => {
    const profile = handlingProfile('messenger-bag');
    const rig = buildProceduralAnimeRig({ ...rigPaletteFromVisualSpec({ topStyle: 'jacket' }), wornBag: profile }, render);
    try {
      const bag = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
      const p = bag.geometry.getAttribute('position');
      const initial = p.array.slice(-3 * count);
      rig.root.position.set(3, 0.5, -2);
      rig.root.rotation.y = 1.2;
      rig.root.updateMatrixWorld(true);
      rig.setAnimationState?.({ bodyLoop: 'walk' });
      for (let i = 1; i <= 6; i++) rig.update(0.05, i * 0.05);
      rig.root.updateMatrixWorld(true);
      expect(p.array.slice(-3 * count)).not.toEqual(initial);
      expect(crosses(rig.root.getObjectByName('torso_clothing') as Mesh, bag)).toBe(false);
    } finally {
      rig.dispose();
    }
  });
});

// The centreline belongs to the visible mesh. Measure the budget relative
// to the authored loop at the same lift, independent of local pose changes.
function bagVolumes({ width: w, height: h }: { width: number; height: number }) {
  return [
    new Box3(new V(-w * 0.5, 0, -0.0535), new V(w * 0.5, h, 0.0535)),
    ...[-1, 1].map((s) => new Box3().setFromCenterAndSize(new V(s * w * 0.44, h - 0.011, 0), new V(0.032, 0.033, 0.038))),
  ];
}

function loopLength(p: import('three').BufferAttribute | import('three').InterleavedBufferAttribute) {
  let total = 0;
  const last = new V(),
    current = new V();
  for (let i = 0; i <= strapSteps; i++) {
    const start = p.count - count + i * 4;
    current.fromBufferAttribute(p, start).lerp(new V().fromBufferAttribute(p, start + 2), 0.5);
    if (i) total += current.distanceTo(last);
    last.copy(current);
  }
  return total;
}

describe('Shoulder bag reach and strap length', () => {
  it.each([
    ['canvas-tote', '110', '90'],
    ['messenger-bag', '90', '112'],
  ] as const)('clears the moving %s buckles and case, including the dance transition', (item, heightPct, shoulderPct) => {
    const profile = handlingProfile(item);
    const rig = buildProceduralAnimeRig(
      { ...rigPaletteFromVisualSpec({ topStyle: 'blazer', heightPct, shoulderPct }), handlingBag: { profile, stowed: false } },
      render,
    );
    const bag = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
    const shell = rig.root.getObjectByName('torso_clothing') as Mesh;
    const p = bag.geometry.getAttribute('position');
    const authored = bagMesh(profile);
    try {
      authored.shape(profile.strap, -(p.getZ(p.count - count + 80) + p.getZ(p.count - count + 82)) * 0.5);
      const rest = loopLength(authored.mesh.geometry.getAttribute('position'));
      const volumes = bagVolumes(profile);
      let elapsed = 0;
      const advance = (dt: number) => {
        elapsed += dt;
        rig.update(dt, elapsed);
      };
      for (let i = 0; i < 4; i++) advance(0.05);
      rig.setAnimationState?.({ bodyLoop: 'walk' });
      for (let i = 0; i < 120; i++) advance(1 / 60);
      rig.setAnimationState?.({ bodyLoop: 'dance' });
      for (let i = 0; i < 120; i++) {
        advance(1 / 60);
        expect(loopLength(p)).toBeLessThanOrEqual(rest * 1.08001);
        if (i % 10 === 0) {
          rig.root.updateMatrixWorld(true);
          expect(crosses(shell, bag, volumes)).toBe(false);
        }
      }
    } finally {
      authored.mesh.geometry.dispose();
      authored.mesh.material.dispose();
      rig.dispose();
    }
  });

  it.each([
    ['left', undefined],
    ['right', undefined],
    ['right', { heightPct: '87', shoulderPct: '90', upperArmLenPct: '85', forearmLenPct: '115', handPct: '80' }],
    ['left', { heightPct: '114', shoulderPct: '114', upperArmLenPct: '115', forearmLenPct: '85', handPct: '120' }],
  ] as const)('grips a short loop with the %s palm (%j) without stretching bones or crossing the blazer', (hand, proportions) => {
    const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
    const rig = buildProceduralAnimeRig(
      { ...rigPaletteFromVisualSpec({ topStyle: 'blazer', ...proportions }), handlingBag: { profile, stowed: false } },
      render,
    );
    const d = rig.dressing!,
      shell = rig.root.getObjectByName('torso_clothing') as import('three').SkinnedMesh;
    const worn = rig.root.getObjectByName('worn_shoulder_bag') as Mesh;
    const first = hand === 'left' ? 6 : 10;
    const arm = shell.skeleton.bones.slice(first, first + 3);
    const knuckle = rig.root.getObjectByName(hand === 'left' ? 'lMiddle1' : 'rMiddle1')!;
    const lengths = arm.map((b) => b.position.length());
    const volumes = bagVolumes(profile);
    try {
      let time = 0;
      const dt = profile.seconds / 44;
      const step = () => rig.update(dt, (time += dt));
      for (let i = 0; i < 4; i++) step();
      for (const back of [false, true]) {
        if (back) d.decide!('return');
        else d.handle!('worn', 0.8, () => {});
        for (let i = 1; i <= 44; i++) {
          step();
          rig.root.updateMatrixWorld(true);
          const bag = worn.visible ? worn : d.movingMesh!;
          expect(bag.visible).toBe(true);
          expect(arm.map((b) => b.position.length())).toEqual(lengths);
          if (i % 2 === 0) expect(crosses(shell, bag, volumes)).toBe(false);
          if ((back ? 44 - i : i) < 11) continue;
          const p = bag.geometry.getAttribute('position');
          const j = p.count - count + 2 * strapSteps;
          const bridge = new V()
            .fromBufferAttribute(p, j)
            .lerp(new V().fromBufferAttribute(p, j + 2), 0.5)
            .applyMatrix4(bag.matrixWorld);
          const wrist = arm[2]!.getWorldPosition(new V());
          const palm = wrist.clone().lerp(knuckle.getWorldPosition(new V()), 0.82);
          // The hand follows the bridge after the strap clears the shoulder.
          if (!proportions) expect(palm.distanceTo(bridge)).toBeLessThan(0.004);
          // A long upper arm may grip the front of the loop.
          const line = new Line3();
          let gap = Infinity;
          for (let k = p.count - count; k < p.count; k += 4) {
            line.start.copy(line.end);
            line.end
              .fromBufferAttribute(p, k)
              .lerp(new V().fromBufferAttribute(p, k + 2), 0.5)
              .applyMatrix4(bag.matrixWorld);
            if (k > p.count - count) gap = Math.min(gap, line.closestPointToPoint(palm, true, new V()).distanceTo(palm));
          }
          expect(gap).toBeLessThan(0.03);
          expect(palm.sub(wrist).angleTo(wrist.sub(arm[1]!.getWorldPosition(new V())))).toBeLessThan(Math.PI / 2 + 0.001);
        }
        for (let i = 0; i < 6; i++) step();
        expect(d.held).toBe(!back);
      }
      d.handle!('worn', 0.8, () => {});
      for (let i = 0; i < 16; i++) step();
      d.cancel();
      step();
      expect(worn.visible).toBe(true);
      expect(d.movingMesh!.visible).toBe(false);
      expect(d.active).toBe(false);
    } finally {
      rig.dispose();
    }
  });
  it('keeps an external hand target in charge, then restores bag guidance when it is released', () => {
    const palette = rigPaletteFromVisualSpec({ topStyle: 'jacket' });
    const withBag = buildProceduralAnimeRig({ ...palette, wornBag: handlingProfile('canvas-tote') }, render);
    const plain = buildProceduralAnimeRig(palette, render);
    const hand = (rig: typeof plain, name: string) => rig.root.getObjectByName(name)!.getWorldPosition(new V());
    try {
      for (const rig of [withBag, plain]) {
        rig.setAnimationState?.({ bodyLoop: 'dance' });
        rig.setHandIkTarget!('left', new V(0.5, 1.02, 0.32));
        for (let i = 0; i < 10; i++) rig.update(0.05, (i + 1) * 0.05);
      }
      expect(hand(withBag, 'lHand').distanceTo(hand(plain, 'lHand'))).toBeLessThan(1e-6);
      for (const rig of [withBag, plain]) rig.setHandIkTarget!('left', null);
      let guided = 0;
      for (let i = 0; i < 32; i++) {
        for (const rig of [withBag, plain]) rig.update(0.05, (i + 11) * 0.05);
        expect(hand(withBag, 'rHand').distanceTo(hand(plain, 'rHand'))).toBeLessThan(1e-6);
        guided = Math.max(guided, hand(withBag, 'lHand').distanceTo(hand(plain, 'lHand')));
      }
      expect(guided).toBeGreaterThan(0.02);
    } finally {
      withBag.dispose();
      plain.dispose();
    }
  });

  it('bounds deformation with a short custom loop under an extreme contact load', () => {
    const profile = { ...handlingProfile('canvas-tote'), strap: 0.22, width: 0.23 };
    const authored = bagMesh(profile);
    const { mesh } = authored;
    const p = mesh.geometry.getAttribute('position');
    const rest = loopLength(p);
    const shell = new Mesh(
      new BufferGeometry().setAttribute(
        'position',
        new Float32BufferAttribute([0.055, profile.height + profile.strap + 0.112, 0, 0.09, profile.height + profile.strap + 0.11, 0], 3),
      ),
      new MeshBasicMaterial(),
    );
    try {
      const solve = createStrapContact([shell], 1, profile.width);
      const { shifts, raise } = solve(mesh, authored.rest, 1, 0);
      authored.write(shifts);
      expect(raise).toBeGreaterThan(0);
      expect(loopLength(p)).toBeGreaterThan(rest);
      expect(loopLength(p)).toBeLessThanOrEqual(rest * 1.08001);
      for (const end of [0, strapSteps]) expect(shifts[end]!.length()).toBeLessThan(1e-6);
    } finally {
      mesh.geometry.dispose();
      mesh.material.dispose();
      shell.geometry.dispose();
      shell.material.dispose();
    }
  });
});
