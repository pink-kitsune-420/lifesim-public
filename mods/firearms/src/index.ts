// Guns, and blasters for worlds set in the future: a range to learn on, a certificate to own one, and what it costs to use one on
// somebody. Setting-free: a place tagged `shooting-range` lends them for its targets, one tagged `guns-for-sale` sells
// them. Leave this mod out, or switch guns off in the world, and there are none.
import { money, type ActionCtx, type Game, type Id, type ModDefinition } from '@lifesim/engine';
import {
  ammoLeft,
  boutOf,
  chargeOf,
  violenceOf,
  weaponOf,
  type Ammunition,
  type Armour,
  type ArmourLook,
  type FightingStyle,
  type Fought,
  type Weapon,
} from '@lifesim/mod-combat';
import { MONEY, pay, worldEraBucket } from '@lifesim/mod-core-life';
import type { LeftBehind } from '@lifesim/mod-scavenging';
import { BLASTER_ITEMS, BLASTERS, blasterStyles, CELL_SHOTS, CHARGE, CHARGES, MIRROR_LOOK, MIRROR_VEST } from './blasters';
import { GUN_ITEMS, GUNS, gunStyles, MARKSMANSHIP, RANGE, ROUNDS, SELLS, VEST, VEST_LOOK } from './guns';

export * from './blasters';
export * from './guns';

/** Set on whoever may own one. */
export const CERTIFICATE = 'firearmsCertificate';
const COURSE = { price: 95, minutes: 150, teaches: 8 };
const OFF = 'There are no guns in this world.';
const NO_BLASTERS = 'There are no blasters in this world.';

export const gunsAllowed = (game: Game): boolean => game.option<boolean>('firearms.allowed');
/** Blasters are for worlds set in the future, unless this one says otherwise. */
export function blastersAllowed(game: Game): boolean {
  const chosen = game.option<string>('firearms.blasters');
  return chosen === 'world' ? worldEraBucket(game) === 'sci-fi' : chosen === 'on';
}
const ALL = [...GUNS, ...BLASTERS];
const ITEMS = [...GUN_ITEMS, ...BLASTER_ITEMS];
const VESTS: readonly Id[] = [VEST.id, MIRROR_VEST.id];
const isGun = (id: Id | undefined) => ALL.some((g) => g.id === id);
const forBlasters = (id: Id) => BLASTER_ITEMS.some((i) => i.id === id);
const anyAllowed = (game: Game) => gunsAllowed(game) || blastersAllowed(game);
const barredItem = (game: Game, id: Id): string | null => {
  if (VESTS.includes(id)) return null;
  return forBlasters(id) ? (blastersAllowed(game) ? null : NO_BLASTERS) : gunsAllowed(game) ? null : OFF;
};

export const firearms: ModDefinition = {
  id: 'firearms',
  name: 'Firearms',
  version: '0.1.1',
  description:
    'Pistols, shotguns and rifles for modern worlds, and blasters for future ones: a range to learn on, a certificate to own one, and police who take it seriously.',
  requires: { 'core-life': '^0.3.2', combat: '^0.2.0' },
  optional: { scavenging: '^0.1.0' },
  tags: ['combat', 'modern'],
  setup(api) {
    api.worldOption({
      id: 'firearms.allowed',
      anytime: true,
      label: 'Guns',
      type: 'boolean',
      default: true,
      description: 'Off: none are sold, lent or carried by anyone, and any you own stay where they are. Fights go on without them.',
    });
    api.worldOption({
      id: 'firearms.blasters',
      anytime: true,
      label: 'Blasters',
      type: 'select',
      default: 'world',
      options: [
        { value: 'world', label: 'Only in worlds set in the future' },
        { value: 'on', label: 'Here too' },
        { value: 'off', label: 'None' },
      ],
      description: 'Weapons that shoot light: no magazine, but they run hot, and they burn. Wherever there are guns to lend or buy, there are these.',
    });
    // Nobody left behind what this world never had.
    if (api.isLoaded('scavenging'))
      api.registry<LeftBehind>('left-behind').add({ id: 'firearms', allows: (game, i) => !ITEMS.includes(i) || !barredItem(game, i.id) });
    const weapons = api.registry<Weapon>('weapons');
    for (const g of ALL) weapons.add(g);
    const ammunition = api.registry<Ammunition>('ammunition');
    for (const r of [...ROUNDS, ...CHARGES]) ammunition.add(r);
    const armour = api.registry<Armour>('armour');
    for (const a of [VEST, MIRROR_VEST]) armour.add(a);
    const looks = api.registry<ArmourLook>('worn-looks');
    for (const l of [VEST_LOOK, MIRROR_LOOK]) looks.add(l);
    const styles = api.registry<FightingStyle>('fighting-styles');
    for (const s of gunStyles((game) => (gunsAllowed(game) ? null : OFF))) styles.add(s);
    const noBlasters = (game: Game) => (blastersAllowed(game) ? null : NO_BLASTERS);
    // Nobody in a modern city wonders why the range has none.
    for (const s of blasterStyles(noBlasters, (game) => !blastersAllowed(game) && game.option('firearms.blasters') === 'world')) styles.add(s);
    for (const i of ITEMS) if (!api.content.items.has(i.id)) api.item(i);
    api.stat({ id: MARKSMANSHIP, label: 'Shooting', kind: 'skill', skill: { category: 'Physical' }, min: 0, max: 100, initial: 0, format: 'level' });

    const free = (ctx: ActionCtx) => !!ctx.actor.isPlayer && !boutOf(ctx.game.world);
    api.action({
      id: 'firearms.course',
      label: `Take the safety course (${money(COURSE.price)})`,
      category: 'Arms',
      description: 'An afternoon of never pointing it at anyone, a short test, and a certificate at the end.',
      visible: (ctx) => free(ctx) && ctx.place.tags.includes(RANGE) && !ctx.actor.flags[CERTIFICATE],
      available(ctx) {
        const { game: g, actor } = ctx;
        if (!anyAllowed(g)) return OFF;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (actor.age < 18) return 'Adults only.';
        if (chargeOf(g, actor.id)) return 'Not while you have something to answer for.';
        const wait = Number(actor.flags.gunsRefusedUntil ?? 0) - g.world.time;
        if (wait > 0) return `They won’t have you back for another ${Math.max(1, Math.ceil(wait / 1440))} days.`;
        return g.stat(actor.id, MONEY) >= COURSE.price || 'You can’t afford it.';
      },
      minutes: COURSE.minutes,
      perform(ctx) {
        const { game: g, actor } = ctx;
        pay(g, actor.id, -COURSE.price, { with: ctx.place.name, category: 'education', note: 'Firearms safety course' });
        g.setFlag(actor.id, CERTIFICATE, true);
        g.addStats(actor.id, { [MARKSMANSHIP]: COURSE.teaches, 'need.energy': -8 });
        g.narrate(
          'It is mostly rules, and then the same rules again with something in your hands. You pass. The certificate has your name spelled right.',
          'good',
        );
        g.remember(actor.id, [], 'Passed the firearms safety course.', { kind: 'event', salience: 5 });
      },
    });
    api.action({
      id: 'firearms.buy',
      label: 'Buy',
      category: 'Arms',
      visible: (ctx) => free(ctx) && ctx.place.tags.includes(SELLS),
      variants: (ctx) =>
        ITEMS.filter((i) => i.price && (!forBlasters(i.id) || blastersAllowed(ctx.game))).map((i) => ({
          key: i.id,
          label: `Buy ${i.label.toLowerCase()} (${money(i.price!)})`,
          description: i.description,
        })),
      available(ctx) {
        const { game: g, actor } = ctx;
        const it = g.content.items.require(ctx.variant!.key);
        const barred = barredItem(g, it.id);
        if (barred) return barred;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (!VESTS.includes(it.id) && !actor.flags[CERTIFICATE]) return 'You need a firearms certificate first.';
        if (!VESTS.includes(it.id) && chargeOf(g, actor.id)) return 'Not while you have something to answer for.';
        if (!it.tags.includes('ammunition') && g.has(actor.id, it.id)) return 'You already have one.';
        if (g.has(actor.id, it.id) >= 4) return 'You can’t carry any more.';
        return g.stat(actor.id, MONEY) >= it.price! || 'You can’t afford it.';
      },
      minutes: (ctx) => (isGun(ctx.variant?.key) ? 30 : 5),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const it = g.content.items.require(ctx.variant!.key);
        pay(g, actor.id, -it.price!, { with: ctx.place.name, category: 'shopping', note: it.label });
        g.give(actor.id, it.id, 1);
        g.narrate(
          isGun(it.id)
            ? `They write down the number, your name and the date, twice. Then the ${it.label.toLowerCase()} is yours.`
            : `You buy a ${it.label.toLowerCase()}.`,
          'info',
        );
        if (isGun(it.id)) g.remember(actor.id, [], `Bought a ${it.label.toLowerCase()} for ${money(it.price!)}.`, { kind: 'purchase', salience: 5 });
      },
    });

    api.action({
      id: 'firearms.charge',
      label: 'Charge your blaster',
      category: 'Arms',
      description: 'Leave it on the wall for a while, and the cell is full.',
      visible: (ctx) => free(ctx) && ctx.place.tags.includes('home') && BLASTERS.some((b) => ctx.game.has(ctx.actor.id, b.id) > 0),
      available: (ctx) => ammoLeft(ctx.game, ctx.actor.id, CHARGE) < CELL_SHOTS || 'It is full.',
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        g.give(actor.id, CHARGE, CELL_SHOTS - ammoLeft(g, actor.id, CHARGE));
        g.narrate('You plug it in and leave it. The light on the side goes from red to amber to blue.', 'info');
      },
    });

    // Turned on somebody, and found out: the certificate goes, and the guns with it.
    api.on('combat.fought', (ev, game) => {
      const f = ev.data as unknown as Fought;
      const { inventory, flags } = game.char(f.who);
      const guns = ALL.filter((g) => (inventory[g.id] ?? 0) > 0);
      if (f.by !== 'you' || !f.gun || violenceOf(game) === 'training' || (!guns.length && !flags[CERTIFICATE])) return;
      for (const g of guns) game.give(f.who, g.id, -inventory[g.id]!);
      game.setFlag(f.who, CERTIFICATE, null);
      game.setFlag(f.who, 'gunsRefusedUntil', game.world.time + 90 * 1440);
      const lost = guns.length > 1 ? 'Your guns are' : guns.length ? `Your ${weaponOf(game, guns[0]!.id)!.label.toLowerCase()} is` : '';
      game.narrate(`${lost ? `${lost} taken as evidence, and your` : 'Your'} firearms certificate is cancelled.`, 'bad');
    });
  },
};
