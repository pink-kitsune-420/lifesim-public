// Optional modern-setting mod: Browsable In-Game Internet (WebSiteDef registry & Browser hub section).

import type { Game, Json, ModDefinition, WebArticleDef, WebSiteDef } from '@lifesim/engine';

export const DEFAULT_WEBSITES: WebSiteDef[] = [
  {
    id: 'web.news',
    domain: 'news.local',
    title: 'Local Wire & Forecast',
    category: 'News',
    tagline: 'Daily weather, market headlines, and city happenings.',
    builtin: 'news',
  },
  {
    id: 'web.bank',
    domain: 'bank.local',
    title: 'Online Banking',
    category: 'Finance',
    tagline: 'Checking, high-yield savings, custom transfers, and term deposits.',
    builtin: 'bank',
  },
  {
    id: 'web.exchange',
    domain: 'exchange.local',
    title: 'Market Exchange',
    category: 'Finance',
    tagline: 'Live stock & ETF quotes, sparklines, dividends, and instant trading.',
    builtin: 'exchange',
  },
  {
    id: 'web.jobs',
    domain: 'jobs.local',
    title: 'Jobs & Housing Board',
    category: 'Classifieds',
    tagline: 'Openings, hourly rates, workplaces, and rental listings.',
    builtin: 'jobs',
  },
  {
    id: 'web.shop',
    domain: 'shop.local',
    title: 'Local Direct Store',
    category: 'Shopping',
    tagline: 'Browse local stores and order clothes, gear, and home items with delivery.',
    builtin: 'shop',
  },
  {
    id: 'web.social',
    domain: 'social.local',
    title: 'Neighborhood Feed',
    category: 'Social',
    tagline: 'Public notices, local chatter, and updates from people you know.',
    builtin: 'social',
  },
  {
    id: 'web.recipes',
    domain: 'recipes.local',
    title: 'Hearth & Pan',
    category: 'Food & Drink',
    tagline: 'Recipes from what’s in your fridge, meal ideas, and grocery lists.',
    builtin: 'recipes',
  },
  {
    id: 'web.wiki',
    domain: 'wiki.local',
    title: 'City Guide & Wiki',
    category: 'Reference',
    tagline: 'Directory of districts, attributes, traits, character states, and money tips.',
    builtin: 'wiki',
  },
];

/** True when the internet mod is active in the current game world. */
export function isInternetAvailable(game: Game): boolean {
  return game.world.mods.some((m) => m.id === 'internet') && !!game.content.customRegistry<WebSiteDef>('websites');
}

/** All websites in the active world: built-ins, Pack v2 custom sites, and event-sourced generated sites. */
export function allWebsitesOf(game: Game): WebSiteDef[] {
  const base = (game.content.customRegistry<WebSiteDef>('websites')?.all() ?? []) as WebSiteDef[];
  const gen = (game.world.flags.generatedSites as unknown as WebSiteDef[] | undefined) ?? [];
  const byDomain = new Map<string, WebSiteDef>();
  for (const s of base) byDomain.set(s.domain.toLowerCase(), s);
  for (const s of gen) byDomain.set(s.domain.toLowerCase(), s);
  return [...byDomain.values()];
}

export const internet: ModDefinition = {
  id: 'internet',
  name: 'Web Browser',
  version: '0.1.0',
  description:
    'A browsable in-game internet for modern settings: news, online banking, stock exchange, job board, online shopping, social feed, and custom pack websites.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    const sites = api.defineRegistry<WebSiteDef>('websites');
    for (const site of DEFAULT_WEBSITES) sites.add(site);

    api.event<{ site: WebSiteDef; seeded?: boolean }>({
      id: 'web.site.add',
      reduce(world, d) {
        const prev = ((world.flags.generatedSites as unknown as WebSiteDef[] | undefined) ?? []).filter(
          (s) => s.domain.toLowerCase() !== d.site.domain.toLowerCase(),
        );
        prev.push(structuredClone(d.site));
        world.flags.generatedSites = prev as unknown as Json;
        if (d.seeded) world.flags.webSeeded = true;
      },
      describe: (d) => `Discovered website ${d.site.domain}`,
    });

    api.event<{ domain: string; article: WebArticleDef }>({
      id: 'web.article.add',
      reduce(world, d) {
        const list = structuredClone((world.flags.generatedSites as unknown as WebSiteDef[] | undefined) ?? []);
        const target = list.find((s) => s.domain.toLowerCase() === d.domain.toLowerCase());
        if (!target) return;
        target.articles = [structuredClone(d.article), ...(target.articles ?? [])].slice(0, 20);
        world.flags.generatedSites = list as unknown as Json;
      },
      describe: (d) => `New article on ${d.domain}: ${d.article.title}`,
    });

    api.hubSection({
      id: 'web',
      label: 'Browser',
      summary: 'News, banking, markets, jobs, shops and guides',
      icon: 'web',
      order: 55,
      keywords: ['internet', 'web', 'browser', 'news', 'stocks', 'exchange', 'online', 'wiki', 'delivery', 'shop'],
    });
  },
};
