// Arms and armour: sword and shield, what armour is worth, and what wounds do to you. Setting-free: a place tagged
// `training` has straw men and wooden swords, and a setting lists who spars in the `sparring-partners` registry.
import { money, SLOTS, type ActionCtx, type ActionVariant, type Game, type Id, type ModDefinition, type Panel } from '@lifesim/engine';
import { MONEY, registerActionCategory, type AirLimit, type Claim, type LiquidDef } from '@lifesim/mod-core-life';
import { ARMOUR, ARMOUR_LOOKS, ARMS_ITEMS, WEAPONS, type Armour, type ArmourLook, type Stroke, type Weapon } from './arms';
import {
  armourOf,
  armsOf,
  beginBout,
  boutOf,
  endBout,
  partnerOf,
  SKILL,
  skillOf,
  boutStyle,
  type BlowEffect,
  foeOf,
  type FoeKind,
  onlookers,
  STRAW,
  strike,
  theirGuard,
  theirStroke,
  weaponOf,
  type Blow,
  type Bout,
  type Ending,
  type FightEffect,
  type Foe,
  type Side,
  type SparringPartner,
} from './bout';
import { afterQuarrel, chargeOf, layCharge, mayBeCaught, walkedOut, type Custody, type Fought, type Justice, type Keeper } from './aftermath';
import { brawlOf, endBrawl, stepBrawl, stepBrawls, type Brawl } from './brawls';
import { standoffOf, stepGrudges, stepStandoff, type Standoff } from './quarrels';
import { registerTense } from './tense';
import { registerTricks, theirTrick, tricksFor, useTrick } from './tricks';
import type { Guard } from './blows';
import { fallenOf, isDead, isLost, stepFallen } from './fallen';
import { AMMUNITION, ammunitionOf, LAUNCHERS, RANGED_ITEMS, type Ammunition } from './ranged';
import { FIELD_MOVES, fieldTurn, moveTrouble } from './shots';
import { LIMB_NAMES, missing } from './limbs';
import { ARCHERY, chosenStyle, FISTS, PARRIES, styles, STYLES, stylesFor, styleTrouble, type FightingStyle } from './styles';
import { bloodShown, registerViolence, violenceOf } from './violence';
import { armsLeft, bind, bindAll, bleeding, bloodOf, legsLeft, registerWounds, stepBlood } from './wounds';

export * from './aftermath';
export * from './arms';
export * from './blows';
export * from './bout';
export * from './brawls';
export * from './fallen';
export * from './limbs';
export * from './quarrels';
export * from './ranged';
export * from './shots';
export * from './styles';
export * from './tense';
export * from './tricks';
export * from './violence';
export { armsLeft, bind, bindAll, bleeding, bloodLoss, bloodOf, isOpen, legsLeft, mend, setBlood, stepBlood, wound, woundId } from './wounds';

/** Practising where there is no straw: a figure printed on paper. */
const onPaper = (game: Game) => !game.world.places[game.player.location]?.tags.includes('training');
export const foeName = (game: Game, foe: Id) =>
  foe === STRAW ? (onPaper(game) ? 'the target' : 'the straw man') : (foeOf(game, foe)?.called ?? game.world.characters[foe]?.name ?? 'your partner');

const ZONES: Record<string, string> = {
  head: 'head',
  shoulders: 'shoulder',
  chest: 'ribs',
  abs: 'side',
  biceps: 'arm',
  forearms: 'forearm',
  quads: 'thigh',
  calves: 'shin',
};

const VERBS = { cut: 'cut', pierce: 'stab', blunt: 'hit', burn: 'burn' } as const;

/** One blow in a few words. */
export function tell(game: Game, b: Blow, foe: Id): string {
  const name = foeName(game, foe);
  const Name = name[0]!.toUpperCase() + name.slice(1);
  const zone = ZONES[b.zone] ?? b.zone;
  const real = !!boutOf(game.world)?.real;
  if (b.warded && !b.through)
    return b.by === 'you' ? `It breaks on something in the air in front of ${name}.` : 'The ward takes it. You feel nothing at all.';
  if (b.limb)
    return b.by === 'you'
      ? `It goes right through. ${Name} has lost a ${LIMB_NAMES[b.limb].split(' ')[1]}.`
      : `It goes right through. You have lost your ${LIMB_NAMES[b.limb]}.`;
  if (b.shot) return tellShot(game, b, name, Name, zone, real);
  const verb = weaponOf(game, boutOf(game.world)?.[b.by].weapon ?? '')?.verbs?.[b.stroke] ?? VERBS[b.kind];
  if (b.by === 'you') {
    if (foe === STRAW) return b.outcome === 'missed' ? 'You miss. It is not moving.' : `Straw flies from its ${zone}.`;
    if (b.outcome === 'missed') return `${Name} is not there any more.`;
    if (b.outcome === 'blocked')
      return b.opened
        ? `${Name} catches it square and throws you open.`
        : boutOf(game.world)?.them.shield
          ? `${Name} takes it on the shield.`
          : `${Name} turns it aside.`;
    if (real)
      return b.severity ? `You ${verb} ${name} ${b.severity > 1 ? 'badly ' : ''}in the ${zone}.` : `It lands on the ${zone}, and does no harm.`;
    return b.severity ? `You catch ${name} hard on the ${zone}.` : `A clean touch to the ${zone}.`;
  }
  if (b.outcome === 'missed') return b.guard === 'step' ? `You step back, and ${name} cuts air.` : `${Name} misses.`;
  if (b.outcome === 'blocked') return b.opened ? `You catch it square. ${Name} is wide open.` : 'You stop it.';
  if (real)
    return b.severity ? `${Name} ${verb}s you ${b.severity > 1 ? 'badly ' : ''}in the ${zone}.` : `It hits your ${zone}, and your armour holds.`;
  return b.severity ? `${Name} gets you on the ${zone}. That will bruise.` : `${Name} touches your ${zone}.`;
}

/** The same for one that was shot. */
function tellShot(game: Game, b: Blow, name: string, Name: string, zone: string, real: boolean): string {
  const it = ammunitionOf(game, b.shot!)?.label ?? 'shot';
  const The = `The ${it}`;
  const straw = name === foeName(game, STRAW);
  const { once } = ammunitionOf(game, b.shot!) ?? {};
  const burnt = b.kind === 'burn';
  if (b.by === 'you') {
    if (straw) {
      if (b.outcome === 'missed') return `${The} goes wide of ${name}.`;
      return onPaper(game) ? `${burnt ? 'A smoking hole' : 'A hole'} in its ${zone}.` : `Into its ${zone}, and straw flies.`;
    }
    if (b.outcome === 'missed') return b.guard === 'step' ? `${Name} is out of the way before it gets there.` : `${The} goes past ${name}.`;
    if (b.outcome === 'blocked') return once ? `${The} is stopped by ${name}’s shield.` : `${The} stands quivering in ${name}’s shield.`;
    if (!real) return `${The} thumps into ${name}’s ${zone}.`;
    return b.severity
      ? burnt
        ? `${The} burns ${name} ${b.severity > 1 ? 'badly ' : ''}across the ${zone}.`
        : `${The} takes ${name} ${b.severity > 1 ? 'deep ' : ''}in the ${zone}.`
      : `${The} hits ${name} in the ${zone}, and armour turns it.`;
  }
  if (b.outcome === 'missed') return b.guard === 'step' ? `You throw yourself aside and the ${it} hisses past.` : `${The} goes past you.`;
  if (b.outcome === 'blocked') return `${The} thuds into your shield.`;
  if (!real) return `${The} gets you in the ${zone}. That will bruise.`;
  if (burnt && b.severity) return `${The} burns you ${b.severity > 1 ? 'badly ' : ''}across the ${zone}.`;
  return b.severity ? `${The} hits you ${b.severity > 1 ? 'deep ' : ''}in the ${zone}.` : `${The} hits your ${zone}, and your armour holds.`;
}

/** Everyone here who would cross swords, and the straw man, who always will. */
export function partnersHere(game: Game, who: Id): { id: Id; label: string; reason: string | null }[] {
  const here = game.char(who).location;
  const place = game.world.places[here];
  if (!place?.tags.includes('training')) {
    // Somewhere that lends only one kind of thing: there is a target, and nobody faces anybody.
    const lent = styles(game).filter((s) => s.grounds && place?.tags.includes(s.grounds));
    const barred = lent.map((s) => s.barred?.(game) ?? null);
    return lent.length ? [{ id: STRAW, label: 'Practise on the target', reason: barred.every(Boolean) ? barred[0]! : null }] : [];
  }
  const people = game.presentAt(here, who).filter((c) => partnerOf(game, c.id) && !foeOf(game, c.id) && c.age >= 18);
  return [
    ...people.map((c) => ({
      id: c.id,
      label: `Spar with ${game.displayName(who, c.id)}`,
      reason: armsLeft(game, c.id) < 0.6 || legsLeft(game, c.id) < 0.6 ? 'Nursing a bruise too many.' : null,
    })),
    { id: STRAW, label: 'Practise on the straw man', reason: null },
  ];
}

/** Why someone is in no state to fight, or null. */
export function unfit(game: Game, who: Id): string | null {
  if (fallenOf(game.world.characters[who])) return 'You are in no state to stand.';
  if (game.stat(who, 'need.energy') < 15) return "You're too tired to lift a sword.";
  if (bleeding(game, who).length) return 'Bind that wound first.';
  if (bloodOf(game, who) < 60) return 'You have lost too much blood. Rest.';
  if (armsLeft(game, who) < 0.5) return "Your arm isn't up to it.";
  if (legsLeft(game, who) < 0.5) return "Your legs aren't up to it.";
  return null;
}

/** Start sparring, with a word from whoever it is with. */
export function startBout(game: Game, who: Id, foe: Id): Bout {
  const bout = beginBout(game, who, foe);
  const says = partnerOf(game, foe)?.says?.start;
  // Nobody crosses swords with a stranger: names come first.
  if (foe !== STRAW && !game.rel(who, foe).flags.knowsName) game.setRelFlag(who, foe, 'knowsName', true);
  game.narrate(
    foe === STRAW
      ? `You take a ${weaponOf(game, bout.you.weapon)?.label.toLowerCase() ?? 'wooden sword'} from the rack. ${cap(foeName(game, STRAW))} waits with great patience.`
      : `${weaponOf(game, bout.you.weapon)?.label ?? 'Weapons'} from the rack, first to ${bout.to}. ${says ?? `${foeName(game, foe)} nods.`}`,
    'info',
  );
  return bout;
}

/** Finish it and say how it went. */
export function finishBout(game: Game, winner: Side | null, ending?: Ending): void {
  const bout = boutOf(game.world);
  if (!bout) return;
  if (bout.real) return finishReal(game, bout, winner, ending ?? (winner ? 'out' : undefined));
  const name = foeName(game, bout.foe);
  const says = partnerOf(game, bout.foe)?.says;
  const score = `${bout.you.touches} to ${bout.them.touches}`;
  endBout(game, winner === 'you' ? 'won' : winner === 'them' ? 'lost' : 'stopped');
  if (winner === 'you') game.narrate(`${score}. You beat ${name}.${says?.lost ? ` ${says.lost}` : ''}`, 'good');
  else if (winner === 'them') game.narrate(`${score}. ${name} wins this one.${says?.won ? ` ${says.won}` : ''}`, 'info');
  else
    game.narrate(
      bout.foe === STRAW
        ? `You put the ${weaponOf(game, bout.you.weapon)?.label.toLowerCase() ?? 'sword'} back. ${cap(foeName(game, STRAW))} has learned nothing.`
        : `You leave it at ${score}.`,
      'info',
    );
}

// ---- In earnest

/** Those here who mean you harm, as long as fights may go that far. */
export function foesHere(game: Game, who: Id): Foe[] {
  if (violenceOf(game) === 'training') return [];
  const here = game.char(who).location;
  const lost = Object.values(game.world.characters).filter((c) => isLost(c) && c.location === here && c.id !== who && !fallenOf(c));
  return [...game.presentAt(here, who), ...lost].flatMap((c) => (c.age >= 18 && !leftAlone(game, who, c.id) && foeOf(game, c.id)) || []);
}
/** Paid off or beaten, they leave you be for a while. */
const leftAlone = (game: Game, who: Id, foe: Id) => game.world.time < Number(game.rel(foe, who).flags.leavesAloneUntil ?? 0);
const leaveAlone = (game: Game, who: Id, foe: Id, days: number) =>
  foeOf(game, foe)?.relentless || game.setRelFlag(foe, who, 'leavesAloneUntil', game.world.time + days * 1440);

/** Fight someone who means it, with whatever you have. */
export function startFight(game: Game, who: Id, foe: Id): Bout {
  const bout = beginBout(game, who, foe, 0, true);
  const mine = weaponOf(game, bout.you.weapon)?.label.toLowerCase() ?? 'bare hands';
  game.narrate(
    `${partnerOf(game, foe)?.says?.start ?? `${cap(foeName(game, foe))} comes at you.`} You have your ${mine.replace(/^bare /, '')}, and there is nobody to call it off.`,
    'warn',
  );
  return bout;
}

function finishReal(game: Game, bout: Bout, winner: Side | null, ending: Ending | undefined): void {
  const { who, foe } = bout;
  const saw = bout.quarrel ? [...new Set([...(bout.heard ?? []), ...onlookers(game, bout.place, who, foe).map((c) => c.id)])] : [];
  /** With someone who doesn't live by it, it isn't over when it is over. */
  const after = () => bout.quarrel && !isDead(game.char(who)) && afterQuarrel(game, bout, winner, ending, saw);
  const name = foeName(game, foe);
  const Name = cap(name);
  const def = foeOf(game, foe);
  if (ending === 'parted') {
    endBout(game, 'stopped');
    game.narrate(`Hands take hold of you from behind, and someone else has ${name}. It is over, whatever either of you says.`, 'warn');
    return void after();
  }
  if (!winner) {
    // Running is a last throw of the dice: good legs get you clear, and bad ones get you hit once more.
    const away = game.rng.next() < 0.35 + legsLeft(game, who) * 0.5;
    if (!away) {
      const b = strike(game, 'them', 'side', 'none', 0, 2);
      if (b?.winner) return finishReal(game, boutOf(game.world)!, b.winner, b.ending ?? 'out');
      game.narrate(`You turn to run and ${name} catches you once more${b?.severity ? ' as you go' : ', and misses'}.`, 'warn');
    } else
      game.narrate(
        def?.relentless
          ? `You run. ${Name} comes after you, and falls behind.`
          : `You run. Behind you ${name} shouts something, and does not follow.`,
        'info',
      );
    endBout(game, 'stopped');
    after();
    const home = game.char(who).homeId;
    leaveAlone(game, who, foe, 0.1);
    if (home && game.world.places[home]) game.emit('move', { who, to: home });
    return;
  }
  endBout(game, winner === 'you' ? 'won' : 'lost', ending);
  if (isDead(game.char(who))) return;
  if (winner === 'you') {
    const says = def?.says?.lost ? ` ${def.says.lost}` : '';
    if (ending === 'dead') game.narrate(`It is over. ${Name} is dead, and it is very quiet.`, 'bad');
    else if (ending === 'yields')
      game.narrate(
        bout.them.weapon === FISTS ? `${Name} puts up both hands. “Enough. Enough.”${says}` : `${Name} throws down their weapon.${says}`,
        bout.quarrel === 'you' ? 'warn' : 'good',
      );
    else if (bout.quarrel === 'you') game.narrate(`${Name} goes down and stays down. Nobody cheers.`, 'warn');
    else game.narrate(`${Name} goes down and stays down.`, 'good');
    if (def?.purse && game.content.stats.has(MONEY)) {
      game.addStats(who, { [MONEY]: def.purse });
      game.narrate(`There is a purse of ${money(def.purse)}, most of it other people’s.`, 'info');
    }
    if (def) leaveAlone(game, who, foe, 14);
    if (def && !bout.quarrel) game.emit('combat.bested', { who, foe, dead: ending === 'dead', place: bout.place });
    game.remember(who, [foe], ending === 'dead' ? `Killed ${name} in a fight.` : `Beat ${name} in a fight, in earnest.`, {
      kind: 'life',
      salience: ending === 'dead' ? 10 : 7,
    });
    return void after();
  }
  // You come round somewhere kinder, with less in your purse.
  // Someone you know doesn't go through your pockets, and neither does someone who only wants you.
  const taken =
    def && !def.relentless && game.content.stats.has(MONEY) ? Math.floor(Math.min(game.stat(who, MONEY) * 0.4, Math.max(40, def.purse * 3))) : 0;
  if (taken > 0) game.addStats(who, { [MONEY]: -taken });
  bindAll(game, who);
  // Not beside someone who would only start again, though.
  const unsafe = (id: Id) => !!def?.relentless && (id === bout.place || id === game.char(foe).location);
  const care = Object.values(game.world.places).find((p) => p.tags.includes('clinic') && !p.hidden && !unsafe(p.id));
  const to = care?.id ?? game.char(who).homeId;
  if (to) game.emit('move', { who, to });
  game.advance(90);
  if (def) leaveAlone(game, who, foe, 3);
  game.narrate(
    `The next thing you know is ${care ? `a ceiling you have seen before: ${care.name}` : 'your own bed'}. Your head is splitting and someone has bound your wounds.${taken ? ` Your purse is lighter by ${money(taken)}.` : ''}`,
    'warn',
  );
  game.remember(who, [foe], `Was beaten senseless by ${name}.`, { kind: 'life', salience: 8 });
  after();
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const MOVES: Record<string, { label: string; stroke?: Stroke }> = {
  high: { label: 'Cut high', stroke: 'high' },
  side: { label: 'Cut to the side', stroke: 'side' },
  low: { label: 'Cut low', stroke: 'low' },
  thrust: { label: 'Thrust', stroke: 'thrust' },
  guard: { label: 'Keep your guard up' },
  breathe: { label: 'Step back and breathe' },
};

/** One exchange chosen from a menu: your stroke, then theirs. Views that show the fight live do each on its own instead. */
export function exchange(game: Game, move: string): void {
  const bout = boutOf(game.world);
  if (!bout) return;
  if (bout.gap !== undefined && !move.startsWith('trick:')) {
    const Name = cap(foeName(game, bout.foe));
    const t = fieldTurn(game, move, (b) => tell(game, b, bout.foe), Name);
    const now = boutOf(game.world);
    const away = now?.gap !== undefined && bout.foe !== STRAW && !t.winner ? ` (${Math.round(now.gap)} m)` : '';
    game.narrate(`${t.said.join(' ')}${now?.to ? ` (${now.you.touches}–${now.them.touches})` : ''}${away}`, 'scene');
    if (t.winner || t.ending === 'parted') finishBout(game, t.winner ?? null, t.ending);
    return;
  }
  const mine = MOVES[move]?.stroke;
  const said: string[] = [];
  const foeSkill = skillOf(game, bout.foe);
  let done: Side | undefined;
  let ending: Ending | undefined;
  if (mine) {
    const g = theirGuard(foeSkill, mine, [game.rng.next(), game.rng.next()]);
    const b = strike(game, 'you', mine, g.guard, g.timing, 1);
    said.push(b ? tell(game, b, bout.foe) : 'You have no breath left for a stroke.');
    done = b?.winner;
    ending = b?.ending;
  }
  if (move.startsWith('trick:')) {
    const t = useTrick(game, 'you', move.slice(6));
    said.push(t.said);
    done = t.winner;
    ending = t.ending;
  }
  const over = () => !!done || ending === 'parted';
  const theirs = !over() && bout.foe !== STRAW ? theirTrick(game, game.rng.next()) : null;
  if (theirs) {
    const t = useTrick(game, 'them', theirs.key);
    said.push(t.said);
    done = t.winner;
    ending = t.ending;
  } else if (!over() && bout.foe !== STRAW) {
    const skill = skillOf(game, bout.who);
    const like = partnerOf(game, bout.foe)?.likes;
    const stroke = theirStroke(foeSkill, like, mine ? 'none' : 'shield-high', game.rng.next());
    // Reading them takes skill, and is easier when that is all you are doing.
    const reads = game.rng.next() < (move === 'guard' ? 0.62 : 0.3) + skill * 0.004;
    const guard: Guard = move === 'breathe' ? 'step' : (stroke === 'low') === reads ? 'shield-low' : 'shield-high';
    const b = strike(game, 'them', stroke, guard, move === 'guard' ? 0.8 : 0.4, mine ? 1 : move === 'breathe' ? 5 : 3);
    said.push(b ? tell(game, b, bout.foe) : `${foeName(game, bout.foe)} is getting their breath back.`);
    done = b?.winner;
    ending = b?.ending;
  }
  const now = boutOf(game.world)!;
  game.narrate(`${said.join(' ')}${now.to ? ` (${now.you.touches}–${now.them.touches})` : ''}`, 'scene');
  if (done || ending === 'parted') finishBout(game, done ?? null, ending);
}

export const combat: ModDefinition = {
  id: 'combat',
  name: 'Arms and armour',
  version: '0.2.1',
  description:
    'Fighting, from wooden swords in the training yard to fights in earnest. Several ways to fight, armour that covers what it covers, breath that runs out, and wounds that slow you down until they heal. How far it goes is a world setting.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['combat', 'health'],
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('bout', 'standoff');
    const weapons = api.defineRegistry<Weapon>('weapons');
    const armour = api.defineRegistry<Armour>('armour');
    // A bill nobody pays ends up with whoever keeps the peace.
    api.registry<Claim>('claims').add({
      id: 'combat.keepers',
      press(game, who, it) {
        if (isDead(game.char(who)) || chargeOf(game, who)?.caught) return false;
        layCharge(
          game,
          who,
          { what: `not paying for ${it.what}`, fine: Math.round((it.owed * 1.5) / 5) * 5, hours: 24 },
          'You were given three days to pay.',
        );
        return true;
      },
    });
    api.defineRegistry<SparringPartner>('sparring-partners');
    for (const w of [...WEAPONS, ...LAUNCHERS]) weapons.add(w);
    const ammunition = api.defineRegistry<Ammunition>('ammunition');
    for (const a of AMMUNITION) ammunition.add(a);
    for (const a of [...ARMOUR, ...PARRIES]) armour.add(a);
    const looks = api.defineRegistry<ArmourLook>('worn-looks');
    for (const l of ARMOUR_LOOKS) looks.add(l);
    const ways = api.defineRegistry<FightingStyle>('fighting-styles');
    for (const s of STYLES) ways.add(s);
    api.defineRegistry<Foe>('foes');
    api.defineRegistry<FoeKind>('foe-kinds');
    api.defineRegistry<BlowEffect>('blow-effects');
    api.defineRegistry<FightEffect>('fight-effects');
    api.defineRegistry<Keeper>('keepers');
    api.defineRegistry<Custody>('custody');
    api.defineRegistry<Justice>('justice');
    registerTricks(api);
    registerViolence(api);
    for (const i of [...ARMS_ITEMS, ...RANGED_ITEMS]) if (!api.content.items.has(i.id)) api.item(i);
    registerActionCategory(api, { id: 'Arms', group: 'living', order: 124, description: 'Sparring, armour and looking after wounds' });
    api.stat({ id: SKILL, label: 'Fighting', kind: 'skill', skill: { category: 'Physical' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.stat({ id: ARCHERY, label: 'Archery', kind: 'skill', skill: { category: 'Physical' }, min: 0, max: 100, initial: 0, format: 'level' });
    registerWounds(api);

    api.event<{ bout: Bout | null }>({
      id: 'combat.bout',
      noise: true,
      reduce(world, d) {
        if (d.bout) world.flags.bout = d.bout as never;
        else delete world.flags.bout;
      },
    });
    api.event<{ side: Side; breath: number; dazed: number; ward: number; loaded?: boolean; mag?: number; heat?: number; cover?: number }>({
      id: 'combat.fighter',
      noise: true,
      reduce(world, { side, ...d }) {
        const b = boutOf(world);
        if (b) world.flags.bout = { ...b, [side]: { ...b[side], ...d } } as never;
      },
    });
    api.event<{
      by: Side;
      breath: Record<Side, number>;
      dazed: Record<Side, number>;
      loaded: boolean;
      mag?: number;
      heat?: number;
      ammo?: number;
      heard?: Id[];
    }>({
      id: 'combat.loose',
      noise: true,
      reduce(world, d) {
        const b = boutOf(world);
        if (!b) return;
        const now = (s: Side) => ({ ...b[s], breath: d.breath[s], dazed: d.dazed[s] });
        const shooter = {
          ...now(d.by),
          loaded: d.loaded,
          ...(d.ammo === undefined ? {} : { ammo: d.ammo }),
          ...(d.mag === undefined ? {} : { mag: d.mag }),
          ...(d.heat === undefined ? {} : { heat: d.heat }),
        };
        world.flags.bout = {
          ...b,
          you: now('you'),
          them: now('them'),
          [d.by]: shooter,
          shots: (b.shots ?? 0) + (d.by === 'you' ? 1 : 0),
          ...(d.heard ? { heard: d.heard } : {}),
        } as never;
      },
    });
    api.event<{ gap: number | null }>({
      id: 'combat.gap',
      noise: true,
      reduce(world, d) {
        const { gap: _was, ...b } = boutOf(world) ?? ({} as Bout);
        if (boutOf(world)) world.flags.bout = (d.gap === null ? b : { ...b, gap: d.gap }) as never;
      },
    });
    api.event<{
      by: Side;
      touch: boolean;
      stopped: boolean;
      breath: Record<Side, number>;
      dazed?: Record<Side, number>;
      ward?: { side: Side; left: number };
      /** How far it was shot, and whether it can be picked up again. */
      shot?: { gap: number; spent?: Id; at?: { x: number; z: number; room: Id | null } };
    }>({
      id: 'combat.blow',
      noise: true,
      reduce(world, d) {
        const b = boutOf(world);
        if (!b) return;
        const scored = (s: Side) => ({
          ...b[s],
          breath: d.breath[s],
          touches: b[s].touches + (d.touch && d.by === s ? 1 : 0),
          ...(d.dazed ? { dazed: d.dazed[s] } : {}),
          ...(d.ward?.side === s ? { ward: d.ward.left } : {}),
        });
        world.flags.bout = {
          ...b,
          you: scored('you'),
          them: scored('them'),
          strokes: b.strokes + (d.by === 'you' ? 1 : 0),
          stopped: b.stopped + (d.stopped ? 1 : 0),
          ...(d.shot ? { gap: d.shot.gap } : {}),
          ...(d.shot?.spent
            ? { spent: { at: d.shot.at ?? b.spent?.at, of: { ...b.spent?.of, [d.shot.spent]: (b.spent?.of[d.shot.spent] ?? 0) + 1 } } }
            : {}),
        } as never;
      },
    });
    const kept = <T>(id: string, key: string) =>
      api.event<Record<string, T | null>>({
        id: `combat.${id}`,
        noise: true,
        reduce(world, d) {
          if (d[id]) world.flags[key] = d[id] as never;
          else delete world.flags[key];
        },
      });
    kept<Standoff>('standoff', 'standoff');
    kept<Brawl>('brawl', 'brawl');
    // Only for others to hear of: what it changed is in events of its own.
    api.event<Fought>({ id: 'combat.fought', reduce() {} });
    /** Someone who lives by it was beaten, or killed, in earnest. */
    api.event<{ who: Id; foe: Id; dead: boolean; place: Id }>({ id: 'combat.bested', reduce() {} });
    api.on('move', (ev, game) => {
      const { who } = ev.data as { who: Id };
      const s = standoffOf(game.world);
      const w = brawlOf(game.world);
      if (s && [s.who, s.foe].includes(who) && game.char(who).location !== s.place) game.emit('combat.standoff', { standoff: null });
      // One of them has somewhere to be: that was the end of it.
      if (w && [w.a, w.b].includes(who) && game.char(who).location !== w.place) endBrawl(game);
      if (who !== game.world.playerId || boutOf(game.world)) return;
      if (chargeOf(game, who)?.caught) walkedOut(game, who);
      else mayBeCaught(game, who);
    });
    // Walking off is one way to end it.
    api.on('move', (ev, game) => {
      const b = boutOf(game.world);
      const { who } = ev.data as { who: Id };
      if (b && (who === b.who || who === b.foe) && game.char(who).location !== b.place) game.emit('combat.bout', { bout: null });
    });
    api.system({
      id: 'combat.blood',
      every: 60,
      run(game) {
        for (const c of game.people()) if (c.flags.medicalState || c.flags.blood) game.as(c.id, () => stepBlood(game, c.id));
      },
    });

    // Not seeing blood means not seeing it anywhere, on the floor or on clothes.
    for (const id of ['blood', 'coolant', 'sap', 'gel']) api.registry<LiquidDef>('liquids').patch(id, (l) => ({ ...l, shown: bloodShown }));
    api.system({ id: 'combat.fallen', every: 15, run: stepFallen });
    api.system({
      id: 'combat.tempers',
      every: 15,
      run(game) {
        stepBrawl(game);
        if (game.world.time % 60 === 0) stepBrawls(game);
      },
    });
    api.system({
      id: 'combat.quarrels',
      each: 'player',
      every: 15,
      run(game) {
        stepStandoff(game);
        if (game.world.time % 60 === 0 && !boutOf(game.world) && !standoffOf(game.world) && !brawlOf(game.world)) stepGrudges(game);
      },
    });
    // Walk up to people like these and they let you know what they want.
    api.on('move', (ev, game) => {
      const { who } = ev.data as { who: Id };
      if (who !== game.world.playerId || boutOf(game.world)) return;
      const [first] = foesHere(game, who);
      if (first) game.narrate(first.demand ?? `${cap(game.displayName(who, first.id))} steps into your way.`, 'warn');
    });

    api.registry<AirLimit>('air-limits')?.add({
      id: 'leg-wound',
      stops: (game, who, what) => (what !== 'fly' && legsLeft(game, who) < 0.75 ? 'Not on that leg.' : null),
    });
    api.registry<AirLimit>('air-limits')?.add({
      id: 'mail',
      stops: (game, who, what) =>
        what === 'swim' && armsOf(game, who).some((id) => armourOf(game, id)?.layer === 'mail') ? 'You would sink like a stone in mail.' : null,
    });

    registerTense(api, unfit);
    const fighting = (ctx: ActionCtx) => boutOf(ctx.game.world)?.who === ctx.actor.id;
    api.action({
      id: 'combat.spar',
      label: 'Train',
      category: 'Arms',
      primary: true,
      description: 'Wooden swords, blunt arrows and whatever else you fight with, lent from the rack.',
      visible: (ctx) => !!ctx.actor.isPlayer && !fighting(ctx) && partnersHere(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) => partnersHere(ctx.game, ctx.actor.id).map((p) => ({ key: p.id, label: p.label })),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        const p = partnersHere(ctx.game, ctx.actor.id).find((x) => x.id === ctx.variant!.key);
        return p?.reason ?? unfit(ctx.game, ctx.actor.id) ?? true;
      },
      minutes: 0,
      perform: (ctx) => void startBout(ctx.game, ctx.actor.id, ctx.variant!.key),
    });
    api.action({
      id: 'combat.style',
      label: 'Way of fighting',
      category: 'Arms',
      description: 'What you take up when a fight begins. In a training yard anything you lack is lent.',
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        !fighting(ctx) &&
        (armed(ctx) || partnersHere(ctx.game, ctx.actor.id).length > 0 || foesHere(ctx.game, ctx.actor.id).length > 0),
      variants(ctx) {
        const now = chosenStyle(ctx.game, ctx.actor.id).id;
        return stylesFor(ctx.game, ctx.actor.id).map((s) => ({ key: s.id, label: s.id === now ? `${s.label} (yours now)` : s.label }));
      },
      available(ctx) {
        const s = styles(ctx.game).find((x) => x.id === ctx.variant!.key);
        if (!s || s.id === chosenStyle(ctx.game, ctx.actor.id).id) return 'You already fight this way.';
        return styleTrouble(ctx.game, ctx.actor.id, s, false) ?? true;
      },
      minutes: 0,
      perform(ctx) {
        ctx.game.setFlag(ctx.actor.id, 'fightingStyle', ctx.variant!.key);
        const s = chosenStyle(ctx.game, ctx.actor.id);
        ctx.game.narrate(`${s.label}. ${s.description}`, 'info');
      },
    });
    api.action({
      id: 'combat.fight',
      label: 'Fight',
      category: 'Arms',
      primary: true,
      description: 'In earnest, with what you own. You can be badly hurt.',
      visible: (ctx) => !!ctx.actor.isPlayer && !fighting(ctx) && foesHere(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) => foesHere(ctx.game, ctx.actor.id).map((f) => ({ key: f.id, label: `Fight ${ctx.game.displayName(ctx.actor.id, f.id)}` })),
      available: (ctx) => unfit(ctx.game, ctx.actor.id) ?? true,
      minutes: 0,
      perform: (ctx) => void startFight(ctx.game, ctx.actor.id, ctx.variant!.key),
    });
    api.action({
      id: 'combat.pay',
      label: 'Pay them off',
      category: 'Arms',
      primary: true,
      visible: (ctx) =>
        !!ctx.actor.isPlayer && !fighting(ctx) && foesHere(ctx.game, ctx.actor.id).some((f) => f.purse > 0) && ctx.game.content.stats.has(MONEY),
      available: (ctx) => ctx.game.stat(ctx.actor.id, MONEY) >= toll(ctx) || `They want ${money(toll(ctx))}.`,
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const n = toll(ctx);
        g.addStats(actor.id, { [MONEY]: -n });
        for (const f of foesHere(g, actor.id)) leaveAlone(g, actor.id, f.id, 3);
        g.narrate(`You hand over ${money(n)}. They wish you a pleasant walk, and seem to mean it.`, 'info');
      },
    });
    api.action({
      id: 'combat.move',
      label: 'Fight',
      category: 'Arms',
      primary: true,
      visible: fighting,
      variants(ctx) {
        const b = boutOf(ctx.game.world);
        const names = b && boutStyle(ctx.game, b, 'you').strokes;
        const field =
          b?.gap === undefined
            ? []
            : Object.entries(FIELD_MOVES).filter(([key]) => key !== 'load' || moveTrouble(ctx.game, key) !== 'Nothing to make ready.');
        return [
          ...field.map(([key, label]): ActionVariant => ({ key, label })),
          ...Object.entries(MOVES).map(([key, m]): ActionVariant => ({ key, label: (m.stroke && names?.[m.stroke]) ?? m.label })),
          ...tricksFor(ctx.game, 'you').map((t): ActionVariant => ({ key: `trick:${t.key}`, label: t.label })),
        ];
      },
      available(ctx) {
        const { key } = ctx.variant!;
        const near = key.startsWith('trick:') || key === 'guard' || key === 'breathe' || boutOf(ctx.game.world)?.gap === undefined;
        return (near ? null : moveTrouble(ctx.game, key)) ?? true;
      },
      minutes: 0,
      perform: (ctx) => exchange(ctx.game, ctx.variant!.key),
    });
    api.action({
      id: 'combat.stop',
      label: (ctx) => (boutOf(ctx.game.world)?.real ? 'Run' : 'Call it there'),
      category: 'Arms',
      visible: fighting,
      minutes: 0,
      perform: (ctx) => finishBout(ctx.game, null),
    });

    api.action({
      id: 'combat.wear',
      label: 'Armour',
      category: 'Arms',
      visible: (ctx) => !!ctx.actor.isPlayer && !fighting(ctx) && Object.keys(ctx.actor.inventory).some((id) => wearable(ctx.game, id)),
      variants(ctx) {
        const on = armsOf(ctx.game, ctx.actor.id);
        return Object.entries(ctx.actor.inventory)
          .filter(([id, n]) => n > 0 && wearable(ctx.game, id))
          .map(([id]) => ({ key: id, label: `${on.includes(id) ? 'Take off' : 'Put on'}: ${wearable(ctx.game, id)!.label.toLowerCase()}` }));
      },
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const id = ctx.variant!.key;
        const piece = wearable(g, id)!;
        const on = armsOf(g, actor.id);
        const next = on.includes(id) ? on.filter((x) => x !== id) : [...on.filter((x) => armourOf(g, x)?.layer !== piece.layer), id];
        g.setFlag(actor.id, 'arms', next);
        g.narrate(on.includes(id) ? `You take off the ${piece.label.toLowerCase()}.` : `You settle into the ${piece.label.toLowerCase()}.`, 'info');
      },
    });
    api.action({
      id: 'combat.bind',
      label: 'Bind a wound',
      category: 'Arms',
      primary: true,
      visible: (ctx) => !!ctx.actor.isPlayer && bleeding(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) => bleeding(ctx.game, ctx.actor.id).map((i) => ({ key: i.zoneId, label: `Bind your ${ZONES[i.zoneId] ?? i.zoneId}` })),
      available: (ctx) => ((ctx.actor.inventory.bandage ?? 0) > 0 ? true : 'You need a bandage.'),
      minutes: 0,
      perform(ctx) {
        if (bind(ctx.game, ctx.actor.id, ctx.variant!.key).ok) ctx.game.give(ctx.actor.id, 'bandage', -1);
      },
    });

    api.panel({
      id: 'combat.arms',
      slot: SLOTS.me,
      order: 43,
      render(game, ctx) {
        const on = armsOf(game, ctx.viewer);
        const blood = bloodOf(game, ctx.viewer);
        const [arms, legs] = [armsLeft(game, ctx.viewer), legsLeft(game, ctx.viewer)];
        const gone = missing(game, ctx.viewer);
        const items = [
          ...(armedWith(game, ctx.viewer) || on.length ? [{ text: 'Fights with', note: chosenStyle(game, ctx.viewer).label.toLowerCase() }] : []),
          ...gone.map((l) => ({ text: `Lost ${LIMB_NAMES[l]}`, note: 'healed over as well as it will' })),
          ...on.flatMap((id) => {
            const a = armourOf(game, id);
            return a
              ? [{ text: a.label, note: `stops ${pct(a.stops.cut)} of cuts, ${pct(a.stops.pierce)} of thrusts, ${pct(a.stops.blunt)} of knocks` }]
              : [];
          }),
          ...(arms < 0.98 ? [{ text: 'Sword arm', note: `${pct(arms)} of its strength` }] : []),
          ...(legs < 0.98 ? [{ text: 'Legs', note: `${pct(legs)} of their pace` }] : []),
          ...(blood < 99 ? [{ text: 'Blood', note: `${Math.round(blood)}%${bleeding(game, ctx.viewer).length ? ', still bleeding' : ''}` }] : []),
        ];
        if (!items.length) return null;
        const blocks: Panel['blocks'] = [{ type: 'list', items }];
        return { title: 'Arms and wounds', blocks };
      },
    });
  },
};

const armedWith = (game: Game, who: Id) => Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && !!weaponOf(game, id));
const armed = (ctx: ActionCtx) => armedWith(ctx.game, ctx.actor.id);
/** What everyone here wants together. */
const toll = (ctx: ActionCtx) => foesHere(ctx.game, ctx.actor.id).reduce((n, f) => n + Math.ceil(f.purse / 2), 0);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const wearable = (game: Game, id: Id): Armour | undefined => {
  const a = weaponOf(game, id) ? undefined : armourOf(game, id);
  return a && a.layer !== 'shield' ? a : undefined;
};
