import type { Game, WorldRulesDef } from '@lifesim/engine';

const DEFAULT_FORBIDDEN = [
  'magic',
  'dragon',
  'wizard',
  'spaceship',
  'laser',
  'alien',
  'teleport',
  'vampire',
  'zombie',
  'dungeon',
  'spell',
  'cyberware',
  'lightsaber',
  'sorcerer',
];

/** Resolve the active setting's WorldRulesDef, preferring custom world packs or the active city/town setting. */
export function worldRulesOf(game: Game): WorldRulesDef {
  const all = (game.content.customRegistry<WorldRulesDef>('world-rules')?.all() ?? []) as WorldRulesDef[];
  if (all.length === 1) return all[0]!;
  if (all.length > 1) {
    const placeIds = Object.keys(game.world.places);
    const districtIds = Object.keys(game.world.districts);
    // Prefer a custom pack's rules when its districts or places exist in this world.
    for (const rule of [...all].reverse()) {
      const prefix = rule.id.split('.')[0];
      if (!prefix || prefix === 'city' || prefix === 'town') continue;
      if (placeIds.some((id) => id.startsWith(`${prefix}.`)) || districtIds.some((id) => id.startsWith(`${prefix}-`) || id === prefix)) {
        return rule;
      }
    }
    if (placeIds.some((id) => id.startsWith('town.')) || districtIds.includes('harbour')) {
      const townRule = all.find((r) => r.id === 'town.rules');
      if (townRule) return townRule;
    }
    if (placeIds.some((id) => id.startsWith('city.')) || districtIds.includes('oldtown')) {
      const cityRule = all.find((r) => r.id === 'city.rules');
      if (cityRule) return cityRule;
    }
    return all[all.length - 1]!;
  }

  const districts = Object.values(game.world.districts);
  const firstName = districts[0]?.name ?? 'Local';
  return {
    id: 'default.rules',
    worldName: firstName,
    era: 'contemporary',
    tone: 'grounded everyday life',
    domainSuffix: '.local',
    loreSummary: `Everyday life across ${districts.map((d) => d.name).join(', ') || 'the neighborhood'}.`,
    allowedTopics: ['cafes', 'food', 'jobs', 'housing', 'local news', 'weather', 'markets', 'parks', 'music', 'books', 'community'],
    forbiddenConcepts: DEFAULT_FORBIDDEN,
    maxAutoSites: 24,
  };
}
