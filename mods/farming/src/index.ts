// Growing things: beds to dig, sow, water, weed and pick, seed to buy, and the farm's own fields to lend a hand in.
// Setting-free: cottages and farms have beds by their tags, and a setting lists others in the `growing-places` registry.
import {
  money,
  SLOTS,
  type ActionCtx,
  type ActionVariant,
  type Game,
  type Id,
  type ModDefinition,
  type Panel,
  type RecipeDef,
} from '@lifesim/engine';
import { pay, registerActionCategory, say, worldPositionOf, type LivingActDef, type TradeGoods, MONEY } from '@lifesim/mod-core-life';
import {
  bedsAt,
  bedsHere,
  bedState,
  cropOf,
  daysLeft,
  dayOn,
  emptied,
  growingPlace,
  MOST_BEDS,
  newBed,
  ownBeds,
  paceOf,
  placeOfBed,
  saveBeds,
  savedBeds,
  spotHere,
  waterIn,
  yardBed,
  yieldOf,
  type Bed,
  type GrowingPlace,
} from './beds';
import { CROPS, GARDEN_TOOLS, PRODUCE, RAISED_BED, seedItem, seedOf, type CropKind } from './crops';
import { fieldNow, fieldWork } from './fields';

export * from './beds';
export * from './crops';
export * from './fields';

/**
 * Residents tend public, unowned crop beds once per morning. Player-owned homes, places, and beds
 * (`bed.own`, `bed.home`, or `bed.by` belonging to a player) are strictly skipped. Never touches `game.rng`.
 */
export function npcTendPublicBeds(game: Game): number {
  const playerIds = new Set(
    Object.values(game.world.characters)
      .filter((c) => c.isPlayer)
      .map((c) => c.id),
  );
  const playerHomes = new Set(
    Object.values(game.world.characters)
      .filter((c) => c.isPlayer && c.homeId)
      .map((c) => c.homeId!),
  );
  const updates: Bed[] = [];
  for (const place of Object.values(game.world.places)) {
    if (!place.public || place.tags.includes('home') || playerHomes.has(place.id)) continue;
    if (place.owner && playerIds.has(place.owner)) continue;
    for (const bed of bedsAt(game, place.id)) {
      if (!bed.crop || bed.dead) continue;
      if (bed.own || bed.home || (bed.by && playerIds.has(bed.by))) continue;
      if (bed.water >= 60 && bed.weeds < 25) continue;
      updates.push({
        ...bed,
        water: Math.max(bed.water, 85),
        weeds: Math.max(0, bed.weeds - 30),
      });
    }
  }
  saveBeds(game, updates);
  return updates.length;
}

const RECIPES: readonly RecipeDef[] = [
  { id: 'recipe.garden-pottage', label: 'Garden Pottage', category: 'Dinner', description: 'Barley, cabbage and carrots, cooked until they agree with each other.', ingredients: { 'barley-sheaf': 1, cabbage: 1, carrot: 2 }, appliance: 'appliance:stovetop', minutes: 40, difficulty: 12, food: 58, fun: 7, energy: 6, portions: 2, dishes: 1 },
  { id: 'recipe.pumpkin-soup', label: 'Pumpkin Soup', category: 'Dinner', description: 'Thick, orange and enough for tomorrow.', ingredients: { pumpkin: 1, 'ing.onions': 1 }, appliance: 'appliance:stovetop', minutes: 35, difficulty: 18, food: 52, fun: 9, energy: 5, portions: 3, dishes: 1 },
  { id: 'recipe.peas-and-beans', label: 'Buttered Beans & Peas', category: 'Lunch', description: 'Picked, shelled and in the pan inside the hour.', ingredients: { 'runner-beans': 1, 'garden-peas': 1 }, appliance: 'appliance:stovetop', minutes: 15, difficulty: 10, food: 36, fun: 7, energy: 4, portions: 1, dishes: 1 },
]; // prettier-ignore

const some = (n: number, word: string) => (n === 1 ? `a ${word}` : `${n} ${word}s`);
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : (parts[0] ?? ''));

export const farming: ModDefinition = {
  id: 'farming',
  name: 'Farming',
  version: '0.1.0',
  description: 'Beds to sow, water, weed and pick, fields that turn with the season, and a market for what you grow.',
  requires: { 'core-life': '^0.3.2' },
  optional: { animals: '^0.1.0', weather: '^0.2.0' },
  tags: ['countryside'],
  setup(api) {
    const kinds = api.defineRegistry<CropKind>('crops');
    api.defineRegistry<GrowingPlace>('growing-places');
    for (const c of CROPS) kinds.add(c);
    for (const i of [...CROPS.map(seedItem), ...PRODUCE, ...GARDEN_TOOLS]) if (!api.content.items.has(i.id)) api.item(i);
    const goods = api.registry<TradeGoods>('trade-goods');
    const buyers = ['shop:groceries', 'market'];
    for (const id of new Set([...CROPS.flatMap((c) => c.yields.map((y) => y.item)), 'fresh-milk', 'raw-wool', 'ing.eggs'])) goods.add({ id, buyers });
    for (const r of RECIPES) api.registry<RecipeDef>('recipes').add(r);
    registerActionCategory(api, { id: 'Farming', group: 'living', order: 123, description: 'Sowing, looking after and picking what you grow' });
    api.worldOption({
      id: 'farming.pace',
      label: 'How fast things grow',
      type: 'select',
      default: 'story',
      anytime: true,
      description: 'Real seasons are long. The shortest pace brings in a crop in one to two weeks.',
      options: [
        { value: 'story', label: 'A week or two' },
        { value: 'slow', label: 'A month or so' },
        { value: 'real', label: 'As long as it really takes' },
      ],
    });
    api.stat({
      id: 'skill.growing',
      label: 'Growing',
      kind: 'skill',
      skill: { category: 'Professional' },
      min: 0,
      max: 100,
      initial: 5,
      format: 'level',
    });
    api.event<{ beds: Bed[]; gone?: Id[] }>({
      id: 'farming.beds',
      noise: true,
      reduce(world, d) {
        const all = { ...savedBeds(world) };
        for (const b of d.beds) all[b.id] = b;
        for (const id of d.gone ?? []) delete all[id];
        world.flags.beds = all as never;
      },
    });
    api.system({
      id: 'farming.morning',
      every: 1440,
      // After the day's weather is settled.
      offset: 345,
      run(game) {
        const weather = (game.world.flags.weather as { id?: string } | undefined)?.id;
        const pace = paceOf(game);
        const next = Object.values(savedBeds(game.world)).flatMap((b) => {
          const crop = cropOf(game, b);
          return crop && !b.dead ? [{ was: b, now: dayOn(b, crop, weather, pace), crop }] : [];
        });
        saveBeds(
          game,
          next.map((n) => n.now),
        );
        const names = (l: typeof next) => list([...new Set(l.map((n) => n.crop.label.toLowerCase()))]);
        game.each((me) => {
          const mine = next.filter((n) => n.was.by === me);
          const ready = mine.filter((n) => n.now.growth >= 1 && n.was.growth < 1);
          const lost = mine.filter((n) => n.now.dead);
          const dry = mine.filter((n) => !n.now.dead && n.now.growth < 1 && n.now.water < 12 && n.was.water >= 12 && weather !== 'rain');
          if (ready.length) game.narrate(`Ready to pick: ${names(ready)}.`, 'good');
          if (lost.length) game.narrate(`Lost to neglect: ${names(lost)}.`, 'warn');
          if (dry.length) game.narrate(`The soil is bone dry: ${names(dry)}.`, 'warn');
        });
      },
    });
    api.registry<LivingActDef>('living-acts').add({
      id: 'farming.npc-garden',
      label: 'tending herbs & flowers',
      tags: ['garden', 'yard', 'relax', 'social'],
      motion: 'gardening',
      weight: (c) =>
        !c.who.isPlayer && c.minute >= 420 && c.minute <= 1020 && c.place.tags.some((t) => t === 'farm' || t === 'cottage' || t === 'park') ? 3 : 0,
    });
    api.system({
      id: 'farming.npc-tend',
      every: 1440,
      offset: 480,
      run(game) {
        npcTendPublicBeds(game);
      },
    });

    const mine = (ctx: ActionCtx) => bedsHere(ctx.game, ctx.actor.id);
    const visible = (ctx: ActionCtx) => !!ctx.actor.isPlayer && mine(ctx).length > 0;
    /** One choice for each bed that wants it, and one for them all. */
    const each = (ctx: ActionCtx, wants: (b: Bed) => boolean, verb: string, all: string): ActionVariant[] => {
      const beds = mine(ctx).filter(wants);
      const variants = beds.map((b) => ({ key: b.id, label: `${verb} the ${cropOf(ctx.game, b)?.label.toLowerCase() ?? 'empty bed'}` }));
      return beds.length > 1 ? [{ key: 'all', label: `${all} (${beds.length} beds)` }, ...variants] : variants;
    };
    const chosen = (ctx: ActionCtx, wants: (b: Bed) => boolean) =>
      mine(ctx).filter((b) => wants(b) && (ctx.variant?.key === 'all' || ctx.variant?.key === b.id));
    const work = (game: Game, who: Id, m: number, effort: number, learn: number) =>
      game.addStats(who, {
        'need.energy': (-effort * m) / 60,
        'need.hygiene': (-10 * m) / 60,
        'need.fun': (3 * m) / 60,
        'skill.growing': (Math.max(0.4, learn - game.stat(who, 'skill.growing') / 40) * m) / 60,
      });
    /** Digging fills a tin with worms, in worlds where somebody wants them. */
    const worms = (game: Game, who: Id) => {
      if (game.content.items.has('worms') && !game.has(who, 'worms') && game.rng.next() < 0.6) game.give(who, 'worms', 1);
    };
    const tired = (ctx: ActionCtx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 8 ? 'You are too tired to dig.' : true);
    const base = { category: 'Farming' } as const;

    api.action({
      ...base,
      id: 'farming.sow',
      label: 'Sow a bed',
      primary: true,
      visible: (ctx) => visible(ctx) && mine(ctx).some((b) => !b.crop),
      variants: (ctx) =>
        kinds
          .all()
          .filter((c) => ctx.game.has(ctx.actor.id, seedOf(c.id)))
          .map((c) => ({ key: c.id, label: `Sow ${c.label.toLowerCase()}`, description: `Ready in about ${c.days * paceOf(ctx.game)} days.` })),
      available: tired,
      minutes: 20,
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 14, 5),
      perform(ctx) {
        const { game, actor } = ctx;
        const bed = mine(ctx).find((b) => !b.crop);
        const crop = kinds.get(ctx.variant?.key ?? '');
        if (!bed || !crop) return;
        game.give(actor.id, seedOf(crop.id), -1);
        saveBeds(game, [{ ...emptied(bed), crop: crop.id, water: Math.max(55, bed.water), by: actor.id }]);
        worms(game, actor.id);
        game.narrate(say(game, 'farming.sow', { crop: crop.label.toLowerCase() }, { who: actor.id }), 'good');
      },
    });

    const thirsty = (g: Game) => (b: Bed) => !!b.crop && !b.dead && waterIn(g, b) < 75;
    api.action({
      ...base,
      id: 'farming.water',
      label: 'Water the beds',
      visible: (ctx) => visible(ctx) && mine(ctx).some(thirsty(ctx.game)),
      variants: (ctx) => each(ctx, thirsty(ctx.game), 'Water', 'Water everything'),
      minutes: (ctx) => Math.max(5, 4 * chosen(ctx, thirsty(ctx.game)).length),
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 8, 3),
      perform(ctx) {
        saveBeds(
          ctx.game,
          chosen(ctx, thirsty(ctx.game)).map((b) => ({ ...b, water: 100 })),
        );
        ctx.game.narrate(say(ctx.game, 'farming.water', {}, { who: ctx.actor.id }), 'good');
      },
    });

    const weedy = (b: Bed) => !!b.crop && !b.dead && b.weeds >= 12;
    api.action({
      ...base,
      id: 'farming.weed',
      label: 'Pull up weeds',
      visible: (ctx) => visible(ctx) && mine(ctx).some(weedy),
      variants: (ctx) => each(ctx, weedy, 'Weed', 'Weed everything'),
      available: tired,
      minutes: (ctx) => Math.max(5, 7 * chosen(ctx, weedy).length),
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 11, 4),
      perform(ctx) {
        saveBeds(
          ctx.game,
          chosen(ctx, weedy).map((b) => ({ ...b, weeds: 0 })),
        );
        ctx.game.narrate(say(ctx.game, 'farming.weed', {}, { who: ctx.actor.id }), 'good');
      },
    });

    const ripe = (b: Bed) => !!b.crop && !b.dead && b.growth >= 1;
    api.action({
      ...base,
      id: 'farming.harvest',
      label: 'Bring in the harvest',
      primary: true,
      visible: (ctx) => visible(ctx) && mine(ctx).some(ripe),
      variants: (ctx) => each(ctx, ripe, 'Pick', 'Pick everything'),
      available: tired,
      minutes: (ctx) => Math.max(10, 10 * chosen(ctx, ripe).length),
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 13, 5),
      perform(ctx) {
        const { game, actor } = ctx;
        const got = new Map<Id, number>();
        let kept = 0;
        const next = chosen(ctx, ripe).map((b): Bed => {
          const crop = cropOf(game, b)!;
          const share = growingPlace(game, placeOfBed(b.id))?.share ?? 0;
          for (const y of yieldOf(game, b, actor.id)) {
            const theirs = Math.floor(y.qty * share);
            kept += theirs;
            got.set(y.item, (got.get(y.item) ?? 0) + y.qty - theirs);
          }
          // What is picked grows back partway; what is pulled up leaves an empty bed.
          const { ripe: _ripe, ...rest } = b;
          return crop.again ? { ...rest, growth: Math.round((1 - crop.again / crop.days) * 1000) / 1000 } : emptied(b);
        });
        saveBeds(game, next);
        for (const [item, qty] of got) game.give(actor.id, item, qty);
        const what = list([...got].map(([item, n]) => `${game.content.items.get(item)?.label.toLowerCase() ?? item}${n > 1 ? ` ×${n}` : ''}`));
        game.narrate(
          `${say(game, 'farming.harvest', {}, { who: actor.id })} You have ${what}.${kept ? ' The rest is for the use of the land.' : ''}`,
          'good',
        );
      },
    });

    const fertilizable = (b: Bed) => !b.dead;
    const findFertilizer = (game: Game, who: Id): Id | undefined =>
      Object.entries(game.char(who).inventory).find(([id, n]) => n > 0 && game.content.items.get(id)?.tags.includes('fertilizer'))?.[0];
    api.action({
      ...base,
      id: 'farming.fertilize',
      label: 'Spread compost fertilizer',
      description: 'Top-dress a bed with cured compost to speed growth (+35%) and boost harvest yield (+35%) for 5 days.',
      visible: (ctx) => visible(ctx) && !!findFertilizer(ctx.game, ctx.actor.id) && mine(ctx).some(fertilizable),
      variants: (ctx) => each(ctx, fertilizable, 'Fertilize', 'Fertilize everything'),
      minutes: 12,
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 9, 4),
      perform(ctx) {
        const fertId = findFertilizer(ctx.game, ctx.actor.id);
        const beds = chosen(ctx, fertilizable);
        if (!fertId || !beds.length) return;
        ctx.game.give(ctx.actor.id, fertId, -1);
        saveBeds(
          ctx.game,
          beds.map((b) => ({ ...b, fertilized: 5, fertility: 100 })),
        );
        ctx.game.narrate(`You work rich compost fertilizer into ${beds.length === 1 ? 'the bed' : `${beds.length} beds`}.`, 'good');
      },
    });

    api.action({
      ...base,
      id: 'farming.clear',
      label: 'Dig a bed over',
      visible: (ctx) => visible(ctx) && mine(ctx).some((b) => b.crop),
      variants: (ctx) =>
        mine(ctx).flatMap((b) =>
          b.crop ? [{ key: b.id, label: `Dig up the ${b.dead ? 'dead ' : ''}${cropOf(ctx.game, b)?.label.toLowerCase() ?? 'bed'}` }] : [],
        ),
      available: tired,
      minutes: 10,
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 14, 2),
      perform(ctx) {
        saveBeds(ctx.game, chosen(ctx, (b) => !!b.crop).map(emptied));
        worms(ctx.game, ctx.actor.id);
        ctx.game.narrate('You turn it all under. It will do the soil good.', 'info');
      },
    });

    // What is left standing gives next year's seed.
    const seeding = (g: Game) => (b: Bed) => ripe(b) && g.content.items.has(seedOf(b.crop!));
    api.action({
      ...base,
      id: 'farming.seed',
      label: 'Let a bed go to seed',
      visible: (ctx) => visible(ctx) && mine(ctx).some(seeding(ctx.game)),
      variants: (ctx) =>
        mine(ctx)
          .filter(seeding(ctx.game))
          .map((b) => ({
            key: b.id,
            label: `Save seed from the ${cropOf(ctx.game, b)!.label.toLowerCase()}`,
            description: 'Three beds’ worth of seed instead of a harvest.',
          })),
      available: tired,
      minutes: 25,
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 6, 5),
      perform(ctx) {
        const { game, actor } = ctx;
        const [bed] = chosen(ctx, seeding(game));
        if (!bed) return;
        const crop = cropOf(game, bed)!;
        game.give(actor.id, seedOf(crop.id), 3);
        saveBeds(game, [emptied(bed)]);
        game.narrate(say(game, 'farming.seed', { crop: crop.label.toLowerCase() }, { who: actor.id }), 'good');
      },
    });

    // A garden of your own.
    const digger = (ctx: ActionCtx) =>
      Object.entries(ctx.actor.inventory).some(([id, n]) => n > 0 && !!ctx.game.content.items.get(id)?.tags.includes('tool:digging'));
    const atHome = (ctx: ActionCtx) => ctx.actor.homeId === ctx.actor.location && worldPositionOf(ctx.game.world, ctx.actor.id)?.room !== null;
    const ways = (ctx: ActionCtx): ActionVariant[] => {
      const spot = spotHere(ctx.game, ctx.actor.id);
      // From indoors it goes outside the front door.
      if (!spot && atHome(ctx) && ctx.game.has(ctx.actor.id, RAISED_BED)) return [{ key: 'yard', label: 'Set up a raised bed outside your door' }];
      if (!spot) return [];
      return [
        ...(digger(ctx) && spot.soft ? [{ key: 'dig', label: 'Dig a bed here' }] : []),
        ...(ctx.game.has(ctx.actor.id, RAISED_BED) ? [{ key: 'raised', label: 'Set down a raised bed here' }] : []),
      ];
    };
    api.action({
      ...base,
      id: 'farming.make',
      label: 'Make a garden bed',
      visible: (ctx) => !!ctx.actor.isPlayer && ways(ctx).length > 0,
      variants: ways,
      available(ctx) {
        if (ownBeds(ctx.game.world).filter((b) => b.own === ctx.actor.id).length >= MOST_BEDS)
          return 'You have as many beds as one person can keep up with.';
        return ctx.game.stat(ctx.actor.id, 'need.energy') < 15 ? 'You are too tired to dig.' : true;
      },
      minutes: (ctx) => (ctx.variant?.key === 'dig' ? 60 : 25),
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 18, 4),
      perform(ctx) {
        const { game, actor } = ctx;
        const spot = spotHere(game, actor.id);
        const raised = ctx.variant?.key !== 'dig';
        if (!ways(ctx).some((w) => w.key === ctx.variant?.key)) return;
        if (raised) game.give(actor.id, RAISED_BED, -1);
        else worms(game, actor.id);
        saveBeds(game, [spot ? newBed(actor.id, spot, actor.homeId, raised) : yardBed(game, actor.id, actor.homeId!)]);
        game.narrate(say(game, raised ? 'farming.raised' : 'farming.dig', {}, { who: actor.id }), 'good');
      },
    });
    const undone = (ctx: ActionCtx) => mine(ctx).filter((b) => b.own === ctx.actor.id && !b.crop);
    api.action({
      ...base,
      id: 'farming.unmake',
      label: 'Do away with a bed',
      visible: (ctx) => !!ctx.actor.isPlayer && undone(ctx).length > 0,
      variants: (ctx) => undone(ctx).map((b) => ({ key: b.id, label: b.raised ? 'Take the raised bed up' : 'Turf the empty bed over' })),
      minutes: 20,
      perform(ctx) {
        const bed = undone(ctx).find((b) => b.id === ctx.variant?.key);
        if (!bed) return;
        ctx.game.emit('farming.beds', { beds: [], gone: [bed.id] });
        if (bed.raised) ctx.game.give(ctx.actor.id, RAISED_BED, 1);
        ctx.game.narrate(
          bed.raised ? 'You tip the earth out and carry the boards off.' : 'You lay the turf back and tread it down. By next month nobody will know.',
          'info',
        );
      },
    });

    // Seed, wherever food is sold and on farms.
    const seeds = (game: Game): CropKind[] => {
      const only = (game.content.customRegistry<GrowingPlace>('growing-places')?.all() ?? []).flatMap((p) => p.crops ?? []);
      return kinds.all().filter((c) => !c.wild && (!only.length || only.includes(c.id)));
    };
    api.action({
      id: 'farming.buy-seed',
      label: 'Buy seed',
      category: 'Shop',
      visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.tags.some((t) => t === 'shop:groceries' || t === 'farm'),
      variants: (ctx) =>
        seeds(ctx.game).map((c) => ({ key: c.id, label: `${c.label} seed (${money(c.seedPrice)})`, description: seedItem(c).description! })),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        return ctx.game.stat(ctx.actor.id, MONEY) < kinds.require(ctx.variant!.key).seedPrice ? "You can't afford it." : true;
      },
      minutes: 5,
      perform(ctx) {
        const c = kinds.require(ctx.variant!.key);
        pay(ctx.game, ctx.actor.id, -c.seedPrice, { with: ctx.place.name, category: 'shopping', note: `${c.label} seed` });
        ctx.game.give(ctx.actor.id, seedOf(c.id), 1);
        ctx.game.narrate(`A twist of paper with ${c.label.toLowerCase()} seed in it: enough for one bed.`, 'info');
      },
    });

    // The farm's own fields.
    const day = (g: Game) => Math.floor(g.world.time / 1440);
    api.action({
      ...base,
      id: 'farming.help',
      label: 'Help in the fields',
      visible: (ctx) => !!ctx.actor.isPlayer && ctx.place.tags.includes('farm'),
      variants(ctx) {
        const job = fieldWork(ctx.game, ctx.place.id);
        const crop = kinds.get(fieldNow(ctx.game, ctx.place.id).crop)?.label.toLowerCase() ?? 'corn';
        const label = {
          sowing: `Sow the ${crop}`,
          weeding: `Hoe between the ${crop}`,
          harvest: `Bring in the ${crop}`,
          gleaning: `Glean after the ${crop}`,
        }[job];
        return [
          { key: job, label, description: job === 'harvest' ? 'Two hours with everyone else, for a share.' : 'Two hours, for a little grain.' },
        ];
      },
      available(ctx) {
        const m = ctx.world.time % 1440;
        if (m < 330 || m > 1230) return 'Nobody is in the fields at this hour.';
        if (ctx.actor.flags.fieldDay === day(ctx.game)) return 'You have done your bit for today.';
        return ctx.game.stat(ctx.actor.id, 'need.energy') < 25 ? 'You are too tired for a morning in the fields.' : true;
      },
      minutes: 120,
      tick: (ctx, m) => work(ctx.game, ctx.actor.id, m, 11, 5),
      perform(ctx) {
        const { game, actor } = ctx;
        const job = ctx.variant!.key;
        game.setFlag(actor.id, 'fieldDay', day(game));
        const { crop } = fieldNow(game, ctx.place.id);
        const pays = kinds.get(crop)?.yields ?? [];
        const n = job === 'harvest' ? 3 : 1;
        for (const y of pays) if (game.content.items.has(y.item)) game.give(actor.id, y.item, Math.min(n, y.qty));
        game.narrate(say(game, `farming.help.${job}`, {}, { who: actor.id }), 'good');
      },
    });

    api.text('farming.sow', [
      'You break the soil, rake it fine and sow {crop} in a line that is very nearly straight.',
      'A drill, a trickle of {crop} seed, a pat with the back of the rake.',
      'You sow the {crop} and stand there a moment, as if it might come up now.',
    ]);
    api.text('farming.water', [
      'The soil goes dark and drinks it down.',
      'Can after can, until it stops sinking straight in.',
      'You water at the roots, slowly. Everything looks a little taller already.',
    ]);
    api.text('farming.weed', [
      'They come up with a small tearing sound, roots and all. Very satisfying.',
      'You work along on your knees and look back at clean soil.',
      'Most of them were weeds. You are nearly sure.',
    ]);
    api.text('farming.harvest', [
      'You did that. Out of dirt.',
      'It smells of earth and green, and so do you.',
      'Your basket is heavier than you expected, and so are your arms.',
    ]);
    api.text('farming.help.sowing', ['You walk the furrows with a bag of seed at your hip, throwing in time with your steps.']);
    api.text('farming.help.weeding', ['Up one row and down the next with a hoe. The field does not look smaller, but you look browner.']);
    api.text('farming.help.harvest', [
      'You bind and stook behind the blades until your forearms are scratched raw, and somebody hands you a drink.',
      'The last load goes in with everybody riding on top of it. Your share is under your arm.',
    ]);
    api.text('farming.help.gleaning', ['You follow the stubble, bent double, picking up what the harvest dropped. It adds up.']);

    api.text('farming.seed', [
      'You leave them until they rattle, and then shake them out over a cloth. Enough for three beds.',
      'Dry heads, a paper bag and a pencil to write {crop} on it with.',
    ]);
    api.text('farming.dig', [
      'You cut the turf in squares, stack it, and turn what is underneath until it stops coming up in lumps. It looks like a very small field.',
      'An hour, two blisters and most of a worm. You have a garden.',
    ]);
    api.text('farming.raised', ['Four boards, four posts, and a sack of earth that weighs more than you were told. It is level, more or less.']);

    api.panel({
      id: 'farming.beds',
      slot: SLOTS.me,
      order: 43,
      render(game, ctx) {
        const beds = Object.values(savedBeds(game.world)).filter((b) => b.crop && b.by === ctx.viewer);
        if (!beds.length) return null;
        const words = { ripe: 'ready to pick', dead: 'dead', dry: 'thirsty', weedy: 'full of weeds', growing: 'coming along', empty: '' };
        const blocks: Panel['blocks'] = [
          {
            type: 'list',
            items: beds.map((b) => {
              const state = bedState(game, b);
              const left = daysLeft(game, b);
              return {
                text: cropOf(game, b)?.label ?? 'A bed',
                note: `${words[state]}${left ? `, ${some(left, 'day')} to go` : ''}, ${b.own ? (b.home ? 'in your garden' : 'out in the country') : `at ${game.world.places[placeOfBed(b.id)]?.name ?? '?'}`}`,
              };
            }),
          },
        ];
        return { title: 'What you are growing', blocks };
      },
    });
  },
};
