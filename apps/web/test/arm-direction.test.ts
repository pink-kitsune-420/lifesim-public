import { Vector3, Group } from 'three';
import { it, expect } from 'vitest';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { render } from './port-test-utils';

for (const speciesModel of ['human', 'skeleton'] as const)
  it(
    'turns the ' + speciesModel + ' elbow plane with an externally guided wrist',
    () => {
      for (const side of ['r', 'l'] as const) {
        let initial: Vector3 | undefined;
        for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4]) {
          const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel }, { age: 24, dressState: 'clothed' }), render);
          const stage = new Group();
          stage.add(rig.root);
          try {
            const upper = rig.root.getObjectByName(side + 'UpperArm')!;
            const elbow = rig.root.getObjectByName(side + 'Forearm')!;
            const hand = rig.root.getObjectByName(side + 'Hand')!;
            const label = side === 'r' ? 'right' : 'left';
            const sign = side === 'r' ? -1 : 1;
            const local = (bone: typeof hand) => rig.root.worldToLocal(bone.getWorldPosition(new Vector3()));
            stage.rotation.y = yaw;
            stage.updateMatrixWorld(true);
            rig.update(0, 0);
            const wrist = local(upper).add(new Vector3(-sign * 0.16, 0.13, 0.32));
            rig.setHandIkTarget!(label, rig.root.localToWorld(wrist.clone()), 'point');
            rig.update(0, 0);
            const actual = local(elbow);
            initial ??= actual;
            expect(local(hand).distanceTo(wrist)).toBeLessThan(0.002);
            expect(actual.distanceTo(initial)).toBeLessThan(0.001);
            expect(hand.parent).toBe(elbow);
            rig.setHandIkTarget!(label, null);
          } finally {
            rig.dispose();
          }
        }
      }
    },
    30000,
  );
