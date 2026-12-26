// Town piped gas networks built on the shared `networks.ts` flow solver: coal-gas gasworks & gasometers in industrial
// ages (`steam`/`electric`), natural-gas regulator stations in modern ages (`digital`+), street shutoff valves,
// exterior building meters, leaks with mercaptan smell warnings, and fire/ignition injury risk.

import { SLOTS, fmtDateTime, type ActionCtx, type Content, type Game, type Id, type ModApi, type Panel, type World } from '@lifesim/engine';
import {
  diceFor,
  flowOf,
  gasCutAt,
  gasCutIn,
  gasEraOf,
  gasLeakAt,
  gasLeakIn,
  gasOf,
  hasGas,
  inflictLocalizedInjury,
  isGasShutOff,
  isStormy,
  registerActionCategory,
  type GasCut,
  type GasLeak,
  type NetLine,
  type NetPoint,
} from '@lifesim/mod-core-life';

export interface GasDef {
  id: Id;
  /** Utility company name. */
  name: string;
  /** Districts connected by underground gas mains. */
  districts: Id[];
  /** Gasworks (industrial) or natural-gas regulator station (modern). */
  source: { kind: 'gasworks' | 'regulator'; name: string; at?: Id; far?: number };
  /** Nothing shown outdoors: runs inside station walls. */
  inside?: true;
  /** Disused long ago. Listed districts have been brought back. */
  dead?: { back: Id[] };
}

export type GasFaultCause = 'worn' | 'frost' | 'dig' | 'storm' | 'trip';
export interface GasFault {
  id: string;
  cause: GasFaultCause;
  at: number;
  until: number;
  along: number;
  x?: number;
  z?: number;
  told?: true;
}

export interface GasNetState {
  nets: Record<Id, GasDef>;
  faults: Record<string, GasFault>;
  leaks: Record<string, GasLeak>;
  shutoffs: Record<Id, boolean>;
}

export const GAS_CUTS = 'gas.cuts';
export const GAS_FIRE_RISK = 'gas.fireRisk';
type HowOften = 'never' | 'some' | 'often';

const EMPTY: GasNetState = { nets: {}, faults: {}, leaks: {}, shutoffs: {} };
export const gasNetStateOf = (world: World): GasNetState => (world.flags.gasNet as unknown as GasNetState | undefined) ?? EMPTY;
export const gasNetsOf = (world: World): GasDef[] => Object.values(gasNetStateOf(world).nets);
export const gasNetOf = (world: World, district: Id | undefined): GasDef | null =>
  (district && gasNetsOf(world).find((n) => n.districts.includes(district))) || null;
export const gasFaultsOf = (world: World): GasFault[] => Object.values(gasNetStateOf(world).faults);

const howOften = (game: Game): HowOften => (game.option<string>(GAS_CUTS) as HowOften) ?? 'some';
const fireRiskOn = (game: Game): boolean => (game.option<string>(GAS_FIRE_RISK) ?? 'on') !== 'off';
const OFTEN: Record<HowOften, number> = { never: 0, some: 1, often: 3.5 };
const districtOf = (game: Game, who: Id): Id | undefined => game.world.places[game.char(who).location]?.district;
const back = (until?: number): string => (until === undefined ? 'Nobody can say when it will be back.' : `Expected back by ${fmtDateTime(until)}.`);

function gasLinesOf(net: GasDef): NetLine[] {
  return [
    { id: `gastrunk:${net.id}`, a: `source:${net.id}`, b: `valve:${net.id}` },
    ...net.districts.map((d) => ({ id: `gasmain:${d}`, a: `valve:${net.id}`, b: `town:${d}` })),
  ];
}

function usualGasNet(world: World): GasDef | null {
  const era = gasEraOf(world);
  if (era === 'none') return null;
  const kit = world.flags.worldKit;
  if (kit && kit !== 'modern' && kit !== 'cyberpunk' && kit !== 'industrial') return null;
  const districts = Object.values(world.districts)
    .filter((d) => !d.ground)
    .map((d) => d.id);
  const first = districts[0];
  if (!first) return null;
  return {
    id: 'town-gas',
    name: `${world.districts[first]!.name} Gas`,
    districts,
    source: {
      kind: era === 'coal-gas' ? 'gasworks' : 'regulator',
      name: era === 'coal-gas' ? 'the town gasworks' : 'the district gas regulator station',
      at: first,
    },
  };
}

export function plannedGasNets(world: World, content: Content): GasDef[] {
  const written = (content.customRegistry<GasDef>('gas-nets')?.all() ?? []).filter((n) => n.districts.some((d) => world.districts[d]));
  if (written.length) return written;
  const fallback = usualGasNet(world);
  return fallback ? [fallback] : [];
}

type GasChange =
  | { nets: Record<Id, GasDef> }
  | { fault: GasFault }
  | { leak: GasLeak }
  | { mended: string[] }
  | { told: string[]; sooner: number }
  | { shutoff: { id: Id; closed: boolean } };

function registerGasNetState(api: ModApi): void {
  api.event<GasChange>({
    id: 'gas.change',
    noise: true,
    reduce(world, d) {
      const was = gasNetStateOf(world);
      const faults = { ...was.faults };
      const leaks = { ...was.leaks };
      const shutoffs = { ...was.shutoffs };
      if ('fault' in d) faults[d.fault.id] = d.fault;
      if ('leak' in d) leaks[d.leak.id] = d.leak;
      if ('mended' in d) {
        for (const id of d.mended) {
          delete faults[id];
          delete leaks[id];
        }
      }
      if ('told' in d) {
        for (const id of d.told) {
          const f = faults[id];
          if (f) faults[id] = { ...f, told: true, until: world.time + Math.round((f.until - world.time) * d.sooner) };
          const l = leaks[id];
          if (l) leaks[id] = { ...l, told: true, until: world.time + Math.round((l.until - world.time) * d.sooner) };
        }
      }
      if ('shutoff' in d) {
        if (d.shutoff.closed) shutoffs[d.shutoff.id] = true;
        else delete shutoffs[d.shutoff.id];
        // Closing a district valve silences leaks in that district; closing a specific leak/place valve marks it shut.
        for (const [lid, l] of Object.entries(leaks)) {
          if (lid === d.shutoff.id || l.district === d.shutoff.id || l.place === d.shutoff.id) {
            if (d.shutoff.closed) leaks[lid] = { ...l, shutOff: true };
            else {
              const { shutOff: _, ...rest } = l;
              leaks[lid] = rest;
            }
          }
        }
      }
      world.flags.gasNet = {
        ...was,
        faults,
        leaks,
        shutoffs,
        ...('nets' in d ? { nets: d.nets } : {}),
      } as never;
    },
  });
}

export function layGasNets(game: Game): void {
  if (game.world.flags.gasNet) return;
  const all = plannedGasNets(game.world, game.content);
  if (!all.length) return;
  game.emit('gas.change', { nets: Object.fromEntries(all.map((n) => [n.id, n])) });
  if (all.some((n) => n.dead)) settleGas(game);
}

const whyFault = (f: GasFault): string =>
  f.cause === 'frost'
    ? 'frost cracked a buried gas main'
    : f.cause === 'dig'
      ? 'excavation nicked a gas main'
      : f.cause === 'storm'
        ? 'a storm shifted a street service line'
        : f.cause === 'trip'
          ? 'pressure dropped at the regulator station'
          : 'a corroded gas main is out of service';

export function settleGas(game: Game): void {
  const { world } = game;
  const st = gasNetStateOf(world);
  const was = gasOf(world);
  const cuts: Record<Id, GasCut> = {};
  const leaks: Record<string, GasLeak> = { ...st.leaks };
  const shutoffs: Record<Id, boolean> = { ...st.shutoffs };

  for (const net of gasNetsOf(world)) {
    if (net.dead) {
      for (const d of net.districts) {
        if (!net.dead.back.includes(d)) cuts[d] = was.cuts[d] ?? { since: world.time, why: 'the gasworks stopped running long ago', gone: true };
      }
      continue;
    }
    const points: NetPoint[] = [
      { id: `source:${net.id}`, gives: st.faults[`source:${net.id}`] ? 0 : net.districts.length },
      { id: `valve:${net.id}` },
      ...net.districts.map((d) => ({ id: `town:${d}`, takes: 1 })),
    ];
    const broken = new Set<string>(Object.keys(st.faults));
    for (const d of net.districts) if (shutoffs[d]) broken.add(`gasmain:${d}`);
    const { fed } = flowOf(points, gasLinesOf(net), broken);
    for (const d of net.districts) {
      if (fed[`town:${d}`] === 'yes') continue;
      if (shutoffs[d]) {
        cuts[d] = { since: was.cuts[d]?.since ?? world.time, why: 'the district gas valve is shut off' };
        continue;
      }
      const f = st.faults[`gasmain:${d}`] ?? st.faults[`gastrunk:${net.id}`] ?? st.faults[`source:${net.id}`];
      cuts[d] = {
        since: was.cuts[d]?.since ?? f?.at ?? world.time,
        why: f ? whyFault(f) : 'no pressure on the line',
        ...(f ? { until: f.until } : {}),
      };
    }
  }

  if (
    JSON.stringify(cuts) !== JSON.stringify(was.cuts) ||
    JSON.stringify(leaks) !== JSON.stringify(was.leaks) ||
    JSON.stringify(shutoffs) !== JSON.stringify(was.shutoffs)
  ) {
    game.emit('world.gas', { cuts, leaks, shutoffs });
  }
}

export function breakGasMain(game: Game, district: Id, cause: GasFaultCause, opts: { hours?: number; x?: number; z?: number } = {}): GasFault {
  const { time } = game.world;
  const hours = opts.hours ?? (cause === 'frost' ? 8 : cause === 'dig' ? 6 : 5);
  const fault: GasFault = {
    id: `gasmain:${district}`,
    cause,
    at: time,
    until: time + Math.round(hours * 60),
    along: Math.round(diceFor(game, `gas-along|${district}`).next() * 100) / 100,
    ...(opts.x !== undefined ? { x: opts.x } : {}),
    ...(opts.z !== undefined ? { z: opts.z } : {}),
  };
  game.emit('gas.change', { fault });
  settleGas(game);
  return fault;
}

export function startGasLeak(
  game: Game,
  district: Id,
  opts: { id?: string; place?: Id; severity?: 'minor' | 'major'; hours?: number; x?: number; z?: number } = {},
): GasLeak {
  const { time } = game.world;
  const hours = opts.hours ?? (opts.severity === 'major' ? 5 : 4);
  const leak: GasLeak = {
    id: opts.id ?? `leak:${district}`,
    district,
    ...(opts.place ? { place: opts.place } : {}),
    since: time,
    until: time + Math.round(hours * 60),
    along: Math.round(diceFor(game, `gas-leak|${district}`).next() * 100) / 100,
    severity: opts.severity ?? 'minor',
    ...(opts.x !== undefined ? { x: opts.x } : {}),
    ...(opts.z !== undefined ? { z: opts.z } : {}),
  };
  game.emit('gas.change', { leak });
  settleGas(game);
  return leak;
}

export function shutOffGas(game: Game, targetId: Id, closed: boolean): void {
  game.emit('gas.change', { shutoff: { id: targetId, closed } });
  settleGas(game);
}

export function mendGasLines(game: Game, ids: string[]): void {
  if (ids.length) game.emit('gas.change', { mended: ids });
  settleGas(game);
}

export function unreportedGas(game: Game, district: Id): (GasFault | GasLeak)[] {
  const st = gasNetStateOf(game.world);
  const net = gasNetOf(game.world, district);
  const faultIds = new Set([`gasmain:${district}`, ...(net ? [`gastrunk:${net.id}`, `source:${net.id}`] : [])]);
  const out: (GasFault | GasLeak)[] = [];
  for (const id of faultIds) {
    const f = st.faults[id];
    if (f && !f.told) out.push(f);
  }
  for (const l of Object.values(st.leaks)) {
    if (l.district === district && !l.told) out.push(l);
  }
  return out;
}

/**
 * Trigger an ignition hazard near an active gas leak when `gas.fireRisk` is enabled.
 * Always deterministic via `diceFor` and registered `medical-sim.ts` injuries.
 */
export function igniteGasLeak(game: Game, who: Id, leakId: string): 'safe' | 'burned' {
  if (!fireRiskOn(game)) {
    game.narrate('There is a sharp hiss of gas, though fire hazards are turned off in this world.', 'warn');
    return 'safe';
  }
  const st = gasNetStateOf(game.world);
  const leak = st.leaks[leakId];
  if (!leak || leak.shutOff) return 'safe';
  const dice = diceFor(game, `gas-ignite|${who}|${leakId}`);
  const sev: 1 | 2 | 3 = leak.severity === 'major' || dice.next() < 0.35 ? 3 : 2;
  inflictLocalizedInjury(game, who, 'inj.wrist-sprain', { severity: sev, cause: 'a gas leak flare-up', silent: true });
  if (sev === 3) {
    inflictLocalizedInjury(game, who, 'inj.shoulder-tendinitis', { severity: 2, cause: 'a gas leak flare-up', silent: true });
  }
  game.addStats(who, { 'need.energy': -20, 'need.fun': -16 });
  game.narrate('A sudden flash ignites the leaking gas and knocks you back! The emergency crew shuts off the line.', 'bad');
  game.remember(who, [], 'Caught in a gas leak flare-up.', { kind: 'life', salience: 7 });
  shutOffGas(game, leak.district, true);
  return 'burned';
}

function trouble(game: Game): void {
  const much = OFTEN[howOften(game)];
  if (!much) return;
  const { world } = game;
  const st = gasNetStateOf(world);
  const storm = isStormy(world);
  for (const net of gasNetsOf(world)) {
    if (net.dead) continue;
    const dice = diceFor(game, `gas|${net.id}`);
    for (const d of net.districts) {
      if (!st.faults[`gasmain:${d}`]) {
        const r = dice.next();
        const blown = storm ? 0.006 : 0;
        const worn = 0.0005;
        if (r < (blown + worn) * much) breakGasMain(game, d, r < blown * much ? 'storm' : 'worn');
      }
      if (!st.leaks[`leak:${d}`]) {
        const r = dice.next();
        if (r < 0.00045 * much) startGasLeak(game, d, { severity: dice.next() < 0.25 ? 'major' : 'minor' });
      }
    }
  }
}

export function runGas(game: Game): void {
  layGasNets(game);
  const { world } = game;
  if (!gasNetsOf(world).length) return;
  const st = gasNetStateOf(world);
  const done: string[] = [];
  for (const f of Object.values(st.faults)) if (f.until <= world.time) done.push(f.id);
  for (const l of Object.values(st.leaks)) if (l.until <= world.time) done.push(l.id);
  if (done.length) game.emit('gas.change', { mended: done });
  if (world.time % 60 === 0) trouble(game);
  settleGas(game);
}

export function setupGas(api: ModApi): void {
  api.defineRegistry<GasDef>('gas-nets');
  api.worldOption({
    id: GAS_CUTS,
    anytime: true,
    label: 'Gas outages & leaks',
    type: 'select',
    default: 'some',
    description: 'Old mains can crack, leak, or need shutoff repairs.',
    options: [
      { value: 'never', label: 'Never by themselves' },
      { value: 'some', label: 'Now and then' },
      { value: 'often', label: 'Often' },
    ],
  });
  api.worldOption({
    id: GAS_FIRE_RISK,
    anytime: true,
    label: 'Gas fire hazard',
    type: 'select',
    default: 'on',
    description: 'Whether lighting a gas leak can cause a flare-up injury.',
    options: [
      { value: 'on', label: 'On' },
      { value: 'off', label: 'Off' },
    ],
  });
  registerActionCategory(api, { id: 'Gas', group: 'purpose', order: 29, description: 'Gas mains, valves and leaks' });
  registerGasNetState(api);

  api.on('player.set', (_ev, game) => layGasNets(game));
  api.system({ id: 'gas.flow', every: 15, run: runGas });
  api.system({
    id: 'gas.notice',
    each: 'player',
    every: 15,
    run(game) {
      const { id, flags, location } = game.player;
      const leak = gasLeakAt(game.world, location);
      const cut = gasCutAt(game.world, location);
      const state = leak ? `leak:${leak.id}` : cut && !cut.gone ? `cut:${cut.why}` : '';
      if (state === String(flags.gasNotice ?? '')) return;
      game.setFlag(id, 'gasNotice', state || null);
      if (!flags.hasActed) return;
      if (leak) game.narrate('A sharp smell of rotten eggs hangs in the air — there is a gas leak nearby! Shut off the gas valve.', 'bad');
      else if (cut && !cut.gone) game.narrate(`The gas is off: ${cut.why}.`, 'warn');
      else game.narrate('The gas pressure is back and the smell has cleared.', 'good');
    },
  });

  api.gate({
    id: 'gas.needed',
    check(ctx, o) {
      if (o.actionId !== 'core-life.cook') return true;
      const leak = gasLeakAt(ctx.game.world, ctx.place.id);
      if (leak) return 'You smell rotten eggs — a gas leak! Shut off the gas valve before lighting the stove.';
      if (!hasGas(ctx.game.world, ctx.place.id)) {
        const cut = gasCutAt(ctx.game.world, ctx.place.id);
        return `The gas is off (${cut?.why ?? 'no pressure on the line'}), so the stove won’t light.`;
      }
      return true;
    },
  });

  api.action({
    id: 'gas.report',
    label: 'Ring up about the gas',
    category: 'Gas',
    description: 'Report a gas smell or outage so the emergency crew arrives sooner.',
    visible: (ctx) => {
      const at = districtOf(ctx.game, ctx.actor.id);
      if (!ctx.actor.isPlayer || !api.isLoaded('phone') || !at) return false;
      const cut = gasCutIn(ctx.game.world, at);
      return (!!cut && !cut.gone) || !!gasLeakIn(ctx.game.world, at);
    },
    available: (ctx) => (unreportedGas(ctx.game, districtOf(ctx.game, ctx.actor.id)!).length ? true : 'The gas crew is already on the way.'),
    minutes: 5,
    perform(ctx) {
      const at = districtOf(ctx.game, ctx.actor.id)!;
      const told = unreportedGas(ctx.game, at).map((x) => x.id);
      ctx.game.emit('gas.change', { told, sooner: 0.5 });
      settleGas(ctx.game);
      const cut = gasCutIn(ctx.game.world, at);
      ctx.game.narrate(`The gas emergency line logs the call immediately. ${cut ? back(cut.until) : 'Keep flames away until it clears.'}`, 'info');
    },
  });
  if (api.isLoaded('phone')) api.registry<{ id: string }>('needs-phone').add({ id: 'gas.report' });

  api.action({
    id: 'gas.shutoff',
    label: 'Gas shutoff valve',
    category: 'Gas',
    description: 'Close or reopen the main gas valve here to isolate a leak.',
    visible: (ctx) => {
      const at = districtOf(ctx.game, ctx.actor.id);
      return !!ctx.actor.isPlayer && !!at && !!gasNetOf(ctx.game.world, at);
    },
    variants: (ctx) => {
      const placeId = ctx.place.id;
      const d = districtOf(ctx.game, ctx.actor.id)!;
      const homeShut = isGasShutOff(ctx.game.world, placeId);
      const distShut = isGasShutOff(ctx.game.world, d);
      return [
        { key: `place:${placeId}`, label: homeShut ? 'Open building gas valve' : 'Shut off building gas valve' },
        { key: `district:${d}`, label: distShut ? 'Open street gas valve' : 'Shut off street gas valve' },
      ];
    },
    minutes: 2,
    perform(ctx) {
      const key = ctx.variant?.key ?? `place:${ctx.place.id}`;
      const targetId = key.includes(':') ? key.slice(key.indexOf(':') + 1) : ctx.place.id;
      const closed = !isGasShutOff(ctx.game.world, targetId);
      shutOffGas(ctx.game, targetId, closed);
      ctx.game.narrate(
        closed
          ? 'You turn the brass quarter-turn valve until the handle sits across the pipe. Gas shut off.'
          : 'You reopen the gas valve and hear pressure return.',
        closed ? 'warn' : 'good',
      );
    },
  });

  api.panel({
    id: 'gas.notes',
    slot: SLOTS.notes,
    order: 7,
    render(game, ctx) {
      const at = ctx.viewer && districtOf(game, ctx.viewer);
      if (!at) return null;
      const leak = gasLeakIn(game.world, at);
      if (leak) {
        return {
          title: 'Gas leak warning',
          blocks: [{ type: 'text', text: 'Rotten-egg smell in the street. Do not light stoves — shut off the gas valve and report it.' }],
        };
      }
      const cut = gasCutIn(game.world, at);
      if (cut && !cut.gone) {
        return {
          title: 'Gas is off',
          blocks: [{ type: 'text', text: `${cut.why[0]!.toUpperCase()}${cut.why.slice(1)}. ${back(cut.until)}` }],
        };
      }
      return null;
    },
  });

  api.panel({
    id: 'gas.net',
    slot: SLOTS.me,
    order: 61,
    render(game, ctx) {
      const net = gasNetOf(game.world, ctx.viewer ? districtOf(game, ctx.viewer) : undefined);
      if (!net || net.dead) return null;
      const st = gasNetStateOf(game.world);
      const out = net.districts.filter((d) => gasCutIn(game.world, d));
      const activeLeaks = Object.values(st.leaks).filter((l) => net.districts.includes(l.district) && !l.shutOff);
      const blocks: Panel['blocks'] = [
        {
          type: 'list',
          items: [
            {
              text: net.source.name,
              note: net.source.kind === 'gasworks' ? 'coal-gas works' : 'natural-gas regulator',
            },
          ],
        },
        {
          type: 'text',
          text: `${out.length ? `Gas off: ${out.map((d) => game.world.districts[d]?.name ?? d).join(', ')}.` : 'Gas pressure normal across town.'}${activeLeaks.length ? ` Active leaks: ${activeLeaks.length}.` : ''}`,
        },
      ];
      return { title: net.name, blocks };
    },
  });
}
