import { describe, expect, it } from 'vitest';
import {
  describeDentalSummary,
  parseDentalTeethMap,
  resolveDentalChart,
  serializeDentalTeethMap,
  toothKind,
  toothLabel,
  VISIBLE_LOWER_TEETH,
  VISIBLE_UPPER_TEETH,
} from '../src';

describe('32-Tooth Dental Tracking & Character Context', () => {
  it('resolves all 32 Universal teeth with deterministic variation and context tinting', () => {
    const cleanYoung = resolveDentalChart({}, { actorId: 'npc-1', age: 22, hygienePct: 95, hydrationPct: 90, vitCPct: 85 });
    const olderTired = resolveDentalChart(
      { enamelCare: 'warm-ivory' },
      { actorId: 'npc-1', age: 62, hygienePct: 35, hydrationPct: 30, vitCPct: 40, caffeinated: true, hasToothache: true },
    );

    expect(cleanYoung.teeth).toHaveLength(32);
    expect(VISIBLE_UPPER_TEETH).toHaveLength(14);
    expect(VISIBLE_LOWER_TEETH).toHaveLength(14);
    expect(cleanYoung.intactCount).toBe(32);
    expect(cleanYoung.missingCount).toBe(0);
    expect(olderTired.enamelBrightness).toBeLessThan(cleanYoung.enamelBrightness);
    expect(olderTired.enamelWarmth).toBeGreaterThan(cleanYoung.enamelWarmth);
    expect(olderTired.gumVitality).toBeLessThan(cleanYoung.gumVitality);
    expect(olderTired.teeth.some((t) => t.sensitive)).toBe(true);
    expect(toothKind(6)).toBe('canine');
    expect(toothLabel(8)).toContain('Upper Right Central Incisor');
  });

  it('serializes sparse per-tooth overrides and summarizes notable dental traits', () => {
    const serialized = serializeDentalTeethMap({ 8: 'chipped', 14: 'gold-crown', 20: 'missing', 2: 'healthy' });
    expect(serialized).toBe('8:chipped,14:gold-crown,20:missing');
    expect(parseDentalTeethMap(serialized)).toEqual({ 8: 'chipped', 14: 'gold-crown', 20: 'missing' });

    const chart = resolveDentalChart({
      dentalAlignment: 'slight-gap',
      orthodontics: 'metal-braces',
      dentalTeeth: serialized,
    });
    expect(chart.intactCount).toBe(31);
    expect(chart.missingCount).toBe(1);
    expect(chart.chippedCount).toBe(1);
    const summary = describeDentalSummary(chart);
    expect(summary).toContain('metal dental braces');
    expect(summary).toContain('front teeth');
    expect(summary).toContain('chipped front tooth');
    expect(summary).toContain('gold tooth crown');
    expect(summary).toContain('missing tooth gap');
  });
});
