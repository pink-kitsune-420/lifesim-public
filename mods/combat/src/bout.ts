// A bout: two people, what they hold and wear, their breath and the touches so far. It is saved in the world, and every
// blow is an event, so each view, each player and a server all see the same fight. Views that show it live say when a
// stroke lands and how well it was guarded; this decides what comes of it.
import type { Game, Id, World } from '@lifesim/engine';
import { bodyConditioningPerks, medicalConfigOf } from '@lifesim/mod-core-life';
import { LENT_COAT, LENT_SHIELD, STROKES, type Armour, type Harm, type Stroke, type Weapon } from './arms';
import { covers, resolveBlow, throughArmour, woundOf, type BlowOut, type Guard } from './blows';
import { die, isDead, knockOut } from './fallen';
import { limbAt, takeLimb, type Limb } from './limbs';
import { readyStyle, styleById, styleTrouble, SWORD_AND_SHIELD, type FightingStyle } from './styles';
import { deadly, limbsCanGo } from './violence';
import { armsLeft, bindAll, bloodOf, FAINT, legsLeft, setBlood, wound } from './wounds';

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
  /** How they fight. */
  style?: Id;
  /** 0 to 100: knocks to the head and pain add up, and wear off. At 100 they go down. */
  dazed?: number;
  /** Something that takes the harm before they do, until it is used up: a spell, most likely. */
  ward?: number;
}
export type Side = 'you' | 'them';
export interface Bout {
  who: Id;
  foe: Id;
  place: Id;
  /** Touches to win; 0 for as long as you like. */
  to: number;
  /** In earnest: their own steel, and it goes on until someone is down, gives up or gets away. */
  real?: boolean;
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
  /** The style they fight in; sword and shield if not given. */
  style?: Id;
}

/** Someone who means it. A setting lists them in the `foes` registry. */
export interface Foe extends SparringPartner {
  /** What they have on. */
  worn?: Id[];
  /** 0 to 100: how much they take before they give up. At 100 they never do. */
  nerve: number;
  /** What they ask for to leave you alone, and what they carry. */
  purse: number;
  /** Said when you walk up to them. */
  demand?: string;
}

/** Whatever else changes how someone fights for now: a curse, a drink, a blessing. */
export interface FightEffect {
  id: Id;
  of(game: Game, who: Id): Partial<Footing> | null;
}
/** Each is a share of what they usually have. */
export interface Footing {
  power: number;
  skill: number;
  legs: number;
  breath: number;
}
export function footingOf(game: Game, who: Id): Footing {
  const all: Footing = { power: 1, skill: 1, legs: 1, breath: 1 };
  if (who === STRAW) return all;
  for (const e of game.content.customRegistry<FightEffect>('fight-effects')?.all() ?? [])
    for (const [k, v] of Object.entries(e.of(game, who) ?? {}) as [keyof Footing, number][]) all[k] *= v;
  return all;
}

export const boutOf = (world: World): Bout | null => (world.flags.bout as unknown as Bout | null | undefined) ?? null;
export const other = (side: Side): Side => (side === 'you' ? 'them' : 'you');
export const foeOf = (game: Game, id: Id): Foe | undefined => game.content.customRegistry<Foe>('foes')?.get(id);
export const partnerOf = (game: Game, id: Id): SparringPartner | undefined =>
  game.content.customRegistry<SparringPartner>('sparring-partners')?.get(id) ?? foeOf(game, id);
export const weaponOf = (game: Game, id: Id): Weapon | undefined => game.content.customRegistry<Weapon>('weapons')?.get(id);
export const armourOf = (game: Game, id: Id): Armour | undefined => game.content.customRegistry<Armour>('armour')?.get(id);
export const skillOf = (game: Game, who: Id): number =>
  who === STRAW ? 0 : (partnerOf(game, who)?.skill ?? (game.world.characters[who] && game.content.stats.has(SKILL) ? game.stat(who, SKILL) : 0));

/** What someone has put on, of what they own. */
export const armsOf = (game: Game, who: Id): Id[] => {
  const c = game.world.characters[who];
  return ((c?.flags.arms as Id[] | undefined) ?? []).filter((id) => (c!.inventory[id] ?? 0) > 0);
};

const worn = (game: Game, who: Id) =>
  (foeOf(game, who)?.worn ?? armsOf(game, who)).filter((id) => ['padding', 'mail', 'head'].includes(armourOf(game, id)?.layer ?? ''));

/** What each brings. In a yard the weapon, the shield and a coat are lent; in earnest it is their own or nothing. */
function kit(game: Game, who: Id, real: boolean): Fighter {
  const fresh = { breath: 100, touches: 0, dazed: 0 };
  if (who === STRAW) return { ...fresh, style: SWORD_AND_SHIELD, weapon: styleById(game, SWORD_AND_SHIELD).practice, shield: null, worn: [] };
  const theirs = partnerOf(game, who)?.style;
  const wanted = theirs || partnerOf(game, who) ? styleById(game, theirs) : undefined;
  // Someone listed as a foe always has what their style needs.
  const own = real && foeOf(game, who) && wanted?.weapons.length;
  const { style, weapon } = own ? { style: wanted, weapon: wanted.weapons[0]! } : readyStyle(game, who, real, wanted);
  const on = worn(game, who);
  if (!real && !on.some((id) => armourOf(game, id)?.layer === 'padding')) on.unshift(LENT_COAT);
  const shield = style.shield && (!real || own || game.has(who, LENT_SHIELD) > 0) ? LENT_SHIELD : null;
  return { ...fresh, style: style.id, weapon, shield, worn: on };
}

export function beginBout(game: Game, who: Id, foe: Id, to = foe === STRAW ? 0 : 5, real = false): Bout {
  const place = game.char(who).location;
  const bout: Bout = {
    who,
    foe,
    place,
    to: real ? 0 : to,
    ...(real ? { real } : {}),
    you: kit(game, who, real),
    them: kit(game, foe, real),
    strokes: 0,
    stopped: 0,
    since: game.world.time,
  };
  game.emit('combat.bout', { bout });
  return bout;
}

export const boutStyle = (game: Game, bout: Bout, side: Side): FightingStyle => styleById(game, bout[side].style);
/** What a guard is made with: the shield, or the blade, staff or arms in its place. */
export const guardPiece = (game: Game, bout: Bout, side: Side): Armour | null => {
  if (bout[side].shield) return armourOf(game, bout[side].shield!) ?? null;
  const style = boutStyle(game, bout, side);
  // Sword and shield without the shield leaves a blade to parry with.
  return armourOf(game, style.shield ? 'parry-blade' : style.guard) ?? null;
};

const COST = 12;
/** Breath that comes back in a second of not swinging. */
export const BREATH_A_SECOND = 5;
/** Under this there is no strength left for a stroke. */
export const WINDED = 8;

/** How it ended for the one who lost. */
export type Ending = 'touches' | 'out' | 'dead' | 'yields';
export interface Blow extends BlowOut {
  by: Side;
  stroke: Stroke;
  guard: Guard;
  touch: boolean;
  /** Set when this one ended it. */
  winner?: Side;
  ending?: Ending;
  /** A hand or a foot it took. */
  limb?: Limb;
  /** What a ward swallowed of it. */
  warded?: number;
}

/** What wears off a daze in a second. */
export const CLEARS_A_SECOND = 1.1;
const idOf = (bout: Bout, side: Side) => (side === 'you' ? bout.who : bout.foe);
const round1 = (n: number) => Math.round(n * 10) / 10;
const restedFor = (rested: number) => Math.max(0, Math.min(8, Number.isFinite(rested) ? rested : 0));

/** One stroke by one of the two, and what the other does about it. `rested`: seconds since the last one. */
export function strike(game: Game, by: Side, stroke: Stroke, guard: Guard, timing: number, rested = 1): Blow | null {
  const bout = boutOf(game.world);
  if (!bout || !STROKES.includes(stroke)) return null;
  const to = other(by);
  const id = (s: Side) => idOf(bout, s);
  const alive = (s: Side) => id(s) !== STRAW;
  const seconds = restedFor(rested);
  const [mine, theirs] = [footingOf(game, id(by)), footingOf(game, id(to))];
  const back = (s: Side) => Math.min(100, bout[s].breath + seconds * BREATH_A_SECOND * (s === by ? mine : theirs).breath);
  const breath = { you: back('you'), them: back('them') };
  const dazed = (s: Side) => Math.max(0, (bout[s].dazed ?? 0) - seconds * CLEARS_A_SECOND);
  const weapon = weaponOf(game, bout[by].weapon);
  if (!weapon || breath[by] < WINDED) return null;
  const arm = alive(by) ? armsLeft(game, id(by)) * bodyConditioningPerks(game, id(by)).upperOutputMult * mine.power : 1;
  const out = resolveBlow({
    stroke,
    weapon,
    power: arm * (0.6 + 0.4 * (breath[by] / 100)),
    skill: skillOf(game, id(by)) * mine.skill,
    // Seeing double costs as much as being out of breath.
    spent: Math.max(0, 1 - breath[by] / 50, dazed(by) / 130),
    guard: alive(to) ? guard : 'none',
    timing: Math.max(0, Math.min(1, timing || 0)),
    guardSkill: skillOf(game, id(to)) * theirs.skill,
    legs: alive(to) ? legsLeft(game, id(to)) * theirs.legs : 1,
    shield: guardPiece(game, bout, to),
    worn: bout[to].worn.flatMap((a) => armourOf(game, a) ?? []),
    rolls: [game.rng.next(), game.rng.next(), game.rng.next()],
  });
  const touch = out.outcome === 'landed' || out.outcome === 'turned';
  breath[by] = Math.max(0, breath[by] - COST * weapon.heft - (out.opened ? 14 : 0));
  const blow: Blow = { ...out, by, stroke, guard, touch };
  const ward = bout[to].ward ?? 0;
  if (ward && out.through) {
    blow.warded = Math.min(ward, out.through);
    blow.through = round1(out.through - blow.warded);
    const left = woundOf({ cut: 0, pierce: 0, blunt: 0, [out.kind]: blow.through }, weapon.practice);
    blow.severity = left.severity;
    blow.shock = Math.round(out.shock * (blow.through / out.through));
  }
  breath[to] = Math.max(0, breath[to] - (alive(to) ? blow.shock : 0));
  const daze = alive(to) ? dazeOf(blow) * (weapon.practice ? 0.5 : 1) : 0;
  game.emit('combat.blow', {
    by,
    touch,
    stopped: by === 'them' && !touch,
    breath: { you: round1(breath.you), them: round1(breath.them) },
    dazed: { [by]: round1(dazed(by)), [to]: round1(Math.min(100, dazed(to) + daze)) } as Record<Side, number>,
    ...(blow.warded ? { ward: { side: to, left: round1(ward - blow.warded) } } : {}),
  });
  if (blow.severity && alive(to)) {
    // Padding and good manners: most touches in the yard leave nothing behind.
    if (!weapon.practice || game.rng.next() < 0.22) hurt(game, bout, to, blow, !weapon.practice);
    else blow.severity = 0;
  }
  settle(game, blow);
  return blow;
}

/** How much a blow rattles someone: the head most of all, and pain anywhere. */
const dazeOf = (b: Pick<BlowOut, 'zone' | 'through' | 'severity' | 'kind'>) =>
  (b.zone === 'head' ? b.through * (b.kind === 'blunt' ? 1.5 : 0.7) : b.through * (b.kind === 'blunt' ? 0.42 : 0.16)) + [0, 0, 7, 18][b.severity]!;

/** What a wound does there and then. */
function hurt(game: Game, bout: Bout, to: Side, blow: Blow, sharp: boolean): void {
  const who = idOf(bout, to);
  const severity = Math.max(1, Math.min(3, Math.round(blow.severity * (blow.severity > 1 ? medicalConfigOf(game).injuryRiskMult : 1)))) as 1 | 2 | 3;
  wound(game, who, blow.kind, blow.zone, severity, bout.real ? 'a fight' : 'sparring');
  if (!sharp || blow.kind === 'blunt') return;
  let lost = [0, 0.5, 4, 11][severity]!;
  if (severity === 3 && blow.kind === 'cut' && blow.through >= LIMB_AT && limbsCanGo(game)) {
    const limb = limbAt(game, who, blow.zone, game.rng.next());
    if (limb) {
      takeLimb(game, who, limb);
      blow.limb = limb;
      lost += 14;
    }
  }
  setBlood(game, who, Math.max(5, bloodOf(game, who) - lost));
}
/** The cut it takes to go right through. */
const LIMB_AT = 58;

/** Harm that comes from something other than a weapon: a spell. Armour and wards still count; guards are up to the caller. */
export function harm(game: Game, to: Side, what: Harm, zone = 'chest', shock = 0): Blow | null {
  const bout = boutOf(game.world);
  if (!bout) return null;
  const who = idOf(bout, to);
  const worn = bout[to].worn.flatMap((a) => armourOf(game, a) ?? []);
  const sum = (h: Harm) => h.cut + h.pierce + h.blunt;
  let left = throughArmour(what, zone, worn);
  const ward = bout[to].ward ?? 0;
  const warded = Math.min(ward, sum(left));
  if (warded) {
    const k = 1 - warded / sum(left);
    left = { cut: left.cut * k, pierce: left.pierce * k, blunt: left.blunt * k };
  }
  const got = woundOf(left, !bout.real);
  const blow: Blow = {
    ...got,
    outcome: got.severity ? 'landed' : 'turned',
    zone,
    shock: Math.round(shock * (sum(what) ? 1 - warded / Math.max(1, sum(what)) : 1)),
    opened: false,
    by: other(to),
    stroke: 'thrust',
    guard: 'none',
    touch: sum(what) > 0,
    ...(warded ? { warded: round1(warded) } : {}),
  };
  const straw = who === STRAW;
  game.emit('combat.blow', {
    by: blow.by,
    touch: blow.touch,
    stopped: false,
    breath: { ...both(bout, 'breath'), [to]: round1(Math.max(0, bout[to].breath - (straw ? 0 : blow.shock))) } as Record<Side, number>,
    dazed: { ...both(bout, 'dazed'), [to]: straw ? 0 : round1(Math.min(100, (bout[to].dazed ?? 0) + dazeOf(blow))) } as Record<Side, number>,
    ...(warded ? { ward: { side: to, left: round1(ward - warded) } } : {}),
  });
  if (blow.severity && !straw) hurt(game, bout, to, blow, !!bout.real);
  settle(game, blow);
  return blow;
}
const both = (bout: Bout, key: 'breath' | 'dazed') => ({ you: bout.you[key] ?? 0, them: bout.them[key] ?? 0 });

/** Change something about one of the two in the middle of it. */
export function changeFighter(game: Game, side: Side, by: { breath?: number; dazed?: number; ward?: number }): void {
  const bout = boutOf(game.world);
  if (!bout) return;
  const f = bout[side];
  const clamp = (n: number) => round1(Math.max(0, Math.min(100, n)));
  game.emit('combat.fighter', {
    side,
    breath: clamp(f.breath + (by.breath ?? 0)),
    dazed: clamp((f.dazed ?? 0) + (by.dazed ?? 0)),
    // A new ward takes the place of what is left of the old one.
    ward: Math.max(0, by.ward ?? f.ward ?? 0),
  });
}

/** Take up another way of fighting in the middle of it. It costs a little breath to change hands. */
export function switchStyle(game: Game, id: Id): string | null {
  const bout = boutOf(game.world);
  if (!bout) return 'There is no fight.';
  const wanted = styleById(game, id);
  const trouble = styleTrouble(game, bout.who, wanted, !!bout.real);
  if (trouble) return trouble;
  const { style, weapon } = readyStyle(game, bout.who, !!bout.real, wanted);
  const shield = style.shield && (!bout.real || game.has(bout.who, LENT_SHIELD) > 0) ? LENT_SHIELD : null;
  game.setFlag(bout.who, 'fightingStyle', style.id);
  game.emit('combat.bout', { bout: { ...bout, you: { ...bout.you, style: style.id, weapon, shield, breath: Math.max(0, bout.you.breath - 8) } } });
  return null;
}

/** Whether that was the end of it, and what becomes of whoever lost. */
function settle(game: Game, blow: Blow): void {
  const now = boutOf(game.world);
  if (!now) return;
  const to = other(blow.by);
  const who = idOf(now, to);
  if (!now.real) {
    if (blow.touch && now.to && now[blow.by].touches >= now.to) Object.assign(blow, { winner: blow.by, ending: 'touches' });
    return;
  }
  if (who === STRAW) return;
  const end = (ending: Ending) => Object.assign(blow, { winner: blow.by, ending });
  const blood = bloodOf(game, who);
  // A thrust through the ribs or a cut to the head, with nothing to stop it.
  const mortal = blow.severity === 3 && blow.kind !== 'blunt' && ['chest', 'head', 'abs'].includes(blow.zone);
  if (deadly(game) && (mortal || blood < FAINT - 12)) return void end('dead');
  if ((now[to].dazed ?? 0) >= 100 || blood < FAINT + 8 || (mortal && !deadly(game))) return void end('out');
  const foe = to === 'them' ? foeOf(game, who) : undefined;
  if (!foe || foe.nerve >= 100) return;
  // How bad it looks from where they stand.
  const bad =
    (100 - blood) * 0.9 + (now[to].dazed ?? 0) * 0.35 + (1 - armsLeft(game, who)) * 60 + (1 - legsLeft(game, who)) * 45 + (blow.limb ? 60 : 0);
  if (bad > foe.nerve) end('yields');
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
export function endBout(game: Game, how: 'won' | 'lost' | 'stopped', ending?: Ending): void {
  const bout = boutOf(game.world);
  if (!bout) return;
  const { who, foe, strokes, stopped, real } = bout;
  game.emit('combat.bout', { bout: null });
  const loser = how === 'won' ? foe : who;
  if (how !== 'stopped' && ending === 'dead') die(game, loser, 'wounds taken in a fight');
  if (how !== 'stopped' && ending === 'out') {
    bindAll(game, loser);
    if (loser === foe) knockOut(game, foe, 45, 'a blow in a fight');
  }
  if (isDead(game.world.characters[who])) return;
  const work = strokes + stopped;
  if (!work && how === 'stopped') return;
  const mine = game.content.stats.has(SKILL) ? game.stat(who, SKILL) : 0;
  const theirs = skillOf(game, foe);
  // A straw man has only so much to teach, and so does anyone you have left behind.
  const teaches = (real ? 1.5 : 1) * (foe === STRAW ? Math.max(0, 1 - mine / 25) : Math.max(0.15, Math.min(1.6, 1 + (theirs - mine) / 60)));
  const learned = Math.min(3, work * 0.09) * teaches;
  if (learned && game.content.stats.has(SKILL)) game.addStats(who, { [SKILL]: Math.round(learned * 10) / 10 });
  game.addStats(who, {
    'need.energy': -Math.min(18, 3 + Math.round(work * 0.5)),
    'need.hygiene': -Math.min(12, 2 + Math.round(work * 0.3)),
    'need.fun': real ? (how === 'won' ? 4 : -14) : how === 'won' ? 12 : foe === STRAW ? 3 : 7,
    ...(foe === STRAW || real ? {} : { 'need.social': 8 }),
  });
  if (foe !== STRAW && !real && game.world.characters[foe]) {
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
