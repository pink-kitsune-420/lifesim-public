// Guns, for worlds that have them: a range to learn on, a certificate to own one, and what it costs to use one on
// somebody. Setting-free: a place tagged `shooting-range` lends them for its targets, one tagged `guns-for-sale` sells
// them. Leave this mod out, or switch guns off in the world, and there are none.
import { money, type ActionCtx, type Game, type Id, type ModDefinition } from '@lifesim/engine';
import {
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
import { MONEY, pay } from '@lifesim/mod-core-life';
import { GUN_ITEMS, GUNS, gunStyles, MARKSMANSHIP, RANGE, ROUNDS, SELLS, VEST, VEST_LOOK } from './guns';

export * from './guns';

/** Set on whoever may own one. */
export const CERTIFICATE = 'firearmsCertificate';
const COURSE = { price: 95, minutes: 150, teaches: 8 };
const OFF = 'There are no guns in this world.';

export const gunsAllowed = (game: Game): boolean => game.option<boolean>('firearms.allowed');
const isGun = (id: Id | undefined) => GUNS.some((g) => g.id === id);

export const firearms: ModDefinition = {
  id: 'firearms',
  name: 'Firearms',
  version: '0.1.0',
  description: 'Pistols, shotguns and rifles for modern worlds: a range to learn on, a certificate to own one, and police who take it seriously.',
  requires: { 'core-life': '^0.3.2', combat: '^0.2.0' },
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
    const weapons = api.registry<Weapon>('weapons');
    for (const g of GUNS) weapons.add(g);
    const ammunition = api.registry<Ammunition>('ammunition');
    for (const r of ROUNDS) ammunition.add(r);
    api.registry<Armour>('armour').add(VEST);
    api.registry<ArmourLook>('worn-looks').add(VEST_LOOK);
    const styles = api.registry<FightingStyle>('fighting-styles');
    for (const s of gunStyles((game) => (gunsAllowed(game) ? null : OFF))) styles.add(s);
    for (const i of GUN_ITEMS) if (!api.content.items.has(i.id)) api.item(i);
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
        if (!gunsAllowed(g)) return OFF;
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
      variants: () =>
        GUN_ITEMS.filter((i) => i.price).map((i) => ({
          key: i.id,
          label: `Buy ${i.label.toLowerCase()} (${money(i.price!)})`,
          description: i.description,
        })),
      available(ctx) {
        const { game: g, actor } = ctx;
        const it = g.content.items.require(ctx.variant!.key);
        if (!gunsAllowed(g) && it.id !== VEST.id) return OFF;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (it.id !== VEST.id && !actor.flags[CERTIFICATE]) return 'You need a firearms certificate first.';
        if (it.id !== VEST.id && chargeOf(g, actor.id)) return 'Not while you have something to answer for.';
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

    // Turned on somebody, and found out: the certificate goes, and the guns with it.
    api.on('combat.fought', (ev, game) => {
      const f = ev.data as unknown as Fought;
      const { inventory, flags } = game.char(f.who);
      const guns = GUNS.filter((g) => (inventory[g.id] ?? 0) > 0);
      if (f.by !== 'you' || !f.gun || violenceOf(game) === 'training' || (!guns.length && !flags[CERTIFICATE])) return;
      for (const g of guns) game.give(f.who, g.id, -inventory[g.id]!);
      game.setFlag(f.who, CERTIFICATE, null);
      game.setFlag(f.who, 'gunsRefusedUntil', game.world.time + 90 * 1440);
      const lost = guns.length > 1 ? 'Your guns are' : guns.length ? `Your ${weaponOf(game, guns[0]!.id)!.label.toLowerCase()} is` : '';
      game.narrate(`${lost ? `${lost} taken as evidence, and your` : 'Your'} firearms certificate is cancelled.`, 'bad');
    });
  },
};
