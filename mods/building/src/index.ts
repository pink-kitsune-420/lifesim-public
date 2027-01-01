// Building: a house of your own, piece by piece. Draw it or take a ready-made drawing, find a piece of land, and put it up with
// your own hands or somebody else's. What it is made of depends on the world, and what holds what up is worked out, not guessed.
import {
  fmtDateTime,
  money,
  SLOTS,
  type ActionCtx,
  type ActionVariant,
  type Game,
  type Id,
  type ItemDef,
  type ModApi,
  type ModDefinition,
  type Panel,
} from '@lifesim/engine';
import {
  containerContents,
  isStormy,
  knowsTrack,
  MONEY,
  pay,
  pilesHere,
  registerActionCategory,
  registerActionLauncher,
  roomsOfPlace,
  round5,
  say,
  travelEnergyRate,
  useCharge,
  workingTool,
  worldPositionOf,
  type TravelMode,
} from '@lifesim/mod-core-life';
import { moveHome } from '@lifesim/mod-home';
import { frameBounds, homely, UNIT } from './frame';
import {
  altered,
  costOf,
  drawingOf,
  estimate,
  exteriorDoor,
  findLand,
  goodsFor,
  hoursLeft,
  houseBox,
  housesOf,
  landPrice,
  methodForItem,
  migrateHouses,
  neededFor,
  newHouse,
  patchHouse,
  READY,
  readLand,
  readyPlans,
  registerHouses,
  stageOf,
  takeFrom,
  toCome,
  tradeIn,
  workRemaining,
  worksOn,
  type House,
  type HouseDraft,
  type LandSpot,
  type ReadyPlan,
} from './house';
import { classCaps } from './classes';
import { CARPENTRY, ELECTRICAL, MASONRY, PLUMBING, TRADE_TOOLS } from './trades';
import {
  fittingStepInfoFor,
  handPlaceCandidates,
  inspectBuilding,
  newEmptyHouse,
  PAINT_SWATCHES,
  paintPieceByHand,
  pieceLabel,
  placePieceByHand,
  previewRemove,
  removePieceByHand,
  repairTradeFault,
  stepInfoFor,
  workFittingStep,
  workPieceStep,
} from './hand';
import { GATHERED, kitOf, MATERIALS, partBook, PARTS, type BuildingPart, type PartNeed } from './parts';
import {
  CARGO_VEHICLES,
  cargoContainerId,
  cargoDef,
  cargoFor,
  cargoNear,
  cargoOf,
  cargoPrice,
  cargoWeightKg,
  isCargoItem,
  loadCargoFromBag,
  loadCargoFromPile,
  registerCargo,
  ridingCargo,
  unloadCargoToBag,
  unloadCargoToSite,
} from './cargo';
import { BRIGADE_LABEL, brigadeQuote, dispatchBrigadeToHouse, registerBuildingIncidents } from './incidents';
import { clearBlockedGutter, extinguishHouseFire, houseHealthSummary, patchHabitatBreach, repairDamagedPieces, restoreAllPieces } from './living';
import { machineDef, machineHireCost, machinesFor, registerMachines } from './machines';
import { METHODS, type BuildMethod } from './methods';
import { CELL } from './plan';
import { wontStand } from './structure';
import { arrivalSays, arrivesAt, awardTradeXp, bookWork, BUILDING, crewDays, runSites, settleHouse, workOn } from './work';

export * from './cargo';
export * from './classes';
export * from './frame';
export * from './furnishing';
export * from './hand';
export * from './house';
export * from './incidents';
export * from './living';
export * from './machines';
export * from './methods';
export * from './parts';
export * from './plan';
export * from './structure';
export * from './trades';
export * from './work';

const me = (ctx: ActionCtx) => ctx.actor.id;
/** As the crafting mod reads it, where it is on. */
interface Recipe {
  id: Id;
  label: string;
  group: string;
  description: string;
  needs: { tag: string; label: string }[];
  tools: { tag: string; label: string }[];
  makes: { item: Id; n: number };
  minutes: number;
  says: string;
}
const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? ''));
const needSays = (needs: readonly PartNeed[], most = 4): string => {
  const said = needs.slice(0, most).map((n) => `${n.n} ${n.label}`);
  return needs.length > most ? `${said.join(', ')} and more` : list(said);
};
/** Out in the open, in a view that knows where. */
const outside = (game: Game, who: Id) => {
  const pos = worldPositionOf(game.world, who);
  return pos?.room === null ? pos : null;
};

/** The houses somebody can do something about from where they are. */
export function housesHere(game: Game, who: Id): House[] {
  const pos = outside(game, who);
  const all = Object.values(housesOf(game.world)).filter((h) => worksOn(game, who, h));
  if (pos) return all.filter((h) => pos.beside?.includes(`house:${h.id}`));
  const here = game.world.places[game.char(who).location];
  // Where nobody says exactly where they stand, it is a short walk.
  return all.filter((h) => (h.place && h.place === here?.id) || (!!here && here.district === h.district && !roomsOfPlace(here).length));
}
/** Where somebody could start one: right in front of them, or the nearest land outside the district they are in. */
export function landHere(game: Game, who: Id, w: number, d: number): LandSpot | null {
  const pos = outside(game, who);
  if (pos) {
    const spot = pos.beside?.map(readLand).find((s) => !!s);
    return spot ?? null;
  }
  const here = game.world.places[game.char(who).location];
  return here && !roomsOfPlace(here).length ? findLand(game.world, here.district, w, d) : null;
}
const OWN = 'own';
const draftFrom = (game: Game, who: Id, key: string | undefined): HouseDraft | null =>
  key === OWN ? drawingOf(game, who) : (readyPlans(game).find((r) => r.ready.id === key)?.draft ?? null);
/** What was worked out for a drawing before: this is asked for whenever somebody looks at what they could do. */
const worked = new WeakMap<object, Map<string, unknown>>();
function once<T>(game: Game, what: string, draft: HouseDraft, find: () => T): T {
  let known = worked.get(game.content);
  if (!known || known.size > 60) worked.set(game.content, (known = new Map()));
  const key = [
    what,
    kitOf(game.world),
    String(game.world.flags.techAge ?? ''),
    game.option('building.pace'),
    game.option('building.cost'),
    JSON.stringify(draft),
  ].join('|');
  if (!known.has(key)) known.set(key, find());
  return known.get(key) as T;
}
/** Why a drawing can't be built in this world, or null. */
export const wontDo = (game: Game, draft: HouseDraft): string | null =>
  once(game, 'fault', draft, () => {
    const fault = wontStand(draft.frame, partBook(game), classCaps(draft.buildingClass));
    if (fault) return fault;
    if (!exteriorDoor(draft.frame)) return 'It needs a front door on the ground floor.';
    if (!homely(draft.frame)) return 'Close in at least one room with walls, a roof and a door.';
    return null;
  });
const costOfDraft = (game: Game, draft: HouseDraft) =>
  once(game, 'cost', draft, () => estimate(game, newHouse(game, game.player.id, { x: 0, z: 0, district: '' }, draft)));
const cellsOf = (draft: HouseDraft) => {
  const b = frameBounds(draft.frame);
  return { w: Math.max(1, Math.ceil(((b.x1 - b.x0) * UNIT) / CELL)), d: Math.max(1, Math.ceil(((b.z1 - b.z0) * UNIT) / CELL)) };
};

const HAMMERS = ['tool:hammer', 'tool:fixing'];
const holds = (game: Game, who: Id, tags: readonly string[]) =>
  Object.entries(game.char(who).inventory).some(([id, n]) => n > 0 && game.content.items.get(id)?.tags.some((t) => tags.includes(t)));

export const building: ModDefinition = {
  id: 'building',
  name: 'Building',
  version: '0.2.0',
  migrations: [
    {
      to: '0.2.0',
      describe: 'Convert saved houses and drawings from square plans to individual pieces.',
      run(world, { content }) {
        migrateHouses(world, content);
      },
    },
  ],
  description: 'Houses of your own: draw one, find land, and build it piece by piece, or pay people to. Everything rests on something.',
  requires: { 'core-life': '^0.3.2', home: '^0.1.0' },
  loadAfter: ['crafting', 'timber', 'power', 'water', 'bank', 'phone', 'style'],
  tags: ['world'],
  setup(api: ModApi) {
    const parts = api.defineRegistry<BuildingPart>('building-parts');
    for (const p of PARTS) parts.add(p);
    const methods = api.defineRegistry<BuildMethod>('building-methods');
    for (const m of METHODS) methods.add(m);
    const plans = api.defineRegistry<ReadyPlan>('house-plans');
    for (const p of READY) plans.add(p);
    // Some of it is other mods' to make: only what nobody has yet.
    const basics: ItemDef[] = [
      { id: 'planks', label: 'Planks', price: 3, tags: ['material', 'material:wood'], description: 'Sawn boards, most of them straight.' },
      { id: 'nails', label: 'Handful of nails', price: 1, tags: ['material', 'material:fastening'], description: 'Some of them have been used before.' },
      { id: 'scrap-metal', label: 'Scrap metal', price: 2, tags: ['material', 'material:metal'], description: 'Bits of iron and tin that used to be something.' },
      { id: 'spare-parts', label: 'Spare parts', price: 5, tags: ['material', 'material:parts'], description: 'Springs, switches, wire: the insides of things.' },
      { id: 'log', label: 'Log', price: 9, size: 'bulky', weightKg: 26, tags: ['material', 'material:log'], description: 'Two metres of trunk.' },
      { id: 'sticks', label: 'Bundle of sticks', price: 1, tags: ['material', 'material:stick'], description: 'Small branches, tied together.' },
    ]; // prettier-ignore
    for (const i of [...MATERIALS, ...TRADE_TOOLS, ...basics]) if (!api.content.items.has(i.id)) api.item(i);
    if (api.isLoaded('crafting'))
      api.registry<Recipe>('crafting-recipes').add({
        id: 'beam',
        label: 'Beams',
        group: 'Building',
        description: 'A log, squared.',
        needs: [{ tag: 'material:log', label: 'log' }],
        tools: [{ tag: 'tool:cutting', label: 'something to cut with' }],
        makes: { item: 'beam', n: 2 },
        minutes: 40,
        says: 'Four flat sides where there were none.',
      });
    api.stat({ id: BUILDING, label: 'Building', kind: 'skill', skill: { category: 'Creative' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.stat({ id: CARPENTRY, label: 'Carpentry', kind: 'skill', skill: { category: 'Creative' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.stat({
      id: MASONRY,
      label: 'Masonry & steel',
      kind: 'skill',
      skill: { category: 'Creative' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });
    api.stat({ id: ELECTRICAL, label: 'Electrical', kind: 'skill', skill: { category: 'Creative' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.stat({ id: PLUMBING, label: 'Plumbing', kind: 'skill', skill: { category: 'Creative' }, min: 0, max: 100, initial: 0, format: 'level' });
    api.worldOption({
      id: 'building.pace',
      anytime: true,
      label: 'How long building takes',
      type: 'select',
      default: 'usual',
      description: 'A small house by yourself: two or three days, a week or two, or a summer.',
      options: [
        { value: 'quick', label: 'Quick' },
        { value: 'usual', label: 'A good while' },
        { value: 'real', label: 'As long as it really takes' },
      ],
    });
    api.worldOption({
      id: 'building.cost',
      anytime: true,
      label: 'What building costs',
      type: 'select',
      default: 'usual',
      description: 'Land, material and hired builders.',
      options: [
        { value: 'usual', label: 'What it costs' },
        { value: 'cheap', label: 'A third of that' },
        { value: 'free', label: 'Nothing' },
      ],
    });
    api.worldOption({
      id: 'building.wear',
      anytime: true,
      label: 'Building wear & breaches',
      type: 'select',
      default: 'gentle',
      description: 'How quickly rain, blocked gutters, rot and micrometeoroid breaches affect built structures.',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'gentle', label: 'Gentle' },
        { value: 'realistic', label: 'Realistic' },
      ],
    });
    api.worldOption({
      id: 'building.fire',
      anytime: true,
      label: 'Building fires',
      type: 'select',
      default: 'on',
      description: 'Whether sparks and hazards can ignite and spread across flammable pieces.',
      options: [
        { value: 'on', label: 'On' },
        { value: 'off', label: 'Off' },
      ],
    });
    registerActionCategory(api, { id: 'Building', group: 'living', order: 126, description: 'A house of your own, from the ground up' });
    registerHouses(api);
    registerMachines(api);
    registerCargo(api);
    registerBuildingIncidents(api);
    const travelModes = api.registry<TravelMode>('travel-modes');
    for (const def of CARGO_VEHICLES) {
      if (def.machineRole) continue;
      travelModes.add({
        id: def.id,
        label: def.label,
        verb: def.id === 'handcart' ? 'Pull the handcart' : `Drive the ${def.label.toLowerCase()}`,
        order: def.id === 'handcart' ? 14 : def.id === 'ox-cart' ? 16 : 48,
        exposed: true,
        minutes: (km) => round5(km * def.minutesPerKm + 3),
        available(game, who) {
          const mine = Object.values(cargoOf(game.world)).filter((v) => v.own === who && v.kind === def.id);
          if (!mine.length) return false;
          const here = mine.find((v) => v.rider === who || v.at === null || v.at === game.char(who).location);
          if (!here) return `Your ${def.label.toLowerCase()} is at ${game.world.places[mine[0]!.at!]?.name ?? 'somewhere else'}.`;
          if (def.id === 'handcart' && game.stat(who, 'need.energy') < 12) return 'You are too tired to pull a loaded handcart.';
          return true;
        },
        energyCost: (game, who, m) => Math.round((travelEnergyRate(game, who, def.energyPerHour, false) * m) / 60),
        tick: (game, who, m) => game.addStats(who, { 'need.energy': (-travelEnergyRate(game, who, def.energyPerHour, false) * m) / 60 }),
        arrive(game, who, from, to) {
          const v = Object.values(cargoOf(game.world)).find(
            (x) => x.own === who && x.kind === def.id && (x.rider === who || x.at === null || x.at === from.id),
          );
          if (!v || v.at === null) return;
          const pos = who === game.world.playerId ? worldPositionOf(game.world) : null;
          const spot = pos?.room === null ? { x: pos.x, z: pos.z, yaw: pos.yaw } : undefined;
          game.emit('building.cargo', {
            uid: v.uid,
            patch: { at: to.id, ...(spot ? { spot } : {}) },
            drop: spot ? ['rider'] : ['rider', 'spot'],
          });
        },
      });
    }
    registerActionLauncher(api, {
      id: 'building.board',
      group: 'place-tool',
      priority: 66,
      surfaces: ['rail', 'act'],
      resolve: ({ game, place }) =>
        place.id === game.player.homeId || housesHere(game, game.player.id).length || landHere(game, game.player.id, 2, 2)
          ? { label: 'Draw a House…', compactLabel: 'Draw…', subtitle: 'Pieces, rooms, walls and what they are made of', target: { kind: 'house' } }
          : null,
    });
    api.system({ id: 'building.sites', every: 60, run: runSites });

    const base = { category: 'Building' } as const;
    const houses = (ctx: ActionCtx) => (ctx.actor.isPlayer ? housesHere(ctx.game, me(ctx)) : []);
    /** One choice for each house, or for each house and way of doing it. */
    const each = (
      ctx: ActionCtx,
      fits: (h: House) => boolean,
      ways: (h: House) => { key: string; label: string; description?: string }[],
    ): ActionVariant[] => {
      const all = houses(ctx).filter(fits);
      return all.flatMap((h) => ways(h).map((w) => ({ ...w, key: `${h.id}/${w.key}`, label: all.length > 1 ? `${w.label}: ${h.name}` : w.label })));
    };
    const chosen = (ctx: ActionCtx): { h: House; way: string } | null => {
      const [id, way = ''] = (ctx.variant?.key ?? '').split('/');
      const h = houses(ctx).find((q) => q.id === id);
      return h ? { h, way } : null;
    };
    const open = (h: House) => workRemaining(h) > 0;

    api.action({
      ...base,
      id: 'building.start',
      label: 'Start a house here',
      visible: (ctx) => !!ctx.actor.isPlayer && !!landHere(ctx.game, me(ctx), 2, 2),
      variants(ctx) {
        const mine = drawingOf(ctx.game, me(ctx));
        const all = readyPlans(ctx.game).map(({ ready, draft }) => ({ key: ready.id, label: ready.label, text: ready.description, draft }));
        if (mine) all.unshift({ key: OWN, label: 'Your own drawing', text: 'What you drew.', draft: mine });
        const price = landPrice(ctx.game);
        const rows = all.map(({ key, label, text, draft }) => {
          const e = costOfDraft(ctx.game, draft);
          const trade = tradeIn(ctx.game.world);
          const cost = trade ? ` Material about ${money(e.goods)}, and ${money(e.hire)} more if others build it.` : '';
          return {
            key,
            label: price ? `${label} (land ${money(price)})` : label,
            description: `${text} About ${Math.round(e.hours)} hours of work.${cost}`,
          };
        });
        rows.push({
          key: 'freehand',
          label: price ? `Empty plot — build by hand (land ${money(price)})` : 'Empty plot — build by hand',
          description: 'Start with a single footing peg and place every piece yourself.',
        });
        return rows;
      },
      available(ctx) {
        const { game } = ctx;
        if (ctx.variant?.key === 'freehand') {
          const spot = landHere(game, me(ctx), 2, 2);
          if (!spot) return 'There isn’t enough room for it here.';
          if (Object.values(housesOf(game.world)).some((h) => h.own === me(ctx) && workRemaining(h) > 0 && !h.crew))
            return 'Finish the one you have begun first.';
          return game.stat(me(ctx), MONEY) >= landPrice(game) || 'You can’t afford the land.';
        }
        const draft = draftFrom(game, me(ctx), ctx.variant?.key);
        if (!draft) return 'There is no drawing yet.';
        const wrong = wontDo(game, draft);
        if (wrong) return wrong;
        const { w, d } = cellsOf(draft);
        const spot = landHere(game, me(ctx), w, d);
        if (!spot || spot.w < w || spot.d < d) return 'There isn’t enough room for it here.';
        if (Object.values(housesOf(game.world)).some((h) => h.own === me(ctx) && workRemaining(h) > 0 && !h.crew))
          return 'Finish the one you have begun first.';
        return game.stat(me(ctx), MONEY) >= landPrice(game) || 'You can’t afford the land.';
      },
      minutes: 30,
      perform(ctx) {
        const { game } = ctx;
        if (ctx.variant?.key === 'freehand') {
          const spot = landHere(game, me(ctx), 2, 2);
          if (!spot) return;
          const price = landPrice(game);
          if (price) pay(game, me(ctx), -price, { with: 'Land', category: 'housing', note: 'A piece of land' });
          game.emit('building.house', { house: newEmptyHouse(game, me(ctx), spot) });
          game.narrate(say(game, 'building.start', {}, { who: me(ctx) }), 'good');
          return;
        }
        const draft = draftFrom(game, me(ctx), ctx.variant?.key);
        const size = draft && cellsOf(draft);
        const spot = size && landHere(game, me(ctx), size.w, size.d);
        if (!draft || !spot) return;
        const price = landPrice(game);
        if (price) pay(game, me(ctx), -price, { with: 'Land', category: 'housing', note: 'A piece of land' });
        game.emit('building.house', { house: newHouse(game, me(ctx), spot, structuredClone(draft)) });
        game.narrate(say(game, 'building.start', {}, { who: me(ctx) }), 'good');
      },
    });

    // A house there is a whole drawing of, without the work: only where building costs nothing anyway.
    api.action({
      ...base,
      id: 'building.ready',
      label: 'Have your drawing stand here at once',
      visible: (ctx) => !!ctx.actor.isPlayer && costOf(ctx.game) === 0 && !!drawingOf(ctx.game, me(ctx)) && !!landHere(ctx.game, me(ctx), 2, 2),
      available(ctx) {
        const draft = drawingOf(ctx.game, me(ctx));
        if (!draft) return 'There is no drawing yet.';
        const wrong = wontDo(ctx.game, draft);
        if (wrong) return wrong;
        const { w, d } = cellsOf(draft);
        const spot = landHere(ctx.game, me(ctx), w, d);
        return (!!spot && spot.w >= w && spot.d >= d) || 'There isn’t enough room for it here.';
      },
      minutes: 0,
      perform(ctx) {
        const { game } = ctx;
        const draft = drawingOf(game, me(ctx));
        const size = draft && cellsOf(draft);
        const spot = size && landHere(game, me(ctx), size.w, size.d);
        if (!draft || !spot) return;
        const h = newHouse(game, me(ctx), spot, structuredClone(draft));
        const fittings = Object.fromEntries(Object.entries(h.fittings ?? {}).map(([slot, f]) => [slot, { ...f, done: true }]));
        game.emit('building.house', { house: { ...h, frame: h.draft, draft: {}, ...(h.fittings ? { fittings } : {}) } });
        settleHouse(game, h.id);
        // Nobody is walled in: whoever stood where it is now stands in front of it.
        const pos = worldPositionOf(game.world, me(ctx));
        const box = houseBox(h);
        if (pos && pos.x > box.minX - 1 && pos.x < box.maxX + 1 && pos.z > box.minZ - 1 && pos.z < box.maxZ + 1)
          game.emit('world.position', { place: pos.place, room: null, x: box.cx, z: box.maxZ + 2, yaw: Math.PI });
      },
    });

    api.action({
      ...base,
      id: 'building.work',
      label: 'Work on the house',
      primary: true,
      visible: (ctx) => houses(ctx).some(open),
      variants: (ctx) =>
        each(ctx, open, (h) => {
          const what = stageOf(toCome(ctx.game, h)[0]!);
          const left = hoursLeft(ctx.game, h);
          return [1, 2, 4, 8]
            .filter((n) => n === 1 || left > n / 2)
            .map((n) => ({ key: String(n), label: `Work on ${what} (${n} hour${n > 1 ? 's' : ''})` }));
        }),
      available(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        if (!c) return true;
        const next = toCome(game, c.h)[0]!;
        if (isStormy(game.world)) return 'Not in this weather.';
        const byBot = next.kind === 'piece' && methodForItem(game, next.piece)?.by === 'bot';
        if (!byBot) {
          if (next.kind === 'piece' && next.piece.kind === 'footing' && kitOf(game.world) !== 'station' && !holds(game, me(ctx), ['tool:digging']))
            return 'You need a spade for the foundation.';
          if ((next.kind !== 'piece' || next.piece.kind !== 'footing') && !holds(game, me(ctx), HAMMERS))
            return 'You need a hammer and a saw. A toolbox has both.';
        }
        if (game.stat(me(ctx), 'need.energy') < 12) return 'You are too tired to lift anything.';
        if (c.h.into > 0 && (!c.h.working || c.h.working === next.id)) return true;
        const { short } = takeFrom(game, c.h.stock, neededFor(game, c.h, [next]));
        return !short.length || `There is no material left: it takes ${needSays(short)}.`;
      },
      minutes: (ctx) => 60 * Number(chosen(ctx)?.way || 1),
      tick(ctx, m) {
        ctx.game.addStats(me(ctx), {
          'need.energy': (-9 * m) / 60,
          'need.hygiene': (-9 * m) / 60,
          'need.fun': (4 * m) / 60,
          [BUILDING]: (Math.max(0.25, 2.2 - ctx.game.stat(me(ctx), BUILDING) / 40) * m) / 60,
        });
      },
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        if (!c) return;
        const hours = Number(c.way || 1);
        const drill = workingTool(game, me(ctx), 'tool:power');
        if (drill) useCharge(game, me(ctx), drill, hours * 15);
        const work = workOn(game, c.h, hours * (drill ? 1.3 : 1), game.stat(me(ctx), BUILDING), undefined, me(ctx));
        awardTradeXp(game, me(ctx), work.tradeHours);
        bookWork(game, c.h, work);
        const now = housesOf(game.world)[c.h.id]!;
        if (!workRemaining(now)) return void game.narrate(say(game, 'building.done', {}, { who: me(ctx) }), 'good');
        const stopped = work.short.length ? ` Then you run out: it takes ${needSays(work.short)}.` : '';
        game.narrate(`${say(game, 'building.work', { stage: work.stage ?? 'the house' }, { who: me(ctx) })}${stopped}`, stopped ? 'warn' : 'info');
      },
    });

    /** What it still takes that isn't lying there or on its way. */
    const missing = (game: Game, h: House, all: boolean): PartNeed[] => {
      const left = toCome(game, h);
      const first = left[0];
      const heap = { ...h.stock };
      for (const c of h.coming ?? []) for (const [id, n] of Object.entries(c.items)) heap[id] = (heap[id] ?? 0) + n;
      const scope =
        all || !first
          ? left
          : first.kind === 'piece'
            ? left.filter((i) => i.kind === 'piece' && i.piece.kind === first.piece.kind && i.piece.level === first.piece.level)
            : [first];
      return takeFrom(game, heap, neededFor(game, h, scope)).short;
    };
    const costs = (game: Game, needs: PartNeed[]) => Math.round(needs.reduce((n, k) => n + k.n * (goodsFor(game, k)?.price ?? 0), 0));
    api.action({
      ...base,
      id: 'building.order',
      label: 'Order material',
      visible: (ctx) => !!tradeIn(ctx.world) && houses(ctx).some((h) => open(h) && missing(ctx.game, h, true).length > 0),
      variants: (ctx) =>
        each(ctx, (h) => open(h) && missing(ctx.game, h, true).length > 0, (h) => {
          const next = missing(ctx.game, h, false);
          const all = missing(ctx.game, h, true);
          const what = stageOf(toCome(ctx.game, h)[0]!);
          return [
            ...(next.length ? [{ key: 'next', label: `Order material for ${what} (${money(costs(ctx.game, next))})`, description: `${needSays(next, 6)}. ${arrivalSays(ctx.world.time)}` }] : []),
            { key: 'all', label: `Order material for everything left (${money(costs(ctx.game, all))})`, description: `${needSays(all, 6)}. ${arrivalSays(ctx.world.time)}` },
          ];
        }), // prettier-ignore
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return true;
        return ctx.game.stat(me(ctx), MONEY) >= costs(ctx.game, missing(ctx.game, c.h, c.way === 'all')) || 'You can’t afford that much.';
      },
      minutes: 10,
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        if (!c) return;
        const needs = missing(game, c.h, c.way === 'all');
        const items: Record<Id, number> = {};
        for (const n of needs) {
          const g = goodsFor(game, n);
          if (g) items[g.item] = (items[g.item] ?? 0) + n.n;
        }
        const cost = costs(game, needs);
        if (cost) pay(game, me(ctx), -cost, { with: 'Builders’ merchant', category: 'housing', note: 'Building material' });
        patchHouse(game, c.h.id, { coming: [...(c.h.coming ?? []), { at: arrivesAt(game.world.time), items }] });
        game.narrate(`${say(game, 'building.order', {}, { who: me(ctx) })} ${arrivalSays(game.world.time)}`, 'info');
      },
    });

    /** What they carry that the house still has a use for. */
    const useful = (game: Game, who: Id, h: House): Record<Id, number> =>
      takeFrom(game, game.char(who).inventory, takeFrom(game, h.stock, neededFor(game, h, toCome(game, h))).short).use;
    const heap = (items: Record<Id, number>, game: Game) =>
      list(Object.entries(items).map(([id, n]) => `${n} × ${game.content.items.get(id)?.label.toLowerCase() ?? id}`));
    api.action({
      ...base,
      id: 'building.unload',
      label: 'Put down what you brought',
      visible: (ctx) => houses(ctx).some((h) => open(h) && Object.keys(useful(ctx.game, me(ctx), h)).length > 0),
      variants: (ctx) =>
        each(ctx, (h) => open(h) && Object.keys(useful(ctx.game, me(ctx), h)).length > 0, (h) => [
          { key: 'all', label: 'Put down what you brought', description: `${heap(useful(ctx.game, me(ctx), h), ctx.game)}.` },
        ]), // prettier-ignore
      minutes: 5,
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        if (!c) return;
        const items = useful(game, me(ctx), c.h);
        const stock = { ...c.h.stock };
        for (const [id, n] of Object.entries(items)) {
          game.give(me(ctx), id, -n);
          stock[id] = (stock[id] ?? 0) + n;
        }
        patchHouse(game, c.h.id, { stock });
        game.narrate(`You stack it beside the house: ${heap(items, game)}.`, 'info');
      },
    });
    const lacks = (game: Game, h: House, tag: string) =>
      takeFrom(game, h.stock, neededFor(game, h, toCome(game, h))).short.some((n) => n.tag === tag);
    api.action({
      ...base,
      id: 'building.gather',
      label: 'Gather material',
      visible: (ctx) =>
        !['station', 'otherworld', 'lunar', 'martian'].includes(kitOf(ctx.world)) &&
        houses(ctx).some((h) => open(h) && GATHERED.some((g) => lacks(ctx.game, h, g.tag))),
      variants: (ctx) =>
        each(ctx, open, (h) =>
          GATHERED.filter((g) => lacks(ctx.game, h, g.tag)).map((g) => ({
            key: g.item,
            label: `${g.label} (an hour)`,
            description: `${g.n} × ${ctx.game.content.items.get(g.item)?.label.toLowerCase()}, from the land round about.`,
          })),
        ),
      available(ctx) {
        const g = GATHERED.find((q) => q.item === chosen(ctx)?.way);
        if (g?.tool && !holds(ctx.game, me(ctx), [g.tool])) return g.lacks;
        return ctx.game.stat(me(ctx), 'need.energy') >= 10 || 'You are too tired to carry anything.';
      },
      minutes: 60,
      tick: (ctx, m) => ctx.game.addStats(me(ctx), { 'need.energy': (-10 * m) / 60, 'need.hygiene': (-10 * m) / 60 }),
      perform(ctx) {
        const c = chosen(ctx);
        const g = GATHERED.find((q) => q.item === c?.way);
        if (!c || !g) return;
        patchHouse(ctx.game, c.h.id, { stock: { ...c.h.stock, [g.item]: (c.h.stock[g.item] ?? 0) + g.n } });
        ctx.game.narrate(say(ctx.game, 'building.gather', {}, { who: me(ctx) }), 'info');
      },
    });
    const spare = (h: House) => !workRemaining(h) && Object.values(h.stock).some((n) => n > 0);
    api.action({
      ...base,
      id: 'building.leftovers',
      label: 'Take what is left over',
      visible: (ctx) => houses(ctx).some(spare),
      variants: (ctx) => each(ctx, spare, (h) => [{ key: 'all', label: 'Take what is left over', description: `${heap(h.stock, ctx.game)}.` }]),
      minutes: 10,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        for (const [id, n] of Object.entries(c.h.stock)) ctx.game.give(me(ctx), id, n);
        patchHouse(ctx.game, c.h.id, { stock: {} });
        ctx.game.narrate(`You take ${heap(c.h.stock, ctx.game)}.`, 'info');
      },
    });

    api.action({
      ...base,
      id: 'building.hire',
      label: 'Hire builders',
      visible: (ctx) => !!tradeIn(ctx.world) && houses(ctx).some((h) => open(h) && !h.crew),
      variants: (ctx) =>
        each(ctx, (h) => open(h) && !h.crew, (h) => {
          const e = estimate(ctx.game, h);
          const days = crewDays(e.hours);
          return [{ key: 'crew', label: `Hire builders (about ${money(e.hire + Math.round(e.goods * 1.15))}, ${days} working day${days > 1 ? 's' : ''})`, description: 'Three of them, from eight to five and never on a Sunday. They bring what is missing, and are paid every evening.' }];
        }), // prettier-ignore
      available: (ctx) => ctx.game.stat(me(ctx), MONEY) >= 100 * (tradeIn(ctx.world)?.goods ?? 1) || 'Nobody comes out for that little.',
      minutes: 15,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        patchHouse(ctx.game, c.h.id, { crew: { since: ctx.world.time, bill: 0 } });
        ctx.game.narrate(say(ctx.game, 'building.hire', {}, { who: me(ctx) }), 'good');
      },
    });
    api.action({
      ...base,
      id: 'building.dismiss',
      label: 'Send the builders home',
      visible: (ctx) => houses(ctx).some((h) => !!h.crew),
      variants: (ctx) => each(ctx, (h) => !!h.crew, () => [{ key: 'crew', label: 'Send the builders home' }]), // prettier-ignore
      minutes: 5,
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        if (!c?.h.crew) return;
        const bill = Math.min(c.h.crew.bill, Math.max(0, game.stat(me(ctx), MONEY)));
        if (bill) pay(game, me(ctx), -bill, { with: tradeIn(game.world)?.crew ?? 'Builders', category: 'housing', note: 'Work on the house' });
        patchHouse(game, c.h.id, {}, ['crew']);
        game.narrate('You settle up and shake three dusty hands. The rest is for you to do.', 'info');
      },
    });

    api.action({
      ...base,
      id: 'building.move-in',
      label: 'Move in',
      visible: (ctx) => houses(ctx).some((h) => !!h.place && ctx.actor.homeId !== h.place),
      variants: (ctx) =>
        each(ctx, (h) => !!h.place && ctx.actor.homeId !== h.place, () => [
          { key: 'in', label: 'Move in', description: 'You give up where you live now, and your furniture comes along.' },
        ]), // prettier-ignore
      minutes: 120,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c?.h.place) return;
        moveHome(ctx.game, me(ctx), c.h.place);
        ctx.game.narrate(say(ctx.game, 'building.move-in', {}, { who: me(ctx) }), 'good');
        ctx.game.remember(me(ctx), [], 'Moved into the house I built.', { kind: 'life', salience: 8 });
      },
    });

    api.action({
      ...base,
      id: 'building.alter',
      label: 'Rebuild it by your drawing',
      visible: (ctx) =>
        !!drawingOf(ctx.game, me(ctx)) &&
        houses(ctx).some((h) => workRemaining(altered(ctx.game, h, drawingOf(ctx.game, me(ctx))!)) > workRemaining(h)),
      variants: (ctx) =>
        each(ctx, (h) => workRemaining(altered(ctx.game, h, drawingOf(ctx.game, me(ctx))!)) > workRemaining(h), (h) => {
          const next = { ...h, ...altered(ctx.game, h, drawingOf(ctx.game, me(ctx))!) };
          const e = estimate(ctx.game, next);
          const count = workRemaining(next);
          return [{ key: 'own', label: 'Rebuild it by your drawing', description: `${count} piece${count > 1 ? 's' : ''} to put up, about ${Math.round(e.hours)} hours of work. What stays the same stays standing.` }];
        }), // prettier-ignore
      available(ctx) {
        const draft = drawingOf(ctx.game, me(ctx));
        const c = chosen(ctx);
        if (!draft || !c) return true;
        const wrong = wontDo(ctx.game, draft);
        if (wrong) return wrong;
        if (c.h.crew) return 'Send the builders home first.';
        const wasBox = houseBox(c.h);
        const nextSize = cellsOf(draft);
        const grows = nextSize.w * CELL > wasBox.w + 0.01 || nextSize.d * CELL > wasBox.d + 0.01;
        const land = grows ? landHere(ctx.game, me(ctx), nextSize.w, nextSize.d) : null;
        return !grows || (!!land && land.w >= nextSize.w && land.d >= nextSize.d) || 'There isn’t enough room beside it.';
      },
      minutes: 60,
      perform(ctx) {
        const draft = drawingOf(ctx.game, me(ctx));
        const c = chosen(ctx);
        if (!draft || !c) return;
        patchHouse(ctx.game, c.h.id, altered(ctx.game, c.h, structuredClone(draft)), ['working']);
        settleHouse(ctx.game, c.h.id);
        ctx.game.narrate(say(ctx.game, 'building.alter', {}, { who: me(ctx) }), 'info');
      },
    });
    api.action({
      ...base,
      id: 'building.hand-step',
      label: 'Work a step by hand',
      visible: (ctx) => houses(ctx).some((h) => Object.keys(h.draft).length > 0),
      variants: (ctx) =>
        each(
          ctx,
          (h) => Object.keys(h.draft).length > 0,
          (h) => {
            const next = toCome(ctx.game, h).find((i) => i.kind === 'piece');
            const info = next ? stepInfoFor(ctx.game, h, next.id, me(ctx)) : null;
            if (!info) return [];
            return [
              {
                key: info.pieceId,
                label: `${info.method.label}: ${info.step.says} (${pieceLabel(info.piece)})`,
                description: `Step ${info.stepIndex + 1} of ${info.totalSteps} · about ${Math.max(2, Math.round(info.stepHours * 60))} min.`,
              },
            ];
          },
        ),
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return true;
        return stepInfoFor(ctx.game, c.h, c.way, me(ctx))?.blocked ?? true;
      },
      minutes: 0,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        workPieceStep(ctx.game, me(ctx), c.h.id, c.way);
      },
    });
    api.action({
      ...base,
      id: 'building.hand-place',
      label: 'Place a piece by hand',
      visible: (ctx) => houses(ctx).length > 0,
      variants: (ctx) =>
        each(
          ctx,
          () => true,
          (h) =>
            handPlaceCandidates(ctx.game, h, 8).map((cand) => ({
              key: cand.key,
              label: `Place ${cand.label.toLowerCase()}`,
              description: cand.reason ? `Blocked: ${cand.reason}` : 'Add to the blueprint on the site.',
            })),
        ),
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return true;
        const cand = handPlaceCandidates(ctx.game, c.h, 8).find((x) => x.key === c.way);
        if (!cand) return 'That spot is no longer open.';
        return cand.reason ?? true;
      },
      minutes: 0,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        const cand = handPlaceCandidates(ctx.game, c.h, 8).find((x) => x.key === c.way);
        if (!cand) return;
        const res = placePieceByHand(ctx.game, me(ctx), c.h.id, cand.piece);
        if (res.ok) ctx.game.narrate(`You mark out a ${pieceLabel(cand.piece)} on the frame.`, 'info');
      },
    });
    api.action({
      ...base,
      id: 'building.hand-remove',
      label: 'Take out a piece',
      visible: (ctx) => houses(ctx).some((h) => Object.keys(h.frame).length + Object.keys(h.draft).length > 0),
      variants: (ctx) =>
        each(
          ctx,
          (h) => Object.keys(h.frame).length + Object.keys(h.draft).length > 0,
          (h) => {
            const all = [
              ...Object.entries(h.draft).map(([id, p]) => ({ id, p, built: false })),
              ...Object.entries(h.frame)
                .reverse()
                .map(([id, p]) => ({ id, p, built: true })),
            ].slice(0, 6);
            return all.map(({ id, p, built }) => {
              const prev = previewRemove(ctx.game, h, id);
              const warn = prev?.falls.length ? ` (${prev.falls.length} above will fall!)` : '';
              return {
                key: id,
                label: `Remove ${pieceLabel(p)} (${p.level},${p.x},${p.z})${built ? '' : ' [plan]'}`,
                description: built ? `Salvages half the material.${warn}` : 'Removes the blueprint outline.',
              };
            });
          },
        ),
      minutes: 0,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        removePieceByHand(ctx.game, me(ctx), c.h.id, c.way);
      },
    });
    api.action({
      ...base,
      id: 'building.hand-paint',
      label: 'Paint a piece',
      visible: (ctx) => houses(ctx).some((h) => Object.values(h.frame).some((p) => p.kind === 'wall' || p.kind === 'low')),
      variants: (ctx) =>
        each(
          ctx,
          (h) => Object.values(h.frame).some((p) => p.kind === 'wall' || p.kind === 'low'),
          (h) => {
            const target = Object.entries(h.frame).find(([, p]) => p.kind === 'wall' || p.kind === 'low');
            if (!target) return [];
            return PAINT_SWATCHES.map((s) => ({
              key: `${target[0]}>${s.id}`,
              label: `Paint ${pieceLabel(target[1])} ${s.label.toLowerCase()}`,
            }));
          },
        ),
      minutes: 0,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        const [pieceId, swatchId] = c.way.split('>');
        const swatch = PAINT_SWATCHES.find((s) => s.id === swatchId);
        if (pieceId) paintPieceByHand(ctx.game, me(ctx), c.h.id, pieceId, swatch?.c);
      },
    });
    api.action({
      ...base,
      id: 'building.work-fitting',
      label: 'Install a fitting step by step',
      visible: (ctx) => houses(ctx).some((h) => Object.values(h.fittings ?? {}).some((f) => f && !f.done)),
      variants: (ctx) =>
        each(
          ctx,
          (h) => Object.values(h.fittings ?? {}).some((f) => f && !f.done),
          (h) =>
            (['gutter', 'chimney', 'wiring', 'plumbing'] as const).flatMap((slot) => {
              const info = fittingStepInfoFor(ctx.game, h, slot, me(ctx));
              if (!info) return [];
              return [
                {
                  key: slot,
                  label: `${info.method.label}: ${info.step.says} (${slot})`,
                  description: `Step ${info.stepIndex + 1} of ${info.totalSteps} · about ${Math.max(4, Math.round(info.stepHours * 60))} min.`,
                },
              ];
            }),
        ),
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return true;
        return fittingStepInfoFor(ctx.game, c.h, c.way as 'gutter' | 'chimney' | 'wiring' | 'plumbing', me(ctx))?.blocked ?? true;
      },
      minutes: 0,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        workFittingStep(ctx.game, me(ctx), c.h.id, c.way as 'gutter' | 'chimney' | 'wiring' | 'plumbing');
      },
    });
    api.action({
      ...base,
      id: 'building.repair-trade',
      label: 'Fix a trade fault',
      visible: (ctx) => houses(ctx).some((h) => !!h.tradeFaults?.electrical || !!h.tradeFaults?.plumbing),
      variants: (ctx) =>
        each(
          ctx,
          (h) => !!h.tradeFaults?.electrical || !!h.tradeFaults?.plumbing,
          (h) => [
            ...(h.tradeFaults?.plumbing ? [{ key: 'plumbing', label: 'Fix leaking pipe joint', description: h.tradeFaults.plumbing }] : []),
            ...(h.tradeFaults?.electrical ? [{ key: 'electrical', label: 'Fix electrical fault', description: h.tradeFaults.electrical }] : []),
          ],
        ),
      minutes: 0,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        repairTradeFault(ctx.game, me(ctx), c.h.id, c.way as 'electrical' | 'plumbing');
      },
    });
    api.action({
      ...base,
      id: 'building.inspect',
      label: 'Run code inspection',
      visible: (ctx) => houses(ctx).some((h) => !h.inspected && Object.keys(h.frame).length > 0),
      variants: (ctx) =>
        each(
          ctx,
          (h) => !h.inspected && Object.keys(h.frame).length > 0,
          () => [{ key: 'check', label: 'Inspect structure & trade work', description: 'Checks frame stability, egress, fittings, and faults.' }],
        ),
      minutes: 10,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        inspectBuilding(ctx.game, me(ctx), c.h.id);
      },
    });

    api.action({
      ...base,
      id: 'building.machine-hire',
      label: 'Hire a building machine',
      visible: (ctx) => !!tradeIn(ctx.world) && houses(ctx).some(open),
      variants: (ctx) =>
        each(ctx, open, (h) =>
          machinesFor(ctx.game)
            .filter((m) => !(h.machines ?? []).some((have) => have.kind === m.id))
            .map((m) => ({
              key: m.id,
              label: `Hire ${m.label.toLowerCase()} (${money(machineHireCost(ctx.game, m))})`,
              description: m.about,
            })),
        ),
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return true;
        const def = machineDef(ctx.game, c.way);
        if (!def) return 'That machine isn’t available here.';
        return ctx.game.stat(me(ctx), MONEY) >= machineHireCost(ctx.game, def) || 'You can’t afford to hire that.';
      },
      minutes: 15,
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        const def = c && machineDef(game, c.way);
        if (!c || !def) return;
        const price = machineHireCost(game, def);
        if (price) pay(game, me(ctx), -price, { with: tradeIn(game.world)?.crew ?? 'Plant hire', category: 'housing', note: def.label });
        const next = [...(c.h.machines ?? []), { id: `${def.id}-${game.world.time}`, kind: def.id, since: game.world.time, hired: true }];
        patchHouse(game, c.h.id, { machines: next });
        game.narrate(`A ${def.label.toLowerCase()} arrives at ${c.h.name}.`, 'good');
      },
    });

    api.action({
      ...base,
      id: 'building.machine-build',
      label: 'Build a treadwheel crane',
      visible: (ctx) =>
        houses(ctx).some((h) => open(h) && !(h.machines ?? []).some((m) => m.kind === 'hand-crane')) &&
        machinesFor(ctx.game).some((m) => m.id === 'hand-crane' && !!m.buildNeeds),
      variants: (ctx) =>
        each(
          ctx,
          (h) => open(h) && !(h.machines ?? []).some((m) => m.kind === 'hand-crane'),
          () => {
            const def = machineDef(ctx.game, 'hand-crane')!;
            return [
              { key: 'hand-crane', label: `Build a ${def.label.toLowerCase()}`, description: `${needSays(def.buildNeeds ?? [])}. ${def.about}` },
            ];
          },
        ),
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return true;
        const def = machineDef(ctx.game, 'hand-crane');
        if (!def?.buildNeeds) return true;
        const heap = { ...c.h.stock };
        for (const [id, n] of Object.entries(ctx.game.char(me(ctx)).inventory)) heap[id] = (heap[id] ?? 0) + n;
        const { short } = takeFrom(ctx.game, heap, def.buildNeeds);
        if (short.length) return `Needs ${needSays(short)}.`;
        return ctx.game.stat(me(ctx), 'need.energy') >= 10 || 'You are too tired to build that.';
      },
      minutes: 60,
      tick: (ctx, m) => ctx.game.addStats(me(ctx), { 'need.energy': (-8 * m) / 60, [BUILDING]: (1.2 * m) / 60 }),
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        const def = c && machineDef(game, 'hand-crane');
        if (!c || !def?.buildNeeds) return;
        const fromStock = takeFrom(game, c.h.stock, def.buildNeeds);
        const stock = { ...c.h.stock };
        for (const [id, n] of Object.entries(fromStock.use)) if ((stock[id] = (stock[id] ?? 0) - n) <= 0) delete stock[id];
        if (fromStock.short.length) {
          const fromBag = takeFrom(game, game.char(me(ctx)).inventory, fromStock.short);
          if (fromBag.short.length) return;
          for (const [id, n] of Object.entries(fromBag.use)) game.give(me(ctx), id, -n);
        }
        const next = [...(c.h.machines ?? []), { id: `hand-crane-${game.world.time}`, kind: 'hand-crane', since: game.world.time, built: true }];
        patchHouse(game, c.h.id, { stock, machines: next });
        game.narrate(`You rig up a ${def.label.toLowerCase()} beside ${c.h.name}.`, 'good');
      },
    });

    api.action({
      ...base,
      id: 'building.machine-dismiss',
      label: 'Remove a building machine',
      visible: (ctx) => houses(ctx).some((h) => (h.machines ?? []).length > 0),
      variants: (ctx) =>
        each(
          ctx,
          (h) => (h.machines ?? []).length > 0,
          (h) =>
            (h.machines ?? []).map((m) => ({
              key: m.id,
              label: `${m.hired ? 'Send back' : 'Dismantle'} ${machineDef(ctx.game, m.kind)?.label.toLowerCase() ?? m.kind}`,
            })),
        ),
      minutes: 10,
      perform(ctx) {
        const { game } = ctx;
        const c = chosen(ctx);
        if (!c) return;
        const gone = (c.h.machines ?? []).find((m) => m.id === c.way);
        if (!gone) return;
        const kept = (c.h.machines ?? []).filter((m) => m.id !== c.way);
        patchHouse(game, c.h.id, kept.length ? { machines: kept } : {}, kept.length ? [] : ['machines']);
        game.narrate(`The ${machineDef(game, gone.kind)?.label.toLowerCase() ?? gone.kind} leaves the site.`, 'info');
      },
    });

    api.action({
      ...base,
      id: 'building.cargo-get',
      label: 'Get a cargo vehicle',
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        (houses(ctx).length > 0 ||
          !!landHere(ctx.game, me(ctx), 2, 2) ||
          ctx.place.tags.some((t) => t.startsWith('shop:') || t.startsWith('vehicles:') || t === 'market' || t === 'quay' || t === 'outdoors')),
      variants(ctx) {
        const { game } = ctx;
        const canTrade = !!tradeIn(game.world);
        const out: ActionVariant[] = [];
        for (const def of cargoFor(game)) {
          if (def.craftNeeds) {
            out.push({
              key: `craft:${def.id}`,
              label: `Build a ${def.label.toLowerCase()}`,
              description: `${needSays(def.craftNeeds)}. Holds ${def.maxKg} kg. ${def.about}`,
            });
          }
          if (canTrade) {
            out.push({
              key: `buy:${def.id}`,
              label: `Buy a ${def.label.toLowerCase()} (${money(cargoPrice(game, def, false))})`,
              description: `Holds ${def.maxKg} kg (${def.capacity} slots). ${def.about}`,
            });
            out.push({
              key: `hire:${def.id}`,
              label: `Hire a ${def.label.toLowerCase()} (${money(cargoPrice(game, def, true))})`,
              description: `Temporary haulage, holds ${def.maxKg} kg. ${def.about}`,
            });
          }
        }
        return out;
      },
      available(ctx) {
        const [mode, kind] = (ctx.variant?.key ?? '').split(':');
        const def = kind ? cargoDef(ctx.game, kind) : undefined;
        if (!def) return 'That vehicle isn’t available here.';
        if (mode === 'craft' && def.craftNeeds) {
          const { short } = takeFrom(ctx.game, ctx.game.char(me(ctx)).inventory, def.craftNeeds);
          return !short.length || `Needs ${needSays(short)}.`;
        }
        const price = cargoPrice(ctx.game, def, mode === 'hire');
        return ctx.game.stat(me(ctx), MONEY) >= price || 'You can’t afford that.';
      },
      minutes: (ctx) => (ctx.variant?.key.startsWith('craft:') ? 45 : 15),
      perform(ctx) {
        const { game } = ctx;
        const [mode, kind] = (ctx.variant?.key ?? '').split(':');
        const def = kind ? cargoDef(game, kind) : undefined;
        if (!def) return;
        if (mode === 'craft' && def.craftNeeds) {
          const taken = takeFrom(game, game.char(me(ctx)).inventory, def.craftNeeds);
          if (taken.short.length) return;
          for (const [id, n] of Object.entries(taken.use)) game.give(me(ctx), id, -n);
        } else {
          const price = cargoPrice(game, def, mode === 'hire');
          if (price) pay(game, me(ctx), -price, { with: tradeIn(game.world)?.crew ?? 'Haulage', category: 'transport', note: def.label });
        }
        const pos = outside(game, me(ctx));
        const spot = pos ? { x: Math.round((pos.x + 2.2) * 10) / 10, z: Math.round((pos.z + 1.2) * 10) / 10, yaw: pos.yaw } : undefined;
        const uid = `${def.id}-${game.world.time}-${Object.keys(cargoOf(game.world)).length}`;
        game.emit('building.cargo', {
          put: {
            uid,
            kind: def.id,
            own: me(ctx),
            at: game.char(me(ctx)).location,
            ...(spot ? { spot } : {}),
            ...(mode === 'hire' ? { hired: true } : {}),
            since: game.world.time,
          },
        });
        game.narrate(
          mode === 'craft'
            ? `You knock together a sturdy ${def.label.toLowerCase()}. It is ready to load.`
            : `Your ${def.label.toLowerCase()} is parked nearby, ready to load.`,
          'good',
        );
      },
    });

    api.action({
      ...base,
      id: 'building.cargo-load',
      label: 'Load onto cargo vehicle',
      visible: (ctx) =>
        cargoNear(ctx.game, me(ctx)).length > 0 &&
        Object.entries(ctx.game.char(me(ctx)).inventory).some(([id, n]) => {
          if (n <= 0) return false;
          const def = ctx.game.content.items.get(id);
          return !!def && isCargoItem(def);
        }),
      variants(ctx) {
        const { game } = ctx;
        const near = cargoNear(game, me(ctx));
        return near.flatMap((cv) => {
          const vlabel = cargoDef(game, cv.kind)?.label.toLowerCase() ?? cv.kind;
          return Object.entries(game.char(me(ctx)).inventory)
            .filter(([id, n]) => {
              const def = game.content.items.get(id);
              return n > 0 && !!def && isCargoItem(def);
            })
            .slice(0, 12)
            .map(([id, n]) => ({
              key: `${cv.uid}|${id}`,
              label: `Load ${game.content.items.get(id)?.label ?? id} ×${n}${near.length > 1 ? ` into ${vlabel}` : ''}`,
              description: `${cargoWeightKg(game, cv.uid)} / ${cargoDef(game, cv.kind)?.maxKg ?? 0} kg loaded.`,
            }));
        });
      },
      minutes: 5,
      perform(ctx) {
        const [uid, itemId] = (ctx.variant?.key ?? '').split('|');
        if (!uid || !itemId) return;
        const qty = ctx.game.has(me(ctx), itemId);
        let moved = 0;
        for (let i = 0; i < qty; i++) {
          const r = loadCargoFromBag(ctx.game, me(ctx), uid, itemId, 1);
          if (!r.ok) {
            if (!moved) ctx.game.narrate(r.message, 'warn');
            break;
          }
          moved++;
        }
        if (moved)
          ctx.game.narrate(
            `Loaded ${moved} × ${ctx.game.content.items.get(itemId)?.label.toLowerCase() ?? itemId} onto the ${cargoDef(ctx.game, cargoOf(ctx.game.world)[uid]?.kind ?? '')?.label.toLowerCase() ?? 'cart'}.`,
            'info',
          );
      },
    });

    api.action({
      ...base,
      id: 'building.cargo-load-pile',
      label: 'Load ground pile onto cargo',
      visible: (ctx) => cargoNear(ctx.game, me(ctx)).length > 0 && pilesHere(ctx.game).length > 0,
      variants(ctx) {
        const { game } = ctx;
        const near = cargoNear(game, me(ctx));
        return near.flatMap((cv) =>
          pilesHere(game).flatMap((p) =>
            p.items.map((it) => ({
              key: `${cv.uid}|${p.id}|${it.id}`,
              label: `Load ${it.label} ×${it.qty} from ground`,
              description: `Into ${cargoDef(game, cv.kind)?.label.toLowerCase() ?? cv.kind}.`,
            })),
          ),
        );
      },
      minutes: 5,
      perform(ctx) {
        const [uid, pileId, itemId] = (ctx.variant?.key ?? '').split('|');
        if (!uid || !pileId || !itemId) return;
        const pile = pilesHere(ctx.game).find((p) => p.id === pileId);
        const qty = pile?.items.find((i) => i.id === itemId)?.qty ?? 0;
        let moved = 0;
        for (let i = 0; i < qty; i++) {
          const r = loadCargoFromPile(ctx.game, me(ctx), uid, pileId, itemId, 1);
          if (!r.ok) {
            if (!moved) ctx.game.narrate(r.message, 'warn');
            break;
          }
          moved++;
        }
        if (moved)
          ctx.game.narrate(`Loaded ${moved} × ${ctx.game.content.items.get(itemId)?.label.toLowerCase() ?? itemId} from the ground.`, 'info');
      },
    });

    api.action({
      ...base,
      id: 'building.cargo-to-site',
      label: 'Unload cargo onto building site',
      visible: (ctx) =>
        houses(ctx).some(open) &&
        cargoNear(ctx.game, me(ctx)).some((cv) =>
          Object.keys(containerContents(ctx.game, cargoContainerId(cv.uid))).some((id) => {
            const def = ctx.game.content.items.get(id);
            return !!def?.tags.some((t) => t === 'material' || t === 'building-material' || t.startsWith('material:'));
          }),
        ),
      variants: (ctx) =>
        each(ctx, open, (h) =>
          cargoNear(ctx.game, me(ctx)).map((cv) => ({
            key: cv.uid,
            label: `Unload ${cargoDef(ctx.game, cv.kind)?.label.toLowerCase() ?? cv.kind} onto ${h.name}`,
          })),
        ),
      minutes: 10,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        const res = unloadCargoToSite(ctx.game, me(ctx), c.way, c.h.id);
        ctx.game.narrate(res.message, res.ok ? 'good' : 'warn');
      },
    });

    api.action({
      ...base,
      id: 'building.cargo-unload',
      label: 'Take item from cargo vehicle',
      visible: (ctx) => cargoNear(ctx.game, me(ctx)).some((cv) => Object.keys(containerContents(ctx.game, cargoContainerId(cv.uid))).length > 0),
      variants(ctx) {
        return cargoNear(ctx.game, me(ctx)).flatMap((cv) =>
          Object.entries(containerContents(ctx.game, cargoContainerId(cv.uid)))
            .filter(([, n]) => n > 0)
            .map(([id, n]) => ({
              key: `${cv.uid}|${id}`,
              label: `Take ${ctx.game.content.items.get(id)?.label ?? id} (${n} in bed)`,
            })),
        );
      },
      minutes: 2,
      perform(ctx) {
        const [uid, itemId] = (ctx.variant?.key ?? '').split('|');
        if (!uid || !itemId) return;
        const r = unloadCargoToBag(ctx.game, me(ctx), uid, itemId, 1);
        ctx.game.narrate(r.message, r.ok ? 'info' : 'warn');
      },
    });

    api.action({
      ...base,
      id: 'building.cargo-dismiss',
      label: 'Return hired cargo vehicle',
      visible: (ctx) => cargoNear(ctx.game, me(ctx)).some((cv) => !!cv.hired),
      variants: (ctx) =>
        cargoNear(ctx.game, me(ctx))
          .filter((cv) => !!cv.hired)
          .map((cv) => ({ key: cv.uid, label: `Return ${cargoDef(ctx.game, cv.kind)?.label.toLowerCase() ?? cv.kind}` })),
      available(ctx) {
        const uid = ctx.variant?.key ?? '';
        const items = Object.values(containerContents(ctx.game, cargoContainerId(uid))).filter((n) => n > 0);
        if (items.length) return 'Empty the cargo bed first.';
        if (ridingCargo(ctx.game, me(ctx))?.uid === uid) return 'Step off it first.';
        return true;
      },
      minutes: 5,
      perform(ctx) {
        const uid = ctx.variant?.key ?? '';
        const cv = cargoOf(ctx.game.world)[uid];
        if (!cv) return;
        ctx.game.emit('building.cargo', { gone: uid });
        ctx.game.narrate(`The hired ${cargoDef(ctx.game, cv.kind)?.label.toLowerCase() ?? cv.kind} goes back.`, 'info');
      },
    });

    api.action({
      ...base,
      id: 'building.give-up',
      label: 'Give up the building site',
      visible: (ctx) => houses(ctx).some((h) => !h.place && h.own === me(ctx)),
      variants: (ctx) =>
        each(ctx, (h) => !h.place && h.own === me(ctx), () => [
          { key: 'yes', label: 'Give up the building site', description: 'Everything on it is cleared away, and the land is no longer yours.' },
        ]), // prettier-ignore
      available: (ctx) => !chosen(ctx)?.h.crew || 'Send the builders home first.',
      minutes: 60,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        ctx.game.emit('building.house', { gone: c.h.id });
        ctx.game.narrate('You pull up the pegs and roll up the string. Grass will do the rest.', 'info');
      },
    });

    api.action({
      ...base,
      id: 'building.extinguish',
      label: 'Put out fire',
      primary: true,
      visible: (ctx) => houses(ctx).some((h) => h.fire && Object.keys(h.fire).length > 0),
      variants: (ctx) =>
        each(
          ctx,
          (h) => !!h.fire && Object.keys(h.fire).length > 0,
          () => [{ key: 'douse', label: 'Douse the flames', description: 'Put out active fires before they spread or weaken the frame.' }],
        ),
      minutes: 15,
      perform(ctx) {
        const c = chosen(ctx);
        if (c) extinguishHouseFire(ctx.game, c.h.id, me(ctx));
      },
    });

    api.action({
      ...base,
      id: 'building.call-brigade',
      label: 'Call fire brigade',
      visible: (ctx) => houses(ctx).some((h) => h.fire && Object.keys(h.fire).length > 0 && !h.brigade),
      variants: (ctx) =>
        each(
          ctx,
          (h) => !!h.fire && Object.keys(h.fire).length > 0 && !h.brigade,
          (h) => {
            const q = brigadeQuote(ctx.game, h.place ?? h.id, h.district, false);
            return [
              {
                key: 'brigade',
                label: `${BRIGADE_LABEL[q.style]}${q.fee > 0 ? ` (${money(q.fee)})` : ''}`,
                description: `ETA ${q.eta} min. ${q.note}`,
              },
            ];
          },
        ),
      available: (ctx) => {
        const c = chosen(ctx);
        if (!c) return false;
        const q = brigadeQuote(ctx.game, c.h.place ?? c.h.id, c.h.district, false);
        return ctx.game.stat(me(ctx), MONEY) >= q.fee ? true : 'You can’t afford the emergency fee.';
      },
      minutes: 10,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        dispatchBrigadeToHouse(ctx.game, c.h.id, me(ctx));
      },
    });

    api.action({
      ...base,
      id: 'building.patch-breach',
      label: 'Seal pressure breach',
      primary: true,
      visible: (ctx) => houses(ctx).some((h) => !!h.breach),
      variants: (ctx) =>
        each(
          ctx,
          (h) => !!h.breach,
          (h) => [{ key: 'seal', label: 'Seal pressure breach', description: `Patch ${h.breach!.cause} breach and restore cabin pressure.` }],
        ),
      minutes: 20,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        const inv = ctx.actor.inventory ?? {};
        const patchId = Object.keys(inv).find((id) => (inv[id] ?? 0) > 0 && ctx.game.content.items.get(id)?.tags?.includes('space:repair'));
        if (patchId) {
          const patchLabel = ctx.game.content.items.get(patchId)?.label ?? patchId;
          ctx.game.give(ctx.actor.id, patchId, -1);
          patchHabitatBreach(ctx.game, c.h.id);
          ctx.game.narrate(`You bond a ${patchLabel} across the hull breach at ${c.h.name}. Cabin pressure locks steady.`, 'good');
          return;
        }
        patchHabitatBreach(ctx.game, c.h.id, me(ctx));
      },
    });

    api.action({
      ...base,
      id: 'building.clear-gutter',
      label: 'Clear blocked gutters',
      visible: (ctx) => houses(ctx).some((h) => !!h.gutterBlocked),
      variants: (ctx) =>
        each(
          ctx,
          (h) => !!h.gutterBlocked,
          () => [{ key: 'clear', label: 'Clear blocked gutters', description: 'Flush leaves and grit so rainwater stops soaking the walls.' }],
        ),
      minutes: 20,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        if (clearBlockedGutter(ctx.game, c.h.id)) {
          ctx.game.narrate(`You clear the gutters along ${c.h.name} so rain drains cleanly away.`, 'good');
        }
      },
    });

    api.action({
      ...base,
      id: 'building.repair-piece',
      label: 'Repair worn or damp pieces',
      visible: (ctx) =>
        houses(ctx).some((h) => {
          const sum = houseHealthSummary(ctx.game, h);
          return sum.damagedCount > 0 || sum.dampCount > 0;
        }),
      variants: (ctx) =>
        each(
          ctx,
          (h) => {
            const sum = houseHealthSummary(ctx.game, h);
            return sum.damagedCount > 0 || sum.dampCount > 0;
          },
          (h) => {
            const sum = houseHealthSummary(ctx.game, h);
            return [
              {
                key: 'mend',
                label: 'Repair up to 3 pieces',
                description: `${sum.damagedCount} worn, ${sum.dampCount} damp. Restores condition and awards trade XP.`,
              },
            ];
          },
        ),
      minutes: 30,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        const res = repairDamagedPieces(ctx.game, c.h.id, me(ctx), 3);
        if (res.repaired.length) {
          ctx.game.narrate(`You dry and mend ${res.repaired.length} piece${res.repaired.length > 1 ? 's' : ''} at ${c.h.name}.`, 'good');
        }
      },
    });

    api.action({
      ...base,
      id: 'building.hire-repair',
      label: 'Hire contractors to restore building',
      visible: (ctx) =>
        !!tradeIn(ctx.world) &&
        houses(ctx).some((h) => {
          const sum = houseHealthSummary(ctx.game, h);
          return sum.damagedCount > 0 || sum.dampCount > 0 || sum.gutterBlocked;
        }),
      variants: (ctx) =>
        each(
          ctx,
          (h) => {
            const sum = houseHealthSummary(ctx.game, h);
            return sum.damagedCount > 0 || sum.dampCount > 0 || sum.gutterBlocked;
          },
          (h) => {
            const sum = houseHealthSummary(ctx.game, h);
            const fee = Math.round(Math.max(1, sum.damagedCount + (sum.gutterBlocked ? 1 : 0)) * 18 * costOf(ctx.game));
            return [
              {
                key: 'restore',
                label: `Hire restoration crew (${money(fee)})`,
                description: 'Restore every worn or damp piece and clear blocked gutters.',
              },
            ];
          },
        ),
      available(ctx) {
        const c = chosen(ctx);
        if (!c) return 'Nothing to repair.';
        const sum = houseHealthSummary(ctx.game, c.h);
        const fee = Math.round(Math.max(1, sum.damagedCount + (sum.gutterBlocked ? 1 : 0)) * 18 * costOf(ctx.game));
        return ctx.game.stat(me(ctx), MONEY) >= fee ? true : `Needs ${money(fee)}.`;
      },
      minutes: 10,
      perform(ctx) {
        const c = chosen(ctx);
        if (!c) return;
        const sum = houseHealthSummary(ctx.game, c.h);
        const fee = Math.round(Math.max(1, sum.damagedCount + (sum.gutterBlocked ? 1 : 0)) * 18 * costOf(ctx.game));
        if (fee > 0) pay(ctx.game, me(ctx), -fee, { with: tradeIn(ctx.world)?.crew ?? 'Builders', category: 'housing', note: 'Repairs' });
        restoreAllPieces(ctx.game, c.h.id);
        ctx.game.narrate(`The restoration crew leaves ${c.h.name} dry, sound, and freshly patched.`, 'good');
      },
    });

    api.panel({
      id: 'building.house',
      slot: SLOTS.me,
      order: 24,
      render(game, ctx) {
        const mine = Object.values(housesOf(game.world)).filter((h) => worksOn(game, ctx.viewer, h));
        const carts = Object.values(cargoOf(game.world)).filter((cv) => cv.own === ctx.viewer);
        if (!mine.length && !carts.length) return null;
        const blocks: Panel['blocks'] = mine.flatMap((h): Panel['blocks'] => {
          const left = toCome(game, h);
          const where = game.world.districts[h.district]?.name ?? h.district;
          if (!left.length) return [{ type: 'text', text: `${h.name}, outside ${where}: finished.` }];
          const e = estimate(game, h);
          const all = left.length;
          const short = takeFrom(game, h.stock, e.needs).short;
          const come = h.coming?.[0];
          return [
            { type: 'text', text: `${h.name}, outside ${where}: ${all} piece${all > 1 ? 's' : ''} to go, ${Math.max(1, Math.round(e.hours))} hours of work.`, strong: true },
            { type: 'text', text: `Now: ${stageOf(left[0]!)}.${h.crew ? ' Builders are on it.' : ''}${h.place ? ' You can live in it already.' : ''}` },
            ...(h.machines?.length
              ? [
                  {
                    type: 'text' as const,
                    text: `Machines on site: ${h.machines.map((m) => machineDef(game, m.kind)?.label.toLowerCase() ?? m.kind).join(', ')}.`,
                    tone: 'muted' as const,
                  },
                ]
              : []),
            ...(short.length ? [{ type: 'text' as const, text: `Still needed: ${needSays(short, 8)}.`, tone: 'muted' as const }] : []),
            ...(come ? [{ type: 'text' as const, text: `Material arrives ${fmtDateTime(come.at)}.`, tone: 'muted' as const }] : []),
          ];
        }); // prettier-ignore
        if (carts.length) {
          blocks.push({
            type: 'text',
            text: `Cargo vehicles: ${carts
              .map((cv) => {
                const def = cargoDef(game, cv.kind);
                return `${def?.label ?? cv.kind} (${cargoWeightKg(game, cv.uid)} / ${def?.maxKg ?? 0} kg)`;
              })
              .join(', ')}.`,
            tone: 'muted',
          });
        }
        return { title: mine.length > 1 ? 'Your houses' : mine.length ? 'Your house' : 'Your cargo', blocks };
      },
    });

    api.text('building.start', [
      'Four pegs, a ball of string, and grass in between. If you squint, there is a house.',
      'You walk round the edge of it twice. This is where the front door goes.',
    ]);
    api.text('building.work', [
      'You work on {stage} until your arms give notice.',
      'Measure, cut, swear, measure again. {stage}: a little further.',
      'You get on with {stage}. From the road, somebody waves.',
    ]);
    api.text('building.gather', [
      'You go back and forth until the heap beside the house is worth looking at.',
      'Bend, lift, carry, and again. The heap grows.',
    ]);
    api.text('building.delivered', ['A load of building material has been set down beside the house. None of it is where you would have put it.']);
    api.text('building.order', ['You read out the list twice. They read it back wrong, and then right.', 'You put in the order.']);
    api.text('building.hire', [
      'Three people look at your drawing for a long time. One of them breathes in through their teeth. They start in the morning.',
      'You shake on it. They have done this before, and one of them has even done it well.',
    ]);
    api.text('building.crew.done', ['The builders sweep up after themselves, more or less. The house is finished.']);
    api.text('building.crew.unpaid', ['The builders have looked at what you can pay and at what is left to do. They pack up and go.']);
    api.text('building.livable', [
      'There is a roof, and a floor, and a door that shuts. You could live in it.',
      'You close the front door behind you, from the inside, for the first time.',
    ]);
    api.text('building.done', ['You put the last of it in place, step back, and there is nothing left on the list. It is a house.']);
    api.text('building.move-in', [
      'Every box you carry in echoes, and then, slowly, it stops echoing.',
      'You put the kettle on first. Now it is home.',
    ]);
    api.text('building.alter', ['You go round with chalk, marking what goes and what stays.']);
    api.text('building.fall.soft', [
      'Your foot finds nothing there, and then the ground catches you all at once. Bruised, mostly.',
      'You drop harder than you meant to and lie still a moment, glad nothing snapped.',
    ]);
    api.text('building.fall.hurt', [
      'You step off into air and hit the ground hard. Something does not feel right.',
      'A long drop, a sharp stop, and a reminder to mind the edge next time.',
    ]);
  },
};
