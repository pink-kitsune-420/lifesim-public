// Factions: guilds, watches, councils, crews and clubs. People join them, rise in them, fall out with them, lead them
// or start their own; groups are friends and rivals of each other and carry on without you. Setting-free: a world
// adds its own to the `factions` registry, and any mod can say someone did something for or against one.
import {
  money,
  MINUTES_PER_DAY,
  SLOTS,
  type ActionCtx,
  type ActionVariant,
  type Game,
  type Id,
  type ItemDef,
  type ModDefinition,
  type PanelBlock,
  type World,
} from '@lifesim/engine';
import { pay, registerActionCategory, registerDialogueContextHook } from '@lifesim/mod-core-life';
import { addFact, AXES, knows } from '@lifesim/mod-social';
import {
  called,
  Called,
  changeStanding,
  changeToward,
  factionOf,
  factionsOf,
  fillPurse,
  FRIENDS,
  groupsWith,
  kindOfFaction,
  kindsOf,
  knowsOf,
  leaderOf,
  mayAdmit,
  membersOf,
  memberSince,
  MONEY,
  nextRank,
  purseOf,
  putInCharge,
  rankOf,
  ranksOf,
  RIVALS,
  setRank,
  standingOf,
  standingWord,
  stateOf,
  towardOf,
  towardWord,
  verb,
  vote,
  whyNotJoin,
  type FactionDef,
  type FactionKind,
  type FactionState,
  type FactionStates,
  type FactionTask,
  type RankDef,
} from './groups';
import { KINDS } from './kinds';

export * from './groups';
export { KINDS } from './kinds';

const WEEK = 7 * MINUTES_PER_DAY;
/** Days between one choosing of who leads and the next. */
const TERM = 28;
const SUPPER = 25;
/** For the banners of groups people start themselves. */
const COLOURS = [
  { main: '#7a4f8c', trim: '#f2c14e' },
  { main: '#2f7a78', trim: '#f4efe6' },
  { main: '#b5563c', trim: '#f4efe6' },
  { main: '#4a5fa8', trim: '#e8dcc6' },
];
const today = (game: Game) => Math.floor(game.world.time / MINUTES_PER_DAY);

/** The groups you can deal with where you are: this is their place, or one of them is here. */
function here(ctx: ActionCtx): FactionDef[] {
  const { game: g, actor, place } = ctx;
  if (!actor.isPlayer) return [];
  const present = new Set(g.presentAt(place.id, actor.id).map((c) => c.id));
  return factionsOf(g).filter((f) => knowsOf(g, f, actor.id) && (f.seat === place.id || membersOf(g, f).some((m) => present.has(m.id))));
}
const mineHere = (ctx: ActionCtx) => here(ctx).filter((f) => rankOf(ctx.game, f, ctx.actor.id));
const leadsHere = (ctx: ActionCtx) => groupsWith(ctx.game, ctx.actor.id).filter((f) => rankOf(ctx.game, f, ctx.actor.id)?.leads);
/** `faction:what` */
const picked = (ctx: ActionCtx): [f: FactionDef, rest: string[]] | null => {
  const [id, ...rest] = (ctx.variant?.key ?? '').split(':');
  const f = factionOf(ctx.game, id!);
  return f ? [f, rest] : null;
};
/** Works out an answer for the chosen variant. */
const choose =
  (fn: (ctx: ActionCtx, f: FactionDef, rest: string[]) => boolean | string) =>
  (ctx: ActionCtx): boolean | string => {
    const it = picked(ctx);
    return it ? fn(ctx, ...it) : false;
  };

const tasksOf = (game: Game, f: FactionDef): readonly FactionTask[] => f.tasks ?? kindOfFaction(game, f)?.tasks ?? [];
const fits = (t: FactionTask, i: ItemDef) => (t.needs?.item ? i.id === t.needs.item : !!t.needs?.tag && i.tags.includes(t.needs.tag));
/** What you would hand over for a task, cheapest first; null when you haven't enough. */
function handOver(ctx: ActionCtx, t: FactionTask): [Id, number][] | null {
  let left = t.needs ? (t.needs.n ?? 1) : 0;
  const out: [Id, number][] = [];
  const mine = Object.keys(ctx.actor.inventory)
    .flatMap((id) => ctx.game.content.items.get(id) ?? [])
    .filter((i) => fits(t, i))
    .sort((a, b) => (a.price ?? 0) - (b.price ?? 0) || (a.id < b.id ? -1 : 1));
  for (const i of mine) {
    const n = Math.min(left, ctx.game.has(ctx.actor.id, i.id));
    if (n > 0) out.push([i.id, n]);
    left -= n;
  }
  return left > 0 ? null : out;
}

/** Somebody hears about it, and tells others. */
function news(game: Game, id: string, text: string, about: Id[], groups: FactionDef[]): void {
  const knowers = [...new Set(groups.flatMap((f) => membersOf(game, f).map((m) => m.id)))].filter((who) => !game.world.characters[who]!.isPlayer);
  addFact(game, { id: `faction:${id}`, about, text, kind: 'event', juicy: 3 }, knowers);
}

/** The next rank, and what is missing for it. */
const nextWhen = (next: RankDef, n: number): string => {
  const at = next.at ?? 0;
  const word = standingWord(at);
  return `${next.label}, ${n >= at ? 'if you ask' : word === standingWord(n) ? 'once they think a little more of you' : `once you are ${word}`}`;
};

/** Without anyone at its head, whoever is most senior takes over. */
function fillTheChair(game: Game): void {
  for (const f of factionsOf(game)) {
    if (!ranksOf(game, f).some((r) => r.leads) || leaderOf(game, f)) continue;
    const next = membersOf(game, f).find((m) => !game.world.characters[m.id]!.isPlayer);
    if (!next) continue;
    putInCharge(game, f, next.id);
    const name = game.char(next.id).name;
    news(game, `${f.id}:chair:${today(game)}`, `${name} speaks for ${called(f)} now.`, [next.id], [f]);
  }
}

/** Two groups that can't stand each other find something to fall out over. */
function quarrel(game: Game): void {
  const all = factionsOf(game).filter((f) => membersOf(game, f).length);
  const pairs = all.flatMap((a, i) => all.slice(i + 1).flatMap((b) => (towardOf(game, a, b) <= RIVALS ? [[a, b] as const] : [])));
  if (!pairs.length || game.rng.next() > 0.45) return;
  const [a, b] = game.rng.pick(pairs);
  changeToward(game, a, b, -3);
  const about = [membersOf(game, a)[0]!.id, membersOf(game, b)[0]!.id];
  news(
    game,
    `quarrel:${a.id}:${b.id}:${today(game)}`,
    game.text('faction.quarrel', { a: called(a), A: Called(a), b: called(b), B: Called(b) }),
    about,
    [a, b],
  );
}

export const factions: ModDefinition = {
  id: 'factions',
  name: 'Groups & factions',
  version: '0.1.0',
  description: 'Guilds, watches, councils, crews and clubs with ranks, a purse, friends and rivals. Join one, lead one, or start your own.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', combat: '^0.2.1' },
  tags: ['social', 'society'],
  setup(api) {
    const kinds = api.defineRegistry<FactionKind>('faction-kinds');
    for (const k of KINDS) kinds.add(k);
    api.defineRegistry<FactionDef>('factions');
    registerActionCategory(api, { id: 'Groups', group: 'purpose', order: 25, description: 'The groups people belong to, and what you do for them' });
    api.worldOption({
      id: 'factions.change',
      anytime: true,
      label: 'Groups carry on without you',
      type: 'boolean',
      default: true,
      description: 'Rivals fall out, and somebody new takes over when a group loses its head. Off: only what you do changes them.',
    });

    const change = (world: World, id: Id, to: (was: FactionState) => FactionState) => {
      const all = (world.flags.factions as unknown as FactionStates | undefined) ?? {};
      world.flags.factions = { ...all, [id]: to(all[id] ?? {}) } as never;
    };
    api.event<{ faction: Id; who: Id; to: number }>({
      id: 'faction.standing',
      reduce: (w, d) => change(w, d.faction, (s) => ({ ...s, people: { ...s.people, [d.who]: d.to } })),
    });
    api.event<{ faction: Id; who: Id; rank: Id | null; at: number }>({
      id: 'faction.rank',
      reduce: (w, d) => change(w, d.faction, (s) => ({ ...s, ranks: { ...s.ranks, [d.who]: d.rank ? { rank: d.rank, at: d.at } : null } })),
    });
    api.event<{ a: Id; b: Id; to: number }>({
      id: 'faction.toward',
      reduce(w, d) {
        change(w, d.a, (s) => ({ ...s, toward: { ...s.toward, [d.b]: d.to } }));
        change(w, d.b, (s) => ({ ...s, toward: { ...s.toward, [d.a]: d.to } }));
      },
    });
    api.event<{ faction: Id; to: number }>({
      id: 'faction.purse',
      noise: true,
      reduce: (w, d) => change(w, d.faction, (s) => ({ ...s, purse: d.to })),
    });
    api.event<{ faction: Id; who: Id; day: number }>({
      id: 'faction.helped',
      reduce: (w, d) => change(w, d.faction, (s) => ({ ...s, helped: { ...s.helped, [d.who]: d.day } })),
    });
    api.event<{ faction: Id; day: number }>({ id: 'faction.voted', reduce: (w, d) => change(w, d.faction, (s) => ({ ...s, voted: d.day })) });
    api.event<{ def: FactionDef }>({ id: 'faction.started', reduce: (w, d) => change(w, d.def.id, (s) => ({ ...s, def: structuredClone(d.def) })) });
    api.event<{ faction: Id }>({ id: 'faction.ended', reduce: (w, d) => change(w, d.faction, (s) => ({ ...s, ended: true })) });

    api.text('faction.quarrel', [
      '{A} and {b} have fallen out again, and nobody can say what it was about this time.',
      '{A} and {b} had words in the street, in front of everybody.',
      'Something of {b} has gone missing, and they say {a} had a hand in it.',
      '{A} walked out when {b} walked in.',
      'Someone from {a} said something about {b} that can’t be taken back.',
    ]);

    // ---- what people do, and who minds
    api.on('combat.fought', (ev, game) => {
      const d = ev.data as { who: Id; foe: Id; by: 'you' | 'them'; winner: 'you' | 'them' | null; how: string; armed: boolean; seenBy: Id[] };
      if (d.by !== 'you' || !game.world.characters[d.who] || !game.world.characters[d.foe]) return;
      const killed = d.how === 'killed';
      // The dead tell nobody.
      if (killed && !d.seenBy.length) return;
      const [mine, theirs] = [groupsWith(game, d.who), factionsOf(game).filter((f) => rankOf(game, f, d.foe))];
      if (game.char(d.who).isPlayer) for (const f of theirs) changeStanding(game, f, d.who, killed ? -70 : d.armed ? -26 : -16);
      for (const a of mine) for (const b of theirs) if (a.id !== b.id && !mine.includes(b)) changeToward(game, a, b, killed ? -30 : -6);
    });
    api.on('combat.bested', (ev, game) => {
      const d = ev.data as { who: Id; foe: Id; dead: boolean };
      if (!game.world.characters[d.who]?.isPlayer) return;
      for (const f of factionsOf(game).filter((x) => rankOf(game, x, d.foe))) changeStanding(game, f, d.who, d.dead ? -60 : -30);
    });

    // ---- the week
    api.system({
      id: 'factions.week',
      every: WEEK,
      offset: 9 * 60,
      run(game) {
        for (const f of factionsOf(game)) {
          const others = membersOf(game, f).filter((m) => !game.world.characters[m.id]!.isPlayer);
          const paid = others.reduce((n, m) => n + (m.rank.pay ?? 0), 0);
          // Everyone else’s share is paid out of what comes in from elsewhere.
          fillPurse(game, f, others.length * (f.dues ?? 0) - Math.min(paid, others.length * (f.dues ?? 0)));
        }
        if (game.option<boolean>('factions.change')) quarrel(game);
      },
    });
    api.system({
      id: 'factions.day',
      every: MINUTES_PER_DAY,
      offset: 8 * 60,
      run(game) {
        if (game.option<boolean>('factions.change')) fillTheChair(game);
      },
    });
    api.system({
      id: 'factions.mine',
      each: 'player',
      every: WEEK,
      offset: 9 * 60 + 30,
      run(game) {
        const me = game.player.id;
        for (const f of groupsWith(game, me)) {
          const rank = rankOf(game, f, me)!;
          const wage = Math.min(rank.pay ?? 0, purseOf(game, f));
          if (wage > 0) {
            pay(game, me, wage, { with: f.name, category: 'pay', note: rank.label });
            fillPurse(game, f, -wage);
          }
          if (!f.dues || rank.leads) continue;
          if (game.stat(me, MONEY) >= f.dues) {
            pay(game, me, -f.dues, { with: f.name, category: 'dues', note: `Dues to ${called(f)}` });
            fillPurse(game, f, f.dues);
          } else {
            changeStanding(game, f, me, -4, { alone: true });
            game.narrate(`You haven’t got this week’s ${money(f.dues)} for ${called(f)}. It is written down.`, 'warn');
          }
        }
      },
    });

    // ---- what you can do
    const each = (
      ctx: ActionCtx,
      of: FactionDef[],
      label: (f: FactionDef) => string,
      key: (f: FactionDef) => string = (f) => f.id,
    ): ActionVariant[] => of.map((f) => ({ key: key(f), label: label(f), description: f.about }));

    const joinable = (ctx: ActionCtx) => here(ctx).filter((f) => !rankOf(ctx.game, f, ctx.actor.id) && typeof f.joins !== 'object');
    api.action({
      id: 'factions.join',
      label: 'Join',
      category: 'Groups',
      minutes: 15,
      visible: (ctx) => joinable(ctx).length > 0,
      variants: (ctx) => each(ctx, joinable(ctx), (f) => `Ask to join ${called(f)}`),
      available: choose(({ game: g, actor, place }, f) => {
        const no = whyNotJoin(g, f, actor.id);
        if (no) return no;
        const present = new Set(g.presentAt(place.id, actor.id).map((c) => c.id));
        const sayers = membersOf(g, f).filter((m) => mayAdmit(m.rank) && !g.world.characters[m.id]!.isPlayer);
        return (
          !sayers.length ||
          sayers.some((m) => present.has(m.id)) ||
          `${g.displayName(actor.id, sayers[0]!.id).replace(/^./, (c) => c.toUpperCase())} has to be here to say yes.`
        );
      }),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f] = picked(ctx)!;
        const first = ranksOf(g, f)[0]!;
        setRank(g, f, actor.id, first.id);
        changeStanding(g, f, actor.id, 6);
        for (const m of membersOf(g, f)) if (m.id !== actor.id) g.relate(m.id, actor.id, { [AXES.familiarity]: 4, [AXES.affection]: 3 });
        g.narrate(`You are one of ${called(f)}: ${first.label.toLowerCase()}, for now.${f.dues ? ` It is ${money(f.dues)} a week.` : ''}`, 'good');
        g.remember(actor.id, [], `Joined ${called(f)}.`, { kind: 'life', salience: 7 });
        news(g, `${f.id}:joined:${actor.id}:${today(g)}`, `${actor.name} has joined ${called(f)}.`, [actor.id], [f]);
      },
    });

    const jobs = (ctx: ActionCtx) =>
      here(ctx).flatMap((f) =>
        tasksOf(ctx.game, f)
          .filter((t) => !t.at || ctx.place.id === t.at || ctx.place.tags.includes(t.at))
          .map((t) => ({ f, t })),
      );
    api.action({
      id: 'factions.help',
      label: 'Help out',
      category: 'Groups',
      visible: (ctx) => jobs(ctx).length > 0,
      variants: (ctx) =>
        jobs(ctx).map(({ f, t }) => ({
          key: `${f.id}:${t.id}`,
          label: `${t.label} (${f.name})`,
          ...(t.needs ? { description: `Takes ${t.needs.n && t.needs.n > 1 ? `${t.needs.n} × ` : ''}${t.needs.label}.` } : {}),
        })),
      available: choose((ctx, f, [id]) => {
        const t = tasksOf(ctx.game, f).find((x) => x.id === id);
        if (!t) return false;
        if (standingOf(ctx.game, f, ctx.actor.id) <= RIVALS) return 'They won’t have you near the place.';
        if (stateOf(ctx.game, f.id).helped?.[ctx.actor.id] === today(ctx.game)) return 'You have done your bit for them today.';
        return !t.needs || !!handOver(ctx, t) || `You need ${t.needs.n && t.needs.n > 1 ? `${t.needs.n} × ` : ''}${t.needs.label}.`;
      }),
      minutes: (ctx) => {
        const it = picked(ctx);
        return (it && tasksOf(ctx.game, it[0]).find((t) => t.id === it[1][0])?.minutes) || 60;
      },
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f, [id]] = picked(ctx)!;
        const t = tasksOf(g, f).find((x) => x.id === id)!;
        for (const [item, n] of handOver(ctx, t) ?? []) g.give(actor.id, item, -n);
        g.emit('faction.helped', { faction: f.id, who: actor.id, day: today(g) });
        g.narrate(t.says, 'scene');
        if (t.skill && g.content.stats.has(t.skill)) g.addStats(actor.id, { [t.skill]: 0.8 });
        changeStanding(g, f, actor.id, t.standing ?? 4);
        const against = t.against && factionOf(g, t.against);
        if (against) changeStanding(g, against, actor.id, -(t.standing ?? 4), { alone: true });
        const wage = Math.min(t.pay ?? 0, purseOf(g, f));
        if (wage > 0) {
          pay(g, actor.id, wage, { with: f.name, category: 'pay', note: t.label });
          fillPurse(g, f, -wage);
        }
        for (const c of g.presentAt(ctx.place.id, actor.id))
          if (rankOf(g, f, c.id)) g.relate(c.id, actor.id, { [AXES.familiarity]: 3, [AXES.affection]: 2 });
      },
    });

    const GIFTS = [10, 50];
    api.action({
      id: 'factions.give',
      label: 'Put something in the purse',
      category: 'Groups',
      minutes: 5,
      visible: (ctx) => here(ctx).length > 0 && ctx.game.content.stats.has(MONEY),
      variants: (ctx) =>
        here(ctx).flatMap((f) => GIFTS.map((n) => ({ key: `${f.id}:${n}`, label: `Give ${called(f)} ${money(n, { compact: true })}` }))),
      available: choose(({ game: g, actor }, f, [n]) =>
        standingOf(g, f, actor.id) <= RIVALS - 30
          ? 'They won’t take it from you.'
          : g.stat(actor.id, MONEY) >= Number(n) || `You haven’t got ${money(Number(n), { compact: true })}.`,
      ),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f, [n]] = picked(ctx)!;
        pay(g, actor.id, -Number(n), { with: f.name, category: 'gifts', note: `For ${called(f)}` });
        fillPurse(g, f, Number(n));
        g.narrate(`It goes in the box, and somebody writes your name beside it.`, 'info');
        // Money buys a hearing, and not much more than that.
        if (standingOf(g, f, actor.id) < 30) changeStanding(g, f, actor.id, Number(n) >= 50 ? 5 : 1);
      },
    });

    api.action({
      id: 'factions.rise',
      label: 'Ask for more to do',
      category: 'Groups',
      minutes: 15,
      visible: (ctx) => mineHere(ctx).some((f) => nextRank(ctx.game, f, ctx.actor.id)),
      variants: (ctx) =>
        each(
          ctx,
          mineHere(ctx).filter((f) => nextRank(ctx.game, f, ctx.actor.id)),
          (f) => `Ask to be ${nextRank(ctx.game, f, ctx.actor.id)!.label.toLowerCase()} (${f.name})`,
        ),
      available: choose(({ game: g, actor }, f) => {
        const next = nextRank(g, f, actor.id);
        if (!next) return false;
        if (standingOf(g, f, actor.id) < (next.at ?? 0)) return 'They need to think more of you first.';
        return g.world.time - memberSince(g, f, actor.id) >= 3 * MINUTES_PER_DAY || 'You only just got here.';
      }),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f] = picked(ctx)!;
        const next = nextRank(g, f, actor.id)!;
        setRank(g, f, actor.id, next.id);
        g.narrate(
          `${next.label}. Nobody makes a speech, but somebody finds you a better chair.${next.pay ? ` It comes with ${money(next.pay)} a week, when there is any.` : ''}`,
          'good',
        );
        g.remember(actor.id, [], `Became ${next.label.toLowerCase()} of ${called(f)}.`, { kind: 'life', salience: 7 });
      },
    });

    const votable = (ctx: ActionCtx) =>
      mineHere(ctx).filter((f) => ranksOf(ctx.game, f).some((r) => r.leads) && !rankOf(ctx.game, f, ctx.actor.id)!.leads);
    api.action({
      id: 'factions.vote',
      label: 'Ask them to choose who leads',
      category: 'Groups',
      minutes: 60,
      visible: (ctx) => votable(ctx).length > 0,
      variants: (ctx) => each(ctx, votable(ctx), (f) => `Put yourself forward to lead ${called(f)}`),
      available: choose(({ game: g, actor }, f) => {
        if (f.vote) return f.vote.never;
        const top = ranksOf(g, f).find((r) => r.leads)!;
        const wait = TERM - (today(g) - (stateOf(g, f.id).voted ?? -TERM));
        if (wait > 0) return `They chose not long ago. Ask again in ${wait === 1 ? 'a day' : `${wait} days`}.`;
        return standingOf(g, f, actor.id) >= (top.at ?? 50) || 'Nobody would take it seriously yet.';
      }),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f] = picked(ctx)!;
        const old = leaderOf(g, f);
        const { yes, no, won } = vote(g, f, actor.id);
        g.emit('faction.voted', { faction: f.id, day: today(g) });
        const top = ranksOf(g, f).find((r) => r.leads)!;
        if (won) {
          putInCharge(g, f, actor.id);
          g.narrate(`Hands go up: ${yes} for you, ${no} against. You are ${top.label.toLowerCase()} of ${called(f)}.`, 'good');
          g.remember(actor.id, old ? [old] : [], `Was chosen to lead ${called(f)}.`, { kind: 'life', salience: 9 });
          if (old) g.relate(old, actor.id, { [AXES.tension]: 14, [AXES.affection]: -4 });
          news(g, `${f.id}:led:${actor.id}:${today(g)}`, `${actor.name} leads ${called(f)} now, ${yes} votes to ${no}.`, [actor.id], [f]);
        } else {
          g.narrate(
            `Hands go up: ${yes} for you, ${no} against. ${old ? `${g.char(old).name} is decent about it.` : 'The chair stays empty.'}`,
            'warn',
          );
          changeStanding(g, f, actor.id, -3, { alone: true });
        }
      },
    });

    // ---- for those who speak for a group
    const canAskIn = (ctx: ActionCtx) =>
      groupsWith(ctx.game, ctx.actor.id).filter((f) => mayAdmit(rankOf(ctx.game, f, ctx.actor.id)) && !rankOf(ctx.game, f, ctx.target!.id));
    api.action({
      id: 'factions.invite',
      label: 'Ask them to join',
      category: 'Groups',
      target: 'character',
      minutes: 10,
      visible: (ctx) => !!ctx.actor.isPlayer && !!ctx.target && !ctx.target.isPlayer && canAskIn(ctx).length > 0,
      variants: (ctx) => each(ctx, canAskIn(ctx), (f) => `Ask ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)} to join ${called(f)}`),
      available: choose(({ game: g, actor, target }, f) => {
        if (!knows(g, actor.id, target!.id)) return 'You don’t know each other.';
        if (groupsWith(g, target!.id).some((o) => towardOf(g, o, f) <= RIVALS)) return 'They are with people who can’t stand yours.';
        return g.axis(target!.id, actor.id, AXES.affection) >= 25 || 'They don’t know you well enough to say yes.';
      }),
      perform(ctx) {
        const { game: g, target } = ctx;
        const [f] = picked(ctx)!;
        setRank(g, f, target!.id, ranksOf(g, f)[0]!.id);
        g.relate(target!.id, ctx.actor.id, { [AXES.affection]: 3, [AXES.trust]: 3 });
        g.narrate(`“Why not,” says ${g.displayName(ctx.actor.id, target!.id)}, and means it. That makes ${membersOf(g, f).length} of you.`, 'good');
      },
    });
    const canPutOut = (ctx: ActionCtx) =>
      groupsWith(ctx.game, ctx.actor.id).filter((f) => rankOf(ctx.game, f, ctx.actor.id)!.leads && rankOf(ctx.game, f, ctx.target!.id));
    api.action({
      id: 'factions.put-out',
      label: 'Put them out',
      category: 'Groups',
      target: 'character',
      minutes: 10,
      urgency: () => -0.5,
      visible: (ctx) => !!ctx.actor.isPlayer && !!ctx.target && canPutOut(ctx).length > 0,
      variants: (ctx) => each(ctx, canPutOut(ctx), (f) => `Put ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)} out of ${called(f)}`),
      perform(ctx) {
        const { game: g, actor, target } = ctx;
        const [f] = picked(ctx)!;
        setRank(g, f, target!.id, null);
        g.relate(target!.id, actor.id, { [AXES.affection]: -25, [AXES.trust]: -20, [AXES.tension]: 25 });
        g.narrate(`${g.char(target!.id).name} looks at you for a moment, and goes.`, 'warn');
        news(g, `${f.id}:out:${target!.id}:${today(g)}`, `${actor.name} put ${target!.name} out of ${called(f)}.`, [target!.id, actor.id], [f]);
      },
    });

    const dealings = (ctx: ActionCtx): ActionVariant[] =>
      leadsHere(ctx).flatMap((f) =>
        factionsOf(ctx.game)
          .filter((o) => o.id !== f.id && knowsOf(ctx.game, o, ctx.actor.id) && membersOf(ctx.game, o).length > 0)
          .flatMap((o) => {
            const t = towardOf(ctx.game, f, o);
            return [
              ...(t < 75
                ? [
                    {
                      key: `${f.id}:${o.id}:mend`,
                      label: t < 0 ? `Make peace with ${called(o)}` : `Get closer to ${called(o)}`,
                      description: `Now: ${towardWord(t)}.`,
                    },
                  ]
                : []),
              ...(t > -75 ? [{ key: `${f.id}:${o.id}:break`, label: `Turn against ${called(o)}`, description: `Now: ${towardWord(t)}.` }] : []),
            ];
          }),
      );
    api.action({
      id: 'factions.deal',
      label: 'Deal with another group',
      category: 'Groups',
      minutes: 60,
      visible: (ctx) => !!ctx.actor.isPlayer && dealings(ctx).length > 0,
      variants: dealings,
      available: choose(({ game: g, actor }, f, [to, how]) => {
        const o = factionOf(g, to!);
        if (!o) return false;
        if (stateOf(g, f.id).helped?.[actor.id] === today(g)) return 'One thing a day. People need time to talk it over.';
        return how === 'break' || standingOf(g, o, actor.id) > RIVALS || 'They won’t sit down with you.';
      }),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f, [to, how]] = picked(ctx)!;
        const o = factionOf(g, to!)!;
        g.emit('faction.helped', { faction: f.id, who: actor.id, day: today(g) });
        if (how === 'break') {
          changeToward(g, f, o, -30);
          changeStanding(g, o, actor.id, -20);
          g.narrate(
            `You say it where they will hear it. ${Called(o)} ${verb(o, 'hears', 'hear')} it. From now on: ${towardWord(towardOf(g, f, o))}.`,
            'warn',
          );
        } else {
          // Good words, and whether they like you.
          const chance =
            0.45 + standingOf(g, o, actor.id) * 0.004 + (g.content.stats.has('skill.charisma') ? g.stat(actor.id, 'skill.charisma') * 0.003 : 0);
          const well = g.rng.next() < chance;
          changeToward(g, f, o, well ? 18 : 4);
          if (well) changeStanding(g, o, actor.id, 4, { alone: true });
          g.narrate(
            well
              ? `It takes an hour and a good deal of tea. With ${called(o)}: ${towardWord(towardOf(g, f, o))}.`
              : 'They listen, and say they will think about it. It is not nothing.',
            well ? 'good' : 'info',
          );
        }
        news(g, `deal:${f.id}:${o.id}:${today(g)}`, `${Called(f)} and ${called(o)} are ${towardWord(towardOf(g, f, o))} now.`, [actor.id], [f, o]);
      },
    });
    api.action({
      id: 'factions.supper',
      label: 'Put on a supper',
      category: 'Groups',
      minutes: 120,
      visible: (ctx) => leadsHere(ctx).length > 0,
      variants: (ctx) => each(ctx, leadsHere(ctx), (f) => `Put on a supper for ${called(f)} (${money(SUPPER, { compact: true })} from the purse)`),
      available: choose(({ game: g, actor }, f) =>
        purseOf(g, f) < SUPPER ? 'There isn’t enough in the purse.' : stateOf(g, f.id).helped?.[actor.id] !== today(g) || 'Not today as well.',
      ),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f] = picked(ctx)!;
        fillPurse(g, f, -SUPPER);
        g.emit('faction.helped', { faction: f.id, who: actor.id, day: today(g) });
        for (const m of membersOf(g, f))
          if (m.id !== actor.id) g.relate(m.id, actor.id, { [AXES.affection]: 5, [AXES.trust]: 3, [AXES.familiarity]: 5 });
        g.addStats(actor.id, { 'need.food': 25, 'need.social': 25, 'need.fun': 12 });
        changeStanding(g, f, actor.id, 4, { alone: true });
        g.narrate(`Everyone comes. There is too much to eat and one bad song, and nobody goes home early.`, 'good');
      },
    });
    api.action({
      id: 'factions.leave',
      label: 'Leave',
      category: 'Groups',
      minutes: 5,
      urgency: () => -1,
      visible: (ctx) => !!ctx.actor.isPlayer && groupsWith(ctx.game, ctx.actor.id).length > 0,
      variants: (ctx) => each(ctx, groupsWith(ctx.game, ctx.actor.id), (f) => `Leave ${called(f)}`),
      available: choose(() => true),
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [f] = picked(ctx)!;
        setRank(g, f, actor.id, null);
        if (!membersOf(g, f).length && stateOf(g, f.id).def) {
          g.emit('faction.ended', { faction: f.id });
          return g.narrate(`You were the last of them. ${f.name} is over.`, 'info');
        }
        changeStanding(g, f, actor.id, -8, { alone: true });
        g.narrate(`You tell them. You are not one of ${called(f)} any more.`, 'info');
      },
    });
    api.action({
      id: 'factions.start',
      label: 'Start something of your own',
      category: 'Groups',
      minutes: 30,
      urgency: () => -0.2,
      input: { label: 'What is it called?', placeholder: 'The Thursday Club', maxLength: 40 },
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        (ctx.place.owner === ctx.actor.id || ctx.place.tags.includes('social')) &&
        !groupsWith(ctx.game, ctx.actor.id).some((f) => stateOf(ctx.game, f.id).def),
      variants: (ctx) =>
        kindsOf(ctx.game)
          .filter((k) => k.startable)
          .map((k) => ({
            key: k.id,
            label: `Start a ${k.id === 'faith' ? 'congregation' : k.id === 'neighbours' ? 'neighbours’ group' : k.label.toLowerCase()}`,
          })),
      perform(ctx) {
        const { game: g, actor, place } = ctx;
        const kind = kindsOf(g).find((k) => k.id === ctx.variant!.key)!;
        const name = ctx.input!.trim();
        const n = Object.values((g.world.flags.factions as unknown as FactionStates | undefined) ?? {}).filter((s) => s.def).length + 1;
        const def: FactionDef = {
          id: `own.${n}.${actor.id}`,
          name,
          // "The Thursday Club" is "the Thursday Club" in the middle of a sentence.
          called: name.replace(/^The /, 'the '),
          kind: kind.id,
          about: `Started by ${actor.name} at ${place.name}.`,
          seat: place.id,
          colors: COLOURS[(n - 1) % COLOURS.length]!,
          joins: 'asked',
        };
        g.emit('faction.started', { def });
        setRank(g, def, actor.id, (kind.ranks.find((r) => r.leads) ?? kind.ranks[0]!).id);
        changeStanding(g, def, actor.id, 80, { alone: true });
        g.narrate(`${name}. You write it at the top of a clean page. So far it is one person, but that is how they all start.`, 'good');
        g.remember(actor.id, [], `Started ${def.called}.`, { kind: 'life', salience: 8 });
      },
    });

    // ---- what you see
    api.panel({
      id: 'factions.mine',
      slot: SLOTS.me,
      order: 55,
      render(game, { viewer }) {
        const matter = factionsOf(game).filter(
          (f) =>
            knowsOf(game, f, viewer) &&
            (rankOf(game, f, viewer) || standingOf(game, f, viewer) !== 0 || membersOf(game, f).some((m) => knows(game, viewer, m.id))),
        );
        if (!matter.length) return null;
        const names = (f: FactionDef, ok: (t: number) => boolean) =>
          factionsOf(game)
            .filter((o) => o.id !== f.id && knowsOf(game, o, viewer) && ok(towardOf(game, f, o)))
            .map((o) => o.name)
            .join(', ');
        const blocks = matter
          .sort((a, b) => Number(!!rankOf(game, b, viewer)) - Number(!!rankOf(game, a, viewer)) || a.name.localeCompare(b.name))
          .flatMap((f): PanelBlock[] => {
            const rank = rankOf(game, f, viewer);
            const leader = leaderOf(game, f);
            const n = standingOf(game, f, viewer);
            const next = nextRank(game, f, viewer);
            const [friends, rivals] = [names(f, (t) => t >= FRIENDS), names(f, (t) => t <= RIVALS)];
            return [
              { type: 'text', text: rank ? `${f.name} · ${rank.label}` : f.name, strong: true },
              { type: 'text', text: f.about },
              {
                type: 'rows',
                rows: [
                  {
                    label: 'To them you are',
                    value: standingWord(n),
                    ...(n >= 15 ? { tone: 'good' as const } : n <= -40 ? { tone: 'bad' as const } : {}),
                  },
                  ...(leader && leader !== viewer ? [{ label: 'Led by', value: game.displayName(viewer, leader) }] : []),
                  ...(friends ? [{ label: 'Friends', value: friends }] : []),
                  ...(rivals ? [{ label: 'Rivals', value: rivals }] : []),
                  ...(rank ? [{ label: 'In the purse', value: money(purseOf(game, f)) }] : []),
                  ...(rank && next ? [{ label: 'Next', value: nextWhen(next, n) }] : []),
                ],
              },
            ];
          });
        return { title: 'Groups', blocks };
      },
    });
    const says = (game: Game, viewer: Id, who: Id): string =>
      groupsWith(game, who)
        .filter((f) => knowsOf(game, f, viewer))
        .map((f) => `${rankOf(game, f, who)!.label}, ${called(f)}`)
        .join(' · ');
    api.panel({
      id: 'factions.person',
      slot: SLOTS.person,
      order: 12,
      render(game, { viewer, subject }) {
        const text = subject && knows(game, viewer, subject) ? says(game, viewer, subject) : '';
        return text ? { blocks: [{ type: 'text', text }] } : null;
      },
    });

    registerDialogueContextHook({
      id: 'factions',
      resolve({ game, speakerId, listenerId }) {
        if (!game.content.isLoaded('factions')) return null;
        const theirs = groupsWith(game, listenerId);
        const notes = groupsWith(game, speakerId).map((f) => {
          const n = standingOf(game, f, listenerId);
          const rival = theirs.find((o) => towardOf(game, f, o) <= RIVALS);
          const bond = rankOf(game, f, listenerId)
            ? ' So is the person you are talking to.'
            : rival
              ? ` The person you are talking to is with ${called(rival)}, your rivals.`
              : Math.abs(n) >= 15
                ? ` To them the person you are talking to is ${standingWord(n)}.`
                : '';
          return `You are ${rankOf(game, f, speakerId)!.label.toLowerCase()} in ${called(f)}: ${f.about}${bond}`;
        });
        return notes.length ? { sceneNotes: notes.slice(0, 3) } : null;
      },
    });
  },
};
