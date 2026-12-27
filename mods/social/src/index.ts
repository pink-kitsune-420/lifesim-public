import { chatTopics, impression, pickTopic, routineSpot, type LineContextDef } from '@lifesim/mod-core-life';
import { registerBeliefs } from './beliefs';
import { digest, registerDigest } from './digest';
import { registerDrift } from './drift';
import { registerMoments } from './moments';
import { registerAgendas } from './agendas';
import { registerReachOut } from './reachout';
import { registerStages, stageOf } from './stages';
import { registerTopics } from './topics';
import { registerWantScenes } from './wantscene';
import { registerLifeScenes } from './lifescenes';
import { registerFeed } from './feed';
import { contactOf, phoneText } from '@lifesim/mod-phone';
import { addFact, learnedFrom, learnFact, propagateGatheringRumors, registerGossip } from './gossip';
import { noteBeat, registerHistory } from './history';
import {
  addHouseholdMember,
  CEREMONY_THEMES,
  designateAdultHeir,
  householdForHome,
  performCeremony,
  playerHouseholdOf,
  proposeEngagement,
  scheduleCeremony,
  stepHouseholds,
  succeedToHeir,
  type HouseholdsWorldState,
} from './households';
import { registerPromises } from './promises';

export * from './households';
export { propagateGatheringRumors };
import {
  fmtDuration,
  hm,
  inWindow,
  minuteOfDay,
  SLOTS,
  type ActionCtx,
  type Character,
  type Game,
  type Id,
  type ModDefinition,
  type TraitDef,
} from '@lifesim/engine';

// Relationships are directed: relations[a][b] is how a sees b. The player's own feelings are the
// player's business, so NPC reactions read the NPC's side (npc -> player).
/** The word for `v`: the first band whose upper bound it is under. */
function band(v: number, ...bands: [under: number, word: string][]): string {
  return (bands.find(([u]) => v < u) ?? bands.at(-1)!)[1];
}

/**
 * Someone's, in a label (B-006): "Mara Kovač's" once you know their name; before that "her" / "his" / "their" (a
 * description with an apostrophe reads "a barista with paint on her fingers's look").
 */
export function whose(game: Game, viewer: Id, who: Id): string {
  const name = game.displayName(viewer, who);
  return name === game.char(who).name ? `${name}'s` : game.vars(who).their;
}

export const AXES = {
  affection: 'rel.affection',
  trust: 'rel.trust',
  familiarity: 'rel.familiarity',
  attraction: 'rel.attraction',
  tension: 'rel.tension',
} as const;

export type Outcome = 'great' | 'good' | 'meh' | 'bad';

export function knows(game: Game, a: Id, b: Id): boolean {
  return !!game.rel(a, b).flags.knowsName;
}

/** How `id` seems to feel about `viewer`, in words. Reads their side of the relationship. */
export function feeling(game: Game, viewer: Id, id: Id): string {
  if (!knows(game, viewer, id)) return 'You haven’t met.';
  const aff = game.axis(id, viewer, AXES.affection);
  const fam = game.axis(id, viewer, AXES.familiarity);
  const ten = game.axis(id, viewer, AXES.tension);
  const knowsYou = fam < 10 ? 'Barely knows you' : fam < 30 ? 'An acquaintance' : fam < 60 ? 'Knows you fairly well' : 'Knows you well';
  const warmth = ten >= 30 ? 'things are tense' : aff >= 40 ? 'fond of you' : aff >= 15 ? 'likes you' : aff > -10 ? 'neutral' : 'cool toward you';
  return `${knowsYou}; ${warmth}.`;
}

export function isBusy(c: Character, t: number): boolean {
  return !!routineSpot(c, t)?.busy && routineSpot(c, t)?.at === c.location;
}

export function isAsleepHours(t: number): boolean {
  return inWindow(minuteOfDay(t), hm(23, 30), hm(7));
}

/** Chance (0.05..0.95) that `npc` takes `actor`'s approach well right now. */
export function receptiveness(game: Game, npc: Character, actor: Character): number {
  const ax = (a: string) => game.axis(npc.id, actor.id, a);
  let p = 0.55;
  p += ax(AXES.affection) / 250;
  p += ax(AXES.familiarity) / 500;
  p -= ax(AXES.tension) / 180;
  p += game.stat(actor.id, 'skill.charisma') / 400;
  p += (game.derived(actor.id, 'mood') - 50) / 500;
  if (npc.traits.includes('friendly') || npc.traits.includes('outgoing')) p += 0.12;
  if (npc.traits.includes('grumpy')) p -= 0.15;
  if (npc.traits.includes('shy')) p -= 0.06;
  p += impression(game, actor.id, 'social');
  if (game.hasCondition(actor.id, 'tipsy')) p += 0.05;
  if (isBusy(npc, game.world.time)) p -= 0.08;
  const streak = chatStreak(game, npc.id, actor.id);
  if (streak >= 3) p -= 0.15 * (streak - 2);
  return Math.max(0.05, Math.min(0.95, p));
}

export function rollOutcome(game: Game, p: number): Outcome {
  const r = game.rng.next();
  if (r < p * 0.45) return 'great';
  if (r < p) return 'good';
  if (r < p + (1 - p) * 0.6) return 'meh';
  return 'bad';
}

/** Conversations with this person in the current stretch (gaps under 3 hours). */
function chatStreak(game: Game, npc: Id, actor: Id): number {
  const s = game.rel(npc, actor).flags.streak as { t: number; n: number } | undefined;
  return s && game.world.time - s.t < 180 ? s.n : 0;
}

/** Record a conversation for streaks and "last talked". */
export function noteTalk(game: Game, npc: Id, actor: Id): void {
  noteBeat(game, npc, actor, 'talk');
  game.setRelFlag(npc, actor, 'streak', { t: game.world.time, n: chatStreak(game, npc, actor) + 1 });
  game.setRelFlag(npc, actor, 'lastTalk', game.world.time);
  game.setRelFlag(actor, npc, 'lastTalk', game.world.time);
}

/** Change both sides of a relationship by the same amounts. */
export function both(game: Game, a: Id, b: Id, deltas: Record<string, number>): void {
  game.relate(a, b, deltas);
  game.relate(b, a, deltas);
}

function vars(ctx: ActionCtx, extra: Record<string, string> = {}): Record<string, string> {
  return { ...ctx.game.vars(ctx.target!.id), place: ctx.place.name, ...extra };
}

/** They suggested it themselves (an offer in a conversation): much more likely to go well. */
const INVITED = 0.35;

const npcTarget = (ctx: ActionCtx) => !!ctx.target && !ctx.target.isPlayer && !ctx.target.activity;

export * from './promises';
export * from './history';
export * from './gossip';
export * from './digest';
export * from './drift';
export * from './agendas';
export * from './reachout';
export * from './stages';
export * from './topics';
export * from './wantscene';
export * from './lifescenes';
export * from './feed';
export * from './moments';
export * from './lines';

/** Trust needed before someone tells you a secret. */
const CONFIDE_TRUST = 40;

/** Once their ordinary facts are told, someone who trusts you enough may tell you a secret. */
function confide(ctx: ActionCtx): boolean {
  const g = ctx.game;
  const a = ctx.actor.id;
  const t = ctx.target!;
  const secrets = (t.flags.secrets as string[] | undefined) ?? [];
  const told = (g.rel(a, t.id).flags.confided as number | undefined) ?? 0;
  if (told >= secrets.length || g.axis(t.id, a, AXES.trust) < CONFIDE_TRUST) return false;
  const secret = secrets[told]!;
  g.setRelFlag(a, t.id, 'confided', told + 1);
  const f = addFact(g, { id: `secret:${t.id}:${told}`, about: [t.id], text: `${t.name}: ${secret}.`, kind: 'personal', juicy: 4, secret: true }, [
    t.id,
  ]);
  learnFact(g, f, a, t.id, 'told');
  g.remember(t.id, [a], `Told ${ctx.actor.name} a secret: ${secret}.`, { kind: 'confided', salience: 5 });
  g.narrate(g.text('social.ask-life.secret', vars(ctx, { fact: secret })), 'good');
  return true;
}

export const social: ModDefinition = {
  id: 'social',
  name: 'Social',
  version: '0.2.1',
  description:
    'Directed relationships (affection, trust, familiarity, attraction, tension), introductions, small talk, getting to know people, phone numbers, promises.',
  requires: { 'core-life': '^0.3.0', story: '^0.1.0' },
  optional: { phone: '^0.1.0' },
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('invites', 'trends', 'lifeScenes');
    registerHistory(api);
    registerDigest(api);
    // One line under a known person's name in the scene, and their card in the People tab.
    api.panel({
      id: 'social.feeling',
      slot: SLOTS.personLine,
      order: 10,
      render: (game, ctx) =>
        ctx.subject && knows(game, ctx.viewer, ctx.subject) ? { blocks: [{ type: 'text', text: feeling(game, ctx.viewer, ctx.subject) }] } : null,
    });
    api.panel({
      id: 'social.card',
      slot: SLOTS.person,
      order: 10,
      render(game, ctx) {
        const id = ctx.subject;
        if (!id || !knows(game, ctx.viewer, id)) return null;
        // How things stand (T-305): built from the records, no model.
        const line = digest(game, ctx.viewer, id, 'player').join(' ');
        const facts = game
          .memoriesOf(ctx.viewer, id)
          .filter((m) => m.kind === 'learned')
          .map((m) => m.text.replace(/^[^:]+:\s*/, ''))
          .map((f) => ({ text: f.charAt(0).toUpperCase() + f.slice(1) }));
        return { blocks: [{ type: 'text', text: line }, ...(facts.length ? [{ type: 'list' as const, items: facts }] : [])] };
      },
    });

    api.stat({
      id: AXES.affection,
      label: 'Affection',
      kind: 'relation',
      min: -100,
      max: 100,
      initial: 0,
      format: 'signed',
      describe: (v) => band(v, [-50, 'hostile'], [-15, 'cold'], [15, 'neutral'], [45, 'warm'], [75, 'fond'], [101, 'devoted']),
    });
    api.stat({
      id: AXES.trust,
      label: 'Trust',
      kind: 'relation',
      min: -100,
      max: 100,
      initial: 0,
      format: 'signed',
      describe: (v) => band(v, [-40, 'distrustful'], [-10, 'wary'], [15, 'unsure'], [45, 'trusting'], [101, 'complete trust']),
    });
    api.stat({
      id: AXES.familiarity,
      label: 'Familiarity',
      kind: 'relation',
      min: 0,
      max: 100,
      initial: 0,
      format: 'number',
      describe: (v) => band(v, [10, 'barely'], [30, 'a little'], [60, 'well'], [101, 'very well']),
    });
    api.stat({
      id: AXES.attraction,
      label: 'Attraction',
      kind: 'relation',
      min: 0,
      max: 100,
      initial: 0,
      format: 'number',
      describe: (v) => band(v, [10, 'none'], [35, 'a spark'], [70, 'drawn'], [101, 'smitten']),
      hidden: true,
      romantic: true,
    });
    api.stat({
      id: AXES.tension,
      label: 'Tension',
      kind: 'relation',
      min: 0,
      max: 100,
      initial: 0,
      format: 'number',
      negative: true,
      describe: (v) => band(v, [10, 'none'], [30, 'a little'], [60, 'some'], [101, 'a lot']),
    });
    api.stat({
      id: 'skill.charisma',
      label: 'Charisma',
      kind: 'skill',
      skill: { category: 'Social', scale: 'specialist' },
      min: 0,
      max: 100,
      initial: 0,
      format: 'level',
    });

    // Personality. The modifiers (T-702) scale gains and losses through addStats and the player's need tick.
    const TRAITS: TraitDef[] = [
      {
        id: 'friendly',
        label: 'Friendly',
        description: 'Warm with almost everyone.',
        opposes: ['grumpy'],
        gains: { 'skill.charisma': 1.15 },
        impressions: { social: 0.06, general: 0.02 },
        unlocks: ['Break the ice'],
      },
      {
        id: 'outgoing',
        label: 'Outgoing',
        description: 'Loves company and noise.',
        opposes: ['shy'],
        gains: { 'skill.charisma': 1.2 },
        drains: { 'need.social': 1.3 },
        impressions: { social: 0.05 },
      },
      {
        id: 'shy',
        label: 'Shy',
        description: 'Takes a while to open up.',
        opposes: ['outgoing', 'flirty'],
        gains: { 'skill.charisma': 0.85 },
        drains: { 'need.social': 0.75 },
        impressions: { social: -0.03 },
      },
      {
        id: 'grumpy',
        label: 'Grumpy',
        description: 'Not a morning person. Or an afternoon one.',
        opposes: ['friendly'],
        drains: { 'need.fun': 1.15 },
        impressions: { social: -0.05 },
      },
      {
        id: 'flirty',
        label: 'Flirty',
        description: 'Compliments come easily, both ways.',
        opposes: ['shy'],
        impressions: { date: 0.08, social: 0.03 },
        unlocks: ['Break the ice'],
      },
      {
        id: 'ambitious',
        label: 'Ambitious',
        description: 'Always thinking about the next step.',
        gains: { 'skill.service': 1.2, 'skill.computing': 1.2 },
        drains: { 'need.fun': 1.1 },
        impressions: { interview: 0.06 },
        unlocks: ['Deep study session'],
      },
      { id: 'nosy', label: 'Nosy', description: 'Knows everyone’s business, and shares it.', gains: { 'need.social': 1.1 } },
      {
        id: 'bookish',
        label: 'Bookish',
        description: 'Happiest with a book.',
        opposes: ['sporty'],
        gains: { 'skill.computing': 1.25, 'skill.cooking': 1.1 },
        unlocks: ['Deep study session'],
      },
      {
        id: 'sporty',
        label: 'Sporty',
        description: 'Can’t sit still for long.',
        opposes: ['bookish'],
        gains: { 'skill.fitness': 1.3 },
        drains: { 'need.fun': 1.15 },
        unlocks: ['Go for a brisk jog'],
      },
      {
        id: 'creative',
        label: 'Creative',
        description: 'Draws, writes or plays something.',
        drains: { 'need.fun': 0.8 },
        gains: { 'attribute.creativity': 1.2 },
        unlocks: ['Sketch the scene'],
      },
    ];
    for (const t of TRAITS) api.trait(t);

    // ---- daily drift: tension fades, neglected acquaintances fade ----
    api.system({
      id: 'social.drift',
      every: 1440,
      offset: hm(4),
      run(game) {
        const now = game.world.time;
        for (const [from, row] of Object.entries(game.world.relations)) {
          for (const [to, rel] of Object.entries(row)) {
            const deltas: Record<string, number> = {};
            if ((rel.axes[AXES.tension] ?? 0) > 0) deltas[AXES.tension] = -4;
            const last = rel.flags.lastTalk as number | undefined;
            if (last !== undefined && now - last > 10 * 1440) {
              if ((rel.axes[AXES.familiarity] ?? 0) > 5) deltas[AXES.familiarity] = -1;
              const aff = rel.axes[AXES.affection] ?? 0;
              if (Math.abs(aff) > 2) deltas[AXES.affection] = aff > 0 ? -1 : 1;
            }
            game.relate(from, to, deltas);
          }
        }
      },
    });

    // ---- introduce yourself ----
    api.action({
      id: 'social.introduce',
      benefits: () => ({ 'need.social': 4 }),
      label: (ctx) => `Introduce yourself to ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)}`,
      category: 'Social',
      priority: 20,
      target: 'character',
      visible: (ctx) => npcTarget(ctx) && !knows(ctx.game, ctx.actor.id, ctx.target!.id),
      minutes: 5,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = ctx.target!;
        const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor));
        g.setRelFlag(a, t.id, 'knowsName', true);
        g.setRelFlag(t.id, a, 'knowsName', true);
        noteBeat(g, a, t.id, 'met', { place: ctx.place.id });
        both(g, a, t.id, { [AXES.familiarity]: 4 });
        g.relate(t.id, a, { [AXES.affection]: { great: 4, good: 2, meh: 0, bad: -2 }[outcome] });
        g.addStats(a, { 'need.social': 4, 'skill.charisma': 0.4, 'attribute.presence': 0.15 });
        noteTalk(g, t.id, a);
        g.narrate(g.text(`social.introduce.${outcome}`, vars(ctx, { real: t.name })), outcome === 'bad' ? 'warn' : 'scene');
        const spot = routineSpot(t, g.world.time);
        g.remember(a, [t.id], `Met ${t.name}${spot?.doing ? ` (${spot.doing})` : ''} at ${ctx.place.name}.`, { kind: 'met', salience: 3 });
        g.remember(t.id, [a], `Met ${ctx.actor.name} at ${ctx.place.name}.`, { kind: 'met', salience: 2 });
      },
    });

    // ---- signature trait action: break the ice (friendly / flirty) ----
    api.action({
      id: 'social.break-ice',
      benefits: () => ({ 'need.social': 10, 'need.fun': 6 }),
      label: (ctx) => `Break the ice with ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)}`,
      note: 'Friendly / Flirty trait',
      description: 'Open with an easy remark that puts the other person immediately at ease.',
      category: 'Social',
      priority: 19,
      target: 'character',
      visible: (ctx) =>
        npcTarget(ctx) &&
        !!ctx.actor.isPlayer &&
        (ctx.actor.traits.includes('friendly') || ctx.actor.traits.includes('flirty')) &&
        ctx.game.axis(ctx.actor.id, ctx.target!.id, AXES.familiarity) < 35,
      minutes: 10,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = ctx.target!;
        const outcome = rollOutcome(g, Math.min(0.95, receptiveness(g, t, ctx.actor) + 0.14));
        if (!knows(g, a, t.id)) {
          g.setRelFlag(a, t.id, 'knowsName', true);
          g.setRelFlag(t.id, a, 'knowsName', true);
          noteBeat(g, a, t.id, 'met', { place: ctx.place.id });
        }
        both(g, a, t.id, { [AXES.familiarity]: outcome === 'great' ? 7 : 5 });
        g.relate(t.id, a, { [AXES.affection]: { great: 6, good: 4, meh: 1, bad: -1 }[outcome] });
        g.addStats(a, { 'need.social': 10, 'need.fun': 6, 'skill.charisma': 0.8, 'attribute.presence': 0.3 });
        noteTalk(g, t.id, a);
        g.narrate(
          outcome === 'bad'
            ? `You try a warm opener on ${t.name}, though they seem too caught up in their own head right now.`
            : `An effortless remark breaks the tension—${t.name} relaxes and laughs along with you.`,
          outcome === 'bad' ? 'warn' : 'good',
        );
      },
    });
    api.text('social.introduce.great', [
      '"{real}," {they} say{s} with a real smile. "Nice to meet you. New around here?"',
      '"Oh, hi! I\'m {real}." {They} shake{s} your hand like {they} mean{s} it.',
      '"I\'m {real}. And you are? Lovely, lovely." {They} seem{s} genuinely glad.',
      '{They} beam{s}. "{real}. I was wondering who you were!"',
      '"{real}. Finally, someone new to talk to."',
    ]);
    api.text('social.introduce.good', [
      '"{real}. Nice to meet you."',
      '{They} tell{s} you {their} name is {real}.',
      '"I\'m {real}. Hi." A friendly nod.',
      '"Hi, {real}." {They} shake{s} your hand.',
      '"Oh, hello. {real}."',
    ]);
    api.text('social.introduce.meh', [
      '"{real}," {they} say{s}, distracted.',
      '"...{real}." A polite nod, nothing more.',
      '{They} say{s} {their} name, {real}, and look{s} back at what {they} {was} doing.',
      '"{real}." That\'s all.',
      '"Hi. {real}." A quick smile, gone again.',
    ]);
    api.text('social.introduce.bad', [
      '"{real}." {They} look{s} at you like you\'re selling something.',
      '{They} give{s} you {their} name, {real}, and turn{s} away.',
      '"{real}. Why?"',
      '"It\'s {real}." Arms folded.',
      '{They} sigh{s}. "{real}. Is that all?"',
    ]);

    // ---- small talk ----
    api.action({
      id: 'social.chat',
      benefits: () => ({ 'need.social': 5 }),
      label: (ctx) => `Make small talk with ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)}`,
      category: 'Social',
      priority: 30,
      target: 'character',
      visible: npcTarget,
      available: (ctx) =>
        isBusy(ctx.target!, ctx.world.time) && chatStreak(ctx.game, ctx.target!.id, ctx.actor.id) >= 2
          ? `${ctx.game.vars(ctx.target!.id).They} ${ctx.game.vars(ctx.target!.id).is} working.`
          : true,
      minutes: (ctx) => (isBusy(ctx.target!, ctx.world.time) ? 5 : 15),
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = ctx.target!;
        const streak = chatStreak(g, t.id, a);
        const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor));
        const fam = g.axis(t.id, a, AXES.familiarity);
        const famGain = { great: 5, good: 4, meh: 2, bad: 1 }[outcome] * (fam > 50 ? 0.5 : 1);
        both(g, a, t.id, { [AXES.familiarity]: famGain });
        g.relate(t.id, a, { [AXES.affection]: { great: 5, good: 3, meh: 0, bad: -3 }[outcome], [AXES.tension]: outcome === 'bad' ? 4 : 0 });
        g.addStats(a, {
          'need.social': { great: 12, good: 9, meh: 5, bad: 1 }[outcome],
          'need.fun': outcome === 'great' ? 3 : 0,
          'skill.charisma': 0.6,
        });
        noteTalk(g, t.id, a);
        // Something real (T-1003): news they know, what they want, the weather, your job. One draw, as before.
        const topic = pickTopic(chatTopics(g, t.id, a), g.rng.next()) ?? { text: 'the weather' };
        const v = vars(ctx, { topic: topic.text });
        let line = g.text(`social.chat.${outcome}`, v);
        if (streak >= 2) line += ' ' + g.text('social.chat.tired', v);
        g.narrate(line, outcome === 'bad' ? 'warn' : 'scene');
        topic.used?.(g);
        if (outcome === 'great')
          g.remember(t.id, [a], `Had a nice chat with ${ctx.actor.name} about ${v.topic} at ${ctx.place.name}.`, { kind: 'chat', salience: 2 });
        if (outcome === 'bad') g.remember(t.id, [a], `${ctx.actor.name} wouldn't stop talking at ${ctx.place.name}.`, { kind: 'chat', salience: 2 });
      },
    });
    api.text('social.chat.great', [
      'You and {name} get talking about {topic}, and somehow twenty minutes feel like five.',
      '{Name} laughs at something you say about {topic}, properly laughs.',
      'Talk drifts from {topic} to everything else. {Name} seems to enjoy it as much as you do.',
      "You start on {topic} and end up comparing life stories. {Name} doesn't seem to want it to end either.",
      '{Name} has a story about {topic} that has you both in stitches.',
    ]);
    api.text('social.chat.good', [
      'You chat with {name} about {topic}. Easy, pleasant.',
      '{Name} has opinions about {topic}. You trade a few.',
      '{Name} perks up at {topic}. A nice few minutes.',
      'A pleasant back and forth about {topic}.',
      'You and {name} agree about {topic}, mostly, and disagree about the rest, cheerfully.',
    ]);
    api.text('social.chat.meh', [
      'You try {topic}. {Name} answers, but the conversation never quite starts.',
      'A few words about {topic}. {Name} is polite about it.',
      '{Name} gives short answers about {topic}.',
      'You bring up {topic}. {Name} seems elsewhere.',
      "You talk about {topic}. It's fine. Just fine.",
    ]);
    api.text('social.chat.bad', [
      "{Name} clearly isn't in the mood. The talk about {topic} dies awkwardly.",
      'You say something about {topic}. {Name} gives you a look and changes the subject.',
      'Bringing up {topic} turns out to be a mistake. {Name} goes quiet.',
      '{Name} answers about {topic} in one word, then another.',
      '{Name} sighs at {topic} as if you had asked for money.',
    ]);
    api.text('social.chat.tired', [
      '{They} seem{s} ready to get back to what {they} {was} doing.',
      "You get the feeling you've talked enough for now.",
      "{Name}'s answers are getting shorter.",
      '{Name} glances at the clock.',
      'The conversation has run its course for now.',
    ]);

    // ---- get to know them: reveals facts from the character's flags.facts ----
    api.action({
      id: 'social.ask-life',
      label: (ctx) => `Ask ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)} about ${ctx.game.vars(ctx.target!.id).their} life`,
      offer: 'tell them more about your life',
      category: 'Social',
      target: 'character',
      visible: (ctx) => npcTarget(ctx) && knows(ctx.game, ctx.actor.id, ctx.target!.id),
      available(ctx) {
        const v = ctx.game.vars(ctx.target!.id);
        if (ctx.game.axis(ctx.target!.id, ctx.actor.id, AXES.familiarity) < 15) return `You don't know ${v.them} well enough yet.`;
        if (isBusy(ctx.target!, ctx.world.time)) return `${v.They} ${v.is} working; not the moment.`;
        return true;
      },
      minutes: 20,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = ctx.target!;
        const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor) + (t.traits.includes('shy') ? -0.1 : 0.05) + (ctx.invited ? INVITED : 0));
        noteTalk(g, t.id, a);
        const facts = (t.flags.facts as string[] | undefined) ?? [];
        const learned = (g.rel(a, t.id).flags.learned as number | undefined) ?? 0;
        if (outcome === 'great' || outcome === 'good') {
          both(g, a, t.id, { [AXES.familiarity]: 5 });
          g.relate(t.id, a, { [AXES.trust]: 4, [AXES.affection]: 3 });
          g.addStats(a, { 'need.social': 10, 'skill.charisma': 0.5 });
          if (learned < facts.length) {
            const fact = facts[learned]!;
            g.setRelFlag(a, t.id, 'learned', learned + 1);
            g.narrate(g.text('social.ask-life.fact', vars(ctx, { fact })));
            g.remember(a, [t.id], `${t.name}: ${fact}.`, { kind: 'learned', salience: 4 });
            // On record as a fact the player can pass on (T-303).
            learnedFrom(ctx, t.id, `${t.name}: ${fact}.`);
            g.remember(t.id, [a], `Told ${ctx.actor.name} that ${fact}.`, { kind: 'opened-up', salience: 3 });
          } else if (confide(ctx)) {
            // Told in confidence (T-304).
          } else {
            g.narrate(g.text('social.ask-life.nothing-new', vars(ctx)));
          }
        } else {
          g.relate(t.id, a, { [AXES.tension]: outcome === 'bad' ? 3 : 0 });
          g.addStats(a, { 'need.social': 3 });
          g.narrate(g.text('social.ask-life.deflect', vars(ctx)), outcome === 'bad' ? 'warn' : 'scene');
        }
      },
    });
    api.text('social.ask-life.fact', [
      '{Name} opens up a little: {fact}.',
      'After a while, {name} tells you that {fact}.',
      '"Honestly?" {Name} hesitates, then tells you {fact}.',
      'It comes out slowly, but {name} tells you that {fact}.',
      '"You really want to know?" {Name} tells you {fact}.',
    ]);
    api.text('social.ask-life.secret', [
      '{Name} lowers {their} voice. "Don\'t tell anyone, but... {fact}."',
      '{Name} looks around before answering. "Between us? {fact}."',
      '"I haven\'t told anyone this." A pause. "{fact}."',
      '{Name} goes quiet, then says it: {fact}. "Keep that to yourself."',
      '"Can I trust you?" {Name} doesn\'t wait for the answer. "{fact}."',
    ]);
    api.text('social.ask-life.nothing-new', [
      "You talk for a while. Nothing new, but it's comfortable.",
      '{Name} tells you about {their} week. Small things, but {they} seem{s} glad you asked.',
      '{Name} catches you up on the small news. Nothing big, which seems to suit {them}.',
      'The usual, says {name}, and then talks for twenty minutes about it.',
      'No news is good news, according to {name}.',
    ]);
    api.text('social.ask-life.deflect', [
      "{Name} deflects with a joke. {They} {is}n't ready to talk about {themself}.",
      '"Not much to tell," {name} says. Clearly there is.',
      '{Name} answers a different question than the one you asked.',
      '"Oh, you know. Life." {Name} smiles and says no more.',
      '{Name} turns the question back on you.',
    ]);

    // ---- compliments ----
    api.action({
      id: 'social.compliment',
      label: 'Compliment',
      category: 'Social',
      target: 'character',
      visible: npcTarget,
      variants(ctx) {
        const n = whose(ctx.game, ctx.actor.id, ctx.target!.id);
        const out = [{ key: 'look', label: `Compliment ${n} look` }];
        if (isBusy(ctx.target!, ctx.world.time)) out.push({ key: 'work', label: `Compliment ${n} work` });
        if (knows(ctx.game, ctx.actor.id, ctx.target!.id))
          out.push({ key: 'person', label: `Tell ${n} you like talking to ${ctx.game.vars(ctx.target!.id).them}` });
        return out;
      },
      available(ctx) {
        if (ctx.variant!.key === 'person' && ctx.game.axis(ctx.target!.id, ctx.actor.id, AXES.familiarity) < 20) return 'Too soon for that.';
        return true;
      },
      minutes: 2,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = ctx.target!;
        const kind = ctx.variant!.key;
        const fam = g.axis(t.id, a, AXES.familiarity);
        let p = receptiveness(g, t, ctx.actor);
        if (kind === 'look' && fam < 10 && !t.traits.includes('flirty')) p -= 0.2;
        if (kind === 'work') p += 0.1;
        const outcome = rollOutcome(g, p);
        noteTalk(g, t.id, a);
        const deltas: Record<string, number> = {
          [AXES.affection]: { great: 5, good: 3, meh: 0, bad: -3 }[outcome],
          [AXES.tension]: outcome === 'bad' ? 6 : 0,
        };
        if (kind === 'look' && (outcome === 'great' || outcome === 'good')) deltas[AXES.attraction] = outcome === 'great' ? 5 : 2;
        g.relate(t.id, a, deltas);
        g.addStats(a, { 'need.social': 3, 'skill.charisma': 0.3 });
        g.narrate(
          g.text(`social.compliment.${outcome === 'great' || outcome === 'good' ? 'good' : outcome}`, vars(ctx)),
          outcome === 'bad' ? 'warn' : 'scene',
        );
        if (outcome === 'great')
          g.remember(t.id, [a], `${ctx.actor.name} complimented my ${kind === 'look' ? 'look' : kind === 'work' ? 'work' : 'company'}.`, {
            kind: 'compliment',
            salience: 3,
          });
        if (outcome === 'bad') g.remember(t.id, [a], `${ctx.actor.name} made an awkward comment.`, { kind: 'awkward', salience: 3 });
      },
    });
    api.text('social.compliment.good', [
      '{Name} smiles. "Thanks. That\'s nice to hear."',
      '{Name} looks pleased, maybe a little flustered.',
      '"Oh, stop." But {name} is smiling.',
      '{Name} laughs, pleased. "You\'re sweet."',
      '"That made my day, actually."',
    ]);
    api.text('social.compliment.meh', [
      '"Uh, thanks," {name} says.',
      '{Name} nods politely.',
      '{Name} takes it with a shrug.',
      '"Okay. Thanks."',
      "{Name} doesn't seem sure what to do with that.",
    ]);
    api.text('social.compliment.bad', [
      '{Name}\'s face closes. "Okay..." That was a bit much.',
      "{Name} gives you a long look. You wish you hadn't said it.",
      '"Right," says {name}, and moves a step away.',
      "{Name} doesn't answer. The silence says enough.",
      '"Do you say that to everyone?" {Name} isn\'t smiling.',
    ]);

    // ---- phone numbers & texting ----
    api.action({
      id: 'social.ask-number',
      label: (ctx) => `Ask for ${whose(ctx.game, ctx.actor.id, ctx.target!.id)} number`,
      offer: 'swap phone numbers',
      category: 'Social',
      target: 'character',
      visible: (ctx) =>
        ctx.game.content.isLoaded('phone') &&
        npcTarget(ctx) &&
        knows(ctx.game, ctx.actor.id, ctx.target!.id) &&
        !ctx.game.rel(ctx.actor.id, ctx.target!.id).flags.hasNumber,
      available(ctx) {
        const g = ctx.game;
        const t = ctx.target!.id;
        const asked = g.rel(t, ctx.actor.id).flags.numberAsked as number | undefined;
        if (asked !== undefined && g.world.time - asked < 2 * 1440) return 'You asked recently.';
        if (g.axis(t, ctx.actor.id, AXES.familiarity) < 25 || g.axis(t, ctx.actor.id, AXES.affection) < 12)
          return 'Too soon. Get to know them first.';
        return true;
      },
      minutes: 5,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = ctx.target!;
        const p = receptiveness(g, t, ctx.actor) + (g.axis(t.id, a, AXES.attraction) > 30 ? 0.1 : 0) + (ctx.invited ? INVITED : 0);
        const outcome = rollOutcome(g, p);
        g.setRelFlag(t.id, a, 'numberAsked', g.world.time);
        if (outcome === 'great' || outcome === 'good') {
          g.setRelFlag(a, t.id, 'hasNumber', true);
          g.setRelFlag(t.id, a, 'hasNumber', true);
          noteBeat(g, a, t.id, 'number', { place: ctx.place.id });
          g.relate(t.id, a, { [AXES.trust]: 3 });
          g.narrate(g.text('social.number.yes', vars(ctx)), 'good');
          g.remember(a, [t.id], `Got ${t.name}'s number.`, { kind: 'number', salience: 4 });
          g.remember(t.id, [a], `Gave ${ctx.actor.name} my number.`, { kind: 'number', salience: 3 });
        } else {
          g.relate(t.id, a, { [AXES.tension]: 4 });
          g.narrate(g.text('social.number.no', vars(ctx)), 'warn');
        }
      },
    });
    api.text('social.number.yes', [
      '{Name} takes your phone and types {their} number in. "Text me sometime."',
      '"Sure." {Name} reads out {their} number while you save it.',
      '"Go on, then." {Name} gives you {their} number.',
      '{Name} sends you a text right there so you have {their} number.',
      '"Here." {Name} writes {their} number on a receipt.',
    ]);
    api.text('social.number.no', [
      '"Maybe another time," {name} says, not unkindly.',
      '{Name} hesitates. "I\'d rather not, sorry."',
      '"I don\'t really give my number out."',
      '{Name} smiles, but shakes {their} head.',
      '"Let\'s just say hi when we see each other."',
    ]);

    api.action({
      id: 'social.text',
      benefits: () => ({ 'need.social': 2 }),
      label: 'Text',
      category: 'Phone',
      variants(ctx) {
        const g = ctx.game;
        return Object.entries(g.world.relations[ctx.actor.id] ?? {})
          .filter(([id, rel]) => rel.flags.hasNumber && g.world.characters[id] && g.world.characters[id]!.location !== ctx.place.id)
          .map(([id]) => ({ key: id, label: `Text ${g.world.characters[id]!.name}` }));
      },
      minutes: 10,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const t = g.char(ctx.variant!.key);
        const v = { ...g.vars(t.id) };
        noteTalk(g, t.id, a);
        phoneText(g, contactOf(g, t.id), true, g.text('social.sms.me', v));
        if (isAsleepHours(g.world.time)) {
          g.addStats(a, { 'need.social': 1 });
          g.narrate(g.text('social.text.asleep', v), 'info');
          return;
        }
        const outcome = rollOutcome(g, receptiveness(g, t, ctx.actor) + 0.05);
        phoneText(g, contactOf(g, t.id), false, g.text(`social.sms.${outcome}`, v));
        both(g, a, t.id, { [AXES.familiarity]: outcome === 'bad' ? 0 : 2 });
        g.relate(t.id, a, { [AXES.affection]: { great: 3, good: 1, meh: 0, bad: -1 }[outcome] });
        g.addStats(a, { 'need.social': { great: 7, good: 5, meh: 2, bad: 1 }[outcome] });
        g.narrate(g.text(`social.text.${outcome}`, v), 'scene');
      },
    });
    // What the messages themselves say, for the phone (T-605).
    api.text('social.sms.me', [
      'Hey! How is your day going?',
      'Hi :) what are you up to?',
      'Thinking of you. How are things?',
      'Hey, you around this week?',
      "Hope your week's going okay!",
    ]);
    api.text('social.sms.great', [
      'Haha I was literally about to text you!! Tell me everything',
      'Omg yes. Call me later? I have news',
      'YES. Finally someone texts me back. How are you??',
      "Ha, you read my mind. How's things?",
      'You! Was just thinking about you. All good?',
    ]);
    api.text('social.sms.good', [
      'Good thanks! Busy day. You?',
      'Not bad :) just finished lunch. How about you?',
      'Hey :) all good here, you?',
      'Nice to hear from you. Hectic day, but fine.',
      'Hiya! Just got in. You ok?',
    ]);
    api.text('social.sms.meh', ['👍', 'ok', 'k', 'busy rn', 'yep']);
    api.text('social.sms.bad', ['busy, talk later', '?', 'not now', "I'm busy.", "Can't talk."]);
    api.text('social.text.asleep', [
      'No reply. {They} {is} probably asleep.',
      "Delivered. Not read. It's late.",
      'One grey tick. {Name} must be asleep.',
      "Nothing back. It's the middle of the night for most people.",
      "No answer. You'll hear tomorrow.",
    ]);
    api.text('social.text.great', [
      '{Name} replies fast. You end up texting back and forth for a while, grinning at your phone.',
      "You and {name} trade memes and voice notes. It's the best part of your day.",
      '{Name} replies with three voice notes and a photo. You laugh out loud.',
      "Before you know it, it's been half an hour of texting with {name}.",
      '{Name} texts straight back, full of news.',
    ]);
    api.text('social.text.good', [
      'You trade a few messages with {name}.',
      '{Name} sends back a photo of {their} lunch and a question about your day.',
      '{Name} replies with a joke and asks how you are.',
      'A friendly back and forth with {name}.',
      '{Name} texts back a smiley and a bit of news.',
    ]);
    api.text('social.text.meh', [
      '{Name} replies with a thumbs-up.',
      'A short reply from {name}, a while later.',
      '{Name} replies eventually: "ok".',
      'An emoji from {name}. Just the one.',
      '{Name} reads it. A reply comes much later.',
    ]);
    api.text('social.text.bad', [
      'Left on read.',
      '{Name} replies "busy, talk later".',
      'No reply from {name}.',
      '{Name} reads it and says nothing.',
      '"Not now." That\'s all {name} sends.',
    ]);
    // Promises and passing things on come after the everyday actions, so they sort below them.
    registerPromises(api);
    registerGossip(api);
    registerBeliefs(api);
    registerDrift(api);
    registerMoments(api);
    registerTopics(api);
    // Written lines can vary with where the speaker stands with the player (T-1002): "<key>.stage-friend" and so on;
    // "stage-close" for close friends and partners alike.
    api.registry<LineContextDef>('line-contexts').add({
      id: 'social.stage',
      tags: (game, about) => {
        const player = game.world.playerId;
        if (!about.who || about.who === player || !game.world.characters[about.who]) return [];
        const stage = stageOf(game, about.who, player);
        const close = ['close-friend', 'dating', 'partner', 'living-together'].includes(stage);
        return close ? [`stage-${stage}`, 'stage-close'] : [`stage-${stage}`];
      },
    });
    registerAgendas(api);
    registerWantScenes(api);
    registerLifeScenes(api);
    registerReachOut(api);
    registerStages(api);
    registerFeed(api);

    api.event<{ state: HouseholdsWorldState }>({
      id: 'social.households',
      reduce(world, d) {
        world.flags.households = structuredClone(d.state) as never;
      },
      describe: () => null,
    });
    api.system({
      id: 'social.households-tick',
      every: 60,
      run(game) {
        stepHouseholds(game);
      },
    });
    api.action({
      id: 'social.propose-engagement',
      label: 'Propose engagement',
      category: 'Romance',
      target: 'character',
      minutes: 20,
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        !!ctx.target &&
        !ctx.target.isPlayer &&
        ctx.target.age >= 18 &&
        ctx.actor.age >= 18 &&
        !playerHouseholdOf(ctx.game)?.engagement,
      perform(ctx) {
        const r = proposeEngagement(ctx.game, ctx.actor.id, ctx.target!.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not propose.', 'warn');
      },
    });
    api.action({
      id: 'social.perform-ceremony',
      label: 'Begin ceremony & toast guests',
      category: 'Social',
      minutes: 60,
      visible: (ctx) => !!ctx.actor.isPlayer && !!playerHouseholdOf(ctx.game)?.engagement?.active,
      perform(ctx) {
        const r = performCeremony(ctx.game, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not hold ceremony.', 'warn');
      },
    });
    api.action({
      id: 'social.designate-heir',
      label: 'Designate adult heir (18+)',
      category: 'Social',
      target: 'character',
      minutes: 15,
      visible: (ctx) =>
        !!ctx.actor.isPlayer &&
        !!ctx.target &&
        !ctx.target.isPlayer &&
        ctx.target.age >= 18 &&
        ctx.actor.age >= 18 &&
        playerHouseholdOf(ctx.game)?.heirId !== ctx.target.id,
      perform(ctx) {
        const r = designateAdultHeir(ctx.game, ctx.actor.id, ctx.target!.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not designate heir.', 'warn');
      },
    });
    api.action({
      id: 'social.succeed-heir',
      label: 'Pass estate to adult heir',
      category: 'Social',
      minutes: 30,
      searchOnly: true,
      visible: (ctx) => !!ctx.actor.isPlayer && !!playerHouseholdOf(ctx.game)?.heirId,
      perform(ctx) {
        const r = succeedToHeir(ctx.game, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not complete succession.', 'warn');
      },
    });
    void addHouseholdMember;
    void CEREMONY_THEMES;
    void householdForHome;
    void scheduleCeremony;
  },
};
