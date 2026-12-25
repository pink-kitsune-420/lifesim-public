import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import {
  AI_PROVIDER_PRESETS,
  BUNDLED_MODS,
  DEFAULT_MODS,
  allWebsitesOf,
  commitLiveExpansion,
  draftLiveExpansion,
  draftSiteArticle,
  draftWebsite,
  draftWorldPackOffline,
  ensureWorldSeededWebsites,
  evaluateWebQuery,
  fetchAvailableModels,
  loreCodexOf,
  isSetting,
  modsForSetting,
  packToMod,
  worldKitOf,
  worldMapChunkDb,
  publishGeneratedSite,
  publishSiteArticle,
  resolveDiegeticWebPage,
  saveDrivenNewsStories,
  searchLocalWeb,
  worldRulesOf,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');

describe('AI Provider Presets, Procedural Web Generator, World Architect & Live World Forge', () => {
  it('provides local and optional cloud AI presets and queries /models cleanly', async () => {
    expect(AI_PROVIDER_PRESETS.some((p) => p.id === 'ollama' && p.kind === 'local')).toBe(true);
    expect(AI_PROVIDER_PRESETS.some((p) => p.id === 'openrouter' && p.kind === 'cloud')).toBe(true);

    const mockFetch = (async () =>
      ({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'qwen2.5:7b' }, { id: 'llama3.2:3b' }] }),
      }) as unknown as Response) as typeof fetch;

    const res = await fetchAvailableModels('http://127.0.0.1:11434/v1', '', mockFetch);
    expect(res.ok).toBe(true);
    expect(res.models).toEqual(['llama3.2:3b', 'qwen2.5:7b']);

    const bad = await fetchAvailableModels('not-a-url', '', mockFetch);
    expect(bad.ok).toBe(false);
  });

  it('generates persistent in-game websites & fresh articles offline and replays identically', async () => {
    const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
    const g = Game.create(content, 'city.new-in-town', {
      seed: 77,
      player: { name: 'Kai', pronouns: 'they', age: 25 },
    });

    const drafted = await draftWebsite(g, 'vinyl records forum');
    expect(drafted.source).toBe('offline');
    expect(drafted.site.domain).toBe('vinyl-records-forum.local');
    expect(drafted.site.articles?.length).toBe(3);

    publishGeneratedSite(g, drafted.site);
    expect(allWebsitesOf(g).some((s) => s.domain === 'vinyl-records-forum.local')).toBe(true);
    expect(searchLocalWeb(g, 'vinyl').some((h) => h.domain === 'vinyl-records-forum.local')).toBe(true);

    const fresh = await draftSiteArticle(g, drafted.site, 'Rare Jazz Pressings');
    publishSiteArticle(g, drafted.site.domain, fresh.article);
    const updated = allWebsitesOf(g).find((s) => s.domain === 'vinyl-records-forum.local')!;
    expect(updated.articles?.length).toBe(4);
    expect(updated.articles?.[0]?.title).toBe('Rare Jazz Pressings');

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('architects a complete standalone playable World Pack passing packToMod and Game.create', () => {
    const { pack } = draftWorldPackOffline('Rainy cyberpunk neon port with credits');
    const built = packToMod(pack);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    // It is a world to pick, not something added to another.
    expect(isSetting(built.mod)).toBe(true);
    expect(built.mod.tags).toContain('sci-fi');

    const { content } = loadMods([...BUNDLED_MODS, built.mod], [...OFFLINE_MODS, built.mod.id]);
    const scenario = content.scenarios.all().find((s) => s.id.startsWith(`${built.pack.id}.`));
    expect(scenario).toBeDefined();

    const g = Game.create(content, scenario!.id, {
      seed: 55,
      player: { name: 'Vex', pronouns: 'they', age: 26 },
    });
    expect(Object.keys(g.world.districts).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(g.world.places).length).toBeGreaterThanOrEqual(5);
    expect(Object.keys(g.world.characters).length).toBeGreaterThanOrEqual(4);
    expect(loreCodexOf(g).length).toBeGreaterThanOrEqual(2);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('spawns live places, residents, and lore via World Forge with full replay equality', async () => {
    const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
    const g = Game.create(content, 'city.new-in-town', {
      seed: 88,
      player: { name: 'Sam', pronouns: 'she', age: 27 },
    });

    const placeDraft = await draftLiveExpansion(g, 'place', 'Midnight Ramen Bar', 'oldtown');
    expect(commitLiveExpansion(g, placeDraft.draft).ok).toBe(true);
    expect(g.world.places[placeDraft.draft.id]?.name).toBe('Midnight Ramen Bar');

    const npcDraft = await draftLiveExpansion(g, 'npc', 'Kenji the late-night ramen chef', 'oldtown');
    expect(commitLiveExpansion(g, npcDraft.draft).ok).toBe(true);
    expect(g.world.characters[npcDraft.draft.id]).toBeDefined();

    const loreDraft = await draftLiveExpansion(g, 'lore', 'The Old Clocktower Secret', 'oldtown');
    expect(commitLiveExpansion(g, loreDraft.draft).ok).toBe(true);
    expect(loreCodexOf(g).some((l) => l.title.includes('Clocktower'))).toBe(true);

    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('enforces WorldRulesDef across settings & packs with auto-seeded sites, live save news, and diegetic 404s', async () => {
    // 1. Linden City rules, auto-seeding, live news, grounded resolution & 404 rejection
    const { content: cityContent } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
    const city = Game.create(cityContent, 'city.new-in-town', {
      seed: 42,
      player: { name: 'Avery', pronouns: 'they', age: 25 },
    });
    const cityRules = worldRulesOf(city);
    expect(cityRules.worldName).toBe('Linden City');
    expect(cityRules.domainSuffix).toBe('.linden');
    expect(cityRules.forbiddenConcepts).toContain('dragon');

    const seeded = ensureWorldSeededWebsites(city);
    expect(seeded).toBeGreaterThanOrEqual(2);
    expect(ensureWorldSeededWebsites(city)).toBe(0);
    expect(allWebsitesOf(city).some((s) => s.domain.endsWith('.linden'))).toBe(true);

    const stories = saveDrivenNewsStories(city);
    expect(stories.length).toBeGreaterThanOrEqual(2);

    const bad = await resolveDiegeticWebPage(city, 'dragon magic spells');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.code).toBe(404);
      expect(bad.suggestions.length).toBeGreaterThan(0);
    }

    const grounded = await resolveDiegeticWebPage(city, 'LNDX');
    expect(grounded.ok).toBe(true);
    if (grounded.ok) {
      expect(grounded.site.domain).toBe('lndx-investor.linden');
      expect(allWebsitesOf(city).some((s) => s.domain === 'lndx-investor.linden')).toBe(true);
    }
    expect(Game.replay(cityContent, city.log).world).toEqual(city.world);

    // 2. Harrow Bay resolves .bay rules
    const { content: townContent } = loadMods(BUNDLED_MODS, [...OFFLINE_MODS.filter((m) => m !== 'city'), 'town']);
    const bay = Game.create(townContent, 'town.cottage', {
      seed: 19,
      player: { name: 'Rowan', pronouns: 'he', age: 30 },
    });
    expect(worldRulesOf(bay).worldName).toBe('Harrow Bay');
    expect(worldRulesOf(bay).domainSuffix).toBe('.bay');

    // 3. Cyberpunk Pack v2 worldRules allows synth/cyberware (.net) while 404ing dragons
    const { pack } = draftWorldPackOffline('Rainy cyberpunk neon port with credits');
    const built = packToMod(pack);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const { content: cyberContent } = loadMods([...BUNDLED_MODS, built.mod], [...OFFLINE_MODS, built.mod.id]);
    const scenario = cyberContent.scenarios.all().find((s) => s.id.startsWith(`${built.pack.id}.`))!;
    const cyber = Game.create(cyberContent, scenario.id, {
      seed: 99,
      player: { name: 'Nova', pronouns: 'she', age: 24 },
    });
    expect(worldRulesOf(cyber).era).toBe('cyberpunk');
    expect(worldRulesOf(cyber).domainSuffix).toBe('.net');
    expect(evaluateWebQuery(cyber, 'synth cyberware').allowed).toBe(true);
    const cyberPage = await resolveDiegeticWebPage(cyber, 'synth cyberware');
    expect(cyberPage.ok).toBe(true);
    if (cyberPage.ok) expect(cyberPage.site.domain.endsWith('.net')).toBe(true);
    const cyber404 = await resolveDiegeticWebPage(cyber, 'dragon wizard');
    expect(cyber404.ok).toBe(false);
    expect(Game.replay(cyberContent, cyber.log).world).toEqual(cyber.world);
  });

  it('builds what it makes from the kit of its age, and leaves out what that age has not got', () => {
    const start = (prompt: string) => {
      const built = packToMod(draftWorldPackOffline(prompt).pack);
      if (!built.ok) throw new Error(built.errors.join(' '));
      const all = [...BUNDLED_MODS, built.mod];
      const { content } = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS));
      expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
      const scenario = content.scenarios.all().find((s) => s.id.startsWith(built.mod.id))!;
      const g = Game.create(content, scenario.id, { seed: 4, player: { name: 'Vex', pronouns: 'they', age: 26 } });
      g.advance(60);
      expect(Game.replay(content, g.log).world).toEqual(g.world);
      return { g, mods: content.mods.map((m) => m.id), tiles: worldMapChunkDb.curatedChunks(g.world) };
    };
    const future = start('Rainy cyberpunk neon port with credits');
    expect(worldKitOf(future.g.world)?.id).toBe('sci-fi');
    // The streets of a city, built differently.
    expect(future.tiles.every((t) => t.kit === 'sci-fi' && t.roads.some((r) => r.road === 'avenue'))).toBe(true);
    expect(future.mods).toContain('transport');
    const old = start('A fantasy kingdom of dragons and guilds');
    expect(worldKitOf(old.g.world)?.id).toBe('medieval');
    expect(old.tiles.some((t) => t.landmarks.some((l) => l.kind === 'town-wall'))).toBe(true);
    expect(old.mods).not.toContain('transport');
    expect(old.mods).not.toContain('firearms');
    const plain = start('A quiet modern town with a bakery');
    expect(worldKitOf(plain.g.world)).toBeNull();
  });

  it('walls off one street when the idea is a world after the end', () => {
    const built = packToMod(draftWorldPackOffline('A quiet valley after a zombie outbreak').pack);
    if (!built.ok) throw new Error(built.errors.join(' '));
    const all = [...BUNDLED_MODS, built.mod];
    const { content } = loadMods(all, modsForSetting(all, built.mod.id, DEFAULT_MODS, DEFAULT_MODS));
    expect(content.problems.filter((p) => p.severity === 'error')).toEqual([]);
    const g = Game.create(content, content.scenarios.all().find((s) => s.id.startsWith(built.mod.id))!.id, {
      seed: 4,
      player: { name: 'Vex', pronouns: 'they', age: 26 },
    });
    expect(worldKitOf(g.world)?.id).toBe('ruined');
    expect(g.world.flags.outbreak).toBe(true);
    expect(worldMapChunkDb.curatedChunks(g.world).some((t) => t.tended)).toBe(true);
    const lost = Object.values(g.world.characters).filter((c) => c.flags.lost);
    expect(lost).toHaveLength(4);
    expect(lost.every((c) => !g.world.places[c.location]!.tags.includes('safe-house'))).toBe(true);
    // Its own recipe is on the bench, and makes something this world has.
    const made = content
      .customRegistry<{ id: string; makes: { item: string } }>('crafting-recipes')!
      .all()
      .find((r) => r.id.startsWith(built.mod.id))!;
    expect(content.items.has(made.makes.item)).toBe(true);
    for (let i = 0; i < 24; i++) g.advance(60);
    expect(Game.replay(content, g.log).world).toEqual(g.world);
  });

  it('keeps an outbreak in a castle or on a space station where it is', () => {
    const kit = (idea: string) => (({ worldKit, outbreak }) => ({ worldKit, outbreak }))(draftWorldPackOffline(idea).pack);
    expect(kit('A medieval castle under siege by zombies')).toEqual({ worldKit: 'medieval', outbreak: true });
    expect(kit('An outbreak on a space station')).toEqual({ worldKit: 'sci-fi', outbreak: true });
    expect(kit('A post-apocalyptic future')).toEqual({ worldKit: 'ruined', outbreak: true });
    expect(kit('A seaside town')).toEqual({ worldKit: undefined, outbreak: undefined });
  });
});
