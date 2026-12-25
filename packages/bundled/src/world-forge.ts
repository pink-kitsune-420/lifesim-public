// Unified AI + Offline Procedural World Forge:
// 1. On-demand persistent Website & Article Generator for BrowserHub
// 2. 1-prompt Standalone World Pack Architect for Pack & World Studio
// 3. Preview-before-spawn Live Mid-Game World Expander (Places, NPCs, Lore Codex)

import { ruin, soundsInfected, soundsRuined } from './world-forge-ruined';
import {
  hm,
  money,
  type Character,
  type Content,
  type Game,
  type LoreEntry,
  type Place,
  type Pronouns,
  type WebArticleDef,
  type WebSiteDef,
} from '@lifesim/engine';
import {
  buildAiContinuityContext,
  MONEY,
  customStoryletsOf,
  routineSpot,
  sanitizeCustomStorylet,
  storyDirectorConfigOf,
  type AcuteAilmentDef,
  type Budget,
  type CustomConditionSpec,
  type CustomPlaceSpec,
  type CustomStoryletSpec,
  type LocalizedInjuryDef,
  type SubstanceDef,
  type WorldCalendarEventSpec,
  weatherOver,
} from '@lifesim/mod-core-life';
import { providerFor } from '@lifesim/mod-ai';
import { startStory } from '@lifesim/mod-story';
import { portfolioSummary } from '@lifesim/mod-bank';
import { slugify } from './pack-studio';

export function loreCodexOf(game: Game): LoreEntry[] {
  const fromReg = (game.content.customRegistry<LoreEntry>('lore')?.all() ?? []) as LoreEntry[];
  const fromWorld = (game.world.flags.lore as unknown as LoreEntry[] | undefined) ?? [];
  const seen = new Set<string>();
  const out: LoreEntry[] = [];
  for (const e of [...fromWorld, ...fromReg]) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

// ============================================================================
// 1. Procedural / AI Website & Article Generator
// ============================================================================

export function normalizeDomain(input: string): string {
  const raw = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  if (!raw) return 'community.local';
  if (/^[a-z0-9-]+\.[a-z]{2,10}$/.test(raw)) return raw;
  return `${slugify(raw, 'local-hub').slice(0, 22)}.local`;
}

export function draftWebsiteOffline(game: Game, topicOrDomain: string): { site: WebSiteDef; source: 'offline'; note: string } {
  const clean = topicOrDomain.trim() || 'Neighborhood Hub';
  const domain = normalizeDomain(clean);
  const titleBase = clean
    .replace(/\.[a-z]{2,10}$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 42);
  const title = titleBase || 'Local Dispatch';
  const districts = Object.values(game.world.districts);
  const places = Object.values(game.world.places).filter((p) => p.public);
  const d1 = districts[0]?.name ?? 'Old Town';
  const d2 = districts[1]?.name ?? d1;
  const p1 = places[0]?.name ?? 'the corner café';
  const p2 = places[1]?.name ?? 'the park';
  const weather = (weatherOver(game.world) as { label?: string } | undefined)?.label?.toLowerCase() ?? 'mild';
  const topStock = portfolioSummary(game).positions[0];

  const category = /recipe|food|cook|cafe|coffee/i.test(clean)
    ? 'Food & Living'
    : /tech|code|dev|cyber|synth/i.test(clean)
      ? 'Tech & Culture'
      : /stock|market|finance|crypto|trade/i.test(clean)
        ? 'Finance'
        : /mystery|lore|history|secret|rumor/i.test(clean)
          ? 'Local Lore'
          : 'Community';

  const site: WebSiteDef = {
    id: `gen.${slugify(domain, 'site')}`,
    domain,
    title,
    category,
    tagline: `Independent local stories, guides, and reader threads covering ${title.toLowerCase()} across ${d1} and ${d2}.`,
    generated: true,
    articles: [
      {
        title: `Weekend Guide: ${title} Around ${d1}`,
        tag: 'Featured',
        body: `Even with ${weather} skies over ${d1}, regulars near ${p1} have been trading tips all week. Readers say stopping by early beats the rush and leaves plenty of room to catch up with neighbors.`,
      },
      {
        title: `Reader Thread: Hidden Gems Near ${p2}`,
        tag: 'Community',
        body: `Locals from ${d2} compiled their favorite quiet benches, late-night snacks, and neighborhood shortcuts. "You don't need to spend much to have a great afternoon," writes one regular.`,
      },
      {
        title: topStock ? `Local Pulse: What ${topStock.def.ticker} Means for Town` : `Notes From Around ${d2}`,
        tag: 'Pulse',
        body: topStock
          ? `With ${topStock.def.name} (${topStock.def.ticker}) trading near ${money(topStock.price)}, small shopkeepers around ${d1} say steady foot traffic matters more than headline swings.`
          : `Shopkeepers around ${d2} say word of mouth still drives the liveliest evenings in town.`,
      },
    ],
  };
  return { site, source: 'offline', note: `Generated ${domain} offline from your world’s districts, places, and market pulse.` };
}

export async function draftWebsite(game: Game, topicOrDomain: string): Promise<{ site: WebSiteDef; source: 'ai' | 'offline'; note: string }> {
  const fallback = draftWebsiteOffline(game, topicOrDomain);
  const provider = providerFor(game.content);
  if (!provider) return fallback;

  const places = Object.values(game.world.places)
    .filter((p) => p.public)
    .slice(0, 10)
    .map((p) => p.name)
    .join(', ');
  const districts = Object.values(game.world.districts)
    .map((d) => d.name)
    .join(', ');

  const res = await provider.complete({
    context: buildAiContinuityContext(game, { purpose: 'web' }).text,
    schemaName: 'generated_website',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'category', 'tagline', 'articles'],
      properties: {
        title: { type: 'string' },
        category: { type: 'string' },
        tagline: { type: 'string' },
        articles: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['title', 'body', 'tag'],
            properties: {
              title: { type: 'string' },
              body: { type: 'string' },
              tag: { type: 'string' },
            },
          },
        },
      },
    },
    maxTokens: 520,
    temperature: 0.75,
    messages: [
      {
        role: 'system',
        content:
          'You create grounded, believable in-game local websites for a life simulation browser. Return strict JSON with a crisp title, category, 1-sentence tagline, and 3 short articles (2-3 sentences each) referencing ONLY the provided districts and places.',
      },
      {
        role: 'user',
        content: `Requested website/topic: "${topicOrDomain.trim()}" (domain: ${fallback.site.domain})\nDistricts: ${districts}\nPublic places: ${places}`,
      },
    ],
  });

  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { ...fallback, note: `AI unavailable — drafted ${fallback.site.domain} procedurally instead.` };
  }
  const raw = res.json as Record<string, unknown>;
  const articles: WebArticleDef[] = Array.isArray(raw.articles)
    ? raw.articles
        .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
        .map((a) => ({
          title: typeof a.title === 'string' && a.title.trim() ? a.title.trim().slice(0, 90) : 'Local Post',
          body: typeof a.body === 'string' && a.body.trim() ? a.body.trim().slice(0, 420) : '',
          tag: typeof a.tag === 'string' && a.tag.trim() ? a.tag.trim().slice(0, 24) : 'Local',
        }))
        .filter((a) => a.body)
        .slice(0, 5)
    : [];

  return {
    source: 'ai',
    note: `Drafted ${fallback.site.domain} with ${res.model}. Review or edit before publishing.`,
    site: {
      ...fallback.site,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 60) : fallback.site.title,
      category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 28) : fallback.site.category,
      tagline: typeof raw.tagline === 'string' && raw.tagline.trim() ? raw.tagline.trim().slice(0, 160) : fallback.site.tagline,
      articles: articles.length ? articles : fallback.site.articles,
    },
  };
}

export async function draftSiteArticle(
  game: Game,
  site: WebSiteDef,
  topic = '',
): Promise<{ article: WebArticleDef; source: 'ai' | 'offline'; note: string }> {
  const places = Object.values(game.world.places).filter((p) => p.public);
  const pick = places[Math.floor(game.world.time / 15) % Math.max(1, places.length)];
  const fallback: WebArticleDef = {
    title: topic.trim() ? topic.trim().slice(0, 80) : `Fresh Dispatch from ${pick?.name ?? 'Town'}`,
    tag: 'Update',
    body: `Readers around ${pick?.name ?? 'town'} shared fresh notes today for ${site.title}. Locals expect lively turnout heading into the evening.`,
  };
  const provider = providerFor(game.content);
  if (!provider) return { article: fallback, source: 'offline', note: 'Drafted fresh article offline.' };

  const res = await provider.complete({
    context: buildAiContinuityContext(game, { purpose: 'web' }).text,
    schemaName: 'generated_article',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'body', 'tag'],
      properties: { title: { type: 'string' }, body: { type: 'string' }, tag: { type: 'string' } },
    },
    maxTokens: 220,
    temperature: 0.8,
    messages: [
      {
        role: 'system',
        content: 'Write one crisp, grounded 2-3 sentence local article for an in-game browser website as strict JSON.',
      },
      {
        role: 'user',
        content: `Site: ${site.title} (${site.domain} — ${site.tagline}). Focus: "${topic.trim() || 'a fresh local update'}". Mention ${pick?.name ?? 'the local neighborhood'} if natural.`,
      },
    ],
  });
  if (!res.ok || !res.json || typeof res.json !== 'object')
    return { article: fallback, source: 'offline', note: 'AI unavailable — drafted offline.' };
  const raw = res.json as Record<string, unknown>;
  return {
    source: 'ai',
    note: `Drafted with ${res.model}.`,
    article: {
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 90) : fallback.title,
      body: typeof raw.body === 'string' && raw.body.trim() ? raw.body.trim().slice(0, 420) : fallback.body,
      tag: typeof raw.tag === 'string' && raw.tag.trim() ? raw.tag.trim().slice(0, 24) : 'Update',
    },
  };
}

export function publishGeneratedSite(game: Game, site: WebSiteDef): void {
  game.emit('web.site.add', { site: { ...site, generated: true } });
}

export function publishSiteArticle(game: Game, domain: string, article: WebArticleDef): void {
  game.emit('web.article.add', { domain, article });
}

// ============================================================================
// 2. Standalone World Pack Architect (Pack v2 JSON)
// ============================================================================

export function draftWorldPackOffline(prompt: string): { pack: Record<string, unknown>; source: 'offline'; note: string } {
  const clean = prompt.trim() || 'Sunlit Coastal Port';
  const low = clean.toLowerCase();
  const isRuined = soundsRuined(low);
  const isSciFi = !isRuined && /cyber|neon|space|orbital|station|sci-?fi|future|mars|synth/i.test(low);
  const isFantasy = /fantasy|medieval|magic|tavern|guild|kingdom|wizard|castle|dragon/i.test(low);
  const isCoastal = /coast|island|harbour|harbor|sea|mediterranean|beach|port/i.test(low);

  const worldName =
    clean
      .replace(/^(a|an|the|build|create|make)\s+/i, '')
      .split(/[.,;]/)[0]!
      .trim()
      .slice(0, 38)
      .replace(/^./, (c) => c.toUpperCase()) || 'Custom World';
  const pid = slugify(worldName, 'custom-world').slice(0, 24);

  const currency = isSciFi
    ? { id: `${pid}.creds`, name: 'Credits', code: 'CRD', symbol: '₡', position: 'prefix', decimals: 0, exchangeScale: 10 }
    : isFantasy
      ? { id: `${pid}.gold`, name: 'Gold Pieces', code: 'GP', symbol: 'gp', position: 'suffix', decimals: 0, space: true, exchangeScale: 1 }
      : { id: `${pid}.usd`, name: 'Local Dollars', code: 'USD', symbol: '$', position: 'prefix', decimals: 2, exchangeScale: 1 };

  const d1 = {
    id: `${pid}-core`,
    name: isSciFi ? 'Neon Concourse' : isFantasy ? 'Market Ward' : isCoastal ? 'Harbour Quarter' : 'Central Square',
    description: isSciFi
      ? 'Rain-slick walkways humming with noodle steam and holo-tickers.'
      : isFantasy
        ? 'Cobblestone lanes lined with lanterns, apothecaries, and guild halls.'
        : 'Walkable streets, morning bakeries, and lively storefronts.',
    x: 0,
    y: 0,
    ...(isFantasy ? { layout: 'walled-town' } : {}),
  };
  const d2 = {
    id: `${pid}-heights`,
    name: isSciFi ? 'Skyline Terrace' : isFantasy ? 'Citadel Green' : isCoastal ? 'Cliffside Walk' : 'Northside Park',
    description: isSciFi
      ? 'Elevated gardens, quiet transit pods, and independent workshops.'
      : isFantasy
        ? 'Quiet orchards, stone arches, and scholars debating under old oaks.'
        : 'Tree-lined paths, quiet workshops, and sunset views over town.',
    x: 2,
    y: 1,
    ...(isFantasy ? { layout: 'village' } : {}),
  };

  const homeId = `${pid}.home`;
  const hubId = `${pid}.hub`;
  const marketId = `${pid}.market`;
  const parkId = `${pid}.park`;
  const bankId = `${pid}.exchange`;

  const places = [
    {
      id: homeId,
      name: isSciFi ? 'Capsule Loft 4B' : isFantasy ? 'Attic Room Above the Square' : 'Your Studio Flat',
      district: d1.id,
      kind: 'home',
      public: false,
      tags: ['home', 'bed', 'kitchen', 'shower'],
      description: `A compact starting home overlooking ${d1.name}.`,
    },
    {
      id: hubId,
      name: isSciFi ? 'Kuro Ramen & Synth Bar' : isFantasy ? 'The Lantern & Hearth' : 'Morning Tide Café',
      district: d1.id,
      kind: 'cafe',
      public: true,
      tags: ['cafe', 'food', 'social', 'work'],
      hours: { open: '07:00', close: '22:00' },
      description: `Warm lights, strong drinks, and neighborhood regulars trading stories in ${d1.name}.`,
    },
    {
      id: marketId,
      name: isSciFi ? 'Flux Gear & Supply' : isFantasy ? 'Brass & Satchel Outfitters' : 'Corner Provisions & Gear',
      district: d1.id,
      kind: 'shop',
      public: true,
      tags: ['shop', 'shop:groceries', 'shop:gear', 'shop:clothes', 'work'],
      hours: { open: '08:00', close: '20:00' },
      description: 'Daily staples, coats, tools, and curiosities stacked floor to ceiling.',
    },
    {
      id: bankId,
      name: isSciFi ? 'Orbit Clearinghouse' : isFantasy ? 'Merchant Vault & Mint' : 'Civic Bank & Exchange',
      district: d1.id,
      kind: 'bank',
      public: true,
      tags: ['bank', 'atm', 'work'],
      hours: { open: '09:00', close: '17:00' },
      description: 'Accounts, currency exchange, and local market boards.',
    },
    {
      id: parkId,
      name: isSciFi ? 'Hydroponic Sky-Deck' : isFantasy ? 'Whispering Cloister Garden' : 'Overlook Park',
      district: d2.id,
      kind: 'park',
      public: true,
      tags: ['park', 'outdoors', 'social'],
      description: `Benches, fresh air, and wide views across ${d2.name}.`,
    },
    ...(isSciFi
      ? [
          {
            id: `${pid}.range`,
            name: 'Drydock Test Range',
            district: d2.id,
            kind: 'range',
            public: true,
            tags: ['outdoors', 'shooting-range', 'guns-for-sale'],
            hours: { open: '10:00', close: '20:00' },
            description: 'A long strip behind the old drydock, scorched targets at the far end, and a cabin that lends blasters by the hour.',
          },
        ]
      : []),
  ];

  const people = [
    {
      id: `${pid}.host`,
      name: isSciFi ? 'Sora Vance' : isFantasy ? 'Bramwell Pike' : 'Elena Costa',
      descriptor: 'sharp-eyed counter host',
      pronouns: 'she',
      age: 31,
      traits: ['friendly', 'ambitious'],
      home: hubId,
      bio: `Runs ${places[1]!.name} and knows everyone passing through ${d1.name}.`,
      facts: [`Opened ${places[1]!.name} three years ago.`, 'Keeps a notebook of local rumors and recipes.'],
      secrets: ['Secretly saving to expand into a second storefront.'],
      money: { income: 520, rent: 160, savings: 1800 },
      routine: [
        { days: 'daily', from: '07:00', to: '18:00', at: hubId, doing: 'tending the counter' },
        { days: 'daily', from: '18:00', to: '21:00', at: parkId, doing: 'unwinding outdoors' },
      ],
    },
    {
      id: `${pid}.merchant`,
      name: isSciFi ? 'Dex Navarro' : isFantasy ? 'Maren Thorne' : 'Tariq Al-Mansoor',
      descriptor: 'quick-talking tinkerer',
      pronouns: 'he',
      age: 36,
      traits: ['creative', 'outgoing'],
      home: marketId,
      bio: `Sources rare tools and everyday essentials at ${places[2]!.name}.`,
      facts: ['Can repair almost anything with spare wire and patience.', `Knows the best bargains in ${d1.name}.`],
      secrets: ['Collects vintage mechanical clocks in the back room.'],
      money: { income: 610, rent: 180, savings: 2900 },
      routine: [
        { days: 'daily', from: '08:00', to: '19:00', at: marketId, doing: 'sorting new stock' },
        { days: 'daily', from: '19:00', to: '21:30', at: hubId, doing: 'chatting over dinner' },
      ],
    },
    {
      id: `${pid}.scholar`,
      name: isSciFi ? 'Juno Park' : isFantasy ? 'Lyra Fenwick' : 'Nadia Novak',
      descriptor: 'quiet observer with a notebook',
      pronouns: 'they',
      age: 27,
      traits: ['bookish', 'creative'],
      home: parkId,
      bio: `Maps the hidden history and markets of ${worldName}.`,
      facts: ['Writes local essays and follows regional trade closely.', `Frequent visitor to ${places[4]!.name}.`],
      secrets: ['Drafting an anonymous guide to the city’s best-kept secrets.'],
      money: { income: 440, rent: 140, savings: 1200 },
      routine: [
        { days: 'daily', from: '09:00', to: '14:00', at: hubId, doing: 'writing notes' },
        { days: 'daily', from: '14:00', to: '20:00', at: parkId, doing: 'sketching and reading' },
      ],
    },
  ];

  const pack: Record<string, unknown> = {
    format: 'lifesim-pack',
    id: pid,
    name: worldName,
    version: '0.1.0',
    description: `${clean}. Modular standalone world pack with districts, venues, residents, currency, market tickers, websites, and lore.`,
    world: true,
    ...(isSciFi ? { worldKit: 'sci-fi' } : isFantasy ? { worldKit: 'medieval', conflicts: ['transport', 'firearms', 'drones'] } : {}),
    requires: { 'core-life': '^0.3.0', social: '^0.2.0', work: '^0.1.0', bank: '^0.1.0', internet: '^0.1.0' },
    districts: [d1, d2],
    places,
    people,
    jobs: [
      {
        id: `${pid}.counter-job`,
        title: isSciFi ? 'Synth Bar Hand' : isFantasy ? 'Tavern Apprentice' : 'Counter Host',
        place: hubId,
        wage: 13.5,
        shifts: [{ days: 'weekdays', from: '09:00', to: '15:00' }],
        skill: 'skill.service',
        description: `Steady daytime shifts at ${places[1]!.name}.`,
      },
      {
        id: `${pid}.shop-job`,
        title: isSciFi ? 'Supply Runner' : isFantasy ? 'Quartermaster Clerk' : 'Shop Assistant',
        place: marketId,
        wage: 14.5,
        shifts: [{ days: ['tue', 'wed', 'thu', 'fri', 'sat'], from: '10:00', to: '16:00' }],
        skill: 'skill.charisma',
        description: `Help customers and manage inventory at ${places[2]!.name}.`,
      },
    ],
    currencies: [currency],
    securities: [
      {
        id: `${pid}.idx`,
        ticker: slugify(worldName, 'WLD').replace(/-/g, '').toUpperCase().slice(0, 4) || 'WLDX',
        name: `${worldName} Trade Index`,
        sector: 'index',
        basePrice: 85,
        volatility: 0.025,
        drift: 0.09,
        dividendYield: 0.024,
        description: `Broad regional index tracking merchants and infrastructure across ${worldName}.`,
      },
      {
        id: `${pid}.flagship`,
        ticker: isSciFi ? 'SYNT' : isFantasy ? 'GILD' : 'PORT',
        name: isSciFi ? 'Helios Synthworks' : isFantasy ? 'Lantern Guild Charter' : 'Harbour Logistics Co.',
        sector: isSciFi ? 'tech' : 'consumer',
        basePrice: 54,
        volatility: 0.045,
        drift: 0.12,
        dividendYield: 0.015,
        description: `Flagship growth enterprise headquartered in ${d1.name}.`,
      },
    ],
    websites: [
      {
        id: `${pid}.portal`,
        domain: `${pid}${isSciFi ? '.net' : isFantasy ? '.realm' : '.local'}`,
        title: `${worldName} Gazette`,
        category: 'News',
        tagline: `Local culture, rumors, and neighborhood notes across ${worldName}.`,
        articles: [
          {
            title: `Welcome to ${worldName}`,
            tag: 'Guide',
            body: `Start your morning in ${d1.name} at ${places[1]!.name}, pick up supplies at ${places[2]!.name}, and take in the view from ${places[4]!.name}.`,
          },
          {
            title: `Who to Meet in ${d1.name}`,
            tag: 'People',
            body: `${people[0]!.name} runs the busiest counter in town, while ${people[1]!.name} handles gear and ${people[2]!.name} tracks every rumor worth knowing.`,
          },
        ],
      },
    ],
    worldRules: {
      id: `${pid}.rules`,
      worldName,
      era: isSciFi ? 'cyberpunk' : isFantasy ? 'fantasy' : isCoastal ? 'contemporary-coastal' : 'contemporary',
      tone: isSciFi
        ? 'neon-lit future city, synth bars, orbital commerce, independent runners'
        : isFantasy
          ? 'lantern-lit guild town, apothecaries, craftspeople, tavern rumors'
          : isCoastal
            ? 'breezy coastal harbour, local cafes, small-town trade'
            : 'grounded, realistic local life and neighborhood community',
      domainSuffix: isSciFi ? '.net' : isFantasy ? '.realm' : '.local',
      loreSummary: `${worldName} centers on ${d1.name} and ${d2.name}, anchored by ${places[1]!.name}, ${places[2]!.name}, and ${places[4]!.name}.`,
      allowedTopics: isSciFi
        ? ['synth', 'cyberware', 'ramen', 'orbital', 'neon', 'transit', 'tech', 'markets', 'credits', 'gear', 'cafes', 'local news']
        : isFantasy
          ? ['tavern', 'guild', 'alchemy', 'lanterns', 'crafts', 'trade', 'herbs', 'scrolls', 'rumors', 'magic', 'markets']
          : ['cafes', 'food', 'jobs', 'housing', 'local news', 'weather', 'markets', 'parks', 'music', 'books', 'community'],
      forbiddenConcepts: isSciFi
        ? ['dragon', 'wizard', 'spell', 'medieval', 'dungeon', 'vampire']
        : isFantasy
          ? ['spaceship', 'laser', 'cyberware', 'smartphone', 'cryptocurrency', 'alien']
          : ['magic', 'dragon', 'wizard', 'spaceship', 'laser', 'alien', 'teleport', 'vampire', 'zombie', 'dungeon', 'spell', 'cyberware'],
      maxAutoSites: 24,
    },
    lore: [
      {
        id: `${pid}.lore-origin`,
        title: `Origins of ${worldName}`,
        category: 'History',
        body: `${worldName} grew around the crossroads of ${d1.name} and ${d2.name}, drawing craftspeople, travelers, and quiet dreamers alike.`,
      },
      {
        id: `${pid}.lore-economy`,
        title: `Trade & Daily Life`,
        category: 'Economy',
        body: `Everything flows between ${places[2]!.name}, ${places[3]!.name}, and the bustling tables of ${places[1]!.name}.`,
      },
    ],
    scenarios: [
      {
        id: `${pid}.start`,
        label: `New Arrival in ${worldName}`,
        description: `Begin a fresh chapter in ${d1.name} with your own starter home, local currency, markets, and neighbors.`,
        tags: [isSciFi ? 'sci-fi' : isFantasy ? 'fantasy' : 'modern', 'custom'],
        startPlace: homeId,
        homePlace: homeId,
        startingMoney: 600,
        intro: `Your first morning in ${worldName}. Outside your window, ${d1.name} is already stirring to life.`,
      },
    ],
    factions: [
      {
        id: `${pid}.traders`,
        name: isSciFi ? 'The Concourse Syndicate' : isFantasy ? 'The Lantern Guild' : 'The Traders’ Association',
        called: isSciFi ? 'the Concourse Syndicate' : isFantasy ? 'the Lantern Guild' : 'the traders’ association',
        kind: isSciFi ? 'company' : 'guild',
        about: `They speak for everyone with a counter in ${d1.name}, and expect to be asked first.`,
        colors: { main: isSciFi ? '#3d4f8c' : '#8c5a2f', trim: '#e8dcc6' },
        seat: marketId,
        members: { [`${pid}.merchant`]: isSciFi ? 'head' : 'master', [`${pid}.host`]: isSciFi ? 'partner' : 'warden' },
        toward: { [`${pid}.circle`]: 10 },
        purse: 240,
        wants: 12,
      },
      {
        id: `${pid}.circle`,
        name: isSciFi ? 'The Quiet Channel' : isFantasy ? 'The Cloister Circle' : 'The History Society',
        called: isSciFi ? 'the Quiet Channel' : isFantasy ? 'the Cloister Circle' : 'the history society',
        kind: 'club',
        about: `They meet to work out how ${worldName} came to be the way it is, and who would rather they didn’t.`,
        colors: { main: '#4d6b5c', trim: '#f4efe6' },
        seat: hubId,
        members: { [`${pid}.scholar`]: 'organiser' },
        purse: 30,
        joins: 'open',
      },
    ],
    areas: [
      {
        id: `${pid}.place`,
        name: worldName,
        level: isSciFi ? 'station' : 'town',
        about: `${d1.name}, ${d2.name}, and everything that has to be agreed between them.`,
        within: `${pid}.beyond`,
        districts: [d1.id, d2.id],
        government: `${pid}.traders`,
        chosen: 'vote',
        votes: 15,
        laws: { tax: 'fair', works: 'some' },
      },
      {
        id: `${pid}.beyond`,
        name: isSciFi ? 'The Outer Charter' : isFantasy ? 'The Lantern March' : 'The county',
        level: isSciFi ? 'sector' : isFantasy ? 'realm' : 'county',
        about: 'Further than most people here have ever had a reason to go.',
        ruler: isSciFi
          ? 'a charter board, eleven days away by relay'
          : isFantasy
            ? 'a margrave who writes twice a year'
            : 'a board that meets on alternate Thursdays',
      },
    ],
    garments: [],
    equipment: [],
    furniture: [],
    vehicles: [],
    attributes: [],
    traits: [],
    conditions: [],
    characterPresets: [],
  };

  if (isRuined) ruin(pack, { id: pid, name: worldName });
  else if (soundsInfected(low)) pack.outbreak = true;

  return {
    pack,
    source: 'offline',
    note: `Drafted complete playable world “${worldName}” offline. Edit any section or install right away!`,
  };
}

export async function draftWorldPackWithAI(
  prompt: string,
  content: Content,
): Promise<{ pack: Record<string, unknown>; source: 'ai' | 'offline'; note: string }> {
  const fallback = draftWorldPackOffline(prompt);
  const provider = providerFor(content);
  if (!prompt.trim() || !provider) return fallback;

  const res = await provider.complete({
    schemaName: 'world_pack_blueprint',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['worldName', 'description', 'district1', 'district2', 'cafeName', 'shopName', 'parkName', 'loreTitle', 'loreBody'],
      properties: {
        worldName: { type: 'string' },
        description: { type: 'string' },
        district1: { type: 'string' },
        district2: { type: 'string' },
        cafeName: { type: 'string' },
        shopName: { type: 'string' },
        parkName: { type: 'string' },
        loreTitle: { type: 'string' },
        loreBody: { type: 'string' },
      },
    },
    maxTokens: 380,
    temperature: 0.8,
    messages: [
      {
        role: 'system',
        content:
          'You are a world-building architect for a modular text life simulation. Given a theme prompt, invent vivid, cohesive names and a short lore paragraph as strict JSON.',
      },
      { role: 'user', content: `World concept: "${prompt.trim()}"` },
    ],
  });

  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { ...fallback, note: `AI unavailable — generated “${String(fallback.pack.name)}” procedurally instead.` };
  }
  const raw = res.json as Record<string, unknown>;
  const strOr = (v: unknown, fb: string) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : fb);
  const pack = structuredClone(fallback.pack);
  const wName = strOr(raw.worldName, String(pack.name));
  pack.name = wName;
  pack.description = typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 220) : pack.description;
  const dists = pack.districts as { name: string }[];
  if (dists[0]) dists[0].name = strOr(raw.district1, dists[0].name);
  if (dists[1]) dists[1].name = strOr(raw.district2, dists[1].name);
  const pl = pack.places as { name: string }[];
  if (pl[1]) pl[1].name = strOr(raw.cafeName, pl[1].name);
  if (pl[2]) pl[2].name = strOr(raw.shopName, pl[2].name);
  if (pl[4]) pl[4].name = strOr(raw.parkName, pl[4].name);
  const lore = pack.lore as { title: string; body: string }[];
  if (lore[0]) {
    lore[0].title = strOr(raw.loreTitle, lore[0].title);
    if (typeof raw.loreBody === 'string' && raw.loreBody.trim()) lore[0].body = raw.loreBody.trim().slice(0, 420);
  }
  const scs = pack.scenarios as { label: string; intro: string }[];
  if (scs[0]) {
    scs[0].label = `New Arrival in ${wName}`;
    scs[0].intro = `Your first morning in ${wName}. Outside your window, ${dists[0]?.name ?? 'town'} is waking up.`;
  }
  return {
    pack,
    source: 'ai',
    note: `Architected “${wName}” with ${res.model}. Inspect, tweak, or install into LifeSim!`,
  };
}

// ============================================================================
// 3. Live Mid-Game World Expander (Preview-Before-Spawn)
// ============================================================================

export type LiveExpansionDraft =
  | {
      kind: 'place';
      id: string;
      name: string;
      district: string;
      placeKind: string;
      tags: string[];
      description: string;
      openHour: number;
      closeHour: number;
    }
  | {
      kind: 'npc';
      id: string;
      name: string;
      age: number;
      pronouns: Pronouns;
      descriptor: string;
      bio: string;
      traits: string[];
      facts: string[];
      hangout: string;
      doing: string;
    }
  | {
      kind: 'lore';
      id: string;
      title: string;
      category: string;
      body: string;
    };

export async function draftLiveExpansion(
  game: Game,
  kind: 'place' | 'npc' | 'lore',
  prompt: string,
  preferredDistrict?: string,
): Promise<{ draft: LiveExpansionDraft; source: 'ai' | 'offline'; note: string }> {
  const clean = prompt.trim() || (kind === 'place' ? 'Cozy Corner Bookshop' : kind === 'npc' ? 'Friendly Local Artist' : 'Local Legend');
  const districts = Object.values(game.world.districts);
  const district = districts.find((d) => d.id === preferredDistrict)?.id ?? districts[0]?.id ?? 'oldtown';
  const pubPlaces = Object.values(game.world.places).filter((p) => p.public);
  const hangout = pubPlaces.find((p) => p.district === district)?.id ?? pubPlaces[0]?.id ?? game.player.location;
  const suffix = `${Date.now().toString(36).slice(-4)}`;

  let fallback: LiveExpansionDraft;
  if (kind === 'place') {
    const label = clean
      .replace(/^(a|an|add|create|make)\s+/i, '')
      .slice(0, 40)
      .replace(/^./, (c) => c.toUpperCase());
    const low = clean.toLowerCase();
    const placeKind = /bar|pub|jazz|club/i.test(low)
      ? 'pub'
      : /cafe|coffee|bakery|tea|ramen|noodle|bistro|diner/i.test(low)
        ? 'cafe'
        : /shop|store|book|vinyl|boutique/i.test(low)
          ? 'shop'
          : /park|garden|plaza/i.test(low)
            ? 'park'
            : 'social';
    const tags = [placeKind, 'social', ...(placeKind === 'park' ? ['outdoors'] : []), ...(placeKind === 'shop' ? ['shop:gear'] : [])];
    fallback = {
      kind: 'place',
      id: `forge.${slugify(label, 'place')}-${suffix}`,
      name: label,
      district,
      placeKind,
      tags,
      description: `${clean.replace(/[.!?]*$/, '.')} A newly discovered corner of ${game.world.districts[district]?.name ?? 'town'}.`,
      openHour: placeKind === 'pub' ? 16 : 8,
      closeHour: placeKind === 'pub' ? 24 : 21,
    };
  } else if (kind === 'npc') {
    const traitPool = game.content.traits.all().filter((t) => t.kind !== 'habit');
    const pickedTraits = traitPool.slice(0, 2).map((t) => t.id);
    const nameGuess = /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/.exec(clean)?.[0] ?? 'Rowan Mercer';
    fallback = {
      kind: 'npc',
      id: `forge.npc-${slugify(nameGuess, 'local')}-${suffix}`,
      name: nameGuess,
      age: 29,
      pronouns: /\b(she|her|woman|lady)\b/i.test(clean) ? 'she' : /\b(he|him|man|guy)\b/i.test(clean) ? 'he' : 'they',
      descriptor: clean.slice(0, 48).toLowerCase(),
      bio: `${nameGuess} recently became a familiar face around ${game.world.places[hangout]?.name ?? 'town'}. ${clean.replace(/[.!?]*$/, '.')}`,
      traits: pickedTraits,
      facts: [clean.replace(/[.!?]*$/, '.')],
      hangout,
      doing: 'chatting with regulars',
    };
  } else {
    const title = clean
      .replace(/^(a|an|add|write)\s+/i, '')
      .slice(0, 56)
      .replace(/^./, (c) => c.toUpperCase());
    fallback = {
      kind: 'lore',
      id: `forge.lore-${slugify(title, 'note')}-${suffix}`,
      title,
      category: 'Local Lore',
      body: `${clean.replace(/[.!?]*$/, '.')} Longtime residents of ${game.world.districts[district]?.name ?? 'town'} still bring it up whenever the streets quiet down.`,
    };
  }

  const provider = providerFor(game.content);
  if (!provider) return { draft: fallback, source: 'offline', note: 'Drafted offline — review or edit below before spawning.' };

  const res = await provider.complete({
    context: buildAiContinuityContext(game, { purpose: 'world' }).text,
    schemaName: `live_expansion_${kind}`,
    schema:
      kind === 'place'
        ? {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'description'],
            properties: { name: { type: 'string' }, description: { type: 'string' } },
          }
        : kind === 'npc'
          ? {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'descriptor', 'bio', 'fact', 'doing'],
              properties: {
                name: { type: 'string' },
                descriptor: { type: 'string' },
                bio: { type: 'string' },
                fact: { type: 'string' },
                doing: { type: 'string' },
              },
            }
          : {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'category', 'body'],
              properties: { title: { type: 'string' }, category: { type: 'string' }, body: { type: 'string' } },
            },
    maxTokens: 260,
    temperature: 0.75,
    messages: [
      {
        role: 'system',
        content: `You expand a live text life simulation world cleanly as strict JSON. Keep descriptions grounded, vivid, and concise (1-3 sentences).`,
      },
      {
        role: 'user',
        content: `Create a ${kind} for district "${game.world.districts[district]?.name ?? district}" based on: "${clean}"`,
      },
    ],
  });

  if (!res.ok || !res.json || typeof res.json !== 'object') {
    return { draft: fallback, source: 'offline', note: 'AI unavailable — drafted offline. Review or edit before spawning.' };
  }
  const raw = res.json as Record<string, unknown>;
  if (fallback.kind === 'place') {
    fallback = {
      ...fallback,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 50) : fallback.name,
      description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 260) : fallback.description,
    };
  } else if (fallback.kind === 'npc') {
    fallback = {
      ...fallback,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 42) : fallback.name,
      descriptor: typeof raw.descriptor === 'string' && raw.descriptor.trim() ? raw.descriptor.trim().slice(0, 60) : fallback.descriptor,
      bio: typeof raw.bio === 'string' && raw.bio.trim() ? raw.bio.trim().slice(0, 260) : fallback.bio,
      facts: typeof raw.fact === 'string' && raw.fact.trim() ? [raw.fact.trim().slice(0, 160)] : fallback.facts,
      doing: typeof raw.doing === 'string' && raw.doing.trim() ? raw.doing.trim().slice(0, 48) : fallback.doing,
    };
  } else {
    fallback = {
      ...fallback,
      title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 72) : fallback.title,
      category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 28) : fallback.category,
      body: typeof raw.body === 'string' && raw.body.trim() ? raw.body.trim().slice(0, 420) : fallback.body,
    };
  }
  return { draft: fallback, source: 'ai', note: `Drafted with ${res.model}. Review or edit before spawning.` };
}

/** Commit a previewed live expansion cleanly via deterministic world events (100% save & replay safe). */
export function commitLiveExpansion(game: Game, draft: LiveExpansionDraft): { ok: boolean; message: string } {
  if (draft.kind === 'place') {
    if (!game.world.districts[draft.district]) return { ok: false, message: 'Selected district does not exist in this world.' };
    const place: Place = {
      id: draft.id,
      name: draft.name.trim() || 'New Place',
      district: draft.district,
      kind: draft.placeKind,
      public: true,
      tags: draft.tags.length ? draft.tags : ['social'],
      description: draft.description.trim(),
      ...(draft.openHour !== undefined && draft.closeHour !== undefined
        ? { hours: { open: hm(draft.openHour), close: hm(Math.min(24, draft.closeHour)) } }
        : {}),
    };
    game.emit('place.add', { place });
    game.emit('lore.add', {
      entry: {
        id: `lore.${place.id}`,
        title: place.name,
        category: 'Location',
        body: `${place.description} Located in ${game.world.districts[place.district]?.name ?? place.district}.`,
      },
    });
    game.narrate(`New location added to ${game.world.districts[place.district]?.name ?? 'town'}: ${place.name}.`, 'good');
    return { ok: true, message: `Spawned ${place.name} — you can now travel there!` };
  }

  if (draft.kind === 'npc') {
    const home = game.world.places[draft.hangout] ? draft.hangout : game.player.location;
    const budget: Budget = { income: 480, payday: 4, rent: 150, rentDay: 0, daily: 6, mealOut: 9, mealHome: 3, outHour: 6 };
    const c: Character = {
      id: draft.id,
      name: draft.name.trim() || 'New Resident',
      descriptor: draft.descriptor.trim() || 'friendly local',
      pronouns: draft.pronouns,
      age: Math.min(90, Math.max(18, Math.round(draft.age || 28))),
      lod: 'abstract',
      location: home,
      homeId: home,
      stats: { [MONEY]: 1200 },
      inventory: {},
      conditions: {},
      traits: draft.traits.filter((t) => game.content.traits.has(t)),
      routine: [{ days: [0, 1, 2, 3, 4, 5, 6], from: hm(8), to: hm(22), at: home, doing: draft.doing.trim() || 'spending time here' }],
      flags: { facts: draft.facts.filter(Boolean), budget: budget as never },
      bio: draft.bio.trim(),
    };
    c.location = routineSpot(c, game.world.time)?.at ?? home;
    game.emit('character.add', { character: c });
    game.emit('lore.add', {
      entry: {
        id: `lore.${c.id}`,
        title: c.name,
        category: 'Resident',
        body: `${c.bio} Often found at ${game.world.places[home]?.name ?? home}.`,
      },
    });
    game.narrate(`${c.name} is now around ${game.world.places[home]?.name ?? 'town'}.`, 'good');
    return { ok: true, message: `Spawned ${c.name} at ${game.world.places[home]?.name ?? 'town'}!` };
  }

  game.emit('lore.add', {
    entry: {
      id: draft.id,
      title: draft.title.trim() || 'World Lore',
      category: draft.category.trim() || 'Local Lore',
      body: draft.body.trim(),
    },
  });
  return { ok: true, message: `Added “${draft.title}” to the Lore Codex.` };
}

// ============================================================================
// 4. AI + Offline Medical & Body Rule Author (Substances, Injuries, Ailments)
// ============================================================================

export type DraftedMedicalRule =
  | { kind: 'substance'; def: SubstanceDef; source: 'ai' | 'offline'; note: string }
  | { kind: 'injury'; def: LocalizedInjuryDef; source: 'ai' | 'offline'; note: string }
  | { kind: 'ailment'; def: AcuteAilmentDef; source: 'ai' | 'offline'; note: string }
  | { kind: 'condition'; def: CustomConditionSpec; source: 'ai' | 'offline'; note: string };

export function draftMedicalRuleOffline(prompt: string, kind: 'substance' | 'injury' | 'ailment' | 'condition'): DraftedMedicalRule {
  const clean =
    prompt.trim() ||
    (kind === 'substance'
      ? 'Herbal Tonic'
      : kind === 'injury'
        ? 'Knee Strain'
        : kind === 'condition'
          ? 'Sensory Processing Sensitivity'
          : 'Seasonal Chill');
  const title = clean
    .replace(/^(add|create|make|new)\s+/i, '')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 42);
  const slug = slugify(title, kind);
  const low = clean.toLowerCase();

  if (kind === 'substance') {
    const isSleep = /sleep|calm|chamomile|lavender|melatonin|tea|sedat/.test(low);
    const isPain = /pain|relief|balm|salve|ibuprofen|aspirin|sooth|heal/.test(low);
    const isStim = /coffee|espresso|matcha|energy|boost|focus|stim|mana|tonic/.test(low);
    const isHydrate = /electrolyte|water|broth|hydration|sport/.test(low);
    return {
      kind: 'substance',
      source: 'offline',
      note: 'Drafted offline as a valid pharmacokinetic JSON rule — tweak or install live.',
      def: {
        id: `sub.custom-${slug}`,
        label: title,
        category: isSleep ? 'sleep-aid' : isPain ? 'analgesic' : isHydrate ? 'electrolyte' : isStim ? 'stimulant' : 'custom',
        summary: `Custom remedy/substance: ${clean}.`,
        unit: 'dose',
        standardDose: 1,
        onsetMinutes: isHydrate ? 10 : 20,
        peakMinutes: isSleep ? 55 : 45,
        halfLifeMinutes: isStim ? 240 : isPain ? 200 : 180,
        effects: {
          ...(isStim ? { energyBoost: 15, focusBoost: 18, sleepPenalty: 18 } : {}),
          ...(isSleep ? { sleepPenalty: -26, moodDelta: 5 } : {}),
          ...(isPain ? { painRelief: 55, feverRelief: 40 } : {}),
          ...(isHydrate ? { hydrationDelta: 26, electrolyteDelta: 30 } : {}),
          ...(!isStim && !isSleep && !isPain && !isHydrate ? { moodDelta: 8, energyBoost: 8 } : {}),
        },
        pharmacyPrice: 10,
        custom: true,
      },
    };
  }

  if (kind === 'injury') {
    const zoneId = /shoulder|arm|deltoid/.test(low)
      ? 'shoulders'
      : /back|spine|lumbar/.test(low)
        ? 'lower-back'
        : /wrist|hand|forearm|grip/.test(low)
          ? 'forearms'
          : /hamstring/.test(low)
            ? 'hamstrings'
            : /quad|knee|thigh/.test(low)
              ? 'quads'
              : /chest|rib/.test(low)
                ? 'chest'
                : 'calves';
    return {
      kind: 'injury',
      source: 'offline',
      note: `Drafted offline localized injury bound to ${zoneId} — tweak or install live.`,
      def: {
        id: `inj.custom-${slug}`,
        label: title,
        zoneId,
        summary: `Custom localized injury affecting ${zoneId}: ${clean}.`,
        baseHealHours: 40,
        painLevel: 42,
        careHint: `Ice, wrap, and rest your ${zoneId} while doing gentle mobility.`,
        visibleClue: `gingerly favoring their ${zoneId}`,
        custom: true,
      },
    };
  }

  if (kind === 'condition') {
    const isNeuro = /autis|adhd|sensory|dyslex|tourette|neuro|audhd|dysprax/.test(low);
    const isMental = /anxiet|depress|ocd|ptsd|bipolar|bpd|panic|trauma|burnout|mood|phobia/.test(low);
    const isRepro = /pcos|endo|pmdd|hormone|cycle|thyroid|endocrine/.test(low);
    const triggerKind: CustomConditionSpec['triggerKind'] = /crowd|noise|sensory|social|loud/.test(low)
      ? 'crowds'
      : /sleep|insomnia|tired|night/.test(low)
        ? 'sleep-debt'
        : /cold|weather|rain|heat/.test(low)
          ? 'weather'
          : /food|hunger|meal|blood sugar/.test(low)
            ? 'hunger'
            : /pain|fatigue|exhaust/.test(low)
              ? 'fatigue'
              : 'stress';
    return {
      kind: 'condition',
      source: 'offline',
      note: 'Drafted offline chronic/mental condition JSON rule — tweak or install live into Health → Conditions.',
      def: {
        id: `cond.custom-${slug}`,
        label: title,
        category: isNeuro ? 'neurodivergent' : isMental ? 'mental' : isRepro ? 'reproductive' : 'neurological',
        summary: `Custom ongoing condition: ${clean}.`,
        careTips: 'Pace your energy, notice triggers early, and lean on daily care or grounding when symptoms build.',
        ...(isNeuro ? { strengthNote: 'Deep pattern insight and focused creative flow when your environment feels comfortable.' } : {}),
        dailyMedLabel: isNeuro || isMental ? 'Daily Care & Check-In' : 'Daily Preventive Care',
        rescueLabel: isNeuro ? 'Quiet Sensory Decompression' : isMental ? 'Grounding & Breathing Reset' : 'Targeted Symptom Relief',
        triggerKind,
        flareMoodPenalty: 6,
        custom: true,
      },
    };
  }

  const isFever = /fever|burn|flu|infection|chill|frost|virus|strep/.test(low);
  const isAllergy = /pollen|allergy|dust|hay/.test(low);
  return {
    kind: 'ailment',
    source: 'offline',
    note: 'Drafted offline acute ailment JSON rule — tweak or install live.',
    def: {
      id: `ail.custom-${slug}`,
      label: title,
      category: isAllergy ? 'allergy' : isFever ? 'viral' : 'custom',
      summary: `Custom acute condition: ${clean}.`,
      baseDurationHours: isFever ? 42 : 24,
      contagious: /flu|cold|virus|contag/.test(low),
      feverC: isFever ? 0.9 : 0.1,
      fatiguePerHour: isFever ? 2.6 : 1.5,
      moodPenalty: 5,
      visibleClue: `visibly dealing with ${title.toLowerCase()}`,
      careHint: 'Rest, hydrate, and visit the clinic if symptoms linger.',
      treatedBySubstances: isAllergy ? ['sub.antihistamine'] : ['sub.ibuprofen', 'sub.electrolytes'],
      custom: true,
    },
  };
}

/** Author a custom medical rule with the active AI provider if connected, falling back deterministically offline. */
export async function draftMedicalRuleWithAiOrOffline(
  game: Game,
  prompt: string,
  kind: 'substance' | 'injury' | 'ailment' | 'condition',
): Promise<DraftedMedicalRule> {
  const fallback = draftMedicalRuleOffline(prompt, kind);
  const ai = providerFor(game.content);
  if (!ai) return fallback;
  try {
    const schemaHint =
      kind === 'substance'
        ? '{ "label": string, "summary": string, "onsetMinutes": number, "peakMinutes": number, "halfLifeMinutes": number, "effects": { "energyBoost"?: number, "painRelief"?: number, "feverRelief"?: number, "sleepPenalty"?: number, "hydrationDelta"?: number, "electrolyteDelta"?: number, "moodDelta"?: number } }'
        : kind === 'injury'
          ? '{ "label": string, "zoneId": "chest"|"shoulders"|"upper-back"|"biceps"|"triceps"|"forearms"|"abs"|"lower-back"|"glutes"|"quads"|"hamstrings"|"calves", "summary": string, "baseHealHours": number, "painLevel": number, "careHint": string, "visibleClue": string }'
          : kind === 'condition'
            ? '{ "label": string, "category": "neurodivergent"|"mental"|"reproductive"|"respiratory"|"neurological"|"digestive"|"endocrine"|"cardio"|"musculoskeletal", "summary": string, "careTips": string, "strengthNote"?: string, "dailyMedLabel"?: string, "rescueLabel"?: string, "triggerKind": "stress"|"crowds"|"sleep-debt"|"fatigue"|"weather"|"hunger", "flareMoodPenalty": number }'
            : '{ "label": string, "summary": string, "baseDurationHours": number, "contagious": boolean, "feverC": number, "fatiguePerHour": number, "moodPenalty": number, "visibleClue": string, "careHint": string }';
    const raw = await Promise.race([
      ai.complete({
        context: buildAiContinuityContext(game, { purpose: 'creation' }).text,
        messages: [
          {
            role: 'system',
            content: `Return ONLY valid JSON matching ${schemaHint}. Keep values balanced and realistic for a life simulator.`,
          },
          { role: 'user', content: `Create a ${kind} rule for: ${prompt}` },
        ],
        maxTokens: 280,
        temperature: 0.4,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
    ]);
    const m = (raw.text ?? '').match(/\{[\s\S]*\}/);
    if (!m) return fallback;
    const parsed = JSON.parse(m[0]) as Record<string, unknown>;
    if (typeof parsed.label !== 'string' || !parsed.label.trim()) return fallback;
    if (kind === 'substance') {
      return {
        kind: 'substance',
        source: 'ai',
        note: 'Generated by your connected AI model — ready to install live!',
        def: {
          ...fallback.def,
          ...(parsed as Partial<SubstanceDef>),
          id: fallback.def.id,
          custom: true,
        } as SubstanceDef,
      };
    }
    if (kind === 'injury') {
      return {
        kind: 'injury',
        source: 'ai',
        note: 'Generated by your connected AI model — ready to install live!',
        def: {
          ...fallback.def,
          ...(parsed as Partial<LocalizedInjuryDef>),
          id: fallback.def.id,
          custom: true,
        } as LocalizedInjuryDef,
      };
    }
    if (kind === 'condition') {
      return {
        kind: 'condition',
        source: 'ai',
        note: 'Generated by your connected AI model — ready to install live!',
        def: {
          ...fallback.def,
          ...(parsed as Partial<CustomConditionSpec>),
          id: fallback.def.id,
          custom: true,
        } as CustomConditionSpec,
      };
    }
    return {
      kind: 'ailment',
      source: 'ai',
      note: 'Generated by your connected AI model — ready to install live!',
      def: {
        ...fallback.def,
        ...(parsed as Partial<AcuteAilmentDef>),
        id: fallback.def.id,
        custom: true,
      } as AcuteAilmentDef,
    };
  } catch {
    return fallback;
  }
}

// ============================================================================
// 5. AI + Offline Director Whisper (Custom Storylets) & Calendar Event Author
// ============================================================================

/** Immediately trigger a saved custom storylet in the live story dialog (100% replay-safe). */
export function playCustomStoryletNow(game: Game, storyletId: string, withNpcId?: string): { ok: boolean; message: string } {
  const spec = customStoryletsOf(game).find((s) => s.id === storyletId);
  if (!spec) return { ok: false, message: 'Custom storylet not found.' };
  const castId =
    withNpcId && game.world.characters[withNpcId]
      ? withNpcId
      : spec.castMode === 'specific-npc' && spec.castNpcId && game.world.characters[spec.castNpcId]
        ? spec.castNpcId
        : spec.castMode === 'any-friend'
          ? Object.values(game.world.characters).find((c) => !c.isPlayer && game.axis(game.player.id, c.id, 'familiarity') >= 10)?.id
          : undefined;
  const started = startStory(game, spec.id, {
    ...(castId ? { with: castId } : {}),
    vars: castId ? { first: game.char(castId).name.split(' ')[0] ?? game.char(castId).name } : {},
  });
  return started
    ? { ok: true, message: `Started scene “${spec.title}” — check the story dialog!` }
    : { ok: false, message: 'Could not launch scene right now (another conversation may be open).' };
}

export interface DraftedStorylet {
  spec: CustomStoryletSpec;
  source: 'ai' | 'offline';
  note: string;
}

export function draftStoryletOffline(game: Game, prompt: string, opts: { castNpcId?: string; autoEligible?: boolean } = {}): DraftedStorylet {
  const dir = storyDirectorConfigOf(game);
  const clean = prompt.trim() || 'An unexpected quiet conversation over warm tea';
  const title = clean
    .replace(/^(write|create|start|make|play|have)\s+/i, '')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 48);
  const slug = slugify(title, 'scene');

  // Auto-detect if a real town resident is named in the prompt
  const npcs = Object.values(game.world.characters).filter((c) => !c.isPlayer);
  const mentionedNpc =
    (opts.castNpcId ? npcs.find((n) => n.id === opts.castNpcId) : undefined) ??
    npcs.find((n) => clean.toLowerCase().includes(n.name.toLowerCase()) || clean.toLowerCase().includes((n.name.split(' ')[0] ?? '').toLowerCase()));
  const castLabel = mentionedNpc ? mentionedNpc.name : 'someone nearby';
  const low = clean.toLowerCase();
  const isMystery = /mystery|clue|secret|missing|note|strange|detective/.test(low) || dir.genre === 'mystery';
  const isCozy = /cozy|coffee|tea|bakery|book|rain|quiet|garden/.test(low) || dir.genre === 'cozy-slice';

  const spec = sanitizeCustomStorylet({
    id: `story.custom-${slug}`,
    title,
    summary: clean.slice(0, 160),
    genre: dir.genre,
    castMode: mentionedNpc ? 'specific-npc' : 'solo',
    ...(mentionedNpc ? { castNpcId: mentionedNpc.id } : {}),
    autoEligible: !!opts.autoEligible,
    startStepId: 'start',
    steps: [
      {
        id: 'start',
        text: mentionedNpc
          ? `${mentionedNpc.name} catches your eye with a thoughtful pause: "${clean}." The air around you feels unhurried — how do you lean into the moment?`
          : `The afternoon turns unexpectedly toward something new: ${clean}. You pause for a breath and decide how to meet it.`,
        tone: 'scene',
        choices: [
          {
            id: 'lean-in',
            label: isMystery
              ? 'Follow the thread and ask closer questions'
              : isCozy
                ? 'Settle in warmly and share the moment'
                : 'Dive in wholeheartedly',
            outcomeText: mentionedNpc
              ? `You and ${castLabel} trade stories and ideas until the light shifts — it feels like the start of something genuinely memorable.`
              : `You follow the impulse and come away energized, with a fresh spark of curiosity.`,
            tone: 'good',
            minutes: 20,
            nextStepId: 'followup',
            effects: { funDelta: 12, socialDelta: mentionedNpc ? 14 : 6, affectionDelta: 6, familiarityDelta: 6, memoryText: clean.slice(0, 90) },
          },
          {
            id: 'gentle-pace',
            label: 'Keep it calm, low-pressure, and unhurried',
            outcomeText: `You keep the pace gentle and comfortable — zero pressure, just a steady, grounding exchange that leaves your spoons intact.`,
            tone: 'good',
            minutes: 15,
            effects: {
              energyDelta: 8,
              funDelta: 8,
              affectionDelta: 4,
              familiarityDelta: 4,
              memoryText: `shared a calm moment: ${clean.slice(0, 70)}`,
            },
          },
        ],
      },
      {
        id: 'followup',
        text: isMystery
          ? `A small detail clicks into place — there is definitely more beneath the surface here. Do you note it down for later or share your theory right away?`
          : `Before the moment winds down, ${mentionedNpc ? mentionedNpc.name : 'the quiet glow of the scene'} leaves an open door for next time.`,
        tone: 'scene',
        choices: [
          {
            id: 'promise-next',
            label: isMystery ? 'Share your hunch openly' : 'Make plans to pick this up again soon',
            outcomeText: `You wrap up feeling genuinely inspired and connected — a clear thread to revisit whenever you want.`,
            tone: 'good',
            minutes: 10,
            effects: { funDelta: 10, socialDelta: 10, affectionDelta: 5, conditionId: 'inspired', conditionMinutes: 180 },
          },
          {
            id: 'savor-quietly',
            label: 'Savor the moment quietly and head back to your day',
            outcomeText: `You tuck the memory away warmly and step back into your day feeling steadier.`,
            tone: 'scene',
            minutes: 5,
            effects: { energyDelta: 6, funDelta: 6 },
          },
        ],
      },
    ],
  });

  return {
    spec,
    source: 'offline',
    note: mentionedNpc
      ? `Drafted 2-step scene casting ${mentionedNpc.name} — preview, edit, or Play Scene Now!`
      : 'Drafted 2-step interactive scene offline — preview or Play Scene Now!',
  };
}

/** AI + offline "Director Whisper": turns a 1-sentence creative nudge into a playable branching Storylet. */
export async function draftStoryletWithAiOrOffline(
  game: Game,
  prompt: string,
  opts: { castNpcId?: string; autoEligible?: boolean } = {},
): Promise<DraftedStorylet> {
  const fallback = draftStoryletOffline(game, prompt, opts);
  const ai = providerFor(game.content);
  if (!ai) return fallback;
  try {
    const dir = storyDirectorConfigOf(game);
    const castHint = fallback.spec.castNpcId ? `Cast resident: ${game.char(fallback.spec.castNpcId).name}.` : 'Solo or open scene.';
    const raw = await Promise.race([
      ai.complete({
        context: buildAiContinuityContext(game, { purpose: 'story', about: opts.castNpcId ? [opts.castNpcId] : [] }).text,
        messages: [
          {
            role: 'system',
            content:
              'Return ONLY valid JSON: { "title": string, "summary": string, "steps": [ { "id": "start", "text": string, "choices": [ { "id": string, "label": string, "outcomeText": string, "nextStepId"?: "followup", "effects"?: { "funDelta"?: number, "socialDelta"?: number, "energyDelta"?: number, "affectionDelta"?: number, "memoryText"?: string } } ] }, { "id": "followup", "text": string, "choices": [...] } ] }. Keep prose vivid, grounded, 2-3 sentences per step, 2 choices per step.',
          },
          {
            role: 'user',
            content: `Genre: ${dir.genre}. Director note: ${dir.directorPrompt || 'Grounded & warm'}. ${castHint}\nPlayer prompt: ${prompt}`,
          },
        ],
        maxTokens: 560,
        temperature: 0.65,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000)),
    ]);
    const m = (raw.text ?? '').match(/\{[\s\S]*\}/);
    if (!m) return fallback;
    const parsed = JSON.parse(m[0]) as Partial<CustomStoryletSpec>;
    if (!parsed.title || !Array.isArray(parsed.steps) || !parsed.steps.length) return fallback;
    const clean = sanitizeCustomStorylet({
      ...fallback.spec,
      ...parsed,
      id: fallback.spec.id,
      castMode: fallback.spec.castMode,
      ...(fallback.spec.castNpcId ? { castNpcId: fallback.spec.castNpcId } : {}),
      autoEligible: !!opts.autoEligible,
    });
    if (!clean.steps.length) return fallback;
    return {
      spec: clean,
      source: 'ai',
      note: 'Generated by your connected AI Director — ready to save or Play Scene Now!',
    };
  } catch {
    return fallback;
  }
}

export interface DraftedCalendarEvent {
  spec: WorldCalendarEventSpec;
  source: 'ai' | 'offline';
  note: string;
}

export function draftCalendarEventOffline(prompt: string): DraftedCalendarEvent {
  const clean = prompt.trim() || 'Cozy Board Game & Tea Night';
  const title = clean
    .replace(/^(add|create|make|new)\s+/i, '')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 44);
  const low = clean.toLowerCase();
  const weekday = /mon/.test(low)
    ? 0
    : /tue/.test(low)
      ? 1
      : /wed/.test(low)
        ? 2
        : /thu/.test(low)
          ? 3
          : /fri/.test(low)
            ? 4
            : /sat/.test(low)
              ? 5
              : 6;
  const sensoryFriendly = /quiet|cozy|book|tea|calm|sensory|craft|reading|art/.test(low);
  const venueTag = /library|book|quiet/.test(low) ? 'library' : /cafe|coffee|tea/.test(low) ? 'cafe' : /gym|yoga|fitness/.test(low) ? 'gym' : 'park';
  return {
    source: 'offline',
    note: 'Drafted recurring calendar event offline — install to add it to the weekly town schedule.',
    spec: {
      id: `cal.custom-${slugify(title, 'event')}`,
      title,
      kind: /market|swap/.test(low) ? 'market' : /festival|parade|solstice/.test(low) ? 'festival' : sensoryFriendly ? 'cozy' : 'community',
      summary: `${clean}.`,
      weekday,
      venueTag,
      sensoryFriendly,
      durationMinutes: 45,
      funDelta: 16,
      socialDelta: 14,
      custom: true,
    },
  };
}

export async function draftCalendarEventWithAiOrOffline(game: Game, prompt: string): Promise<DraftedCalendarEvent> {
  const fallback = draftCalendarEventOffline(prompt);
  const ai = providerFor(game.content);
  if (!ai) return fallback;
  try {
    const raw = await Promise.race([
      ai.complete({
        context: buildAiContinuityContext(game, { purpose: 'story' }).text,
        messages: [
          {
            role: 'system',
            content:
              'Return ONLY valid JSON: { "title": string, "kind": "market"|"community"|"festival"|"cozy"|"custom", "summary": string, "weekday": 0..6, "venueTag": "park"|"library"|"cafe"|"gym", "sensoryFriendly": boolean, "durationMinutes": number, "funDelta": number, "socialDelta": number }.',
          },
          { role: 'user', content: `Create a local recurring town event for: ${prompt}` },
        ],
        maxTokens: 220,
        temperature: 0.5,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
    ]);
    const m = (raw.text ?? '').match(/\{[\s\S]*\}/);
    if (!m) return fallback;
    const parsed = JSON.parse(m[0]) as Partial<WorldCalendarEventSpec>;
    if (!parsed.title) return fallback;
    return {
      source: 'ai',
      note: 'Generated by your connected AI — ready to add to the town calendar!',
      spec: { ...fallback.spec, ...parsed, id: fallback.spec.id, custom: true },
    };
  } catch {
    return fallback;
  }
}

export interface DraftedCustomPlace {
  spec: CustomPlaceSpec;
  source: 'ai' | 'offline';
  note: string;
}

export function draftCustomPlaceOffline(prompt: string): DraftedCustomPlace {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  const low = clean.toLowerCase();
  let kind = 'cafe';
  let tags = ['coffee', 'reading', 'sit'];
  let rooms = ['Main Floor', 'Window Seating', 'Patio Terrace'];
  let defaultName = 'Corner Tea & Jazz Nook';

  if (/book|library|read|archive|study/.test(low)) {
    kind = 'library';
    tags = ['reading', 'study', 'quiet'];
    rooms = ['Reading Hall', 'Stacks', 'Quiet Alcove'];
    defaultName = 'Moonlit Bookshop';
  } else if (/gym|dojo|yoga|workout|fitness|climb/.test(low)) {
    kind = 'gym';
    tags = ['exercise', 'weights', 'fitness'];
    rooms = ['Training Floor', 'Weights Zone', 'Locker Room'];
    defaultName = 'Movement Studio';
  } else if (/park|garden|rooftop|yard|greenhouse|plaza/.test(low)) {
    kind = 'park';
    tags = ['outdoors', 'walk', 'nature'];
    rooms = ['Garden Path', 'Covered Gazebo'];
    defaultName = 'Glasshouse Courtyard';
  } else if (/pub|bar|tavern|inn|lounge|speakeasy/.test(low)) {
    kind = 'pub';
    tags = ['drinks', 'music', 'evening'];
    rooms = ['Bar Counter', 'Corner Booths', 'Patio'];
    defaultName = 'Lantern Lounge';
  } else if (/clinic|spa|apothecary|wellness/.test(low)) {
    kind = 'clinic';
    tags = ['rest', 'care', 'quiet'];
    rooms = ['Reception', 'Calm Studio'];
    defaultName = 'Cedar Wellness Studio';
  } else if (/shop|market|gallery|bakery|boutique|store/.test(low)) {
    kind = /bakery|pastry|coffee|tea|cafe/.test(low) ? 'cafe' : 'shop';
    tags = ['shop', 'browse', 'cozy'];
    rooms = ['Counter', 'Display Aisles'];
    defaultName = /bakery/.test(low) ? 'Warm Crumb Bakery' : 'Artisan Market';
  }

  const titleMatch = /^(?:a|an|the)?\s*([^,.!?;:]{4,42})/i.exec(clean);
  const rawName = (titleMatch?.[1] ?? defaultName).trim();
  const name = rawName
    .split(/\s+/)
    .slice(0, 5)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  const id = `custom.${slugify(name, 'place')}`;

  return {
    source: 'offline',
    note: 'Drafted custom place offline — tweak any field or add it straight to town!',
    spec: {
      id,
      name,
      kind,
      description: clean
        ? `${clean.charAt(0).toUpperCase() + clean.slice(1).replace(/[.!?]*$/, '.')} Open to neighbors looking for a change of scenery.`
        : `${name}, a welcoming local hangout.`,
      atmosphere: `Soft warm lighting and lived-in charm inside ${name}.`,
      tags,
      rooms,
      suggestedActivities: ['Grab a seat & relax', 'People-watch', 'Journal here'],
    },
  };
}

export async function draftCustomPlaceWithAiOrOffline(game: Game, prompt: string): Promise<DraftedCustomPlace> {
  const fallback = draftCustomPlaceOffline(prompt);
  const ai = providerFor(game.content);
  if (!ai) return fallback;
  try {
    const raw = await Promise.race([
      ai.complete({
        context: buildAiContinuityContext(game, { purpose: 'world' }).text,
        messages: [
          {
            role: 'system',
            content:
              'Return ONLY valid JSON: { "name": string, "kind": "cafe"|"library"|"gym"|"park"|"pub"|"shop"|"clinic"|"office", "description": string, "atmosphere": string, "rooms": string[], "tags": string[] }.',
          },
          { role: 'user', content: `Design a vivid interactive venue for a life-sim town: ${prompt}` },
        ],
        maxTokens: 280,
        temperature: 0.65,
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
    ]);
    const m = (raw.text ?? '').match(/\{[\s\S]*\}/);
    if (!m) return fallback;
    const parsed = JSON.parse(m[0]) as Partial<CustomPlaceSpec>;
    if (!parsed.name?.trim()) return fallback;
    const name = parsed.name.trim().slice(0, 48);
    return {
      source: 'ai',
      note: 'Designed by your connected AI — ready to add to town & visit!',
      spec: {
        ...fallback.spec,
        ...parsed,
        id: `custom.${slugify(name, 'place')}`,
        name,
        rooms: Array.isArray(parsed.rooms) && parsed.rooms.length ? parsed.rooms.slice(0, 5) : fallback.spec.rooms,
        tags: Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags.slice(0, 5) : fallback.spec.tags,
      },
    };
  } catch {
    return fallback;
  }
}
