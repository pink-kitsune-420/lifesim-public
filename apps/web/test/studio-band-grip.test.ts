import { describe, it, expect } from 'vitest';
import { Mesh, SkinnedMesh, Triangle, Vector3 as V } from 'three';
import { handlingProfile, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { strapSteps } from '../src/lib/rig3d/strap-contact';
import { render } from './port-test-utils';

// Independent of the contact solver. Probe the outermost skinned vertices
// of each digit against the actual triangles of the final animated loop.
function tipGaps(skin: SkinnedMesh, band: Mesh, side: string) {
  const { bones, boneInverses } = skin.skeleton;
  const p = skin.geometry.getAttribute('position'),
    weights = skin.geometry.getAttribute('skinWeight'),
    ids = skin.geometry.getAttribute('skinIndex');
  const attr = band.geometry.getAttribute('position'),
    index = band.geometry.index!;
  const triangles: Triangle[] = [];
  const corner = (i: number) => new V().fromBufferAttribute(attr, index.getX(i)).applyMatrix4(band.matrixWorld);
  for (let j = index.count - 24 * strapSteps; j < index.count; j += 3) triangles.push(new Triangle(corner(j), corner(j + 1), corner(j + 2)));
  const near = new V(),
    vertex = new V();
  return ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((name) => {
    const id = bones.findIndex((b) => b.name === side[0] + name + '2');
    const joint = new V().setFromMatrixPosition(boneInverses[id]!.clone().invert());
    const points = [];
    for (let i = 0; i < p.count; i++)
      for (let k = 0; k < 4; k++) {
        if (ids.getComponent(i, k) === id && weights.getComponent(i, k) > 0.8)
          points.push({ i, d: vertex.fromBufferAttribute(p, i).distanceToSquared(joint) });
      }
    let gap = Infinity;
    for (const { i } of points.sort((a, b) => b.d - a.d).slice(0, 12)) {
      skin.getVertexPosition(i, vertex).applyMatrix4(skin.matrixWorld);
      for (const t of triangles) gap = Math.min(gap, t.closestPointToPoint(vertex, near).distanceTo(vertex));
    }
    return gap;
  });
}
describe('Articulated band grip', () => {
  it.each([
    ['left', '80', 'fixed'],
    ['right', '120', 'fixed'],
    ['left', '80', 'sweep'],
    ['right', '120', 'sweep'],
  ] as const)('opposes the %s thumb and closes four fingers on a compact loop at hand scale %s (%s)', (hand, handPct, cadence) => {
    const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
    const rig = buildProceduralAnimeRig(
      { ...rigPaletteFromVisualSpec({ handPct, topStyle: 'blazer' }), handlingBag: { profile, stowed: false } },
      render,
    );
    try {
      const d = rig.dressing!,
        skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
      const moving = d.movingMesh!;
      const both = skin.skeleton.bones.filter((b) => /^[lr](Thumb|Index|Middle|Ring|Pinky)[12]$/.test(b.name));
      const owned = both.filter((b) => b.name[0] === hand[0]);
      expect(owned).toHaveLength(10);
      const snapshot = () => owned.map((b) => b.quaternion.clone());
      let clock = 0;
      function tick() {
        rig.update(0.05, (clock += 0.05));
        rig.root.updateMatrixWorld(true);
      }
      for (let i = 0; i < 4; i++) tick();
      const rest = snapshot(),
        lengths = owned.map((b) => b.position.length());
      const free = both.filter((b) => b.name[0] !== hand[0]),
        before = free.map((b) => b.quaternion.clone());
      d.handle!('worn', 0.8, () => {});
      let previous = snapshot();
      let peakStep = 0,
        approachStep = 0;
      const sweep = cadence === 'sweep';
      const dt = sweep ? profile.seconds / 44 : 0.05;
      for (let i = 0; i < (sweep ? 44 : 50); i++) {
        rig.update(dt, (clock += dt));
        rig.root.updateMatrixWorld(true);
        if (sweep && i < 10) {
          for (const [j, bone] of owned.entries()) approachStep = Math.max(approachStep, bone.quaternion.angleTo(previous[j]!));
        }
        if (sweep && i >= 10) {
          for (const [j, bone] of owned.entries()) peakStep = Math.max(peakStep, bone.quaternion.angleTo(previous[j]!));
        }
        previous = snapshot();
        expect(owned.map((b) => b.position.length())).toEqual(lengths);
        expect(owned.every((b) => Math.abs(b.quaternion.length() - 1) < 1e-5)).toBe(true);
      }
      // Sample the engaged lift at the same cadence as the surface clearance sweep.
      if (sweep) {
        // Check both sides of engagement so moving the same thumb snap
        // earlier in the reach cannot pass the seated-grip check.
        expect(approachStep).toBeLessThan(Math.PI / 4);
        expect(peakStep).toBeLessThan(0.46);
        for (let i = 0; i < 6; i++) tick();
      }
      expect(d.held).toBe(true);
      const gaps = tipGaps(skin, moving as Mesh, hand);
      expect(gaps[0]).toBeLessThan(0.009);
      expect(Math.max(...gaps)).toBeLessThan(0.018);
      expect(free.every((b, i) => b.quaternion.angleTo(before[i]!) < 0.0001)).toBe(true);
      const held = snapshot();
      expect(held.every((q, i) => q.angleTo(rest[i]!) > 0.08)).toBe(true);
      d.decide!('place');
      for (let i = 0; i < 35; i++) tick();
      expect(owned.every((b, i) => b.quaternion.angleTo(rest[i]!) < 0.01)).toBe(true);
    } finally {
      rig.dispose();
    }
  });
  it('yields to an external hand target during the lift and releases on cancellation', () => {
    const profile = handlingProfile('canvas-tote');
    const rig = buildProceduralAnimeRig({ ...rigPaletteFromVisualSpec({ topStyle: 'blazer' }), handlingBag: { profile, stowed: false } }, render);
    try {
      const d = rig.dressing!,
        thumb = rig.root.getObjectByName('lThumb2')!;
      let clock = 0;
      const tick = () => rig.update(0.05, (clock += 0.05));
      tick();
      const original = thumb.quaternion.clone();
      for (const external of [false, true]) {
        d.handle!('worn', 0.8, () => {});
        for (let i = 0; i < 19; i++) tick();
        expect(original.angleTo(thumb.quaternion)).toBeGreaterThan(0.3);
        if (external) rig.setHandIkTarget!('left', new V(0.3, 1, 0.5), 'open');
        else d.cancel();
        tick();
        expect(d.active).toBe(false);
        expect(d.movingMesh!.visible).toBe(false);
        rig.setHandIkTarget!('left', null);
        for (let i = 0; i < 12; i++) tick();
        expect(original.angleTo(thumb.quaternion)).toBeLessThan(0.001);
      }
    } finally {
      rig.dispose();
    }
  });
});
