// Clothes and grooming (T-502): what you wear and how put-together you are change first impressions, interviews and
// dates, through core-life's `impressions` registry. Clothes wear out with use and need a laundrette.

import { minuteOfDay, money, SLOTS, type Game, type Id, type Json, type ModDefinition } from '@lifesim/engine';
import { APPEARANCE, MONEY, setAppearance, type ImpressionContext, type ImpressionDef, pay } from '@lifesim/mod-core-life';

export interface OutfitDef {
  /** Also the item id (except the everyday clothes everyone has). */
  id: string;
  /** "a going-out outfit": for "Change into ...". */
  wear: string;
  /** Change to the odds in each context. */
  fits: Partial<Record<ImpressionContext, number>>;
}

export const EVERYDAY = 'casual-clothes';
const WORN = 32;
const DIRTY = 64;
const LAUNDRY_PRICE = 4.5;
const HAIR_PRICE = 15;
const GROOMED_HOURS = 10;
const STATE_PENALTY: Record<'worn' | 'dirty', Record<ImpressionContext, number>> = {
  worn: { interview: -0.03, social: -0.03, date: -0.03 },
  dirty: { interview: -0.15, social: -0.08, date: -0.12 },
};
const GROOMED: Record<ImpressionContext, number> = { interview: 0.05, social: 0.04, date: 0.06 };

const OUTFITS: OutfitDef[] = [
  { id: EVERYDAY, wear: 'jeans and a T-shirt', fits: {} },
  { id: 'smart-shirt', wear: 'a smart shirt and chinos', fits: { interview: 0.12, social: 0.02, date: 0.04 } },
  { id: 'gym-clothes', wear: 'gym clothes', fits: { interview: -0.15, social: -0.04, date: -0.08 } },
  { id: 'going-out', wear: 'a going-out outfit', fits: { interview: -0.05, social: 0.03, date: 0.12 } },
];

const outfits = (game: Game) => game.content.customRegistry<OutfitDef>('outfits')!;
export const wearing = (game: Game, who: Id): string => (game.char(who).flags.wearing as string | undefined) ?? EVERYDAY;
const wearOf = (game: Game, who: Id) => (game.char(who).flags.wear as Record<string, number> | undefined) ?? {};
/** How clean an outfit is: hours worn since its last wash. */
export function outfitState(game: Game, who: Id, outfit: string): 'clean' | 'worn' | 'dirty' {
  const h = wearOf(game, who)[outfit] ?? 0;
  return h >= DIRTY ? 'dirty' : h >= WORN ? 'worn' : 'clean';
}
/** Outfits someone has: everyday clothes, plus any outfit items they carry. */
export const ownedOutfits = (game: Game, who: Id): OutfitDef[] =>
  outfits(game)
    .all()
    .filter((o) => o.id === EVERYDAY || (game.char(who).inventory[o.id] ?? 0) > 0);

const clothesImpression: ImpressionDef = {
  id: 'clothes',
  apply(game, who, context) {
    // Everyday clothes, clean, ungroomed: neutral. (Residents are never tracked, so they stay neutral.)
    const o = outfits(game).get(wearing(game, who));
    let d = o?.fits[context] ?? 0;
    const state = outfitState(game, who, wearing(game, who));
    if (state !== 'clean') d += STATE_PENALTY[state][context];
    if (game.hasCondition(who, 'groomed')) d += GROOMED[context];
    return d;
  },
};

/** Where you can change: your own place, or a changing room (a public shower). */
const canChange = (ctx: { place: { owner?: Id; tags: string[] }; actor: { id: Id } }) =>
  ctx.place.owner === ctx.actor.id || ctx.place.tags.includes('public-shower');

export const style: ModDefinition = {
  id: 'style',
  name: 'Clothes & Grooming',
  version: '0.1.0',
  description: 'Outfits, laundry and grooming change first impressions, job interviews and dates.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    const reg = api.defineRegistry<OutfitDef>('outfits');
    for (const o of OUTFITS) reg.add(o);
    api.registry<ImpressionDef>('impressions').add(clothesImpression);
    api.condition({ id: 'groomed', label: 'Groomed', description: 'Hair done, looking sharp.', tone: 'good', mood: 3 });

    api.item({
      id: 'smart-shirt',
      label: 'A smart shirt and chinos',
      price: 45,
      tags: ['outfit', 'sold:clothes'],
      description: 'For interviews and anywhere you want to be taken seriously.',
    });
    api.item({
      id: 'gym-clothes',
      label: 'Gym clothes',
      price: 20,
      tags: ['outfit', 'sold:clothes'],
      description: 'Leggings or shorts and a sports top. Fine at the gym.',
    });
    api.item({
      id: 'going-out',
      label: 'A going-out outfit',
      price: 60,
      tags: ['outfit', 'sold:clothes'],
      description: 'For evenings, parties and dates.',
    });

    api.event<{ who: Id; outfit: string }>({
      id: 'style.wear',
      reduce(world, d) {
        world.characters[d.who]!.flags.wearing = d.outfit;
      },
    });
    api.event<{ who: Id; outfit: string; hours: number }>({
      id: 'style.worn',
      noise: true,
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const wear = { ...((c.flags.wear as Record<string, number> | undefined) ?? {}) };
        wear[d.outfit] = (wear[d.outfit] ?? 0) + d.hours;
        c.flags.wear = wear as Json;
      },
    });
    api.event<{ who: Id }>({
      id: 'style.washed',
      reduce(world, d) {
        delete world.characters[d.who]!.flags.wear;
      },
    });

    // Clothes wear with use while you're up and about (three times as fast working out at the gym).
    api.system({
      id: 'style.wear',
      every: 60,
      run(game) {
        const h = Math.floor(minuteOfDay(game.world.time) / 60);
        if (h < 7 || h >= 23) return;
        const p = game.char(game.world.playerId);
        const place = game.world.places[p.location];
        game.emit('style.worn', { who: p.id, outfit: wearing(game, p.id), hours: place?.tags.includes('gym') ? 3 : 1 });
      },
    });

    api.action({
      id: 'style.change',
      label: 'Change',
      category: 'Clothes',
      visible: canChange,
      variants: (ctx) =>
        ownedOutfits(ctx.game, ctx.actor.id)
          .filter((o) => o.id !== wearing(ctx.game, ctx.actor.id))
          .map((o) => {
            const state = outfitState(ctx.game, ctx.actor.id, o.id);
            return { key: o.id, label: `Change into ${o.wear}`, description: state === 'clean' ? undefined : `They're ${state}.` };
          }),
      minutes: 5,
      perform(ctx) {
        const o = outfits(ctx.game).require(ctx.variant!.key);
        ctx.game.emit('style.wear', { who: ctx.actor.id, outfit: o.id });
        ctx.game.narrate(`You change into ${o.wear}.`, 'info');
      },
    });

    api.action({
      id: 'style.laundry',
      label: 'Do your laundry',
      category: 'Clothes',
      description: `Wash and dry everything. ${'€'}${LAUNDRY_PRICE.toFixed(2)}.`,
      visible: (ctx) => ctx.place.tags.includes('laundry'),
      available(ctx) {
        const g = ctx.game;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (!Object.keys(wearOf(g, ctx.actor.id)).length) return 'Everything is clean.';
        if (g.stat(ctx.actor.id, MONEY) < LAUNDRY_PRICE) return "You can't afford it.";
        return true;
      },
      minutes: 90,
      perform(ctx) {
        pay(ctx.game, ctx.actor.id, -LAUNDRY_PRICE, { with: ctx.place.name, category: 'personal care', note: 'Laundry' });
        ctx.game.emit('style.washed', { who: ctx.actor.id });
        ctx.game.narrate(ctx.game.text('style.laundry'), 'info');
      },
    });
    api.text('style.laundry', [
      'Ninety minutes of watching your clothes go round, a dryer that eats coins, and a warm, clean-smelling bag to carry home.',
      'You fold everything on the long table while the radio plays. Clean clothes, finally.',
      'The machines hum. You read the notice board twice. Everything comes out clean.',
      'Socks, mysteriously one short. Everything else clean and warm.',
      'Wash, dry, fold. Simple, and oddly satisfying.',
    ]);

    api.action({
      id: 'style.groom',
      label: 'Get ready',
      category: 'Clothes',
      description: 'Hair, face, the works. Lasts the day.',
      visible: (ctx) => ctx.place.tags.includes('shower') && (ctx.place.owner === ctx.actor.id || ctx.place.tags.includes('public-shower')),
      available: (ctx) => (ctx.game.hasCondition(ctx.actor.id, 'groomed') ? "You're already looking sharp." : true),
      minutes: 15,
      perform(ctx) {
        ctx.game.addCondition(ctx.actor.id, 'groomed', GROOMED_HOURS);
        ctx.game.narrate(ctx.game.text('style.groom'), 'info');
      },
    });
    api.text('style.groom', [
      'You take your time in front of the mirror. You look like someone with their life together.',
      'A proper trim and a tidy-up. You look sharper.',
      'Ten minutes and a bit of care. The mirror approves.',
      'You make an effort, and it shows.',
      'Hair sorted, nails clean, shirt pressed. You feel ready for anything.',
    ]);

    // A new look (T-703): a box of dye and an hour at the bathroom mirror. Portraits are redrawn from the new look.
    api.action({
      id: 'style.hair',
      label: 'Change your hair',
      category: 'Clothes',
      listed: false,
      variants: (ctx) =>
        APPEARANCE.hair
          .filter((h) => h.value !== ((ctx.actor.flags.appearance as Record<string, string> | undefined)?.hair ?? APPEARANCE.hair[0].value))
          .map((h) => ({ key: h.value, label: `${h.label} (${money(HAIR_PRICE)})`, data: h.value })),
      available(ctx) {
        if (!ctx.place.tags.includes('shower') || ctx.place.owner !== ctx.actor.id) return 'Only at home, in front of the bathroom mirror.';
        if (ctx.game.stat(ctx.actor.id, MONEY) < HAIR_PRICE) return "You can't afford the dye.";
        return true;
      },
      minutes: 60,
      perform(ctx) {
        const hair = ctx.variant!.key;
        pay(ctx.game, ctx.actor.id, -HAIR_PRICE, { with: ctx.place.name, category: 'personal care', note: 'Haircut' });
        setAppearance(ctx.game, ctx.actor.id, { hair });
        ctx.game.narrate(
          `An hour, a towel you'll never get clean again, and a new you: ${APPEARANCE.hair.find((h) => h.value === hair)!.text}.`,
          'info',
        );
      },
    });
    api.panel({
      id: 'style.looks',
      slot: SLOTS.me,
      order: 60,
      render(game, ctx) {
        const me = game.char(ctx.viewer);
        const opts = game.options().filter((o) => o.actionId === 'style.hair');
        return {
          title: 'Your looks',
          blocks: [
            { type: 'text', text: `People who don't know you see ${me.descriptor === 'you' ? 'a new face' : me.descriptor}.` },
            {
              type: 'actions',
              label: 'Change your hair',
              actions: opts.map((o) => ({ label: o.label, key: o.key, enabled: o.enabled, reason: o.reason })),
            },
          ],
        };
      },
    });

    api.panel({
      id: 'style.wearing',
      slot: SLOTS.me,
      order: 45,
      render(game, ctx) {
        const id = wearing(game, ctx.viewer);
        const o = outfits(game).get(id);
        if (!o) return null;
        const state = outfitState(game, ctx.viewer, id);
        const text = `${o.wear.charAt(0).toUpperCase()}${o.wear.slice(1)}${state === 'clean' ? '' : ` (${state})`}`;
        return { title: 'Wearing', blocks: [{ type: 'text', text, tone: state === 'dirty' ? 'bad' : undefined }] };
      },
    });
  },
};
