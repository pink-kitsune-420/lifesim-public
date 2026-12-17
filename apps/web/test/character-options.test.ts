import { createStageShadow } from '../src/lib/rig3d/stage-shadow';
import * as T from 'three';
import { expect, it } from 'vitest';
import { rigPaletteFromVisualSpec, visualSpecFromCharacter, type CharacterVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { characterRegistry, applyPatch, project } from '../src/lib/studio/character';
import { createExchangeModel, respiratoryPlan } from '../src/lib/rig3d/respiration';

function render(look: Partial<CharacterVisualSpec>) {
  const palette = rigPaletteFromVisualSpec(look, { age: 26, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(palette);
  rig.update(1 / 60, 0);
  return rig;
}
it('keeps physical options and color validation across the Studio boundary', () => {
  const look = {
    eyeLayout: 'four',
    leftIrisTint: '#3096af',
    rightOptic: 'camera',
    rightIrisShape: 'diamond',
    leftLowerLeg: 'wrap',
    rightForearm: 'residual',
    mobilityAid: 'crutches',
    repairAbility: 'self-repair',
  };
  const source = { look: {}, fields: {}, traits: {} };
  const saved = applyPatch(source, project(characterRegistry([]), { ...source, look }));
  const spec = visualSpecFromCharacter({ id: 'actor', flags: { visualLook: { ...saved.look, rightIrisTint: 'invalid', leftOptic: 'constructor' } } });
  expect(rigPaletteFromVisualSpec(spec)).toMatchObject(look);
  expect(spec.leftOptic).toBeUndefined();
  expect(spec.rightIrisTint).toBeUndefined();
});
it('central optic replaces paired meshes and follows visibility while legacy eyes share one material', () => {
  for (const eyeLayout of ['paired', 'central', 'four']) {
    const rig = render({ eyeLayout });
    try {
      const mesh = (name: string) => rig.root.getObjectByName(name) as T.Mesh;
      rig.updateVisibility?.();
      expect(mesh('lEyeBall').material).toBe(mesh('rEyeBall').material);
      expect(mesh('lEyeBall').visible).toBe(eyeLayout !== 'central');
      if (eyeLayout !== 'paired') {
        const child = mesh(eyeLayout === 'central' ? 'central_eye' : 'right_aux_eye');
        expect(child).toBeDefined();
        expect(child.position.toArray().every(Number.isFinite)).toBe(true);
        rig.setHeadVisible?.(false);
        rig.updateVisibility?.();
        expect(mesh('additional_optics').visible).toBe(false);
      }
    } finally {
      rig.dispose();
    }
  }
});
it('releases a cane on external hand ownership and excludes missing endpoints from grips', () => {
  const rig = render({ mobilityAid: 'white-cane', leftForearm: 'residual', rightLowerLeg: 'residual' });
  try {
    expect(rig.getJointWorldPositions().lWrist).toBeUndefined();
    expect(rig.getJointWorldPositions().rAnkle).toBeUndefined();
    expect(rig.getInteractionSockets?.().lHandGrip.available).toBe(false);
    const prop = new T.Group();
    rig.attachPropToSocket?.('lHandGrip', prop);
    expect(prop.parent).toBeNull();
    const cane = rig.root.getObjectByName('right_white-cane')!;
    expect(cane.visible).toBe(true);
    rig.setHandIkTarget?.('right', new T.Vector3(-0.3, 0.8, 0.27));
    rig.update(1 / 60, 0.1);
    expect(cane.visible).toBe(false);
    rig.setHandIkTarget?.('right', null);
    rig.update(1 / 60, 0.2);
    expect(cane.visible).toBe(true);
  } finally {
    rig.dispose();
  }
});
it('fits a mobile chair, keeps wheels off unsupported plans and tracks motion', () => {
  const rig = render({ mobilityAid: 'wheelchair' });
  try {
    const chair = rig.root.getObjectByName('wheelchair')!;
    expect(chair.visible).toBe(true);
    const rim = chair.getObjectByName('push_rim')!;
    rig.setAnimationState?.({ bodyLoop: 'walk' });
    for (let i = 1; i <= 6; i++) rig.update(1 / 60, i / 60);
    expect(rim.rotation.x).toBeGreaterThan(0);
    const hand = rig.getJointWorldPositions().lWrist!.clone();
    for (let i = 7; i < 25; i++) rig.update(1 / 60, i / 60);
    expect(rig.getJointWorldPositions().lWrist!.distanceTo(hand)).toBeGreaterThan(0.08);
    const held = rim.rotation.x;
    rig.setPlayback?.({ paused: true });
    rig.update(1 / 60, 10);
    expect(rim.rotation.x).toBe(held);
    rig.setPlayback?.({ paused: false });
    expect(rig.getJointWorldPositions().lAnkle!.y).toBeGreaterThan(0.11);
    rig.setAnimationState?.({ bodyLoop: 'lying' });
    rig.update(1 / 60, 0.2);
    expect(chair.visible).toBe(false);
  } finally {
    rig.dispose();
  }
  const other = render({ mobilityAid: 'wheelchair', speciesModel: 'merfolk' });
  try {
    expect(other.root.getObjectByName('wheelchair')).toBeUndefined();
  } finally {
    other.dispose();
  }
});
it('suppresses absent pulses and red perfusion outside the blood loop', () => {
  for (const speciesModel of ['skeleton', 'ghost', 'synthetic-android', 'jelly'] as const) {
    const rig = render({ speciesModel, exchangeModel: 'dynamic' });
    try {
      const c = rig.getAnatomyTelemetry!()!.circulatory;
      expect(c).toMatchObject({ facePerfusion: 0, handPerfusion: 0, bloodOxygenPct: 0, cheekFlush: 0 });
      if (speciesModel === 'ghost' || speciesModel === 'skeleton')
        expect(c).toMatchObject({ pulsePhase: 0, pulseWave: 0, heartRateBpm: 0, breathDepth: 0 });
    } finally {
      rig.dispose();
    }
  }
  const run = createExchangeModel({ bloodOxygenPct: NaN, carbonDioxideLoad: Infinity });
  const state = run(respiratoryPlan({}), NaN, Infinity, NaN, -10);
  expect(Object.values(state).every(Number.isFinite)).toBe(true);
});

it('lifts the crutch tip on the recovery stroke and returns it to the floor', () => {
  const rig = render({ mobilityAid: 'crutches' });
  try {
    rig.setAnimationState?.({ bodyLoop: 'walk' });
    const tip = rig.root.getObjectByName('right_aid_tip')!,
      samples: number[] = [];
    for (let i = 1; i <= 65; i++) {
      rig.update(1 / 60, i / 60);
      samples.push(tip.localToWorld(new T.Vector3(0, -0.5, 0)).y);
    }
    expect(Math.min(...samples)).toBeCloseTo(0.007, 3);
    expect(Math.max(...samples)).toBeGreaterThan(0.045);
  } finally {
    rig.dispose();
  }
});

it.each(['human', 'skeleton'] as const)('keeps %s residual endpoints consistent on both sides while seated', (speciesModel) => {
  const rig = render({ speciesModel, leftLowerLeg: 'residual', rightForearm: 'residual', mobilityAid: 'wheelchair' });
  try {
    expect.soft(rig.root.getObjectByName('wheelchair')?.visible).toBe(true);
    expect.soft(rig.root.getObjectByName('left_shin_residual')).toBeDefined();
    expect.soft(rig.root.getObjectByName('right_forearm_residual')).toBeDefined();
    rig.setAnimationState!({ bodyLoop: 'walk' });
    rig.update(1 / 60, 0.1);
    const joints = rig.getJointWorldPositions(),
      sockets = rig.getInteractionSockets!();
    expect.soft(joints.lAnkle).toBeUndefined();
    expect.soft(joints.rWrist).toBeUndefined();
    expect(joints.lWrist).toBeDefined();
    expect(joints.rAnkle).toBeDefined();
    expect.soft(sockets.rHandGrip.available).toBe(false);
    expect.soft(sockets.lFootSole.available).toBe(false);
    expect(sockets.lHandGrip.available).not.toBe(false);
    if (speciesModel === 'skeleton') {
      const links = rig.root.getObjectByName('anatomy_skeleton') as T.InstancedMesh;
      // One wrist, 15 finger segments, two foot segments and ten toe segments.
      expect.soft(links.count).toBe(354 + 2 - 28);
      expect(links.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    }
  } finally {
    rig.dispose();
  }
});

it('keeps a flat bearing on each planted crutch and releases it during swing', () => {
  const rig = render({ mobilityAid: 'crutches' });
  try {
    rig.setAnimationState!({ bodyLoop: 'walk' });
    for (const side of ['left', 'right']) {
      const pad = rig.root.getObjectByName(side + '_aid_pad') as T.Mesh;
      const y: number[] = [];
      for (let i = 0; i < 75; i++) {
        rig.update(1 / 60, i / 60);
        const sole = pad.localToWorld(new T.Vector3(0, -0.5, 0));
        const edge = pad.localToWorld(new T.Vector3(1, -0.5, 0));
        expect(edge.y).toBeCloseTo(sole.y, 6);
        y.push(sole.y);
      }
      expect(Math.min(...y)).toBeCloseTo(0, 5);
      expect(Math.max(...y)).toBeGreaterThan(0.04);
    }
  } finally {
    rig.dispose();
  }
});
it.each(['82', '100', '118'])('fits the driven hand surface against the rendered hoop at height %s', (heightPct) => {
  const rig = render({ mobilityAid: 'wheelchair', heightPct });
  try {
    const skin = rig.root.getObjectByName('torso_skin') as T.SkinnedMesh;
    const hand = rig.root.getObjectByName('rHand')!;
    const owners = new Set<number>();
    hand.traverse((b) => {
      if (b instanceof T.Bone) owners.add(skin.skeleton.bones.indexOf(b));
    });
    const { skinIndex, skinWeight } = skin.geometry.attributes;
    const ids = [...new Set(skin.geometry.index!.array)].filter((i) => {
      for (let j = 0; j < 4; j++) if (owners.has(skinIndex!.getComponent(i, j)) && skinWeight!.getComponent(i, j) > 0.25) return true;
      return false;
    });
    expect(ids.length).toBeGreaterThan(100);
    const wheel = rig.root.getObjectByName('push_rim')!;
    const hoop = wheel.children.find(
      (m) => m instanceof T.Mesh && m.geometry instanceof T.TorusGeometry && m.position.x < 0,
    ) as T.Mesh<T.TorusGeometry>;
    const { radius, tube } = hoop.geometry.parameters;
    rig.setAnimationState!({ bodyLoop: 'walk' });
    const drive: number[] = [];
    let lift = 0;
    for (let i = 1; i < 120; i++) {
      rig.update(1 / 60, i / 60);
      if (i < 60) continue;
      rig.root.updateMatrixWorld(true);
      const inverse = hoop.matrixWorld.clone().invert().multiply(skin.matrixWorld),
        scale = hoop.getWorldScale(new T.Vector3());
      const p = new T.Vector3();
      let closest = Infinity;
      for (const id of ids) {
        skin.getVertexPosition(id, p).applyMatrix4(inverse);
        closest = Math.min(closest, Math.hypot((Math.hypot(p.x, p.y) - radius) * scale.y, p.z * scale.z) - tube * Math.min(scale.y, scale.z));
      }
      if (i < 84) drive.push(closest);
      else lift = Math.max(lift, closest);
    }
    expect(Math.min(...drive)).toBeGreaterThan(-0.002);
    expect(Math.max(...drive)).toBeLessThan(0.002);
    expect(lift).toBeGreaterThan(0.03);
    expect((wheel.getObjectByName('wheel_spokes') as T.InstancedMesh).count).toBe(16);
  } finally {
    rig.dispose();
  }
});

it.each([
  ['deer', 'species_hoof_accent'],
  ['harpy-avian', 'species_talon_foot'],
  ['anthro-canine', 'species_paw_accent'],
] as const)('grounds only the remaining %s forefoot', (speciesModel, part) => {
  const rig = render({ speciesModel, rightLowerLeg: 'residual', leftForearm: 'residual' });
  const shadow = createStageShadow();
  try {
    expect.soft(rig.root.getObjectsByProperty('name', part).map((m) => m.parent?.name)).toEqual(['lToe']);
    const contacts = rig.getStageContacts!();
    expect.soft(contacts).toHaveLength(1);
    expect(Number.isFinite(contacts[0]!.length())).toBe(true);
    shadow.update(rig.getInteractionSockets!(), false, undefined, contacts);
    expect(shadow.mesh.material.uniforms.contactCount!.value).toBe(2);
  } finally {
    shadow.dispose();
    rig.dispose();
  }
});

it.each(['centaur', 'merfolk', 'lamia-naga', 'arachne-insectoid', 'cecaelia', 'kraken', 'abyssal'] as const)(
  'does not attach objects or humanoid clearance capsules to hidden %s feet',
  (speciesModel) => {
    const rig = render({ speciesModel });
    try {
      const joints = rig.getJointWorldPositions(),
        sockets = rig.getInteractionSockets!();
      expect.soft([sockets.lFootSole.available, sockets.rFootSole.available]).toEqual([false, false]);
      expect([joints.lKnee, joints.rKnee, joints.lAnkle, joints.rAnkle]).toEqual(Array(4).fill(undefined));
      expect(joints.lHip).toBeDefined();
      expect(rig.getStageContacts!().length).toBeGreaterThan(0);
    } finally {
      rig.dispose();
    }
  },
);

it('respects a skeletal tail override and ignores unsupported lower-leg choices on a gel body', () => {
  const tail = render({ speciesModel: 'skeleton', lowerBody: 'serpentine' });
  const gel = render({ speciesModel: 'slime-gelatinous', rightLowerLeg: 'residual' });
  try {
    expect(tail.getBodyPlan!().lowerBody).toBe('serpentine');
    expect(tail.root.getObjectByName('pelvic_girdle')).toBeUndefined();
    expect(gel.getJointWorldPositions().rAnkle).toBeDefined();
    expect(gel.getInteractionSockets!().rFootSole.available).not.toBe(false);
  } finally {
    tail.dispose();
    gel.dispose();
  }
});

it('keeps missing limbs out of floor estimation and omits the shadow with no contacts', () => {
  const rig = render({ leftLowerLeg: 'residual', rightForearm: 'residual' });
  const shadow = createStageShadow();
  try {
    const sockets = rig.getInteractionSockets!();
    sockets.lFootSole.position.y = -70;
    sockets.rHandGrip.position.y = -20;
    shadow.update(sockets, true);
    expect.soft(shadow.mesh.position.y).toBeGreaterThan(-1);
    expect.soft(shadow.mesh.material.uniforms.contactCount!.value).toBe(2);
    sockets.rFootSole.available = sockets.lHandGrip.available = false;
    shadow.update(sockets, true);
    expect(shadow.mesh.visible).toBe(false);
    expect(Number.isFinite(shadow.mesh.position.y)).toBe(true);
  } finally {
    shadow.dispose();
    rig.dispose();
  }
});

it.each(['82', '100', '118'])('anchors extra arms above the pelvis and gestures on both auxiliary pairs at height %i', (heightPct) => {
  const rig = render({ speciesModel: 'arachne-insectoid', armPairs: '3', heightPct });
  const bone = (name: string) => rig.root.getObjectByName(name)!;
  try {
    const spine = bone('spine'),
      chest = bone('chest');
    const moves = new Map<string, T.Quaternion>();
    for (const loop of ['idle', 'multi-arm-gesture'] as const) {
      rig.setAnimationState!({ bodyLoop: loop });
      for (let i = 0; i < 46; i++) rig.update(1 / 60, i / 60);
      for (const tag of ['L2', 'R2', 'L3', 'R3']) {
        const prefix = 'extraArm' + tag + '_';
        const upper = bone(prefix + 'upper'),
          fore = bone(prefix + 'fore'),
          hand = bone(prefix + 'hand');
        const local = spine.worldToLocal(upper.getWorldPosition(new T.Vector3()));
        expect.soft(local.y).toBeGreaterThan(0);
        expect.soft(local.y).toBeLessThan(chest.position.y);
        for (const [parent, child] of [
          [upper, fore],
          [fore, hand],
        ] as const) {
          const mesh = parent.children.find((c) => c instanceof T.Mesh) as T.Mesh;
          const pos = mesh.geometry.getAttribute('position');
          let far = -Infinity;
          const axis = child.position.clone().normalize(),
            v = new T.Vector3();
          for (let i = 0; i < pos.count; i++) far = Math.max(far, v.fromBufferAttribute(pos, i).dot(axis));
          expect.soft(far - child.position.length()).toBeGreaterThan(0.005);
        }
        if (loop === 'idle') moves.set(tag, upper.quaternion.clone());
        else expect.soft(upper.quaternion.angleTo(moves.get(tag)!)).toBeGreaterThan(0.15);
      }
    }
  } finally {
    rig.dispose();
  }
});

it('does not inherit a second tail with an aquatic trunk but keeps an explicit one', () => {
  for (const tailStyle of ['auto', 'shark-fin'] as const) {
    const rig = render({ speciesModel: 'anthro-shark', lowerBody: 'aquatic-fin', tailStyle });
    try {
      expect(rig.root.getObjectByName('species_merfolk_fin_0')).toBeDefined();
      expect.soft(Boolean(rig.root.getObjectByName('species_tail_mesh_0'))).toBe(tailStyle !== 'auto');
      expect.soft(rig.getBodyPlan!().tailChain).toBe(tailStyle === 'auto' ? 'none' : 'reptilian-thick');
    } finally {
      rig.dispose();
    }
  }
});
it.each(['titanium', 'carbon', 'gold'] as const)('shares the %s finish on hybrid surfaces without extra vertex inputs', (surfaceMedium) => {
  const rig = render({ lowerBody: 'aquatic-fin', armPairs: '2', surfaceMedium });
  try {
    const skin = rig.root.getObjectByName('torso_skin') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    for (const name of ['species_merfolk_fin_0', 'species_extra_arm_R2_fore']) {
      const mesh = rig.root.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
      const shader = {
        uniforms: {} as Record<string, { value: number }>,
        vertexShader: T.ShaderLib.standard.vertexShader,
        fragmentShader: T.ShaderLib.standard.fragmentShader,
      };
      mesh.material.onBeforeCompile(shader as T.WebGLProgramParametersWithUniforms, {} as T.WebGLRenderer);
      expect(shader.uniforms.uSurfaceMedium?.value).toBe(skin.material.userData.perfusionUniforms.uSurfaceMedium.value);
      expect(shader.fragmentShader).toContain('vec3 alloy');
      expect(shader.vertexShader).not.toContain('attribute vec3 vExtension');
    }
  } finally {
    rig.dispose();
  }
});

it.each(['crutches', 'white-cane', 'walking-stick'] as const)(
  'keeps %s rigid across floor contact, recovery and a change of speed',
  (mobilityAid) => {
    const rig = render({ mobilityAid });
    try {
      const aid = rig.root.getObjectByName('right_' + mobilityAid)!,
        pad = rig.root.getObjectByName('right_aid_pad')!;
      const lengths: number[] = [],
        lifts: number[] = [],
        sweep: number[] = [];
      let t = 0;
      rig.setAnimationState!({ bodyLoop: 'walk' });
      for (let i = 0; i < 121; i++) {
        const dt = i < 60 ? 1 / 60 : 1 / 30;
        rig.update(dt, (t += dt));
        const tip = pad.getWorldPosition(new T.Vector3());
        const grip = rig.root
          .getObjectByName('rHand')!
          .getWorldPosition(new T.Vector3())
          .lerp(rig.root.getObjectByName('rForearm')!.getWorldPosition(new T.Vector3()), -0.19);
        const length = aid.children[0]!.scale.y + aid.children[1]!.scale.y;
        expect(grip.distanceTo(tip)).toBeCloseTo(length, 5);
        lengths.push(length);
        lifts.push(tip.y - 0.007);
        sweep.push(tip.x);
      }
      expect.soft(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(0.0001);
      expect(Math.min(...lifts)).toBeCloseTo(0, 4);
      if (mobilityAid === 'white-cane') {
        expect(Math.max(...lifts)).toBeLessThan(0.001);
        expect(Math.max(...sweep) - Math.min(...sweep)).toBeGreaterThan(0.42);
      } else {
        expect(Math.max(...lifts)).toBeGreaterThan(0.04);
        expect(lifts.filter((v) => v < 0.001).length).toBeGreaterThan(48);
      }
    } finally {
      rig.dispose();
    }
  },
);

it.each(['82', '100', '118'])('plants each crutch throughout a stride at height %s', (heightPct) => {
  const rig = render({ heightPct, mobilityAid: 'crutches' });
  try {
    const sides = ['left', 'right'].map((side) => rig.root.getObjectByName(side + '_aid_pad')!);
    const samples = sides.map(() => [] as number[]);
    rig.setAnimationState!({ bodyLoop: 'walk' });
    for (let i = 0; i <= 120; i++) {
      rig.update(1 / 60, i / 60);
      sides.forEach((pad, j) => samples[j]!.push(pad.localToWorld(new T.Vector3(0, -0.5, 0)).y));
    }
    for (const y of samples) {
      expect.soft(Math.min(...y)).toBeGreaterThan(-0.0001);
      expect.soft(y.filter((v) => v < 0.001).length).toBeGreaterThan(54);
      expect.soft(Math.max(...y)).toBeGreaterThan(0.04);
    }
  } finally {
    rig.dispose();
  }
});

it('fits a single continuous shield over a central optic and shades only tinted frames', () => {
  for (const eyeLayout of ['central', 'paired', 'four']) {
    for (const glasses of ['none', 'round', 'square', 'cat-eye', 'sunglasses']) {
      const rig = render({ eyeLayout, glasses });
      try {
        const group = rig.root.getObjectByName('glasses_group');
        if (glasses === 'none') {
          expect(group).toBeUndefined();
          continue;
        }
        const lenses = group!.children.filter((m) => m.name.startsWith('glasses_lens')) as T.Mesh<T.BufferGeometry, T.MeshPhysicalMaterial>[];
        expect(lenses).toHaveLength(eyeLayout === 'central' ? 1 : 2);
        expect(!!group!.getObjectByName('glasses_bridge')).toBe(eyeLayout !== 'central');
        for (const lens of lenses) {
          expect(lens.material.opacity > 0.5).toBe(glasses === 'sunglasses');
          expect(lens.material.depthWrite).toBe(false);
          const positions = lens.geometry.getAttribute('position');
          const indices = lens.geometry.index!;
          for (let i = 0; i < indices.count; i += 3) {
            const [a, b, c] = [0, 1, 2].map((j) => new T.Vector3().fromBufferAttribute(positions, indices.getX(i + j)));
            expect(b!.sub(a!).cross(c!.sub(a!)).z).toBeGreaterThan(1e-9);
          }
          if (eyeLayout === 'central') {
            rig.root.updateMatrixWorld(true);
            const eye = new T.Box3().setFromObject(rig.root.getObjectByName('central_eye')!, true);
            const glass = new T.Box3().setFromObject(lens, true);
            expect(glass.min.z).toBeGreaterThan(eye.max.z);
            expect(glass.min.x).toBeLessThan(eye.min.x);
            expect(glass.max.x).toBeGreaterThan(eye.max.x);
          }
        }
      } finally {
        rig.dispose();
      }
    }
  }
});
