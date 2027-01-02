import { describe, expect, it } from 'vitest';
import { BUNDLED_MODS, DEFAULT_MODS, settingsIn, storeCatalogForPlace, WIKI_KINDS, wikiOf, wikiWorlds, type WikiEntry } from '../src';

const worlds = wikiWorlds(BUNDLED_MODS, [...DEFAULT_MODS]);
const wiki = wikiOf(worlds);
const entry = (id: string): WikiEntry => wiki.find((e) => e.id === id)!;
const words = (e: WikiEntry, label: string) =>
  e.facts.find((f) => f.label === label)?.lines.map((l) => l.map((t) => (typeof t === 'string' ? t : t.text)).join('')) ?? [];

describe('the wiki', () => {
  it('has an entry for every world, and something of every kind', () => {
    expect(wiki.filter((e) => e.kind === 'worlds').map((e) => e.id)).toEqual(settingsIn(BUNDLED_MODS).map((m) => `worlds/${m.id}`));
    for (const k of WIKI_KINDS) expect(wiki.filter((e) => e.kind === k.id).length).toBeGreaterThan(10);
  });

  it('only links to what is there, and names each thing once', () => {
    const ids = new Set(wiki.map((e) => e.id));
    expect(ids.size).toBe(wiki.length);
    const dead = wiki.flatMap((e) =>
      e.facts.flatMap((f) => f.lines.flat().flatMap((t) => (typeof t === 'string' || ids.has(t.to) ? [] : [`${e.id} → ${t.to}`]))),
    );
    expect(dead).toEqual([]);
  });

  it('says nothing broken', () => {
    const odd = wiki.filter((e) => !e.title.trim() || /undefined|NaN|\[object|ƒ|=>/.test(JSON.stringify(e)));
    expect(odd.map((e) => e.id)).toEqual([]);
  });

  it('leads from a shop to an item to what it is for', () => {
    const butter = entry('items/ing.butter');
    expect(words(butter, 'Sold at').some((l) => l.startsWith('Corner Market, Linden City: €'))).toBe(true);
    expect(words(butter, 'Used to cook')).toContain('Herb Scrambled Eggs');
    expect(words(entry('recipes/cook.recipe.herb-eggs'), 'Ingredients')).toContain('Unsalted Butter');
    expect(words(entry('jobs/city.barista'), 'Where')).toEqual(['Bean & Bloom, Linden City']);
  });

  it('keeps later things out of earlier worlds', () => {
    expect(entry('items/laptop').worlds.sort()).toEqual(['city', 'sunreach', 'town']);
    expect(entry('items/budget-smartphone').worlds).not.toContain('glimmerfell');
    expect(entry('items/longsword').worlds).not.toContain('stone-hearth');
  });

  it('surfaces fragility and liquid info on items and hides small.* prop items', () => {
    expect(words(entry('items/ing.eggs'), 'Fragile')).toEqual(['Eggshell (breaks if dropped hard)']);
    expect(words(entry('items/ing.eggs'), 'Spills')).toEqual([]);
    expect(words(entry('items/wine'), 'Fragile')).toEqual(['Glass (breaks if dropped hard)']);
    expect(words(entry('items/wine'), 'Spills')).toEqual(['Red wine']);
    expect(words(entry('items/ing.olive-oil'), 'Spills')).toEqual(['Oil']);
    expect(words(entry('items/ing.milk'), 'Spills')).toEqual(['Milk']);
    expect(words(entry('items/ing.butter'), 'Fragile')).toEqual([]);
    expect(words(entry('items/ing.butter'), 'Spills')).toEqual([]);
    expect(wiki.filter((e) => e.id.startsWith('items/small.'))).toEqual([]);
    for (const { game } of worlds) {
      for (const placeId of Object.keys(game.world.places)) {
        const soldSmall = storeCatalogForPlace(game, placeId).filter((s) => s.item.id.startsWith('small.'));
        expect(soldSmall, `${game.world.scenario}/${placeId}`).toEqual([]);
      }
    }
  });
});
