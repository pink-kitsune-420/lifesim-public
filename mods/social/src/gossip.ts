// Gossip (T-303): facts about people travel along the social graph. A fact is a short third-person record ("Alex is
// new in town"); every knowing says who it came from and how. People pass on what they know to the people they know,
// more often when they're together, close, talkative (Greta is nosy) and the news is juicy. Nobody hears anything
// without a chain of people who know each other leading to them.

import { minuteOfDay, MINUTES_PER_DAY, type ActionCtx, type Game, type Id, type Json, type ModApi, type World } from '@lifesim/engine';
import { noteBeat } from './history';
import { line, pairVars } from './lines';
import { watchingFrom } from './moments';
import { AXES, isAsleepHours, knows, noteTalk } from './index';

export interface Knowing {
  who: Id;
  /** Who told them (absent for their own knowledge). */
  from?: Id;
  /**
   * own: they were there or it's about them; told: someone told them face to face; heard: by phone or message;
   * overheard: someone told another person beside them (T-903).
   */
  how: 'own' | 'told' | 'heard' | 'overheard';
  t: number;
  /** false: they know (or found out) it isn't true. Absent means they believe it. */
  believes?: boolean;
}

export interface Fact {
  id: string;
  /** Who it is about. */
  about: Id[];
  /** One sentence, third person: "Alex is new in town." */
  text: string;
  /** personal: something about someone (they don't spread it themselves); event: something that happened. */
  kind: 'personal' | 'event';
  /** 1..5: how worth passing on it is. */
  juicy: number;
  t: number;
  known: Knowing[];
  /** false: a lie (T-304). Absent means true. */
  true?: boolean;
  /** Facts on the same topic with different truth contradict each other ("where Alex was on Tuesday at 16:00"). */
  topic?: string;
  /** Who stated it (for lies: the liar). */
  by?: Id;
  /** Told in confidence by the person it is about. */
  secret?: boolean;
  /** A secret that reached someone the subject knows. */
  out?: boolean;
}

const MAX_FACTS = 300;
/** Older news stops travelling. */
const FRESH = 14 * MINUTES_PER_DAY;
const TOGETHER = 0.25;
const APART = 0.03;
const TALK: Record<string, number> = { nosy: 3, outgoing: 1.5, friendly: 1.2, grumpy: 0.6, shy: 0.4 };

const listOf = (world: World): Fact[] => (world.flags.facts as unknown as Fact[] | undefined) ?? [];
const store = (world: World, facts: Fact[]) => {
  world.flags.facts = facts as unknown as Json;
};

export const allFacts = (game: Game): Fact[] => listOf(game.world);
export const knowersOf = (game: Game, id: string): Id[] =>
  allFacts(game)
    .find((f) => f.id === id)
    ?.known.map((k) => k.who) ?? [];
export const factsKnownBy = (game: Game, who: Id): Fact[] => allFacts(game).filter((f) => f.known.some((k) => k.who === who));

/** Add a fact that `knowers` know first-hand (no-op if it is already on record). */
export function addFact(game: Game, fact: Omit<Fact, 't' | 'known'>, knowers: Id[], disbelievers: Id[] = []): Fact {
  const existing = allFacts(game).find((f) => f.id === fact.id);
  if (existing) return existing;
  const t = game.world.time;
  const full: Fact = {
    ...fact,
    t,
    known: knowers.map((who) => ({ who, how: 'own' as const, t, ...(disbelievers.includes(who) ? { believes: false } : {}) })),
  };
  game.emit('fact.add', { fact: full as unknown as Json });
  return full;
}

/** Does `who` know the truth on this topic already? */
const knowsTruth = (game: Game, who: Id, topic: string) =>
  allFacts(game).some((f) => f.topic === topic && f.true !== false && f.known.some((k) => k.who === who));

/**
 * `who` learns a fact from `from`; they remember who told them. A lie isn't believed by someone who already knows
 * the truth, or who distrusts the liar; a true fact exposes any lie on the same topic they believed. Returns whether
 * they believe it.
 */
export function learnFact(game: Game, f: Fact, who: Id, from: Id, how: 'told' | 'heard' | 'overheard'): boolean {
  if (f.known.some((k) => k.who === who)) return f.known.find((k) => k.who === who)!.believes !== false;
  const doubted =
    f.true === false && ((f.topic !== undefined && knowsTruth(game, who, f.topic)) || (!!f.by && game.axis(who, f.by, AXES.trust) < -20));
  game.emit('fact.learn', { id: f.id, who, from, how, ...(doubted ? { believes: false } : {}) });
  const teller = game.char(from);
  const name = game.rel(who, from).flags.knowsName ? teller.name : teller.descriptor;
  game.remember(
    who,
    f.about.filter((x) => x !== who),
    how === 'overheard' ? `Overheard ${name}: ${f.text}` : `${name.charAt(0).toUpperCase()}${name.slice(1)} told me: ${f.text}`,
    {
      kind: 'heard',
      salience: Math.min(6, 1 + f.juicy),
    },
  );
  if (f.true !== false && f.topic) {
    for (const lie of allFacts(game)) {
      const k = lie.known.find((x) => x.who === who);
      if (lie.true === false && lie.topic === f.topic && k && k.believes !== false) expose(game, who, lie, f, from);
    }
  }
  // Hearing it from the person it's about is being confided in, not a leak.
  if (f.secret && !f.out && !f.about.includes(from))
    secretOut(
      game,
      allFacts(game).find((x) => x.id === f.id)!,
      who,
    );
  return !doubted;
}

/** `who` finds out a lie: they stop believing it, trust the liar less, remember it, and it's news. */
function expose(game: Game, who: Id, lie: Fact, truth: Fact, from: Id): void {
  game.emit('fact.disbelieve', { id: lie.id, who });
  if (!lie.by || lie.by === who) return;
  const liar = game.char(lie.by);
  const me = game.char(who);
  game.relate(who, liar.id, { [AXES.trust]: -15, [AXES.tension]: 10, [AXES.affection]: -5 });
  const teller = game.rel(who, from).flags.knowsName ? game.char(from).name : 'Someone';
  game.remember(who, [liar.id], `${liar.name} lied to me. ${game.vars(liar.id).They} said: "${lie.text}" ${teller} told me: ${truth.text}`, {
    kind: 'lie',
    salience: 7,
  });
  noteBeat(game, liar.id, who, 'lie', { by: liar.id });
  addFact(game, { id: `lied:${lie.id}:${who}`, about: [liar.id, who], text: `${liar.name} lied to ${me.name}.`, kind: 'event', juicy: 4 }, [who]);
}

/** A secret reached someone the subject knows: it's out, and they know who they told. */
function secretOut(game: Game, f: Fact, who: Id): void {
  const subject = f.about[0];
  if (!subject || who === subject || !game.rel(subject, who).flags.knowsName) return;
  game.emit('fact.out', { id: f.id });
  const confidants = f.known.filter((k) => k.from === subject && k.how === 'told').map((k) => k.who);
  for (const c of confidants) {
    game.relate(subject, c, { [AXES.trust]: -15, [AXES.tension]: 8 });
    game.remember(subject, [c], `My secret got out: ${f.text} I only told ${game.char(c).name}.`, { kind: 'betrayal', salience: 7 });
  }
}

/** The player overhears `teller` passing `f` on to `listener`, and now knows it too. */
function overhear(game: Game, f: Fact, teller: Id, listener: Id): void {
  const fact = f.text.replace(/\.$/, '');
  game.narrate(line(game, 'gossip.overheard', { ...pairVars(game, teller, listener), fact }, f.id), 'scene', game.player.location, {
    tag: 'overheard',
    who: [teller, listener],
  });
  learnFact(game, f, game.world.playerId, teller, 'overheard');
}

/** How readily someone passes things on. */
function talkativeness(game: Game, id: Id): number {
  return game.char(id).traits.reduce((p, t) => p * (TALK[t] ?? 1), 1);
}

/** What the combat module tells of a fight, when it is loaded. */
interface Fought {
  who: Id;
  foe: Id;
  by: 'you' | 'them';
  winner: 'you' | 'them' | null;
  how: 'parted' | 'beaten' | 'killed' | 'broke off';
  seenBy: Id[];
  place: Id;
}

/** A fight is news. Those who were there know it first-hand, and it travels like anything else. */
function fightNews(game: Game, d: Fought): void {
  const [A, B] = [game.char(d.who).name, game.char(d.foe).name];
  const at = game.world.places[d.place]?.name ?? 'the street';
  const text =
    d.how === 'killed'
      ? `${A} killed ${B} at ${at}.`
      : d.how === 'beaten'
        ? d.winner === 'you'
          ? `${A} beat ${B} in a fight at ${at}.`
          : `${B} beat ${A} in a fight at ${at}.`
        : `${A} and ${B} had to be pulled apart at ${at}.`;
  const knowers = [...new Set([d.who, ...(d.how === 'killed' ? [] : [d.foe]), ...d.seenBy])];
  const id = `fought:${d.who}|${d.foe}:${game.world.time}`;
  addFact(game, { id, about: [d.who, d.foe], text, kind: 'event', juicy: d.how === 'killed' ? 5 : 4 }, knowers);
}

export function registerGossip(api: ModApi): void {
  api.on('combat.fought', (ev, game) => fightNews(game, ev.data as Fought));
  api.event<{ fact: Fact }>({
    id: 'fact.add',
    reduce(world, d) {
      const list = [...listOf(world), structuredClone(d.fact)];
      store(world, list.slice(Math.max(0, list.length - MAX_FACTS)));
    },
  });
  api.event<{ id: string; who: Id; from: Id; how: 'told' | 'heard' | 'overheard'; believes?: boolean }>({
    id: 'fact.learn',
    reduce(world, d) {
      const k: Knowing = { who: d.who, from: d.from, how: d.how, t: world.time, ...(d.believes === false ? { believes: false } : {}) };
      store(
        world,
        listOf(world).map((f) => (f.id === d.id ? { ...f, known: [...f.known, k] } : f)),
      );
    },
  });
  api.event<{ id: string; who: Id }>({
    id: 'fact.disbelieve',
    reduce(world, d) {
      store(
        world,
        listOf(world).map((f) => (f.id === d.id ? { ...f, known: f.known.map((k) => (k.who === d.who ? { ...k, believes: false } : k)) } : f)),
      );
    },
  });
  api.event<{ id: string }>({
    id: 'fact.out',
    reduce(world, d) {
      store(
        world,
        listOf(world).map((f) => (f.id === d.id ? { ...f, out: true } : f)),
      );
    },
  });

  // Once an hour, people pass on fresh news to the people they know.
  api.system({
    id: 'social.gossip',
    every: 60,
    run(game) {
      const tl = game.world.flags.townLife as { activeGathering?: { kind: string; attendees: Id[] } } | undefined;
      if (tl?.activeGathering?.attendees?.length) {
        propagateGatheringRumors(game, tl.activeGathering);
      }
      const w = game.world;
      const t = w.time;
      const hour = minuteOfDay(t) / 60;
      const awake = !isAsleepHours(t);
      // Where each player is with their eyes open; one who has overheard something this hour is off the list.
      const watching = new Map(game.players().map((id) => [id, watchingFrom(game, id)]));
      for (const f of allFacts(game)) {
        if (t - f.t > FRESH) continue;
        const knowers = new Set(f.known.map((k) => k.who));
        for (const k of [...f.known]) {
          const teller = w.characters[k.who];
          if (!teller || teller.isPlayer || teller.activity || k.believes === false) continue;
          // People don't spread personal things about themselves.
          if (f.kind === 'personal' && k.how === 'own' && f.about.includes(teller.id)) continue;
          for (const [other, rel] of Object.entries(w.relations[teller.id] ?? {})) {
            const listener = w.characters[other];
            if (!listener || listener.isPlayer || knowers.has(other) || !rel.flags.knowsName) continue;
            // Face to face, somewhere people actually meet: a district's homes are one hidden place standing for many
            // separate homes, so being "there" together isn't a chat.
            const together = listener.location === teller.location && awake && !w.places[teller.location]?.hidden;
            const close = (rel.axes[AXES.affection] ?? 0) >= 20 && hour >= 9 && hour < 21;
            if (!together && !close) continue;
            const closeness = Math.max(0.2, Math.min(1.5, ((rel.axes[AXES.familiarity] ?? 0) + (rel.axes[AXES.affection] ?? 0)) / 100));
            const p = (together ? TOGETHER : APART) * talkativeness(game, teller.id) * closeness * (f.juicy / 3) * (f.secret ? 0.5 : 1);
            if (game.rng.next() >= p) continue;
            learnFact(game, f, other, teller.id, together ? 'told' : 'heard');
            knowers.add(other);
            // The player is right there (T-903): they overhear it, once an hour at most.
            if (together)
              for (const [me, at] of watching) {
                if (teller.location !== at || knowers.has(me)) continue;
                game.as(me, () => overhear(game, f, teller.id, other));
                knowers.add(me);
                watching.delete(me);
              }
          }
        }
      }
    },
  });

  // The player tells someone something: about themselves, or passing on what they know about others.
  api.action({
    id: 'social.share',
    label: 'Tell',
    category: 'Social',
    target: 'character',
    visible: (ctx) =>
      !!ctx.target && !ctx.target.isPlayer && !ctx.target.activity && ctx.actor.isPlayer === true && knows(ctx.game, ctx.actor.id, ctx.target.id),
    variants(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!.id;
      const name = g.displayName(a, t);
      const out = [];
      if (!factsKnownBy(g, t).some((f) => f.id === selfId(a))) out.push({ key: 'new-in-town', label: `Tell ${name} you're new in town` });
      for (const f of factsKnownBy(g, a)) {
        if (f.about.includes(t) || f.about.includes(a) || f.known.some((k) => k.who === t)) continue;
        out.push({ key: `pass:${f.id}`, label: `Tell ${name}: ${f.text}`, data: { fact: f.id } });
      }
      return out.slice(0, 6);
    },
    minutes: 5,
    perform(ctx) {
      // Face to face: it's a talk (B-003).
      noteTalk(ctx.game, ctx.target!.id, ctx.actor.id);
      const g = ctx.game;
      const a = ctx.actor.id;
      const t = ctx.target!.id;
      let f: Fact | undefined;
      if (ctx.variant!.key === 'new-in-town') {
        f = addFact(g, { id: selfId(a), about: [a], text: `${ctx.actor.name} is new in town.`, kind: 'personal', juicy: 2 }, [a]);
      } else f = allFacts(g).find((x) => x.id === (ctx.variant!.data as { fact: string }).fact);
      if (!f) return;
      learnFact(g, f, t, a, 'told');
      g.relate(t, a, { [AXES.familiarity]: 2 });
      g.narrate(g.text('social.share', { ...g.vars(t), name: g.displayName(a, t) }), 'scene');
    },
  });
  api.text('gossip.overheard', [
    'You can’t help overhearing {a} tell {b}: “{fact}.”',
    '{A} leans in to {b}, not quite quietly enough: “{fact}.”',
    'Over the noise you catch {a} saying to {b}: “{fact}.” {B} looks suitably amazed.',
    '{A} is telling {b} the news, and so, by accident, you: “{fact}.”',
    '“Did you hear?” {a} asks {b}. “{fact}.”',
  ]);
  api.text('social.share', [
    '{Name} listens, interested.',
    '"Huh. Good to know," {name} says.',
    '{Name} nods, filing that away.',
    '{Name} raises an eyebrow. "Really?"',
    '"I didn\'t know that," {name} says.',
  ]);
}

const selfId = (who: Id) => `self:new-in-town:${who}`;

/** A fact the speaker of `ctx` now knows about someone, from what they were told (ask-life). */
export function learnedFrom(ctx: ActionCtx, about: Id, text: string, juicy = 3): void {
  const g = ctx.game;
  const f = addFact(g, { id: `personal:${about}:${text}`, about: [about], text, kind: 'personal', juicy }, [about]);
  learnFact(g, f, ctx.actor.id, about, 'told');
}

/** Deterministic gathering-driven rumor propagation (zero `game.rng` mutations). */
export function propagateGatheringRumors(game: Game, gathering: { kind: string; attendees: readonly Id[] }): number {
  const attendees = gathering.attendees.filter((id) => !!game.world.characters[id] && !game.world.characters[id]!.isPlayer);
  if (attendees.length < 2) return 0;
  let spread = 0;
  const t = game.world.time;
  const fresh = allFacts(game)
    .filter((f) => t - f.t <= FRESH && f.juicy >= 3)
    .slice(-12);
  for (const f of fresh) {
    const known = new Set(f.known.map((k) => k.who));
    const teller = attendees.find((id) => known.has(id) && !(f.kind === 'personal' && f.about.includes(id)));
    if (!teller) continue;
    for (const listener of attendees) {
      if (listener === teller || known.has(listener)) continue;
      learnFact(game, f, listener, teller, 'told');
      known.add(listener);
      spread++;
    }
  }
  return spread;
}
