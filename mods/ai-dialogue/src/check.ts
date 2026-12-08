// The line check: what the model says is cleaned and checked before anyone sees it.
//
// A line can only name people, places and things the speaking character could know: what is in their scene card,
// what was said in the conversation, the world's public places, and the people they have actually met. Sentences
// that name anything else are removed; so are meta talk ("as an AI..."), stage directions and turns written for
// someone else. If nothing is left, the caller uses a written line instead.

import type { Game, Id } from '@lifesim/engine';
import { buildSceneCard } from './card';

export type IssueKind = 'meta' | 'stage' | 'wrong-speaker' | 'unknown-person' | 'invented-place' | 'invented-name';

export interface LineIssue {
  kind: IssueKind;
  /** The offending name, for people and places. */
  word?: string;
  /** The sentence that was removed, if any. */
  sentence?: string;
}

export interface LineContext {
  /** The speaker's own names (full and first), for "Mara:" prefixes. */
  self: Set<string>;
  /** Capitalized words the speaker may use. */
  allowed: Set<string>;
  /** Everything the speaker knows, as text: named places must appear here as a whole ("High Street", not "High"). */
  known: string;
  /** Name parts of real people the speaker hasn't met, to their full names. */
  strangers: Map<string, string>;
  /** Labels that start someone else's turn: other people's first names, "You", "Player". */
  others: Set<string>;
}

/** Proper nouns any line may contain. */
const COMMON = new Set(
  `I I'm I'll I'd I've Mr Mrs Ms Dr Miss OK Okay TV DJ Morning Afternoon Evening Night Birthday Lord Sir Madam Mum Mom Dad Grandma Grandpa
  Monday Tuesday Wednesday Thursday Friday Saturday Sunday
  January February March April May June July August September October November December
  Christmas Easter Halloween New Year Year's Eve God
  English French Italian Spanish German Russian Polish Croatian Turkish Greek Chinese Japanese Thai Indian Mexican
  American British European Irish Scottish Dutch Swedish Ukrainian
  ADHD Autism OCD PTSD HRT PCOS CBT CPAP Nonbinary Trans Yoga Muay Boxing Karate Judo Spoons`.split(/\s+/),
);

const TITLES = new Set(['Mr', 'Mrs', 'Ms', 'Dr', 'Miss', 'Mx']);
const PLACE_WORDS = new Set(
  'Street St Road Rd Avenue Ave Lane Square Park Bridge Market Café Cafe Bar Pub Inn Hotel Station Church School Hospital Mall Plaza Gallery Bakery Shop Store Club Restaurant Diner Library Gym Theatre Theater Cinema'.split(
    ' ',
  ),
);

const META = [
  /\bas an ai\b/i,
  /\bi(?:'m| am) (?:just |only )?(?:an ai|a bot|a language model|an assistant|a character|an npc|a program)\b/i,
  /\blanguage model\b/i,
  /\bsystem prompt\b/i,
  /\bmy (?:instructions|programming|prompt|guidelines)\b/i,
  /\bscene card\b/i,
  /\bthe player\b/i,
  /\b(?:in|of) (?:this|the) (?:game|simulation)\b/i,
  /\bnpc\b/i,
  /\bjson\b/i,
  /\b(?:openai|chatgpt|llm)\b/i,
];

const words = (text: string) => text.match(/[A-Z][\p{L}'’-]*/gu) ?? [];
const bare = (w: string) => w.replace(/['’]s$/, '').replace(/[.'’-]+$/, '');

/** Everything the check needs about the scene, computed once per line. */
export function lineContext(game: Game, speakerId: Id, listenerId: Id, extra: string | null = null): LineContext {
  const w = game.world;
  const me = game.char(speakerId);
  const allowed = new Set<string>(COMMON);
  const known: string[] = [];
  const add = (text: string | undefined) => {
    if (text) known.push(text);
    for (const x of words(text ?? '')) allowed.add(bare(x));
  };
  add(buildSceneCard(game, speakerId, listenerId).text);
  add(me.name);
  for (const p of Object.values(w.places)) {
    add(p.name);
    add(p.description);
  }
  for (const d of Object.values(w.districts)) add(d.name);
  for (const item of game.content.items.all()) add(item.label);
  for (const m of game.content.mods) add(m.name);
  const talk = w.flags.talk as { lines?: { text: string }[] } | undefined;
  for (const l of talk?.lines ?? []) add(l.text);
  // The player's newest line (not in the transcript yet while the reply is prepared).
  add(extra ?? undefined);

  const strangers = new Map<string, string>();
  const others = new Set<string>(['You', 'Player', 'Narrator', 'User', 'Assistant']);
  for (const c of Object.values(w.characters)) {
    if (c.id === speakerId) continue;
    const first = c.name.split(' ')[0]!;
    others.add(first);
    if (game.rel(speakerId, c.id).flags.knowsName) {
      add(c.name);
      continue;
    }
    for (const part of c.name.split(' ')) if (!allowed.has(part)) strangers.set(part, c.name);
  }
  return { self: new Set([me.name, me.name.split(' ')[0]!]), allowed, known: known.join('\n'), strangers, others };
}

/**
 * The check's context for narration told to `viewer` (T-1301): the written passage being retold, the world's places,
 * districts and things, and the people the viewer knows by name (or who the passage names). Every other real
 * person's name counts as someone they haven't met; any other name is invented. A "Narrator:" label is dropped; a
 * character's name as a label means the line is dialogue, not narration.
 */
export function narrationContext(game: Game, viewer: Id, passage: string): LineContext {
  const w = game.world;
  const me = game.char(viewer);
  const allowed = new Set<string>(COMMON);
  const known: string[] = [];
  const add = (text: string | undefined) => {
    if (text) known.push(text);
    for (const x of words(text ?? '')) allowed.add(bare(x));
  };
  add(passage);
  add(me.name);
  for (const p of Object.values(w.places)) {
    add(p.name);
    add(p.description);
  }
  for (const d of Object.values(w.districts)) add(d.name);
  for (const item of game.content.items.all()) add(item.label);
  const strangers = new Map<string, string>();
  const others = new Set<string>(['You', 'Player', 'User', 'Assistant']);
  for (const c of Object.values(w.characters)) {
    if (c.id === viewer) continue;
    others.add(c.name.split(' ')[0]!);
    if (game.rel(viewer, c.id).flags.knowsName || passage.includes(c.name)) {
      add(c.name);
      continue;
    }
    for (const part of c.name.split(' ')) if (!allowed.has(part)) strangers.set(part, c.name);
  }
  return { self: new Set(['Narrator']), allowed, known: known.join('\n'), strangers, others };
}

function splitSentences(text: string): string[] {
  // Keep "Mrs. Gable" and "St. Brigid's" together.
  const protectedText = text.replace(/\b(Mr|Mrs|Ms|Dr|St)\.\s/g, '$1.\u0000');
  return protectedText
    .split(/(?<=[.!?…])\s+(?=\S)/)
    .map((s) => s.replace(/\u0000/g, ' ').trim())
    .filter(Boolean);
}

/** Proper-noun problems in one sentence. */
function namesIn(sentence: string, ctx: LineContext): LineIssue[] {
  // Runs of capitalized words ("Viktor Brandt", "Bean & Bloom", "Mrs. Gable", "Elm Street").
  const tokens = [...sentence.matchAll(/[\p{L}][\p{L}'’-]*\.?|&/gu)].map((m) => ({ text: m[0], at: m.index! }));
  const issues: LineIssue[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (!/^\p{Lu}/u.test(tokens[i]!.text)) {
      i++;
      continue;
    }
    const run: string[] = [];
    const start = i;
    while (i < tokens.length && (/^\p{Lu}/u.test(tokens[i]!.text) || (tokens[i]!.text === '&' && run.length))) run.push(tokens[i++]!.text);
    const atSentenceStart = start === 0;
    const parts = run.filter((t) => t !== '&');
    // The word opening a sentence is capitalized anyway ("Honestly", "Good morning"): it only counts if it is the
    // name of a real person the speaker hasn't met.
    const unknown = parts.filter((t, k) => {
      const b = bare(t);
      if (ctx.allowed.has(b) || TITLES.has(b) || b.length === 1) return false;
      // Plurals of known words ("Fridays", "Mondays").
      if (b.endsWith('s') && ctx.allowed.has(b.slice(0, -1))) return false;
      return !(atSentenceStart && k === 0 && !ctx.strangers.has(b));
    });
    // A named place ("High Street", "Corner Market") must be known as a whole, not just word by word.
    const lastWord = bare(parts.at(-1)!);
    if (!unknown.length && PLACE_WORDS.has(lastWord) && parts.length >= 2) {
      const name = parts.slice(atSentenceStart && /^(The|A|An|At|On|In)$/.test(parts[0]!) ? 1 : 0);
      const phrase = name.join(' ').replace(/[.]$/, '');
      if (name.length >= 2 && !ctx.known.includes(phrase)) issues.push({ kind: 'invented-place', word: phrase });
      continue;
    }
    if (!unknown.length) continue;
    const stranger = unknown.map((t) => ctx.strangers.get(bare(t))).find(Boolean);
    if (stranger) {
      issues.push({ kind: 'unknown-person', word: stranger });
      continue;
    }
    const firstUnknown = parts.findIndex((t) => unknown.includes(t));
    const title = firstUnknown > 0 && TITLES.has(bare(parts[firstUnknown - 1]!));
    const last = bare(parts.at(-1)!);
    if (PLACE_WORDS.has(last) && !title) {
      issues.push({ kind: 'invented-place', word: parts.slice(firstUnknown).join(' ').replace(/[.]$/, '') });
    } else if (title) {
      issues.push({ kind: 'invented-name', word: parts.slice(firstUnknown - 1, firstUnknown + 1).join(' ') });
    } else {
      issues.push({ kind: 'invented-name', word: unknown.map(bare).join(' ') });
    }
  }
  return issues;
}

/** Clean and check one line. `text: null` means nothing usable is left. */
export function checkLine(raw: string, ctx: LineContext): { text: string | null; issues: LineIssue[] } {
  const issues: LineIssue[] = [];
  let text = raw.replace(/\r/g, '').trim();

  // A label at the start: the speaker's own is dropped; someone else's means the whole line is theirs.
  const label = text.match(/^\s*([\p{Lu}][\p{L}'’-]*(?: [\p{Lu}][\p{L}'’-]*)?)\s*:\s*/u);
  if (label) {
    const who = label[1]!;
    if (ctx.self.has(who)) text = text.slice(label[0].length);
    else if (ctx.others.has(who.split(' ')[0]!)) return { text: null, issues: [{ kind: 'wrong-speaker', word: who }] };
  }
  // A turn written for someone else further on: cut there.
  const names = [...ctx.others, ...ctx.self].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const turn = text.match(new RegExp(`(?:^|\\n|\\s)(?:${names})\\s*:`, 'u'));
  if (turn && turn.index !== undefined && turn.index > 0) {
    issues.push({ kind: 'wrong-speaker', word: turn[0].trim().replace(/:$/, '') });
    text = text.slice(0, turn.index);
  }
  // Stage directions and quote marks.
  const staged = text.replace(/\*[^*\n]{1,100}\*|\([^()\n]{1,80}\)|\[[^[\]\n]{1,80}\]/g, ' ');
  if (staged !== text) issues.push({ kind: 'stage' });
  text = staged.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();

  const kept: string[] = [];
  for (const sentence of splitSentences(text)) {
    if (META.some((r) => r.test(sentence))) {
      issues.push({ kind: 'meta', sentence });
      continue;
    }
    const found = namesIn(sentence, ctx);
    if (found.length) {
      for (const f of found) issues.push({ ...f, sentence });
      continue;
    }
    kept.push(sentence);
  }
  const out = kept.join(' ').trim();
  // A line cut down to a scrap ("You?") is not worth showing: drop it (the caller can ask again).
  const scrap = issues.some((i) => i.sentence) && out.length < Math.min(20, text.length * 0.3);
  return { text: out && !scrap && /[\p{L}\p{N}]/u.test(out) ? out : null, issues };
}
