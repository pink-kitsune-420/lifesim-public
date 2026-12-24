// The headless player (`npm run sim`, tests): a simple bot plays and a metrics observer counts what the player would
// have seen. The observer is a mod that only reads (a system and a hook, no events), so a run with it replays the same.

import {
  buildMenu,
  buildTree,
  levelSizes,
  MINUTES_PER_DAY,
  RECENT_LINE_MINUTES,
  Rng,
  type ActionOption,
  type Game,
  type ModDefinition,
} from '@lifesim/engine';
import { CANONICAL_MENU_ORDER } from '@lifesim/mod-core-life';

/** Narration tags that count as an NPC moment on screen (T-901..T-903). */
export const MOMENT_TAGS = new Set(['moment', 'arrival', 'departure', 'overheard', 'approach']);

export interface SimMetrics {
  /** Hour marks the player spent watching a public place with someone else there. */
  publicHours: number;
  /** NPC moments narrated at public places. */
  moments: number;
  /** Conversations a resident started. */
  npcTalks: number;
  /** Life events (M16): each one fired, whether it involved the player's own people or history, whether it followed up an earlier one. */
  lifeEvents: { t: number; id: string; personal: boolean; follow: boolean; story?: string }[];
  /** The opening text of each life event's scene, for repeats within 14 days. */
  lifeTexts: { t: number; text: string; choices: number }[];
}

export const emptyMetrics = (): SimMetrics => ({ publicHours: 0, moments: 0, npcTalks: 0, lifeEvents: [], lifeTexts: [] });

/** Life events over a run (M16 gates): how many, how personal, follow-ups, and opening texts repeated within 14 days. */
export function lifeEventStats(m: SimMetrics, window = 14 * 1440) {
  const n = m.lifeEvents.length;
  const personal = m.lifeEvents.filter((e) => e.personal).length;
  let repeats = 0;
  for (const [i, a] of m.lifeTexts.entries()) if (m.lifeTexts.slice(0, i).some((b) => b.text === a.text && a.t - b.t < window)) repeats++;
  return {
    events: n,
    personal,
    personalShare: n ? personal / n : 0,
    follows: m.lifeEvents.filter((e) => e.follow).length,
    repeats,
    fewChoices: m.lifeTexts.filter((x) => x.choices < 2).length,
  };
}

const NOT_WATCHING = new Set(['core-life.sleep', 'core-life.travel']);
const isPublic = (game: Game, id: string) => {
  const p = game.world.places[id];
  return !!p && p.public && !p.hidden && !p.owner;
};

/** A read-only mod that fills `m` as the game runs. `after`: every other mod's id, so it counts last in each tick. */
export function metricsMod(m: SimMetrics, after: string[]): ModDefinition {
  return {
    id: 'zz-sim-metrics',
    name: 'Sim metrics',
    version: '0.0.0',
    // Counts after everything else has run in the same tick (residents have moved, moments are narrated).
    loadAfter: after,
    setup(api) {
      api.system({
        id: 'zz-sim-metrics.hour',
        every: 60,
        run(game) {
          const p = game.player;
          if (p.activity && NOT_WATCHING.has(p.activity.action)) return;
          if (isPublic(game, p.location) && game.presentAt(p.location, p.id).length) m.publicHours++;
        },
      });
      api.on('narrate', (ev, game) => {
        if (ev.data.tag && MOMENT_TAGS.has(ev.data.tag) && ev.data.at && isPublic(game, ev.data.at)) m.moments++;
      });
      // Life events (M16): the drama manager says what fired; the scene that opens next is its text.
      let lifeStory: string | undefined;
      api.on('drama.event', (ev) => {
        lifeStory = ev.data.story ?? `drama.${ev.data.id}`;
        m.lifeEvents.push({ t: ev.t, id: ev.data.id, personal: !!ev.data.personal, follow: !!ev.data.follow, story: lifeStory });
      });
      api.on('story.start', (ev, game) => {
        if (!lifeStory || ev.data.id !== lifeStory) return;
        lifeStory = undefined;
        const choices = game.options(game.world.playerId, { action: 'story.choose' }).length;
        m.lifeTexts.push({ t: ev.t, text: String(ev.data.lines?.[0]?.text ?? ev.data.text ?? ''), choices });
      });
      // A conversation the other person opened (T-902: `talk.start` carries `by`).
      api.on('talk.start', (ev) => {
        if (ev.data.by && ev.data.by === ev.data.with) m.npcTalks++;
      });
    },
  };
}

/** Places where people spend their free time. */
const LIVELY = ['cafe', 'bar', 'park', 'library', 'gym'];
/** Ambient/trait/gear actions re-categorized into Leisure/Skills that the headless sim bot should not spam over paid venue life. */
const BOT_SKIP_LEISURE = new Set([
  'core-life.unwind',
  'core-life.people-watch',
  'core-life.trait-sketch',
  'core-life.trait-deep-study',
  'core-life.photograph',
  'core-life.busk',
  'core-life.swim',
  'core-life.dive',
  'core-life.boat-trip',
]);

/** A plausible-ish person: handle low needs, work if employed, otherwise look for work and meet people. */
export function makeBot(g: Game, seed: number): (opts: ActionOption[]) => ActionOption {
  const bot = new Rng([seed, 9, 9, 9]);
  return (opts) => {
    // Bots can't type: skip actions that need a typed line.
    const ok = opts.filter((o) => o.enabled && !o.input);
    const by = (id: string) => ok.filter((o) => o.actionId === id);
    // What the UI does by itself (someone coming over to talk), the bot does too.
    const auto = ok.find((o) => o.auto);
    if (auto) return auto;
    // A story waiting on a choice: pick one, as a player would have to.
    const story = ok.filter((o) => o.actionId === 'story.choose');
    if (story.length) return bot.pick(story);
    // In a conversation: say a few things, then go.
    const says = ok.filter((o) => o.actionId === 'talk.say' || o.actionId === 'talk.flirt');
    if (says.length) return bot.chance(0.35) ? (by('talk.leave')[0] ?? bot.pick(says)) : bot.pick(says);
    const need = (id: string) => g.stat(g.world.playerId, id);
    const home = g.player.location === g.player.homeId;
    const travelTo = (placeId: string) => ok.find((o) => o.key === `core-life.travel||walk:${placeId}`);

    if (by('work.shift').length) return by('work.shift')[0]!;
    // Home in the evening: often just the usual evening (T-1203).
    if (by('core-life.evening').length && need('need.energy') >= 25 && bot.chance(0.5)) return by('core-life.evening')[0]!;
    if (need('need.energy') < 25 || (need('need.energy') < 60 && g.world.time % MINUTES_PER_DAY >= 22 * 60)) {
      if (home && by('core-life.sleep').length) return by('core-life.sleep').at(-1)!;
      if (!home) return travelTo(g.player.homeId!) ?? bot.pick(ok);
    }
    if (need('need.food') < 35) {
      const eat = by('core-life.eat').concat(by('core-life.cook'));
      if (eat.length) return eat.at(-1)!;
      const food = ok.find((o) => o.actionId === 'core-life.buy' && /noodle bowl|pie|toasted|groceries|sandwich/i.test(o.label));
      if (food) return food;
    }
    if (need('need.hygiene') < 30 && home && by('core-life.shower').length) return by('core-life.shower')[0]!;
    if (!g.player.flags.job && by('work.apply').length) return by('work.apply')[0]!;
    const social = ok.filter((o) => o.category === 'Social');
    if (social.length && bot.chance(0.45)) return bot.pick(social);
    const leisure = ok.filter(
      (o) => (['Leisure', 'Order', 'Skills'].includes(o.category) || o.actionId === 'core-life.workout') && !BOT_SKIP_LEISURE.has(o.actionId),
    );
    if (leisure.length && bot.chance(0.3)) return bot.pick(leisure);
    // Somewhere with company: stay a while and watch the world.
    const place = g.world.places[g.player.location];
    const company = g.presentAt(g.player.location, g.player.id).length > 0;
    // Among people: wait until something happens (what it's for). Anywhere else: an hour (B-014: not `.at(-1)`, which
    // T-1203 made the open-ended wait, so the bot sat out three empty hours at a time).
    const hour = ok.find((o) => o.key === 'core-life.wait||60');
    const until = ok.find((o) => o.key === 'core-life.wait||until');
    if (company && place?.public && bot.chance(0.5) && hour) return until ?? hour;
    // Out: mostly to where people spend time, like a player would.
    const travel = ok.filter((o) => o.category === 'Travel' && o.key.includes('walk:'));
    const lively = travel.filter((o) => {
      const to = g.world.places[o.key.split('walk:')[1] ?? ''];
      return !!to && LIVELY.some((t) => to.tags.includes(t));
    });
    const pool = lively.length && bot.chance(0.8) ? lively : travel;
    return bot.chance(0.6) && pool.length ? bot.pick(pool) : (hour ?? bot.pick(ok));
  };
}

/** Moments per public hour, rounded to two places (0 when the player never sat anywhere public). */
export const momentRate = (m: SimMetrics) => (m.publicHours ? Math.round((m.moments / m.publicHours) * 100) / 100 : 0);

export interface Repetition {
  /** Lines the player was shown (narration that isn't an `info` notice, conversation lines). */
  lines: number;
  /** Of those, how many repeat one shown in the window before. */
  repeated: number;
  /** repeated / lines, 0..1. */
  rate: number;
}

/**
 * How often the written text repeats itself (T-1004), with the AI off: of every line shown to the player (from
 * events whose definition has `lines`; `info` notices such as "You arrive at the café." are records, not prose, and
 * don't count), the share that repeats one shown in the `window` minutes before (default: two days).
 */
export function repetition(g: Game, window = RECENT_LINE_MINUTES): Repetition {
  const last = new Map<string, number>();
  let lines = 0;
  let repeated = 0;
  for (const e of g.log) {
    const def = g.content.events.get(e.type);
    if (!def?.lines) continue;
    if (e.type === 'narrate' && (e.data as { kind?: string }).kind === 'info') continue;
    for (const text of def.lines(e.data)) {
      lines++;
      const before = last.get(text);
      if (before !== undefined && e.t - before <= window) repeated++;
      last.set(text, e.t);
    }
  }
  return { lines, repeated, rate: lines ? repeated / lines : 0 };
}

/** The order of the action groups in a menu (the web app's column and the sim's measure). */
export const MENU_ORDER: string[] = [...CANONICAL_MENU_ORDER];

/** Upkeep rather than living (T-1203): eating, sleeping, washing, shopping, tidying, laundry. */
export const CHORE_CATEGORIES = ['Needs', 'Home', 'Clothes', 'Shop'];
/**
 * What the player sees at each decision. M14: the action bar shows up to three Now suggestions and Act (`sizes`);
 * Act opens a tree whose every level is counted in `levels` (with a game to build it from).
 */
export class MenuStats {
  sizes: number[] = [];
  levels: number[] = [];
  /** The player's actions by whether they were chores. */
  chores = 0;
  actions = 0;
  note(options: ActionOption[], chosen?: ActionOption, game?: Game): void {
    this.sizes.push(buildMenu(options, MENU_ORDER).now.length + 1);
    if (game) this.levels.push(...levelSizes(buildTree(game, options, MENU_ORDER)));
    if (chosen) {
      this.actions++;
      if (CHORE_CATEGORIES.includes(chosen.category)) this.chores++;
    }
  }
  /** Chores as a share of actions, 0..1. */
  get choreShare(): number {
    return this.actions ? this.chores / this.actions : 0;
  }
  get median(): number {
    return medianOf(this.sizes);
  }
  /** The median number of rows at a level of the Act tree. */
  get levelMedian(): number {
    return medianOf(this.levels);
  }
}

function medianOf(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)]! : 0;
}
