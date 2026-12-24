// Arms and armour: sword and shield, what armour is worth, and what wounds do to you. Setting-free: a place tagged
// `training` has straw men and wooden swords, and a setting lists who spars in the `sparring-partners` registry.
import { SLOTS, type ActionCtx, type ActionVariant, type Game, type Id, type ModDefinition, type Panel } from '@lifesim/engine';
import { registerActionCategory, type AirLimit } from '@lifesim/mod-core-life';
import { ARMOUR, ARMS_ITEMS, WEAPONS, type Armour, type Stroke, type Weapon } from './arms';
import {
  armourOf,
  armsOf,
  beginBout,
  boutOf,
  endBout,
  partnerOf,
  SKILL,
  skillOf,
  STRAW,
  strike,
  theirGuard,
  theirStroke,
  weaponOf,
  type Blow,
  type Bout,
  type Side,
  type SparringPartner,
} from './bout';
import type { Guard } from './blows';
import { armsLeft, bind, bleeding, bloodOf, legsLeft, registerWounds, stepBlood } from './wounds';

export * from './arms';
export * from './blows';
export * from './bout';
export { armsLeft, bind, bleeding, bloodLoss, bloodOf, isOpen, legsLeft, stepBlood, wound, woundId } from './wounds';

export const foeName = (game: Game, foe: Id) => (foe === STRAW ? 'the straw man' : (game.world.characters[foe]?.name ?? 'your partner'));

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

/** One blow in a few words. */
export function tell(game: Game, b: Blow, foe: Id): string {
  const name = foeName(game, foe);
  const Name = name[0]!.toUpperCase() + name.slice(1);
  const zone = ZONES[b.zone] ?? b.zone;
  if (b.by === 'you') {
    if (foe === STRAW) return b.outcome === 'missed' ? 'You miss. It is not moving.' : `Straw flies from its ${zone}.`;
    if (b.outcome === 'missed') return `${Name} is not there any more.`;
    if (b.outcome === 'blocked') return b.opened ? `${Name} catches it square and throws you open.` : `${Name} takes it on the shield.`;
    return b.severity ? `You catch ${name} hard on the ${zone}.` : `A clean touch to the ${zone}.`;
  }
  if (b.outcome === 'missed') return b.guard === 'step' ? `You step back, and ${name} cuts air.` : `${Name} misses.`;
  if (b.outcome === 'blocked') return b.opened ? `You catch it square. ${Name} is wide open.` : 'Your shield takes it.';
  return b.severity ? `${Name} gets you on the ${zone}. That will bruise.` : `${Name} touches your ${zone}.`;
}

/** Everyone here who would cross swords, and the straw man, who always will. */
export function partnersHere(game: Game, who: Id): { id: Id; label: string; reason: string | null }[] {
  const here = game.char(who).location;
  const place = game.world.places[here];
  if (!place?.tags.includes('training')) return [];
  const people = game.presentAt(here, who).filter((c) => partnerOf(game, c.id) && c.age >= 18);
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
      ? 'You take a wooden sword from the rack. The straw man waits with great patience.'
      : `Wooden swords, round shields, first to ${bout.to}. ${says ?? `${foeName(game, foe)} nods.`}`,
    'info',
  );
  return bout;
}

/** Finish it and say how it went. */
export function finishBout(game: Game, winner: Side | null): void {
  const bout = boutOf(game.world);
  if (!bout) return;
  const name = foeName(game, bout.foe);
  const says = partnerOf(game, bout.foe)?.says;
  const score = `${bout.you.touches} to ${bout.them.touches}`;
  endBout(game, winner === 'you' ? 'won' : winner === 'them' ? 'lost' : 'stopped');
  if (winner === 'you') game.narrate(`${score}. You beat ${name}.${says?.lost ? ` ${says.lost}` : ''}`, 'good');
  else if (winner === 'them') game.narrate(`${score}. ${name} wins this one.${says?.won ? ` ${says.won}` : ''}`, 'info');
  else game.narrate(bout.foe === STRAW ? 'You put the wooden sword back. The straw man has learned nothing.' : `You leave it at ${score}.`, 'info');
}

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
  const mine = MOVES[move]?.stroke;
  const said: string[] = [];
  const foeSkill = skillOf(game, bout.foe);
  let done: Side | undefined;
  if (mine) {
    const g = theirGuard(foeSkill, mine, [game.rng.next(), game.rng.next()]);
    const b = strike(game, 'you', mine, g.guard, g.timing, 1);
    said.push(b ? tell(game, b, bout.foe) : 'You have no breath left for a stroke.');
    done = b?.winner;
  }
  if (!done && bout.foe !== STRAW) {
    const skill = skillOf(game, bout.who);
    const like = partnerOf(game, bout.foe)?.likes;
    const stroke = theirStroke(foeSkill, like, mine ? 'none' : 'shield-high', game.rng.next());
    // Reading them takes skill, and is easier when that is all you are doing.
    const reads = game.rng.next() < (move === 'guard' ? 0.62 : 0.3) + skill * 0.004;
    const guard: Guard = move === 'breathe' ? 'step' : (stroke === 'low') === reads ? 'shield-low' : 'shield-high';
    const b = strike(game, 'them', stroke, guard, move === 'guard' ? 0.8 : 0.4, mine ? 1 : move === 'breathe' ? 5 : 3);
    said.push(b ? tell(game, b, bout.foe) : `${foeName(game, bout.foe)} is getting their breath back.`);
    done = b?.winner;
  }
  const now = boutOf(game.world)!;
  game.narrate(`${said.join(' ')}${now.to ? ` (${now.you.touches}–${now.them.touches})` : ''}`, 'scene');
  if (done) finishBout(game, done);
}

export const combat: ModDefinition = {
  id: 'combat',
  name: 'Arms and armour',
  version: '0.1.0',
  description:
    'Sword and shield in the training yard. Guards, armour that covers what it covers, breath that runs out, and wounds that slow you down until they heal.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['combat', 'health'],
  setup(api) {
    const weapons = api.defineRegistry<Weapon>('weapons');
    const armour = api.defineRegistry<Armour>('armour');
    api.defineRegistry<SparringPartner>('sparring-partners');
    for (const w of WEAPONS) weapons.add(w);
    for (const a of ARMOUR) armour.add(a);
    for (const i of ARMS_ITEMS) if (!api.content.items.has(i.id)) api.item(i);
    registerActionCategory(api, { id: 'Arms', group: 'living', order: 124, description: 'Sparring, armour and looking after wounds' });
    api.stat({ id: SKILL, label: 'Sword and shield', kind: 'skill', skill: { category: 'Physical' }, min: 0, max: 100, initial: 0, format: 'level' });
    registerWounds(api);

    api.event<{ bout: Bout | null }>({
      id: 'combat.bout',
      noise: true,
      reduce(world, d) {
        if (d.bout) world.flags.bout = d.bout as never;
        else delete world.flags.bout;
      },
    });
    api.event<{ by: Side; touch: boolean; stopped: boolean; breath: { you: number; them: number } }>({
      id: 'combat.blow',
      noise: true,
      reduce(world, d) {
        const b = boutOf(world);
        if (!b) return;
        const scored = (s: Side) => ({ ...b[s], breath: d.breath[s], touches: b[s].touches + (d.touch && d.by === s ? 1 : 0) });
        world.flags.bout = {
          ...b,
          you: scored('you'),
          them: scored('them'),
          strokes: b.strokes + (d.by === 'you' ? 1 : 0),
          stopped: b.stopped + (d.stopped ? 1 : 0),
        } as never;
      },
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
        for (const c of Object.values(game.world.characters)) if (c.flags.medicalState || c.flags.blood) stepBlood(game, c.id);
      },
    });

    api.registry<AirLimit>('air-limits')?.add({
      id: 'leg-wound',
      stops: (game, who, what) => (what === 'jump' && legsLeft(game, who) < 0.75 ? 'Not on that leg.' : null),
    });

    const fighting = (ctx: ActionCtx) => boutOf(ctx.game.world)?.who === ctx.actor.id;
    api.action({
      id: 'combat.spar',
      label: 'Train with a sword',
      category: 'Arms',
      primary: true,
      description: 'Wooden swords and round shields, lent from the rack.',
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
      id: 'combat.move',
      label: 'Fight',
      category: 'Arms',
      primary: true,
      visible: fighting,
      variants: () => Object.entries(MOVES).map(([key, m]): ActionVariant => ({ key, label: m.label })),
      minutes: 0,
      perform: (ctx) => exchange(ctx.game, ctx.variant!.key),
    });
    api.action({
      id: 'combat.stop',
      label: 'Call it there',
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
        const items = [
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

const pct = (n: number) => `${Math.round(n * 100)}%`;
const wearable = (game: Game, id: Id): Armour | undefined => {
  const a = weaponOf(game, id) ? undefined : armourOf(game, id);
  return a && a.layer !== 'shield' ? a : undefined;
};
