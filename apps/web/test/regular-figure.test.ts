import { describe, it, expect } from 'vitest';
import { activeArtStyle, characterRigPaletteOf, readCharacterDesign } from '@lifesim/bundled';
import { freshGait, gaitBody } from '../src/lib/world/gait-body';
import { regularFigure, regularPalette, regularPose, trouserFit } from '../src/lib/rig2d/regular-figure';
import { body2DOf } from '../src/lib/rig2d/body-2d';

describe('regular 2D character helpers', () => {
  it('computes scaled height and caches frozen designs while rebuilding drafts', () => {
    const art = activeArtStyle();
    const base = readCharacterDesign({
      format: 'lifesim.character.v1',
      label: 'Tall',
      body: { legs: 1.15, torso: 1.05, head: 1.1 },
      face: { eyesTilt: 0.1 },
      like: 'soft-moe',
      details: { hairStyle: 'bob' },
    });
    const frozen = Object.freeze({
      ...base,
      body: Object.freeze({ ...base.body }),
      face: Object.freeze({ ...base.face }),
      details: Object.freeze({ ...base.details }),
    });
    const first = regularFigure(frozen, art);
    const second = regularFigure(frozen, art);
    expect(second).toBe(first);
    expect(first.height).toBeGreaterThan(1.68);
    expect(first.style.render.face?.like).toBe('soft-moe');

    const draft = structuredClone(base);
    const draftA = regularFigure(draft, art);
    draft.body.legs = 0.85;
    const draftB = regularFigure(draft, art);
    expect(draftB).not.toBe(draftA);
    expect(draftB.height).toBeLessThan(draftA.height);
  });

  it('overrides glasses and computes skin shade when skin tone is customized', () => {
    const upperSkin = { skin: '#f2c8b0', skinShade: '#d9a48a' };
    const base = { ...characterRigPaletteOf(null), glasses: true, upperSkin };
    const noGlasses = regularPalette(base, { glassesStyle: 'none' });
    expect(noGlasses.glasses).toBe(false);
    expect(noGlasses.upperSkin).toEqual(upperSkin);

    const recolored = regularPalette(base, { glassesStyle: 'round', skin: '#9d6b4f' });
    expect(recolored.glasses).toBe(true);
    expect(recolored.skin).toBe('#9d6b4f');
    expect(recolored.upperSkin).toBeUndefined();
    expect(recolored.skinShade).toBeTruthy();
    expect(recolored.skinShade).not.toBe('#9d6b4f');
  });

  it('omits the trouser bridge in profile overlap and adds it for a frontal gap', () => {
    const profile = trouserFit(0.2, 1.0, 2.0);
    expect(profile.bridge).toBe(0);
    expect(profile.span).toBeGreaterThan(1.5);

    const front = trouserFit(1.2, 1.0, 2.0);
    expect(front.bridge).toBeGreaterThan(1.2);
    expect(front.span).toBeGreaterThan(front.bridge);
  });

  it('clears relaxed wrists past wide hips without mutating inputs, and keeps activity targets', () => {
    const raw = gaitBody(freshGait(0));
    const snapshot = structuredClone(raw);
    const wideBody = body2DOf({ hips: 1.4, thighs: 1.35, arms: 1.2 })!;

    const relaxed = regularPose(raw, wideBody, true);
    expect(raw).toEqual(snapshot);
    expect(relaxed.lWrist!.x).toBeGreaterThan(raw.lWrist!.x);
    expect(relaxed.rWrist!.x).toBeLessThan(raw.rWrist!.x);

    const target = regularPose(raw, wideBody, false);
    // Still applies body reshape, without rotating the arm out past the hips.
    expect(Math.abs(target.lWrist!.x - relaxed.lWrist!.x)).toBeGreaterThan(0.01);
  });
});
