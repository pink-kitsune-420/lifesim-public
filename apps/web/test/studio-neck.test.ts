import { describe, expect, it } from 'vitest';
import type { SkinnedMesh } from 'three';
import { handlingProfile, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { bandProbe } from '../../../scripts/rig-band-probe.mjs';
import { neckProbe } from '../../../scripts/rig-neck-probe.mjs';

const render = resolveArtStyle('soft-anime-cel').render;

describe('The visible head, neck and fitted collar', () => {
  it('keeps one complete skin ring at the head split under every cut', () => {
    for (const topStyle of ['blazer', 'tee', 'hoodie', 'dress', 'tank', 'sweater']) {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ topStyle }, { age: 38, dressState: 'clothed' }), render);
      try {
        const join = neckProbe(rig);
        expect([join.vertices, join.edges, join.missing, join.weightErrors], topStyle).toEqual([52, 52, 0, 0]);
        expect(join.lines()).toHaveLength(104);
        expect(join.lines(true)).toHaveLength(0);
      } finally {
        rig.dispose();
      }
    }
  });
  it('welds external shading through expression changes while keeping the lip lining separate', () => {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ topStyle: 'tee', heightPct: '118', headPct: '86', skin: 'chestnut' }, { age: 48, dressState: 'clothed' }),
      render,
    );
    try {
      const join = neckProbe(rig);
      const head = rig.root.getObjectByName('head_skin') as SkinnedMesh;
      const positions = head.geometry.attributes.position!,
        normals = head.geometry.attributes.normal!;
      const before = positions.array.slice();
      let moved = false,
        t = 0;
      for (const [expr, action] of [
        ['happy', 'speaking'],
        ['tired', 'swallow'],
        ['strained', 'yawn'],
        ['smirk', 'rest'],
      ] as const) {
        rig.setExpression!(expr);
        rig.setOralState!({ action, speechText: 'Three cotton ribbons on the shelf.', jawOpen: -1, tongueOut: -1 });
        for (let i = 0; i < 21; i++) {
          rig.update(1 / 30, (t += 1 / 30));
          if (i % 4) continue;
          rig.root.updateMatrixWorld(true);
          const { neck, uv, lining } = join.sample();
          expect(neck).toEqual({ pairs: 56, gapMm: 0, maxDegrees: 0, split: 0 });
          expect(uv).toEqual({ pairs: 29, gapMm: 0, maxDegrees: 0, split: 0 });
          expect(lining.pairs).toBe(38);
          expect(lining.split).toBeGreaterThan(30);
          expect(head.geometry.attributes.normal).toBe(normals);
          moved ||= positions.array.some((x, j) => Math.abs(x - before[j]!) > 0.0001);
        }
      }
      expect(moved).toBe(true);
    } finally {
      rig.dispose();
    }
  });
  it.each([
    ['left', 'blazer', {}, [16, 17, 18, 19, 76]],
    ['right', 'tank', { heightPct: '118', legLenPct: '116', hipPct: '90', footPct: '120' }, [16, 17, 18, 19, 78]],
    [
      'left',
      'blazer',
      { heightPct: '114', shoulderPct: '114', upperArmLenPct: '115', forearmLenPct: '85', handPct: '120' },
      [11, 17, 23, 78, 79, 80, 81],
    ],
    [
      'right',
      'blazer',
      { shoulderPct: '88', bodyFatPct: '60', chestPct: '135', chestContourPct: '92', chestStyle: 'developed' },
      [11, 12, 13, 16, 18, 76, 77, 80, 81, 82],
    ],
  ] as const)(
    'checks both skin layers and the %s sleeve of a %s on lift and return',
    (hand, topStyle, look, frames) => {
      const profile = { ...handlingProfile('canvas-tote'), hand, width: 0.23, height: 0.17, strap: 0.22 };
      const pal = rigPaletteFromVisualSpec({ topStyle, bottomStyle: 'jeans', ...look }, { age: 32, dressState: 'clothed' });
      const rig = buildProceduralAnimeRig({ ...pal, handlingBag: { profile, stowed: false } }, render);
      try {
        const measure = bandProbe(rig, rig.root.getObjectByName('torso_skin') as SkinnedMesh, 'collar');
        const dt = profile.seconds / 44;
        let t = 0;
        const tick = () => {
          rig.update(dt, (t += dt));
          rig.root.updateMatrixWorld(true);
        };
        for (let i = 0; i < 4; i++) tick();
        rig.dressing!.handle('worn', 0.8, () => {});
        const inspect = new Set<number>(frames);
        let n = 0;
        for (let step = 1; step <= 94; step++) {
          if (step === 51) {
            expect(rig.dressing!.held).toBe(true);
            rig.dressing!.decide('return');
          }
          tick();
          if (!inspect.has(step)) continue;
          const r = measure(false);
          expect(r.skin).toBe(1042);
          expect(r.cloth).toBeGreaterThan(0);
          expect([r.counts.skin, r.counts.cloth, r.counts.mixed, r.quality.folded, r.quality.slivers], JSON.stringify([step, r.flagged])).toEqual([
            0, 0, 0, 0, 0,
          ]);
          n++;
        }
        expect(n).toBe(frames.length);
      } finally {
        rig.dispose();
      }
    },
    30000,
  );
});
