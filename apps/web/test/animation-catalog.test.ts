import { describe, expect, it } from 'vitest';
import {
  BODY_ANIMATION_CATALOG,
  ORAL_ANIMATION_ACTIONS,
  ORAL_ANIMATION_CATALOG,
  ORAL_ANIMATION_MODES,
  animationCatalogOf,
  filterAnimationCatalog,
} from '../src/lib/rig3d';

const noFilters = { query: '', category: 'all', source: 'all', activeOnly: false } as const;

describe('universal animation catalog', () => {
  it('lists every built-in body and oral layer under stable namespaced ids', () => {
    const catalog = animationCatalogOf([]);
    expect(catalog).toHaveLength(29);
    expect(BODY_ANIMATION_CATALOG.map((entry) => entry.bodyLoop)).toContain('pose-static');
    expect(ORAL_ANIMATION_CATALOG.map((entry) => entry.oralAction)).toEqual([
      ...ORAL_ANIMATION_MODES.map((mode) => mode.id),
      ...ORAL_ANIMATION_ACTIONS.map((action) => action.id),
    ]);
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(catalog.every((entry) => entry.sourceKind === 'builtin')).toBe(true);
  });

  it('adapts registered add-on clips without requiring new metadata', () => {
    const entry = animationCatalogOf([{ id: 'studio.test:gesture', label: 'Test gesture' }]).at(-1);
    expect(entry).toMatchObject({
      id: 'mod:studio.test:gesture',
      category: 'body',
      sourceKind: 'addon',
      sourceLabel: 'Registered add-on',
      cameraPreset: 'full',
      modAnimationId: 'studio.test:gesture',
    });
  });

  it('uses optional provider, category, discovery, and camera metadata', () => {
    const entry = animationCatalogOf([
      {
        id: 'studio.test:contact',
        label: 'Test contact',
        category: 'contact',
        description: 'Inspect a registered contact clip.',
        source: 'Studio Tests',
        tags: ['calibration', 'runtime'],
        cameraPreset: 'upper',
      },
    ]).at(-1);
    expect(entry).toMatchObject({ sourceLabel: 'Studio Tests', category: 'contact', cameraPreset: 'upper' });
    expect(filterAnimationCatalog([entry!], [], { ...noFilters, query: 'calibration' })).toEqual([entry]);
    expect(filterAnimationCatalog([entry!], [], { ...noFilters, query: 'missing' })).toEqual([]);
  });

  it('filters source, category, and active layers independently', () => {
    const catalog = animationCatalogOf([{ id: 'studio.test:oral', label: 'Test oral', category: 'oral', source: 'Studio Tests' }]);
    expect(filterAnimationCatalog(catalog, [], { ...noFilters, source: 'addon', category: 'oral' }).map((entry) => entry.id)).toEqual([
      'mod:studio.test:oral',
    ]);
    expect(filterAnimationCatalog(catalog, ['body:walk', 'oral:lick'], { ...noFilters, activeOnly: true }).map((entry) => entry.id)).toEqual([
      'body:walk',
      'oral:lick',
    ]);
    expect(filterAnimationCatalog(catalog, [], { ...noFilters, activeOnly: true })).toEqual([]);
  });
});
