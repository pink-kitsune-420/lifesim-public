import { expect, it } from 'vitest';
import { Matrix4, SkinnedMesh, Vector3 } from 'three';
import { type CharacterVisualSpec, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';

function fixture(look: Partial<CharacterVisualSpec>) {
  const palette = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', ...look }, { age: 24, dressState: 'clothed' });
  const rig = buildProceduralAnimeRig(palette, resolveArtStyle('soft-anime-cel').render);
  const { root } = rig;
  root.position.set(0.15, 0.42, -0.25);
  root.rotation.y = 0.75;
  root.scale.setScalar(1.14);
  const local = new Matrix4();
  const point = new Vector3();
  const joint = (name: string) => root.getObjectByName(name)!.getWorldPosition(new Vector3()).applyMatrix4(local);
  // Check drawn vertices independently of the controller's contact bands.
  const samples: [SkinnedMesh, number, string][] = [];
  root.traverseVisible((o) => {
    if (!(o instanceof SkinnedMesh) || !['torso_skin', 'shin', 'thigh', 'shoes'].includes(o.name)) return;
    const g = o.geometry;
    const ids = g.getAttribute('skinIndex');
    for (const i of new Set<number>(g.index!.array)) {
      const name = o.skeleton.bones[ids.getX(i)]!.name;
      if (/Hand|Index|Middle|Ring|Pinky|Thumb/.test(name)) samples.push([o, i, name[0] + 'Hand']);
      else if (o.name === 'shoes' || /Foot|Toe/.test(name)) samples.push([o, i, 'foot']);
      else if (/Thigh|Shin/.test(name)) samples.push([o, i, name[0] + 'Leg']);
    }
  });
  function measure() {
    root.updateMatrixWorld(true);
    local.copy(root.matrixWorld).invert();
    const heights: Record<string, number> = {};
    for (const [mesh, i, region] of samples) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(local);
      heights[region] = Math.min(heights[region] ?? Infinity, point.y);
    }
    return heights;
  }
  return { rig, joint, measure };
}

const cases: [number, Partial<CharacterVisualSpec>][] = [
  [30, { shoeStyle: 'boots', heightPct: '82', legLenPct: '116', upperArmLenPct: '85', forearmLenPct: '85', handPct: '120' }],
  [60, { speciesModel: 'anthro-canine' }],
  [
    120,
    { speciesModel: 'angel', shoeStyle: 'sandals', heightPct: '118', legLenPct: '84', upperArmLenPct: '115', forearmLenPct: '115', handPct: '80' },
  ],
];
it.each(cases)(
  'plants visible surfaces and releases without dipping at %i Hz',
  (hz, look) => {
    const { rig, joint, measure } = fixture(look);
    try {
      let t = 0;
      const step = () => rig.update(1 / hz, (t += 1 / hz));
      rig.setAnimationState!({ bodyLoop: 'idle' });
      step();
      rig.setAnimationState!({ bodyLoop: 'all-fours' });
      for (let i = 1; i <= hz * 1.5; i++) {
        step();
        if (i % (hz / 30) === 0) expect(Math.min(...Object.values(measure()))).toBeGreaterThan(-0.001);
      }
      const low = measure();
      for (const key of ['lHand', 'rHand', 'lLeg', 'rLeg']) expect(Math.abs(low[key]!)).toBeLessThan(0.001);
      if (!look.speciesModel || look.speciesModel === 'angel') expect(Math.abs(low.foot!)).toBeLessThan(0.001);
      const resting = joint('lHand');
      for (let i = 0; i < hz; i++) step();
      expect(Math.abs(measure().lHand!)).toBeLessThan(0.001);
      expect(joint('lHand').setY(0).distanceTo(resting.setY(0))).toBeLessThan(0.001);
      rig.setAnimationState!({ bodyLoop: 'idle' });
      for (let i = 1; i <= hz * 1.3; i++) {
        step();
        if (i % (hz / 30) === 0) expect(Math.min(...Object.values(measure()))).toBeGreaterThan(-0.001);
      }
      expect(joint('lHand').y).toBeGreaterThan(0.4);
    } finally {
      rig.dispose();
    }
  },
  20000,
);

it('leaves an authored wrist target in control while the other hand supports the body', () => {
  const { rig, measure } = fixture({});
  try {
    rig.setAnimationState!({ bodyLoop: 'all-fours' });
    rig.update(0, 0);
    const pos = () => rig.root.getObjectByName('lHand')!.getWorldPosition(new Vector3());
    const target = pos();
    target.y += 0.09;
    rig.setHandIkTarget?.('left', target, 'open');
    for (let i = 1; i <= 30; i++) rig.update(1 / 60, i / 60);
    expect(pos().distanceTo(target)).toBeLessThan(0.01);
    expect(Math.abs(measure().rHand!)).toBeLessThan(0.001);
  } finally {
    rig.dispose();
  }
});
