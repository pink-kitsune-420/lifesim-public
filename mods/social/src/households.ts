// Adult Partnerships, Era Ceremonies, Shared Households, Chores, Found-Family Heirs,
// and Clean Estate Succession. STRICT 18+ ADULT-ONLY INVARIANT enforced on every operation.
// 100% deterministic & replay-safe (FNV-1a — NEVER mutates `game.rng`).
import { ADULT_AGE, dayOf, romanceAllowed, type Game, type Id, type Json, type LoreEntry, type World } from '@lifesim/engine';
import { groundOfDistrict, MONEY, pay } from '@lifesim/mod-core-life';
import { addFact } from './gossip';

export const HOUSEHOLDS_STATE = 'households';
export type CeremonyEra = 'medieval' | 'industrial' | 'modern' | 'arcane' | 'scifi';
export type HouseholdMemberRole = 'partner' | 'roommate' | 'protege' | 'found-family';
export type HouseholdChoreTask = 'cooking' | 'cleaning' | 'gardening';

export interface CeremonyTheme {
  kind: string;
  archColor: string;
  trimColor: string;
  accentColor: string;
  glowColor: string;
}

export const CEREMONY_THEMES: Readonly<Record<CeremonyEra, CeremonyTheme>> = {
  medieval: { kind: 'Handfasting', archColor: '#6b4226', trimColor: '#15803d', accentColor: '#fef3c7', glowColor: '#fbbf24' },
  industrial: { kind: 'Civic Betrothal', archColor: '#3f3f46', trimColor: '#eab308', accentColor: '#f1f5f9', glowColor: '#fb923c' },
  modern: { kind: 'Civil Marriage', archColor: '#f8fafc', trimColor: '#ec4899', accentColor: '#fbcfe8', glowColor: '#fde047' },
  arcane: { kind: 'Ley-Binding', archColor: '#312e81', trimColor: '#c4b5fd', accentColor: '#67e8f9', glowColor: '#38bdf8' },
  scifi: { kind: 'Star-Vow', archColor: '#0f172a', trimColor: '#38bdf8', accentColor: '#bae6fd', glowColor: '#22d3ee' },
};

export interface EngagementState {
  partnerId: Id;
  proposedDay: number;
  ceremonyKind: string;
  era: CeremonyEra;
  ceremonyDay?: number;
  ceremonyVenueId?: Id;
  guests: Id[];
  marriedDay?: number;
  anniversarySeasonDay?: number;
  active?: boolean;
}

export interface ChoreAssignment {
  npcId: Id;
  task: HouseholdChoreTask;
  lastDoneDay: number;
}

export interface HouseholdMember {
  npcId: Id;
  role: HouseholdMemberRole;
  joinedDay: number;
  rentShare: number;
}

export interface HouseholdState {
  homeId: Id;
  members: HouseholdMember[];
  poolBalance: number;
  dailyExpenseSplit: number;
  harmony: number;
  chores: ChoreAssignment[];
  heirId?: Id;
  engagement?: EngagementState;
  lastDay: number;
  chapterCount: number;
}

export interface HouseholdsWorldState {
  byHome: Record<Id, HouseholdState>;
}

export interface HouseholdOpResult {
  ok: boolean;
  reason?: string;
  household?: HouseholdState;
}

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

export function inferCeremonyEra(world: World, district?: Id): CeremonyEra {
  const kit = String(groundOfDistrict(world, district)?.kit ?? world.flags.worldKit ?? '').toLowerCase();
  const era = String(world.flags.techAge ?? world.flags.era ?? '').toLowerCase();
  const magic = String(world.flags.magicLevel ?? '').toLowerCase();
  const tag = `${kit} ${era}`;
  if (/\b(fey|arcane|magic|myth|fantasy|highspire|glimmer|glade)\b/.test(tag) || magic === 'common' || magic === 'abundant') return 'arcane';
  if (/\b(station|lunar|martian|sci-?fi|space|future|orbit|colony|cyber)\b/.test(tag)) return 'scifi';
  if (/\b(medieval|feudal|ancient|village|aldermere|shire|castle)\b/.test(tag)) return 'medieval';
  if (/\b(steam|industrial|victorian|gaslight|brass|ironbridge)\b/.test(tag)) return 'industrial';
  return 'modern';
}

export function householdsStateOf(world: World): HouseholdsWorldState {
  const raw = world.flags[HOUSEHOLDS_STATE] as unknown as Partial<HouseholdsWorldState> | undefined;
  if (!raw || typeof raw !== 'object' || !raw.byHome || typeof raw.byHome !== 'object') {
    return { byHome: {} };
  }
  return { byHome: raw.byHome };
}

export function householdForHome(world: World, homeId: Id | undefined): HouseholdState | null {
  if (!homeId) return null;
  return householdsStateOf(world).byHome[homeId] ?? null;
}

export function playerHouseholdOf(game: Game, actorId?: Id): HouseholdState | null {
  const homeId = game.world.characters[actorId ?? game.world.playerId]?.homeId;
  return householdForHome(game.world, homeId);
}

function defaultHousehold(homeId: Id, day: number): HouseholdState {
  return {
    homeId,
    members: [],
    poolBalance: 0,
    dailyExpenseSplit: 12,
    harmony: 68,
    chores: [],
    lastDay: day,
    chapterCount: 1,
  };
}

function saveHousehold(game: Game, h: HouseholdState): void {
  const cur = householdsStateOf(game.world);
  game.emit('social.households', { state: { byHome: { ...cur.byHome, [h.homeId]: h } } });
}

function assertAdult(game: Game, id: Id): { ok: true } | { ok: false; reason: string } {
  const c = game.world.characters[id];
  if (!c) return { ok: false, reason: 'Character not found.' };
  if ((c.age ?? 0) < ADULT_AGE) return { ok: false, reason: 'Strict 18+ invariant: only adult characters aged 18+ are eligible.' };
  return { ok: true };
}

/** Propose engagement to a consenting adult (18+) partner. */
export function proposeEngagement(game: Game, actorId: Id, partnerId: Id): HouseholdOpResult {
  const aCheck = assertAdult(game, actorId);
  if (!aCheck.ok) return aCheck;
  const pCheck = assertAdult(game, partnerId);
  if (!pCheck.ok) return pCheck;
  const actor = game.world.characters[actorId]!;
  const partner = game.world.characters[partnerId]!;
  if (!romanceAllowed(game.world, actorId, partnerId)) return { ok: false, reason: 'Romance is restricted for those characters.' };
  const homeId = actor.homeId;
  if (!homeId) return { ok: false, reason: 'You need a home first to establish a shared household.' };

  const day = dayOf(game.world.time);
  const era = inferCeremonyEra(game.world, game.world.places[homeId]?.district);
  const theme = CEREMONY_THEMES[era];
  const cur = householdForHome(game.world, homeId) ?? defaultHousehold(homeId, day);
  const engagement: EngagementState = {
    partnerId,
    proposedDay: day,
    ceremonyKind: theme.kind,
    era,
    guests: [],
    active: true,
  };
  const next: HouseholdState = { ...cur, engagement, harmony: Math.min(100, cur.harmony + 10) };
  saveHousehold(game, next);
  game.setRelFlag(actorId, partnerId, 'engaged', true);
  game.setRelFlag(partnerId, actorId, 'engaged', true);

  const entry: LoreEntry = {
    id: `engagement:${actorId}:${partnerId}:${day}`,
    title: `Engaged: ${actor.name} & ${partner.name}`,
    category: 'Household',
    body: `${actor.name} and ${partner.name} became engaged and began planning a ${theme.kind}.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  addFact(
    game,
    {
      id: `engaged-fact:${actorId}:${partnerId}:${day}`,
      about: [actorId, partnerId],
      text: `${actor.name} and ${partner.name} got engaged!`,
      kind: 'event',
      juicy: 4,
    },
    [partnerId],
  );
  game.narrate(`You and ${partner.name} are engaged! Plan your ${theme.kind} when ready.`, 'good');
  return { ok: true, household: next };
}

/** Schedule an era-matched commitment ceremony at a public park, hall, or glade. */
export function scheduleCeremony(game: Game, actorId: Id, venueId: Id, ceremonyDay: number, guestIds: readonly Id[] = []): HouseholdOpResult {
  const actor = game.world.characters[actorId];
  if (!actor?.homeId) return { ok: false, reason: 'No household found.' };
  const cur = householdForHome(game.world, actor.homeId);
  if (!cur?.engagement) return { ok: false, reason: 'Become engaged before scheduling a ceremony.' };
  const venue = game.world.places[venueId];
  if (!venue) return { ok: false, reason: 'Ceremony venue not found.' };

  // Filter strictly to adult guests (age >= 18)
  const adults = [...new Set(guestIds)].filter(
    (id) => (game.world.characters[id]?.age ?? 0) >= ADULT_AGE && id !== actorId && id !== cur.engagement!.partnerId,
  );
  const era = inferCeremonyEra(game.world, venue.district);
  const theme = CEREMONY_THEMES[era];
  const next: HouseholdState = {
    ...cur,
    engagement: {
      ...cur.engagement,
      era,
      ceremonyKind: theme.kind,
      ceremonyDay: Math.max(dayOf(game.world.time), Math.round(ceremonyDay)),
      ceremonyVenueId: venueId,
      guests: adults,
      active: true,
    },
  };
  saveHousehold(game, next);

  const custom = Array.isArray(game.world.flags.customCalendarEvents) ? [...(game.world.flags.customCalendarEvents as unknown[])] : [];
  const evId = `cal.ceremony.${actorId}.${ceremonyDay}`;
  if (!custom.some((e) => (e as { id?: string })?.id === evId)) {
    custom.push({
      id: evId,
      title: `${theme.kind} Celebration`,
      kind: 'community',
      summary: `${actor.name}'s ${theme.kind} at ${venue.name}.`,
      exactDay: Math.round(ceremonyDay),
      venueTag: venue.tags[0] ?? 'park',
      durationMinutes: 60,
      funDelta: 24,
      socialDelta: 26,
      custom: true,
    });
    game.emit('flag.set', { key: 'customCalendarEvents', value: custom as unknown as Json });
  }
  game.narrate(`Scheduled ${theme.kind} at ${venue.name} with ${adults.length} invited adult guest${adults.length === 1 ? '' : 's'}.`, 'good');
  return { ok: true, household: next };
}

/** Perform the ceremony, register a recurring anniversary on the calendar, and record lore & rumors. */
export function performCeremony(game: Game, actorId: Id): HouseholdOpResult {
  const actor = game.world.characters[actorId];
  if (!actor?.homeId) return { ok: false, reason: 'No household found.' };
  const cur = householdForHome(game.world, actor.homeId);
  if (!cur?.engagement) return { ok: false, reason: 'No ceremony planned.' };
  const partner = game.world.characters[cur.engagement.partnerId];
  if (!partner || (partner.age ?? 0) < ADULT_AGE) return { ok: false, reason: 'Adult partner (18+) required.' };

  const day = dayOf(game.world.time);
  const seasonDay = day % 28;
  const members = cur.members.some((m) => m.npcId === partner.id)
    ? cur.members
    : [...cur.members, { npcId: partner.id, role: 'partner' as const, joinedDay: day, rentShare: 18 }];
  const next: HouseholdState = {
    ...cur,
    members,
    harmony: Math.min(100, cur.harmony + 22),
    engagement: { ...cur.engagement, marriedDay: day, anniversarySeasonDay: seasonDay, active: false },
  };
  saveHousehold(game, next);
  game.setRelFlag(actorId, partner.id, 'married', true);
  game.setRelFlag(partner.id, actorId, 'married', true);
  game.setRelFlag(actorId, partner.id, 'partner', true);
  game.setRelFlag(partner.id, actorId, 'partner', true);

  const custom = Array.isArray(game.world.flags.customCalendarEvents) ? [...(game.world.flags.customCalendarEvents as unknown[])] : [];
  const annivId = `cal.anniversary.${actorId}.${partner.id}`;
  if (!custom.some((e) => (e as { id?: string })?.id === annivId)) {
    custom.push({
      id: annivId,
      title: `${cur.engagement.ceremonyKind} Anniversary`,
      kind: 'cozy',
      summary: `Celebrating ${actor.name} & ${partner.name}'s ${cur.engagement.ceremonyKind.toLowerCase()} anniversary.`,
      seasonDay,
      venueTag: 'park',
      sensoryFriendly: true,
      durationMinutes: 45,
      funDelta: 25,
      socialDelta: 22,
      custom: true,
    });
    game.emit('flag.set', { key: 'customCalendarEvents', value: custom as unknown as Json });
  }

  const entry: LoreEntry = {
    id: `ceremony:${actorId}:${partner.id}:${day}`,
    title: `${cur.engagement.ceremonyKind}: ${actor.name} & ${partner.name}`,
    category: 'Household',
    body: `${actor.name} and ${partner.name} celebrated their ${cur.engagement.ceremonyKind} among friends and neighbors.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  addFact(
    game,
    {
      id: `ceremony-fact:${actorId}:${partner.id}:${day}`,
      about: [actorId, partner.id],
      text: `${actor.name} and ${partner.name} celebrated their ${cur.engagement.ceremonyKind}!`,
      kind: 'event',
      juicy: 4,
    },
    cur.engagement.guests.filter((id) => !!game.world.characters[id]),
  );
  if (game.content.stats.has('need.fun')) game.addStats(actorId, { 'need.fun': 25, 'need.social': 25 });
  game.narrate(`Congratulations! Your ${cur.engagement.ceremonyKind} with ${partner.name} was celebrated by all.`, 'good');
  return { ok: true, household: next };
}

/** Add a cohabiting adult (18+) partner, roommate, protégé, or found-family member to the household. */
export function addHouseholdMember(game: Game, homeId: Id, npcId: Id, role: HouseholdMemberRole, rentShare = 15): HouseholdOpResult {
  const check = assertAdult(game, npcId);
  if (!check.ok) return check;
  const npc = game.world.characters[npcId]!;
  if (npc.isPlayer) return { ok: false, reason: 'Choose another adult resident.' };

  const day = dayOf(game.world.time);
  const cur = householdForHome(game.world, homeId) ?? defaultHousehold(homeId, day);
  if (cur.members.some((m) => m.npcId === npcId)) return { ok: false, reason: `${npc.name} already lives in this household.` };

  const next: HouseholdState = {
    ...cur,
    members: [...cur.members, { npcId, role, joinedDay: day, rentShare: Math.max(0, Math.round(rentShare)) }],
    chores: [...cur.chores, { npcId, task: (['cooking', 'cleaning', 'gardening'] as const)[cur.chores.length % 3]!, lastDoneDay: day }],
    harmony: Math.min(100, cur.harmony + 5),
  };
  saveHousehold(game, next);
  if (npc.homeId !== homeId) game.emit('social.move-in', { who: npcId, home: homeId });
  game.narrate(`${npc.name} joined your household as ${role}.`, 'good');
  return { ok: true, household: next };
}

export function contributeHouseholdPool(game: Game, actorId: Id, amount: number): HouseholdOpResult {
  const actor = game.world.characters[actorId];
  if (!actor?.homeId) return { ok: false, reason: 'No home assigned.' };
  const amt = Math.round(amount * 100) / 100;
  if (!Number.isFinite(amt) || amt <= 0) return { ok: false, reason: 'Enter a positive amount.' };
  if (game.stat(actorId, MONEY) < amt) return { ok: false, reason: 'Not enough funds.' };
  pay(game, actorId, -amt, { with: 'Household Pool', category: 'bills', note: 'Shared household contribution' });
  const day = dayOf(game.world.time);
  const cur = householdForHome(game.world, actor.homeId) ?? defaultHousehold(actor.homeId, day);
  const next: HouseholdState = { ...cur, poolBalance: Math.round((cur.poolBalance + amt) * 100) / 100 };
  saveHousehold(game, next);
  return { ok: true, household: next };
}

export function assignHouseholdChore(game: Game, homeId: Id, npcId: Id, task: HouseholdChoreTask): HouseholdOpResult {
  const cur = householdForHome(game.world, homeId);
  if (!cur || !cur.members.some((m) => m.npcId === npcId)) return { ok: false, reason: 'Resident is not in this household.' };
  const chores = [...cur.chores.filter((c) => c.npcId !== npcId), { npcId, task, lastDoneDay: dayOf(game.world.time) }];
  const next: HouseholdState = { ...cur, chores };
  saveHousehold(game, next);
  return { ok: true, household: next };
}

/** Designate a trusted adult (18+) partner, found-family member, or protégé as estate heir. */
export function designateAdultHeir(game: Game, ownerId: Id, heirId: Id): HouseholdOpResult {
  const oCheck = assertAdult(game, ownerId);
  if (!oCheck.ok) return oCheck;
  const hCheck = assertAdult(game, heirId);
  if (!hCheck.ok) return hCheck;
  const owner = game.world.characters[ownerId]!;
  if (!owner.homeId) return { ok: false, reason: 'No home assigned.' };
  const cur = householdForHome(game.world, owner.homeId) ?? defaultHousehold(owner.homeId, dayOf(game.world.time));
  const next: HouseholdState = { ...cur, heirId };
  saveHousehold(game, next);
  game.narrate(`Designated ${game.world.characters[heirId]!.name} as your adult household heir.`, 'good');
  return { ok: true, household: next };
}

/** Clean retirement / new-chapter succession: transfers home, businesses, vehicles & pool balance to the adult (18+) heir. */
export function succeedToHeir(game: Game, ownerId: Id): HouseholdOpResult & { transferred: { businesses: number; vehicles: number; pool: number } } {
  const owner = game.world.characters[ownerId];
  const cur = owner?.homeId ? householdForHome(game.world, owner.homeId) : null;
  if (!owner || !cur?.heirId)
    return { ok: false, reason: 'Designate an adult (18+) heir first.', transferred: { businesses: 0, vehicles: 0, pool: 0 } };
  const check = assertAdult(game, cur.heirId);
  if (!check.ok) return { ...check, transferred: { businesses: 0, vehicles: 0, pool: 0 } };

  const heir = game.world.characters[cur.heirId]!;
  // Transfer owned businesses duck-typed via event
  let bizCount = 0;
  const bizState = game.world.flags.businesses as { businesses?: Record<Id, { ownerId?: Id }> } | undefined;
  if (bizState?.businesses) {
    const nextBiz = structuredClone(bizState.businesses);
    for (const b of Object.values(nextBiz)) {
      if (b.ownerId === ownerId) {
        b.ownerId = heir.id;
        bizCount++;
      }
    }
    if (bizCount > 0) game.emit('industry.businesses', { state: { businesses: nextBiz } });
  }

  // Transfer vehicles
  const vehs = (owner.flags.vehicles as unknown[] | undefined) ?? [];
  const vehCount = vehs.length;
  if (vehCount > 0) {
    const heirVehs = [...((heir.flags.vehicles as unknown[] | undefined) ?? []), ...vehs];
    game.setFlag(heir.id, 'vehicles', heirVehs as unknown as Json);
    game.setFlag(ownerId, 'vehicles', [] as unknown as Json);
  }

  // Transfer household pool & home record
  const pool = cur.poolBalance;
  if (pool > 0) pay(game, heir.id, pool, { with: 'Estate Succession', category: 'transfer', note: 'Inherited household pool' });
  const next: HouseholdState = { ...cur, poolBalance: 0, heirId: undefined, chapterCount: cur.chapterCount + 1 };
  saveHousehold(game, next);

  const entry: LoreEntry = {
    id: `succession:${ownerId}:${heir.id}:${dayOf(game.world.time)}`,
    title: `New Chapter: Estate Passed to ${heir.name}`,
    category: 'Household',
    body: `${owner.name} passed stewardship of the home, ${bizCount} business${bizCount === 1 ? '' : 'es'}, and ${vehCount} vehicle${vehCount === 1 ? '' : 's'} to adult heir ${heir.name}.`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  game.narrate(`Estate cleanly transferred to ${heir.name} (${bizCount} businesses, ${vehCount} vehicles, pool ${pool.toFixed(2)}).`, 'good');
  return { ok: true, household: next, transferred: { businesses: bizCount, vehicles: vehCount, pool } };
}

/** Daily deterministic household pool, rent split, chore rotation & harmony tick. NEVER touches `game.rng`. */
export function stepHouseholds(game: Game): boolean {
  const cur = householdsStateOf(game.world);
  const homes = Object.values(cur.byHome);
  if (!homes.length) return false;
  const day = dayOf(game.world.time);
  let changed = false;
  const nextByHome: Record<Id, HouseholdState> = { ...cur.byHome };

  for (const h of homes) {
    if (day <= h.lastDay) continue;
    changed = true;
    const days = Math.min(7, day - h.lastDay);
    let pool = h.poolBalance;
    let harmony = h.harmony;
    const chores = [...h.chores];
    const tasks: readonly HouseholdChoreTask[] = ['cooking', 'cleaning', 'gardening'];

    for (let d = h.lastDay + 1; d <= h.lastDay + days; d++) {
      const contribs = h.members.reduce((s, m) => s + m.rentShare, 0);
      pool = Math.round(Math.max(0, pool + contribs - h.dailyExpenseSplit) * 100) / 100;
      // Rotate chores deterministically
      for (let i = 0; i < chores.length; i++) {
        chores[i] = { ...chores[i]!, task: tasks[(d + i + (stableHash(chores[i]!.npcId) % 3)) % 3]!, lastDoneDay: d };
      }
      harmony = Math.max(25, Math.min(100, harmony + (h.members.length > 0 ? 1 : 0) + (pool >= h.dailyExpenseSplit ? 1 : -1)));
    }
    nextByHome[h.homeId] = { ...h, poolBalance: pool, harmony, chores, lastDay: day };
  }

  if (changed) game.emit('social.households', { state: { byHome: nextByHome } });
  return changed;
}
