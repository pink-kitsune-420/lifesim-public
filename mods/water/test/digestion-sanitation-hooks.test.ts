import { describe, expect, it, afterEach } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  acquireAndPlaceExternalFurniture,
  bathroomUrgencyOf,
  BUNDLED_MODS,
  civicLawExtensionsOf,
  colonCleanlinessOf,
  configureDigestion,
  DEFAULT_MODS,
  digestionOf,
  divergentNeedSummaryOf,
  editionControlSectionsOf,
  ensureSanitationWorld,
  externalAugmentsOf,
  externalFurnitureById,
  externalFurnitureOf,
  externalSpellsOf,
  flushBowel,
  furnitureInPlace,
  infuseColonFluid,
  ingestPortion,
  receiveWasteAtDistrict,
  registerCivicLawExtension,
  registerDivergentNeedHook,
  registerEditionAddon,
  registerEditionControlSection,
  registerExternalAugment,
  registerExternalFurniture,
  registerExternalSpell,
  sanitationAtDistrict,
  SANITATION_MODE,
  setEditionAddonEnabled,
  storedMass,
  tableCouncilMotion,
  unregisterCivicLawExtension,
  unregisterDivergentNeedHook,
  unregisterEditionAddon,
  unregisterEditionControlSection,
  unregisterExternalAugment,
  unregisterExternalFurniture,
  unregisterExternalSpell,
  useBathroom,
} from '@lifesim/bundled';

const ADDON_ID = 'test.slice-a.addon';
const { content } = loadMods(
  BUNDLED_MODS,
  DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue'),
);

function boot(sanitationMode?: 'off' | 'gentle' | 'realistic') {
  const g = Game.create(content, 'city.new-in-town', {
    seed: 42,
    player: { name: 'Avery', pronouns: 'they', age: 25 },
  });
  if (sanitationMode) g.setOption(SANITATION_MODE, sanitationMode);
  ensureSanitationWorld(g);
  return { content, g };
}

afterEach(() => {
  unregisterExternalFurniture('test.ext-lounger');
  unregisterExternalAugment('test.ext-aug');
  unregisterExternalSpell('test.ext-spell');
  unregisterCivicLawExtension('test.ext-law');
  unregisterDivergentNeedHook('test.ext-need');
  unregisterEditionControlSection('test.ext-section');
  setEditionAddonEnabled(ADDON_ID, false);
  unregisterEditionAddon(ADDON_ID);
});

describe('Slice A — digestion-to-sanitation loop and neutral extension registries', () => {
  it('keeps digestionOf undefined until enabled and routes useBathroom into district sanitation replay-safely', () => {
    const { content, g } = boot('gentle');
    const pid = g.player.id;
    expect(digestionOf(g, pid)).toBeUndefined();
    expect(bathroomUrgencyOf(g, pid)).toEqual({ bladderPct: 0, bowelPct: 0, urgency: 'none' });

    const dist = g.world.places[g.player.location]!.district;
    const beforeSite = sanitationAtDistrict(g.world, dist)!;
    expect(beforeSite).toBeTruthy();

    configureDigestion(g, pid, { enabled: true });
    ingestPortion(g, pid, { water: 500, solids: 250, fiber: 60 });
    g.advance(240);
    const dBefore = digestionOf(g, pid)!;
    expect(dBefore.bladder + dBefore.bowel).toBeGreaterThan(0);

    const rngBefore = structuredClone(g.rng.state);
    const res = useBathroom(g, pid);
    expect(res.ok).toBe(true);
    expect(res.totalGrams).toBeGreaterThan(0);
    expect(g.rng.state).toEqual(rngBefore);

    const afterSite = sanitationAtDistrict(g.world, dist)!;
    expect(afterSite.fill).toBeGreaterThan(beforeSite.fill);
    expect(afterSite.biologicalInputKg ?? 0).toBeGreaterThan(0);

    const replayed = Game.replay(content, g.log);
    expect(replayed.world).toEqual(g.world);
  });

  it('respects off / gentle / realistic sanitation modes and reports urgency thresholds', () => {
    const offBoot = boot('off');
    const distOff = offBoot.g.world.places[offBoot.g.player.location]!.district;
    expect(receiveWasteAtDistrict(offBoot.g, distOff, { urineGrams: 500, solidGrams: 300 }).fillDelta).toBe(0);

    const gentleBoot = boot('gentle');
    const realBoot = boot('realistic');
    const distG = gentleBoot.g.world.places[gentleBoot.g.player.location]!.district;
    const distR = realBoot.g.world.places[realBoot.g.player.location]!.district;
    const gRes = receiveWasteAtDistrict(gentleBoot.g, distG, { urineGrams: 500, solidGrams: 300 });
    const rRes = receiveWasteAtDistrict(realBoot.g, distR, { urineGrams: 500, solidGrams: 300 });
    expect(rRes.fillDelta).toBeGreaterThan(gRes.fillDelta);

    configureDigestion(gentleBoot.g, gentleBoot.g.player.id, { enabled: true });
    ingestPortion(gentleBoot.g, gentleBoot.g.player.id, { water: 1800, solids: 600, fiber: 80 });
    gentleBoot.g.advance(420);
    const urg = bathroomUrgencyOf(gentleBoot.g, gentleBoot.g.player.id);
    expect(['mild', 'urgent', 'critical']).toContain(urg.urgency);
  });

  it('gates adultOnly neutral extension hooks behind enabled 18+ addon and actorAge >= 18', () => {
    const { g } = boot();
    registerExternalFurniture({
      id: 'test.ext-lounger',
      def: { id: 'test.ext-lounger', slot: 'seating', name: 'a velvet lounger', tv: 1.2, decor: 2 },
      label: 'Velvet Lounger',
      price: 50,
      description: 'Test external seating.',
      adultOnly: true,
    });
    registerExternalAugment({
      id: 'test.ext-aug',
      label: 'Test Augment',
      category: 'cyber',
      price: 100,
      description: 'Test augment.',
      adultOnly: true,
    });
    registerExternalSpell({
      id: 'test.ext-spell',
      label: 'Test Spell',
      school: 'mending',
      cost: 10,
      description: 'Test spell.',
      adultOnly: true,
    });
    registerCivicLawExtension({
      id: 'test.ext-law',
      label: 'Test Zoning Charter',
      about: 'Test law extension.',
      usual: 'open',
      choices: [
        { id: 'open', label: 'Open', says: 'charters are open' },
        { id: 'licensed', label: 'Licensed', says: 'charters require a permit' },
      ],
      adultOnly: true,
    });
    registerDivergentNeedHook({
      id: 'test.ext-need',
      adultOnly: true,
      metricsFor: () => [{ id: 'test-res', label: 'Reserve', valueText: '75%', pct: 75 }],
    });
    registerEditionControlSection({
      id: 'test.ext-section',
      addonId: ADDON_ID,
      title: 'Test Controls',
      adultOnly: true,
      fields: () => [],
    });

    // Disabled addon blocks all adultOnly entries
    expect(externalFurnitureOf(25)).toHaveLength(0);
    expect(externalAugmentsOf(25)).toHaveLength(0);
    expect(externalSpellsOf(25)).toHaveLength(0);
    expect(civicLawExtensionsOf(25)).toHaveLength(0);
    expect(editionControlSectionsOf(25)).toHaveLength(0);
    expect(divergentNeedSummaryOf(g, g.player.id).metrics.some((m) => m.id === 'test-res')).toBe(false);

    registerEditionAddon({ id: ADDON_ID, label: 'Test 18+', description: 'Test addon.', ageGate: 18 });
    setEditionAddonEnabled(ADDON_ID, true);

    // Under-18 still strictly blocked
    expect(externalFurnitureOf(17)).toHaveLength(0);
    expect(externalAugmentsOf(17)).toHaveLength(0);
    expect(externalSpellsOf(17)).toHaveLength(0);
    expect(civicLawExtensionsOf(17)).toHaveLength(0);
    expect(editionControlSectionsOf(17)).toHaveLength(0);

    // Adult >= 18 passes
    expect(externalFurnitureById('test.ext-lounger', 24)?.label).toBe('Velvet Lounger');
    expect(externalAugmentsOf(24)).toHaveLength(1);
    expect(externalSpellsOf(24)).toHaveLength(1);
    expect(civicLawExtensionsOf(24)).toHaveLength(1);
    expect(editionControlSectionsOf(24)).toHaveLength(1);
    expect(divergentNeedSummaryOf(g, g.player.id).metrics.some((m) => m.id === 'test-res')).toBe(true);

    // Place external furniture at home & verify resolution
    const homeId = g.player.homeId!;
    g.addStats(g.player.id, { money: 200 });
    const placed = acquireAndPlaceExternalFurniture(g, g.player.id, homeId, 'test.ext-lounger');
    expect(placed.ok).toBe(true);
    expect(furnitureInPlace(g, homeId).some((f) => f.id === 'test.ext-lounger')).toBe(true);

    // Council law extension can be tabled on an area if present
    const areaId = g.content.customRegistry<{ id: string }>('areas')?.all()?.[0]?.id;
    if (areaId) {
      const m = tableCouncilMotion(g, areaId, 'test.ext-law', 'licensed', g.player.id);
      expect(m.ok).toBe(true);
    }
  });

  it('infuses and flushes lower-tract fluid with exact mass balance, sanitation routing, and replay parity', () => {
    const { content, g } = boot('gentle');
    const pid = g.player.id;
    const dist = g.world.places[g.player.location]!.district;
    expect(infuseColonFluid(g, pid, { volumeMl: 600 }).ok).toBe(false);

    configureDigestion(g, pid, { enabled: true });
    ingestPortion(g, pid, { water: 300, solids: 260, fiber: 40 });
    g.advance(300);
    const siteBefore = sanitationAtDistrict(g.world, dist)!;
    const rngBefore = structuredClone(g.rng.state);

    const inf = infuseColonFluid(g, pid, { volumeMl: 800, retentionMinutes: 8, solution: 'saline' });
    expect(inf.ok).toBe(true);
    expect(inf.infusedGrams).toBe(800);
    expect(colonCleanlinessOf(g, pid).retainedMl).toBe(800);
    expect(colonCleanlinessOf(g, pid).retentionMinutesLeft).toBeGreaterThan(0);

    g.advance(10);
    const flush = flushBowel(g, pid);
    expect(flush.ok).toBe(true);
    expect(flush.fluidGrams).toBeGreaterThan(0);
    expect(flush.totalGrams).toBeGreaterThanOrEqual(flush.fluidGrams);
    expect(flush.cleanliness01).toBeGreaterThanOrEqual(0.85);
    expect(colonCleanlinessOf(g, pid).retainedMl).toBe(0);
    expect(g.rng.state).toEqual(rngBefore);

    const s = digestionOf(g, pid)!;
    expect(storedMass(s) + s.recovered + s.absorbed + s.discharged).toBeCloseTo(s.ingested, 5);

    const siteAfter = sanitationAtDistrict(g.world, dist)!;
    expect(siteAfter.fill).toBeGreaterThan(siteBefore.fill);
    expect(siteAfter.biologicalInputKg ?? 0).toBeGreaterThan(siteBefore.biologicalInputKg ?? 0);

    const replayed = Game.replay(content, g.log);
    expect(replayed.world).toEqual(g.world);
  });

  it('routes fluid-only enema flushes (solidGrams === 0) into district sanitation', () => {
    const { g } = boot('gentle');
    const pid = g.player.id;
    const dist = g.world.places[g.player.location]!.district;
    const siteBefore = sanitationAtDistrict(g.world, dist)!;
    configureDigestion(g, pid, { enabled: true });
    infuseColonFluid(g, pid, { volumeMl: 600, retentionMinutes: 6, solution: 'saline' });
    const flush = flushBowel(g, pid);
    expect(flush.ok).toBe(true);
    expect(flush.solidGrams).toBe(0);
    expect(flush.fluidGrams).toBe(600);
    const siteAfter = sanitationAtDistrict(g.world, dist)!;
    expect(siteAfter.fill).toBeGreaterThan(siteBefore.fill);
    expect(siteAfter.biologicalInputKg ?? 0).toBeCloseTo(0.6, 3);
  });
});
