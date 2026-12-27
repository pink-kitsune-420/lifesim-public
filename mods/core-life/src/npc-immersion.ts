// Persistent Town NPC Immersion: Watch-Parties with real adult (18+) residents,
// recurring business regulars, and cross-system gossip / continuity digests.
// Replay-safe, deterministic (FNV-1a — NEVER mutates `game.rng`).
import { ADULT_AGE, dayOf, type Game, type Id, type Json, type LoreEntry } from '@lifesim/engine';
import { mediaProfileOf } from './media-studio';

export const NPC_IMMERSION_FLAG = 'npcImmersionV1';

export interface WatchPartyReaction {
  guestId: Id;
  guestName: string;
  sentiment: 'loved' | 'liked' | 'chatted';
  line: string;
}

export interface WatchPartyRecord {
  id: Id;
  hostId: Id;
  title: string;
  day: number;
  guests: WatchPartyReaction[];
  adultOnly: boolean;
}

export interface BusinessRegularRecord {
  npcId: Id;
  npcName: string;
  businessId: Id;
  visits: number;
  lastVisitDay: number;
  satisfaction: number;
}

export interface NpcImmersionState {
  watchParties: WatchPartyRecord[];
  businessRegulars: Record<Id, Record<Id, BusinessRegularRecord>>;
  totalPartiesHosted: number;
}

function fnv1a(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function readImmersion(game: Game): NpcImmersionState {
  const raw = game.world.flags[NPC_IMMERSION_FLAG] as unknown as Partial<NpcImmersionState> | undefined;
  return {
    watchParties: Array.isArray(raw?.watchParties) ? [...raw!.watchParties] : [],
    businessRegulars: raw?.businessRegulars && typeof raw.businessRegulars === 'object' ? { ...raw.businessRegulars } : {},
    totalPartiesHosted: Number.isFinite(raw?.totalPartiesHosted) ? Number(raw!.totalPartiesHosted) : 0,
  };
}

function writeImmersion(game: Game, next: NpcImmersionState): void {
  game.setFlag(undefined, NPC_IMMERSION_FLAG, next as unknown as Json);
}

export function npcImmersionOf(game: Game): NpcImmersionState {
  return readImmersion(game);
}

export function eligibleAdultTownGuests(game: Game, hostId: Id, limit = 8): { id: Id; name: string; age: number; descriptor: string }[] {
  return Object.values(game.world.characters)
    .filter((c) => c.id !== hostId && !c.isPlayer && !c.flags.fallen && !c.flags.lost && (c.age ?? 0) >= ADULT_AGE)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((c) => ({ id: c.id, name: c.name, age: c.age, descriptor: c.descriptor || 'neighbor' }));
}

const LOVED_LINES = [
  '“That finale gave me chills — play the next one!”',
  '“Honestly better than half the shows in town.”',
  '“You really nailed the lighting and pacing.”',
];
const LIKED_LINES = [
  '“Solid pick! Glad I came over tonight.”',
  '“Fun watch — we should make this a weekly thing.”',
  '“Nice atmosphere in here with the screen going.”',
];
const CHATTED_LINES = [
  '“I mostly came for the company, honestly!”',
  '“We talked right through the middle scene — classic us.”',
  '“Next time I am bringing snacks.”',
];

export function hostNpcWatchParty(
  game: Game,
  hostId: Id,
  guestIds: readonly Id[],
  opts: { title: string; rating?: number; adultOnly?: boolean },
): { ok: boolean; party?: WatchPartyRecord; message: string } {
  const host = game.world.characters[hostId];
  if (!host || (host.age ?? 0) < ADULT_AGE) {
    return { ok: false, message: 'Host must be an adult character aged 18+.' };
  }
  const unique = [...new Set(guestIds)].filter((id) => {
    const ch = game.world.characters[id];
    return !!ch && id !== hostId && !ch.flags.fallen && !ch.flags.lost && (ch.age ?? 0) >= ADULT_AGE;
  });
  if (!unique.length) {
    return { ok: false, message: 'Select at least one adult town guest aged 18+ to invite.' };
  }

  const title = (opts.title || 'Living Room Screening').trim().slice(0, 64);
  const rating = Math.max(20, Math.min(100, Number(opts.rating ?? 76)));
  const reactions: WatchPartyReaction[] = unique.map((gid) => {
    const guest = game.world.characters[gid]!;
    const h = fnv1a(`${game.world.seed}|${game.world.time}|${hostId}|${gid}|${title}`);
    const score = rating + (h % 25) - 10;
    const sentiment: WatchPartyReaction['sentiment'] = score >= 82 ? 'loved' : score >= 62 ? 'liked' : 'chatted';
    const pool = sentiment === 'loved' ? LOVED_LINES : sentiment === 'liked' ? LIKED_LINES : CHATTED_LINES;
    const line = pool[h % pool.length]!;
    // Modest positive relationship ripple via replay-safe relation flag/bump if present.
    const rel = game.world.relations[hostId]?.[gid];
    if (rel && typeof game.emit === 'function') {
      game.emit('rel.add', {
        a: hostId,
        b: gid,
        values: {
          familiarity: sentiment === 'loved' ? 5 : 3,
          affection: sentiment === 'loved' ? 6 : sentiment === 'liked' ? 4 : 2,
        },
      });
    }
    return { guestId: gid, guestName: guest.name, sentiment, line };
  });

  const cur = readImmersion(game);
  const party: WatchPartyRecord = {
    id: `party:${hostId}:${game.world.time}:${cur.totalPartiesHosted + 1}`,
    hostId,
    title,
    day: dayOf(game.world.time),
    guests: reactions,
    adultOnly: Boolean(opts.adultOnly),
  };
  const next: NpcImmersionState = {
    ...cur,
    watchParties: [...cur.watchParties.slice(-11), party],
    totalPartiesHosted: cur.totalPartiesHosted + 1,
  };
  writeImmersion(game, next);

  if (game.content.stats.has('need.fun')) game.addStats(hostId, { 'need.fun': Math.min(18, 8 + reactions.length * 3) });
  if (game.content.stats.has('need.social')) game.addStats(hostId, { 'need.social': Math.min(22, 10 + reactions.length * 4) });

  if (cur.totalPartiesHosted === 0) {
    const entry: LoreEntry = {
      id: `watch-party-first:${hostId}`,
      title: `First Watch Party: ${title}`,
      category: 'Social',
      body: `Hosted ${reactions.map((r) => r.guestName).join(', ')} to watch "${title}".`,
      t: game.world.time,
    };
    game.emit('lore.add', { entry });
  }

  return {
    ok: true,
    party,
    message: `Hosted "${title}" with ${reactions.map((r) => r.guestName).join(', ')}!`,
  };
}

export function recordBusinessRegularVisit(game: Game, businessId: Id, opts?: { satisfaction?: number; day?: number }): BusinessRegularRecord | null {
  const candidates = Object.values(game.world.characters).filter((c) => !c.isPlayer && !c.flags.fallen && !c.flags.lost && (c.age ?? 0) >= ADULT_AGE);
  if (!candidates.length) return null;
  const day = opts?.day ?? dayOf(game.world.time);
  const h = fnv1a(`${game.world.seed}|biz-reg|${businessId}|${day}`);
  const picked = candidates[h % candidates.length]!;
  const cur = readImmersion(game);
  const byBiz = { ...(cur.businessRegulars[businessId] ?? {}) };
  const prev = byBiz[picked.id];
  const rec: BusinessRegularRecord = {
    npcId: picked.id,
    npcName: picked.name,
    businessId,
    visits: (prev?.visits ?? 0) + 1,
    lastVisitDay: day,
    satisfaction: Math.max(40, Math.min(100, Math.round(opts?.satisfaction ?? 72 + (h % 24)))),
  };
  byBiz[picked.id] = rec;
  writeImmersion(game, {
    ...cur,
    businessRegulars: { ...cur.businessRegulars, [businessId]: byBiz },
  });
  return rec;
}

export function businessRegularsOf(game: Game, businessId: Id): BusinessRegularRecord[] {
  const map = readImmersion(game).businessRegulars[businessId] ?? {};
  return Object.values(map).sort((a, b) => b.visits - a.visits || a.npcName.localeCompare(b.npcName));
}

export function recentImmersionNotes(game: Game, actorId: Id): string[] {
  const notes: string[] = [];
  const imm = readImmersion(game);
  const latestParty = imm.watchParties.filter((p) => !p.adultOnly).at(-1);
  if (latestParty) {
    notes.push(`recently hosted watch party "${latestParty.title}" with ${latestParty.guests.map((g) => g.guestName).join(', ')}`);
  }
  const mp = mediaProfileOf(game, actorId);
  if (!mp.discreetPersona && (mp.streamsCompleted > 0 || mp.filmsReleased > 0)) {
    notes.push(`known locally as a creator (${mp.subscribers} subscribers, ${mp.filmsReleased} films)`);
  }
  const allRegs = Object.values(imm.businessRegulars).flatMap((m) => Object.values(m));
  const topReg = allRegs.sort((a, b) => b.visits - a.visits)[0];
  if (topReg) {
    notes.push(`${topReg.npcName} is a loyal regular (${topReg.visits} visits)`);
  }
  return notes;
}
