import * as THREE from 'three';
import type { RigPalette } from '@lifesim/bundled';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { Clay, type V3 } from './chibi-clay';
import { mix } from './chibi-head';

type WingLook = 'feather' | 'bat' | 'fae';

function wingLook(pal: RigPalette, medium: string): WingLook {
  const kind = `${pal.speciesModel ?? ''} ${(pal as { headMorph?: string }).headMorph ?? ''}`;
  if (/pixie|fairy|fae|moth|sylph|butterfly|insect|bee/.test(kind)) return 'fae';
  if (/bat|drag|demon|cubus|draconic|gargoyle|imp|vamp|wyvern/.test(kind)) return 'bat';
  return medium === 'membrane' ? 'bat' : 'feather';
}

/** One wing reaching out along +X from its root, in the figure's own simple shapes. */
function wingShape(look: WingLook, pal: RigPalette): THREE.BufferGeometry {
  const clay = new Clay();
  const hair = pal.hair;
  if (look === 'fae') {
    const [light, edge] = [mix(hair, '#ffffff', 0.72), mix(hair, '#8fe3f0', 0.55)];
    clay.ball([0.17, 0.15, 0], [0.2, 0.1, 0.007], light, undefined, new THREE.Euler(0, 0, 0.72));
    clay.ball([0.2, 0.18, 0.004], [0.11, 0.05, 0.006], edge, undefined, new THREE.Euler(0, 0, 0.72));
    clay.ball([0.12, -0.05, 0], [0.13, 0.07, 0.007], light, undefined, new THREE.Euler(0, 0, -0.55));
    return clay.geometry(false);
  }
  if (look === 'bat') {
    const [skin, bone] = [mix(hair, '#2a1830', 0.55), mix(hair, '#170d1e', 0.75)];
    // A thin sheet from the leading edge down to a scalloped hem.
    const rows = 25;
    const rings = Array.from({ length: rows }, (_, i): V3[] => {
      const t = i / (rows - 1);
      const top = 0.02 + 0.2 * Math.sin(t * 2.1);
      const hem = top - (0.24 * (1 - t) + 0.03) * (1 - 0.34 * Math.abs(Math.sin(t * Math.PI * 3)));
      const x = 0.46 * t;
      const thin = 0.007 * (1 - t * 0.6);
      return [
        [x, top, thin],
        [x, (top + hem) / 2, thin * 0.7],
        [x, hem, 0],
        [x, (top + hem) / 2, -thin * 0.7],
        [x, top, -thin],
      ];
    });
    const middle = (r: V3[]): V3[] => r.map(() => [r[0]![0], (r[0]![1] + r[2]![1]) / 2, 0]);
    clay.skin([middle(rings[0]!), ...rings, middle(rings[rows - 1]!)], () => skin);
    for (const [x, y] of [
      [0.46, 0.18],
      [0.3, 0.02],
      [0.15, -0.05],
    ] as const)
      clay.tube(
        [
          { at: [0.01, 0.02, 0], w: 0.013 },
          { at: [x * 0.45, 0.15, 0], w: 0.011 },
          { at: [x, y, 0], w: 0.004 },
        ],
        { color: bone, round: 8 },
      );
    return clay.geometry(false);
  }
  // Long feathers fanned from the shoulder, with a soft row laid over their roots.
  const white = /angel|seraph|cherub/.test(pal.speciesModel ?? '');
  const [light, deep] = white ? ['#fffaf0', '#e9dcc8'] : [mix(hair, '#ffffff', 0.45), mix(hair, '#ffffff', 0.18)];
  const fan = (n: number, reach: number, slim: number, z: number, color: (i: number) => string) => {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const angle = 0.62 - t * 1.7;
      const long = reach * (1 - t * 0.45);
      const root: V3 = [0.05 + (1 - t) * 0.07, 0.05 + (1 - t) * 0.05, z - i * 0.002];
      const at: V3 = [root[0] + Math.cos(angle) * long * 0.5, root[1] + Math.sin(angle) * long * 0.5, root[2]];
      clay.ball(at, [long * 0.56, slim, 0.011], color(i), undefined, new THREE.Euler(0, 0, angle), 12);
    }
  };
  fan(6, 0.37, 0.036, 0, (i) => (i % 2 ? deep : light));
  // On both faces, as either can be the one seen from behind.
  for (const z of [0.014, -0.02]) fan(4, 0.2, 0.034, z, () => light);
  clay.ball([0.06, 0.06, 0.012], [0.07, 0.05, 0.022], light, undefined, new THREE.Euler(0, 0, 0.6));
  return clay.geometry(false);
}

/** Wings for the anime figure, or null for someone without any. They beat in the air and rest folded back on the ground. */
export function buildChibiWings(pal: RigPalette, materials: readonly THREE.Material[]) {
  const plan = resolveBodyPlanDescriptor(pal);
  if (plan.wingPairs < 1) return null;
  const look = wingLook(pal, plan.surfaceMedium);
  const shape = wingShape(look, pal);
  const group = new THREE.Group();
  const wings: { hinge: THREE.Group; side: 1 | -1; row: number }[] = [];
  for (let row = 0; row < plan.wingPairs; row++)
    for (const side of [1, -1] as const) {
      const hinge = new THREE.Group();
      hinge.position.set(side * 0.03, -row * 0.05, 0);
      // The far side is the same wing turned round, which keeps its skin facing out.
      const half = new THREE.Group();
      if (side < 0) half.rotation.y = Math.PI;
      half.scale.setScalar(row ? 0.7 : 1);
      for (const m of materials) half.add(new THREE.Mesh(shape, m));
      hinge.add(half);
      group.add(hinge);
      wings.push({ hinge, side, row });
    }
  let spread = 0;
  return {
    group,
    shape,
    /** `aloft` beats them; otherwise they fold back and only stir. */
    update(dt: number, t: number, aloft: boolean) {
      spread += ((aloft ? 1 : 0) - spread) * (1 - Math.exp(-dt * 7));
      const beat = Math.sin(t * (look === 'fae' ? 26 : 9)) * spread;
      for (const { hinge, side, row } of wings) {
        const lift = 0.12 - 0.3 * (1 - spread) + beat * 0.55 - row * 0.5;
        const back = 0.95 - spread * 0.72 + Math.sin(t * 1.6) * 0.03 * (1 - spread);
        hinge.rotation.set(0, side * back, side * lift, 'YXZ');
      }
    },
  };
}
