import { expect, it } from 'vitest';
import { Ray, Vector3, Mesh, SkinnedMesh, InstancedMesh } from 'three';
import { type CharacterVisualSpec, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, alignRigToFurniture, FURNITURE_PRESETS } from '../src/lib/rig3d';

function fixture(look: Partial<CharacterVisualSpec> = {}, styledProportions?: boolean) {
  const palette = rigPaletteFromVisualSpec(
    { topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers', ...look },
    { age: 24, dressState: 'clothed' },
  );
  const rig = buildProceduralAnimeRig(palette, resolveArtStyle('soft-anime-cel').render, { styledProportions });
  const { root } = rig;
  // Inspect the rendered triangle indices independently, including unskinned attachments.
  function measure(front = 0.21) {
    root.updateMatrixWorld(true);
    const point = new Vector3();
    let low = Infinity,
      seat = Infinity,
      hand = Infinity;
    root.traverseVisible((o) => {
      if (o instanceof InstancedMesh && o.count === 0) return;
      if (!(o instanceof Mesh) || !o.geometry.index || !o.name || o.name.includes('outline') || o.userData.isStageHelper) return;
      const ids = o.geometry.getAttribute('skinIndex');
      for (const i of new Set<number>(o.geometry.index.array)) {
        o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld);
        low = Math.min(low, point.y);
        if (!(o instanceof SkinnedMesh) || !ids) continue;
        const bone = o.skeleton.bones[ids.getX(i)]!.name;
        if (/^(hips|soft_glute[LR]|[lr]Thigh)$/.test(bone) && point.z - root.position.z < front) seat = Math.min(seat, point.y);
        if (/^r(Hand|Thumb|Index|Pinky|Ring|Middle)/.test(bone)) hand = Math.min(hand, point.y);
      }
    });
    return { low, seat, hand };
  }
  let t = 0;
  function settle() {
    for (let i = 0; i < 39; i++) rig.update(1 / 30, (t += 1 / 30));
  }
  return { rig, measure, settle };
}

it.each(['82', '100', '118'])('fits the seat, soles and worktop at %s percent height and lets go for a new hand target', (heightPct) => {
  const { rig, measure, settle } = fixture({ heightPct });
  try {
    for (const key of ['chair', 'desk-chair', 'counter'] as const) {
      const f = alignRigToFurniture(rig, key);
      settle();
      const m = measure();
      expect(Math.abs(m.low), key).toBeLessThan(0.001);
      if (f.seatHeightM) expect(Math.abs(m.seat - f.seatHeightM), key).toBeLessThan(0.001);
      if (f.surfaceHeightM) expect(Math.abs(m.hand - f.surfaceHeightM), key).toBeLessThan(0.002);
    }
    rig.setHandIkTarget!('right', new Vector3(-0.23, 1.42, 0.2));
    settle();
    expect(measure().hand).toBeGreaterThan(1.05);
    const custom = { ...FURNITURE_PRESETS.chair, positionOffset: [0.12, 0.22, 0.16] as [number, number, number], facingYawRad: 0.8 };
    alignRigToFurniture(rig, custom);
    rig.update(1 / 60, 5.22);
    expect(rig.root.position.toArray()).toEqual(custom.positionOffset);
    expect(rig.root.rotation.y).toBeCloseTo(custom.facingYawRad);
  } finally {
    rig.dispose();
  }
});

it.each(['angel', 'anthro-canine', 'anthro-equine'] as const)('supports the lowest visible surface of a reclining %s', (speciesModel) => {
  const { rig, measure, settle } = fixture({ speciesModel });
  try {
    const bed = alignRigToFurniture(rig, 'bed');
    for (let i = 0; i < 2; i++) {
      settle();
      expect(Math.abs(measure().low - bed.seatHeightM)).toBeLessThan(0.001);
    }
  } finally {
    rig.dispose();
  }
});

it('transfers between supports without snapping the root or retaining the last lift', () => {
  const { rig, measure, settle } = fixture({ heightPct: '118' });
  try {
    const hips = rig.root.getObjectByName('hips')!;
    alignRigToFurniture(rig, 'desk-chair');
    settle();
    let y = hips.position.y,
      t = 1.3;
    for (const key of ['bed', 'floor'] as const) {
      alignRigToFurniture(rig, key);
      for (let i = 0; i < 60; i++) {
        rig.update(1 / 60, (t += 1 / 60));
        expect(Math.abs(hips.position.y - y)).toBeLessThan(0.05);
        y = hips.position.y;
      }
      expect(Math.abs(measure().low - FURNITURE_PRESETS[key].seatHeightM)).toBeLessThan(0.001);
    }
  } finally {
    rig.dispose();
  }
});

it('rests a short anime body on the seat behind its front edge, not on the lip', () => {
  // Longer anime shins roll the feet less; the thigh then slopes down to the knee.
  const { rig, measure, settle } = fixture({ heightPct: '82' }, true);
  try {
    for (const key of ['chair', 'desk-chair'] as const) {
      const f = alignRigToFurniture(rig, key);
      settle();
      expect(Math.abs(measure().low), key).toBeLessThan(0.001);
      expect(Math.abs(measure(0.18).seat - f.seatHeightM), key).toBeLessThan(0.001);
    }
  } finally {
    rig.dispose();
  }
});

it.each(['82', '100', '118'])('keeps soles down while sitting and brings the hand along with the torso at %s percent height', (heightPct) => {
  const { rig, settle } = fixture({ heightPct });
  const joint = (name: string) => rig.root.getObjectByName(name)!.getWorldPosition(new Vector3());
  try {
    alignRigToFurniture(rig, 'floor');
    settle();
    let t = 1.3;
    for (const key of ['desk-chair', 'bed', 'counter'] as const) {
      let wrist = joint('rHand'),
        hip = joint('hips');
      const preset = alignRigToFurniture(rig, key);
      for (let i = 0; i < 66; i++) {
        rig.update(1 / 60, (t += 1 / 60));
        const nextWrist = joint('rHand'),
          nextHip = joint('hips');
        expect(nextHip.distanceTo(hip)).toBeLessThan(0.04);
        expect(nextWrist.distanceTo(wrist)).toBeLessThan(0.07);
        if (key === 'desk-chair') expect(Math.abs(rig.getPosedSoleY!()!)).toBeLessThan(0.001);
        wrist = nextWrist;
        hip = nextHip;
      }
      if (!preset.surfaceHeightM) continue;
      // A touching thumb can leave the whole palm suspended above the table.
      const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
      const ids = skin.geometry.getAttribute('skinIndex'),
        p = new Vector3();
      let palm = Infinity;
      for (const i of new Set<number>(skin.geometry.index!.array)) {
        if (skin.skeleton.bones[ids.getX(i)]!.name !== 'rHand') continue;
        palm = Math.min(palm, skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld).y);
      }
      expect(Math.abs(palm - preset.surfaceHeightM)).toBeLessThan(0.003);
    }
  } finally {
    rig.dispose();
  }
});

it.each(['human', 'angel', 'anthro-canine', 'anthro-equine'] as const)(
  'steps between floor and desk without dragging the supporting foot on %s',
  (speciesModel) => {
    const { rig, settle } = fixture({ speciesModel });
    const foot = (side: string) => {
      const toe = rig.root.getObjectByName(side + 'Toe')!;
      return [toe.getWorldPosition(new Vector3()), toe.localToWorld(new Vector3(0, -0.05, 0.06))];
    };
    try {
      alignRigToFurniture(rig, 'floor');
      settle();
      let time = 1.3;
      for (const key of ['desk-chair', 'floor'] as const) {
        const first = key === 'desk-chair' ? 'l' : 'r';
        const second = first === 'l' ? 'r' : 'l';
        const start = foot(first)[0]!;
        alignRigToFurniture(rig, key);
        for (const [swing, plant] of [
          [first, second],
          [second, first],
        ] as const) {
          const lock = foot(plant);
          const origin = foot(swing)[0]!;
          let peak = origin.y;
          for (let n = 0; n < 14; n++) {
            rig.update(1 / 30, (time += 1 / 30));
            peak = Math.max(peak, foot(swing)[0]!.y);
            if (n < 12)
              foot(plant).forEach((p, i) => {
                const a = lock[i]!;
                expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeLessThan(0.001);
              });
          }
          const landing = foot(swing)[0]!;
          expect(peak - Math.max(origin.y, landing.y)).toBeGreaterThan(0.025);
          expect(Math.abs(landing.z - origin.z)).toBeGreaterThan(0.25);
        }
        for (let n = 0; n < 10; n++) rig.update(1 / 30, (time += 1 / 30));
        expect(Math.abs(foot(first)[0]!.z - start.z)).toBeGreaterThan(0.25);
      }
    } finally {
      rig.dispose();
    }
  },
);

it('reverses a partial step without lifting the support or accumulating height', () => {
  const { rig, settle } = fixture();
  try {
    alignRigToFurniture(rig, 'floor');
    settle();
    let t = 1.3;
    const ankle = () => rig.root.getObjectByName('lFoot')!.getWorldPosition(new Vector3());
    const rest = ankle();
    for (const [key, count] of [
      ['desk-chair', 15],
      ['floor', 10],
      ['desk-chair', 42],
      ['floor', 75],
    ] as const) {
      alignRigToFurniture(rig, key);
      for (let i = 0; i < count; i++) {
        const last = ankle();
        rig.update(1 / 60, (t += 1 / 60));
        expect(ankle().distanceTo(last)).toBeLessThan(0.04);
        expect(ankle().y - rest.y).toBeLessThan(0.12);
        expect(Math.abs(rig.getPosedSoleY!()!)).toBeLessThan(0.001);
      }
    }
    expect(Math.abs(ankle().z - rest.z)).toBeLessThan(0.02);
  } finally {
    rig.dispose();
  }
});

it.each(['82', '100', '118'])('clears the desk with both hands on entry and release at %s percent height', (heightPct) => {
  const { rig, settle } = fixture({ heightPct });
  try {
    const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
    const bones = skin.geometry.getAttribute('skinIndex');
    const ids = [...new Set<number>(skin.geometry.index!.array)].filter((i) =>
      /^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/.test(skin.skeleton.bones[bones.getX(i)]!.name),
    );
    const p = new Vector3();
    alignRigToFurniture(rig, 'floor');
    settle();
    let time = 1.3;
    const { surfaceHeightM, handRestTargetOffset } = FURNITURE_PRESETS['desk-chair'];
    // Use the actual wrist depth as the near edge of the test region.
    for (const key of ['desk-chair', 'floor'] as const) {
      alignRigToFurniture(rig, key);
      let low = Infinity;
      for (let n = 0; n < 36; n++) {
        rig.update(1 / 30, (time += 1 / 30));
        rig.root.updateMatrixWorld(true);
        for (const i of ids) {
          skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld);
          if (p.z >= handRestTargetOffset![2]) low = Math.min(low, p.y);
        }
      }
      expect(Number.isFinite(low)).toBe(true);
      expect(low).toBeGreaterThan(surfaceHeightM! - 0.001);
    }
  } finally {
    rig.dispose();
  }
});

it('rests the relaxed left hand on the desk and yields to gestures and explicit targets', () => {
  const { rig, settle } = fixture();
  const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
  const palm = () => {
    rig.root.updateMatrixWorld(true);
    const ids = skin.geometry.getAttribute('skinIndex'),
      p = new Vector3();
    let low = Infinity;
    for (const i of new Set<number>(skin.geometry.index!.array)) {
      if (skin.skeleton.bones[ids.getX(i)]!.name === 'lHand') low = Math.min(low, skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld).y);
    }
    return low;
  };
  try {
    const top = alignRigToFurniture(rig, 'desk-chair').surfaceHeightM!;
    settle();
    expect(Math.abs(palm() - top)).toBeLessThan(0.003);
    rig.setAnimationState!({ leftHandPose: 'fist' });
    settle();
    expect(palm()).toBeGreaterThan(top + 0.02);
    rig.setAnimationState!({ leftHandPose: 'relaxed' });
    rig.setHandIkTarget!('left', new Vector3(0.23, 1.15, 0.2));
    settle();
    expect(palm()).toBeGreaterThan(top + 0.25);
    rig.setHandIkTarget!('left', null);
    settle();
    expect(Math.abs(palm() - top)).toBeLessThan(0.003);
  } finally {
    rig.dispose();
  }
});

it('shares a low counter reach across the legs and torso on a tall rig', () => {
  const { rig, settle } = fixture({ heightPct: '118' });
  const joint = (name: string) => rig.root.getObjectByName(name)!.getWorldPosition(new Vector3());
  try {
    alignRigToFurniture(rig, 'floor');
    settle();
    alignRigToFurniture(rig, 'counter');
    settle();
    for (let i = 1; i <= 30; i++) {
      rig.update(1 / 30, 2.6 + i / 30);
      const wrist = joint('rHand');
      expect(
        joint('rMiddle1')
          .sub(wrist)
          .angleTo(wrist.sub(joint('rForearm'))),
      ).toBeLessThan(Math.PI / 4);
      expect(Math.abs(rig.getPosedSoleY!()!)).toBeLessThan(0.001);
    }
  } finally {
    rig.dispose();
  }
});

it('keeps a short knee on its arc when an early descent reverses', () => {
  const { rig, settle } = fixture({ heightPct: '82' });
  const knee = () => rig.root.getObjectByName('lShin')!.getWorldPosition(new Vector3());
  try {
    alignRigToFurniture(rig, 'floor');
    settle();
    let t = 1.3;
    for (const [key, n] of [
      ['desk-chair', 15],
      ['floor', 10],
      ['desk-chair', 60],
    ] as const) {
      alignRigToFurniture(rig, key);
      for (let i = 0; i < n; i++) {
        const prev = knee();
        rig.update(1 / 60, (t += 1 / 60));
        expect(knee().distanceTo(prev)).toBeLessThan(0.04);
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each(['human', 'angel'] as const)('keeps the visible %s rig in place when a seat changes the stage origin or yaw', (speciesModel) => {
  const { rig, settle } = fixture({ speciesModel });
  const joints = ['hips', 'lFoot', 'rFoot', 'lShin', 'rShin', 'lHand', 'rHand'].map((name) => rig.root.getObjectByName(name)!);
  const sample = () => joints.map((b) => b.getWorldPosition(new Vector3()));
  try {
    rig.setAnimationState!({ bodyLoop: 'idle' });
    settle();
    let t = 1.3;
    for (const key of ['couch', 'floor', 'chair', 'desk-chair', 'couch', 'chair'] as const) {
      let last = sample();
      const anchor = alignRigToFurniture(rig, key);
      expect(rig.root.position.z).toBe(anchor.positionOffset[2]);
      expect(rig.root.rotation.y).toBeCloseTo(anchor.facingYawRad);
      sample().forEach((p, i) => expect(p.distanceTo(last[i]!), key).toBeLessThan(1e-6));
      for (let frame = 1; frame <= 64; frame++) {
        if (frame === 12) alignRigToFurniture(rig, key);
        rig.update(1 / 60, (t += 1 / 60));
        const next = sample();
        next.forEach((p, i) => expect(p.distanceTo(last[i]!), key + ' ' + joints[i]!.name).toBeLessThan(frame === 1 ? 0.008 : 0.045));
        expect(Math.abs(rig.getPosedSoleY!()!)).toBeLessThan(0.001);
        last = next;
      }
    }
  } finally {
    rig.dispose();
  }
});

it('lifts one foot at a time during a seated turn and keeps the planted toe in world space', () => {
  const { rig, settle } = fixture();
  const tip = (side: string) => rig.root.getObjectByName(side + 'Toe')!.localToWorld(new Vector3(0, -0.04, 0.06));
  try {
    alignRigToFurniture(rig, 'desk-chair');
    settle();
    const start = tip('r');
    alignRigToFurniture(rig, 'couch');
    let t = 1.3;
    for (const [moving, fixed] of [
      ['l', 'r'],
      ['r', 'l'],
    ] as const) {
      const toe = tip(fixed),
        foot = tip(moving);
      let peak = foot.y;
      for (let i = 0; i < 29; i++) {
        rig.update(1 / 60, (t += 1 / 60));
        peak = Math.max(peak, tip(moving).y);
        const planted = tip(fixed);
        if (i < 24) expect(Math.hypot(planted.x - toe.x, planted.z - toe.z)).toBeLessThan(0.001);
      }
      expect(peak - foot.y).toBeGreaterThan(0.012);
    }
    expect(tip('r').distanceTo(start)).toBeGreaterThan(0.03);
  } finally {
    rig.dispose();
  }
});

it('keeps custom placement immediate and does not carry an earlier stage origin into a new alignment', () => {
  const { rig, settle } = fixture();
  try {
    alignRigToFurniture(rig, 'couch');
    settle();
    const hip = rig.root.getObjectByName('hips')!;
    const local = hip.position.clone();
    const custom = { ...FURNITURE_PRESETS.chair, positionOffset: [0.31, 0.18, -0.43] as [number, number, number], facingYawRad: 0.8 };
    alignRigToFurniture(rig, custom);
    expect(rig.root.position.toArray()).toEqual(custom.positionOffset);
    expect(hip.position.distanceTo(local)).toBeLessThan(1e-6);
    alignRigToFurniture(rig, 'floor');
    expect(hip.position.distanceTo(local)).toBeLessThan(1e-6);
    rig.root.position.set(-1, 0, 0.7);
    alignRigToFurniture(rig, 'chair');
    expect(hip.position.distanceTo(local)).toBeLessThan(1e-6);
  } finally {
    rig.dispose();
  }
});

it.each(['82', '100', '118'])('preserves the partial pose on a second desk reach at %s percent height', (heightPct) => {
  const { rig } = fixture({ heightPct });
  const joints = ['hips', 'lUpperArm', 'rUpperArm', 'lHand', 'rHand'].map((x) => rig.root.getObjectByName(x)!);
  const sample = () => joints.map((j) => j.getWorldPosition(new Vector3()));
  try {
    let t = 0;
    for (const [key, frames] of [
      ['floor', 78],
      ['couch', 16],
      ['floor', 10],
      ['chair', 39],
      ['desk-chair', 78],
      ['couch', 21],
      ['desk-chair', 23],
      ['floor', 78],
    ] as const) {
      const before = sample();
      alignRigToFurniture(rig, key);
      for (let i = 1; i <= frames; i++) {
        rig.update(1 / 60, (t += 1 / 60));
        if (i === 1 && t > 1) sample().forEach((p, j) => expect(p.distanceTo(before[j]!), key + ' ' + joints[j]!.name).toBeLessThan(0.006));
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each(['82', '100', '118'])('supports each relaxed hand on the drawn trousers at %s percent height', (heightPct) => {
  const { rig, settle } = fixture({ heightPct });
  try {
    alignRigToFurniture(rig, 'floor');
    settle();
    const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
    const fabric = rig.root.getObjectByName('thigh') as SkinnedMesh;
    const index = fabric.geometry.index!;
    const joints = skin.geometry.getAttribute('skinIndex');
    const ids = [...new Set<number>(skin.geometry.index!.array)].filter((i) =>
      /^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/.test(skin.skeleton.bones[joints.getX(i)]!.name),
    );
    const p = new Vector3(),
      hit = new Vector3(),
      ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
    for (const key of ['chair', 'couch'] as const) {
      alignRigToFurniture(rig, key);
      settle();
      rig.root.updateMatrixWorld(true);
      // Raycast the final garment independently of the contact grid.
      const vertices: Vector3[] = [];
      for (const i of new Set<number>(index.array)) vertices[i] = fabric.getVertexPosition(i, new Vector3()).applyMatrix4(fabric.matrixWorld);
      const gap = { l: Infinity, r: Infinity };
      for (const i of ids) {
        const side = skin.skeleton.bones[joints.getX(i)]!.name[0] as 'l' | 'r';
        skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld);
        ray.origin.set(p.x, 2, p.z);
        for (let k = 0; k < index.count; k += 3) {
          const a = vertices[index.getX(k)]!,
            b = vertices[index.getX(k + 1)]!,
            c = vertices[index.getX(k + 2)]!;
          if (p.x < Math.min(a.x, b.x, c.x) || p.x > Math.max(a.x, b.x, c.x)) continue;
          if (ray.intersectTriangle(a, b, c, false, hit)) gap[side] = Math.min(gap[side], p.y - hit.y);
        }
      }
      for (const distance of Object.values(gap)) {
        expect(distance, key).toBeGreaterThan(-0.001);
        expect(distance, key).toBeLessThan(0.005);
      }
    }
    const left = rig.root.getObjectByName('lHand')!,
      right = rig.root.getObjectByName('rHand')!;
    const rest = left.getWorldPosition(new Vector3()),
      other = right.getWorldPosition(new Vector3());
    rig.setAnimationState!({ leftHandPose: 'fist' });
    settle();
    expect(left.getWorldPosition(p).distanceTo(rest)).toBeGreaterThan(0.05);
    expect(right.getWorldPosition(p).distanceTo(other)).toBeLessThan(0.02);
    rig.setAnimationState!({ leftHandPose: 'relaxed' });
    rig.setHandIkTarget!('left', new Vector3(0.22, 1.16, 0.12));
    settle();
    expect(left.getWorldPosition(p).y).toBeGreaterThan(1);
    rig.setHandIkTarget!('left', null);
    settle();
    expect(left.getWorldPosition(p).distanceTo(rest)).toBeLessThan(0.02);
  } finally {
    rig.dispose();
  }
});

it.each([6, 18, 39, 60])('clears the worktop when interrupted at chair tick %i', (hold) => {
  const { rig, settle } = fixture({ heightPct: '82' });
  try {
    alignRigToFurniture(rig, 'floor');
    settle();
    let t = 1.3;
    alignRigToFurniture(rig, 'chair');
    for (let k = 0; k < hold; k++) rig.update(1 / 60, (t += 1 / 60));
    const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
    const attr = skin.geometry.getAttribute('skinIndex');
    const ids = [...new Set<number>(skin.geometry.index!.array)].filter((i) =>
      /^[lr](Hand|Thumb|Index|Middle|Ring|Pinky)/.test(skin.skeleton.bones[attr.getX(i)]!.name),
    );
    const p = new Vector3(),
      joints = ['lHand', 'rHand'].map((k) => rig.root.getObjectByName(k)!);
    const prev = joints.map((j) => j.getWorldPosition(new Vector3()));
    const desk = alignRigToFurniture(rig, 'desk-chair');
    let low = Infinity;
    for (let k = 1; k <= 60; k++) {
      rig.update(1 / 60, (t += 1 / 60));
      rig.root.updateMatrixWorld(true);
      joints.forEach((j, i) => {
        expect(j.getWorldPosition(p).distanceTo(prev[i]!)).toBeLessThan(k === 1 ? 0.006 : 0.045);
        prev[i]!.copy(p);
      });
      for (const i of ids) {
        skin.getVertexPosition(i, p).applyMatrix4(skin.matrixWorld);
        if (p.z >= desk.handRestTargetOffset![2]) low = Math.min(low, p.y);
      }
    }
    expect(low).toBeGreaterThan(desk.surfaceHeightM! - 0.001);
    expect(low).toBeLessThan(desk.surfaceHeightM! + 0.001);
  } finally {
    rig.dispose();
  }
});

it('eases each seated hand into and out of gestures, including an interrupted return', () => {
  const { rig, settle } = fixture();
  try {
    alignRigToFurniture(rig, 'chair');
    settle();
    let time = 1.3;
    const wrist = rig.root.getObjectByName('lHand')!,
      other = rig.root.getObjectByName('rHand')!;
    const p = new Vector3(),
      previous = wrist.getWorldPosition(new Vector3()),
      start = previous.clone(),
      fixed = other.getWorldPosition(new Vector3());
    for (const [pose, ticks] of [
      ['fist', 30],
      ['relaxed', 10],
      ['fist', 12],
      ['relaxed', 36],
    ] as const) {
      rig.setAnimationState!({ leftHandPose: pose });
      for (let i = 0; i < ticks; i++) {
        rig.update(1 / 60, (time += 1 / 60));
        expect(wrist.getWorldPosition(p).distanceTo(previous)).toBeLessThan(i === 0 ? 0.008 : 0.042);
        previous.copy(p);
        expect(other.getWorldPosition(p).distanceTo(fixed)).toBeLessThan(0.015);
      }
      if (ticks === 30) expect(previous.distanceTo(start)).toBeGreaterThan(0.1);
    }
    expect(previous.distanceTo(start)).toBeLessThan(0.015);
  } finally {
    rig.dispose();
  }
});

it.each(['82', '118'])('keeps the skirt clear of both bent knees at %s percent height', (heightPct) => {
  const { rig, settle } = fixture({ heightPct, bottomStyle: 'skirt' });
  try {
    const skin = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
    const cloth = rig.root.getObjectByName('skirt') as SkinnedMesh;
    const cut = cloth.geometry.index!,
      triangles = skin.geometry.index!,
      joints = skin.geometry.getAttribute('skinIndex');
    const leg = (i: number) => /^[lr](Thigh|Shin)$/.test(skin.skeleton.bones[joints.getX(i)]!.name);
    const ray = new Ray(),
      hit = new Vector3(),
      end = new Vector3();
    alignRigToFurniture(rig, 'floor');
    settle();
    alignRigToFurniture(rig, 'chair');
    for (const moving of [false, true]) {
      rig.fabric!.enable(moving);
      settle();
      rig.root.updateMatrixWorld(true);
      const points: Vector3[] = [];
      for (const i of new Set<number>(cut.array)) points[i] = cloth.getVertexPosition(i, new Vector3());
      const seen = new Set<number>();
      // Cast finite skin edges at the indexed cloth, independent of the fit.
      for (let j = 0; j < triangles.count; j++) {
        const a = triangles.getX(j),
          b = triangles.getX(j % 3 === 2 ? j - 2 : j + 1);
        if (!leg(a) || !leg(b)) continue;
        const key = Math.min(a, b) * joints.count + Math.max(a, b);
        if (seen.has(key)) continue;
        seen.add(key);
        const p = skin.getVertexPosition(a, ray.origin);
        skin.getVertexPosition(b, end);
        const len = end.distanceTo(p);
        if (len < 1e-8) continue;
        ray.direction.subVectors(end, p).divideScalar(len);
        const minX = Math.min(p.x, end.x),
          maxX = Math.max(p.x, end.x),
          minZ = Math.min(p.z, end.z),
          maxZ = Math.max(p.z, end.z);
        for (let f = 0; f < cut.count; f += 3) {
          const x = points[cut.getX(f)]!,
            y = points[cut.getX(f + 1)]!,
            z = points[cut.getX(f + 2)]!;
          if (maxX < Math.min(x.x, y.x, z.x) || minX > Math.max(x.x, y.x, z.x) || maxZ < Math.min(x.z, y.z, z.z) || minZ > Math.max(x.z, y.z, z.z))
            continue;
          if (ray.intersectTriangle(x, y, z, false, hit) && hit.distanceTo(p) > 1e-7)
            expect(hit.distanceTo(p), 'edge ' + a + '-' + b + ' / face ' + f / 3).toBeGreaterThanOrEqual(len - 1e-7);
        }
      }
      expect(seen.size).toBeGreaterThan(1000);
      expect(cut.count).toBeGreaterThan(2000);
      if (!moving) expect(rig.fabric!.stats.panels[0]!.layerSamples).toBe(0);
    }
  } finally {
    rig.dispose();
  }
});

it('keeps the supported pelvis stable as a loose skirt moves across the seat edge', () => {
  const { rig } = fixture({ heightPct: '82', bottomStyle: 'skirt' });
  try {
    const joints = ['hips', 'lHand', 'rHand'].map((id) => rig.root.getObjectByName(id)!);
    let t = 0,
      prev: Vector3[] = [];
    for (const key of ['floor', 'chair', 'desk-chair', 'couch'] as const) {
      alignRigToFurniture(rig, key);
      for (let i = 1; i <= 90; i++) {
        rig.update(1 / 60, (t += 1 / 60));
        const points = joints.map((b) => b.getWorldPosition(new Vector3()));
        if ((key === 'desk-chair' && i === 1) || (key === 'couch' && i > 65))
          points.forEach((p, k) => expect(p.distanceTo(prev[k]!), joints[k]!.name + ' ' + key + ' ' + i).toBeLessThan(0.006));
        prev = points;
      }
    }
  } finally {
    rig.dispose();
  }
});

it.each([false, true])('keeps the rear hem clear as a tall figure steps down to a chair with fabric motion %s', (moving) => {
  const { rig } = fixture({ heightPct: '118', bottomStyle: 'skirt' });
  try {
    rig.fabric!.enable(moving);
    const body = rig.root.getObjectByName('torso_skin') as SkinnedMesh;
    const skirt = rig.root.getObjectByName('skirt') as SkinnedMesh;
    const index = body.geometry.index!,
      weights = body.geometry.getAttribute('skinIndex');
    const rear = skirt.geometry.getAttribute('position');
    const cut = skirt.geometry.index!;
    const ids = [...new Set<number>(cut.array)];
    const hem = Math.min(...ids.map((i) => rear.getY(i)));
    const edges = [];
    for (let j = 0; j < cut.count; j++) {
      const a = cut.getX(j),
        b = cut.getX(j % 3 === 2 ? j - 2 : j + 1);
      if (a < b && (Math.min(rear.getY(a), rear.getY(b)) < hem + 0.03 || Math.max(Math.abs(rear.getX(a)), Math.abs(rear.getX(b))) > 0.13))
        edges.push([a, b] as const);
    }
    expect(edges.length).toBeGreaterThan(10);
    const ray = new Ray(),
      end = new Vector3(),
      hit = new Vector3();
    let time = 0;
    alignRigToFurniture(rig, 'floor');
    for (let i = 0; i < 78; i++) rig.update(1 / 60, (time += 1 / 60));
    alignRigToFurniture(rig, 'chair');
    for (let tick = 1; tick <= 48; tick++) {
      rig.update(1 / 60, (time += 1 / 60));
      if (tick < 33 || tick % 3) continue;
      rig.root.updateMatrixWorld(true);
      const points: Vector3[] = [];
      const vertex = (i: number) => (points[i] ??= body.getVertexPosition(i, new Vector3()));
      const faces = [];
      for (let j = 0; j < index.count; j += 3) {
        const i = index.getX(j);
        if (!/^[lr](Thigh|Shin)$/.test(body.skeleton.bones[weights.getX(i)]!.name)) continue;
        faces.push([vertex(i), vertex(index.getX(j + 1)), vertex(index.getX(j + 2))] as const);
      }
      expect(faces.length).toBeGreaterThan(100);
      for (const [a, b] of edges) {
        skirt.getVertexPosition(a, ray.origin);
        skirt.getVertexPosition(b, end);
        const length = end.distanceTo(ray.origin);
        if (length < 1e-7) continue;
        ray.direction.subVectors(end, ray.origin).divideScalar(length);
        for (const [p, q, r] of faces)
          if (ray.intersectTriangle(p, q, r, false, hit) && hit.distanceTo(ray.origin) > 1e-7)
            expect(hit.distanceTo(ray.origin), 'hem ' + a + '-' + b + ' at tick ' + tick).toBeGreaterThanOrEqual(length - 1e-7);
      }
    }
  } finally {
    rig.dispose();
  }
});
