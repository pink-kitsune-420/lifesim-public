import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  buildProceduralAnimeRig,
  registerRig3DAttachmentHook,
  unregisterRig3DAttachmentHook,
  normalizePortScene,
  applyPortScene,
  releasePortScene,
} from '../src/lib/rig3d';
import { createSurfaceBinding, type Rig3DPortBinding } from '../src/lib/rig3d/body-ports';
import { createStandardOrificeController } from '../src/lib/rig3d/orifice-system';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { render, useAdultEdition } from './port-test-utils';

useAdultEdition('test.hand-guide');

function guide(
  model: 'human' | 'skeleton',
  radius: number,
  check: (rig: ReturnType<typeof buildProceduralAnimeRig>, binding: Rig3DPortBinding, center: THREE.Vector3) => void,
  spectralArm: 'attached' | 'right' = 'attached',
) {
  const id = 'test.hand.guide',
    center = new THREE.Vector3();
  const socket = () => ({ position: center.clone(), axis: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) });
  const binding = createSurfaceBinding({
    id,
    socket,
    rings: 24,
    allowAdult: true,
    spec: {
      rim: { restWidthMm: 10, restHeightMm: 10, shape: 'ellipse' },
      canal: { lengthMm: 260, maxLengthMm: 260, restRadiusMm: () => ({ a: 5, b: 5 }), maxRadiusMm: () => radius },
      tissue: { elasticity: 0.8, restingTone: 0.3, damping: 0.3, recoverySec: 1, friction: 0.4 },
    },
  });
  registerRig3DAttachmentHook({
    id,
    mount(ctx) {
      ctx.registerOrifice?.(
        createStandardOrificeController(THREE, {
          definition: {
            id,
            label: 'Guide',
            category: 'custom',
            biomechanics: { restDiameterMm: 10, maxDiameterMm: radius * 2, canalDepthMm: 260, elasticity: 0.8, restingTone: 0.3, rimDragFactor: 0.3 },
          },
          getSocketLocal: socket,
          port: binding,
          withProp: false,
          allowAdult: true,
        }),
      );
    },
  });
  try {
    const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel: model, spectralArm }, { age: 24, dressState: 'clothed' }), render);
    try {
      rig.update(0, 0);
      check(rig, binding, center);
    } finally {
      rig.dispose();
    }
  } finally {
    unregisterRig3DAttachmentHook(id);
  }
}

describe('attached hands on a moving guide', () => {
  for (const model of ['human', 'skeleton'] as const)
    it(
      'moves the ' + model + ' hand and solves only after reaching the guide',
      () => {
        guide(model, 70, (rig, port, center) => {
          const bone = (n: string) => rig.root.getObjectByName(n)!;
          let time = 0;
          const frame = () => rig.update(1 / 60, (time += 1 / 60));
          for (const side of ['l', 'r'])
            for (const limb of ['fingers', 'fist', 'forearm']) {
              const source = side === 'r' ? 'self-right' : 'self-left',
                depthMm = limb === 'forearm' ? 130 : 15;
              center
                .copy(bone(side + 'UpperArm').getWorldPosition(new THREE.Vector3()))
                .add(new THREE.Vector3(side === 'r' ? -0.1 : 0.1, -0.24, 0.38));
              const scene = normalizePortScene({
                version: 1,
                ports: [
                  {
                    portId: port.id,
                    hands: [{ source, limb, fingerCount: 1, spread: 'together', depthMm, adultOnly: true, motion: { kind: 'hold' } }],
                  },
                ],
              })!;
              expect(scene.ports[0]!.hands![0]!.limb).toBe(limb);
              expect(applyPortScene(rig, scene, { actorAge: 24 }).refused).toEqual([]);
              frame();
              expect(port.getMetrics().contacts).toHaveLength(0);
              for (let i = 0; i < 25; i++) frame();
              center.x += side === 'r' ? -0.04 : 0.04;
              frame();
              expect(bone(side + 'Hand').parent).toBe(bone(side + 'Forearm'));
              expect(rig.getPortFingers?.()[0]).toMatchObject({ source, contacts: 1, reachable: true });
              const contact = port.getMetrics().contacts[0]!;
              expect(contact.kind).toBe(limb === 'fingers' ? 'finger' : 'object');
              expect(Math.abs(contact.depthMm - depthMm)).toBeLessThan(2);
              center.z += 2;
              frame();
              expect(port.getMetrics().contacts).toHaveLength(0);
              expect(rig.getPortFingers?.()[0]).toMatchObject({ depthMm: 0, contacts: 0, reachable: false });
              releasePortScene(rig.root);
              frame();
              expect(rig.getPortFingers?.()).toEqual([]);
            }
        });
      },
      30000,
    );
  it('stops the same closed hand outside a narrow guide', () => {
    guide('human', 7, (rig, port, center) => {
      center.copy(rig.root.getObjectByName('rUpperArm')!.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(-0.1, -0.24, 0.38));
      const spec = {
        source: 'self-right',
        portId: port.id,
        limb: 'forearm',
        depthMm: 130,
        spread: 'together',
        fingerCount: 1,
        adultOnly: true,
      } as const;
      expect(rig.setPortFingers?.('examiner-1', spec)).toBe(false);
      expect(rig.setPortFingers?.('self-right', spec)).toBe(true);
      for (let i = 0; i < 30; i++) rig.update(1 / 60, (i + 1) / 60);
      expect(rig.getPortFingers?.()[0]!.depthMm).toBeLessThan(2);
      expect(rig.getPortFingers?.()[0]!.reachable).toBe(false);
      const body = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
      const joints = body.geometry.getAttribute('skinIndex');
      const v = new THREE.Vector3();
      let leading = -Infinity;
      for (const id of new Set(body.geometry.index!.array)) {
        const name = body.skeleton.bones[joints.getX(id)]!.name;
        if (/^r(Hand|Index|Middle|Ring|Pinky|Thumb)/.test(name))
          leading = Math.max(leading, body.getVertexPosition(id, v).applyMatrix4(body.matrixWorld).z);
      }
      expect(leading).toBeGreaterThan(center.z - 0.016);
      expect(leading).toBeLessThan(center.z);
      expect(rig.root.getObjectByName('rHand')!.getWorldPosition(new THREE.Vector3()).z).toBeLessThan(center.z - 0.08);
    });
  });
});

it('keeps new hand modes gated even if imported data omits its adult flag', () => {
  const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({}, { age: 15, dressState: 'clothed' }), render);
  try {
    for (const change of [{ limb: 'forearm' }, { limb: 'fist' }, { motion: { kind: 'stroke' } }] as const) {
      const hand = { source: 'self-right', spread: 'together', fingerCount: 1, depthMm: 5, ...change } as const;
      const scene = normalizePortScene({ version: 1, ports: [{ portId: 'mouth', hands: [hand] }] })!;
      expect(scene.ports[0]!.hands![0]!.adultOnly).toBe(true);
      expect(applyPortScene(rig, scene, { actorAge: 24 }).refused).toContainEqual({ what: 'hand:self-right', reason: 'adult-only' });
      expect(rig.setPortFingers?.('self-right', { ...hand, portId: 'mouth' })).toBe(false);
    }
    expect(rig.getPortFingers?.()).toEqual([]);
  } finally {
    rig.dispose();
  }
});

it('keeps the linked forearm under the same controller and measures visible finger bones', () => {
  guide(
    'skeleton',
    70,
    (rig, port, center) => {
      const wrist = rig.root.getObjectByName('rHand')!;
      expect(wrist.parent!.name).toBe('rForearm');
      expect(wrist.parent!.getObjectByName('species_undead_link')).toBeDefined();
      center.copy(rig.root.getObjectByName('rUpperArm')!.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(-0.1, -0.24, 0.38));
      const spec = {
        source: 'self-right',
        portId: port.id,
        limb: 'forearm',
        depthMm: 80,
        spread: 'together',
        fingerCount: 1,
        adultOnly: true,
      } as const;
      expect(rig.setPortFingers?.('self-right', spec)).toBe(true);
      const layer = rig.root.getObjectByName('anatomy_skeleton') as THREE.InstancedMesh;
      const mat = new THREE.Matrix4(),
        v = new THREE.Vector3();
      const pos = layer.geometry.getAttribute('position');
      for (let i = 0; i < 60; i++) {
        rig.update(1 / 60, (i + 1) / 60);
        if (i < 24 || i % 10 !== 0) continue;
        expect(rig.getPortFingers?.()[0]?.reachable).toBe(true);
        const hand = wrist.getWorldPosition(new THREE.Vector3());
        let leading = -Infinity;
        for (let index = 0; index < layer.count; index++) {
          layer.getMatrixAt(index, mat);
          mat.premultiply(layer.matrixWorld);
          if (v.setFromMatrixPosition(mat).distanceTo(hand) > 0.21) continue;
          for (let j = 0; j < pos.count; j++) leading = Math.max(leading, v.fromBufferAttribute(pos, j).applyMatrix4(mat).z);
        }
        expect(Math.abs(leading - center.z - 0.08)).toBeLessThan(0.004);
      }
    },
    'right',
  );
}, 20000);
