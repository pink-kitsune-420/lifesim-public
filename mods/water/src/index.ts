// Water: from the river to the tap, and from the plughole to the sewage works. Mains burst, pipes freeze, storms get into the
// drains, and the pumps need electricity. Where there are no pipes, it is carried in by the bucket. Everything else only ever
// asks core-life whether the taps run, so in a world without this mod they always do.
import { SLOTS, fmtDateTime, type ActionCtx, type Game, type Id, type ModApi, type ModDefinition, type Panel } from '@lifesim/engine';
import {
  absorbNutrients,
  backedAt,
  carriedTo,
  contractAcuteAilment,
  diceFor,
  digestionOf,
  dryAt,
  foulAt,
  fromJugs,
  hasPower,
  hotWaterAt,
  isStopcockOff,
  keepWater,
  keptAt,
  KEPT_MOST,
  lateralBackedAt,
  outdoorTemp,
  isStormy,
  registerActionCategory,
  registerWasteDischargeSink,
  say,
  stepDigestionNeeds,
  tapsOf,
  useBathroom,
  useWater,
  worldPositionOf,
  type PipeTrouble,
  type TradeGoods,
} from '@lifesim/mod-core-life';
import { registerFurniture } from '@lifesim/mod-home';
import { netOf, pumpsRun, towerNow, troublesOf, waterOf, type WaterDef } from './net';
import { floodSewers, parseLateralTag, registerSewers } from './sewers';
import {
  CARRY,
  clearLateral,
  DRIPPING,
  layPipes,
  registerWaterState,
  runWater,
  settleWater,
  toggleStopcock,
  TROUBLE,
  unreportedLeaks,
} from './state';

import {
  compostSludge,
  emptyCesspit,
  ensureSanitationWorld,
  operateTreatmentStage,
  receiveWasteAtDistrict,
  registerSanitationEvents,
  SANITATION_ITEMS,
  SANITATION_MODE,
  sanitationAtDistrict,
  sanitationModeOf,
  sanitationSitesOf,
  stepSanitation,
  TREATMENT_STAGES,
  useReclaimedWater,
} from './sanitation';

export * from './net';
export * from './sanitation';
export * from './sewers';
export * from './state';

const me = (ctx: ActionCtx) => ctx.actor.id;
const districtOf = (game: Game, who: Id): Id | undefined => game.world.places[game.char(who).location]?.district;
const back = (t: PipeTrouble | undefined): string =>
  t?.until === undefined ? 'Nobody can say when it will be put right.' : `They hope to have it right by ${fmtDateTime(t.until)}.`;
const atHome = (ctx: Pick<ActionCtx, 'actor' | 'place'>): boolean => !!ctx.actor.isPlayer && ctx.actor.homeId === ctx.place.id;
const BUCKETS = 20;
const SOURCES: Record<string, { label: string; minutes: number; text: string }> = {
  well: { label: 'Fetch water from the well', minutes: 15, text: 'water.fetch.well' },
  pump: { label: 'Fetch water from the pump', minutes: 12, text: 'water.fetch.pump' },
  stream: { label: 'Fetch water from the stream', minutes: 20, text: 'water.fetch.stream' },
  tanker: { label: 'Queue at the water tanker', minutes: 25, text: 'water.fetch.tanker' },
};
/** Where somebody at home without running water gets it from now, or null. */
function sourceFor(game: Game, home: Id): keyof typeof SOURCES | null {
  const by = carriedTo(game.world, home);
  if (by) return by in SOURCES ? by : 'well';
  if (!dryAt(game.world, home)) return null;
  const cut = tapsOf(game.world).dry[game.world.places[home]!.district];
  // They send one round once it has gone on for a while.
  return cut && game.world.time - cut.since >= 120 ? 'tanker' : null;
}
/** Views say what somebody stands at by an id of this kind among the things in reach, and whose it is. */
export const waterToken = (by: string, district: Id): string => `water:${by}:${encodeURIComponent(district)}`;
export const stopcockToken = (placeId: Id): string => `stopcock:${encodeURIComponent(placeId)}`;
export const lateralToken = (placeId: Id): string => `lateral:${encodeURIComponent(placeId)}`;
const tokenPlace = (game: Game, who: Id, prefix: string): Id | null => {
  const pos = worldPositionOf(game.world, who);
  const found = pos?.beside?.find((b) => b.startsWith(`${prefix}:`));
  return found ? decodeURIComponent(found.slice(prefix.length + 1)) : null;
};
const blockedLateralInRoom = (ctx: Pick<ActionCtx, 'game' | 'place' | 'actor'>): Id | null => {
  const beside = tokenPlace(ctx.game, ctx.actor.id, 'lateral');
  if (beside && lateralBackedAt(ctx.game.world, beside)) return beside;
  if (lateralBackedAt(ctx.game.world, ctx.place.id)) return ctx.place.id;
  if (ctx.place.kind === 'sewer') {
    const roomId = (ctx.actor.flags.rooms as Record<string, string> | undefined)?.[ctx.place.id];
    const room = ctx.place.rooms?.find((r) => r.id === roomId) ?? ctx.place.rooms?.[0];
    for (const tag of room?.tags ?? []) {
      const parsed = parseLateralTag(tag);
      if (parsed && lateralBackedAt(ctx.game.world, parsed.placeId)) return parsed.placeId;
    }
  }
  return null;
};
const stopcockTarget = (ctx: Pick<ActionCtx, 'game' | 'place' | 'actor'>): Id | null => {
  const beside = tokenPlace(ctx.game, ctx.actor.id, 'stopcock');
  if (beside && ctx.game.world.places[beside]) return beside;
  if (atHome(ctx) && !ctx.place.tags.includes('no-pipes') && !carriedTo(ctx.game.world, ctx.place.id)) return ctx.place.id;
  return null;
};
const hasClearingTool = (ctx: ActionCtx) =>
  Object.entries(ctx.actor.inventory).some(([id, n]) => {
    if (n <= 0) return false;
    const tags = ctx.game.content.items.get(id)?.tags ?? [];
    return tags.includes('tool:digging') || tags.includes('tool:wrench') || tags.includes('tool:plumbing');
  });
/** The well, pump or tanker they stand at out in the street, or null. */
function standsAt(game: Game, who: Id): { by: string; district: Id } | null {
  const pos = worldPositionOf(game.world, who);
  if (pos?.room !== null) return null;
  const [, by, district] = pos.beside?.find((b) => b.startsWith('water:'))?.split(':') ?? [];
  return by && district && by in SOURCES ? { by, district: decodeURIComponent(district) } : null;
}
/** Why somebody at a well in a district has no use for buckets, or null. */
export function noFetching(game: Game, who: Id, district: Id): string | null {
  const home = game.char(who).homeId;
  if (!home || game.world.places[home]?.district !== district) return 'It is too far to carry it home from here.';
  if (!carriedTo(game.world, home) && !dryAt(game.world, home)) return 'The taps at home are running.';
  return keptAt(game.world, home) > KEPT_MOST - BUCKETS / 2 ? 'Everything that holds water is full.' : null;
}
/** Where they are fetching it from now, and which home it is for. */
function fetching(ctx: ActionCtx): { from: (typeof SOURCES)[string]; home: Id } | null {
  const at = standsAt(ctx.game, me(ctx));
  const home = ctx.actor.homeId;
  if (at) return home ? { from: SOURCES[at.by]!, home } : null;
  const by = atHome(ctx) ? sourceFor(ctx.game, ctx.place.id) : null;
  return by ? { from: SOURCES[by]!, home: ctx.place.id } : null;
}
/** Whether somebody sensible would fill the bath now. */
const looksBad = (game: Game, net: WaterDef): boolean =>
  isStormy(game.world) || outdoorTemp(game.world) <= -2 || !pumpsRun(game.world, net) || troublesOf(game.world).length > 0;

function stateOf(game: Game, who: Id): string {
  const home = game.char(who).homeId;
  if (!home || !game.world.places[home]) return '';
  const { world } = game;
  return [home in tapsOf(world).frozen ? 'frozen' : dryAt(world, home) ? 'dry' : '', foulAt(world, home) ? 'foul' : '', backedAt(world, home) ? 'backed' : ''].filter(Boolean).join(' '); // prettier-ignore
}

export const water: ModDefinition = {
  id: 'water',
  name: 'Water',
  version: '0.1.0',
  description:
    'Water from the river to the tap and back again: works, towers, mains and sewers, wells where there are none, and what happens when one gives way.',
  requires: { 'core-life': '^0.3.2' },
  loadAfter: ['home', 'phone', 'weather', 'power', 'style'],
  tags: ['world'],
  setup(api: ModApi) {
    api.defineRegistry<WaterDef>('water-nets');
    api.worldOption({
      id: TROUBLE,
      anytime: true,
      label: 'Trouble with the water',
      type: 'select',
      default: 'some',
      description: 'Mains burst, pipes freeze, and heavy rain comes back up the drains.',
      options: [
        { value: 'never', label: 'Never by itself' },
        { value: 'some', label: 'Now and then' },
        { value: 'often', label: 'Often' },
      ],
    });
    api.worldOption({
      id: CARRY,
      anytime: true,
      label: 'Carry water where there are no pipes',
      type: 'boolean',
      default: true,
      description: 'In villages with a well, washing and cooking use up what you have fetched.',
    });
    api.worldOption({
      id: SANITATION_MODE,
      anytime: true,
      label: 'Cesspits, privies & sewage treatment',
      type: 'select',
      default: 'gentle',
      description:
        'Gentle: steady cesspit fill & 4-stage sewage processing. Realistic: faster fill and overflow contaminates groundwater. Off: disabled.',
      options: [
        { value: 'gentle', label: 'Gentle (balanced)' },
        { value: 'realistic', label: 'Realistic (overflow risk)' },
        { value: 'off', label: 'Off (disabled)' },
      ],
    });
    for (const item of SANITATION_ITEMS) if (!api.content.items.has(item.id)) api.item(item);
    const tradeGoods = api.registry<TradeGoods>('trade-goods');
    for (const id of ['compost-fertilizer', 'biogas-canister']) {
      tradeGoods.add({ id, buyers: ['shop:groceries', 'shop:hardware', 'shop:gear', 'market', 'warehouse', 'workshop'] });
    }
    registerActionCategory(api, { id: 'Water', group: 'purpose', order: 29, description: 'Fetching it, saving it, and doing without' });
    registerWaterState(api);
    registerSanitationEvents(api);
    registerWasteDischargeSink('water.sanitation-sink', (game, ev) => {
      receiveWasteAtDistrict(game, ev.district, ev);
    });
    registerSewers(api);
    api.on('player.set', (_ev, game) => {
      layPipes(game);
      settleWater(game);
      ensureSanitationWorld(game);
    });
    api.system({ id: 'water.flow', every: 15, run: runWater });
    api.system({ id: 'water.sewers', every: 15, run: floodSewers });
    api.system({
      id: 'water.sanitation-tick',
      every: 60,
      run(game) {
        ensureSanitationWorld(game);
        stepSanitation(game);
        if (game.world.characters[game.world.playerId]) {
          stepDigestionNeeds(game, game.world.playerId, sanitationModeOf(game));
        }
      },
    });
    api.system({
      id: 'water.notice',
      each: 'player',
      every: 15,
      run(game) {
        const { id, flags, homeId } = game.player;
        const now = stateOf(game, id);
        const was = (flags.waterTold as string | undefined) ?? '';
        if (now === was) return;
        game.setFlag(id, 'waterTold', now || null);
        if (!flags.hasActed || !homeId) return;
        const about = { who: id, at: homeId };
        const cut = tapsOf(game.world).dry[game.world.places[homeId]!.district];
        const fresh = now.split(' ').filter((w) => w && !was.split(' ').includes(w));
        if (fresh.includes('dry')) game.narrate(`${say(game, 'water.dry', {}, about)} There is no water at home: ${cut?.why}. ${back(cut)}`, 'warn');
        if (fresh.includes('frozen')) game.narrate(say(game, 'water.frozen', {}, about), 'warn');
        if (fresh.includes('foul')) game.narrate(`${say(game, 'water.foul', {}, about)} ${back(foulAt(game.world, homeId)!)}`, 'warn');
        if (fresh.includes('backed')) game.narrate(`${say(game, 'water.backed', {}, about)} ${back(backedAt(game.world, homeId)!)}`, 'warn');
        if (!now) game.narrate(say(game, 'water.back', {}, about), 'good');
      },
    });
    api.text('water.dry', [
      'The tap coughs twice, gives you a spoonful of brown water, and stops.',
      'You turn the tap. It sighs at you.',
      'Somewhere in the wall a pipe knocks, and then nothing comes out.',
    ]);
    api.text('water.frozen', [
      'Nothing comes out of the taps at home. Outside, the pipe up the wall is furred with ice.',
      'The pipes at home have frozen. You can hear them thinking about it.',
    ]);
    api.text('water.foul', [
      'A notice through every door: boil the water before you drink it.',
      'The water people have been round with leaflets. Boil it first, all of it, until they say so.',
    ]);
    api.text('water.backed', [
      'The drains at home have started coming up instead of going down. The smell introduces itself.',
      'The plughole gurgles, and something grey comes up to look at you.',
    ]);
    api.text('water.back', [
      'The taps at home spit, bang, and run clear again.',
      'Water. It runs brown, then white, then like water. All is well under the street.',
    ]);
    api.text('water.fetch.well', [
      'Down goes the bucket, up comes the bucket, twice. Your arms know the way home.',
      'Two buckets and a yoke, and hardly any of it down your leg.',
      'There is a queue at the well, and with it everything that happened since yesterday.',
    ]);
    api.text('water.fetch.pump', [
      'Forty strokes, rest at twenty. Two buckets, full to the brim.',
      'The pump shrieks, catches, and gives. You carry it home without spilling much.',
    ]);
    api.text('water.fetch.stream', ['You go upstream of everybody, fill two buckets, and walk back slower than you came.']);
    api.text('water.fetch.tanker', [
      'You queue behind half the street with every bottle you own. By the time you get there you know everybody.',
      'A man in a yellow jacket fills your jugs and tells you it won’t be long. He has told everybody that.',
    ]);

    api.action({
      id: 'water.fetch',
      label: (ctx) => (fetching(ctx)?.from ?? SOURCES.well!).label,
      category: 'Water',
      primary: true,
      visible: (ctx) => !!fetching(ctx),
      available: (ctx) => {
        const at = standsAt(ctx.game, me(ctx));
        const no = at && noFetching(ctx.game, me(ctx), at.district);
        if (no) return no;
        if (keptAt(ctx.game.world, fetching(ctx)!.home) > KEPT_MOST - BUCKETS / 2) return 'Everything that holds water is full.';
        return ctx.game.stat(me(ctx), 'need.energy') < 8 ? 'You are too tired to carry it.' : true;
      },
      note: (ctx) => `${Math.floor(keptAt(ctx.game.world, fetching(ctx)!.home))} litres in the house`,
      minutes: (ctx) => fetching(ctx)?.from.minutes ?? 15,
      perform(ctx) {
        const { from, home } = fetching(ctx)!;
        keepWater(ctx.game, home, keptAt(ctx.game.world, home) + BUCKETS);
        ctx.game.addStats(me(ctx), { 'need.energy': -3, 'need.social': from.text === 'water.fetch.stream' ? 0 : 2 });
        ctx.game.narrate(say(ctx.game, from.text, {}, { who: me(ctx), at: home }), 'info');
      },
    });
    api.action({
      id: 'water.sip',
      label: 'Have a drink of water',
      category: 'Water',
      visible: (ctx) => !!standsAt(ctx.game, me(ctx)),
      minutes: 2,
      perform(ctx) {
        absorbNutrients(ctx.game, me(ctx), { hydration: 24 }, { carbsGrams: 0 });
        ctx.game.addStats(me(ctx), { 'need.energy': 2 });
        const { by } = standsAt(ctx.game, me(ctx))!;
        ctx.game.narrate(by === 'tanker' ? 'A paper cup of it, lukewarm, from a man with a clipboard.' : 'Cold enough to hurt your teeth. You drink out of your hands.', 'info'); // prettier-ignore
      },
    });
    api.action({
      id: 'water.fill',
      label: 'Fill the bath and every jug',
      category: 'Water',
      description: 'So that there is some if the taps stop.',
      visible(ctx) {
        const net = netOf(ctx.game.world, ctx.place.district);
        return (
          atHome(ctx) && !!net && net.districts.includes(ctx.place.district) && !fromJugs(ctx.game.world, ctx.place.id) && looksBad(ctx.game, net)
        );
      },
      available: (ctx) =>
        foulAt(ctx.game.world, ctx.place.id) ? 'Not with what is coming out of the tap today.' : keptAt(ctx.game.world, ctx.place.id) >= 80 ? 'They are full.' : true, // prettier-ignore
      minutes: 10,
      perform(ctx) {
        keepWater(ctx.game, ctx.place.id, 80);
        ctx.game.narrate('The bath, the big pan, two jugs and a vase. Let it come.', 'info');
      },
    });
    api.action({
      id: 'water.use-bathroom',
      label: 'Use restroom / privy',
      category: 'Water',
      minutes: 4,
      visible(ctx) {
        const d = digestionOf(ctx.game, ctx.actor.id);
        if (!d?.enabled || d.bladder + d.bowel < 1) return false;
        const okTag = ctx.place.tags.some((t) =>
          ['home', 'cafe', 'pub', 'shop', 'clinic', 'hospital', 'office', 'civic', 'park', 'spa', 'hotel', 'inn'].includes(t),
        );
        return okTag || !!sanitationAtDistrict(ctx.game.world, ctx.place.district);
      },
      perform(ctx) {
        const res = useBathroom(ctx.game, ctx.actor.id);
        if (!res.ok) return;
        if (ctx.game.content.stats.has('need.fun')) ctx.game.addStats(ctx.actor.id, { 'need.fun': 3 });
        const site = sanitationAtDistrict(ctx.game.world, ctx.place.district);
        ctx.game.narrate(
          `You freshen up and use the facilities (${Math.round(res.totalGrams)} g routed to ${site?.label ?? 'local drains'}).`,
          'good',
        );
      },
    });
    api.action({
      id: 'water.boil',
      label: 'Boil some water',
      category: 'Water',
      description: 'Four litres, fit to drink once it has cooled.',
      visible: (ctx) => atHome(ctx) && ctx.place.tags.includes('kitchen') && !!foulAt(ctx.game.world, ctx.place.id),
      available: (ctx) =>
        dryAt(ctx.game.world, ctx.place.id) ?? (hasPower(ctx.game.world, ctx.place.id) ? keptAt(ctx.game.world, ctx.place.id) < KEPT_MOST - 4 || 'There is nothing left to put it in.' : 'There is no power to boil it with.'), // prettier-ignore
      minutes: 15,
      perform(ctx) {
        keepWater(ctx.game, ctx.place.id, keptAt(ctx.game.world, ctx.place.id) + 4);
        ctx.game.narrate('You boil the big pan, let it cool with a plate on top, and pour it into jugs.', 'info');
      },
    });
    api.action({
      id: 'water.thaw',
      label: 'Thaw the pipes',
      category: 'Water',
      primary: true,
      description: 'Hot cloths, patience, and starting at the tap end.',
      visible: (ctx) => atHome(ctx) && ctx.place.id in tapsOf(ctx.game.world).frozen,
      minutes: (ctx) => (hasPower(ctx.game.world, ctx.place.id) ? 25 : 60),
      perform(ctx) {
        ctx.game.emit('world.taps', { frozen: { [ctx.place.id]: null } });
        drip(ctx.game, ctx.place.id);
        ctx.game.narrate('A tick, a trickle, and then the whole tap at once. You leave it dripping for the night.', 'good');
      },
    });
    const drip = (game: Game, home: Id) =>
      game.setFlag(undefined, DRIPPING, { ...(game.world.flags[DRIPPING] as object | undefined), [home]: game.world.time + 14 * 60 } as never);
    api.action({
      id: 'water.drip',
      label: 'Leave a tap dripping',
      category: 'Water',
      description: 'Moving water doesn’t freeze.',
      visible: (ctx) =>
        atHome(ctx) &&
        !!netOf(ctx.game.world, ctx.place.district)?.districts.includes(ctx.place.district) &&
        !netOf(ctx.game.world, ctx.place.district)!.inside &&
        outdoorTemp(ctx.game.world) <= 0,
      available: (ctx) =>
        dryAt(ctx.game.world, ctx.place.id) ??
        (Number((ctx.game.world.flags[DRIPPING] as Record<Id, number> | undefined)?.[ctx.place.id] ?? -1) > ctx.game.world.time
          ? 'It is dripping already.'
          : true),
      minutes: 2,
      perform(ctx) {
        drip(ctx.game, ctx.place.id);
        ctx.game.narrate('Drip. Drip. Drip. You will be glad of it in the morning.', 'info');
      },
    });
    api.action({
      id: 'water.stopcock',
      label: (ctx) => {
        const id = stopcockTarget(ctx);
        return id && isStopcockOff(ctx.game.world, id) ? 'Turn on the water stopcock' : 'Shut off the water stopcock';
      },
      category: 'Water',
      description: 'Turns off or restores the water supply pipe for this building.',
      visible: (ctx) => !!stopcockTarget(ctx),
      minutes: 2,
      perform(ctx) {
        const target = stopcockTarget(ctx)!;
        const name = ctx.game.world.places[target]?.name ?? 'the building';
        const off = toggleStopcock(ctx.game, target);
        ctx.game.narrate(
          off
            ? `You crank the stopcock shut at ${name}. The pipes stop humming.`
            : `You open the stopcock at ${name}. Cold water rushes back up the riser.`,
          'info',
        );
      },
    });
    api.action({
      id: 'water.clear-lateral',
      label: 'Clear the blocked drain lateral',
      category: 'Water',
      primary: true,
      description: 'Unblock the pipe connecting this building to the street sewer main.',
      note: (ctx) => (hasClearingTool(ctx) ? 'with your tool' : 'a spade or wrench makes it quicker'),
      visible: (ctx) => !!blockedLateralInRoom(ctx),
      available: (ctx) => ctx.game.stat(me(ctx), 'need.energy') >= 12 || 'You are too tired to wrestle with a choked drain.',
      minutes: (ctx) => (hasClearingTool(ctx) ? 25 : 45),
      perform(ctx) {
        const target = blockedLateralInRoom(ctx)!;
        const name = ctx.game.world.places[target]?.name ?? 'the building';
        clearLateral(ctx.game, target);
        ctx.game.addStats(me(ctx), { 'need.energy': hasClearingTool(ctx) ? -8 : -14, 'need.hygiene': -28, 'need.fun': 3 });
        ctx.game.narrate(`With a heavy rush the blockage in ${name}’s drain lateral breaks loose and shoots down into the main sewer.`, 'good');
      },
    });
    api.action({
      id: 'water.report',
      label: 'Ring up about the water',
      category: 'Water',
      description: 'They come sooner when they know where to look.',
      visible: (ctx) => {
        const at = districtOf(ctx.game, me(ctx));
        return !!ctx.actor.isPlayer && api.isLoaded('phone') && !!at && (!!tapsOf(ctx.game.world).dry[at] || !!tapsOf(ctx.game.world).backed[at]);
      },
      available: (ctx) => (unreportedLeaks(ctx.game, districtOf(ctx.game, me(ctx))!).length ? true : 'They know, and they are on their way.'),
      minutes: 5,
      perform(ctx) {
        const at = districtOf(ctx.game, me(ctx))!;
        ctx.game.emit('water.change', { told: unreportedLeaks(ctx.game, at).map((t) => t.id), sooner: 0.6 });
        settleWater(ctx.game);
        const t = tapsOf(ctx.game.world);
        ctx.game.narrate(
          `${netOf(ctx.game.world, at)!.name} thanks you, and asks you to describe the smell. ${back(t.dry[at] ?? t.backed[at])}`,
          'info',
        );
      },
    });
    if (api.isLoaded('phone')) api.registry<{ id: string }>('needs-phone').add({ id: 'water.report' });
    if (api.isLoaded('home'))
      registerFurniture(
        api,
        { id: 'rain-barrel', slot: 'barrel', name: 'a rain barrel under the gutter', size: 'bulky' },
        'Rain barrel',
        45,
        'Fills itself when it rains. Good for washing, and for not needing anybody.',
      );

    // Out of the jug, or out of the tap whatever the notice says.
    api.patch('action', 'core-life.drink-water', (def) => ({
      ...def,
      label: (ctx) =>
        foulAt(ctx.game.world, ctx.place.id) && keptAt(ctx.game.world, ctx.place.id) < 1 ? 'Drink the tap water anyway' : 'Drink a glass of water',
      perform(ctx) {
        const { game, place } = ctx;
        const bad = !!foulAt(game.world, place.id) && !fromJugs(game.world, place.id);
        if (bad && keptAt(game.world, place.id) >= 1) {
          keepWater(game, place.id, keptAt(game.world, place.id) - 1);
          return def.perform(ctx);
        }
        def.perform(ctx);
        if (!bad) return;
        const ill = diceFor(game, `tap|${me(ctx)}`).next() < 0.35;
        game.narrate(
          ill ? 'It tastes of pennies and pond. A few hours later, so do you.' : 'It tastes of pennies. You wait. Nothing happens, this time.',
          'warn',
        );
        if (ill) contractAcuteAilment(game, me(ctx), 'ail.food-poisoning', { silent: true });
      },
    }));

    api.panel({
      id: 'water.notes',
      slot: SLOTS.notes,
      order: 7,
      render(game, ctx) {
        const home = ctx.viewer && game.char(ctx.viewer).homeId;
        if (!home || !game.world.places[home]) return null;
        const [dry, foul, backed] = [dryAt(game.world, home), foulAt(game.world, home), backedAt(game.world, home)];
        const hot = hotWaterAt(game.world, home);
        const lines = [
          ...(dry
            ? [
                isStopcockOff(game.world, home)
                  ? `${dry} Open the stopcock when you want water again.`
                  : `${dry} ${home in tapsOf(game.world).frozen ? 'Thaw them, or wait for milder weather.' : back(tapsOf(game.world).placeDry?.[home] ?? tapsOf(game.world).dry[game.world.places[home]!.district])}`,
              ]
            : []),
          ...(!dry && !hot.hot && hot.source !== 'none' && hot.source !== 'wood-range' ? [`Cold water only: ${hot.why}`] : []),
          ...(foul ? [`Boil the water first: ${foul.why}. ${back(foul)}`] : []),
          ...(backed ? [`The drains are coming up: ${backed.why}. ${back(backed)}`] : []),
          ...(fromJugs(game.world, home) ? [`${Math.floor(keptAt(game.world, home))} litres of water in the house.`] : []),
        ]; // prettier-ignore
        return lines.length ? { title: 'Water', blocks: [{ type: 'text', text: lines.join(' ') }] } : null;
      },
    });
    api.action({
      id: 'water.empty-cesspit',
      label: 'Empty cesspit / pump septic',
      category: 'Water',
      description: 'Dredge sludge into haulage barrels. Carrying quicklime halves the mess and cures part of it into compost.',
      minutes: 35,
      visible(ctx) {
        if (!ctx.actor.isPlayer) return false;
        const tok = tokenPlace(ctx.game, ctx.actor.id, 'sanitation');
        const byTok = tok ? sanitationSitesOf(ctx.game.world).find((s) => s.id === tok) : undefined;
        if (byTok && (byTok.kind === 'privy-cesspit' || byTok.kind === 'septic-tank')) return true;
        const here = sanitationAtDistrict(ctx.game.world, ctx.place.district);
        return !!here && (here.kind === 'privy-cesspit' || here.kind === 'septic-tank') && here.fill >= 15;
      },
      variants: (ctx) =>
        sanitationSitesOf(ctx.game.world)
          .filter(
            (s) =>
              (s.kind === 'privy-cesspit' || s.kind === 'septic-tank') &&
              (s.district === ctx.place.district || s.id === tokenPlace(ctx.game, ctx.actor.id, 'sanitation')),
          )
          .map((s) => ({
            key: s.id,
            label: `Empty ${s.label} (${Math.round(s.fill)}% full)`,
            description: s.overflowing ? 'Overflowing! Clear urgently to prevent groundwater fouling.' : `Odor level ${s.odor}%.`,
          })),
      perform(ctx) {
        const res = emptyCesspit(ctx.game, me(ctx), ctx.variant!.key);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not empty cesspit.', 'warn');
      },
    });
    api.action({
      id: 'water.compost-sludge',
      label: 'Compost sludge into fertilizer',
      category: 'Water',
      description: 'Cure 2× Cesspit Sludge (or 1× Sludge + 1× Quicklime Sack) into nutrient-rich Cured Compost Fertilizer.',
      minutes: 25,
      visible: (ctx) => !!ctx.actor.isPlayer && (ctx.actor.inventory['raw-sludge'] ?? 0) >= 1,
      available(ctx) {
        const inv = ctx.actor.inventory;
        if ((inv['raw-sludge'] ?? 0) >= 2 || ((inv['raw-sludge'] ?? 0) >= 1 && (inv['quicklime-sack'] ?? 0) >= 1)) return true;
        return 'Need 2× Cesspit Sludge (or 1× Sludge + 1× Quicklime Sack).';
      },
      perform(ctx) {
        const res = compostSludge(ctx.game, me(ctx));
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not compost sludge.', 'warn');
      },
    });
    api.action({
      id: 'water.operate-treatment',
      label: 'Run sewage treatment stage',
      category: 'Water',
      description: 'Advance bar-screening, settling, aeration, or anaerobic digestion to reclaim water, compost, and biogas.',
      minutes: 30,
      visible(ctx) {
        if (!ctx.actor.isPlayer) return false;
        const tok = tokenPlace(ctx.game, ctx.actor.id, 'sanitation');
        const byTok = tok ? sanitationSitesOf(ctx.game.world).find((s) => s.id === tok) : undefined;
        if (byTok && byTok.kind !== 'privy-cesspit' && byTok.kind !== 'septic-tank') return true;
        const here = sanitationAtDistrict(ctx.game.world, ctx.place.district);
        return !!here && here.kind !== 'privy-cesspit' && here.kind !== 'septic-tank';
      },
      variants: (ctx) =>
        sanitationSitesOf(ctx.game.world)
          .filter(
            (s) =>
              s.kind !== 'privy-cesspit' &&
              s.kind !== 'septic-tank' &&
              (s.district === ctx.place.district || s.id === tokenPlace(ctx.game, ctx.actor.id, 'sanitation')),
          )
          .map((s) => ({
            key: s.id,
            label: `${TREATMENT_STAGES[s.stage]} (${s.label})`,
            description: `Load ${Math.round(s.fill)}% · ${s.treatedBatches} completed cycle${s.treatedBatches === 1 ? '' : 's'}.`,
          })),
      perform(ctx) {
        const res = operateTreatmentStage(ctx.game, me(ctx), ctx.variant!.key);
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not operate treatment stage.', 'warn');
      },
    });
    api.action({
      id: 'water.use-reclaimed-water',
      label: 'Pour reclaimed water into tank',
      category: 'Water',
      description: 'Add 25 litres of clarified non-potable water to household storage.',
      minutes: 5,
      visible: (ctx) => atHome(ctx) && (ctx.actor.inventory['reclaimed-water'] ?? 0) >= 1,
      perform(ctx) {
        const res = useReclaimedWater(ctx.game, me(ctx));
        if (!res.ok) ctx.game.narrate(res.reason ?? 'Could not pour reclaimed water.', 'warn');
      },
    });
    api.panel({
      id: 'water.net',
      slot: SLOTS.me,
      order: 61,
      render(game, ctx) {
        const dist = ctx.viewer ? districtOf(game, ctx.viewer) : undefined;
        const net = netOf(game.world, dist);
        const san = sanitationAtDistrict(game.world, dist);
        if (!net?.districts.length && !san) return null;
        const { world } = game;
        const { troubles } = waterOf(world);
        const names = (ids: Record<Id, unknown>) => (net ? net.districts.filter((d) => d in ids).map((d) => world.districts[d]?.name ?? d) : []); // prettier-ignore
        const t = tapsOf(world);
        const works = net
          ? troubles[`pumps:${net.id}`]
            ? 'the pumps have stopped'
            : troubles[`trunk:${net.id}`]
              ? 'the pipe to town has burst'
              : pumpsRun(world, net)
                ? net.works.powered
                  ? 'pumping'
                  : 'running'
                : 'no power'
          : '';
        const sanNote = san
          ? `${Math.round(san.fill)}% full · ${san.overflowing ? 'OVERFLOW' : san.kind === 'privy-cesspit' || san.kind === 'septic-tank' ? `odor ${san.odor}%` : TREATMENT_STAGES[san.stage]}`
          : '';
        const items = [
          ...(net?.districts.length
            ? [
                { text: net.works.name, note: `from ${net.from.name}, ${works}` },
                { text: net.tower.name, note: `${Math.round(towerNow(world, net) * 100)}% full` },
                ...(net.sewage ? [{ text: net.sewage.name, note: waterOf(world).still[net.id] === undefined ? 'running' : 'no power' }] : []),
              ]
            : []),
          ...(san ? [{ text: san.label, note: sanNote }] : []),
        ].map((i) => ({ ...i, text: i.text[0]!.toUpperCase() + i.text.slice(1) }));
        const wrong = ([['Dry', t.dry], ['Boil it first', t.foul], ['Drains blocked', t.backed]] as const).flatMap(([label, ids]) => (names(ids).length ? [`${label}: ${names(ids).join(', ')}.`] : [])); // prettier-ignore
        const blocks: Panel['blocks'] = [{ type: 'list', items }, ...(wrong.length ? [{ type: 'text' as const, text: wrong.join(' ') }] : [])];
        return { title: net?.name ?? 'Sanitation', blocks };
      },
    });
  },
};
