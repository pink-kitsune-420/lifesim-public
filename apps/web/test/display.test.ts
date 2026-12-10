import { describe, expect, it } from 'vitest';
import { applyDisplay, DISPLAY_DEFAULT, readDisplay } from '../src/lib/display';
import { getActiveAnatomyDetail, getAnatomyDetailSetting, resetAnatomyDetailForTests } from '../src/lib/rig3d/anatomy-detail';

// T-1802: display preferences read safely and land on the page as data attributes.
describe('display preferences (T-1802)', () => {
  it('reads known values, falls back on anything else', () => {
    expect(readDisplay(null)).toEqual(DISPLAY_DEFAULT);
    expect(readDisplay('not json')).toEqual(DISPLAY_DEFAULT);
    expect(readDisplay(JSON.stringify({ text: 'larger', contrast: 'high', motion: 'reduce' }))).toEqual({
      text: 'larger',
      contrast: 'high',
      motion: 'reduce',
      artStyle: { id: 'semi-realistic-anime' },
      anatomyDetail: 'auto',
      anatomyDetailAdvanced: {},
    });
    expect(
      readDisplay(JSON.stringify({ anatomyDetail: 'ultra', anatomyDetailAdvanced: { regionSubdivision: 1, softTissueHz: 7, maxSkinContacts: 4 } })),
    ).toMatchObject({
      anatomyDetail: 'ultra',
      anatomyDetailAdvanced: { regionSubdivision: 1, maxSkinContacts: 4 },
    });
    expect(readDisplay(JSON.stringify({ anatomyDetail: 'max' })).anatomyDetail).toBe('auto');
    expect(readDisplay(JSON.stringify({ artStyle: { id: 'painterly-cozy' } })).artStyle).toEqual({ id: 'painterly-cozy' });
    expect(readDisplay(JSON.stringify({ artStyle: { id: 'nope' } })).artStyle).toEqual({ id: 'semi-realistic-anime' });
    expect(readDisplay(JSON.stringify({ text: 'huge', contrast: 1, motion: 'reduce' }))).toEqual({ ...DISPLAY_DEFAULT, motion: 'reduce' });
  });
  it('applies to the page root', () => {
    const root = { dataset: {} as DOMStringMap };
    applyDisplay(
      { text: 'large', contrast: 'high', motion: 'system', artStyle: { id: 'soft-anime-cel' }, anatomyDetail: 'low', anatomyDetailAdvanced: {} },
      root,
    );
    expect(root.dataset).toEqual({ text: 'large', contrast: 'high', motion: 'system', artStyle: 'soft-anime-cel' });
    expect(getAnatomyDetailSetting()).toBe('low');
    expect(getActiveAnatomyDetail().regionSubdivision).toBe(0);
    applyDisplay({ ...DISPLAY_DEFAULT, anatomyDetail: 'high', anatomyDetailAdvanced: { regionSubdivision: 1 } }, root);
    expect(getActiveAnatomyDetail()).toMatchObject({ level: 'high', regionSubdivision: 1 });
    resetAnatomyDetailForTests();
  });
});
