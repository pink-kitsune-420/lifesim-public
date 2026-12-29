// Civic Lawmaking, Live Thursday Council Motions, Era-Matched Tribunals/Courts,
// Fines, Hearings, Smuggling Tension, and Lawful Peacekeeping Bounties.
// 100% deterministic & replay-safe (FNV-1a — NEVER mutates `game.rng`).
import { dayOf, money, type Game, type Id, type Json, type LoreEntry, type World } from '@lifesim/engine';
import { civicLawExtensionsOf, MONEY, pay } from '@lifesim/mod-core-life';
import { fillPurse, groupsWith, standingOf } from '@lifesim/mod-factions';
import { addFact, AXES } from '@lifesim/mod-social';
import { areaOf, areasAt, areasOf, governmentOf, lawIn, lawsOf, livingIn, type LawDef } from './areas';
import { diplomacyOf, inferCivicEraStyle, syncCivicStreets, type CivicEraStyle } from './diplomacy';

export const CIVIC_JUSTICE_STATE = 'civicJustice';

export interface JusticeTheme {
  courtName: string;
  officialTitle: string;
  propLabel: string;
  primary: string;
  trim: string;
  glow: string;
}

export const JUSTICE_THEMES: Readonly<Record<CivicEraStyle, JusticeTheme>> = {
  medieval: {
    courtName: "Magistrate's Court",
    officialTitle: 'Bailiff',
    propLabel: 'Notice Pillar & Stocks',
    primary: '#6b4226',
    trim: '#a8a29e',
    glow: '#fbbf24',
  },
  industrial: {
    courtName: "Alderman's Assize",
    officialTitle: 'Constable',
    propLabel: 'Constable Desk & Docket',
    primary: '#3f3f46',
    trim: '#eab308',
    glow: '#fb923c',
  },
  modern: {
    courtName: 'Municipal Court',
    officialTitle: 'Magistrate',
    propLabel: 'Courthouse Steps & Scales',
    primary: '#64748b',
    trim: '#f59e0b',
    glow: '#fef08a',
  },
  arcane: {
    courtName: 'Arcane Conclave',
    officialTitle: 'Warden-Judge',
    propLabel: 'Ward Obelisk & Rune Lectern',
    primary: '#312e81',
    trim: '#eab308',
    glow: '#67e8f9',
  },
  scifi: {
    courtName: 'Station Tribunal',
    officialTitle: 'Tribunal Officer',
    propLabel: 'Security Tribunal Kiosk',
    primary: '#1e293b',
    trim: '#38bdf8',
    glow: '#22d3ee',
  },
};

export interface CouncilMotion {
  id: Id;
  areaId: Id;
  lawId: Id;
  choiceId: Id;
  proposerId: Id;
  label: string;
  day: number;
  speechBonus: number;
  status: 'open' | 'passed' | 'rejected';
  votesFor: number;
  votesAgainst: number;
  supporters: Id[];
}

export type CourtCaseKind = 'curfew' | 'contraband' | 'smuggling' | 'dispute' | 'infraction';

export interface CourtCase {
  id: Id;
  areaId: Id;
  defendantId: Id;
  kind: CourtCaseKind;
  summary: string;
  fine: number;
  filedDay: number;
  hearingDay: number;
  status: 'open' | 'paid' | 'contested-won' | 'contested-lost' | 'dismissed';
  witnessCount: number;
}

export interface BountyContract {
  id: Id;
  areaId: Id;
  title: string;
  kind: 'peacekeeping' | 'patrol-assist' | 'contraband-sweep';
  reward: number;
  expiresDay: number;
  status: 'open' | 'claimed' | 'completed';
}

export interface CivicJusticeState {
  motions: Record<Id, CouncilMotion>;
  cases: Record<Id, CourtCase>;
  bounties: Record<Id, BountyContract>;
  smugglingRisk: Record<Id, number>;
  lastDay: number;
}

export interface JusticeOpResult {
  ok: boolean;
  reason?: string;
}

const EMPTY_JUSTICE: CivicJusticeState = { motions: {}, cases: {}, bounties: {}, smugglingRisk: {}, lastDay: -1 };

function stableHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

export function justiceOf(world: World): CivicJusticeState {
  const raw = world.flags[CIVIC_JUSTICE_STATE] as unknown as Partial<CivicJusticeState> | undefined;
  if (!raw || typeof raw !== 'object') return EMPTY_JUSTICE;
  return {
    motions: raw.motions ?? {},
    cases: raw.cases ?? {},
    bounties: raw.bounties ?? {},
    smugglingRisk: raw.smugglingRisk ?? {},
    lastDay: typeof raw.lastDay === 'number' ? raw.lastDay : -1,
  };
}

function saveJustice(game: Game, next: CivicJusticeState): void {
  game.emit('government.justice', { state: next });
}

export function courtThemeForArea(game: Game, areaId: Id): JusticeTheme & { era: CivicEraStyle } {
  const area = areaOf(game, areaId);
  const era = inferCivicEraStyle(game.world, area?.districts?.[0]);
  return { era, ...JUSTICE_THEMES[era] };
}

export function openMotionsOf(world: World, areaId?: Id): CouncilMotion[] {
  return Object.values(justiceOf(world).motions)
    .filter((m) => m.status === 'open' && (!areaId || m.areaId === areaId))
    .sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));
}

export function openCasesOf(world: World, areaId?: Id): CourtCase[] {
  return Object.values(justiceOf(world).cases)
    .filter((c) => c.status === 'open' && (!areaId || c.areaId === areaId))
    .sort((a, b) => a.hearingDay - b.hearingDay || a.id.localeCompare(b.id));
}

export function openBountiesOf(world: World, areaId?: Id): BountyContract[] {
  return Object.values(justiceOf(world).bounties)
    .filter((b) => b.status !== 'completed' && (!areaId || b.areaId === areaId))
    .sort((a, b) => a.expiresDay - b.expiresDay || a.id.localeCompare(b.id));
}

export function smugglingRiskOf(world: World, areaId: Id): number {
  return justiceOf(world).smugglingRisk[areaId] ?? 0;
}

/** True when a Thursday Town Council Debate gathering is active (or caller is inside a civic hall). */
export function canTableCouncilMotion(game: Game, areaId?: Id): boolean {
  const tl = game.world.flags.townLife as { activeGathering?: { kind?: string; district?: string } } | undefined;
  const g = tl?.activeGathering;
  if (g?.kind === 'council-debate') {
    if (!areaId) return true;
    const area = areaOf(game, areaId);
    return !area?.districts?.length || !g.district || area.districts.includes(g.district);
  }
  const day = dayOf(game.world.time);
  return day % 7 === 3;
}

function councilLawsFor(game: Game, actorAge?: number): LawDef[] {
  const base = [...lawsOf(game)];
  const ids = new Set(base.map((l) => l.id));
  for (const ext of civicLawExtensionsOf(actorAge)) {
    if (ids.has(ext.id)) continue;
    base.push({
      id: ext.id,
      label: ext.label,
      about: ext.about,
      usual: ext.usual,
      choices: ext.choices.map((c) => ({ id: c.id, label: c.label, liked: 0, says: c.says })),
    });
  }
  return base;
}

/** Table a live motion on tax, curfew, relief, works, sanitation, trade tariffs, or registered council law extensions. */
export function tableCouncilMotion(game: Game, areaId: Id, lawId: Id, choiceId: Id, proposerId: Id): JusticeOpResult & { motion?: CouncilMotion } {
  const area = areaOf(game, areaId);
  const law = councilLawsFor(game, game.world.characters[proposerId]?.age).find((l) => l.id === lawId);
  const choice = law?.choices.find((c) => c.id === choiceId);
  if (!area || !law || !choice) return { ok: false, reason: 'Area, law, or choice not found.' };
  if (lawIn(game, area, law).id === choiceId) return { ok: false, reason: `${law.label} is already set to ${choice.label}.` };

  const cur = justiceOf(game.world);
  const day = dayOf(game.world.time);
  const id = `motion:${areaId}:${lawId}:${choiceId}:${day}`;
  if (cur.motions[id]) return { ok: false, reason: 'That motion is already on the council floor today.' };

  const motion: CouncilMotion = {
    id,
    areaId,
    lawId,
    choiceId,
    proposerId,
    label: `${law.label}: ${choice.label}`,
    day,
    speechBonus: 0,
    status: 'open',
    votesFor: 0,
    votesAgainst: 0,
    supporters: [proposerId],
  };
  saveJustice(game, { ...cur, motions: { ...cur.motions, [id]: motion } });
  game.narrate(`Motion tabled before the ${area.name} Council: ${motion.label}. Give a speech to sway attending voters!`, 'info');
  return { ok: true, motion };
}

/** Deliver a speech during the Council Debate to sway attending NPCs and faction members. */
export function speakOnMotion(
  game: Game,
  motionId: Id,
  speakerId: Id,
  stance: 'support' | 'oppose' = 'support',
): JusticeOpResult & { motion?: CouncilMotion; sway: number } {
  const cur = justiceOf(game.world);
  const motion = cur.motions[motionId];
  if (!motion || motion.status !== 'open') return { ok: false, reason: 'Motion is not open for debate.', sway: 0 };

  const area = areaOf(game, motion.areaId);
  const charisma = game.content.stats.has('skill.charisma') ? game.stat(speakerId, 'skill.charisma') : 15;
  const f = area ? governmentOf(game, area) : undefined;
  const standing = f ? standingOf(game, f, speakerId) : 0;
  const locals = area ? livingIn(game, area).filter((id) => id !== speakerId) : [];
  const avgFam = locals.length
    ? locals.reduce((s, id) => s + (game.content.stats.has(AXES.familiarity) ? game.axis(id, speakerId, AXES.familiarity) : 10), 0) / locals.length
    : 10;

  const rawSway = Math.round(4 + charisma * 0.25 + standing * 0.12 + avgFam * 0.12);
  const delta = stance === 'support' ? rawSway : -rawSway;
  const supporters = stance === 'support' ? [...new Set([...motion.supporters, speakerId])] : motion.supporters;
  const updated: CouncilMotion = {
    ...motion,
    speechBonus: Math.max(-45, Math.min(45, motion.speechBonus + delta)),
    supporters,
  };
  saveJustice(game, { ...cur, motions: { ...cur.motions, [motionId]: updated } });
  if (game.content.stats.has('skill.charisma')) game.addStats(speakerId, { 'skill.charisma': 0.8 });
  game.narrate(
    `Your speech ${stance === 'support' ? 'backing' : 'opposing'} "${motion.label}" swayed the room (${delta >= 0 ? '+' : ''}${delta} support).`,
    'good',
  );
  return { ok: true, motion: updated, sway: delta };
}

/** Deterministically tally votes on an open Council Motion and enact the law if passed. */
export function resolveCouncilMotion(game: Game, motionId: Id): JusticeOpResult & { motion?: CouncilMotion } {
  const cur = justiceOf(game.world);
  const motion = cur.motions[motionId];
  if (!motion || motion.status !== 'open') return { ok: false, reason: 'Motion is already resolved or missing.' };

  const area = areaOf(game, motion.areaId);
  const law = councilLawsFor(game, game.world.characters[motion.proposerId]?.age).find((l) => l.id === motion.lawId);
  const choice = law?.choices.find((c) => c.id === motion.choiceId);
  if (!area || !law || !choice) return { ok: false, reason: 'Invalid motion definition.' };

  const was = lawIn(game, area, law);
  const voters = livingIn(game, area);
  let votesFor = 0;
  let votesAgainst = 0;
  for (const vId of voters) {
    if (vId === motion.proposerId) {
      votesFor++;
      continue;
    }
    const base = choice.liked - was.liked;
    const facLean = groupsWith(game, vId).reduce((s, g) => s + ((choice.minds?.[g.kind] ?? 0) - (was.minds?.[g.kind] ?? 0)), 0);
    const score = base * 2 + facLean + motion.speechBonus * 0.45 + ((stableHash(`${game.world.seed}|${motionId}|${vId}`) % 7) - 3);
    if (score >= 0) votesFor++;
    else votesAgainst++;
  }
  if (votesFor === 0 && votesAgainst === 0) {
    if (motion.speechBonus >= 0) votesFor = 1;
    else votesAgainst = 1;
  }

  const passed = votesFor > votesAgainst;
  const resolved: CouncilMotion = { ...motion, status: passed ? 'passed' : 'rejected', votesFor, votesAgainst };
  saveJustice(game, { ...cur, motions: { ...cur.motions, [motionId]: resolved } });

  const day = dayOf(game.world.time);
  if (passed) {
    game.emit('government.law', { area: area.id, law: law.id, choice: choice.id, day });
    syncCivicStreets(game);
  }

  const outcome = passed
    ? `Council passed "${motion.label}" (${votesFor}–${votesAgainst}).`
    : `Council rejected "${motion.label}" (${votesFor}–${votesAgainst}).`;
  const entry: LoreEntry = {
    id: `council:${motionId}`,
    title: passed ? `Law Enacted: ${motion.label}` : `Motion Defeated: ${motion.label}`,
    category: 'Civic',
    body: `${outcome} ${passed ? `In ${area.name}, ${choice.says}.` : `Existing policy remains in force.`}`,
    t: game.world.time,
  };
  game.emit('lore.add', { entry });
  addFact(
    game,
    { id: `council-fact:${motionId}`, about: [motion.proposerId], text: outcome, kind: 'event', juicy: 4 },
    livingIn(game, area).filter((id) => !game.world.characters[id]?.isPlayer),
  );
  game.narrate(outcome, passed ? 'good' : 'info');
  return { ok: true, motion: resolved };
}

/** File a citation, smuggling report, or civic dispute onto the area court docket. */
export function fileCourtCase(game: Game, areaId: Id, defendantId: Id, kind: CourtCaseKind, summary: string, fine: number): CourtCase {
  const cur = justiceOf(game.world);
  const day = dayOf(game.world.time);
  const id = `case:${areaId}:${kind}:${defendantId}:${day}:${Object.keys(cur.cases).length}`;
  const entry: CourtCase = {
    id,
    areaId,
    defendantId,
    kind,
    summary,
    fine: Math.max(0, Math.round(fine)),
    filedDay: day,
    hearingDay: day + 1,
    status: 'open',
    witnessCount: Math.max(0, stableHash(id) % 3),
  };
  saveJustice(game, { ...cur, cases: { ...cur.cases, [id]: entry } });
  return entry;
}

/** Pay an open court fine cleanly into the local government purse. */
export function payCourtFine(game: Game, caseId: Id, payerId: Id): JusticeOpResult {
  const cur = justiceOf(game.world);
  const c = cur.cases[caseId];
  if (!c || c.status !== 'open') return { ok: false, reason: 'Court case is not open.' };
  if (game.stat(payerId, MONEY) < c.fine) return { ok: false, reason: `Need ${money(c.fine)} to pay this fine.` };
  if (c.fine > 0) {
    pay(game, payerId, -c.fine, { with: courtThemeForArea(game, c.areaId).courtName, category: 'fines', note: c.summary });
    const area = areaOf(game, c.areaId);
    const gov = area ? governmentOf(game, area) : undefined;
    if (gov) fillPurse(game, gov, c.fine);
  }
  saveJustice(game, { ...cur, cases: { ...cur.cases, [caseId]: { ...c, status: 'paid' } } });
  game.narrate(`Fine settled (${money(c.fine)}) for "${c.summary}".`, 'info');
  return { ok: true };
}

/** Contest a charge or serve as witness/advocate at a tribunal hearing (deterministic). */
export function contestCourtCase(
  game: Game,
  caseId: Id,
  actorId: Id,
  role: 'defendant' | 'advocate' | 'witness' = 'defendant',
): JusticeOpResult & { won: boolean } {
  const cur = justiceOf(game.world);
  const c = cur.cases[caseId];
  if (!c || c.status !== 'open') return { ok: false, reason: 'Court case is not open.', won: false };

  const area = areaOf(game, c.areaId);
  const theme = courtThemeForArea(game, c.areaId);
  const charisma = game.content.stats.has('skill.charisma') ? game.stat(actorId, 'skill.charisma') : 15;
  const orderLaw = area ? lawsOf(game).find((l) => l.id === 'order') : undefined;
  const orderPenalty = area && orderLaw && lawIn(game, area, orderLaw).id === 'strict' ? 12 : 0;
  const roleBonus = role === 'witness' ? 10 : role === 'advocate' ? 8 : 0;
  const roll = (stableHash(`${game.world.seed}|${caseId}|${actorId}|${role}`) % 30) + charisma * 0.55 + roleBonus + c.witnessCount * 4 - orderPenalty;
  const won = roll >= 22;

  saveJustice(game, { ...cur, cases: { ...cur.cases, [caseId]: { ...c, status: won ? 'contested-won' : 'contested-lost' } } });
  if (!won && role === 'defendant' && c.fine > 0 && game.stat(actorId, MONEY) >= c.fine) {
    pay(game, actorId, -c.fine, { with: theme.courtName, category: 'fines', note: `Ruling: ${c.summary}` });
  }
  const verdict = `${theme.courtName} ${won ? 'acquitted' : 'upheld'} the case: "${c.summary}".`;
  game.emit('lore.add', {
    entry: { id: `verdict:${caseId}`, title: won ? 'Court Acquittal' : 'Court Ruling', category: 'Civic', body: verdict, t: game.world.time },
  });
  if (area) {
    addFact(
      game,
      { id: `ruling:${caseId}`, about: [actorId, c.defendantId], text: verdict, kind: 'event', juicy: 3 },
      livingIn(game, area).filter((id) => !game.world.characters[id]?.isPlayer),
    );
  }
  game.narrate(verdict, won ? 'good' : 'warn');
  return { ok: true, won };
}

/** Somebody has been heard about something they were held for: it goes into the same book as everything else. */
export function recordRuling(game: Game, it: { who: Id; what: string; verdict: 'cleared' | 'less' | 'same'; place: Id }): void {
  const areaId = primaryJusticeAreaAt(game, it.place);
  if (!areaId || !game.world.characters[it.who]) return;
  const cur = justiceOf(game.world);
  const day = dayOf(game.world.time);
  const id = `case:${areaId}:heard:${it.who}:${game.world.time}`;
  const won = it.verdict === 'cleared';
  const entry: CourtCase = {
    id,
    areaId,
    defendantId: it.who,
    kind: 'infraction',
    summary: it.what,
    fine: 0,
    filedDay: day,
    hearingDay: day,
    status: won ? 'contested-won' : 'contested-lost',
    witnessCount: 0,
  };
  saveJustice(game, { ...cur, cases: { ...cur.cases, [id]: entry } });
  const { courtName } = courtThemeForArea(game, areaId);
  const { name } = game.world.characters[it.who]!;
  const text = `${courtName} heard ${name} about ${it.what}, and ${{ cleared: 'let them go', less: 'let them off with less', same: 'changed nothing' }[it.verdict]}.`;
  game.emit('lore.add', {
    entry: { id: `verdict:${id}`, title: won ? 'Court Acquittal' : 'Court Ruling', category: 'Civic', body: text, t: game.world.time },
  });
  const area = areaOf(game, areaId);
  if (!area) return;
  addFact(
    game,
    { id: `ruling:${id}`, about: [it.who], text, kind: 'event', juicy: 3 },
    livingIn(game, area).filter((c) => !game.world.characters[c]?.isPlayer),
  );
}

/** Claim or complete a lawful peacekeeping / patrol-assist / contraband-sweep contract. */
export function claimBountyContract(game: Game, bountyId: Id, _actorId: Id): JusticeOpResult {
  const cur = justiceOf(game.world);
  const b = cur.bounties[bountyId];
  if (!b || b.status !== 'open') return { ok: false, reason: 'Contract is no longer available.' };
  saveJustice(game, { ...cur, bounties: { ...cur.bounties, [bountyId]: { ...b, status: 'claimed' } } });
  game.narrate(`Accepted civic contract: ${b.title} (${money(b.reward)} reward).`, 'info');
  return { ok: true };
}

export function completeBountyContract(game: Game, bountyId: Id, actorId: Id): JusticeOpResult {
  const cur = justiceOf(game.world);
  const b = cur.bounties[bountyId];
  if (!b || b.status === 'completed') return { ok: false, reason: 'Contract is already completed.' };
  saveJustice(game, { ...cur, bounties: { ...cur.bounties, [bountyId]: { ...b, status: 'completed' } } });
  pay(game, actorId, b.reward, { with: courtThemeForArea(game, b.areaId).courtName, category: 'wages', note: b.title });
  game.narrate(`Completed "${b.title}" and collected ${money(b.reward)}.`, 'good');
  return { ok: true };
}

/** Daily deterministic civic justice update: smuggling risk, docket filings, bounties & expired motions. */
export function stepCivicJustice(game: Game): boolean {
  const day = dayOf(game.world.time);
  const cur = justiceOf(game.world);
  if (day <= cur.lastDay) return false;

  const motions = { ...cur.motions };
  const cases = { ...cur.cases };
  const bounties = { ...cur.bounties };
  const smugglingRisk: Record<Id, number> = {};
  const treaties = Object.values(diplomacyOf(game.world));

  for (const area of areasOf(game)) {
    if (area.silent) continue;
    const tradeLaw = lawsOf(game).find((l) => l.id === 'trade');
    const curfewLaw = lawsOf(game).find((l) => l.id === 'curfew');
    const tradeId = tradeLaw ? lawIn(game, area, tradeLaw).id : 'open';
    const curfewId = curfewLaw ? lawIn(game, area, curfewLaw).id : 'none';
    const hostileTreaty = treaties.some((t) => (t.a === area.id || t.b === area.id) && (t.status === 'tariff' || t.status === 'embargo'));
    const risk = (tradeId === 'protectionist' ? 50 : tradeId === 'moderate' ? 22 : 8) + (curfewId === 'night' ? 25 : 0) + (hostileTreaty ? 20 : 0);
    smugglingRisk[area.id] = Math.min(100, risk);

    // Ensure at least one open civic bounty exists per governed area
    const hasOpenBounty = Object.values(bounties).some((b) => b.areaId === area.id && b.status !== 'completed');
    if (!hasOpenBounty) {
      const theme = courtThemeForArea(game, area.id);
      const bid = `bounty:${area.id}:${day}`;
      bounties[bid] = {
        id: bid,
        areaId: area.id,
        title: risk >= 55 ? `${theme.officialTitle} Contraband Sweep` : `${theme.officialTitle} Peacekeeping Round`,
        kind: risk >= 55 ? 'contraband-sweep' : 'peacekeeping',
        reward: risk >= 55 ? 65 : 40,
        expiresDay: day + 4,
        status: 'open',
      };
    }

    // Spawn occasional contraband/dispute docket item when smuggling risk is elevated
    const openCount = Object.values(cases).filter((c) => c.areaId === area.id && c.status === 'open').length;
    if (openCount === 0 && (risk >= 45 || stableHash(`${game.world.seed}|docket|${area.id}|${day}`) % 3 === 0)) {
      const locals = livingIn(game, area).filter((id) => !game.world.characters[id]?.isPlayer);
      const def = locals[stableHash(`${game.world.seed}|def|${day}`) % Math.max(1, locals.length)];
      if (def) {
        const cid = `case:${area.id}:${day}:auto`;
        cases[cid] = {
          id: cid,
          areaId: area.id,
          defendantId: def,
          kind: risk >= 45 ? 'smuggling' : 'dispute',
          summary: risk >= 45 ? 'Unstamped freight & tariff evasion rumor' : 'Minor market stall boundary dispute',
          fine: risk >= 45 ? 45 : 20,
          filedDay: day,
          hearingDay: day + 1,
          status: 'open',
          witnessCount: 1,
        };
      }
    }
  }

  // Expire open motions from previous days cleanly
  for (const m of Object.values(motions)) {
    if (m.status === 'open' && day > m.day) {
      motions[m.id] = { ...m, status: m.speechBonus >= 0 ? 'passed' : 'rejected', votesFor: m.speechBonus >= 0 ? 3 : 1, votesAgainst: 2 };
    }
  }

  saveJustice(game, { motions, cases, bounties, smugglingRisk, lastDay: day });
  return true;
}

/** Convenient lookup for the primary area at a given place id. */
export function primaryJusticeAreaAt(game: Game, placeId: Id): Id | null {
  return areasAt(game, placeId).find((a) => !a.silent)?.id ?? null;
}
