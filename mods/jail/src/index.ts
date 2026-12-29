// Jails: a real place in every world, the time you spend there, and your things given back at the end of it. It answers
// to a charge from the combat mod, whatever that was for. Setting-free: see `jails`.
import { minuteOfDay, money, type ActionCtx, type Game, type Id, type ModDefinition } from '@lifesim/engine';
import type { Custody } from '@lifesim/mod-combat';
import { AXES } from '@lifesim/mod-social';
import { diceFor, MONEY, pay, registerActionCategory, say, type WayOut } from '@lifesim/mod-core-life';
import {
  forHours,
  heldOf,
  JAILED,
  jailsOn,
  keepWell,
  LENGTH,
  nextMeal,
  nextMorning,
  outOfCell,
  owedOf,
  release,
  runOf,
  sentenceFor,
  staysOf,
  stepHeld,
  stepOwed,
  take,
  type Held,
} from './held';
import { JAILS, jailOf, jailPlace, type JailDef } from './jails';
import { LINES } from './lines';
import { findNeighbour, OTHERS, registerOthers, stepOthers, stepVisits } from './others';
import { dozing, jailer, meetJudge, meetKeeper, temperOf, type Temper } from './people';
import { bailOf, gather, registerWays, stepBail, stepRun, stepWays } from './ways';

export * from './held';
export * from './jails';
export * from './others';
export * from './people';
export * from './ways';

/** What somebody who is locked up can still do besides what there is in there: talk, look after themselves, think. */
const STILL = new Set(['Jail', 'Social', 'Talk', 'Mental', 'Health', 'History', 'Goals', 'Diary']);
/** What somebody who is kept to their home can't: leave it. */
const AWAY = new Set(['Travel', 'Transport', 'Movement', 'Vehicles']);
/** A world somebody made themselves, out of a pack. */
const theirOwn = (game: Game): boolean => {
  const owner = game.content.scenarios.ownerOf(game.world.scenario);
  return !!game.content.mods.find((m) => m.id === owner)?.tags.includes('pack');
};
/**
 * Put the place up. In worlds from before there were any, too. One that somebody made has what they put in it, and
 * gets a jail only when it is `needed`.
 */
export function standJail(game: Game, needed = false): void {
  if (!Object.keys(game.world.places).length || (!needed && theirOwn(game))) return;
  const j = jailOf(game);
  for (const one of [j.place, j.courthouse]) {
    if (!one || game.world.places[one.id]) continue;
    const { district, ...place } = structuredClone(one);
    const at = district && game.world.districts[district] ? district : middleOf(game);
    if (at) game.emit('place.add', { place: { ...place, district: at, public: true } });
  }
}
/** Where the town keeps such things: the district with the most in it that people go to. */
function middleOf(game: Game): Id | undefined {
  const n = new Map<Id, number>();
  for (const p of Object.values(game.world.places))
    if (p.public && !p.hidden && game.world.districts[p.district]) n.set(p.district, (n.get(p.district) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
}

export const jail: ModDefinition = {
  id: 'jail',
  name: 'Jails',
  version: '0.1.0',
  description: 'When you are caught and can’t or won’t pay, you are really taken somewhere: cells, stocks, or kept to your own home.',
  requires: { 'core-life': '^0.3.2', combat: '^0.2.0', social: '^0.2.0' },
  setup(api) {
    const jails = api.defineRegistry<JailDef>('jails');
    for (const j of JAILS) jails.add(j);
    for (const [id, lines] of Object.entries(LINES)) api.text(id, [...lines]);
    registerActionCategory(api, { id: 'Jail', group: 'living', order: 5, description: 'While you are held' });
    api.worldOption({
      id: JAILED,
      label: 'You can be locked up',
      type: 'boolean',
      default: true,
      anytime: true,
      description: 'Being caught can mean a cell, or whatever is done in this world. Off: they only ever take a fine.',
    });
    api.worldOption({
      id: LENGTH,
      label: 'How long you are locked up',
      type: 'select',
      default: 'usual',
      anytime: true,
      options: [
        { value: 'short', label: 'Half as long' },
        { value: 'usual', label: 'Hours for small things, days for bad ones' },
        { value: 'long', label: 'Twice as long' },
        { value: 'severe', label: 'Four times as long' },
      ],
      description: 'You can always skip ahead to the end of it.',
    });

    api.worldOption({
      id: OTHERS,
      label: 'Townspeople are locked up too',
      type: 'boolean',
      default: true,
      anytime: true,
      description: 'Now and then somebody of the town is held for a day or two. You can visit them, and pay for them. Off: only you.',
    });

    api.event<{ who: Id; held: Held }>({
      id: 'jail.in',
      noise: true,
      reduce(world, d) {
        const c = world.characters[d.who];
        if (!c || !d.held || !world.places[d.held.place]) return;
        for (const id of Object.keys(d.held.kept)) delete c.inventory[id];
        const kept = { ...d.held.kept };
        // What they left behind the last time is still there.
        for (const [id, n] of Object.entries(runOf(world, d.who)?.kept ?? {})) kept[id] = (kept[id] ?? 0) + n;
        delete c.flags.run;
        delete c.flags.onBail;
        c.flags.held = { ...structuredClone(d.held), kept } as never;
      },
    });
    api.event<{ who: Id; at: number; ran?: boolean }>({
      id: 'jail.out',
      noise: true,
      reduce(world, d) {
        const h = heldOf(world, d.who);
        const c = world.characters[d.who];
        if (!h || !c) return;
        // Whoever goes without asking goes without their things.
        if (d.ran) c.flags.run = { place: h.place, at: d.at, kept: { ...h.kept } } as never;
        else for (const [id, n] of Object.entries(h.kept)) c.inventory[id] = (c.inventory[id] ?? 0) + n;
        const stay = { what: h.what, at: h.since, hours: Math.round((d.at - h.since) / 60) };
        c.flags.stays = [...staysOf(world, d.who).slice(-19), stay] as never;
        delete c.flags.held;
      },
    });
    api.event<{ who: Id }>({
      id: 'jail.back',
      noise: true,
      reduce(world, d) {
        const run = runOf(world, d.who);
        if (!run) return;
        const c = world.characters[d.who]!;
        for (const [id, n] of Object.entries(run.kept)) c.inventory[id] = (c.inventory[id] ?? 0) + n;
        delete c.flags.run;
      },
    });
    /** For anybody who keeps count: somebody has been heard, and this is what was decided. */
    api.event<{ who: Id; what: string; verdict: 'cleared' | 'less' | 'same'; place: Id }>({ id: 'jail.heard', noise: true, reduce() {} });
    api.event<{ who: Id; plate: string | null }>({
      id: 'jail.meal',
      noise: true,
      reduce(world, d) {
        const h = heldOf(world, d.who);
        if (!h) return;
        const { plate: _, ...rest } = h;
        world.characters[d.who]!.flags.held = { ...rest, ...(d.plate ? { plate: d.plate } : {}) } as never;
      },
    });
    const change = (game: Game, who: Id, by: Partial<Held>) => game.setFlag(who, 'held', { ...heldOf(game.world, who)!, ...by } as never);

    api.registry<Custody>('custody').add({
      called: (game) => jailOf(game).comes,
      id: 'jail',
      offer(game, who, c) {
        if (!jailsOn(game, who)) return null;
        const { by, hours } = sentenceFor(game, who, c);
        return `${by.offer} (${forHours(hours)}${by.as === 'work' ? ' of work' : ''})`;
      },
      take(game, who, c) {
        if (!jailsOn(game, who)) return true;
        standJail(game, true);
        take(game, who, c);
        findNeighbour(game, who);
        return true;
      },
    });
    api.registry<WayOut>('ways-out').add({
      id: 'jail',
      alone: (game, who) => (heldOf(game.world, who)?.as ?? 'stay') !== 'stay',
      shut(game, who, place) {
        const h = heldOf(game.world, who);
        if (h?.place !== place) return null;
        const left = `${forHours(Math.max(1, Math.ceil((h.until - game.world.time) / 60)))} to go.`;
        return h.as === 'stay' ? `You can’t go out yet. ${cap(left)}` : `It is locked. ${cap(left)}`;
      },
    });
    api.gate({
      id: 'jail',
      hides(game, who, o) {
        const h = heldOf(game.world, who);
        if (!h) return false;
        if (h.court) return o.actionId !== 'jail.plead' && o.category !== 'Talk';
        if (h.as === 'stay') return AWAY.has(o.category) || o.actionId === 'core-life.arrive';
        return !STILL.has(o.category);
      },
    });

    api.on('player.set', (_ev, game) => standJail(game));
    api.on('move', (ev, game) => {
      const { who, to } = ev.data as { who: Id; to: Id };
      if (game.world.characters[who]?.isPlayer && to === jailPlace(game)?.id) meetKeeper(game);
      if (game.world.characters[who]?.isPlayer && bailOf(game, who)?.place === to) {
        meetJudge(game);
        gather(game, who);
      }
    });
    api.system({
      id: 'jail.place',
      every: 60,
      run(game) {
        standJail(game);
        stepOthers(game);
      },
    });
    api.system({
      id: 'jail.held',
      each: 'player',
      every: 15,
      run(game) {
        stepHeld(game, game.player.id);
        stepWays(game, game.player.id);
        stepVisits(game, game.player.id);
        stepOwed(game, game.player.id);
        stepBail(game, game.player.id);
        stepRun(game, game.player.id);
      },
    });

    registerWays(api);
    registerOthers(api);

    // ---- what there is to do in there
    const me = (ctx: ActionCtx) => ctx.actor.id;
    const held = (ctx: ActionCtx) => (ctx.actor.isPlayer ? heldOf(ctx.world, me(ctx)) : null);
    const locked = (ctx: ActionCtx) => held(ctx)?.as === 'cell';
    const inside = (ctx: ActionCtx) => locked(ctx) && !outOfCell(held(ctx)!);
    const shut = (ctx: ActionCtx) => !!held(ctx) && held(ctx)!.as !== 'stay';
    const base = { category: 'Jail' } as const;
    const tell = (ctx: ActionCtx, key: string, vars: Record<string, string> = {}, tone: 'info' | 'good' | 'warn' = 'info') =>
      ctx.game.narrate(say(ctx.game, key, vars, { who: me(ctx) }), tone);
    const left = (ctx: ActionCtx) => Math.max(0, (held(ctx)?.until ?? 0) - ctx.world.time);
    const eat = (game: Game, who: Id) => {
      game.emit('jail.meal', { who, plate: null });
      game.addStats(who, { 'need.food': 38, 'need.fun': 1 });
    };
    /** Letting time go by: they eat when there is something, and sleep when it is night. */
    const passing = (ctx: ActionCtx, minutes: number) => {
      const { game } = ctx;
      const h = held(ctx);
      if (!h) return;
      const night = minuteOfDay(game.world.time) < 7 * 60 || minuteOfDay(game.world.time) >= 22 * 60;
      if (night) game.addStats(me(ctx), { 'need.energy': (16 * minutes) / 60 });
      if (h.plate && game.stat(me(ctx), 'need.food') < 75) eat(game, me(ctx));
      keepWell(game, me(ctx));
    };

    api.action({
      ...base,
      id: 'jail.wait',
      label: 'Let the time pass',
      priority: 10,
      visible: (ctx) => !!held(ctx),
      variants(ctx) {
        const t = ctx.world.time;
        const end = held(ctx)!.until;
        const at = minuteOfDay(t);
        return [
          { key: 'hour', label: 'Let an hour go by', data: 60 },
          ...(shut(ctx) ? [{ key: 'meal', label: 'Wait until they bring something to eat', data: nextMeal(t) - t }] : []),
          ...(held(ctx)!.hearing ? [{ key: 'hearing', label: 'Wait for your hearing', data: Math.max(1, held(ctx)!.hearing! - t) }] : []),
          ...(at >= 18 * 60 || at < 6 * 60 ? [{ key: 'morning', label: 'Wait for the morning', data: nextMorning(t) - t }] : []),
        ]
          .filter((v) => t + v.data < end)
          .concat({ key: 'out', label: 'Skip to the end of it', data: Math.max(1, end - t) });
      },
      minutes: (ctx) => Number(ctx.variant?.data ?? 60),
      // For a visitor or a hearing. Whoever skips to the end of it wants to be there, unless they asked to be heard.
      interruptible: (ctx) => ctx.variant?.key !== 'out' || held(ctx)?.hearing !== undefined,
      tick: passing,
      perform(ctx) {
        if (held(ctx) && left(ctx) <= 0) release(ctx.game, me(ctx));
        else tell(ctx, 'jail.passed');
      },
    });
    api.action({
      ...base,
      id: 'jail.sleep',
      label: 'Sleep',
      visible: inside,
      variants(ctx) {
        const full = Math.max(60, Math.min(9 * 60, Math.ceil(((100 - ctx.game.stat(me(ctx), 'need.energy')) / 12) * 4) * 15));
        return [
          { key: 'nap', label: 'Lie down for a bit', data: 60 },
          { key: 'full', label: 'Sleep', data: full },
        ];
      },
      available: (ctx) => ctx.game.stat(me(ctx), 'need.energy') <= 88 || 'You’re not tired.',
      interruptible: true,
      minutes: (ctx) => Math.max(1, Math.min(left(ctx), Number(ctx.variant?.data ?? 60))),
      tick: (ctx, m) => ctx.game.addStats(me(ctx), { 'need.energy': (14 * m) / 60 }),
      perform: (ctx) => tell(ctx, 'jail.slept'),
    });
    api.action({
      ...base,
      id: 'jail.eat',
      label: (ctx) => `Eat: ${lower(held(ctx)?.plate ?? 'what there is')}`,
      visible: (ctx) => shut(ctx) && !!held(ctx)!.plate,
      urgency: (ctx) => (ctx.game.stat(me(ctx), 'need.food') < 50 ? 0.8 : 0.4),
      minutes: 15,
      perform(ctx) {
        if (!held(ctx)?.plate) return;
        eat(ctx.game, me(ctx));
        tell(ctx, 'jail.eaten');
      },
    });
    api.action({
      ...base,
      id: 'jail.wash',
      label: 'Wash',
      visible: inside,
      available: (ctx) => ctx.world.time - (held(ctx)?.washed ?? -1e9) >= 6 * 60 || 'There is no clean water left for now.',
      minutes: 15,
      perform(ctx) {
        if (!held(ctx)) return;
        change(ctx.game, me(ctx), { washed: ctx.world.time });
        ctx.game.addStats(me(ctx), { 'need.hygiene': 26 });
        tell(ctx, 'jail.washed');
      },
    });
    api.action({
      ...base,
      id: 'jail.train',
      label: 'Keep moving',
      visible: locked,
      available: (ctx) => ctx.game.stat(me(ctx), 'need.energy') >= 15 || 'You are too tired for that.',
      minutes: 20,
      perform(ctx) {
        ctx.game.addStats(me(ctx), { 'need.energy': -6, 'need.hygiene': -4, 'need.fun': 4, 'skill.fitness': 0.4 });
        tell(ctx, 'jail.trained');
      },
    });
    api.action({
      ...base,
      id: 'jail.window',
      label: 'Look out',
      visible: shut,
      minutes: 15,
      perform(ctx) {
        const { view } = jailOf(ctx.game);
        ctx.game.addStats(me(ctx), { 'need.fun': 4 });
        ctx.game.narrate(view[diceFor(ctx.game, `jail.view|${me(ctx)}`).int(0, view.length - 1)]!, 'info');
      },
    });
    api.action({
      ...base,
      id: 'jail.mark',
      label: 'Scratch a line into the wall',
      visible: inside,
      available: (ctx) => (held(ctx)?.marks ?? 0) < 60 || 'There is no room left to scratch.',
      minutes: 10,
      perform(ctx) {
        const h = held(ctx);
        if (!h) return;
        change(ctx.game, me(ctx), { marks: h.marks + 1 });
        ctx.game.addStats(me(ctx), { 'need.fun': 2 });
        tell(ctx, 'jail.marked');
      },
    });
    api.action({
      ...base,
      id: 'jail.keeper',
      label: (ctx) => `Talk to ${jailer(ctx.game)?.name ?? 'whoever has the keys'}`,
      visible: (ctx) => locked(ctx) && !!jailer(ctx.game),
      available: (ctx) => !dozing(ctx.game, jailer(ctx.game)!) || 'There is snoring from the other side.',
      minutes: 15,
      perform(ctx) {
        const { game } = ctx;
        const k = jailer(game);
        if (!k) return;
        const warm = game.axis(k.id, me(ctx), AXES.affection) >= 12;
        const temper = temperOf(game, k.id);
        game.relate(k.id, me(ctx), { [AXES.familiarity]: 4, [AXES.affection]: TAKES_TO[temper] });
        game.addStats(me(ctx), { 'need.social': temper === 'strict' ? 6 : 9 });
        const luck = diceFor(game, 'jail.warm').next();
        const key = warm && luck < 0.4 ? 'jail.keeper.warm' : luck < 0.75 ? `jail.keeper.${temper}` : 'jail.keeper';
        tell(ctx, key, { name: k.name.split(' ')[0]! });
      },
    });
    /** What it takes for them to look the other way. */
    const forThem = 20;
    api.action({
      ...base,
      id: 'jail.favour',
      label: (ctx) => {
        const k = jailer(ctx.game)!;
        return temperOf(ctx.game, k.id) === 'greedy' ? `Slip ${k.name.split(' ')[0]} ${money(forThem)}` : `Ask ${k.name.split(' ')[0]} for a favour`;
      },
      description: 'They are not all the same.',
      visible: (ctx) => inside(ctx) && !!jailer(ctx.game),
      available(ctx) {
        const k = jailer(ctx.game)!;
        if (dozing(ctx.game, k)) return 'There is snoring from the other side.';
        if (held(ctx)!.asks === Math.floor(ctx.world.time / 1440)) return 'You have asked today.';
        return temperOf(ctx.game, k.id) !== 'greedy' || ctx.game.stat(me(ctx), MONEY) >= forThem || 'You don’t have that much.';
      },
      minutes: 5,
      perform(ctx) {
        const { game } = ctx;
        const k = jailer(game);
        const h = held(ctx);
        if (!k || !h) return;
        const temper = temperOf(game, k.id);
        const name = k.name.split(' ')[0]!;
        const likes = game.axis(k.id, me(ctx), AXES.affection);
        const asks = Math.floor(ctx.world.time / 1440);
        const no = temper === 'strict' ? likes < 25 : temper === 'easy' ? likes < 3 : false;
        if (no) {
          change(game, me(ctx), { asks });
          return tell(ctx, 'jail.favour.no', { name });
        }
        if (temper === 'greedy') {
          pay(game, me(ctx), -forThem, { with: k.name, category: 'other', note: 'For looking the other way' });
          change(game, me(ctx), { asks, unseen: ctx.world.time + 180 });
          return tell(ctx, 'jail.favour.greedy', { name });
        }
        change(game, me(ctx), { asks });
        game.addStats(me(ctx), { 'need.food': 12, 'need.fun': 12, 'need.social': 5 });
        tell(ctx, 'jail.favour.yes', { name }, 'good');
      },
    });
    api.action({
      ...base,
      id: 'jail.crowd',
      label: 'Say something to whoever is passing',
      visible: (ctx) => held(ctx)?.as === 'stocks',
      available: (ctx) => (minuteOfDay(ctx.world.time) >= 6 * 60 && minuteOfDay(ctx.world.time) < 22 * 60) || 'Nobody is passing at this hour.',
      minutes: 15,
      perform(ctx) {
        const { game } = ctx;
        const charm = Math.min(0.35, game.stat(me(ctx), 'skill.charisma') / 200);
        const kind = diceFor(game, `jail.crowd|${me(ctx)}`).next() < 0.45 + charm;
        game.addStats(me(ctx), kind ? { 'need.social': 10, 'need.food': 4 } : { 'need.social': 3, 'need.hygiene': -6, 'need.fun': -2 });
        tell(ctx, kind ? 'jail.crowd.kind' : 'jail.crowd.unkind', {}, kind ? 'good' : 'info');
      },
    });

    // ---- work that is owed
    const owes = (ctx: ActionCtx) => (ctx.actor.isPlayer ? owedOf(ctx.world, me(ctx)) : null);
    api.action({
      ...base,
      id: 'jail.work',
      label: (ctx) => `${owes(ctx)?.task ?? 'Help out'} (${forHours(owes(ctx)?.hours ?? 1)} owed)`,
      visible: (ctx) => !!owes(ctx) && ctx.place.public && !ctx.place.hidden && ctx.place.district === (jailPlace(ctx.game) ?? ctx.place).district,
      available: (ctx) => ctx.game.stat(me(ctx), 'need.energy') >= 12 || 'You are too tired for that.',
      urgency: (ctx) => (owes(ctx)!.by - ctx.world.time < 24 * 60 ? 0.7 : 0.3),
      minutes: 60,
      perform(ctx) {
        const { game } = ctx;
        const o = owes(ctx);
        if (!o) return;
        const hours = o.hours - 1;
        game.setFlag(me(ctx), 'owesWork', (hours > 0 ? { ...o, hours } : null) as never);
        game.addStats(me(ctx), { 'need.energy': -7, 'need.hygiene': -5, 'skill.fitness': 0.3 });
        for (const c of game.presentAt(ctx.place.id, me(ctx))) if (!c.isPlayer) game.relate(c.id, me(ctx), { [AXES.trust]: 1 });
        tell(ctx, hours > 0 ? 'jail.worked' : 'jail.worked.done', {}, hours > 0 ? 'info' : 'good');
      },
    });
  },
};
/** How quickly they take to somebody. */
const TAKES_TO: Readonly<Record<Temper, number>> = { kind: 2.5, strict: 0.8, greedy: 1, easy: 1.8 };
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);
