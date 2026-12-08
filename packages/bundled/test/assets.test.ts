import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import type { ImageSource } from '@lifesim/images';
import {
  BUNDLED_MODS,
  DEFAULT_MODS,
  assetStore,
  buildAssetCatalog,
  ensureWorldSeededWebsites,
  exportUnifiedArtPack,
  generateSingleAsset,
  importUnifiedArtPack,
  itemArtSvg,
  resolveItemAsset,
  resolveWebsiteBanner,
  saveCustomAsset,
  websiteBannerSvg,
  allWebsitesOf,
} from '../src';

const OFFLINE_MODS = DEFAULT_MODS.filter((id) => id !== 'ai' && id !== 'ai-dialogue');

describe('MIT Procedural Vector Art & Unified Game Asset Generator', () => {
  it('generates deterministic MIT SVG art for items and websites offline', () => {
    const bike = itemArtSvg({ id: 'veh.bike', label: 'City Bicycle', category: 'Vehicles' });
    const coat = itemArtSvg({ id: 'gar.coat', label: 'Rain Coat', category: 'Clothes', slot: 'outerwear' });
    expect(bike.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(coat.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(bike).not.toBe(coat);

    const newsBanner = websiteBannerSvg(
      { domain: 'news.local', title: 'Local Wire', category: 'News' },
      { worldName: 'Linden City', era: 'contemporary' },
    );
    const cyberBanner = websiteBannerSvg({ domain: 'neon.net', title: 'Neon Grid', category: 'Tech' }, { worldName: 'Neo Port', era: 'cyberpunk' });
    expect(newsBanner.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(cyberBanner).not.toBe(newsBanner);
  });

  it('builds item & website catalogs, resolves matched venue sites, generates raster upgrades, and round-trips unified art packs', async () => {
    const { content } = loadMods(BUNDLED_MODS, OFFLINE_MODS);
    const g = Game.create(content, 'city.new-in-town', {
      seed: 31,
      player: { name: 'Avery', pronouns: 'they', age: 25 },
    });
    ensureWorldSeededWebsites(g);

    const catalog = buildAssetCatalog(g);
    const itemEntries = catalog.filter((c) => c.kind === 'item');
    const webEntries = catalog.filter((c) => c.kind === 'web');
    expect(itemEntries.length).toBeGreaterThan(10);
    expect(webEntries.length).toBeGreaterThanOrEqual(8);

    // Local venue site resolves its matching real place id for photo-hero banners
    const cafeSite = allWebsitesOf(g).find((s) => s.domain.includes('bean'));
    expect(cafeSite).toBeDefined();
    const banner = resolveWebsiteBanner(g, cafeSite!);
    expect(banner.matchedPlaceId).toBeDefined();
    expect(banner.url.startsWith('data:image/')).toBe(true);

    // Generating a single raster asset upgrades resolveItemAsset seamlessly
    const fakeSource: ImageSource = {
      id: 'test:mock',
      async draw() {
        return 'data:image/png;base64,iVBORw0KGgo=';
      },
    };
    const firstItem = itemEntries[0]!;
    const before = resolveItemAsset({ id: firstItem.subject, label: firstItem.label });
    expect(before.generated).toBe(false);

    const drawnUrl = await generateSingleAsset(g, firstItem, { source: fakeSource });
    expect(drawnUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
    const after = resolveItemAsset({ id: firstItem.subject, label: firstItem.label });
    expect(after.generated).toBe(true);
    expect(after.url).toBe('data:image/png;base64,iVBORw0KGgo=');

    // Custom upload + unified .art-pack.json export/import round-trip
    await saveCustomAsset(webEntries[0]!.key, 'data:image/png;base64,AAAA');
    const exported = await exportUnifiedArtPack(g);
    expect(exported.assets?.[firstItem.key]).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(exported.assets?.[webEntries[0]!.key]).toBe('data:image/png;base64,AAAA');

    assetStore.reset();
    expect(assetStore.get(firstItem.key)).toBeUndefined();

    const imported = await importUnifiedArtPack(g, exported);
    expect(imported.assetsAdded).toBeGreaterThanOrEqual(2);
    expect(assetStore.get(firstItem.key)).toBe('data:image/png;base64,iVBORw0KGgo=');
    assetStore.reset();
  });
});
