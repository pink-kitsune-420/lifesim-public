import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, auditBuiltinPacks, auditJsonPackCoherence } from '../src/index';

describe('Pack Authenticity Audit — all 13 built-in game packs', () => {
  it('passes symmetric conflicts, era-matched worldKit, trafficMode, and 18+ invariants across all 13 packs', () => {
    const report = auditBuiltinPacks(BUNDLED_MODS);
    expect(report.entries.length).toBe(13);
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);

    const byId = new Map(report.entries.map((e) => [e.packId, e]));
    expect(byId.get('stone-hearth')?.worldKit).toBe('primitive');
    expect(byId.get('stone-hearth')?.trafficMode).toBe('none');
    expect(byId.get('ironbridge')?.worldKit).toBe('industrial');
    expect(byId.get('ironbridge')?.trafficMode).toBe('steam-carriage');
    expect(byId.get('brassworks')?.worldKit).toBe('steampunk');
    expect(byId.get('brassworks')?.trafficMode).toBe('steampunk');
    expect(byId.get('new-foundry')?.worldKit).toBe('industrial');
    expect(byId.get('new-foundry')?.trafficMode).toBe('vintage');
    expect(byId.get('oakridge')?.trafficMode).toBe('vintage');
    expect(byId.get('sunreach')?.worldKit).toBe('solarpunk');
    expect(byId.get('sunreach')?.trafficMode).toBe('solarpunk');
    expect(byId.get('highspire')?.worldKit).toBe('arcane');
    expect(byId.get('highspire')?.trafficMode).toBe('arcane');
    expect(byId.get('aldermere')?.trafficMode).toBe('medieval-cart');
    expect(byId.get('glimmerfell')?.trafficMode).toBe('medieval-cart');
  });

  it('produces non-blocking advisory warnings for inconsistent community JSON packs', () => {
    const warnings = auditJsonPackCoherence({
      id: 'bad-caveman',
      tags: ['primitive'],
      worldProfile: { eraFamily: 'scifi', capabilities: { gridPower: true } },
      vehicles: [{ id: 'sport-car', name: 'Sports Car', mode: 'car' }],
    });
    expect(warnings.length).toBeGreaterThanOrEqual(2);
    expect(auditJsonPackCoherence({ id: 'clean-modern', tags: ['modern'], worldProfile: { eraFamily: 'modern' } })).toEqual([]);
  });
});
