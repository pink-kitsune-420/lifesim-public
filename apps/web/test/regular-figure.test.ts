import { describe, it, expect } from 'vitest';
import { activeArtStyle, characterRigPaletteOf, readCharacterDesign } from '@lifesim/bundled';
import { freshGait, gaitBody } from '../src/lib/world/gait-body';
import { pickIndividual2D, regularFigure, regularPalette, regularPose, trouserFit } from '../src/lib/rig2d/regular-figure';
import { body2DOf } from '../src/lib/rig2d/body-2d';
import { beginModelSheetFrame, endModelSheetFrame, modelSheetFor } from '../src/lib/rig2d/model-sheet-2d';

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

  it('keeps regular 2D designs active across dress states while chibis stay clothed-only', () => {
    const chibi = { id: 'chibi' };
    const regular = { id: 'regular' };

    expect(pickIndividual2D(undefined, chibi, regular)).toEqual({ kind: 'chibi', value: chibi });
    expect(pickIndividual2D('clothed', chibi, regular)).toEqual({ kind: 'chibi', value: chibi });
    expect(pickIndividual2D('clothed', null, regular)).toEqual({ kind: 'regular', value: regular });
    expect(pickIndividual2D('clothed', null, null)).toBeNull();

    for (const state of ['basewear', 'underwear', 'uncensored'] as const) {
      expect(pickIndividual2D(state, chibi, regular)).toEqual({ kind: 'regular', value: regular });
      expect(pickIndividual2D(state, chibi, null)).toBeNull();
      expect(pickIndividual2D(state, null, regular)).toEqual({ kind: 'regular', value: regular });
    }
  });

  it('preserves uncensored dressState, age, and customAnatomy when applying regular palette overrides', () => {
    const customAnatomy = { adultModHooks: true };
    const base = {
      ...characterRigPaletteOf(null),
      dressState: 'uncensored' as const,
      age: 26,
      customAnatomy,
      upperSkin: { skin: '#f2c8b0', skinShade: '#d9a48a' },
    };
    const out = regularPalette(base, { skin: '#9d6b4f', hair: '#3b405f' });
    expect(out.dressState).toBe('uncensored');
    expect(out.age).toBe(26);
    expect(out.customAnatomy).toBe(customAnatomy);
    expect(out.skin).toBe('#9d6b4f');
    expect(out.hair).toBe('#3b405f');
    expect(out.upperSkin).toBeUndefined();
    expect(out.skinShade).toBeTruthy();
    expect(out.skinShade).not.toBe('#9d6b4f');
  });

  it('budgets uncached model-sheet bakes per frame and lazily populates pelvis sheets', () => {
    const style = activeArtStyle();
    const pA = { ...characterRigPaletteOf(null), buildScale: 0.91, heightScale: 0.97 };
    const pB = { ...characterRigPaletteOf(null), buildScale: 1.13, heightScale: 1.06 };

    beginModelSheetFrame(1);
    const sA = modelSheetFor(pA, style, { needPelvis: false });
    expect(sA).not.toBeNull();
    expect(sA!.pelvis).toBeUndefined();
    const sBDeferred = modelSheetFor(pB, style, { needPelvis: false });
    expect(sBDeferred).toBeNull();
    expect(endModelSheetFrame()).toBe(true);

    // Next frame bakes pB, then cache hits no longer consume budget.
    beginModelSheetFrame(1);
    const sB = modelSheetFor(pB, style, { needPelvis: false });
    expect(sB).not.toBeNull();
    expect(modelSheetFor(pA, style, { needPelvis: false })).toBe(sA);
    expect(endModelSheetFrame()).toBe(false);

    // Lazily populate pelvis sheet on the existing cached entry when undressed.
    beginModelSheetFrame(1);
    const sAFull = modelSheetFor(pA, style, { needPelvis: true });
    expect(sAFull).toBe(sA);
    expect(sAFull!.pelvis).toBeTruthy();
    expect(sAFull!.pelvisShell).toBeTruthy();
    expect(endModelSheetFrame()).toBe(false);
  });
});
