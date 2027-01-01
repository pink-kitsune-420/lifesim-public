// Living Residents & Town Life: scheduled Market Days and Council Debates, prioritized ambient street
// chatter, and replay-safe town mood notes for dialogue continuity. Zero `game.rng` mutations; all state
// flows through `core-life.town-life` (`noise: true`).

import { dayOf, minuteOfDay, type Game, type Id, type LoreEntry, type ModApi, type Place, type World } from '@lifesim/engine';
import { groundAt, isStormy } from './grounds';
import { STREET } from './living';
import { worldPositionOf } from './street';

export type TownLifeMode = 'living' | 'quiet' | 'off';
export const TOWN_LIFE_MODE = 'core-life.town-life';
export const TOWN_LIFE_STATE = 'townLife';

export type TownAlertKind =
  | 'fire'
  | 'storm'
  | 'market-day'
  | 'council-debate'
  | 'ceremony'
  | 'court-ruling'
  | 'smuggling'
  | 'supply-shortage'
  | 'sanitation'
  | 'garden'
  | 'forage'
  | 'daily';

export interface TownGathering {
  kind: 'market-day' | 'council-debate';
  label: string;
  day: number;
  venueId: Id;
  venueName: string;
  district: string;
  startsAt: number;
  endsAt: number;
  attendees: Id[];
}

export interface AmbientChatterEntry {
  id: string;
  who: Id;
  placeId: Id;
  kind: TownAlertKind;
  text: string;
  createdAt: number;
  until: number;
}

export interface TownLifeState {
  activeGathering: TownGathering | null;
  chatter: AmbientChatterEntry[];
  lastStepAt: number;
}

const VOID_GROUNDS = new Set(['open-space', 'passage', 'the-passage']);
const MAX_CHATTER = 6;
const CHATTER_TTL_MIN = 20;

const CHATTER_LINES: Readonly<Record<TownAlertKind, readonly string[]>> = {
  fire: [
    'Smoke! Call the brigade right now!',
    'Everyone step back from the flames and grab water!',
    'Mind the sparks—keep the street clear for the crew.',
  ],
  storm: [
    'Hold onto your hat—this gale is fierce!',
    'Hurry inside before the squall hits full force.',
    'Keep clear of the trees while the wind roars.',
  ],
  'market-day': [
    'Fresh berries and warm loaves at the stall today!',
    'Nothing beats a lively Sunday Market Day.',
    'Did you see the honey jars from the green?',
  ],
  'council-debate': [
    'The Council should hear from the whole ward tonight.',
    'Let us see how the motion on upkeep goes.',
    'Good turnout at the forum this Thursday.',
  ],
  ceremony: [
    'What a lovely day for a ceremony and a toast!',
    'Raise a glass to the happy couple!',
    'The floral arch looks wonderful out on the green.',
  ],
  'court-ruling': [
    'Did you hear the latest ruling posted at the docket?',
    'The magistrate kept a firm hand on today’s hearing.',
    'Folks are still debating that court verdict down the lane.',
  ],
  smuggling: [
    'Strict tariffs have rumor mills buzzing about unstamped freight.',
    'Watch patrols are checking every cart after dusk.',
    'Keep your paperwork tidy with these duties on.',
  ],
  'supply-shortage': [
    'Shelves looked awfully bare at the shop earlier.',
    'Hopefully the next supply wagon reaches town soon.',
    'Folks are rationing staples until stocks recover.',
  ],
  sanitation: [
    'Whew—the drains and cesspit need attention soon.',
    'Best mind the smell near the ditch today.',
    'Someone ought to pump or clear that vault before it worsens.',
  ],
  garden: [
    'Morning dew did wonders for the herb beds.',
    'Pulling a few weeds before the sun gets high.',
    'The public beds are coming along nicely this week.',
  ],
  forage: [
    'Good light for spotting wild herbs by the verge.',
    'Leave enough stems standing so the patch grows back.',
    'Basket smells like mint and damp grass.',
  ],
  daily: ['Quiet spell out on the pavement today.', 'Good day for an errand down the lane.', 'Nice to see the neighbors out and about.'],
};

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

export function townLifeModeOf(game: Game): TownLifeMode {
  if (!game.content.worldOptions.get(TOWN_LIFE_MODE)) return 'living';
  const raw = String(game.option(TOWN_LIFE_MODE));
  return raw === 'quiet' || raw === 'off' ? raw : 'living';
}

export function townLifeOf(world: World): TownLifeState {
  const raw = world.flags[TOWN_LIFE_STATE] as unknown as Partial<TownLifeState> | undefined;
  if (!raw || typeof raw !== 'object') return { activeGathering: null, chatter: [], lastStepAt: -1 };
  return {
    activeGathering: raw.activeGathering ?? null,
    chatter: Array.isArray(raw.chatter) ? raw.chatter : [],
    lastStepAt: typeof raw.lastStepAt === 'number' ? raw.lastStepAt : -1,
  };
}

/** Active ambient street chatter entries (expired entries omitted). */
export function ambientChatterOf(world: World, placeId?: Id): AmbientChatterEntry[] {
  const list = townLifeOf(world).chatter.filter((e) => e.until > world.time);
  if (!placeId) return list;
  return list.filter((e) => e.placeId === placeId || e.placeId === STREET);
}

/** Somebody says something in passing, over their head, for a minute. Nothing when the town keeps quiet. */
export function remark(game: Game, who: Id, text: string): void {
  const now = townLifeOf(game.world);
  const placeId = game.world.characters[who]?.location;
  if (!placeId || townLifeModeOf(game) === 'off') return;
  const t = game.world.time;
  const entry: AmbientChatterEntry = { id: `remark:${who}:${t}:${game.log.length}`, who, placeId, kind: 'daily', text, createdAt: t, until: t + 1 };
  // Only the latest from each.
  const chatter = [...now.chatter.filter((e) => e.until > t && !(e.who === who && e.id.startsWith('remark:'))), entry];
  game.emit(TOWN_LIFE_MODE, { state: { ...now, chatter } });
}

interface DuckSignals {
  fires: { placeId: string; label: string; district?: string }[];
  storm: boolean;
  shortages: { placeId: string; district?: string }[];
  sanitationIssues: { district: string; overflowing: boolean; fill: number }[];
  curfews: string[];
  openMotions: number;
  smugglingHigh: boolean;
  recentRuling: boolean;
  activeCeremony: string | null;
}

function readWorldSignals(world: World, district?: string): DuckSignals {
  const flags = world.flags as Record<string, unknown>;
  const fires: DuckSignals['fires'] = [];
  const incidents = flags.buildingIncidents as Record<string, { fire?: number }> | undefined;
  if (incidents && typeof incidents === 'object') {
    for (const [placeId, inc] of Object.entries(incidents)) {
      if ((inc?.fire ?? 0) <= 0) continue;
      const p = world.places[placeId];
      if (district && p?.district && p.district !== district) continue;
      fires.push({ placeId, label: p?.name ?? placeId, district: p?.district });
    }
  }
  const houses = flags.houses as Record<string, { placeId?: string; fire?: number; name?: string; district?: string }> | undefined;
  if (houses && typeof houses === 'object') {
    for (const [id, h] of Object.entries(houses)) {
      if ((h?.fire ?? 0) <= 0) continue;
      const d = h.district ?? (h.placeId ? world.places[h.placeId]?.district : undefined);
      if (district && d && d !== district) continue;
      fires.push({ placeId: h.placeId ?? id, label: h.name ?? 'a nearby home', district: d });
    }
  }

  const shortages: DuckSignals['shortages'] = [];
  const industry = flags.industry as { shops?: Record<string, { placeId?: string; shortageLevel?: number }> } | undefined;
  if (industry?.shops && typeof industry.shops === 'object') {
    for (const [key, shop] of Object.entries(industry.shops)) {
      if ((shop?.shortageLevel ?? 0) < 0.4) continue;
      const placeId = shop.placeId ?? key;
      const d = world.places[placeId]?.district;
      if (district && d && d !== district) continue;
      shortages.push({ placeId, district: d });
    }
  }

  const sanitationIssues: DuckSignals['sanitationIssues'] = [];
  const san = flags.sanitation as { sites?: Record<string, { overflowing?: boolean; fill?: number; district?: string }> } | undefined;
  if (san?.sites && typeof san.sites === 'object') {
    if (district) {
      const site = san.sites[`san:${district}`];
      if (site && (site.overflowing || (site.fill ?? 0) >= 85)) {
        sanitationIssues.push({ district, overflowing: !!site.overflowing, fill: site.fill ?? 0 });
      }
    } else {
      for (const [key, site] of Object.entries(san.sites)) {
        if (!site || (!site.overflowing && (site.fill ?? 0) < 85)) continue;
        sanitationIssues.push({ district: site.district ?? key.replace(/^san:/, ''), overflowing: !!site.overflowing, fill: site.fill ?? 0 });
      }
    }
  }

  const curfews: string[] = [];
  const civic = flags.civicStreets as Record<string, { curfew?: string }> | undefined;
  if (civic && typeof civic === 'object') {
    for (const [d, info] of Object.entries(civic)) {
      if (district && d !== district) continue;
      if (info?.curfew && info.curfew !== 'none' && info.curfew !== 'off') curfews.push(d);
    }
  }

  let openMotions = 0;
  let smugglingHigh = false;
  let recentRuling = false;
  const justice = flags.civicJustice as
    | {
        motions?: Record<string, { status?: string }>;
        cases?: Record<string, { status?: string }>;
        smugglingRisk?: Record<string, number>;
      }
    | undefined;
  if (justice && typeof justice === 'object') {
    openMotions = Object.values(justice.motions ?? {}).filter((m) => m?.status === 'open').length;
    smugglingHigh = Object.values(justice.smugglingRisk ?? {}).some((v) => (v ?? 0) >= 45);
    recentRuling = Object.values(justice.cases ?? {}).some((c) => c?.status === 'contested-won' || c?.status === 'contested-lost');
  }

  let activeCeremony: string | null = null;
  const hh = flags.households as
    { byHome?: Record<string, { engagement?: { active?: boolean; ceremonyKind?: string; ceremonyVenueId?: string } }> } | undefined;
  if (hh?.byHome) {
    for (const h of Object.values(hh.byHome)) {
      if (h?.engagement?.active && h.engagement.ceremonyVenueId) {
        activeCeremony = h.engagement.ceremonyKind ?? 'Celebration';
        break;
      }
    }
  }

  return { fires, storm: isStormy(world), shortages, sanitationIssues, curfews, openMotions, smugglingHigh, recentRuling, activeCeremony };
}

/** Concise town mood observations for AI dialogue continuity and narration hooks. Pure and circular-import free. */
export function townMoodNotes(game: Game, district?: string): string[] {
  const notes: string[] = [];
  const sig = readWorldSignals(game.world, district);
  if (sig.fires.length) {
    notes.push(`an active fire at ${sig.fires[0]!.label} has the neighborhood on edge`);
  }
  if (sig.storm) {
    notes.push('a storm is moving across town, making streets hurried and tense');
  }
  if (sig.activeCeremony) {
    notes.push(`a joyful ${sig.activeCeremony} celebration is bringing neighbors together`);
  }
  const gathering = townLifeOf(game.world).activeGathering;
  if (gathering && (!district || gathering.district === district)) {
    notes.push(`${gathering.label} is underway at ${gathering.venueName}`);
  }
  if (sig.openMotions > 0) {
    notes.push(`${sig.openMotions} live Council motion${sig.openMotions === 1 ? ' is' : 's are'} under debate`);
  }
  if (sig.smugglingHigh) {
    notes.push('strict tariffs or curfews have sparked smuggling rumors around town');
  }
  if (sig.recentRuling) {
    notes.push('a recent court ruling is still the talk of the district');
  }
  if (sig.shortages.length) {
    notes.push('local shops are feeling a supply shortage');
  }
  if (sig.sanitationIssues.length) {
    const issue = sig.sanitationIssues[0]!;
    notes.push(
      issue.overflowing
        ? 'an overflowing cesspit or drain is souring the air'
        : 'rising sanitation odor around the town drains has residents grumbling',
    );
  }
  if (sig.curfews.length) {
    notes.push('a civic curfew keeps evening streets guarded and hushed');
  }
  return notes;
}

function validPublicPlaces(world: World): Place[] {
  return Object.values(world.places)
    .filter((p) => {
      if (!p.public || p.hidden || p.kind === 'street' || !p.district || p.tags.includes('sewer')) return false;
      const gId = groundAt(world, p.id)?.id;
      return !gId || !VOID_GROUNDS.has(String(gId));
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function pickVenue(places: Place[], tags: readonly string[]): Place | undefined {
  for (const tag of tags) {
    const match = places.find((p) => p.tags.includes(tag) || p.kind === tag);
    if (match) return match;
  }
  return places[0];
}

function pickAttendees(world: World, day: number, limit = 3): Id[] {
  return Object.values(world.characters)
    .filter((c) => !c.isPlayer && !c.flags.fallen && !c.flags.lost)
    .sort((a, b) => stableHash(`${world.seed}|${day}|${a.id}`) - stableHash(`${world.seed}|${day}|${b.id}`) || (a.id < b.id ? -1 : 1))
    .slice(0, limit)
    .map((c) => c.id);
}

function scheduledGathering(world: World): TownGathering | null {
  const day = dayOf(world.time);
  const tod = minuteOfDay(world.time);
  const weekday = day % 7;
  const places = validPublicPlaces(world);
  if (!places.length) return null;
  if (weekday === 6 && tod >= 480 && tod < 900) {
    const venue = pickVenue(places, ['park', 'market', 'square', 'plaza', 'green']);
    if (!venue) return null;
    const dayStart = day * 1440;
    return {
      kind: 'market-day',
      label: 'Sunday Market Day',
      day,
      venueId: venue.id,
      venueName: venue.name,
      district: venue.district,
      startsAt: dayStart + 480,
      endsAt: dayStart + 900,
      attendees: pickAttendees(world, day, 3),
    };
  }
  if (weekday === 3 && tod >= 960 && tod < 1200) {
    const venue = pickVenue(places, ['civic', 'government', 'town-hall', 'hall', 'square', 'park', 'cafe']);
    if (!venue) return null;
    const dayStart = day * 1440;
    return {
      kind: 'council-debate',
      label: 'Thursday Town Council Debate',
      day,
      venueId: venue.id,
      venueName: venue.name,
      district: venue.district,
      startsAt: dayStart + 960,
      endsAt: dayStart + 1200,
      attendees: pickAttendees(world, day, 3),
    };
  }
  return null;
}

function sameGathering(a: TownGathering | null, b: TownGathering | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.kind === b.kind &&
    a.day === b.day &&
    a.venueId === b.venueId &&
    a.attendees.length === b.attendees.length &&
    a.attendees.every((id, i) => id === b.attendees[i])
  );
}

function sameChatter(a: AmbientChatterEntry[], b: AmbientChatterEntry[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((e, i) => e.id === b[i]!.id && e.text === b[i]!.text && e.until === b[i]!.until);
}

/** Deterministic town-life pulse: schedules gatherings and prioritizes ambient resident chatter. Never mutates `game.rng`. */
export function stepTownLife(game: Game): boolean {
  const mode = townLifeModeOf(game);
  const prev = townLifeOf(game.world);
  const t = game.world.time;

  if (mode === 'off') {
    if (!prev.activeGathering && !prev.chatter.length) return false;
    game.emit(TOWN_LIFE_MODE, { state: { activeGathering: null, chatter: [], lastStepAt: t } });
    return true;
  }

  const activeGathering = scheduledGathering(game.world);
  const livePrev = prev.chatter.filter((e) => e.until > t);
  const bucket = Math.floor(t / 15);
  const sig = readWorldSignals(game.world);
  const tod = minuteOfDay(t);

  const primaryKind: TownAlertKind = sig.fires.length
    ? 'fire'
    : sig.storm
      ? 'storm'
      : sig.activeCeremony
        ? 'ceremony'
        : activeGathering?.kind === 'market-day'
          ? 'market-day'
          : activeGathering?.kind === 'council-debate'
            ? 'council-debate'
            : sig.smugglingHigh
              ? 'smuggling'
              : sig.recentRuling
                ? 'court-ruling'
                : sig.shortages.length
                  ? 'supply-shortage'
                  : sig.sanitationIssues.length
                    ? 'sanitation'
                    : tod >= 420 && tod <= 1140
                      ? bucket % 2 === 0
                        ? 'garden'
                        : 'forage'
                      : 'daily';

  const speakersPool = Object.values(game.world.characters)
    .filter((c) => !c.isPlayer && !c.flags.fallen && !c.flags.lost)
    .sort(
      (a, b) => stableHash(`${game.world.seed}|${bucket}|${a.id}`) - stableHash(`${game.world.seed}|${bucket}|${b.id}`) || (a.id < b.id ? -1 : 1),
    );
  const preferred = activeGathering?.attendees
    .map((id) => game.world.characters[id])
    .filter((c): c is NonNullable<typeof c> => !!c && !c.isPlayer && !c.flags.fallen && !c.flags.lost);
  const orderedSpeakers = [...(preferred ?? []), ...speakersPool.filter((c) => !preferred?.some((p) => p.id === c.id))];

  const maxNew = mode === 'quiet' ? 1 : 2;
  const existingIds = new Set(livePrev.map((e) => e.id));
  const fresh: AmbientChatterEntry[] = [];
  const lines = CHATTER_LINES[primaryKind];
  for (const who of orderedSpeakers) {
    if (fresh.length >= maxNew) break;
    const id = `${who.id}:${primaryKind}:${bucket}`;
    if (existingIds.has(id)) continue;
    const placeId = activeGathering && activeGathering.attendees.includes(who.id) ? activeGathering.venueId : who.location;
    const line = lines[stableHash(`${game.world.seed}|${id}`) % lines.length]!;
    fresh.push({ id, who: who.id, placeId, kind: primaryKind, text: line, createdAt: t, until: t + CHATTER_TTL_MIN });
    existingIds.add(id);
  }

  const chatter = [...livePrev, ...fresh].slice(-MAX_CHATTER);
  const changed = !sameGathering(prev.activeGathering, activeGathering) || !sameChatter(prev.chatter, chatter);
  if (!changed) return false;

  const next: TownLifeState = { activeGathering, chatter, lastStepAt: t };
  game.emit(TOWN_LIFE_MODE, { state: next });
  return true;
}

export function registerTownLife(api: ModApi): void {
  api.worldOption({
    id: TOWN_LIFE_MODE,
    label: 'Living town pulse',
    type: 'select',
    default: 'living',
    anytime: true,
    description:
      'Living: scheduled Market Days, Council Debates, reactive street chatter, and ambient gardening/foraging. Quiet: lighter chatter. Off: pause town-life pulses.',
    options: [
      { value: 'living', label: 'Living' },
      { value: 'quiet', label: 'Quiet' },
      { value: 'off', label: 'Off' },
    ],
  });

  api.event<{ state: TownLifeState }>({
    id: TOWN_LIFE_MODE,
    noise: true,
    reduce(world, d) {
      world.flags[TOWN_LIFE_STATE] = structuredClone(d.state) as never;
    },
  });

  api.system({
    id: 'core-life.town-life-tick',
    every: 15,
    run(game) {
      stepTownLife(game);
    },
  });

  api.action({
    id: 'core-life.join-town-gathering',
    label: 'Join town gathering',
    category: 'Social',
    description: 'Mingle with neighbors, trade gossip, and take part in the active Market Day or Council Debate.',
    minutes: 30,
    visible(ctx) {
      if (!ctx.actor.isPlayer) return false;
      const g = townLifeOf(ctx.game.world).activeGathering;
      if (!g) return false;
      const beside = worldPositionOf(ctx.game.world, ctx.actor.id)?.beside ?? [];
      return ctx.place.id === g.venueId || ctx.place.district === g.district || beside.some((b) => b.startsWith('gathering:'));
    },
    perform(ctx) {
      const { game, actor } = ctx;
      const g = townLifeOf(game.world).activeGathering;
      if (!g) return;
      game.addStats(actor.id, { 'need.social': 16, 'need.fun': 12 });
      const canFamiliar = game.content.stats.has('familiarity');
      if (canFamiliar) {
        for (const npcId of g.attendees.slice(0, 3)) {
          if (game.world.characters[npcId]) game.relate(actor.id, npcId, { familiarity: 3 });
        }
      }
      const gaveBerries = g.kind === 'market-day' && game.content.items.has('ing.berries');
      if (gaveBerries) game.give(actor.id, 'ing.berries', 1);
      const entry: LoreEntry = {
        id: `town-gathering:${g.kind}:${g.day}`,
        title: `${g.label} (Day ${g.day + 1})`,
        category: 'Community',
        body:
          g.kind === 'market-day'
            ? `Neighbors gathered at ${g.venueName} for Sunday Market Day, sharing baskets of berries and local news.`
            : `Residents convened at ${g.venueName} for the Thursday Town Council Debate on civic upkeep and street priorities.`,
        t: game.world.time,
      };
      game.emit('lore.add', { entry });
      game.as(actor.id, () => {
        game.narrate(
          gaveBerries
            ? `You join ${g.label} at ${g.venueName}, chat with neighbors, and pick up a basket of fresh berries.`
            : `You take part in ${g.label} at ${g.venueName}, trading views with your neighbors.`,
          'good',
        );
      });
    },
  });
}
