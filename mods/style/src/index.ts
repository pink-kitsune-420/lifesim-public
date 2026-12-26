// Clothes and grooming (T-502): what you wear and how put-together you are change first impressions, interviews and
// dates, through core-life's `impressions` registry. Clothes wear out with use and need a laundrette.

import {
  registerGarmentPieces,
  migratePieceSurfaces,
  migratePieceLooks,
  indexGarments,
  indexShoulderBags,
  carriedSerial,
  garmentMoves,
  garmentPieces,
} from './garment-pieces';
export {
  garmentRooms,
  garmentDoorRoutes,
  garmentSurfaces,
  type GarmentSurface,
  recordPieceLook,
  type PieceLook,
  garmentMoves,
  garmentPieces,
  type PieceMove,
} from './garment-pieces';
import {
  alarmOf,
  anythingToWash,
  changeClothes,
  clothesOn,
  conditionOf,
  dirtOf,
  registerUpkeep,
  upkeepOf,
  upkeepWords,
  washAll,
  type Condition,
  type Dirt,
} from './upkeep';
export * from './upkeep';
import {
  money,
  SLOTS,
  type Game,
  type GarmentDef,
  type Id,
  type Json,
  type ModApi,
  type ModDefinition,
  type SavedOutfit,
  type WardrobeSlotDef,
  owns,
} from '@lifesim/engine';
import {
  APPEARANCE,
  containerItemCount,
  homeContainerId,
  homeStorageSummary,
  itemPhysical,
  MONEY,
  setAppearance,
  syncEncumbrance,
  type ImpressionContext,
  type ImpressionDef,
  type UsesWater,
  pay,
} from '@lifesim/mod-core-life';

export interface OutfitDef {
  /** Also the item id (except the everyday clothes everyone has). */
  id: string;
  /** "a going-out outfit": for "Change into ...". */
  wear: string;
  /** Change to the odds in each context. */
  fits: Partial<Record<ImpressionContext, number>>;
}

export const EVERYDAY = 'casual-clothes';
const LAUNDRY_PRICE = 4.5;
const HAIR_PRICE = 15;
const GROOMED_HOURS = 10;
const STATE_PENALTY: Record<'worn' | 'dirty', Record<ImpressionContext, number>> = {
  worn: { interview: -0.03, social: -0.03, date: -0.03 },
  dirty: { interview: -0.15, social: -0.08, date: -0.12 },
};
const CONDITION_PENALTY: Partial<Record<Condition, Record<ImpressionContext, number>>> = {
  threadbare: { interview: -0.06, social: -0.02, date: -0.05 },
  'falling apart': { interview: -0.18, social: -0.08, date: -0.14 },
};
const GROOMED: Record<ImpressionContext, number> = { interview: 0.05, social: 0.04, date: 0.06 };

const OUTFITS: OutfitDef[] = [
  { id: EVERYDAY, wear: 'jeans and a T-shirt', fits: {} },
  { id: 'smart-shirt', wear: 'a smart shirt and chinos', fits: { interview: 0.12, social: 0.02, date: 0.04 } },
  { id: 'gym-clothes', wear: 'gym clothes', fits: { interview: -0.15, social: -0.04, date: -0.08 } },
  { id: 'going-out', wear: 'a going-out outfit', fits: { interview: -0.05, social: 0.03, date: 0.12 } },
];

const outfits = (game: Game) => game.content.customRegistry<OutfitDef>('outfits')!;
export const wardrobeSlots = (game: Game) => game.content.customRegistry<WardrobeSlotDef>('wardrobe-slots');
export const garmentDefs = (game: Game) => game.content.customRegistry<GarmentDef>('garments');

export function registerGarment(api: ModApi, def: GarmentDef): void {
  api.registry<GarmentDef>('garments').add(def);
  if (def.price !== undefined) {
    api.item({
      id: def.id,
      label: def.label,
      price: def.price,
      tags: [...new Set(['garment', `slot:${def.slot}`, `sold:${def.soldAt ?? 'clothes'}`, ...(def.tags ?? [])])],
      description: def.description,
    });
  }
}

export const wearing = (game: Game, who: Id): string => (game.char(who).flags.wearing as string | undefined) ?? EVERYDAY;
export const wornSlots = (game: Game, who: Id): Record<string, string> => (game.char(who).flags.worn as Record<string, string> | undefined) ?? {};
export const savedOutfitsOf = (game: Game, who: Id): SavedOutfit[] =>
  (game.char(who).flags.savedOutfits as unknown as SavedOutfit[] | undefined) ?? [];
export const ownedGarments = (game: Game, who: Id): GarmentDef[] => {
  const reg = garmentDefs(game);
  if (!reg) return [];
  const me = game.char(who);
  const inv = me.inventory;
  const worn = new Set(Object.values(wornSlots(game, who)));
  const closetId = me.homeId && me.location === me.homeId ? homeContainerId(me.homeId, 'closet') : undefined;
  return reg.all().filter((g) => (inv[g.id] ?? 0) > 0 || worn.has(g.id) || (closetId ? containerItemCount(game, closetId, g.id) > 0 : false));
};

export function wardrobeWeatherProtection(game: Game, who: Id): Set<'rain' | 'cold'> {
  const out = new Set<'rain' | 'cold'>();
  const reg = garmentDefs(game);
  if (!reg) return out;
  for (const id of Object.values(wornSlots(game, who))) {
    const g = reg.get(id);
    for (const w of g?.weatherProtection ?? []) out.add(w);
  }
  return out;
}

export function describeWorn(game: Game, who: Id): string {
  const slots = wornSlots(game, who);
  const reg = garmentDefs(game);
  const slotDefs =
    wardrobeSlots(game)
      ?.all()
      .slice()
      .sort((a, b) => (a.order ?? 50) - (b.order ?? 50)) ?? [];
  const phrases: string[] = [];
  if (reg && Object.keys(slots).length) {
    const orderedIds = [...slotDefs.map((s) => s.id), ...Object.keys(slots).filter((k) => !slotDefs.some((s) => s.id === k))];
    for (const slotId of orderedIds) {
      const gId = slots[slotId];
      const g = gId ? reg.get(gId) : undefined;
      if (g) phrases.push(g.wear);
    }
  }
  if (phrases.length) {
    const joined = phrases.length === 1 ? phrases[0]! : phrases.slice(0, -1).join(', ') + ' and ' + phrases.at(-1)!;
    return joined.charAt(0).toUpperCase() + joined.slice(1);
  }
  const o = outfits(game).get(wearing(game, who));
  return o ? o.wear.charAt(0).toUpperCase() + o.wear.slice(1) : 'Everyday clothes';
}

/** How clean an outfit is: hours worn since its last wash. */
export const outfitState = (game: Game, who: Id, outfit: string): Dirt => dirtOf(upkeepOf(game, who, { id: outfit }));
/** Outfits someone has: everyday clothes, plus any outfit items they carry. */
export const ownedOutfits = (game: Game, who: Id): OutfitDef[] =>
  outfits(game)
    .all()
    .filter((o) => o.id === EVERYDAY || (game.char(who).inventory[o.id] ?? 0) > 0);

const ownedNames = (game: Game, who: Id): Id[] => ownedOutfits(game, who).map((o) => o.id);

const clothesImpression: ImpressionDef = {
  id: 'clothes',
  apply(game, who, context) {
    // Everyday clothes, clean, ungroomed: neutral. (Residents are never tracked, so they stay neutral.)
    const o = outfits(game).get(wearing(game, who));
    let d = o?.fits[context] ?? 0;
    const reg = garmentDefs(game);
    if (reg) {
      for (const id of Object.values(wornSlots(game, who))) {
        const g = reg.get(id);
        if (g?.fits?.[context]) d += g.fits[context]!;
      }
    }
    // The worst of what they have on is what gets noticed.
    const seen = clothesOn(game, who).map((c) => upkeepOf(game, who, c));
    d += Math.min(0, ...seen.map((u) => (dirtOf(u) === 'clean' ? 0 : STATE_PENALTY[dirtOf(u) as 'worn' | 'dirty'][context])));
    d += Math.min(0, ...seen.map((u) => CONDITION_PENALTY[conditionOf(u)]?.[context] ?? 0));
    d -= alarmOf(game, who) * (context === 'social' ? 0.15 : 0.3);
    if (game.hasCondition(who, 'groomed')) d += GROOMED[context];
    return d;
  },
};

/** Where you can change: your own place, or a changing room (a public shower). */
const canChange = (ctx: { place: { owner?: Id; tags: string[] }; actor: { id: Id } }) =>
  owns(ctx.place, ctx.actor.id) || ctx.place.tags.includes('public-shower');

export const style: ModDefinition = {
  id: 'style',
  name: 'Clothes & Grooming',
  version: '0.1.4',
  migrations: [
    {
      to: '0.1.1',
      describe: 'Assign stable garment serials to carried and stored clothing.',
      run(world, { content }) {
        indexGarments(world, content);
      },
    },
    {
      to: '0.1.2',
      describe: 'Retain numbered garments with optional individual looks.',
      run(world) {
        migratePieceLooks(world);
      },
    },
    {
      to: '0.1.3',
      describe: 'Keep existing room garments on the floor unless placed on a named surface.',
      run(world) {
        migratePieceSurfaces(world);
      },
    },
    {
      to: '0.1.4',
      describe: 'Number existing shoulder bags in inventory and storage.',
      run(world, { content }) {
        indexShoulderBags(world, content);
      },
    },
  ],
  description: 'Outfits, laundry and grooming change first impressions, job interviews and dates.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    const reg = api.defineRegistry<OutfitDef>('outfits');
    for (const o of OUTFITS) reg.add(o);
    const slotReg = api.defineRegistry<WardrobeSlotDef>('wardrobe-slots');
    for (const s of [
      { id: 'top', label: 'Top', order: 10 },
      { id: 'bottom', label: 'Bottom', order: 20 },
      { id: 'outerwear', label: 'Outerwear', order: 30, optional: true },
      { id: 'footwear', label: 'Footwear', order: 40 },
      { id: 'accessory', label: 'Accessory', order: 50, optional: true },
    ])
      slotReg.add(s);
    api.defineRegistry<GarmentDef>('garments');
    // Expanded modular garments across all 5 slots (universal & overridable by packs).
    const starterGarments: GarmentDef[] = [
      {
        id: 'crisp-shirt',
        slot: 'top',
        label: 'Crisp Button-Down',
        wear: 'a crisp button-down shirt',
        price: 35,
        description: 'Sharp cotton shirt for interviews and meetings.',
        fits: { interview: 0.08, social: 0.02 },
        pockets: { count: 1, maxSize: 'tiny' },
      },
      {
        id: 'knit-sweater',
        slot: 'top',
        label: 'Soft Knit Sweater',
        wear: 'a soft knit sweater',
        price: 32,
        description: 'Warm ribbed wool jumper.',
        fits: { social: 0.04, date: 0.04 },
        weatherProtection: ['cold'],
      },
      {
        id: 'vintage-tee',
        slot: 'top',
        label: 'Vintage Band Tee',
        wear: 'a faded vintage tee',
        price: 18,
        description: 'Soft, lived-in cotton T-shirt.',
        fits: { social: 0.03 },
      },
      {
        id: 'silk-shirt',
        slot: 'top',
        label: 'Evening Silk Shirt',
        wear: 'an evening silk shirt',
        price: 55,
        lasts: 0.6,
        description: 'Draped dark shirt for nights out.',
        fits: { date: 0.1, social: 0.03 },
      },
      {
        id: 'tailored-chinos',
        slot: 'bottom',
        label: 'Tailored Chinos',
        wear: 'dark tailored chinos',
        price: 42,
        description: 'Clean-cut trousers with neat hip pockets.',
        fits: { interview: 0.07, date: 0.03 },
        pockets: { count: 2, maxSize: 'small' },
      },
      {
        id: 'indigo-jeans',
        slot: 'bottom',
        label: 'Indigo Denim Jeans',
        wear: 'indigo denim jeans',
        price: 36,
        lasts: 2,
        description: 'Sturdy selvedge denim with deep everyday pockets.',
        fits: { social: 0.02 },
        pockets: { count: 2, maxSize: 'small' },
      },
      {
        id: 'cargo-pants',
        slot: 'bottom',
        label: 'Cargo Utility Pants',
        wear: 'olive cargo utility pants',
        price: 46,
        lasts: 1.8,
        description: 'Relaxed twill trousers with generous side pockets for daily errands.',
        fits: { interview: -0.04, social: 0.01 },
        pockets: { count: 4, maxSize: 'small' },
      },
      {
        id: 'running-leggings',
        slot: 'bottom',
        label: 'Athletic Leggings',
        wear: 'athletic leggings',
        price: 24,
        description: 'Stretchy, breathable gym trousers with a small key pocket.',
        fits: { interview: -0.06 },
        pockets: { count: 1, maxSize: 'tiny' },
      },
      {
        id: 'waterproof-parka',
        slot: 'outerwear',
        label: 'Waterproof Parka',
        wear: 'a waterproof parka',
        price: 75,
        lasts: 1.6,
        description: 'Sealed seams, deep hood, and roomy storm pockets for wet commutes.',
        fits: { social: 0.02 },
        weatherProtection: ['rain', 'cold'],
        pockets: { count: 3, maxSize: 'medium' },
      },
      {
        id: 'denim-jacket',
        slot: 'outerwear',
        label: 'Vintage Denim Jacket',
        wear: 'a vintage denim jacket',
        price: 58,
        lasts: 2.2,
        description: 'Broken-in indigo jacket with brass buttons and chest pockets.',
        fits: { social: 0.05, date: 0.05 },
        pockets: { count: 2, maxSize: 'small' },
      },
      {
        id: 'wool-coat',
        slot: 'outerwear',
        label: 'Tailored Wool Coat',
        wear: 'a tailored wool coat',
        price: 110,
        lasts: 1.8,
        description: 'Long charcoal overcoat with deep lined pockets.',
        fits: { interview: 0.1, date: 0.08 },
        weatherProtection: ['cold'],
        pockets: { count: 2, maxSize: 'medium' },
      },
      {
        id: 'chelsea-boots',
        slot: 'footwear',
        label: 'Leather Chelsea Boots',
        wear: 'leather Chelsea boots',
        price: 85,
        lasts: 2,
        description: 'Polished weather-resistant boots.',
        grip: 0.5,
        fits: { interview: 0.06, date: 0.06 },
        weatherProtection: ['rain'],
      },
      {
        id: 'everyday-sneakers',
        slot: 'footwear',
        label: 'Clean White Sneakers',
        wear: 'clean white sneakers',
        price: 45,
        description: 'Comfortable low-top trainers for city blocks.',
        fits: { social: 0.03 },
      },
      {
        id: 'silver-watch',
        slot: 'accessory',
        label: 'Silver Wristwatch',
        wear: 'a silver wristwatch',
        price: 65,
        lasts: 20,
        description: 'Minimalist analogue watch on a steel strap.',
        fits: { interview: 0.05, date: 0.04 },
      },
      {
        id: 'knit-beanie',
        slot: 'accessory',
        label: 'Warm Knit Beanie',
        wear: 'a warm knit beanie',
        price: 14,
        description: 'Keeps the harbour wind off your ears.',
        weatherProtection: ['cold'],
      },
    ];
    for (const g of starterGarments) registerGarment(api, g);
    registerGarmentPieces(api);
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
    api.event<{ who: Id; slot: string; garment: string | null }>({
      id: 'style.equip',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const worn = { ...((c.flags.worn as Record<string, string> | undefined) ?? {}) };
        if (d.garment) worn[d.slot] = d.garment;
        else delete worn[d.slot];
        c.flags.worn = worn as Json;
      },
    });
    api.event<{ who: Id; outfit: SavedOutfit }>({
      id: 'style.save-outfit',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const list = ((c.flags.savedOutfits as unknown as SavedOutfit[] | undefined) ?? []).filter((o) => o.id !== d.outfit.id);
        c.flags.savedOutfits = [...list, d.outfit] as unknown as Json;
      },
    });
    api.event<{ who: Id; id: string }>({
      id: 'style.delete-outfit',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const list = ((c.flags.savedOutfits as unknown as SavedOutfit[] | undefined) ?? []).filter((o) => o.id !== d.id);
        c.flags.savedOutfits = list as unknown as Json;
      },
    });
    api.event<{ who: Id; slots: Record<string, string> }>({
      id: 'style.wear-saved',
      reduce(world, d) {
        world.characters[d.who]!.flags.worn = { ...d.slots } as Json;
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

    registerUpkeep(api, ownedNames);

    api.action({
      id: 'style.change',
      label: 'Change',
      category: 'Clothes',
      visible: canChange,
      variants: (ctx) =>
        ownedOutfits(ctx.game, ctx.actor.id)
          .filter((o) => o.id !== wearing(ctx.game, ctx.actor.id))
          .map((o) => {
            const words = upkeepWords(ctx.game, upkeepOf(ctx.game, ctx.actor.id, { id: o.id }));
            return { key: o.id, label: `Change into ${o.wear}`, description: words ? `Condition: ${words}.` : undefined };
          }),
      minutes: 5,
      perform(ctx) {
        const o = outfits(ctx.game).require(ctx.variant!.key);
        ctx.game.narrate(`You change into ${o.wear}.`, 'info');
        changeClothes(ctx.game, ctx.actor.id, () => ctx.game.emit('style.wear', { who: ctx.actor.id, outfit: o.id }));
      },
    });

    api.registry<UsesWater>('uses-water').add({ id: 'style.laundry', litres: 40, drains: true });
    api.registry<UsesWater>('uses-water').add({ id: 'style.handwash', litres: 20, drains: true });
    api.action({
      id: 'style.laundry',
      label: 'Do your laundry',
      category: 'Clothes',
      get description() {
        return `Wash and dry everything. ${money(LAUNDRY_PRICE)}.`;
      },
      visible: (ctx) => ctx.place.tags.includes('laundry'),
      available(ctx) {
        const g = ctx.game;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        if (!anythingToWash(g, ctx.actor.id, ownedNames(g, ctx.actor.id))) return 'Everything is clean.';
        if (g.stat(ctx.actor.id, MONEY) < LAUNDRY_PRICE) return "You can't afford it.";
        return true;
      },
      minutes: 90,
      perform(ctx) {
        pay(ctx.game, ctx.actor.id, -LAUNDRY_PRICE, { with: ctx.place.name, category: 'personal care', note: 'Laundry' });
        washAll(ctx.game, ctx.actor.id, ownedNames(ctx.game, ctx.actor.id));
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
      visible: (ctx) => ctx.place.tags.includes('shower') && (owns(ctx.place, ctx.actor.id) || ctx.place.tags.includes('public-shower')),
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
        if (!ctx.place.tags.includes('shower') || !owns(ctx.place, ctx.actor.id)) return 'Only at home, in front of the bathroom mirror.';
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

    api.action({
      id: 'style.equip-garment',
      label: 'Equip garment',
      category: 'Clothes',
      listed: false,
      visible: (ctx) => !!ctx.actor.isPlayer && (garmentDefs(ctx.game)?.all().length ?? 0) > 0,
      variants(ctx) {
        const worn = wornSlots(ctx.game, ctx.actor.id);
        const list: { key: string; label: string; data: Json }[] = [];
        for (const g of ownedGarments(ctx.game, ctx.actor.id)) {
          if (worn[g.slot] === g.id) {
            list.push({ key: `unequip:${g.slot}`, label: `Take off ${g.wear}`, data: { slot: g.slot, garment: null } });
          } else {
            list.push({ key: `equip:${g.id}`, label: `Wear ${g.wear}`, data: { slot: g.slot, garment: g.id } });
          }
        }
        return list;
      },
      available: (ctx) => (canChange(ctx) ? true : 'Change at home or in a changing room.'),
      minutes: 2,
      perform(ctx) {
        const { slot, garment } = ctx.variant!.data as { slot: string; garment: string | null };
        const me = ctx.actor;
        const closetId = me.homeId && me.location === me.homeId ? homeContainerId(me.homeId, 'closet') : undefined;
        const prev = wornSlots(ctx.game, me.id)[slot];
        if (garment && ctx.game.has(me.id, garment) < 1 && closetId && containerItemCount(ctx.game, closetId, garment) > 0) {
          ctx.game.emit('storage.transfer', { who: me.id, from: closetId, to: 'person', item: garment, qty: 1 });
        }
        changeClothes(ctx.game, me.id, () => ctx.game.emit('style.equip', { who: me.id, slot, garment }));
        if (prev && prev !== garment && closetId && ctx.game.has(me.id, prev) > 0) {
          ctx.game.emit('storage.transfer', {
            who: me.id,
            from: 'person',
            to: closetId,
            item: prev,
            qty: 1,
            wornSerial: carriedSerial(ctx.game, me.id, prev),
          });
        }
        syncEncumbrance(ctx.game, me.id);
        const def = garment ? garmentDefs(ctx.game)?.get(garment) : undefined;
        ctx.game.narrate(def ? `You put on ${def.wear}.` : 'You take that off.', 'info');
      },
    });

    api.action({
      id: 'style.wear-saved',
      label: 'Wear saved outfit',
      category: 'Clothes',
      visible: (ctx) => canChange(ctx) && savedOutfitsOf(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) =>
        savedOutfitsOf(ctx.game, ctx.actor.id).map((o) => ({
          key: o.id,
          label: `Wear outfit: ${o.name}`,
          data: o.id,
        })),
      minutes: 3,
      perform(ctx) {
        const found = savedOutfitsOf(ctx.game, ctx.actor.id).find((o) => o.id === ctx.variant!.key);
        if (!found) return;
        const slots: Record<string, string> = {};
        const me = ctx.actor;
        const closet = me.homeId && me.location === me.homeId ? homeContainerId(me.homeId, 'closet') : undefined;
        for (const [slot, item] of Object.entries(found.slots)) {
          if (garmentDefs(ctx.game)?.get(item)?.slot !== slot) continue;
          if (!ctx.game.has(me.id, item) && closet && containerItemCount(ctx.game, closet, item) > 0)
            ctx.game.emit('storage.transfer', { who: me.id, from: closet, to: 'person', item, qty: 1 });
          if (ctx.game.has(me.id, item) > 0) slots[slot] = item;
        }
        changeClothes(ctx.game, ctx.actor.id, () => ctx.game.emit('style.wear-saved', { who: ctx.actor.id, slots }));
        syncEncumbrance(ctx.game, ctx.actor.id);
        ctx.game.narrate(`You change into your “${found.name}” outfit.`, 'info');
      },
    });

    api.panel({
      id: 'style.wearing',
      slot: SLOTS.me,
      order: 45,
      render(game, ctx) {
        const on = clothesOn(game, ctx.viewer).map((c) => ({ c, u: upkeepOf(game, ctx.viewer, c) }));
        const items = on.flatMap(({ c, u }) => {
          const words = upkeepWords(game, u);
          const def = garmentDefs(game)?.get(c.id) ?? outfits(game).get(c.id);
          const bad = dirtOf(u) === 'dirty' || u.wear >= 70;
          return words && def ? [{ text: def.wear, note: words, tone: bad ? ('bad' as const) : ('warn' as const) }] : [];
        });
        return {
          title: 'Wearing',
          blocks: [{ type: 'text', text: describeWorn(game, ctx.viewer) }, ...(items.length ? [{ type: 'list' as const, items }] : [])],
        };
      },
    });
  },
};

/** An ephemeral proposal bound to this game, actor, slot and stock. Never
 * persist it in appearance data. Inventory counts are fungible, so offer
 * this shortcut only for a single identifiable piece. */
export function planStudioGarment(game: Game, item: Id, wear: boolean, floor = false) {
  const def = garmentDefs(game)?.get(item);
  const player = game.player;
  if (!def || !player.isPlayer) return;
  const previous = wornSlots(game, player.id)[def.slot];
  const pieces = garmentPieces(game).filter((p) => p.item === item);
  const placed = pieces.filter((p) => p.kind === 'floor' && !p.support);
  const candidates = pieces.filter((p) => p.kind === 'person');
  if ((floor && !wear) || (wear && placed.length && !candidates.length)) {
    const source = wear ? placed : candidates;
    if (source.length !== 1 || (!wear && placed.length)) return;
    const option = garmentMoves(game).find(
      (o) => o.move.serial === source[0]!.serial && !o.move.surface && o.move.mode === (wear ? 'wear' : 'place'),
    );
    if (!option) return;
    return {
      game,
      item,
      wear,
      floor,
      stamp: option.key,
      key: option.key,
      reason: option.enabled ? undefined : (option.reason ?? 'Unavailable'),
      minutes: option.minutes,
      label: def.label + ' #' + source[0]!.serial,
      destination: wear ? 'pick up and wear' : 'place on home floor',
    };
  }
  if ((previous === item) === wear) return;
  const carried = game.has(player.id, item);
  const home = player.homeId;
  const stored = home ? containerItemCount(game, homeContainerId(home, 'closet'), item) : 0;
  if (!carried && !stored) return;
  const variant = wear ? 'equip:' + item : 'unequip:' + def.slot;
  const option = game.options(player.id, { action: 'style.equip-garment' }).find((o) => o.variant === variant);
  if (!option) return;
  let reason = option.enabled ? undefined : (option.reason ?? 'Cannot change here.');
  if (wear && previous) reason = 'Remove the other garment in Wardrobe first.';
  if (carried + stored !== 1 || (!wear && !carried)) reason = 'Choose the item in Wardrobe first.';
  const toCloset = !wear && home && player.location === home;
  if (toCloset) {
    const info = homeStorageSummary(game, player.id).find((h) => h.kind === 'closet');
    const entry = game.content.items.get(item);
    if (!entry || !info || info.usedSlots + itemPhysical(entry).slots > info.capacity + 0.001) reason = 'Make space in your home closet first.';
  }
  const key = option.key;
  const minutes = option.totalMinutes ?? option.minutes;
  const stamp = JSON.stringify([player.id, player.location, home, previous, item, wear, carried, stored, key, minutes, game.log.length]);
  return {
    game,
    item,
    wear,
    floor,
    stamp,
    key,
    reason,
    minutes,
    label: def.label,
    destination: wear ? 'wear' : toCloset ? 'store in closet' : 'carry',
  };
}
export type StudioGarmentPlan = NonNullable<ReturnType<typeof planStudioGarment>>;
export function applyStudioGarment(game: Game, plan: StudioGarmentPlan) {
  const fresh = planStudioGarment(game, plan.item, plan.wear, plan.floor);
  if (game !== plan.game || !fresh || fresh.stamp !== plan.stamp) return 'Wardrobe changed. Review the item again.';
  if (plan.reason || fresh.reason) return fresh.reason ?? plan.reason;
  const result = game.perform(fresh.key);
  return result.ok ? undefined : (result.reason ?? 'Could not change clothing.');
}
