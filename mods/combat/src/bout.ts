// A bout: two people, what they hold and wear, their breath and the touches so far. It is saved in the world, and every
// blow is an event, so each view, each player and a server all see the same fight. Views that show it live say when a
// stroke lands and how well it was guarded; this decides what comes of it.
import type { Game, Id, World } from '@lifesim/engine';
import { bodyConditioningPerks, medicalConfigOf } from '@lifesim/mod-core-life';
import { LENT_COAT, LENT_SHIELD, STROKES, WASTER, type Armour, type Stroke, type Weapon } from './arms';
import { covers, resolveBlow, type BlowOut, type Guard } from './blows';
import { armsLeft, legsLeft, wound } from './wounds';

export const SKILL = 'skill.blades';
/** What stands in the yard when nobody else does. */
export const STRAW = 'straw-man';

export interface Fighter {
  weapon: Id;
  shield: Id | null;
  worn: Id[];
  /** 0 to 100: spent on strokes and on stopping them, and back again with a moment's rest. */
  breath: number;
  touches: number;
}
export type Side = 'you' | 'them';
export interface Bout {
  who: Id;
  foe: Id;
  place: Id;
  /** Touches to win; 0 for as long as you like. */
  to: number;
  you: Fighter;
  them: Fighter;
  /** Strokes made by you, and how many of theirs you stopped. */
  strokes: number;
  stopped: number;
  since: number;
}

/** Someone who will cross swords with you. A setting lists them in the `sparring-partners` registry. */
export interface SparringPartner {
  /** Whose they are. */
  id: Id;
  /** 0 to 100. */
  skill: number;
  /** What they like to do: one stroke more than the others. */
  likes?: Stroke;
  /** Said when it begins, and after winning or losing. */
  says?: { start?: string; won?: string; lost?: string };
}

export const boutOf = (world: World): Bout | null => (world.flags.bout as unknown as Bout | null | undefined) ?? null;
export const other = (side: Side): Side => (side === 'you' ? 'them' : 'you');
export const partnerOf = (game: Game, id: Id): SparringPartner | undefined =>
  game.content.customRegistry<SparringPartner>('sparring-partners')?.get(id);
export const weaponOf = (game: Game, id: Id): Weapon | undefined => game.content.customRegistry<Weapon>('weapons')?.get(id);
export const armourOf = (game: Game, id: Id): Armour | undefined => game.content.customRegistry<Armour>('armour')?.get(id);
export const skillOf = (game: Game, who: Id): number =>
  who === STRAW ? 0 : (partnerOf(game, who)?.skill ?? (game.world.characters[who] && game.content.stats.has(SKILL) ? game.stat(who, SKILL) : 0));

/** What someone has put on, of what they own. */
export const armsOf = (game: Game, who: Id): Id[] => {
  const c = game.world.characters[who];
  return ((c?.flags.arms as Id[] | undefined) ?? []).filter((id) => (c!.inventory[id] ?? 0) > 0);
};

/** The gear for a friendly bout: a wooden sword and a shield are lent, and so is a coat for whoever has none. */
function kit(game: Game, who: Id): Fighter {
  const own = who === STRAW ? [] : armsOf(game, who);
  const worn = own.filter((id) => ['padding', 'mail', 'head'].includes(armourOf(game, id)?.layer ?? ''));
  if (who !== STRAW && !worn.some((id) => armourOf(game, id)?.layer === 'padding')) worn.unshift(LENT_COAT);
  return { weapon: WASTER, shield: who === STRAW ? null : LENT_SHIELD, worn, breath: 100, touches: 0 };
}

export function beginBout(game: Game, who: Id, foe: Id, to = foe === STRAW ? 0 : 5): Bout {
  const place = game.char(who).location;
  const bout: Bout = { who, foe, place, to, you: kit(game, who), them: kit(game, foe), strokes: 0, stopped: 0, since: game.world.time };
  game.emit('combat.bout', { bout });
  return bout;
}

const COST = 12;
/** Breath that comes back in a second of not swinging. */
export const BREATH_A_SECOND = 5;
/** Under this there is no strength left for a stroke. */
export const WINDED = 8;

export interface Blow extends BlowOut {
  by: Side;
  stroke: Stroke;
  guard: Guard;
  touch: boolean;
  /** Set when this one ended it. */
  winner?: Side;
}

/** One stroke by one of the two, and what the other does about it. `rested`: seconds since the last one. */
export function strike(game: Game, by: Side, stroke: Stroke, guard: Guard, timing: number, rested = 1): Blow | null {
  const bout = boutOf(game.world);
  if (!bout || !STROKES.includes(stroke)) return null;
  const to = other(by);
  const id = (s: Side) => (s === 'you' ? bout.who : bout.foe);
  const back = Math.max(0, Math.min(8, Number.isFinite(rested) ? rested : 0)) * BREATH_A_SECOND;
  const breath = { you: Math.min(100, bout.you.breath + back), them: Math.min(100, bout.them.breath + back) };
  const weapon = weaponOf(game, bout[by].weapon);
  if (!weapon || breath[by] < WINDED) return null;
  const alive = (s: Side) => id(s) !== STRAW;
  const arm = alive(by) ? armsLeft(game, id(by)) * bodyConditioningPerks(game, id(by)).upperOutputMult : 1;
  const out = resolveBlow({
    stroke,
    weapon,
    power: arm * (0.6 + 0.4 * (breath[by] / 100)),
    skill: skillOf(game, id(by)),
    spent: Math.max(0, 1 - breath[by] / 50),
    guard: alive(to) ? guard : 'none',
    timing: Math.max(0, Math.min(1, timing || 0)),
    guardSkill: skillOf(game, id(to)),
    legs: alive(to) ? legsLeft(game, id(to)) : 1,
    shield: bout[to].shield ? (armourOf(game, bout[to].shield!) ?? null) : null,
    worn: bout[to].worn.flatMap((a) => armourOf(game, a) ?? []),
    rolls: [game.rng.next(), game.rng.next(), game.rng.next()],
  });
  const touch = out.outcome === 'landed' || out.outcome === 'turned';
  breath[by] = Math.max(0, breath[by] - COST * weapon.heft - (out.opened ? 14 : 0));
  breath[to] = Math.max(0, breath[to] - (alive(to) ? out.shock : 0));
  const blow: Blow = { ...out, by, stroke, guard, touch };
  const round = (n: number) => Math.round(n * 10) / 10;
  game.emit('combat.blow', {
    by,
    touch,
    stopped: by === 'them' && !touch,
    breath: { you: round(breath.you), them: round(breath.them) },
  });
  if (out.severity && alive(to)) {
    const severity = Math.max(1, Math.min(3, Math.round(out.severity * (out.severity > 1 ? medicalConfigOf(game).injuryRiskMult : 1)))) as 1 | 2 | 3;
    // Padding and good manners: most touches in the yard leave nothing behind.
    if (!weapon.practice || game.rng.next() < 0.22) wound(game, id(to), out.kind, out.zone, severity, weapon.practice ? 'sparring' : 'a fight');
    else blow.severity = 0;
  }
  const now = boutOf(game.world)!;
  if (touch && now.to && now[by].touches >= now.to) blow.winner = by;
  return blow;
}

const pickBy = <T>(list: readonly (readonly [T, number])[], roll: number): T => {
  let left = roll * list.reduce((n, [, w]) => n + w, 0);
  for (const [it, w] of list) if ((left -= w) < 0) return it;
  return list[0]![0];
};

/** What a partner does next, seeing how you hold your shield: the better they are, the more they aim where it isn't. */
export function theirStroke(skill: number, likes: Stroke | undefined, yourGuard: Guard, roll: number): Stroke {
  return pickBy(
    STROKES.map((s) => [s, (s === likes ? 1.6 : 1) * (1 + (1 - covers(yourGuard, s)) * (skill / 100) * 2.5)] as const),
    roll,
  );
}

/** How a partner meets your stroke. */
export function theirGuard(skill: number, stroke: Stroke, rolls: readonly [number, number]): { guard: Guard; timing: number } {
  const right: Guard = stroke === 'low' ? 'shield-low' : 'shield-high';
  const wrong: Guard = stroke === 'low' ? 'shield-high' : 'shield-low';
  const sees = 0.3 + skill * 0.0055;
  return { guard: rolls[0] < sees ? right : rolls[0] < sees + 0.12 ? 'step' : wrong, timing: 0.2 + 0.7 * rolls[1] * (0.4 + skill / 160) };
}

/** Over: what it taught, what it cost, and the time it took. */
export function endBout(game: Game, how: 'won' | 'lost' | 'stopped'): void {
  const bout = boutOf(game.world);
  if (!bout) return;
  const { who, foe, strokes, stopped } = bout;
  game.emit('combat.bout', { bout: null });
  const work = strokes + stopped;
  if (!work && how === 'stopped') return;
  const mine = game.content.stats.has(SKILL) ? game.stat(who, SKILL) : 0;
  const theirs = skillOf(game, foe);
  // A straw man has only so much to teach, and so does anyone you have left behind.
  const teaches = foe === STRAW ? Math.max(0, 1 - mine / 25) : Math.max(0.15, Math.min(1.6, 1 + (theirs - mine) / 60));
  const learned = Math.min(3, work * 0.09) * teaches;
  if (learned && game.content.stats.has(SKILL)) game.addStats(who, { [SKILL]: Math.round(learned * 10) / 10 });
  game.addStats(who, {
    'need.energy': -Math.min(18, 3 + Math.round(work * 0.5)),
    'need.hygiene': -Math.min(12, 2 + Math.round(work * 0.3)),
    'need.fun': how === 'won' ? 12 : foe === STRAW ? 3 : 7,
    ...(foe === STRAW ? {} : { 'need.social': 8 }),
  });
  if (foe !== STRAW && game.world.characters[foe]) {
    for (const [a, b] of [[who, foe], [foe, who]] as const) game.relate(a, b, { 'rel.familiarity': 4, 'rel.affection': 1 }); // prettier-ignore
    if (how !== 'stopped') {
      const name = game.char(foe).name;
      game.remember(who, [foe], how === 'won' ? `Beat ${name} in the training yard.` : `Lost a bout to ${name} in the training yard.`, {
        kind: 'event',
        salience: how === 'won' ? 5 : 3,
      });
    }
  }
  game.advance(Math.max(5, Math.min(40, 5 + Math.round(work / 2))));
}
