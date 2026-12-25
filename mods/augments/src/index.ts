// Changed bodies: limbs that are built, features that are grown, and people who run on a charge instead of dinner.
// Setting-free: any place tagged `body-shop` can do it, and worlds add their own changes through a registry. A lost limb
// can be replaced here, whatever took it. Everything can be put back.
import { fmtDuration, money, type ActionCtx, type Character, type Game, type Id, type ModDefinition } from '@lifesim/engine';
import { MONEY, pay, runsOnCharge, type AirSupply, type WaterBreath } from '@lifesim/mod-core-life';
import { AUGMENTS, FINISHES, type AugmentDef, type Finish } from './augments';

export * from './augments';

/** What somebody has had done: the change, when, and how those settings of their look were before. */
export interface Had {
  id: Id;
  at: number;
  was: Record<string, string | null>;
}
const FLAG = 'augments';
const SETTLING = 'augment-settling';

type Look = Record<string, string | undefined>;
const lookOf = (c: Character): Look => (c.flags.visualLook as Look | undefined) ?? {};
const on = (game: Game) => game.option<boolean>('augments.on');
const all = (game: Game) => game.content.customRegistry<AugmentDef>('augments')?.all() ?? [];
const defOf = (game: Game, id: Id) => game.content.customRegistry<AugmentDef>('augments')?.get(id);
export const augmentsOf = (game: Game, who: Id): Had[] => (game.world.characters[who]?.flags[FLAG] as unknown as Had[] | undefined) ?? [];
export const hasAugment = (game: Game, who: Id, id: Id): boolean => augmentsOf(game, who).some((h) => h.id === id);

/** Give somebody a change, there and then. */
export function augment(game: Game, who: Id, def: AugmentDef, finish?: Finish): void {
  const look = lookOf(game.char(who));
  const change: Look = { ...def.look, ...(def.finish && finish ? { [def.finish]: finish } : {}), ...(def.limb ? { [def.limb]: 'none' } : {}) };
  const was = Object.fromEntries(Object.keys(change).map((k) => [k, look[k] ?? null]));
  game.setFlag(who, 'visualLook', { ...look, ...change } as never);
  game.setFlag(who, FLAG, [...augmentsOf(game, who), { id: def.id, at: game.world.time, was }] as never);
}

/** Put it back as it was. */
export function revert(game: Game, who: Id, had: Had): void {
  const look = { ...lookOf(game.char(who)) };
  for (const [k, v] of Object.entries(had.was))
    if (v === null) delete look[k];
    else look[k] = v;
  game.setFlag(who, 'visualLook', look as never);
  game.setFlag(who, FLAG, augmentsOf(game, who).filter((h) => h.id !== had.id) as never);
}

const lost = (c: Character, def: AugmentDef) => !!def.limb && lookOf(c)[def.limb] === 'residual';
/** Why this can't be done to them, or null. */
export function whyNot(game: Game, who: Id, def: AugmentDef): string | null {
  const c = game.char(who);
  if (hasAugment(game, who, def.id) && !lost(c, def)) return 'You have that already.';
  const there = augmentsOf(game, who).find((h) => h.id !== def.id && defOf(game, h.id)?.part === def.part);
  if (there) return `You would have to have ${defOf(game, there.id)!.label} put back first.`;
  if (game.hasCondition(who, SETTLING)) return 'One thing at a time. Let the last one settle.';
  return game.stat(who, MONEY) < def.price ? `It costs ${money(def.price)}.` : null;
}

const here = (ctx: ActionCtx) => !!ctx.actor.isPlayer && on(ctx.game) && ctx.place.tags.includes('body-shop');
const chosen = (ctx: ActionCtx) => defOf(ctx.game, ctx.variant!.key)!;
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** Built parts that come in several finishes. */
const plated = (ctx: ActionCtx) =>
  augmentsOf(ctx.game, ctx.actor.id)
    .flatMap((h) => defOf(ctx.game, h.id) ?? [])
    .filter((d) => d.finish);

export const augments: ModDefinition = {
  id: 'augments',
  name: 'Changed bodies',
  version: '0.1.0',
  description: 'Built limbs, grown ears and gills, and androids that charge. Lost limbs can be replaced, and anything can be put back.',
  requires: { 'core-life': '^0.3.2' },
  tags: ['sci-fi', 'health', 'bodies'],
  setup(api) {
    api.worldOption({
      id: 'augments.on',
      anytime: true,
      label: 'Changing bodies',
      type: 'boolean',
      default: true,
      description: 'Clinics that fit built limbs and grow new features, in worlds that have them. Off: nobody offers, and what people have stays.',
    });
    const defs = api.defineRegistry<AugmentDef>('augments');
    for (const a of AUGMENTS) defs.add(a);
    api.condition({
      id: SETTLING,
      label: 'Settling in',
      description: 'Part of you is new, and the rest of you is getting used to it.',
      tone: 'neutral',
      category: 'physical',
      drains: { 'need.energy': 1.2 },
      remedyHint: 'It passes with rest and a couple of quiet days.',
    });
    api.registry<WaterBreath>('water-breathing').add({
      id: 'augments',
      label: 'What was done to your lungs',
      breathes: (game, who) => augmentsOf(game, who).some((h) => defOf(game, h.id)?.breath === true),
    });
    api.registry<WaterBreath>('water-breathing').add({
      id: 'augments.sealed',
      label: 'Sealed lungs',
      metres: 12,
      breathes: (game, who) => augmentsOf(game, who).some((h) => typeof defOf(game, h.id)?.breath === 'number'),
    });
    api.registry<AirSupply>('air-supplies').add({
      id: 'augments.sealed',
      label: 'Sealed lungs',
      copes: 'thin',
      has: (game, who) => augmentsOf(game, who).some((h) => typeof defOf(game, h.id)?.breath === 'number'),
    });
    api.system({
      id: 'augments.hourly',
      every: 60,
      each: 'player',
      run(game) {
        const who = game.player.id;
        for (const h of augmentsOf(game, who)) {
          const more = defOf(game, h.id)?.hourly;
          if (more) game.addStats(who, { ...more });
        }
      },
    });

    api.action({
      id: 'augments.have',
      label: 'Have something changed',
      category: 'Health',
      description: 'You are asked three times whether you are sure. Everything can be put back.',
      visible: here,
      variants: (ctx) =>
        all(ctx.game)
          .filter((d) => !hasAugment(ctx.game, ctx.actor.id, d.id) || lost(ctx.actor, d))
          .map((d) => ({
            key: d.id,
            label: lost(ctx.actor, d) ? `Get ${d.label}, for the one you lost` : `Get ${d.label}`,
            category: d.how === 'built' ? 'Built' : 'Grown',
            description: `${d.about} ${money(d.price)}. Settles in ${fmtDuration(d.settles * 60)}.`,
          })),
      available: (ctx) => (ctx.game.isOpen(ctx.place) ? (whyNot(ctx.game, ctx.actor.id, chosen(ctx)) ?? true) : 'They are closed.'),
      urgency: (ctx) => (ctx.variant && lost(ctx.actor, chosen(ctx)) ? 0.6 : 0),
      minutes: 180,
      start: (ctx) => pay(ctx.game, ctx.actor.id, -chosen(ctx).price, { with: ctx.place.name, category: 'health', note: cap(chosen(ctx).label) }),
      perform(ctx) {
        const g = ctx.game;
        const def = chosen(ctx);
        const had = augmentsOf(g, ctx.actor.id).find((h) => h.id === def.id);
        if (had) revert(g, ctx.actor.id, had);
        augment(g, ctx.actor.id, def);
        g.addCondition(ctx.actor.id, SETTLING, def.settles);
        g.narrate(`“Are you sure?” Three times, and the third time with a sweet. Then a mask that smells of oranges. ${def.says}`, 'scene');
        g.remember(ctx.actor.id, [], `Got ${def.label} at ${ctx.place.name}.`, { kind: 'life', salience: 8 });
      },
    });
    api.action({
      id: 'augments.finish',
      label: 'Change the finish',
      category: 'Health',
      visible: (ctx) => here(ctx) && plated(ctx).length > 0,
      variants: (ctx) =>
        plated(ctx).flatMap((d) =>
          (Object.keys(FINISHES) as Finish[])
            .filter((f) => lookOf(ctx.actor)[d.finish!] !== f)
            .map((f) => ({ key: `${d.id}:${f}`, label: `Have ${d.label.replace(/^an? /, 'your ')} done in ${FINISHES[f]}` })),
        ),
      available: (ctx) => (ctx.game.stat(ctx.actor.id, MONEY) >= 10 ? true : `It costs ${money(10)}.`),
      minutes: 30,
      perform(ctx) {
        const [id, finish] = ctx.variant!.key.split(':') as [Id, Finish];
        const def = defOf(ctx.game, id);
        if (!def?.finish) return;
        pay(ctx.game, ctx.actor.id, -10, { with: ctx.place.name, category: 'health', note: 'A new finish' });
        ctx.game.setFlag(ctx.actor.id, 'visualLook', { ...lookOf(ctx.actor), [def.finish]: finish } as never);
        ctx.game.narrate(`New plates, ${FINISHES[finish]}, warm from the press. You turn it over and over in the light.`, 'good');
      },
    });
    api.action({
      id: 'augments.undo',
      label: 'Have something put back',
      category: 'Health',
      visible: (ctx) => here(ctx) && augmentsOf(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) =>
        augmentsOf(ctx.game, ctx.actor.id).flatMap((h) => {
          const d = defOf(ctx.game, h.id);
          if (!d) return [];
          const gone = !!d.limb && h.was[d.limb] === 'residual';
          return [
            {
              key: d.id,
              label: `${gone ? 'Do without' : 'Have it undone:'} ${d.label.replace(/^an? /, gone ? 'your ' : '')}`,
              description: 'Free, and nobody asks why.',
            },
          ];
        }),
      available: (ctx) => (ctx.game.hasCondition(ctx.actor.id, SETTLING) ? 'One thing at a time. Let the last one settle.' : true),
      minutes: 120,
      perform(ctx) {
        const had = augmentsOf(ctx.game, ctx.actor.id).find((h) => h.id === ctx.variant!.key);
        if (!had) return;
        revert(ctx.game, ctx.actor.id, had);
        ctx.game.addCondition(ctx.actor.id, SETTLING, 24);
        ctx.game.narrate(
          'It’s quicker, going back. There you are. There you were. You feel about for what’s missing, and it’s only a habit.',
          'info',
        );
      },
    });

    // Somebody who runs on a charge.
    api.action({
      id: 'augments.charge',
      label: 'Plug in and charge',
      category: 'Needs',
      priority: 24,
      description: 'An hour on the wall does what dinner does for other people.',
      visible: (ctx) => !!ctx.actor.isPlayer && runsOnCharge(ctx.game, ctx.actor.id),
      available(ctx) {
        if (ctx.game.world.flags.worldKit === 'medieval') return 'There is nothing to plug into in this world.';
        if (
          ctx.actor.homeId !== ctx.place.id &&
          !ctx.place.tags.some((t) => ['home', 'cafe', 'library', 'body-shop', 'charger', 'office'].includes(t))
        )
          return 'There is no socket here. Try home, a café or a library.';
        return ctx.game.stat(ctx.actor.id, 'need.food') > 90 ? 'You’re full.' : true;
      },
      urgency: (ctx) => Math.max(0, (50 - ctx.game.stat(ctx.actor.id, 'need.food')) / 50),
      benefits: () => ({ 'need.food': 60, 'need.energy': 8 }),
      minutes: 60,
      perform(ctx) {
        ctx.game.addStats(ctx.actor.id, { 'need.food': 60, 'need.energy': 8 });
        ctx.game.narrate(ctx.game.text('augments.charge'), 'good');
      },
    });
    api.text('augments.charge', [
      'You sit by the wall for an hour and feel the numbers come up. It’s like being slowly agreed with.',
      'The small green light goes on. You count things in the room until it goes off.',
      'You plug in and put some of your thoughts in order while you wait. There were two of one of them.',
      'Somebody asks if you’re all right. You are at sixty-one per cent, and rising, and very well.',
      'Warmth, from the shoulder down. You unplug with a click that you have always liked.',
    ]);
  },
};
