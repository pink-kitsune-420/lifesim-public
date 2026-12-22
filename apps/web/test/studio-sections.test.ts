import { describe, expect, it } from 'vitest';
import { characterRegistry } from '../src/lib/studio/character';
import { SECTIONS, sectionOf, sectionOrder, tabForSection } from '../src/lib/studio/sections';

const labels = SECTIONS.map((s) => s.label) as string[];

describe('character editor sections', () => {
  const defs = characterRegistry([]).list();
  it('puts every property in exactly one known section, with no catch-all bucket', () => {
    for (const d of defs) expect(labels, d.id).toContain(d.category);
    expect(defs.some((d) => d.category === 'Appearance')).toBe(false);
  });
  it('files each kind of setting where a player would look for it', () => {
    const at = (key: string) => defs.find((d) => d.id === 'lifesim.look.' + key)?.category;
    expect(at('speciesModel')).toBe('Species & Body Plan');
    expect(at('boneSkull')).toBe('Skin & Marks');
    expect(at('surfaceMedium')).toBe('Skin & Marks');
    expect(at('boneWardrobe')).toBe('Species & Body Plan');
    expect(at('leftOptic')).toBe('Face');
    expect(at('repairAbility')).toBe('Skin & Marks');
    expect(at('garmentDrapePct')).toBe('Outfit & Accessories');
    expect(at('forearmLenPct')).toBe('Body');
    expect(at('skinMark1')).toBe('Skin & Marks');
    expect(at('eyeColor')).toBe('Face');
    expect(at('hairStyle')).toBe('Hair');
    expect(at('orthodontics')).toBe('Mouth, Teeth & Nails');
    expect(at('glasses')).toBe('Outfit & Accessories');
    expect(at('lungType')).toBe('Health & Physiology');
    expect(sectionOf('somethingNew')).toBe('Body');
  });
  it('keeps body regions as subgroups and gives every section its own editor page', () => {
    expect(defs.find((d) => d.id === 'lifesim.look.forearmLenPct')?.subcategory).toBe('Arms');
    for (const s of SECTIONS) expect(tabForSection(s.label)).toBe(s.id);
    expect(new Set(SECTIONS.map((s) => tabForSection(s.label))).size).toBe(SECTIONS.length);
    expect(sectionOrder('Species & Body Plan')).toBeLessThan(sectionOrder('Anatomy & Add-ons'));
  });
  it('files add-on fields under Anatomy & Add-ons, named by their add-on', () => {
    const ext = {
      id: 'demo',
      label: 'Demo mod',
      fields: [{ key: 'size', label: 'Size', kind: 'slider', min: 0, max: 100, default: 50, section: 'Shape' }],
    };
    const d = characterRegistry([ext as never])
      .list()
      .find((x) => x.id === 'demo:size');
    expect(d).toMatchObject({ category: 'Anatomy & Add-ons', subcategory: 'Demo mod · Shape' });
  });
});
