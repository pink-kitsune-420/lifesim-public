import { describe, expect, it } from 'vitest';
import { resolveArtStyle, type RigPalette } from '@lifesim/bundled';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { resolveMorphWeights } from '../src/lib/rig3d/universal-human-data';

const pal: RigPalette = {
  skin: '#e8b596',
  skinShade: '#c48a6c',
  hair: '#3a2418',
  top: '#a63a22',
  topAccent: '#e0a040',
  bottom: '#1c2740',
  shoes: '#e8e8ee',
  aura: '#88aaff',
  outfitKind: 'casual',
  age: 26,
  chestStyle: 'subtle',
};
const face = (style: string, over: Partial<RigPalette> = {}) => {
  const { render } = resolveArtStyle(style);
  return resolveMorphWeights({ ...pal, ...over }, render, resolveStyleProfile(render));
};
const ANIME = ['semi-realistic-anime', 'soft-anime-cel', 'painterly-cozy'];

describe('kinds of face', () => {
  it('give anime a small pointed chin, and realism a broader one that is still not square', () => {
    const real = face('editorial-realism');
    expect(real.jaw_width).toBeLessThan(-0.4);
    for (const s of ANIME) {
      const f = face(s);
      expect(f.jaw_width, s).toBeLessThan(real.jaw_width! - 0.25);
      expect(f.chin_width, s).toBeLessThan(real.chin_width! - 0.4);
      expect(f.eyes_size, s).toBeGreaterThan(real.eyes_size! + 0.2);
    }
  });

  it('keep the difference between people: a masculine jaw is broader, and so is one somebody chose', () => {
    for (const s of [...ANIME, 'editorial-realism', 'semi-realistic-illustrated']) {
      const [f, m] = [face(s, { frameBlendPct: 90 }), face(s, { frameBlendPct: -90 })];
      expect(m.jaw_width, s).toBeGreaterThan(f.jaw_width! + 0.15);
      expect(face(s, { jawWidthScale: 1.3 }).jaw_width, s).toBeGreaterThan(face(s).jaw_width! + 0.5);
      expect(face(s, { jawWidthScale: 0.9 }).jaw_width, s).toBeLessThan(face(s).jaw_width! - 0.1);
    }
  });

  it('leave a muzzle the room its teeth need', () => {
    for (const s of ANIME) {
      const wolf = face(s, { headMorph: 'muzzle-canine' } as Partial<RigPalette>);
      expect(wolf.jaw_width, s).toBeGreaterThan(face(s).jaw_width! + 0.5);
      expect(wolf.chin_height, s).toBeGreaterThan(face(s).chin_height! + 0.2);
    }
  });
});
