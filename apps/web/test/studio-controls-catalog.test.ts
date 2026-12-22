import { describe, expect, it } from 'vitest';
import { characterRegistry } from '../src/lib/studio/character';
import { CONTROL_GROUPS, SECTIONS } from '../src/lib/studio/sections';
import { STAGE_VIEW_CONTROLS, buildControlContext, evaluateControlState } from '../src/lib/studio/control-catalog';
import { StudioDocument } from '../src/lib/studio/document';
import type { AnatomyModExtension } from '@lifesim/bundled';

const sectionLabels = SECTIONS.map((s) => s.label) as string[];
const validGroups = new Set<string>(CONTROL_GROUPS);

describe('Phase 9 declarative control catalog', () => {
  const registry = characterRegistry([]);
  const defs = registry.list();

  it('assigns every built-in property a valid group, section, label, and rendererSupport', () => {
    expect(defs.length).toBeGreaterThan(80);
    for (const d of defs) {
      expect(sectionLabels, d.id).toContain(d.category);
      expect(d.group && validGroups.has(d.group), `${d.id} group=${d.group}`).toBe(true);
      expect(['2d', '3d', 'both'], `${d.id} rendererSupport=${d.rendererSupport}`).toContain(d.rendererSupport);
      expect(d.label.trim().length, d.id).toBeGreaterThan(0);
    }
  });

  it('exposes explicit View group controls with rendererSupport and disabled reasons', () => {
    expect(STAGE_VIEW_CONTROLS.length).toBeGreaterThanOrEqual(8);
    for (const vc of STAGE_VIEW_CONTROLS) {
      expect(vc.group).toBe('View');
      expect(['2d', '3d', 'both']).toContain(vc.rendererSupport);
      expect(vc.label.trim().length).toBeGreaterThan(0);
    }
    const rendererCtrl = STAGE_VIEW_CONTROLS.find((c) => c.id === 'view.renderer')!;
    expect(rendererCtrl.unavailableReason?.({ imported: true })).toMatch(/VRM|GLB/);
    expect(rendererCtrl.unavailableReason?.({ imported: false })).toBeUndefined();
    const spritesCtrl = STAGE_VIEW_CONTROLS.find((c) => c.id === 'view.sprites')!;
    expect(spritesCtrl.unavailableReason?.({ paired: true })).toMatch(/pair/i);
    expect(spritesCtrl.unavailableReason?.({ imported: true })).toMatch(/built-in/i);
  });

  it('evaluates visibleWhen predicates for conditional controls', () => {
    const readWith = (overrides: Record<string, string | number | boolean>) => (id: string) =>
      overrides[id] ?? registry.get(id)?.default;

    expect(registry.visible('lifesim.look.aidSide', readWith({ 'lifesim.look.mobilityAid': 'none' }))).toBe(false);
    expect(registry.visible('lifesim.look.aidSide', readWith({ 'lifesim.look.mobilityAid': 'white-cane' }))).toBe(true);
    expect(registry.visible('lifesim.look.aidSide', readWith({ 'lifesim.look.mobilityAid': 'walking-stick' }))).toBe(true);

    expect(registry.visible('lifesim.look.boneWardrobe', readWith({ 'lifesim.look.speciesModel': 'human' }))).toBe(false);
    expect(registry.visible('lifesim.look.boneWardrobe', readWith({ 'lifesim.look.speciesModel': 'skeleton' }))).toBe(true);
    expect(registry.visible('lifesim.look.spectralArm', readWith({ 'lifesim.look.speciesModel': 'skeleton' }))).toBe(true);

    expect(registry.visible('lifesim.look.ghostTouch', readWith({ 'lifesim.look.speciesModel': 'human' }))).toBe(false);
    expect(registry.visible('lifesim.look.ghostTouch', readWith({ 'lifesim.look.speciesModel': 'ghost' }))).toBe(true);

    expect(registry.visible('lifesim.look.gumChew', readWith({ 'lifesim.look.bubbleGum': 'off' }))).toBe(false);
    expect(registry.visible('lifesim.look.gumColor', readWith({ 'lifesim.look.bubbleGum': 'off' }))).toBe(false);
    expect(registry.visible('lifesim.look.gumChew', readWith({ 'lifesim.look.bubbleGum': 'chew' }))).toBe(true);
    expect(registry.visible('lifesim.look.gumColor', readWith({ 'lifesim.look.bubbleGum': 'blow' }))).toBe(true);
  });

  it('returns non-empty human-readable disabled reasons whenever available() blocks a control', () => {
    const readWith = (overrides: Record<string, string | number | boolean>) => (id: string) =>
      overrides[id] ?? registry.get(id)?.default;

    const coatReason = registry.disabled('lifesim.look.coatHex', readWith({ 'lifesim.look.coatColor': 'species-markings' }));
    expect(coatReason).toMatch(/skin tone sets the base color/i);
    expect(registry.disabled('lifesim.look.coatHex', readWith({ 'lifesim.look.coatColor': 'species-palette' }))).toBeUndefined();

    for (const organ of ['lungType', 'pumpType', 'abdominalType', 'exchangeModel']) {
      const reason = registry.disabled(`lifesim.look.${organ}`, readWith({ 'lifesim.look.speciesModel': 'skeleton' }));
      expect(reason, organ).toMatch(/bone body/i);
      expect(registry.disabled(`lifesim.look.${organ}`, readWith({ 'lifesim.look.speciesModel': 'human' })), organ).toBeUndefined();
    }
  });

  it('keeps 3D-fallback features editable in 2D mode with non-blocking renderer hints', () => {
    const readDefault = (id: string) => registry.get(id)?.default;
    const ctx2D = buildControlContext({ speciesModel: 'human' }, '2d');
    const ctx3D = buildControlContext({ speciesModel: 'human' }, '3d');

    const glasses2D = evaluateControlState(registry, 'lifesim.look.glasses', readDefault, ctx2D)!;
    expect(glasses2D.visible).toBe(true);
    expect(glasses2D.disabledReason).toBeUndefined();
    expect(glasses2D.rendererSupport).toBe('3d');
    expect(glasses2D.rendererHint).toMatch(/flat-from-3D/i);

    const glasses3D = evaluateControlState(registry, 'lifesim.look.glasses', readDefault, ctx3D)!;
    expect(glasses3D.rendererHint).toBeUndefined();
  });

  it('registers add-on extensions under Anatomy with rendererSupport and custom render hooks intact', () => {
    const renderHook = () => {};
    const ext = {
      id: 'demo.addon',
      label: 'Demo Add-on',
      fields: [
        {
          key: 'featureA',
          label: 'Feature A',
          kind: 'slider',
          min: 0,
          max: 100,
          defaultValue: 20,
          section: 'Custom',
          studio: {
            rendererSupport: '3d',
            available: (read: (k: string) => string | number | boolean | undefined) =>
              read('demo.addon:enabled') ? undefined : 'Enable feature first.',
            render: renderHook,
          },
        },
        {
          key: 'enabled',
          label: 'Enabled',
          kind: 'toggle',
          defaultValue: false,
          section: 'Custom',
        },
      ],
    } as unknown as AnatomyModExtension;

    const extReg = characterRegistry([ext]);
    const def = extReg.get('demo.addon:featureA')!;
    expect(def.category).toBe('Anatomy & Add-ons');
    expect(def.group).toBe('Anatomy');
    expect(def.rendererSupport).toBe('3d');
    expect(extReg.disabled('demo.addon:featureA', () => false)).toBe('Enable feature first.');
    expect(extReg.disabled('demo.addon:featureA', () => true)).toBeUndefined();

    // Loading a saved document still succeeds even when a dependent control is currently disabled.
    const validLungId = extReg.get('lifesim.look.lungType')!.options!.at(-1)!.id;
    const doc = new StudioDocument(extReg, { 'lifesim.look.speciesModel': 'skeleton', 'lifesim.look.lungType': validLungId });
    expect(doc.read('lifesim.look.lungType')).toBe(validLungId);
    doc.dispose();
  });
});
