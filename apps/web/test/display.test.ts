import { describe, expect, it } from 'vitest';
import { applyDisplay, DISPLAY_DEFAULT, readDisplay } from '../src/lib/display';

// T-1802: display preferences read safely and land on the page as data attributes.
describe('display preferences (T-1802)', () => {
  it('reads known values, falls back on anything else', () => {
    expect(readDisplay(null)).toEqual(DISPLAY_DEFAULT);
    expect(readDisplay('not json')).toEqual(DISPLAY_DEFAULT);
    expect(readDisplay(JSON.stringify({ text: 'larger', contrast: 'high', motion: 'reduce' }))).toEqual({
      text: 'larger',
      contrast: 'high',
      motion: 'reduce',
    });
    expect(readDisplay(JSON.stringify({ text: 'huge', contrast: 1, motion: 'reduce' }))).toEqual({ ...DISPLAY_DEFAULT, motion: 'reduce' });
  });
  it('applies to the page root', () => {
    const root = { dataset: {} as DOMStringMap };
    applyDisplay({ text: 'large', contrast: 'high', motion: 'system' }, root);
    expect(root.dataset).toEqual({ text: 'large', contrast: 'high', motion: 'system' });
  });
});
