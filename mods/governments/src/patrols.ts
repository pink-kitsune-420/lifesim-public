// Persistent patrol guard Character NPCs per governed area, era-matched faction uniforms,
// and warn-first curfew / arms / brawl encounters. Uses seeded local Rng — NEVER game.rng.
import { hm, minuteOfDay, Rng, type Character, type Game, type Id, type Json, type ModApi, type RoutineBlock, type World } from '@lifesim/engine';
import { brawlOf, chargeOf, isDead, layCharge } from '@lifesim/mod-combat';
import { MONEY } from '@lifesim/mod-core-life';
import { groupsWith } from '@lifesim/mod-factions';
import { AXES } from '@lifesim/mod-social';
import { areasAt, areasOf, governmentOf, lawAt, lawIn, lawsOf, type AreaDef } from './areas';
import { inferCivicEraStyle, marketPriceFactor, marketPriceLabel, TREATY_LABEL, treatiesForArea, type CivicEraStyle } from './diplomacy';
import { fileCourtCase } from './justice';

export const PATROL_WARNINGS = 'patrolWarnings';

export interface PatrolMeta {
  areaId: Id;
  slot: 1 | 2;
  role: string;
  eraStyle: CivicEraStyle;
  factionId?: Id;
  uniformMain: string;
  uniformTrim: string;
}

export interface PatrolWarning {
  guardId: Id;
  areaId: Id;
  reason: 'curfew' | 'arms';
  at: number;
}

interface EraGuardStyle {
  role: string;
  looks: readonly string[];
  uniformMain: string;
  uniformTrim: string;
}

const ERA_STYLES: Readonly<Record<CivicEraStyle, EraGuardStyle>> = {
  medieval: {
    role: 'Town Watch',
    looks: ['a town watchman in a tabard with a billhook and lantern', 'a watch corporal wearing a battered kettle helm and cape'],
    uniformMain: '#475569',
    uniformTrim: '#d97706',
  },
  industrial: {
    role: 'Constable',
    looks: ['a brass-buttoned constable carrying a bullseye lantern', 'a street constable in a peaked helmet and heavy wool coat'],
    uniformMain: '#1e3a5f',
    uniformTrim: '#eab308',
  },
  arcane: {
    role: 'Arcane Warden',
    looks: ['an arcane warden bearing a glowing ward-staff and sigil cloak', 'a sanctum warden in silver-trimmed azure robes'],
    uniformMain: '#312e81',
    uniformTrim: '#67e8f9',
  },
  scifi: {
    role: 'Station Security',
    looks: ['a station security officer in matte composite armor and visor', 'a sector security trooper carrying a stun baton and comm pad'],
    uniformMain: '#1f2937',
    uniformTrim: '#38bdf8',
  },
  modern: {
    role: 'Patrol Officer',
    looks: ['a patrol officer in a navy uniform and high-vis belt', 'a beat officer keeping an easy eye on the street'],
    uniformMain: '#1e3a8a',
    uniformTrim: '#f8fafc',
  },
};

const FIRST_NAMES = ['Alden', 'Bram', 'Cora', 'Dina', 'Ewan', 'Faye', 'Gideon', 'Hester', 'Ivo', 'Juno', 'Kellan', 'Mina', 'Nolan', 'Tessa'];
const LAST_NAMES = ['Barker', 'Corwin', 'Darrow', 'Falk', 'Graves', 'Halstead', 'Keller', 'Mercer', 'Osborne', 'Pryce', 'Redding', 'Sloan'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

function seedFrom(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const isPatrolGuard = (c: Character | undefined): boolean => !!(c?.flags?.patrolGuard as PatrolMeta | undefined);

export function patrolMetaOf(c: Character | undefined): PatrolMeta | null {
  return (c?.flags?.patrolGuard as unknown as PatrolMeta | undefined) ?? null;
}

export function patrolGuardsInArea(world: World, areaId: Id): Character[] {
  return Object.values(world.characters)
    .filter((c) => patrolMetaOf(c)?.areaId === areaId && !isDead(c))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function patrolGuardsAt(world: World, placeId: Id): Character[] {
  return Object.values(world.characters)
    .filter((c) => c.location === placeId && isPatrolGuard(c) && !isDead(c))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const patrolWarningsOf = (world: World): Record<Id, PatrolWarning> =>
  (world.flags[PATROL_WARNINGS] as unknown as Record<Id, PatrolWarning> | undefined) ?? {};

function areaPlaces(game: Game, area: AreaDef) {
  const ds = new Set(area.districts ?? []);
  return Object.values(game.world.places)
    .filter((p) => ds.has(p.district) && p.public && !p.hidden)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Ensure 1 persistent guard per governed area (`2` when `order === 'strict'`). NEVER uses `game.rng`. */
export function ensurePatrolGuards(game: Game): void {
  if (game.world.flags.worldKit === 'ruined') return;
  const orderLaw = lawsOf(game).find((l) => l.id === 'order');
  for (const area of areasOf(game)) {
    if (area.silent || !area.districts?.length) continue;
    const f = governmentOf(game, area);
    if (!f && !area.ruler) continue;
    const places = areaPlaces(game, area);
    if (!places.length) continue;

    const orderChoice = orderLaw ? lawIn(game, area, orderLaw).id : 'fair';
    const targetCount = orderChoice === 'strict' ? 2 : 1;
    const eraStyle = inferCivicEraStyle(game.world, area.districts[0]);
    const style = ERA_STYLES[eraStyle];
    const uniformMain = f?.colors?.main ?? style.uniformMain;
    const uniformTrim = f?.colors?.trim ?? style.uniformTrim;

    for (let slot = 1 as 1 | 2; slot <= targetCount; slot = (slot + 1) as 1 | 2) {
      const id = `patrol.${area.id}.${slot}`;
      if (game.world.characters[id]) continue;
      const rng = Rng.fromSeed(seedFrom(id));
      const first = FIRST_NAMES[rng.int(0, FIRST_NAMES.length - 1)]!;
      const last = LAST_NAMES[rng.int(0, LAST_NAMES.length - 1)]!;
      const pronouns = rng.next() < 0.5 ? 'she' : 'he';
      const beatA = places[(slot - 1) % places.length]!;
      const beatB = places[slot % places.length]!;
      const homeId = (f?.seat && game.world.places[f.seat] ? f.seat : beatA.id) as Id;

      // Split overnight 23:00–05:00 patrol into two safe same-day windows so routineAt never wraps midnight.
      const routine: RoutineBlock[] = [
        { days: ALL_DAYS, from: hm(0), to: hm(5), at: beatA.id, doing: 'walking the night watch' },
        { days: ALL_DAYS, from: hm(5), to: hm(8), at: homeId, doing: 'filing the watch ledger' },
        { days: ALL_DAYS, from: hm(8), to: hm(15), at: beatA.id, doing: 'patrolling the district' },
        { days: ALL_DAYS, from: hm(15), to: hm(22), at: beatB.id, doing: 'keeping an eye on the square' },
        { days: ALL_DAYS, from: hm(22), to: hm(23), at: beatA.id, doing: 'checking lamps and doors before curfew' },
        { days: ALL_DAYS, from: hm(23), to: hm(23, 55), at: beatA.id, doing: 'walking the night watch' },
      ];

      const meta: PatrolMeta = {
        areaId: area.id,
        slot,
        role: style.role,
        eraStyle,
        ...(f ? { factionId: f.id } : {}),
        uniformMain,
        uniformTrim,
      };

      const character: Character = {
        id,
        name: `${first} ${last}`,
        descriptor: style.looks[slot - 1] ?? style.looks[0]!,
        pronouns,
        age: 26 + rng.int(0, 22),
        lod: 'abstract',
        location: beatA.id,
        homeId,
        stats: { [MONEY]: 420 },
        inventory: {},
        conditions: {},
        traits: ['duty'],
        routine,
        flags: {
          patrolGuard: meta as unknown as Json,
          job: style.role,
          facts: [`${pronouns} serves as ${style.role.toLowerCase()} for ${area.name}`],
        },
      };
      game.emit('character.add', { character });
    }
  }
}

function guardRoleLabel(guard: Character | undefined, fallback = 'Patrol Officer'): string {
  return patrolMetaOf(guard)?.role ?? fallback;
}

function friendlyWith(game: Game, guard: Character, playerId: Id): boolean {
  return game.axis(guard.id, playerId, AXES.familiarity) >= 40 && game.axis(guard.id, playerId, AXES.affection) >= 25;
}

function armedInPublic(game: Game, playerId: Id): boolean {
  const c = game.world.characters[playerId];
  if (!c) return false;
  const worn = (c.flags.worn as Record<string, string> | undefined) ?? {};
  const weapon = c.flags.weapon as string | undefined;
  if (weapon) return true;
  return Object.values(worn).some((id) => game.content.items.get(id)?.tags.includes('weapon'));
}

/** Warn-first curfew, banned-arms, and brawl patrol encounter check. */
export function checkPatrolEncounter(game: Game, playerId: Id): void {
  const me = game.world.characters[playerId];
  if (!me || isDead(me)) return;
  const place = game.world.places[me.location];
  if (!place || !place.public || place.id === me.homeId) return;
  if (groupsWith(game, playerId).some((f) => f.kind === 'watch')) return;

  const area = areasAt(game, place.id).find((a) => !a.silent);
  if (!area) return;
  const guards = patrolGuardsAt(game.world, place.id);
  const guard = guards[0] ?? patrolGuardsInArea(game.world, area.id)[0];
  const role = guardRoleLabel(guard, ERA_STYLES[inferCivicEraStyle(game.world, place.district)].role);
  const speaker = guard ? `${guard.name} (${role})` : role;

  // Brawl intervention narration
  const brawl = brawlOf(game.world);
  if (brawl && brawl.place === place.id) {
    game.narrate(`${speaker} blows a whistle and steps between the brawlers: "Break it up before I haul you both in!"`, 'warn');
  }

  const prevWarn = patrolWarningsOf(game.world)[playerId];
  const at = minuteOfDay(game.world.time);
  const curfewLaw = lawAt(game, place.id, 'curfew');
  const armsLaw = lawAt(game, place.id, 'arms');

  // 1. Curfew warning / grace / escalation
  if (curfewLaw?.value) {
    if (at === hm(22, 30)) {
      game.narrate('Half an hour to curfew.', 'warn');
      return;
    }
    const inCurfew = at < hm(5) || at >= hm(23);
    if (inCurfew && !chargeOf(game, playerId)) {
      if (guard && friendlyWith(game, guard, playerId)) {
        game.narrate(`${speaker} nods and lowers the lantern. "Head home safe, friend — I'll look the other way tonight."`, 'info');
        return;
      }
      if (prevWarn && prevWarn.reason === 'curfew' && prevWarn.areaId === area.id) {
        const elapsed = game.world.time - prevWarn.at;
        if (elapsed >= 30 && elapsed < 90) {
          fileCourtCase(game, area.id, playerId, 'curfew', 'Curfew violation citation', curfewLaw.value);
          layCharge(
            game,
            playerId,
            { what: 'being out after curfew', fine: curfewLaw.value, hours: 5 },
            `${speaker} sighs and writes the citation. "I gave you fair warning to get indoors."`,
          );
          return;
        }
        if (elapsed < 30) return;
      }
      game.emit('government.patrol-warn', {
        who: playerId,
        warning: { guardId: guard?.id ?? `watch.${area.id}`, areaId: area.id, reason: 'curfew', at: game.world.time },
      });
      game.narrate(
        `${speaker} holds up a light. "Curfew is on in ${area.name}. Get inside within half an hour and we'll leave it at a warning."`,
        'warn',
      );
      return;
    }
  }

  // 2. Banned arms warn-first check
  if (armsLaw?.id === 'banned' && armedInPublic(game, playerId) && !chargeOf(game, playerId)) {
    if (guard && friendlyWith(game, guard, playerId)) {
      game.narrate(`${speaker} glances at your gear. "Keep that tucked away, all right? Rules are strict here."`, 'info');
      return;
    }
    if (prevWarn && prevWarn.reason === 'arms' && prevWarn.areaId === area.id && game.world.time - prevWarn.at < 180) return;
    game.emit('government.patrol-warn', {
      who: playerId,
      warning: { guardId: guard?.id ?? `watch.${area.id}`, areaId: area.id, reason: 'arms', at: game.world.time },
    });
    game.narrate(`${speaker} raises a hand. "Public weapons are banned in ${area.name}. Stow it before there's a fine."`, 'warn');
  }
}

export function registerPatrols(api: ModApi): void {
  api.event<{ who: Id; warning: PatrolWarning | null }>({
    id: 'government.patrol-warn',
    reduce(world, d) {
      const prev = { ...patrolWarningsOf(world) };
      if (d.warning) prev[d.who] = structuredClone(d.warning);
      else delete prev[d.who];
      world.flags[PATROL_WARNINGS] = prev as unknown as Json;
    },
    describe: () => null,
  });

  api.action({
    id: 'governments.ask-patrol',
    label: 'Speak with patrol',
    category: 'Government',
    minutes: 10,
    visible: (ctx) => !!ctx.actor.isPlayer && patrolGuardsAt(ctx.game.world, ctx.place.id).length > 0,
    perform(ctx) {
      const g = ctx.game;
      const guard = patrolGuardsAt(g.world, ctx.place.id)[0]!;
      const area = areasAt(g, ctx.place.id).find((a) => !a.silent);
      const role = guardRoleLabel(guard);
      const curfew = lawAt(g, ctx.place.id, 'curfew');
      const arms = lawAt(g, ctx.place.id, 'arms');
      const factor = marketPriceFactor(g, ctx.place.id);
      const priceNote = marketPriceLabel(factor);
      const bits = [
        curfew?.value ? 'Curfew runs 11 PM to 5 AM.' : 'No curfew tonight.',
        arms?.id === 'banned' ? 'Weapons are banned in public.' : 'Keep the peace.',
        ...(priceNote ? [`Markets: ${priceNote}.`] : []),
      ];
      g.relate(guard.id, ctx.actor.id, { [AXES.familiarity]: 6, [AXES.affection]: 2 });
      g.narrate(`${guard.name} (${role}) tips their cap. "All quiet in ${area?.name ?? 'the district'}. ${bits.join(' ')}"`, 'info');
    },
  });

  api.action({
    id: 'governments.report-trouble',
    label: 'Report trouble to patrol',
    category: 'Government',
    minutes: 10,
    visible: (ctx) => !!ctx.actor.isPlayer && patrolGuardsAt(ctx.game.world, ctx.place.id).length > 0,
    perform(ctx) {
      const g = ctx.game;
      const guard = patrolGuardsAt(g.world, ctx.place.id)[0]!;
      const brawl = brawlOf(g.world);
      g.relate(guard.id, ctx.actor.id, { [AXES.familiarity]: 5, [AXES.affection]: 4 });
      if (brawl && brawl.place === ctx.place.id) {
        g.narrate(`${guard.name} hurries over to separate the fighters and thanks you for flagging it down.`, 'good');
      } else {
        g.narrate(`${guard.name} jots a note in the watch ledger. "Appreciated — I'll keep an extra eye on this corner."`, 'good');
      }
    },
  });

  api.action({
    id: 'governments.read-notices',
    label: 'Read town notices',
    category: 'Government',
    minutes: 5,
    visible: (ctx) => !!ctx.actor.isPlayer && areasAt(ctx.game, ctx.place.id).some((a) => !a.silent),
    perform(ctx) {
      const g = ctx.game;
      const area = areasAt(g, ctx.place.id).find((a) => !a.silent);
      if (!area) return;
      const lawSummary = lawsOf(g)
        .filter((l) => ['works', 'order', 'arms', 'curfew'].includes(l.id))
        .map((l) => `${l.label}: ${lawIn(g, area, l).label}`)
        .join(' · ');
      const treaties = treatiesForArea(g.world, area.id);
      const treatyNote = treaties.length ? treaties.map((t) => `${t.bName} (${TREATY_LABEL[t.status]})`).join(', ') : 'No active trade treaties';
      const factor = marketPriceFactor(g, ctx.place.id);
      const mkt = marketPriceLabel(factor) ?? 'Standard (100%)';
      g.narrate(`Notice board for ${area.name} — ${lawSummary}. Treaties: ${treatyNote}. Market: ${mkt}.`, 'info');
    },
  });
}
