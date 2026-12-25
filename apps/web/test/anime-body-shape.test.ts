import { describe, expect, it } from 'vitest';
import { resolveArtStyle } from '@lifesim/images';
import { animeProportionAmount, styledProportions, ANIME_PROPORTION_TARGETS } from '../src/lib/rig3d/anime-body-shape';
import { resolveStyleProfile } from '../src/lib/rig3d/style-profile';

const profileOf = (id: Parameters<typeof resolveArtStyle>[0]) => resolveStyleProfile(resolveArtStyle(id).render);

describe('art-style body proportions', () => {
  it('leaves realistic styles and semi-realistic-illustrated untouched', () => {
    const pal = { headScale: 1, legLenScale: 1 };
    expect(styledProportions(pal, profileOf('editorial-realism'))).toBe(pal);
    expect(styledProportions(pal, profileOf('semi-realistic-illustrated'))).toBe(pal);
    expect(profileOf('semi-realistic-illustrated').bodyShapeAmount).toBe(0);
    expect(animeProportionAmount({ stylization: 0 })).toBe(0);
  });

  it('gives soft anime cel the full anime targets', () => {
    const out = styledProportions({}, profileOf('soft-anime-cel'));
    expect(out.headScale).toBeCloseTo(ANIME_PROPORTION_TARGETS.head, 5);
    expect(out.legLenScale).toBeCloseTo(ANIME_PROPORTION_TARGETS.leg, 5);
    expect(out.footPct).toBeCloseTo(100 * ANIME_PROPORTION_TARGETS.foot, 4);
  });

  it('gives anime people an anime body, not only an anime head', () => {
    const anime = profileOf('semi-realistic-anime');
    const out = styledProportions({ shoulderScale: 1.1, neckPct: 100, armScale: 1 }, anime);
    expect(out.neckPct!).toBeLessThan(70);
    expect(out.headScale!).toBeGreaterThan(1.2);
    expect(out.shoulderScale!).toBeLessThan(1);
    expect(out.armScale!).toBeLessThan(0.9);
    expect(out.legLenScale!).toBeGreaterThan(1.05);
    // Broad shoulders are still broader than narrow ones.
    expect(out.shoulderScale!).toBeGreaterThan(styledProportions({ shoulderScale: 0.9 }, anime).shoulderScale!);
  });

  it('never slims anyone past what the sliders allow, which is as far as clothes are fitted', () => {
    const anime = profileOf('soft-anime-cel');
    expect(styledProportions({ shoulderScale: 0.8, armScale: 0.78 }, anime)).toMatchObject({ shoulderScale: 0.78, armScale: 0.76 });
    // A species already narrower than that keeps its own build.
    expect(styledProportions({ shoulderScale: 0.6 }, anime).shoulderScale).toBe(0.6);
  });

  it('scales with stylization, so semi-realistic anime sits in between', () => {
    const semi = styledProportions({}, profileOf('semi-realistic-anime')).headScale!;
    expect(semi).toBeGreaterThan(1);
    expect(semi).toBeLessThan(ANIME_PROPORTION_TARGETS.head);
    let prev = 0;
    for (let s = 0; s <= 1.0001; s += 0.1) {
      const a = animeProportionAmount({ stylization: s });
      expect(a).toBeGreaterThanOrEqual(prev);
      prev = a;
    }
  });

  it("multiplies a character's own proportions instead of replacing them", () => {
    const anime = profileOf('soft-anime-cel');
    const dwarf = styledProportions({ legLenScale: 0.76, headScale: 1.02, handPct: 110 }, anime);
    const human = styledProportions({}, anime);
    expect(dwarf.legLenScale! / human.legLenScale!).toBeCloseTo(0.76, 5);
    expect(dwarf.headScale! / human.headScale!).toBeCloseTo(1.02, 5);
    expect(dwarf.handPct! / human.handPct!).toBeCloseTo(1.1, 5);
  });
});
