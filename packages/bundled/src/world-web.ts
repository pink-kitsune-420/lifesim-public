// Diegetic, world-rule-driven in-game web engine.
// Resolves the active setting's WorldRulesDef, seeds authentic local websites from the world's real
// districts & venues, builds live save-driven stories for news.local, and organically resolves or 404s
// player searches/domains strictly within the world's rules, lore, and save state.

import {
  dayOf,
  money,
  type Character,
  type District,
  type Game,
  type LoreEntry,
  type Place,
  type WebArticleDef,
  type WebSiteDef,
  type WorldRulesDef,
} from '@lifesim/engine';
import { providerFor } from '@lifesim/mod-ai';
import { portfolioSummary } from '@lifesim/mod-bank';
import { allWebsitesOf } from '@lifesim/mod-phone';
import { slugify } from './pack-studio';
import { loreCodexOf } from './world-forge';

export interface WebSuggestion {
  domain: string;
  title: string;
  reason: string;
}

export interface WebQueryEvaluation {
  allowed: boolean;
  reason?: string;
  matchedForbidden?: string;
  domain: string;
  title: string;
  category: string;
  matchedPlace?: Place;
  matchedDistrict?: District;
  matchedResident?: Character;
  matchedLore?: LoreEntry;
  matchedTicker?: string;
  matchedTopic?: string;
  existingSite?: WebSiteDef;
  suggestions: WebSuggestion[];
}

export type DiegeticWebResult =
  | { ok: true; site: WebSiteDef; cached: boolean; source: 'existing' | 'ai' | 'offline' }
  | { ok: false; code: 404; domain: string; query: string; message: string; matchedForbidden?: string; suggestions: WebSuggestion[] };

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

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\.[a-z]{2,10}$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findForbidden(text: string, forbidden: string[]): string | undefined {
  const hay = text
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9]+/g, ' ');
  for (const raw of forbidden) {
    const term = raw.trim().toLowerCase();
    if (!term) continue;
    const re = new RegExp(`\\b${escapeRegex(term)}s?\\b`, 'i');
    if (re.test(hay)) return raw;
  }
  return undefined;
}

function formatHour(m: number): string {
  const h = Math.floor(m / 60) % 24;
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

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

/** Build 2–3 authentic local websites directly from the active world's real districts & flagship venues. */
export function buildWorldSeededWebsites(game: Game): WebSiteDef[] {
  const rules = worldRulesOf(game);
  const suffix = rules.domainSuffix.startsWith('.') ? rules.domainSuffix : `.${rules.domainSuffix}`;
  const districts = Object.values(game.world.districts);
  const publicPlaces = Object.values(game.world.places).filter((p) => p.public);
  const out: WebSiteDef[] = [];

  // 1. Flagship café / social hangout website
  const flagship =
    publicPlaces.find((p) => p.tags.includes('cafe') || p.kind === 'cafe') ??
    publicPlaces.find((p) => p.tags.includes('bar') || p.tags.includes('food')) ??
    publicPlaces[0];
  if (flagship) {
    const dist = game.world.districts[flagship.district]?.name ?? rules.worldName;
    const hoursStr = flagship.hours
      ? `Open daily ${formatHour(flagship.hours.open)}–${formatHour(flagship.hours.close)}.`
      : 'Open whenever the doors are unlocked.';
    out.push({
      id: `seed.${slugify(flagship.id, 'venue')}`,
      domain: `${slugify(flagship.name, 'corner-spot').slice(0, 22)}${suffix}`,
      title: flagship.name,
      category: flagship.tags.includes('cafe') || flagship.tags.includes('food') ? 'Food & Drink' : 'Local Venue',
      tagline: `${flagship.description || `Neighborhood staple in ${dist}.`} (${dist})`,
      generated: true,
      articles: [
        {
          title: `Visit ${flagship.name} in ${dist}`,
          tag: 'Hours & Info',
          body: `${flagship.description || `A well-loved gathering spot in ${dist}.`} ${hoursStr} Regulars drop in throughout the week for good company and a breather from the street.`,
        },
        {
          title: 'Noticeboard & Specials',
          tag: 'This Week',
          body: `Check the counter chalkboard when you visit ${flagship.name}. Locals around ${dist} leave flyers for workshops, weekend meetups, and seasonal specials right by the door.`,
        },
      ],
    });
  }

  // 2. Primary district community board
  const d1 = districts[0];
  if (d1) {
    const d1Places = publicPlaces.filter((p) => p.district === d1.id).slice(0, 5);
    const placeList = d1Places.map((p) => p.name).join(', ') || 'neighborhood storefronts';
    out.push({
      id: `seed.${slugify(d1.id, 'district')}-board`,
      domain: `${slugify(d1.name, 'local').slice(0, 18)}-board${suffix}`,
      title: `${d1.name} Community Board`,
      category: 'Community',
      tagline: `Walkable guide, neighborhood notices, and local recommendations for ${d1.name}.`,
      generated: true,
      articles: [
        {
          title: `Around ${d1.name}: Where Locals Actually Go`,
          tag: 'Directory',
          body: `${d1.description} Popular stops right now include ${placeList}. Most are an easy walk or short ride apart.`,
        },
        {
          title: `${rules.worldName} Newcomer Notes`,
          tag: 'Guide',
          body: `${rules.loreSummary} Keep an eye on news.local for daily weather and market headlines, or check jobs.local when looking for steady shifts.`,
        },
      ],
    });
  }

  // 3. Second distinct venue or local culture/market journal
  const second = publicPlaces.find(
    (p) => p.id !== flagship?.id && (p.tags.includes('park') || p.tags.includes('books') || p.tags.includes('shop') || p.tags.includes('gym')),
  );
  if (second) {
    const dist = game.world.districts[second.district]?.name ?? rules.worldName;
    const topPos = portfolioSummary(game).positions[0];
    out.push({
      id: `seed.${slugify(second.id, 'spot')}`,
      domain: `${slugify(second.name, 'guide').slice(0, 22)}${suffix}`,
      title: `${second.name} — ${dist}`,
      category: second.tags.includes('park') ? 'Parks & Outdoors' : second.tags.includes('shop') ? 'Local Shop' : 'Culture',
      tagline: `${second.description || `Neighborhood guide to ${second.name} in ${dist}.`}`,
      generated: true,
      articles: [
        {
          title: `Spending an Afternoon at ${second.name}`,
          tag: 'Local',
          body: `${second.description || `${second.name} sits in the heart of ${dist}.`} Locals say it’s one of the best spots in ${rules.worldName} to clear your head or pick up what you need.`,
        },
        {
          title: topPos ? `${rules.worldName} Economy Watch: ${topPos.def.ticker}` : `Around ${dist} This Week`,
          tag: 'Pulse',
          body: topPos
            ? `Regional benchmark ${topPos.def.name} (${topPos.def.ticker}) has been trading around ${money(topPos.price)}. Local merchants around ${dist} say steady foot traffic matters most.`
            : `Merchants and neighbors around ${dist} expect steady foot traffic through the week.`,
        },
      ],
    });
  }

  return out;
}

/** Deterministically seed authentic local websites into the save once per world (event-sourced). */
export function ensureWorldSeededWebsites(game: Game): number {
  if (game.world.flags.webSeeded) return 0;
  const existing = new Set(allWebsitesOf(game).map((s) => s.domain.toLowerCase()));
  const seeds = buildWorldSeededWebsites(game).filter((s) => !existing.has(s.domain.toLowerCase()));
  let added = 0;
  for (let i = 0; i < seeds.length; i++) {
    game.emit('web.site.add', { site: seeds[i]!, seeded: i === seeds.length - 1 });
    added++;
  }
  if (added === 0 && seeds.length === 0) {
    // Still emit no-op? Keep untouched if no venues exist yet; otherwise if all domains existed, nothing to add.
  }
  return added;
}

/** Synthesize dynamic local news stories directly from the live save state for news.local. */
export function saveDrivenNewsStories(game: Game): WebArticleDef[] {
  const rules = worldRulesOf(game);
  const stories: WebArticleDef[] = [];
  const day = dayOf(game.world.time) + 1;
  const weather = game.world.flags.weather as { id?: string; label?: string; line?: string; rain?: boolean; cold?: boolean } | undefined;
  const districts = Object.values(game.world.districts);
  const d1 = districts[0]?.name ?? rules.worldName;
  const places = Object.values(game.world.places).filter((p) => p.public);
  const spotlight = places[day % Math.max(1, places.length)];

  // 1. Weather & Street Beat
  if (weather?.label) {
    const wxText = `${weather.id ?? ''} ${weather.label} ${weather.line ?? ''}`;
    const isRain = !!weather.rain || /rain|storm|drizzle|shower|wet/i.test(wxText);
    const isCold = !!weather.cold || /cold|snow|frost|chill|freez/i.test(wxText);
    stories.push({
      title: `Day ${day} Forecast: ${weather.label} Across ${rules.worldName}`,
      tag: 'Weather',
      body: isRain
        ? `Wet sidewalks across ${d1} today — commuters are grabbing coats and umbrellas before heading out, while indoor cafés see brisk morning trade.`
        : isCold
          ? `A crisp chill sits over ${rules.worldName} today. Warm layers are advised along the open avenues around ${d1}.`
          : `${weather.line ? `${weather.line} ` : ''}Calm weather across ${rules.worldName} makes for an easy walk between ${d1}${districts[1] ? ` and ${districts[1].name}` : ''}.`,
    });
  }

  // 2. Market Wire Beat
  const port = portfolioSummary(game);
  if (port.positions.length) {
    const mover = [...port.positions].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))[0]!;
    const dir = mover.changePct >= 0 ? 'climbs' : 'dips';
    stories.push({
      title: `Market Desk: ${mover.def.ticker} ${dir} ${mover.changePct >= 0 ? '+' : ''}${mover.changePct.toFixed(1)}%`,
      tag: 'Markets',
      body: `${mover.def.name} (${mover.def.ticker}) is trading at ${money(mover.price)} on exchange.local. Analysts across ${rules.worldName} are watching daily volume and quarterly dividend payouts.`,
    });
  }

  // 3. Latest Lore Codex Beat
  const lore = loreCodexOf(game);
  if (lore.length) {
    const latest = lore[lore.length - 1]!;
    stories.push({
      title: `Local Archive: ${latest.title}`,
      tag: latest.category || 'Lore',
      body: latest.body,
    });
  }

  // 4. Venue Spotlight Beat
  if (spotlight) {
    const dist = game.world.districts[spotlight.district]?.name ?? rules.worldName;
    stories.push({
      title: `Neighborhood Spotlight: ${spotlight.name}`,
      tag: dist,
      body: `${spotlight.description || `Locals in ${dist} keep returning to ${spotlight.name}.`} ${spotlight.hours ? `Doors are open ${formatHour(spotlight.hours.open)}–${formatHour(spotlight.hours.close)}.` : ''}`.trim(),
    });
  }

  return stories;
}

function buildSuggestions(game: Game): WebSuggestion[] {
  const sites = allWebsitesOf(game);
  const picks: WebSuggestion[] = [];
  for (const s of sites) {
    if (s.domain === 'news.local' || s.domain === 'wiki.local' || s.generated) {
      picks.push({ domain: s.domain, title: s.title, reason: s.category });
    }
    if (picks.length >= 5) break;
  }
  return picks;
}

/** Evaluate a player search or typed domain strictly against WorldRulesDef and real world/save entities. */
export function evaluateWebQuery(game: Game, rawQuery: string): WebQueryEvaluation {
  const rules = worldRulesOf(game);
  const suffix = rules.domainSuffix.startsWith('.') ? rules.domainSuffix : `.${rules.domainSuffix}`;
  const clean = rawQuery.trim();
  const suggestions = buildSuggestions(game);

  const lowerClean = clean
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  const fallbackDomain = /^[a-z0-9-]+\.[a-z]{2,10}$/.test(lowerClean) ? lowerClean : `${slugify(clean, 'local-page').slice(0, 22)}${suffix}`;

  if (!clean) {
    return {
      allowed: false,
      reason: `Enter a domain or local topic in ${rules.worldName}.`,
      domain: fallbackDomain,
      title: 'Empty address',
      category: 'Error',
      suggestions,
    };
  }

  // 1. Existing indexed website (exact domain or base prefix like "news" -> "news.local")
  const sites = allWebsitesOf(game);
  const existing = sites.find((s) => s.domain.toLowerCase() === lowerClean || s.domain.toLowerCase().replace(/\.[a-z]{2,10}$/, '') === lowerClean);
  if (existing) {
    return {
      allowed: true,
      domain: existing.domain,
      title: existing.title,
      category: existing.category,
      existingSite: existing,
      suggestions,
    };
  }

  // 2. Forbidden concepts check (anachronisms & out-of-setting concepts)
  const forbidden = findForbidden(clean, rules.forbiddenConcepts);
  if (forbidden) {
    return {
      allowed: false,
      matchedForbidden: forbidden,
      reason: `No local website or directory in ${rules.worldName} matches “${clean}”.`,
      domain: fallbackDomain,
      title: clean,
      category: '404',
      suggestions,
    };
  }

  const norm = normalizeText(clean);
  const words = norm.split(/\s+/).filter((w) => w.length >= 3);

  // 3. Grounding check: public places
  const publicPlaces = Object.values(game.world.places).filter((p) => p.public);
  const matchedPlace = publicPlaces.find((p) => {
    const pName = normalizeText(p.name);
    if (!pName) return false;
    if (norm === pName || norm.includes(pName) || pName.includes(norm)) return true;
    const pWords = pName.split(/\s+/).filter((w) => w.length >= 3);
    if (pWords.length && words.some((w) => pWords.includes(w))) return true;
    return p.tags.some((t) => {
      const cleanTag = t.replace(/^shop:/, '').toLowerCase();
      return cleanTag.length >= 3 && words.some((w) => w === cleanTag || w === `${cleanTag}s`);
    });
  });

  // 4. Grounding check: districts
  const matchedDistrict = Object.values(game.world.districts).find((d) => {
    const dName = normalizeText(d.name);
    return norm === dName || norm.includes(dName) || dName.includes(norm);
  });

  // 5. Grounding check: known residents (privacy/diegesis: only people the player actually knows!)
  const meId = game.player.id;
  const matchedResident = Object.values(game.world.characters).find((c) => {
    if (c.isPlayer || !game.rel(meId, c.id).flags.knowsName) return false;
    const cName = normalizeText(c.name);
    return norm.includes(cName) || cName.split(/\s+/).some((part) => part.length >= 3 && words.includes(part));
  });

  // 6. Grounding check: Lore Codex entries
  const matchedLore = loreCodexOf(game).find((l) => {
    const lt = normalizeText(`${l.title} ${l.category}`);
    return norm.includes(normalizeText(l.title)) || words.some((w) => lt.split(/\s+/).includes(w));
  });

  // 7. Grounding check: Stocks & Securities
  const positions = portfolioSummary(game).positions;
  const matchedPos = positions.find((p) => {
    const tk = p.def.ticker.toLowerCase();
    const nm = normalizeText(p.def.name);
    return words.includes(tk) || norm === tk || norm.includes(nm) || nm.split(/\s+/).some((w) => w.length >= 4 && words.includes(w));
  });

  // 8. Grounding check: WorldRulesDef.allowedTopics & catalog items/jobs/skills
  const matchedTopic = rules.allowedTopics.find((topic) => {
    const tn = normalizeText(topic);
    if (!tn) return false;
    if (norm.includes(tn) || tn.includes(norm)) return true;
    const tWords = tn.split(/\s+/).filter((w) => w.length >= 3);
    return tWords.some((tw) =>
      words.some((w) => w === tw || w === `${tw}s` || `${w}s` === tw || (w.length >= 4 && tw.startsWith(w)) || (tw.length >= 4 && w.startsWith(tw))),
    );
  });

  const matchedCatalog =
    !matchedPlace && !matchedDistrict && !matchedTopic && !matchedPos && !matchedLore && !matchedResident
      ? [...game.content.items.all().map((i) => i.label), ...game.content.stats.all().map((s) => s.label)].find((lbl) => {
          const ln = normalizeText(lbl);
          return ln.length >= 3 && (norm.includes(ln) || ln.split(/\s+/).some((w) => w.length >= 4 && words.includes(w)));
        })
      : undefined;

  const worldWordMatch = normalizeText(rules.worldName)
    .split(/\s+/)
    .some((w) => w.length >= 4 && words.includes(w));

  const grounded = !!(
    matchedPlace ||
    matchedDistrict ||
    matchedResident ||
    matchedLore ||
    matchedPos ||
    matchedTopic ||
    matchedCatalog ||
    worldWordMatch
  );

  if (!grounded) {
    return {
      allowed: false,
      reason: `No site in ${rules.worldName} could be found for “${clean}”. Try searching a local venue, district, stock ticker, or everyday topic.`,
      domain: fallbackDomain,
      title: clean,
      category: '404',
      suggestions,
    };
  }

  // Derive a natural local domain & title from the matched entity or query
  const explicitDomain = /^[a-z0-9-]+\.[a-z]{2,10}$/.test(lowerClean) ? lowerClean : undefined;
  const domain = explicitDomain
    ? explicitDomain
    : matchedPlace
      ? `${slugify(matchedPlace.name, 'venue').slice(0, 22)}${suffix}`
      : matchedDistrict
        ? `${slugify(matchedDistrict.name, 'district').slice(0, 18)}-guide${suffix}`
        : matchedPos
          ? `${matchedPos.def.ticker.toLowerCase()}-investor${suffix}`
          : matchedLore
            ? `${slugify(matchedLore.title, 'archive').slice(0, 22)}${suffix}`
            : `${slugify(clean, 'local').slice(0, 22)}${suffix}`;

  // Re-check if the derived grounded domain already exists!
  const existingDerived = sites.find((s) => s.domain.toLowerCase() === domain.toLowerCase());
  if (existingDerived) {
    return {
      allowed: true,
      domain: existingDerived.domain,
      title: existingDerived.title,
      category: existingDerived.category,
      matchedPlace,
      matchedDistrict,
      matchedResident,
      matchedLore,
      matchedTicker: matchedPos?.def.ticker,
      matchedTopic: matchedTopic ?? matchedCatalog,
      existingSite: existingDerived,
      suggestions,
    };
  }

  const title = matchedPlace
    ? matchedPlace.name
    : matchedDistrict
      ? `${matchedDistrict.name} Guide`
      : matchedPos
        ? `${matchedPos.def.name} (${matchedPos.def.ticker})`
        : matchedLore
          ? matchedLore.title
          : matchedResident
            ? `${matchedResident.name} — Local Profile`
            : clean
                .replace(/\.[a-z]{2,10}$/i, '')
                .replace(/[-_]+/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())
                .slice(0, 44);

  const category = matchedPlace
    ? matchedPlace.tags.includes('cafe') || matchedPlace.tags.includes('food')
      ? 'Food & Drink'
      : 'Local Venue'
    : matchedPos
      ? 'Finance'
      : matchedLore
        ? 'Local Archive'
        : matchedDistrict
          ? 'Neighborhood'
          : 'Local Guide';

  return {
    allowed: true,
    domain,
    title,
    category,
    matchedPlace,
    matchedDistrict,
    matchedResident,
    matchedLore,
    matchedTicker: matchedPos?.def.ticker,
    matchedTopic: matchedTopic ?? matchedCatalog ?? (worldWordMatch ? rules.worldName : undefined),
    suggestions,
  };
}

function synthesizeGroundedSiteOffline(game: Game, ev: WebQueryEvaluation, rules: WorldRulesDef): WebSiteDef {
  const districts = Object.values(game.world.districts);
  const publicPlaces = Object.values(game.world.places).filter((p) => p.public);
  const d1 =
    ev.matchedDistrict?.name ??
    (ev.matchedPlace ? game.world.districts[ev.matchedPlace.district]?.name : undefined) ??
    districts[0]?.name ??
    rules.worldName;
  const weather = (game.world.flags.weather as { label?: string } | undefined)?.label?.toLowerCase() ?? 'mild';
  const articles: WebArticleDef[] = [];

  if (ev.matchedPlace) {
    const p = ev.matchedPlace;
    const hrs = p.hours ? `Open ${formatHour(p.hours.open)}–${formatHour(p.hours.close)}.` : 'Open daily.';
    articles.push(
      {
        title: `About ${p.name}`,
        tag: d1,
        body: `${p.description || `A familiar stop in ${d1}.`} ${hrs} Located in ${d1}, ${rules.worldName}.`,
      },
      {
        title: 'Local Notes & Reviews',
        tag: 'Community',
        body: `Even in ${weather} weather, neighbors from ${d1} recommend stopping by ${p.name}. "Easygoing atmosphere and worth a visit," reads the top local review.`,
      },
    );
  } else if (ev.matchedDistrict) {
    const d = ev.matchedDistrict;
    const spots = publicPlaces.filter((p) => p.district === d.id);
    articles.push(
      {
        title: `Exploring ${d.name}`,
        tag: 'District',
        body: `${d.description} Notable spots here include ${spots.map((s) => s.name).join(', ') || 'quiet side streets and local storefronts'}.`,
      },
      {
        title: `Today in ${d.name}`,
        tag: 'Local',
        body: `Skies are ${weather} over ${d.name}. Foot traffic picks up around midday near ${spots[0]?.name ?? 'the main square'}.`,
      },
    );
  } else if (ev.matchedTicker) {
    const pos = portfolioSummary(game).positions.find((p) => p.def.ticker === ev.matchedTicker);
    if (pos) {
      articles.push(
        {
          title: `${pos.def.name} (${pos.def.ticker}) Market Brief`,
          tag: pos.def.sector,
          body: `${pos.def.description} Currently trading at ${money(pos.price)} (${pos.changePct >= 0 ? '+' : ''}${pos.changePct.toFixed(1)}% today)${pos.def.dividendYield ? ` with an estimated ${(pos.def.dividendYield * 100).toFixed(1)}% annual dividend yield.` : '.'}`,
        },
        {
          title: `Regional Outlook for ${rules.worldName}`,
          tag: 'Analysis',
          body: `Local investors track ${pos.def.ticker} alongside daily activity on exchange.local. Always keep an emergency buffer in savings before trading.`,
        },
      );
    }
  } else if (ev.matchedLore) {
    articles.push(
      {
        title: ev.matchedLore.title,
        tag: ev.matchedLore.category || 'Archive',
        body: ev.matchedLore.body,
      },
      {
        title: `${rules.worldName} Heritage Notes`,
        tag: 'Context',
        body: `${rules.loreSummary} Readers around ${d1} continue adding memories and clippings to this local archive.`,
      },
    );
  } else if (ev.matchedResident) {
    const r = ev.matchedResident;
    articles.push({
      title: `Neighborhood Note: ${r.name}`,
      tag: 'People',
      body: `${r.name} is a familiar face around ${d1} in ${rules.worldName}. You’ve already crossed paths — catch up in person or check your phone messages to stay in touch.`,
    });
  }

  if (!articles.length) {
    const spot1 = publicPlaces[0]?.name ?? 'the main square';
    const spot2 = publicPlaces[1]?.name ?? spot1;
    articles.push(
      {
        title: `${ev.title} in ${rules.worldName}`,
        tag: ev.category,
        body: `Locals across ${d1} share practical tips on ${ev.title.toLowerCase()}. Most conversations start near ${spot1} and spill over toward ${spot2}.`,
      },
      {
        title: `Local Roundup (${weather} skies)`,
        tag: 'Community',
        body: `${rules.loreSummary} Check news.local for today’s headlines or browse wiki.local for a full city directory.`,
      },
    );
  }

  return {
    id: `auto.${slugify(ev.domain, 'site')}`,
    domain: ev.domain,
    title: ev.title,
    category: ev.category,
    tagline: `Local ${rules.worldName} page covering ${ev.title.toLowerCase()} (${d1}).`,
    generated: true,
    articles,
  };
}

/**
 * Organically resolve a player search or typed URL strictly within the active world's rules & save state.
 * Returns either an existing/newly-cached lore-accurate WebSiteDef OR a realistic diegetic 404.
 */
export async function resolveDiegeticWebPage(game: Game, rawQuery: string, options: { persist?: boolean } = {}): Promise<DiegeticWebResult> {
  const persist = options.persist !== false;
  const ev = evaluateWebQuery(game, rawQuery);
  if (ev.existingSite) {
    return { ok: true, site: ev.existingSite, cached: true, source: 'existing' };
  }
  if (!ev.allowed) {
    return {
      ok: false,
      code: 404,
      domain: ev.domain,
      query: rawQuery.trim(),
      message: ev.reason ?? `404 — Page Not Found in ${worldRulesOf(game).worldName}.`,
      matchedForbidden: ev.matchedForbidden,
      suggestions: ev.suggestions,
    };
  }

  const rules = worldRulesOf(game);
  let site = synthesizeGroundedSiteOffline(game, ev, rules);
  let source: 'ai' | 'offline' = 'offline';

  const provider = providerFor(game.content);
  if (provider) {
    const districts = Object.values(game.world.districts)
      .map((d) => d.name)
      .join(', ');
    const places = Object.values(game.world.places)
      .filter((p) => p.public)
      .slice(0, 10)
      .map((p) => p.name)
      .join(', ');
    const res = await provider.complete({
      schemaName: 'diegetic_website',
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
              properties: { title: { type: 'string' }, body: { type: 'string' }, tag: { type: 'string' } },
            },
          },
        },
      },
      maxTokens: 460,
      temperature: 0.7,
      messages: [
        {
          role: 'system',
          content:
            `You author authentic in-universe local websites for ${rules.worldName} (era: ${rules.era}; tone: ${rules.tone}). ` +
            `World lore: ${rules.loreSummary} ` +
            `Reference ONLY the provided real districts and places. NEVER mention or invent any of these out-of-setting concepts: ${rules.forbiddenConcepts.join(', ')}. ` +
            'Return strict JSON with title, category, 1-sentence tagline, and 2-3 concise articles (2-3 sentences each).',
        },
        {
          role: 'user',
          content: `Domain: ${ev.domain}\nQuery: "${rawQuery.trim()}"\nMatched focus: ${ev.title}\nDistricts: ${districts}\nPublic places: ${places}`,
        },
      ],
    });
    if (res.ok && res.json && typeof res.json === 'object') {
      const raw = res.json as Record<string, unknown>;
      const rawArticles: WebArticleDef[] = Array.isArray(raw.articles)
        ? raw.articles
            .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
            .map((a) => ({
              title: typeof a.title === 'string' && a.title.trim() ? a.title.trim().slice(0, 90) : ev.title,
              body: typeof a.body === 'string' && a.body.trim() ? a.body.trim().slice(0, 420) : '',
              tag: typeof a.tag === 'string' && a.tag.trim() ? a.tag.trim().slice(0, 24) : 'Local',
            }))
            .filter((a) => a.body)
            .slice(0, 4)
        : [];
      const candidateText = [raw.title, raw.tagline, ...rawArticles.map((a) => `${a.title} ${a.body}`)].join(' ');
      if (rawArticles.length && !findForbidden(candidateText, rules.forbiddenConcepts)) {
        site = {
          ...site,
          title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 60) : site.title,
          category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 28) : site.category,
          tagline: typeof raw.tagline === 'string' && raw.tagline.trim() ? raw.tagline.trim().slice(0, 160) : site.tagline,
          articles: rawArticles,
        };
        source = 'ai';
      }
    }
  }

  const existingAutoCount = ((game.world.flags.generatedSites as unknown as WebSiteDef[] | undefined) ?? []).length;
  const maxAuto = rules.maxAutoSites ?? 24;
  if (persist && existingAutoCount < maxAuto) {
    game.emit('web.site.add', { site });
  }

  return { ok: true, site, cached: false, source };
}
