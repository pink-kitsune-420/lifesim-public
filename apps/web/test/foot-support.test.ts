import { describe, it, expect } from 'vitest';
import type { SkinnedMesh } from 'three';
import { type CharacterVisualSpec, BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { evaluateUniversalHuman, getUniversalHumanAsset } from '../src/lib/rig3d/universal-human-data';
import { bandProbe } from '../../../scripts/rig-band-probe.mjs';

const render = resolveArtStyle('soft-anime-cel').render;

function make(look: Partial<CharacterVisualSpec>) {
  return buildProceduralAnimeRig(
    rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', ...look }, { actorId: 'hip-motion', age: 32, dressState: 'clothed' }),
    render,
  );
}

describe('toe and ankle support', () => {
  it('keeps the weighted distal leg on its own side of the skeleton', () => {
    const { bodySkinIdx: ids, bodySkinW: w, meta } = getUniversalHumanAsset();
    const names = meta.boneNames;
    let points = 0;
    const wrong: number[] = [];
    for (let i = 0; i < w.length; i += 4) {
      const joint = names[ids[i]!]!;
      if (!/^[lr](Shin|Toe|Foot)$/.test(joint)) continue;
      points++;
      let sum = 0;
      for (let k = i; k < i + 4; k++) {
        const other = names[ids[k]!]!;
        sum += w[k]!;
        if (w[k] && /^[lr](Shin|Toe|Foot)$/.test(other) && other[0] !== joint[0]) wrong.push(i / 4);
      }
      if (sum !== 255) wrong.push(i / 4);
    }
    expect(points).toBeGreaterThan(1700);
    expect(wrong).toEqual([]);
  });

  it('retains space between adjacent crease rows on small feet', () => {
    const a = getUniversalHumanAsset();
    const palette = rigPaletteFromVisualSpec(
      { shoeStyle: 'sandals', topStyle: 'hoodie', bottomStyle: 'jeans', frameBlendPct: '-72', heightPct: '100', footPct: '80' },
      { age: 86, dressState: 'clothed' },
    );
    const { bodyPos: p } = evaluateUniversalHuman(palette, render, resolveStyleProfile(render));
    let min = Infinity,
      n = 0;
    for (let t = 0; t < a.allTris.length; t += 3) {
      for (let j = 0; j < 3; j++) {
        const u = 3 * a.allTris[t + j]!,
          v = 3 * a.allTris[t + ((j + 1) % 3)]!;
        if (a.bodyPos[u + 1]! > a.meta.posQuant * 0.135) continue;
        min = Math.min(min, Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!));
        n++;
      }
    }
    expect(n).toBeGreaterThan(12000);
    expect(min * 1000).toBeGreaterThanOrEqual(0.4);
  });

  it.each(['0', '82', '100'])('keeps the smallest toe clear at frame blend %s', (frameBlendPct) => {
    const rig = make({ shoeStyle: 'barefoot', bottomStyle: 'shorts', frameBlendPct });
    try {
      const sample = bandProbe(rig, rig.root.getObjectByName('torso_skin') as SkinnedMesh, 'feet');
      const bind = sample(true);
      expect(bind.visible).toBeGreaterThan(4000);
      expect(bind.counts.skin).toBe(0);
    } finally {
      rig.dispose();
    }
  });

  it.each([
    { shoeStyle: 'boots', heightPct: '82', legLenPct: '84', footPct: '120', calfPct: '78', garmentEasePct: '-100' },
    { shoeStyle: 'sneakers', heightPct: '118', legLenPct: '116', footPct: '80', calfPct: '120', garmentEasePct: '100', frameBlendPct: '100' },
    { shoeStyle: 'loafers', heightPct: '118', legLenPct: '116', footPct: '120', calfPct: '78', garmentEasePct: '100', frameBlendPct: '-100' },
    { shoeStyle: 'sandals', bottomStyle: 'shorts', footPct: '80', calfPct: '80', frameBlendPct: '-82' },
  ])(
    'keeps the whole cuff, skin and $shoeStyle separate through a deep bend',
    (look) => {
      const rig = make(look);
      try {
        expect(rig.root.getObjectByName('shoes')).toBeDefined();
        rig.setDetailViewDistance?.(0.35);
        const sample = bandProbe(rig, rig.root.getObjectByName('torso_skin') as SkinnedMesh, 'feet');
        let t = 0;
        for (let i = 0; i < 4; i++) rig.update(1 / 60, (t += 1 / 60));
        for (const key of ['squat-stand', 'sit-couch-relax', 'squat-deep', 'squat-stand'] as const) {
          rig.applyPose!(BUILTIN_POSES[key]);
          rig.setAnimationState!({ bodyLoop: 'pose-static' });
          for (let f = 1; f <= 34; f++) {
            rig.update(1 / 60, (t += 1 / 60));
            if (![5, 12, 34].includes(f)) continue;
            rig.root.updateMatrixWorld(true);
            const row = sample(false);
            expect(row.cloth).toBeGreaterThan(0);
            expect(row.counts, key + ' ' + f).toEqual({ skin: 0, cloth: 0, mixed: 0, visible: 0 });
          }
        }
      } finally {
        rig.dispose();
      }
    },
    20000,
  );
});
