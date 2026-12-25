// Shooting in a fight. A shot leaves the string (`loose`) and is decided when it arrives (`arrive`), so there is time to
// raise a shield or be somewhere else. Views that show it live keep that time; menus do both at once.
import type { Game, Id } from '@lifesim/engine';
import { environmentOf } from '@lifesim/mod-core-life';
import { STROKES, type Stroke } from './arms';
import type { Guard } from './blows';
import {
  ARMS_LENGTH,
  armourOf,
  boutOf,
  boutStyle,
  changeFighter,
  deliver,
  drawSidearm,
  footingOf,
  idOf,
  launcherOf,
  onlookers,
  other,
  partnerOf,
  restedNow,
  round1,
  skillOf,
  STRAW,
  strike,
  theirStroke,
  weaponOf,
  WINDED,
  type Blow,
  type Bout,
  type Ending,
  type Side,
} from './bout';
import { sendOff } from './quarrels';
import { ammunitionOf, chanceOf, heatAfter, resolveShot, settled, SURVIVES, TOO_CLOSE, type Launcher } from './ranged';
import { armsLeft, legsLeft } from './wounds';

/** One on its way. */
export interface Shot {
  by: Side;
  aim: Stroke;
  /** 0 to 1: how far it was drawn. */
  draw: number;
  ammo: Id;
  /** 0 to 1: how steady the hand was. */
  steady: number;
  /** The weapon it left, which may be put away before it lands. */
  weapon: Id;
}

/** 0 to 1: how much there is to see by. */
export const lightFor = (game: Game, who: Id): number => Math.min(1, 0.4 + environmentOf(game, who).levels.brightness * 0.0125);

function steadiness(game: Game, bout: Bout, side: Side, breath: number, dazed: number): number {
  const who = idOf(bout, side);
  if (who === STRAW) return 1;
  return Math.max(
    0,
    Math.min(1, (0.45 + 0.55 * (breath / 100)) * (1 - dazed / 160) * (0.4 + 0.6 * armsLeft(game, who)) * footingOf(game, who).power),
  );
}
const archery = (game: Game, bout: Bout, side: Side) =>
  skillOf(game, idOf(bout, side), boutStyle(game, bout, side).skill) * (idOf(bout, side) === STRAW ? 1 : footingOf(game, idOf(bout, side)).skill);

export interface Situation {
  /** Metres. */
  gap: number;
  /** 0 to 1: how fast the one shot at is moving. */
  moving?: number;
  /** 0 to 1: how much of them is behind something. */
  cover?: number;
  /** Where they stand, for what is left lying there. */
  at?: { x: number; z: number; room: Id | null };
}

/** The chance of a shot landing if nothing is done about it, for showing beside the aim. `rested`: seconds since the last one. */
export function shotChance(game: Game, side: Side, aim: Stroke, s: Situation, draw = 1, rested = 1): number {
  const bout = boutOf(game.world);
  const launcher = bout && launcherOf(game, bout, side);
  if (!bout || !launcher) return 0;
  return chanceOf({
    launcher,
    aim,
    gap: s.gap,
    draw,
    skill: archery(game, bout, side),
    steady: steadiness(game, bout, side, bout[side].breath, bout[side].dazed ?? 0) * settled(launcher, rested),
    light: lightFor(game, bout.who),
    moving: s.moving ?? 0,
    cover: s.cover ?? bout[other(side)].cover ?? 0,
  });
}

/** Bending a bow takes breath; pulling a trigger doesn't. */
const spentFor = (launcher: Launcher, breath: number) => launcher.tires > 0 && breath < WINDED;

/** Why someone can't shoot right now, or null. */
export function shotTrouble(game: Game, side: Side, gap?: number): string | null {
  const bout = boutOf(game.world);
  const launcher = bout && launcherOf(game, bout, side);
  if (!bout || !launcher) return 'Nothing to shoot with.';
  if (bout[side].ammo === 0) return 'Nothing left to shoot.';
  if ((gap ?? bout.gap ?? 0) < TOO_CLOSE) return 'Too close to shoot.';
  if (!bout[side].loaded)
    return launcher.heats
      ? 'Too hot. It has to cool.'
      : launcher.holds
        ? 'Empty. It has to be loaded.'
        : launcher.spans
          ? 'It has to be spanned first.'
          : 'Nothing on the string.';
  if (spentFor(launcher, bout[side].breath)) return 'No breath left to draw.';
  return null;
}

/** Let one go. Null when they can't. `rested`: seconds since the last blow of either's. `still`: since this one last shot. */
export function loose(game: Game, by: Side, aim: Stroke, draw = 1, rested = 1, still = rested): Shot | null {
  const bout = boutOf(game.world);
  const launcher = bout && launcherOf(game, bout, by);
  if (!bout || !launcher || !STROKES.includes(aim) || !bout[by].loaded || bout[by].ammo === 0) return null;
  const { breath, dazed } = restedNow(game, bout, rested);
  if (spentFor(launcher, breath[by])) return null;
  const steady = steadiness(game, bout, by, breath[by], dazed[by]) * settled(launcher, still);
  const { ammo } = bout[by];
  const mag = launcher.holds ? Math.max(0, (bout[by].mag ?? launcher.holds) - 1) : undefined;
  const heat = launcher.heats ? Math.round(Math.min(1, heatAfter(launcher, bout[by].heat ?? 0, still) + launcher.heats) * 1000) / 1000 : undefined;
  const who = idOf(bout, by);
  // The first one is the one that empties the street.
  const ran = launcher.loud && bout.real && !bout.heard ? onlookers(game, bout.place, bout.who, bout.foe) : null;
  if (ammo !== undefined && who === bout.who) game.give(who, launcher.ammo, -1);
  game.emit('combat.loose', {
    by,
    // Bending a bow is the work; a crossbow has already had it.
    breath: { ...breath, [by]: round1(Math.max(0, breath[by] - (launcher.spans ? 1 : launcher.tires))) } as Record<Side, number>,
    dazed: { you: round1(dazed.you), them: round1(dazed.them) },
    // The next arrow is on the string before anyone could do anything about it. A crossbow has to be spanned.
    loaded: heat !== undefined ? heat < 1 : mag === undefined ? !launcher.spans : mag > 0,
    ...(heat === undefined ? {} : { heat }),
    ...(mag === undefined ? {} : { mag }),
    ...(ammo === undefined ? {} : { ammo: ammo - 1 }),
    ...(ran ? { heard: ran.map((c) => c.id) } : {}),
  });
  if (ran?.length) {
    for (const c of ran) sendOff(game, c.id, 90);
    game.narrate(ran.length === 1 ? 'Somebody screams, and runs.' : 'Somebody screams. Then everyone is running.', 'warn');
  }
  return { by, aim, draw: Math.max(0, Math.min(1, draw)), ammo: launcher.ammo, steady, weapon: bout[by].weapon };
}

/** It gets there, and this is what comes of it. */
export function arrive(game: Game, shot: Shot, guard: Guard, timing: number, s: Situation): Blow | null {
  const bout = boutOf(game.world);
  const weapon = weaponOf(game, shot.weapon);
  if (!bout || !weapon?.shoots) return null;
  const to = other(shot.by);
  const [who, alive] = [idOf(bout, to), idOf(bout, to) !== STRAW];
  const piece = bout[to].shield ? armourOf(game, bout[to].shield!) : undefined;
  const out = resolveShot({
    launcher: weapon.shoots,
    aim: shot.aim,
    gap: s.gap,
    draw: shot.draw,
    skill: archery(game, bout, shot.by),
    steady: shot.steady,
    light: lightFor(game, bout.who),
    moving: alive ? (s.moving ?? 0) : 0,
    cover: s.cover ?? bout[to].cover ?? 0,
    practice: weapon.practice,
    guard: alive ? guard : 'none',
    timing: Math.max(0, Math.min(1, timing || 0)),
    legs: alive ? legsLeft(game, who) * footingOf(game, who).legs : 1,
    shield: piece ?? null,
    worn: bout[to].worn.flatMap((a) => armourOf(game, a) ?? []),
    rolls: [game.rng.next(), game.rng.next(), game.rng.next(), game.rng.next()],
  });
  const good = !!bout.real && !weapon.practice && !ammunitionOf(game, shot.ammo)?.once && game.rng.next() < SURVIVES[out.outcome];
  const { breath, dazed } = restedNow(game, bout, 0);
  return deliver(game, bout, out, {
    by: shot.by,
    stroke: shot.aim,
    guard,
    weapon,
    breath,
    dazed,
    shot: { gap: round1(s.gap), ...(good ? { spent: shot.ammo } : {}), ...(s.at ? { at: s.at } : {}) },
  });
}

/** Get the next one ready. Spanning a crossbow is hard work. */
export function makeReady(game: Game, side: Side): boolean {
  const bout = boutOf(game.world);
  const launcher = bout && launcherOf(game, bout, side);
  if (!bout || !launcher || bout[side].ammo === 0) return false;
  if (launcher.heats) {
    if (bout[side].loaded && !bout[side].heat) return false;
    changeFighter(game, side, { loaded: true, heat: 0 });
    return true;
  }
  const full = launcher.holds && Math.min(launcher.holds, bout[side].ammo ?? launcher.holds);
  if (full ? bout[side].mag === full : bout[side].loaded) return false;
  changeFighter(game, side, { breath: launcher.spans ? -launcher.tires : 0, loaded: true, ...(full ? { mag: full } : {}) });
  return true;
}

/** So many seconds without a shot. One that has stopped altogether has to be seen to instead. */
function coolDown(game: Game, side: Side, seconds: number): void {
  const bout = boutOf(game.world);
  const launcher = bout && launcherOf(game, bout, side);
  if (launcher?.heats && bout![side].loaded && bout![side].heat) changeFighter(game, side, { heat: heatAfter(launcher, bout![side].heat!, seconds) });
}

/** How far apart they are now. Nothing changes when neither of them shoots and they are within reach. */
export function setGap(game: Game, gap: number): void {
  const bout = boutOf(game.world);
  if (!bout || bout.gap === undefined) return;
  const shoots = launcherOf(game, bout, 'you') || launcherOf(game, bout, 'them');
  game.emit('combat.gap', { gap: !shoots && gap <= ARMS_LENGTH ? null : round1(Math.max(1.2, Math.min(60, gap))) });
}

/** What someone under fire does: up with the shield, or out of the way. */
export function theirCover(skill: number, shield: boolean, aim: Stroke, rolls: readonly [number, number]): { guard: Guard; timing: number } {
  const sees = rolls[0] < 0.4 + skill * 0.005;
  const timing = 0.25 + 0.7 * rolls[1];
  if (!sees) return { guard: shield ? 'shield-high' : 'none', timing: 0.2 };
  return shield ? { guard: aim === 'low' ? 'shield-low' : 'shield-high', timing } : { guard: 'step', timing };
}

/** Where someone who shoots aims: mostly at the middle. */
export const theirAim = (skill: number, roll: number): Stroke =>
  roll < 0.72 - skill * 0.002 ? 'thrust' : roll < 0.86 ? 'low' : roll < 0.93 ? 'side' : 'high';

// ---- A turn at a time

/** Metres somebody covers in a turn, and how long one lasts for someone with something quick to shoot. */
const RUN = 6;
const TURN = 1.25;
const volley = (l: Launcher) => (l.between ? Math.max(1, Math.min(2, Math.floor(TURN / l.between))) : 1);
export const FIELD_MOVES: Record<string, string> = {
  load: 'Make ready',
  close: 'Close in',
  away: 'Get some distance',
  cover: 'Get behind something',
};

/** Why a move can't be made from here, or null. Only asked while there is distance between them. */
export function moveTrouble(game: Game, move: string): string | null {
  const bout = boutOf(game.world);
  if (!bout) return 'There is no fight.';
  const gap = bout.gap ?? 0;
  const launcher = launcherOf(game, bout, 'you');
  if ((STROKES as readonly string[]).includes(move)) {
    if (launcher && gap >= TOO_CLOSE) return shotTrouble(game, 'you');
    return gap > ARMS_LENGTH ? 'Too far away.' : null;
  }
  if (move === 'load') {
    if (!launcher?.spans && !launcher?.holds && !launcher?.heats) return 'Nothing to make ready.';
    if (bout.you.ammo === 0) return 'Nothing left to shoot.';
    if (launcher.heats) return bout.you.loaded && (bout.you.heat ?? 0) < 0.1 ? 'It is cool.' : null;
    if (launcher.holds) return bout.you.mag === Math.min(launcher.holds, bout.you.ammo ?? launcher.holds) ? 'It is full.' : null;
    return bout.you.loaded ? 'It is ready.' : null;
  }
  if (move === 'close') return gap <= ARMS_LENGTH ? 'You are close enough.' : null;
  if (move === 'cover') return (bout.you.cover ?? 0) > 0 ? 'You are behind something.' : gap <= ARMS_LENGTH ? 'Not with them this close.' : null;
  return null;
}

/** One turn with distance between them: yours, then theirs. */
export function fieldTurn(game: Game, move: string, tell: (b: Blow) => string, name: string): { said: string[]; winner?: Side; ending?: Ending } {
  const said: string[] = [];
  const now = () => boutOf(game.world)!;
  const bout = now();
  const alive = bout.foe !== STRAW;
  const over = (b: Blow | null) => (b?.winner || b?.ending ? { said, winner: b.winner, ending: b.ending } : null);
  const [you, foe] = [idOf(bout, 'you'), idOf(bout, 'them')];
  const stroke = (STROKES as readonly string[]).includes(move) ? (move as Stroke) : null;
  const trouble = move.startsWith('trick:') || move === 'guard' || move === 'breathe' ? null : moveTrouble(game, move);
  if (trouble) return { said: [trouble] };
  const foeSkill = alive ? skillOf(game, foe) : 0;
  const theyShoot = !!launcherOf(game, bout, 'them');
  const legs = (who: Id) => legsLeft(game, who);

  // Yours.
  let moving = 0;
  if (stroke) {
    const gap = now().gap ?? 0;
    const launcher = gap >= TOO_CLOSE ? launcherOf(game, bout, 'you') : undefined;
    // Something quick gets more than one off before anyone else has done anything.
    for (let i = 0; i < (launcher ? volley(launcher) : 1) && (!i || now().you.loaded); i++) {
      const g = alive ? theirCover(foeSkill, !!bout.them.shield, stroke, [game.rng.next(), game.rng.next()]) : { guard: 'none' as const, timing: 0 };
      const shot = launcher ? loose(game, 'you', stroke, 1, i ? launcher.between : 1) : null;
      const b = shot
        ? // Someone running at you is an easier mark than someone running across.
          arrive(game, shot, g.guard, g.timing, { gap, moving: alive && !theyShoot ? 0.4 : 0.15 })
        : strike(game, 'you', stroke, g.guard, g.timing, 1);
      said.push(b ? tell(b) : 'You have no breath left for it.');
      const end = over(b);
      if (end) return end;
    }
  } else if (move === 'load') {
    makeReady(game, 'you');
    said.push(`You ${launcherOf(game, bout, 'you')?.loads?.you ?? 'set your foot to it, haul the string back and lay a bolt in the groove'}.`);
  } else if (move === 'close' || move === 'away') {
    const far = RUN * legs(you);
    moving = move === 'away' ? 0.8 : 0.5;
    if (now().you.cover) changeFighter(game, 'you', { cover: 0 });
    setGap(game, move === 'close' ? Math.max(1.6, now().gap! - far) : now().gap! + far * 0.85);
    said.push(move === 'close' ? 'You go for them, head down.' : 'You put some ground between you.');
  } else if (move === 'cover') {
    changeFighter(game, 'you', { cover: 0.65 });
    said.push('You get something solid between the two of you.');
  }
  if (!stroke) coolDown(game, 'you', 3);
  if (!alive) return { said };

  // Theirs.
  const gap = now().gap ?? 1.5;
  const rested = stroke ? 1 : move === 'breathe' ? 5 : 3;
  const reads = game.rng.next() < (move === 'guard' ? 0.72 : 0.3) + skillOf(game, you) * 0.004;
  if (theyShoot && (gap < 2.4 || now().them.ammo === 0)) {
    const drawn = drawSidearm(game);
    said.push(
      `${name} drops what ${game.vars(foe).they} ${game.vars(foe).is} shooting with${drawn && drawn.look !== 'none' ? ` and comes up with a ${drawn.label.toLowerCase()}` : ''}.`,
    );
    return { said };
  }
  if (theyShoot) {
    if (!now().them.loaded) {
      makeReady(game, 'them');
      said.push(`${name} ${launcherOf(game, now(), 'them')?.loads?.them ?? 'bends to span the crossbow'}.`);
      return { said };
    }
    const guard: Guard = move === 'breathe' || move === 'away' || !now().you.shield ? 'step' : 'shield-high';
    const launcher = launcherOf(game, now(), 'them')!;
    for (let i = 0; i < volley(launcher) && (!i || now().them.loaded); i++) {
      const shot = loose(game, 'them', theirAim(foeSkill, game.rng.next()), 1, i ? launcher.between : rested);
      const b = shot && arrive(game, shot, guard, reads ? 0.85 : 0.3, { gap, moving });
      said.push(b ? tell(b) : `${name} is getting ${game.vars(foe).their} breath back.`);
      const end = over(b);
      if (end) return end;
    }
    return { said };
  }
  if (gap > ARMS_LENGTH) {
    const left = Math.max(1.6, gap - RUN * legs(foe));
    setGap(game, left);
    said.push(left <= ARMS_LENGTH ? `${name} is on you.` : `${name} comes on, ${Math.round(left)} metres away.`);
    return { said };
  }
  const guard: Guard = move === 'breathe' || move === 'away' ? 'step' : reads ? 'shield-high' : 'shield-low';
  const b = strike(
    game,
    'them',
    theirStroke(foeSkill, partnerOf(game, foe)?.likes, 'none', game.rng.next()),
    guard,
    move === 'guard' ? 0.8 : 0.4,
    rested,
  );
  said.push(b ? tell(b) : `${name} is getting ${game.vars(foe).their} breath back.`);
  return over(b) ?? { said };
}
