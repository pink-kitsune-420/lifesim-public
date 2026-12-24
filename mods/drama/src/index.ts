// The drama manager (T-405): when life has gone flat (nothing notable for a day and a half), something happens.
// What happens follows a tension curve: a player who is struggling mostly gets relief, one who is thriving mostly
// gets trouble. Events have their own cooldowns and live in a registry, so other mods can add more.

import { hm, minuteOfDay, MINUTES_PER_DAY, money, Rng, type Game, type GameEvent, type Json, type ModDefinition, type World } from '@lifesim/engine';
import { computeMood, customStoryletsOf, MONEY, pay, storyDirectorConfigOf, type OutOfOrder } from '@lifesim/mod-core-life';
import { getJob, layOff } from '@lifesim/mod-work';
import { phonePost } from '@lifesim/mod-phone';
import { activeStory, startStory, storyQueue, type StoryletDef } from '@lifesim/mod-story';
import { DRAMA_STORIES, nextMorning } from './stories';
import { first, seeded, SITUATION_STORIES, SITUATION_TEXTS, SITUATIONS, threadsOf, type Cast, type SituationDef, type Thread } from './situations';
import { effectIssues, WRITE_WAIT, writeJob, writerReady, WRITTEN_STORY, type DramaWriterDef, type WriteJob, type Written } from './writer';

export type Valence = 'good' | 'bad';
export interface DramaDef {
  id: string;
  valence: Valence;
  /** Base weight before the tension curve. */
  weight: number;
  /** The same event never fires twice within this many days. */
  cooldownDays: number;
  /** Can it happen right now? */
  eligible(game: Game): boolean;
  /** Make it happen (only through game.emit and helpers). `dice` is seeded for this moment. */
  fire(game: Game, dice: Rng): void;
}

export interface DramaState {
  last: number;
  cooldowns: Record<string, number>;
}

/** How long nothing notable must have happened before a life event. */
export const DRAMA_FLAT = 36 * 60;
/** Someone from the player's own life can turn up sooner: after a quiet day (T-1601). */
export const SITUATION_FLAT = 24 * 60;
/** Life events are at least this far apart. */
export const DRAMA_GAP = MINUTES_PER_DAY;
/** How much longer the manager waits for the favoured kind of event before taking any. */
const DRAMA_PATIENCE = 8 * 60;

const stateOf = (world: World): DramaState => (world.flags.drama as unknown as DramaState | undefined) ?? { last: -Infinity, cooldowns: {} };

/** What counts as something happening in the player's life. */
export function isNotable(e: GameEvent, world: World): boolean {
  switch (e.type) {
    case 'drama.event':
    case 'agenda.change':
    case 'invite.add':
    case 'promise.make':
    case 'promise.settle':
      return true;
    case 'social.bond':
      return e.data.kind !== 'met';
    case 'memory.add': {
      const m = e.data.memory as { who: string; about: string[]; salience: number };
      return m.salience >= 5 && (m.who === world.playerId || m.about.includes(world.playerId));
    }
    default:
      return false;
  }
}

const dice = seeded;
/** A fixed event's scene has fixed words: never within 14 days of the last (M16). */
const MIN_COOLDOWN_DAYS = 14;
/** Situations about the player's own people count this much more than fixed events (T-1601). */
const PERSONAL = 3;
/** A follow-up comes back on its own day, not after a quiet spell, but not within this long of the last event. */
const FOLLOW_GAP = 8 * 60;

/** Struggling: low mood or almost broke. Thriving: good mood and money in the bank. */
export function tension(game: Game): 'struggling' | 'ordinary' | 'thriving' {
  const id = game.world.playerId;
  const mood = computeMood(game, id);
  const money = game.stat(id, MONEY);
  if (mood < 45 || money < 150) return 'struggling';
  if (mood >= 70 && money >= 600) return 'thriving';
  return 'ordinary';
}
const CURVE: Record<ReturnType<typeof tension>, Record<Valence, number>> = {
  struggling: { good: 3, bad: 0.5 },
  ordinary: { good: 1, bad: 1 },
  thriving: { good: 0.5, bad: 2 },
};

/** Fire a life event now (the manager calls this; tests and debug tools may too). */
export function fireDrama(game: Game, id: string): void {
  const def = game.content.customRegistry<DramaDef>('drama')!.require(id);
  game.emit('drama.event', { id, valence: def.valence });
  def.fire(game, dice(game, id));
}

/** Play a situation with its cast (T-1601): about the player's own people or life. */
export function fireSituation(game: Game, def: SituationDef, cast: Cast): void {
  game.emit('drama.event', { id: def.id, valence: def.valence, personal: true, story: def.story, ...(cast.who ? { who: cast.who } : {}) });
  const vars = { ...cast.vars, ...(cast.kind ? { kind: cast.kind } : {}), ...(cast.who ? { first: first(game, cast.who) } : {}) };
  startStory(game, def.story, { ...(cast.who ? { with: cast.who } : {}), vars });
}

/**
 * Settle a write job (T-1604): the writer's event if it passed its checks, else the director's own written pick (the
 * job's first option). The hard rules are checked again here: the menu's effects and bounds, an adult who is still about.
 */
export function settleWrite(game: Game, written: Written | null, source: string, issues: string[] = []): void {
  const job = writeJob(game);
  if (!job) return;
  const opt = (written && job.options[written.pick]) || job.options[0];
  const who = opt?.cast.who;
  const ok =
    !!written &&
    !!job.options[written.pick] &&
    written.choices.length === 2 &&
    (!who || (!!game.world.characters[who] && game.char(who).age >= 18)) &&
    written.choices.every((ch) => !effectIssues(ch.effects, !!who).length);
  game.emit('drama.write.done', { source: ok ? source : 'written', issues: ok ? issues : [...issues, ...(written ? ['rechecked'] : [])] });
  const def = opt && game.content.customRegistry<SituationDef>('drama-situations')?.get(opt.situation);
  if (!def || !opt) return;
  if (!ok) return fireSituation(game, def, opt.cast);
  const [a, b] = written!.choices as [Written['choices'][0], Written['choices'][0]];
  // Its picture is its situation's (T-1605): the model writes words, not pictures.
  const story = game.content.customRegistry<StoryletDef>('storylets')?.get(def.story);
  const castVars = { ...opt.cast.vars, ...(opt.cast.kind ? { kind: opt.cast.kind } : {}) };
  const picture =
    typeof story?.picture === 'function'
      ? story.picture({ game, actor: game.player, ...(who ? { with: who } : {}), vars: castVars })
      : (story?.picture ?? '');
  game.emit('drama.event', { id: def.id, valence: def.valence, personal: true, written: source, story: WRITTEN_STORY.id, ...(who ? { who } : {}) });
  startStory(game, WRITTEN_STORY.id, {
    ...(who ? { with: who } : {}),
    vars: {
      title: written!.title,
      text: written!.text,
      label_a: a.label,
      outcome_a: a.outcome,
      effects_a: JSON.stringify(a.effects),
      label_b: b.label,
      outcome_b: b.outcome,
      effects_b: JSON.stringify(b.effects),
      ...(who ? { first: first(game, who) } : {}),
      ...(picture ? { picture } : {}),
    },
  });
}

/**
 * Hand a writer the casts to choose from (T-1604): `lead` (the director's pick, played if the writing fails), then
 * the best of the rest, at most four, one per situation and person. False when there is nothing personal to write.
 */
export function requestWrite(game: Game, lead?: ReturnType<typeof candidates>[number]): boolean {
  const pool = candidates(game).filter((x) => x.personal && x.cast && x.situation);
  const seen = new Set<string>();
  const options = [...(lead ? [lead] : []), ...pool.filter((x) => x !== lead).sort((a, b) => b.weight - a.weight)]
    .filter((x) => {
      const k = `${x.situation}|${x.cast?.who ?? x.cast?.kind ?? ''}`;
      return !seen.has(k) && !!seen.add(k);
    })
    .slice(0, 4)
    .map((x) => ({ situation: x.situation!, valence: x.valence, cast: x.cast! }));
  if (!options.length) return false;
  game.emit('drama.write', { job: { at: game.world.time, options } satisfies WriteJob as unknown as Json });
  return true;
}

/** A thread comes back (T-1602). */
export function fireThread(game: Game, t: Thread): void {
  game.emit('drama.thread.done', { id: t.id });
  if (t.who && !game.world.characters[t.who]) return;
  game.emit('drama.event', {
    id: t.story.replace(/^drama\./, ''),
    valence: 'good',
    personal: true,
    follow: true,
    story: t.story,
    ...(t.who ? { who: t.who } : {}),
  });
  startStory(game, t.story, { ...(t.who ? { with: t.who } : {}), vars: { ...t.vars, ...(t.who ? { first: first(game, t.who) } : {}) } });
}

/** Everything that could happen now, with its weight: fixed events and the situations' casts (T-1601). */
export function candidates(game: Game): { weight: number; valence: Valence; personal: boolean; fire: () => void; situation?: string; cast?: Cast }[] {
  const now = game.world.time;
  const st = stateOf(game.world);
  const cfg = storyDirectorConfigOf(game);
  const curve = CURVE[tension(game)];
  const ready = (id: string, days: number) => now - (st.cooldowns[id] ?? -Infinity) >= days * MINUTES_PER_DAY;
  const out: ReturnType<typeof candidates> = [];
  const valenceMult = (v: Valence) => {
    if (cfg.boundaries.cozyStakesOnly) return v === 'good' ? 1.8 : 0.15;
    if (cfg.genre === 'cozy-slice') return v === 'good' ? 1.4 : 0.55;
    return 1;
  };
  for (const x of game.content.customRegistry<DramaDef>('drama')!.all()) {
    if (cfg.boundaries.avoidJobLoss && x.id === 'layoff') continue;
    if (cfg.boundaries.avoidSevereConflict && x.valence === 'bad' && (x.id === 'layoff' || x.id === 'lost-wallet')) continue;
    if (ready(x.id, Math.max(x.cooldownDays, MIN_COOLDOWN_DAYS)) && x.eligible(game))
      out.push({
        weight: x.weight * curve[x.valence] * valenceMult(x.valence),
        valence: x.valence,
        personal: false,
        fire: () => fireDrama(game, x.id),
      });
  }
  for (const def of game.content.customRegistry<SituationDef>('drama-situations')?.all() ?? []) {
    if (cfg.boundaries.avoidRomance && /date|crush|flirt|romance/i.test(def.id)) continue;
    if (cfg.boundaries.avoidSevereConflict && def.valence === 'bad' && /argument|fight|confront|breakup/i.test(def.id)) continue;
    if (!ready(def.id, def.cooldownDays)) continue;
    for (const cast of def.casts(game))
      out.push({
        weight: def.weight * curve[def.valence] * cast.score * PERSONAL * valenceMult(def.valence),
        valence: def.valence,
        personal: true,
        fire: () => fireSituation(game, def, cast),
        situation: def.id,
        cast,
      });
  }
  // Include user/AI-authored custom storylets marked autoEligible
  for (const custom of customStoryletsOf(game)) {
    if (!custom.autoEligible || !ready(custom.id, 3)) continue;
    const friend =
      custom.castMode === 'specific-npc' && custom.castNpcId && game.world.characters[custom.castNpcId]
        ? custom.castNpcId
        : custom.castMode === 'any-friend'
          ? Object.values(game.world.characters).find((c) => !c.isPlayer && game.axis(game.player.id, c.id, 'familiarity') >= 12)?.id
          : undefined;
    out.push({
      weight: 4 * PERSONAL,
      valence: 'good',
      personal: true,
      fire: () => {
        game.emit('drama.event', { id: custom.id, valence: 'good', personal: true, story: custom.id, ...(friend ? { who: friend } : {}) });
        startStory(game, custom.id, { ...(friend ? { with: friend } : {}), vars: friend ? { first: first(game, friend) } : {} });
      },
    });
  }
  return out;
}

const hour = (game: Game) => Math.floor(minuteOfDay(game.world.time) / 60);
const player = (game: Game) => game.char(game.world.playerId);
/** Break things at the player's home until `until`. */
function breakHome(game: Game, tags: string[], until: number): boolean {
  const home = player(game).homeId;
  if (!home) return false;
  const all = structuredClone((game.world.flags.outOfOrder as OutOfOrder | undefined) ?? {});
  // Forget repairs that are done.
  for (const [place, broken] of Object.entries(all)) {
    for (const [tag, t] of Object.entries(broken)) if (t <= game.world.time) delete broken[tag];
    if (!Object.keys(broken).length) delete all[place];
  }
  all[home] = { ...all[home], ...Object.fromEntries(tags.map((t) => [t, until])) };
  game.setFlag(undefined, 'outOfOrder', all as unknown as Json);
  return true;
}
const homeHas = (game: Game, tag: string) => !!game.world.places[player(game).homeId ?? '']?.tags.includes(tag);

export const EVENTS: DramaDef[] = [
  {
    id: 'windfall',
    valence: 'good',
    weight: 2,
    cooldownDays: 9,
    eligible: () => true,
    fire(game, d) {
      const amount = d.int(50, 150);
      pay(game, game.world.playerId, amount, { with: 'Tax office', category: 'windfall', note: 'Refund' });
      startStory(game, 'drama.windfall', { vars: { amount: money(amount, { compact: true }) } });
    },
  },
  {
    id: 'found-money',
    valence: 'good',
    weight: 2,
    cooldownDays: 4,
    eligible: () => true,
    fire(game) {
      startStory(game, 'drama.found-money');
    },
  },
  {
    id: 'old-friend',
    valence: 'good',
    weight: 3,
    cooldownDays: 5,
    eligible: (game) => hour(game) >= 10,
    fire(game) {
      startStory(game, 'drama.old-friend');
    },
  },
  {
    id: 'festival',
    valence: 'good',
    weight: 3,
    cooldownDays: 7,
    // Weekend afternoons.
    eligible: (game) => [5, 6].includes(Math.floor(game.world.time / MINUTES_PER_DAY) % 7) && hour(game) >= 12,
    fire(game) {
      phonePost(game, undefined, 'Street festival in town this afternoon: music, food stalls, everyone welcome.');
      startStory(game, 'drama.festival');
    },
  },
  {
    id: 'illness',
    valence: 'bad',
    weight: 2,
    cooldownDays: 10,
    eligible: (game) => !player(game).conditions['under-the-weather'],
    fire(game) {
      game.addCondition(game.world.playerId, 'under-the-weather', 48);
      game.addStats(game.world.playerId, { 'need.energy': -15 });
      startStory(game, 'drama.illness');
    },
  },
  {
    id: 'burst-pipe',
    valence: 'bad',
    weight: 1.5,
    cooldownDays: 12,
    eligible: (game) => homeHas(game, 'shower'),
    fire(game) {
      // Fixed by the plumber the next morning.
      breakHome(game, ['shower'], nextMorning(game.world.time));
      startStory(game, 'drama.burst-pipe');
    },
  },
  {
    id: 'layoff',
    valence: 'bad',
    weight: 1,
    cooldownDays: 20,
    // Not mid-shift (B-004), and not someone in great standing: they let go who they can spare.
    eligible: (game) => {
      const st = getJob(game, game.world.playerId);
      return !!st && st.performance < 80 && game.player.flags.shiftStart == null;
    },
    fire(game, d) {
      layOff(game, game.world.playerId, d.pick(['cutting staff', 'losing money', 'cutting hours']));
      startStory(game, 'drama.layoff');
    },
  },
  {
    id: 'power-cut',
    valence: 'bad',
    weight: 2,
    cooldownDays: 6,
    eligible: (game) => hour(game) >= 17 && (homeHas(game, 'tv') || homeHas(game, 'kitchen')),
    fire(game) {
      breakHome(game, ['tv', 'kitchen'], game.world.time + 4 * 60);
      startStory(game, 'drama.power-cut');
    },
  },
  {
    id: 'bad-night',
    valence: 'bad',
    weight: 2,
    cooldownDays: 5,
    eligible: (game) => hour(game) < 11,
    fire(game) {
      game.addStats(game.world.playerId, { 'need.energy': -25 });
      game.remember(game.world.playerId, [], 'Barely slept last night.', { kind: 'life', salience: 4 });
      startStory(game, 'drama.bad-night');
    },
  },
  {
    id: 'lost-wallet',
    valence: 'bad',
    weight: 1.5,
    cooldownDays: 9,
    eligible: (game) => game.stat(game.world.playerId, MONEY) >= 100,
    fire(game) {
      pay(game, game.world.playerId, -40, { with: 'Lost wallet', category: 'cash', note: 'Cash lost' });
      startStory(game, 'drama.lost-wallet');
    },
  },
];

/** Optional mod: life events when things go quiet. Turn it off and nothing else changes. */
export * from './stories';
export * from './situations';
export * from './writer';

export const drama: ModDefinition = {
  id: 'drama',
  name: 'Life Events',
  version: '0.2.0',
  description: 'When nothing has happened for a while, something does: a windfall, a burst pipe, a call from an old friend.',
  requires: { 'core-life': '^0.3.0', work: '^0.1.0', story: '^0.1.0' },
  setup(api) {
    api.defineRegistry<DramaDef>('drama');
    const registry = api.registry<DramaDef>('drama');
    for (const e of EVENTS) registry.add(e);
    // Each player has their own (see seats.ts).
    api.personal('drama', 'dramaCast', 'dramaThreads', 'dramaWrite');
    // What you do about it (T-1102).
    const stories = api.registry<StoryletDef>('storylets');
    for (const s of [...DRAMA_STORIES, ...SITUATION_STORIES, WRITTEN_STORY]) stories.add(s);
    // Writers for life events (T-1604): another mod (the narrator) adds one; with none ready nothing changes.
    api.defineRegistry<DramaWriterDef>('drama-writers');
    api.event<{ job: Json }>({
      id: 'drama.write',
      reduce(world, d) {
        world.flags.dramaWrite = d.job;
      },
      describe: () => 'A life event is being written.',
    });
    api.event<{ source: string; issues: string[] }>({
      id: 'drama.write.done',
      reduce(world) {
        delete world.flags.dramaWrite;
      },
    });
    // Situations from the player's own life, and their threads (T-1601, T-1602).
    const situations = api.defineRegistry<SituationDef>('drama-situations');
    for (const x of SITUATIONS) situations.add(x);
    for (const [id, variants] of Object.entries(SITUATION_TEXTS)) api.text(id, variants);
    api.event<{ thread: Json }>({
      id: 'drama.thread',
      reduce(world, d) {
        world.flags.dramaThreads = [...((world.flags.dramaThreads as Json[] | undefined) ?? []), d.thread];
      },
      describe: (d) => `A thread to come back to: ${(d.thread as unknown as Thread).story}.`,
    });
    api.event<{ id: string }>({
      id: 'drama.thread.done',
      reduce(world, d) {
        world.flags.dramaThreads = ((world.flags.dramaThreads as unknown as Thread[] | undefined) ?? []).filter(
          (t) => t.id !== d.id,
        ) as unknown as Json;
      },
    });
    api.condition({
      id: 'under-the-weather',
      label: 'Under the weather',
      description: 'A sore throat and a heavy head.',
      tone: 'bad',
      mood: -6,
    });

    api.event<{ id: string; valence: Valence; personal?: boolean; follow?: boolean; story?: string; who?: string }>({
      id: 'drama.event',
      reduce(world, d) {
        const st = stateOf(world);
        world.flags.drama = { last: world.time, cooldowns: { ...st.cooldowns, [d.id]: world.time } } as unknown as Json;
        // Who a situation was with, so the same one with the same person waits 14 days.
        if (d.who && !d.follow)
          world.flags.dramaCast = { ...((world.flags.dramaCast as Record<string, number> | undefined) ?? {}), [`${d.id}|${d.who}`]: world.time };
      },
      describe: (d) => `Life event: ${d.id}.`,
    });

    api.worldOption({
      id: 'drama.life-events',
      label: 'Life events',
      type: 'boolean',
      default: true,
      description: 'Good and bad surprises: a windfall, a burst pipe, a layoff, an old friend calling.',
    });
    api.system({
      id: 'drama.manager',
      each: 'player',
      every: 60,
      run(game) {
        if (!game.option<boolean>('drama.life-events')) return;
        // One thing at a time: not while a story is playing or waiting.
        if (activeStory(game) || storyQueue(game).length) return;
        const now = game.world.time;
        const h = hour(game);
        if (h < 8 || h > 20) return;
        const dirCfg = storyDirectorConfigOf(game);
        if (dirCfg.pacing === 'manual-only') return;
        const paceMult = dirCfg.pacing === 'quiet' ? 1.65 : dirCfg.pacing === 'eventful' ? 0.65 : 1;
        // A life event being written (T-1604) waits for its writer, but not for ever.
        if (writeJob(game)) {
          if (now - writeJob(game)!.at >= WRITE_WAIT) settleWrite(game, null, 'written', ['writer-timeout']);
          return;
        }
        const st = stateOf(game.world);
        // A thread that is due comes back first (T-1602).
        const due = threadsOf(game)
          .filter((t) => t.due <= now)
          .sort((a, b) => a.due - b.due)[0];
        if (due && now - st.last >= FOLLOW_GAP) return fireThread(game, due);
        if (now - st.last < DRAMA_GAP * paceMult) return;
        // Anything notable in the last day and a half? (Story events survive compaction, so the log has them.)
        const log = game.log;
        let lastNotable = log[0]?.t ?? 0;
        for (let i = log.length - 1; i >= 0; i--) {
          const e = log[i]!;
          if (e.t <= now - DRAMA_FLAT * paceMult - DRAMA_PATIENCE) break;
          if (game.mine(e) && isNotable(e, game.world)) {
            lastNotable = e.t;
            break;
          }
        }
        const quiet = now - lastNotable;
        if (quiet < SITUATION_FLAT * paceMult) return;
        const d = dice(game, 'pick');
        // Not always on the dot: a third of the time, each hour.
        if (d.next() > 0.35) return;
        const curve = CURVE[tension(game)];
        // After a quiet day only the player's own people; after a day and a half, anything.
        const pool = candidates(game).filter((x) => x.personal || quiet >= DRAMA_FLAT);
        if (!pool.length) return;
        // The favoured kind (relief while struggling, trouble while thriving) often fits only some hours (a bad night
        // in the morning, a power cut in the evening): wait for it a few hours rather than hand the slot to the other kind.
        const favoured = curve.good > curve.bad ? 'good' : curve.bad > curve.good ? 'bad' : null;
        const patient = now - lastNotable < DRAMA_FLAT + DRAMA_PATIENCE;
        if (favoured && patient && !pool.some((x) => x.valence === favoured)) return;
        let r = d.next() * pool.reduce((a, x) => a + x.weight, 0);
        const pick = pool.find((x) => (r -= x.weight) < 0) ?? pool[0]!;
        // A disfavoured pick goes ahead only with the curve's odds (unless it has been quiet for too long).
        if (patient && curve[pick.valence] < 1 && d.next() > curve[pick.valence]) return;
        // A writer is ready (T-1604): hand it this pick and the next best casts; it writes one, or this pick plays.
        if (pick.personal && pick.cast && writerReady(game) && requestWrite(game, pick)) return;
        pick.fire();
      },
    });

    api.text('drama.windfall', [
      'A letter from the tax office: you overpaid last year. {amount} lands in your account.',
      'An old deposit you had given up on comes back: {amount}.',
    ]);
    api.text('drama.found-money', [
      "You find a {amount} note in the pocket of a jacket you haven't worn in months.",
      'A crumpled note in your coat pocket: {amount} you forgot you had.',
      "There's {amount} tucked in a book you haven't opened in ages.",
    ]);
    api.text('drama.old-friend', [
      'You talk for an hour and laugh more than you have in weeks.',
      'An hour of old jokes and new news. You hang up grinning.',
      'You talk about everyone you used to know. It feels like home for an hour.',
    ]);
    api.text('drama.festival', [
      'You wander over, eat something fried, and stay longer than you meant to.',
      'You dance badly to the brass band and do not care. Someone hands you a paper cup of something sweet.',
      'Stalls, music, children with painted faces. You eat your way from one end of the street to the other.',
    ]);
    api.text('drama.illness', ['You wake with a sore throat and a heavy head. Something is going around, and now you have it.']);
    api.text('drama.burst-pipe', [
      'A bang from the bathroom, then the sound of water. A pipe has burst. The plumber can come tomorrow morning; until then, no shower.',
    ]);
    api.text('drama.power-cut', ['The lights flicker and die. The whole street is dark. A power cut; they say it will be a few hours.']);
    // Away from home when it happens: you hear about it.
    api.text('drama.burst-pipe.away', [
      'A message from the neighbour downstairs: water is coming through their ceiling. A pipe has burst in your flat. The plumber can come tomorrow morning; until then, no shower.',
      'Your landlord calls: a pipe has burst at your place and the bathroom is flooding. The plumber can come tomorrow morning; until then, no shower.',
    ]);
    api.text('drama.power-cut.away', [
      'A message from a neighbour: the power is out on your street, and they say it will be a few hours.',
      'Your phone buzzes: a power cut back home, the whole street dark for a few hours.',
    ]);
    api.text('drama.bad-night', [
      'The neighbours argued until three. You got maybe four hours of sleep.',
      'A car alarm, on and off, until dawn. You barely slept.',
      'You lay awake for hours, mind racing. Barely any sleep.',
    ]);
    api.text('drama.lost-wallet', ['Your wallet is gone: dropped or lifted, you will never know. {amount} and an afternoon of cancelling cards.']);
  },
};
