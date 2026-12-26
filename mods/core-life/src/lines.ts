// Written lines that fit the moment (T-903). A line key ("core-life.arrives") has a base pool; mods add variants for
// a context by registering texts under `<key>.<tag>` ("core-life.arrives.rain", "core-life.arrives.evening").
// Context tags come from the `line-contexts` registry: core-life gives the time of day and the place's tags, the
// weather mod gives today's weather, and so on. Lines are picked with dice of their own, so narrating never changes
// the game's shared dice.

import { freshPick, partOfDay, Rng, type Game, type Id, type LineGuard } from '@lifesim/engine';
import { groundAt } from './grounds';

/** Who and where a line is about, for context tags. */
export interface LineAbout {
  who?: Id;
  at?: Id;
}

/** A source of context tags for written lines ("rain", "evening", "cafe"). */
export interface LineContextDef {
  id: string;
  tags(game: Game, about: LineAbout): string[];
}

export const lineContexts = (game: Game) => game.content.customRegistry<LineContextDef>('line-contexts');

/** Dice that depend only on the world seed, the time and a salt. */
export function diceFor(game: Game, salt: string): Rng {
  const s = `${game.world.seed}|${game.world.time}|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Rng.fromSeed(h >>> 0);
}

/** A text's variants, or none. */
export const variantsOf = (game: Game, key: string): string[] => game.fitting(game.content.texts.get(key)?.variants ?? []);

/** The first of `keys` that has text. */
export const firstKey = (game: Game, keys: string[]): string | undefined => keys.find((k) => variantsOf(game, k).length > 0);

/** Every context tag for a line about `about`, most specific first. */
export function contextTags(game: Game, about: LineAbout = {}): string[] {
  const out: string[] = [];
  for (const c of lineContexts(game)?.all() ?? []) {
    try {
      for (const t of c.tags(game, about)) if (!out.includes(t)) out.push(t);
    } catch {
      // A broken context never breaks a line.
    }
  }
  return out;
}

/**
 * The pool for `key` in this context: the base variants plus every `<key>.<tag>` variant for the context's tags.
 * Context variants count twice, so a rainy arrival is more likely to mention the rain.
 */
export function poolFor(game: Game, key: string, about: LineAbout = {}): string[] {
  // A character's own lines for this key win over the shared ones (T-1002).
  const own = about.who ? voiceOf(game, about.who)?.lines : undefined;
  const pool = [...(own?.[key]?.length ? own[key] : variantsOf(game, key))];
  for (const t of contextTags(game, about)) {
    const extra = own?.[`${key}.${t}`] ?? variantsOf(game, `${key}.${t}`);
    pool.push(...extra, ...extra);
  }
  return pool;
}

/**
 * One line of `key` for this context, filled in, picked with dice of its own: the speaker's own lines if they have
 * any, context variants counted twice, and never a line shown in the last two days while others remain.
 */
export function say(game: Game, key: string, vars: Record<string, string>, about: LineAbout = {}, salt = ''): string {
  const pool = poolFor(game, key, about);
  if (!pool.length) return `[missing text: ${key}]`;
  return freshPick(pool, vars, game.recentLines(), diceFor(game, `${key}|${about.who ?? ''}|${salt}`).next());
}

/** Things not every world has, and how to tell. A mod for another kind of world adds its own to `line-guards`. */
export const LINE_GUARDS: LineGuard[] = [
  {
    id: 'phones',
    words: /\bphones?\b|\ba text\b|\btext(s|ing)? (you|me|back)\b|\btexting\b|\bto type\b|\bposts a (photo|picture)\b/i,
    here: (game) => game.content.isLoaded('phone'),
  },
  { id: 'traffic', words: /\btraffic\b/i, here: (game) => game.content.isLoaded('transport') },
  {
    id: 'screens',
    words: /\b(telly|television|tv|laptop|e-?mails?)\b/i,
    here: (game) =>
      !['medieval', 'ruined', 'station', 'otherworld', 'lunar', 'martian', 'fey'].includes(
        String(groundAt(game.world)?.kit ?? game.world.flags.worldKit ?? ''),
      ),
  },
];

/** core-life's own contexts: the part of the day, the place's plain tags ("cafe", "park"), and the mood of whoever the line is about. */
export const CORE_CONTEXTS: LineContextDef[] = [
  { id: 'core-life.time', tags: (game) => [partOfDay(game.world.time)] },
  {
    id: 'core-life.mood',
    tags: (game, about) => {
      if (!about.who || !game.world.characters[about.who] || !game.content.derived.get('mood')) return [];
      const mood = game.derived(about.who, 'mood');
      return mood < 35 ? ['mood-low'] : mood >= 75 ? ['mood-high'] : [];
    },
  },
  {
    id: 'core-life.place',
    tags: (game, about) => {
      const at = about.at ?? (about.who ? game.world.characters[about.who]?.location : undefined);
      return (at && game.world.places[at]?.tags.filter((t) => !t.includes(':'))) || [];
    },
  },
];

/**
 * How a resident talks (T-1001): setting data, read by written lines and the AI scene card. Content, not world
 * state, so adding or changing a sheet never touches a save.
 */
export interface VoiceSheet {
  /** The character's id. */
  id: string;
  /** How they talk, in a sentence: rhythm, habits, words they use. */
  style: string;
  likes: string[];
  dislikes: string[];
  /** What they bring up when there's nothing in particular to say. */
  topics: string[];
  /** What they think of other residents, from their side, by character id ("she works too hard"). */
  opinions?: Record<string, string>;
  /** Lines that sound like them (used as examples for a model, and as their own small talk). */
  samples: string[];
  /** Table follow-ups offered when a delivered resident line mentions one of these details. */
  tableThreads?: {
    mentions: string[];
    followUp: { said: string; answer: string };
    share: { said: string; answer: string };
  }[];
  /** Their own variants for written text keys, used instead of the shared ones (T-1002). */
  lines?: Record<string, string[]>;
}

export const voices = (game: Game) => game.content.customRegistry<VoiceSheet>('voices');

/** The voice sheet of `who`, if the setting gave them one. */
export const voiceOf = (game: Game, who: Id): VoiceSheet | undefined => voices(game)?.get(who);

/** Something to make small talk about (T-1003): "the rain", "her plan to apply for the art course". */
export interface ChatTopic {
  /** Fits "You chat with Mara about {topic}", from the listener's side ("your job at the café"). */
  text: string;
  /** How likely it comes up, relative to the others (default 1). */
  weight?: number;
  /** About the listener ("your job"): not something the speaker can tell them about. */
  aboutListener?: boolean;
  /** When it comes up: the listener learns the news, say. Changes the world only through events. */
  used?: (game: Game) => void;
}

/** A source of small-talk topics between a speaker and a listener: news, wants, the weather, work. */
export interface ChatTopicDef {
  id: string;
  topics(game: Game, speaker: Id, listener: Id): ChatTopic[];
}

export const chatTopicSources = (game: Game) => game.content.customRegistry<ChatTopicDef>('chat-topics');

/** Every topic the registered sources offer for these two. */
export function chatTopics(game: Game, speaker: Id, listener: Id): ChatTopic[] {
  const out: ChatTopic[] = [];
  for (const src of chatTopicSources(game)?.all() ?? []) {
    try {
      out.push(...src.topics(game, speaker, listener).filter((t) => t.text && (t.weight ?? 1) > 0));
    } catch {
      // A broken source never breaks a conversation.
    }
  }
  return out;
}

/** A topic picked by weight with the draw `r` in [0, 1), or undefined when there are none. */
export function pickTopic(topics: ChatTopic[], r: number): ChatTopic | undefined {
  const total = topics.reduce((s, t) => s + (t.weight ?? 1), 0);
  let x = r * total;
  for (const t of topics) {
    x -= t.weight ?? 1;
    if (x < 0) return t;
  }
  return topics.at(-1);
}
