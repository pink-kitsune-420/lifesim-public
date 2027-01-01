// Power: a town's electricity from the station to the socket. What there is of it depends on the hour, the wind and the
// sun; lines come down in storms and are put back up; a home can have some of its own. Everything else only ever asks
// core-life whether there is power somewhere, so a world without this mod has it everywhere.
import { SLOTS, fmtDateTime, playerIds, type ActionCtx, type Game, type Id, type ModApi, type ModDefinition, type Panel } from '@lifesim/engine';
import {
  cableCutAt,
  cableCutIn,
  cutIn,
  hasPower,
  hasTelegraph,
  lightsWork,
  powerCutAt,
  registerActionCategory,
  say,
  telegraphCutIn,
  type PowerCut,
} from '@lifesim/mod-core-life';
import type { DramaDef } from '@lifesim/mod-drama';
import { registerFurniture, type FurnitureDef } from '@lifesim/mod-home';
import { startStory } from '@lifesim/mod-story';
import { gridOf, outputOf, powerOf, type GridDef, type StationDef } from './grid';
import { breakLine, CUTS, howOften, layGrids, registerPowerState, runPower, settle, unreported } from './state';
import { drawnAt, STATIONS, type StationKind } from './stations';
import { setupGas } from './gas';
import { telecomEraOf, unreportedCable, type Telegram } from './telecom';

export * from './gas';
export * from './grid';
export * from './state';
export * from './stations';
export * from './telecom';

/** Something that can't be done without electricity: an action, or every action in a category. */
export interface NeedsPower {
  /** An action's id, or `category:` and its name. */
  id: string;
  reason: string;
}
const NEEDS: readonly NeedsPower[] = [
  { id: 'style.laundry', reason: 'The power is out, and every machine has stopped halfway through somebody’s sheets.' },
  { id: 'category:Computer', reason: 'The power is out.' },
  { id: 'category:Online', reason: 'The power is out, and the router with it.' },
];

/** What it takes to get a dead district going again: stages of work, each with what it uses up. */
export interface Revival {
  id: Id;
  district: Id;
  /** Place tags where it is done. */
  at: readonly string[];
  stages: readonly { label: string; needs: Readonly<Record<string, number>>; minutes: number; says: string }[];
  done: string;
}
const REVIVED = 'powerWork';
const stageOf = (game: Game, r: Revival): number => (game.world.flags[REVIVED] as Record<Id, number> | undefined)?.[r.id] ?? 0;
/** What somebody would use up for the needs of a stage (by `material:` tag), or null. */
function wouldTake(game: Game, who: Id, needs: Readonly<Record<string, number>>): Record<Id, number> | null {
  const out: Record<Id, number> = {};
  for (const [tag, n] of Object.entries(needs)) {
    let left = n;
    for (const [item, have] of Object.entries(game.char(who).inventory)) {
      if (left <= 0 || !game.content.items.get(item)?.tags.includes(`material:${tag}`)) continue;
      const take = Math.min(left, have - (out[item] ?? 0));
      if (take > 0) out[item] = (out[item] ?? 0) + take;
      left -= take;
    }
    if (left > 0) return null;
  }
  return out;
}

const HOME_KIT: readonly [FurnitureDef, string, number, string][] = [
  [{ id: 'home-solar', slot: 'roof', name: 'solar panels on the roof', size: 'bulky' }, 'Solar panels', 640, 'Four panels and somebody to put them up. In a power cut they carry on for as long as the sun does.'],
  [{ id: 'home-battery', slot: 'house-battery', name: 'a house battery', size: 'bulky' }, 'House battery', 420, 'A white box on the wall that hums. Keeps a home going for about eight hours when the street goes dark.'],
  [{ id: 'home-generator', slot: 'generator', name: 'a generator', size: 'bulky' }, 'Generator', 260, 'Loud, heavy and very popular with the neighbours during a power cut. Runs four hours on a can of petrol.'],
]; // prettier-ignore

const me = (ctx: ActionCtx) => ctx.actor.id;
const districtOf = (game: Game, who: Id): Id | undefined => game.world.places[game.char(who).location]?.district;
const things = (game: Game, place: Id) => ((game.world.flags.furniture as Record<Id, string[]> | undefined) ?? {})[place] ?? [];
const back = (cut: PowerCut): string =>
  cut.until === undefined ? 'Nobody can say when it will be back.' : `They hope to have it back by ${fmtDateTime(cut.until)}.`;

function stationLine(game: Game, s: StationDef, kinds: readonly StationKind[]): { text: string; note: string } {
  const kind = kinds.find((k) => k.id === s.kind);
  const down = powerOf(game.world).faults[s.id];
  const mw = outputOf(game.world, s, kinds);
  return { text: s.name, note: `${kind?.label ?? s.kind}, ${down ? 'stopped' : mw < 0.1 ? 'standing still' : `${mw} of ${s.mw} MW`}` };
}

export const power: ModDefinition = {
  id: 'power',
  name: 'Power',
  version: '0.1.0',
  description:
    'Electricity from the power station to the socket: coal, nuclear, water, wind and sun, the lines between, and what happens when one comes down.',
  requires: { 'core-life': '^0.3.2' },
  loadAfter: ['home', 'drama', 'story', 'phone', 'weather'],
  tags: ['modern', 'world'],
  setup(api: ModApi) {
    const kinds = api.defineRegistry<StationKind>('power-stations');
    for (const k of STATIONS) kinds.add(k);
    api.defineRegistry<GridDef>('power-grids');
    api.defineRegistry<Revival>('power-revivals');
    const needs = api.defineRegistry<NeedsPower>('needs-power');
    for (const n of NEEDS) needs.add(n);
    api.worldOption({
      id: CUTS,
      anytime: true,
      label: 'Power cuts',
      type: 'select',
      default: 'some',
      description: 'Storms bring lines down, things wear out, and sometimes there isn’t enough to go round.',
      options: [
        { value: 'never', label: 'Never by themselves' },
        { value: 'some', label: 'Now and then' },
        { value: 'often', label: 'Often' },
      ],
    });
    registerActionCategory(api, { id: 'Power', group: 'purpose', order: 28, description: 'Electricity, and doing without it' });
    registerPowerState(api);
    setupGas(api);
    api.event<Telegram>({
      id: 'power.telegram',
      noise: true,
      reduce(world, d) {
        const list = (world.flags.telegrams as unknown as Telegram[] | undefined) ?? [];
        world.flags.telegrams = [...list, d] as never;
      },
    });

    api.on('player.set', (_ev, game) => layGrids(game));
    api.system({ id: 'power.flow', every: 15, run: runPower });
    // Whoever is in the dark hears about it, and hears when it is over.
    api.system({
      id: 'power.notice',
      each: 'player',
      every: 15,
      run(game) {
        const { id, flags, location } = game.player;
        const cut = powerCutAt(game.world, location);
        const dark = !!cut && !cut.gone;
        if (dark === !!flags.inTheDark) return;
        game.setFlag(id, 'inTheDark', dark || null);
        if (!flags.hasActed) return;
        const own = !dark && !!cutIn(game.world, districtOf(game, id));
        game.narrate(
          dark
            ? `${say(game, 'power.out', {}, { who: id, at: location })} The power is out: ${cut.why}.`
            : own
              ? say(game, 'power.own', {}, { who: id, at: location })
              : say(game, 'power.back', {}, { who: id, at: location }),
          dark ? 'warn' : 'good',
        );
      },
    });
    api.text('power.out', [
      'Everything stops at once: the lights, the fridge, a hum you had never noticed.',
      'The lights dip, think about it, and go out.',
      'There is a click, and then the whole street goes dark together.',
    ]);
    api.text('power.back', [
      'Every light comes back on at the same time, and somewhere down the street people cheer.',
      'A beep, a hum, a blinking clock. The power is back.',
      'The fridge shudders and starts up again. That’s that, then.',
    ]);
    api.text('power.own', ['The lights are on here. Yours, that is: the street outside is still dark.']);

    api.gate({
      id: 'power.needed',
      check(ctx, o) {
        if (hasPower(ctx.game.world, ctx.place.id)) return true;
        return (needs.get(o.actionId) ?? (o.category ? needs.get(`category:${o.category}`) : undefined))?.reason ?? true;
      },
    });
    api.gate({
      id: 'power.cable-needed',
      check(ctx, o) {
        if (telecomEraOf(ctx.game.world) !== 'cable') return true;
        const cut = cableCutAt(ctx.game.world, ctx.place.id);
        if (!cut || cut.gone) return true;
        if (o.actionId === 'core-life.tv') return `The cable line is out (${cut.why}), so the TV has nothing but static.`;
        if (o.category === 'Online') return `The cable internet line is down (${cut.why}).`;
        return true;
      },
    });

    api.action({
      id: 'power.report-cable',
      label: 'Ring up about the cable',
      category: 'Power',
      description: 'Report a downed cable TV or internet line so the crew comes sooner.',
      visible: (ctx) => {
        const at = districtOf(ctx.game, me(ctx));
        return (
          !!ctx.actor.isPlayer &&
          api.isLoaded('phone') &&
          telecomEraOf(ctx.game.world) === 'cable' &&
          !!at &&
          !!cableCutIn(ctx.game.world, at) &&
          !cableCutIn(ctx.game.world, at)!.gone
        );
      },
      available: (ctx) => (unreportedCable(ctx.game, districtOf(ctx.game, me(ctx))!).length ? true : 'They already have the line fault logged.'),
      minutes: 5,
      perform(ctx) {
        const at = districtOf(ctx.game, me(ctx))!;
        const told = unreportedCable(ctx.game, at).map((f) => f.id);
        ctx.game.emit('power.change', { told, sooner: 0.6 });
        settle(ctx.game);
        const cut = cableCutIn(ctx.game.world, at);
        ctx.game.narrate(`The cable operator logs the outage on your street. ${cut ? back(cut) : ''}`, 'info');
      },
    });

    api.action({
      id: 'power.telegraph',
      label: 'Use the telegraph',
      category: 'Power',
      description: 'Send a wire message or read the latest bulletin over the overhead telegraph lines.',
      visible: (ctx) => !!ctx.actor.isPlayer && telecomEraOf(ctx.game.world) === 'telegraph',
      variants: (ctx) => {
        const known = Object.values(ctx.game.world.characters)
          .filter((c) => !c.isPlayer && c.age >= 18 && !c.flags.dead)
          .slice(0, 4);
        return [
          { key: 'bulletin', label: 'Read the wire bulletin', description: 'Check today’s news coming in off the wire (1).' },
          ...known.map((c) => ({ key: `send:${c.id}`, label: `Send a telegram to ${c.name}`, description: 'Send a quick wire (3).' })),
        ];
      },
      available(ctx) {
        const at = districtOf(ctx.game, me(ctx));
        if (!hasTelegraph(ctx.game.world, at)) {
          const cut = telegraphCutIn(ctx.game.world, at);
          return `The telegraph wire is down: ${cut?.why ?? 'no signal on the line'}.`;
        }
        const cost = ctx.variant?.key === 'bulletin' ? 1 : 3;
        return ctx.game.stat(me(ctx), 'money') >= cost ? true : `A telegram costs ${cost}.`;
      },
      minutes: 10,
      perform(ctx) {
        const { game } = ctx;
        const who = me(ctx);
        const at = districtOf(game, who) ?? 'town';
        const key = ctx.variant?.key ?? 'bulletin';
        if (key === 'bulletin') {
          game.addStats(who, { money: -1, 'need.fun': 6 });
          const text = 'Market prices steady, trains running on time, and a storm moving east along the ridge.';
          game.emit('power.telegram', { id: `tg-${game.world.time}-bulletin`, at: game.world.time, from: who, district: at, text });
          game.narrate(`The sounder clacks out the wire bulletin: "${text}"`, 'info');
          return;
        }
        const toId = key.slice('send:'.length);
        const target = game.world.characters[toId];
        if (!target) return;
        game.addStats(who, { money: -3, 'need.fun': 3 });
        const text = `Brief wire sent from ${game.world.places[ctx.place.id]?.name ?? 'the office'}.`;
        game.emit('power.telegram', { id: `tg-${game.world.time}-${toId}`, at: game.world.time, from: who, to: toId, district: at, text });
        game.narrate(`The clerk taps out your telegram to ${target.name} and hands you the stamped receipt.`, 'good');
        game.remember(who, [toId], `Sent a telegram to ${target.name}.`, { kind: 'social', salience: 3 });
      },
    });

    api.action({
      id: 'power.report',
      label: 'Ring up about the power',
      category: 'Power',
      description: 'They come sooner when they know where to look.',
      visible: (ctx) => {
        const at = districtOf(ctx.game, me(ctx));
        return !!ctx.actor.isPlayer && api.isLoaded('phone') && !!at && !!cutIn(ctx.game.world, at) && !cutIn(ctx.game.world, at)!.gone;
      },
      available: (ctx) =>
        unreported(ctx.game, districtOf(ctx.game, me(ctx))!).length ? true : 'They know. They have asked you, nicely, to stop ringing.',
      minutes: 5,
      perform(ctx) {
        const at = districtOf(ctx.game, me(ctx))!;
        const told = unreported(ctx.game, at).map((f) => f.id);
        ctx.game.emit('power.change', { told, sooner: 0.6 });
        settle(ctx.game);
        const cut = cutIn(ctx.game.world, at);
        ctx.game.narrate(`${gridOf(ctx.game.world, at)!.name} thanks you for your call, and means it. ${cut ? back(cut) : ''}`, 'info');
      },
    });

    if (api.isLoaded('phone')) {
      api.registry<{ id: string }>('needs-phone').add({ id: 'power.report' });
      api.registry<{ id: string }>('needs-phone').add({ id: 'power.report-cable' });
    }
    if (api.isLoaded('home')) {
      for (const [def, label, price, about] of HOME_KIT) registerFurniture(api, def, label, price, about);
      api.item({ id: 'petrol-can', label: 'Can of petrol', price: 14, size: 'medium', weightKg: 7.5, tags: ['from:electric', 'fuel', 'sold:gear', 'scavenge:tools'], description: 'Ten litres. Keep it away from the candles.' }); // prettier-ignore
      api.action({
        id: 'power.generator',
        label: 'Start the generator',
        category: 'Power',
        primary: true,
        visible: (ctx) =>
          !!ctx.actor.isPlayer && things(ctx.game, ctx.place.id).includes('home-generator') && !lightsWork(ctx.game.world, ctx.place.id),
        available: (ctx) => (ctx.game.has(me(ctx), 'petrol-can') ? true : 'It needs a can of petrol.'),
        minutes: 5,
        perform(ctx) {
          ctx.game.give(me(ctx), 'petrol-can', -1);
          ctx.game.emit('world.mains', { own: { [ctx.place.id]: ctx.game.world.time + 240 } });
          ctx.game.setFlag(me(ctx), 'inTheDark', null);
          ctx.game.narrate(
            'It catches on the third pull. The lights come up yellow, and then white, and now everybody knows who has a generator.',
            'good',
          );
        },
      });
    }

    // What a power cut feels like when it is only at home becomes a real one, where there is a grid to have one on.
    if (api.isLoaded('drama')) {
      api.registry<DramaDef>('drama').patch('power-cut', (def) => ({
        ...def,
        eligible: (game) => {
          const at = game.world.places[game.player.homeId ?? '']?.district;
          return def.eligible(game) && (!at || !cutIn(game.world, at)) && (!gridOf(game.world, at) || howOften(game) !== 'never');
        },
        fire(game, dice) {
          const at = game.world.places[game.player.homeId ?? '']?.district;
          if (!at || !gridOf(game.world, at)) return def.fire(game, dice);
          breakLine(game, `mains:${at}`, 'worn', { hours: 4 });
          startStory(game, 'drama.power-cut');
        },
      }));
    }

    const revivals = (ctx: Pick<ActionCtx, 'game' | 'place'>): Revival[] =>
      (ctx.game.content.customRegistry<Revival>('power-revivals')?.all() ?? []).filter(
        (r) => ctx.place.district === r.district && r.at.some((t) => ctx.place.tags.includes(t)) && stageOf(ctx.game, r) < r.stages.length,
      );
    const listed = (needs: Readonly<Record<string, number>>) => Object.entries(needs).map(([tag, n]) => `${n} ${tag}`).join(', '); // prettier-ignore
    api.action({
      id: 'power.revive',
      label: 'Work on the power',
      category: 'Power',
      visible: (ctx) => !!ctx.actor.isPlayer && revivals(ctx).length > 0,
      variants: (ctx) =>
        revivals(ctx).map((r) => {
          const s = r.stages[stageOf(ctx.game, r)]!;
          return { key: r.id, label: s.label, description: `Stage ${stageOf(ctx.game, r) + 1} of ${r.stages.length}. Uses ${listed(s.needs)}.` };
        }),
      available(ctx) {
        const r = revivals(ctx).find((x) => x.id === ctx.variant?.key);
        if (!r) return 'There is nothing to do here.';
        if (ctx.game.stat(me(ctx), 'need.energy') < 20) return 'You are too tired to be trusted with it.';
        const s = r.stages[stageOf(ctx.game, r)]!;
        return wouldTake(ctx.game, me(ctx), s.needs) ? true : `It takes ${listed(s.needs)}.`;
      },
      minutes: (ctx) => {
        const r = revivals(ctx).find((x) => x.id === ctx.variant?.key);
        return r ? r.stages[stageOf(ctx.game, r)]!.minutes : 60;
      },
      perform(ctx) {
        const { game } = ctx;
        const r = revivals(ctx).find((x) => x.id === ctx.variant?.key);
        const s = r?.stages[stageOf(game, r)];
        const uses = s && wouldTake(game, me(ctx), s.needs);
        if (!r || !s || !uses) return;
        for (const [item, n] of Object.entries(uses)) game.give(me(ctx), item, -n);
        const stage = stageOf(game, r) + 1;
        game.setFlag(undefined, REVIVED, { ...(game.world.flags[REVIVED] as object | undefined), [r.id]: stage } as never);
        game.addStats(me(ctx), { 'need.energy': -14, 'need.fun': 6 });
        game.narrate(s.says, 'good');
        if (stage < r.stages.length) return;
        const grid = gridOf(game.world, r.district);
        if (grid?.dead) {
          const { grids } = powerOf(game.world);
          game.emit('power.change', { grids: { ...grids, [grid.id]: { ...grid, dead: { back: [...grid.dead.back, r.district] } } } });
        }
        settle(game);
        for (const id of playerIds(game.world)) game.remember(id, [], r.done, { kind: 'event', salience: 9 });
        game.narrate(r.done, 'good');
      },
    });

    api.panel({
      id: 'power.notes',
      slot: SLOTS.notes,
      order: 6,
      render(game, ctx) {
        const at = ctx.viewer && districtOf(game, ctx.viewer);
        const cut = at ? cutIn(game.world, at) : null;
        if (cut && !cut.gone) {
          return { title: 'The power is out', blocks: [{ type: 'text', text: `${cut.why[0]!.toUpperCase()}${cut.why.slice(1)}. ${back(cut)}` }] };
        }
        const cCut = at ? cableCutIn(game.world, at) : null;
        if (cCut && !cCut.gone && telecomEraOf(game.world) === 'cable') {
          return { title: 'Cable is out', blocks: [{ type: 'text', text: `Cable TV and internet are down: ${cCut.why}. ${back(cCut)}` }] };
        }
        const tCut = at ? telegraphCutIn(game.world, at) : null;
        if (tCut && !tCut.gone && telecomEraOf(game.world) === 'telegraph') {
          return {
            title: 'Telegraph wire down',
            blocks: [{ type: 'text', text: `${tCut.why[0]!.toUpperCase()}${tCut.why.slice(1)}. ${back(tCut)}` }],
          };
        }
        return null;
      },
    });
    api.panel({
      id: 'power.grid',
      slot: SLOTS.me,
      order: 60,
      render(game, ctx) {
        const grid = gridOf(game.world, ctx.viewer ? districtOf(game, ctx.viewer) : undefined);
        if (!grid || grid.dead) return null;
        const all = game.content.customRegistry<StationKind>('power-stations')?.all() ?? STATIONS;
        const out = grid.districts.filter((d) => cutIn(game.world, d));
        const blocks: Panel['blocks'] = [
          { type: 'list', items: grid.stations.map((s) => stationLine(game, s, all)) },
          { type: 'text', text: `The town is using ${Math.round((grid.each ?? 10) * grid.districts.length * drawnAt(game.world))} MW${grid.tie ? `, and can buy up to ${grid.tie.mw} from ${grid.tie.name}` : ''}. ${out.length ? `Without power: ${out.map((d) => game.world.districts[d]!.name).join(', ')}.` : 'Everybody has power.'}` },
        ]; // prettier-ignore
        return { title: grid.name, blocks };
      },
    });
  },
};
