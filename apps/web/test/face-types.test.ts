import { describe, expect, it } from 'vitest';
import type { Mesh } from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec, type RigPalette } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { muzzleSpecOf } from '../src/lib/rig2d/animal-face-2d';
import { resolveEffectiveFaceArchetype, resolveStudioLighting, resolveStyleProfile } from '../src/lib/rig3d/style-profile';
import { evaluateUniversalHuman, getUniversalHumanAsset, resolveMorphWeights } from '../src/lib/rig3d/universal-human-data';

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
  it('give anime full cheeks over a small chin, and realism a broader chin that is still not square', () => {
    const real = face('editorial-realism');
    expect(real.jaw_width).toBeLessThan(-0.4);
    for (const s of ANIME) {
      const f = face(s);
      expect(f.jaw_width, s).toBeLessThan(-0.2);
      expect(f.chin_width, s).toBeLessThan(real.chin_width! - 0.3);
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

  it('never hollow the cheeks or fold the chin to a spike, whatever shape and jaw a face was given', () => {
    const asset = getUniversalHumanAsset();
    const front = [...new Set(asset.headSrc)];
    for (const s of [...ANIME, 'semi-realistic-illustrated', 'editorial-realism'])
      for (const faceShape of ['oval', 'round', 'square', 'heart', 'diamond', 'long'] as const)
        for (const jawWidthScale of [0.88, 1]) {
          const { render } = resolveArtStyle(s);
          const ev = evaluateUniversalHuman({ ...pal, frameBlendPct: 90, faceShape, jawWidthScale }, render, resolveStyleProfile(render));
          const at = (v: number, k: number) => ev.bodyPos[v * 3 + k]!;
          const eye = ev.eyeCenterL;
          const lip = at(asset.lipRings[0]![0]!, 1);
          // Half the width of the front of the face, in eye-to-lip drops, at a height of the same measure.
          const width = (h: number) => {
            const drop = eye.y - lip;
            let most = 0;
            for (const v of front)
              if (Math.abs((at(v, 1) - lip) / drop - h) < 0.09 && at(v, 2) > eye.z - 0.55 * drop) most = Math.max(most, Math.abs(at(v, 0)));
            return most / drop;
          };
          const [cheek, mouth, chin] = [width(0.5), width(0), width(-0.4)];
          const who = `${s} ${faceShape} ${jawWidthScale}`;
          expect(mouth / cheek, who).toBeGreaterThan(0.64);
          expect(chin, who).toBeGreaterThan(0.325);
          expect(chin, who).toBeLessThan(mouth);
        }
  });

  it('leave a muzzle the room its teeth need', () => {
    for (const s of ANIME) {
      const wolf = face(s, { headMorph: 'muzzle-canine' } as Partial<RigPalette>);
      expect(wolf.jaw_width, s).toBeGreaterThan(-0.2);
      expect(wolf.chin_height, s).toBeGreaterThan(face(s).chin_height! + 0.2);
    }
  });

  it('give a muzzle thin lips, even when somebody asks for fuller ones than before', () => {
    for (const headMorph of ['muzzle-canine', 'muzzle-feline', 'muzzle-equine'] as const) {
      const lips = (o: Partial<RigPalette>) => face('semi-realistic-anime', { ...o, headMorph } as Partial<RigPalette>).lips_fullness!;
      expect(lips({}), headMorph).toBeLessThan(face('semi-realistic-anime').lips_fullness! - 0.7);
      expect(lips({ lipFullness: 'full' }), headMorph).toBeGreaterThan(lips({}));
    }
  });
});

describe('animal heads', () => {
  it('fold the human ears away and leave them out of the line art; people keep theirs', () => {
    const { render } = resolveArtStyle('semi-realistic-anime');
    const tucked = (speciesModel: string) => {
      const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ speciesModel } as never, { age: 24, dressState: 'clothed' }), render);
      try {
        return (rig.root.getObjectByName('head_skin') as Mesh).geometry.userData.inkTuckedVerts as number[] | undefined;
      } finally {
        rig.dispose();
      }
    };
    expect(tucked('anthro-feline')!.length).toBeGreaterThan(40);
    expect(tucked('human')).toBeUndefined();
  });

  it('slide from a full snout to a human face that keeps its fur and animal ears', () => {
    const { render } = resolveArtStyle('semi-realistic-anime');
    const at = (snoutPct?: string) => {
      const pal = rigPaletteFromVisualSpec({ speciesModel: 'anthro-canine', ...(snoutPct ? { snoutPct } : {}) } as never, {
        age: 24,
        dressState: 'clothed',
      });
      const rig = buildProceduralAnimeRig(pal, render);
      try {
        const skin = rig.root.getObjectByName('head_skin') as Mesh;
        skin.geometry.computeBoundingBox();
        return {
          reach: skin.geometry.boundingBox!.max.z,
          nose: !!rig.root.getObjectByName('species_muzzle_canine'),
          ears: !!rig.root.getObjectByName('species_ear_L'),
          drawn: muzzleSpecOf(pal, 'muzzle-canine')?.sections.at(-1)![0],
        };
      } finally {
        rig.dispose();
      }
    };
    const [none, half, full, plain] = [at('0'), at('50'), at('100'), at()];
    expect(full).toEqual(plain);
    expect(half.reach).toBeLessThan(full.reach - 0.02);
    expect(none.reach).toBeLessThan(half.reach - 0.01);
    expect([none.nose, half.nose, full.nose]).toEqual([false, true, true]);
    expect(none.ears).toBe(true);
    expect(none.drawn).toBeUndefined();
    expect(half.drawn).toBeLessThan(full.drawn!);
  });

  it('the realistic style never wears an anime face, whatever the character was given', () => {
    const real = resolveStyleProfile(resolveArtStyle('editorial-realism').render);
    const anime = resolveStyleProfile(resolveArtStyle('semi-realistic-anime').render);
    for (const given of ['soft-moe', 'modern-anime', undefined]) expect(resolveEffectiveFaceArchetype(given, real)).toBe('realistic');
    expect(resolveEffectiveFaceArchetype('soft-moe', anime)).toBe('soft-moe');
  });

  it('only styles without drawn shading cast real shadows on the body', () => {
    const shadows = (id: string) => resolveStudioLighting(resolveArtStyle(id).render).selfShadows;
    expect(shadows('editorial-realism')).toBe(true);
    for (const id of ['semi-realistic-anime', 'soft-anime-cel', 'painterly-cozy', 'semi-realistic-illustrated']) expect(shadows(id), id).toBe(false);
  });
});
