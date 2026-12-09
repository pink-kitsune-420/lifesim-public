// The AI event writer (T-1604): the director hands over the casts it would choose from (people the player knows, a
// goal, something that happened between them); the model picks one and writes it: an opening, two choices, what each
// leads to, and each choice's effects from the drama mod's fixed menu. Everything is checked: the JSON's shape, every
// line with the narrative checks, and each effect against the menu and its bounds. The choices must lead to different
// outcomes. If a check fails, the director's own written event plays instead. The model never sets a stat and never invents anyone.

import { fmtClock, fmtDay, type Game, type Id } from '@lifesim/engine';
import type { ChatMessage, JsonSchema } from '@lifesim/mod-ai';
import { storyDirectorConfigOf } from '@lifesim/mod-core-life';
import { checkLine, narrationContext } from '@lifesim/mod-ai-dialogue';
import { EFFECT_MENU, effectIssues, MAX_EFFECTS, type Effect, type SituationDef, type WriteJob, type Written } from '@lifesim/mod-drama';
import type { StoryCtx, StoryletDef } from '@lifesim/mod-story';

export const EVENT_SCHEMA = (n: number): JsonSchema => ({
  type: 'object',
  properties: {
    pick: { type: 'integer', minimum: 1, maximum: n },
    title: { type: 'string', minLength: 3, maxLength: 60 },
    text: { type: 'string', minLength: 20, maxLength: 420 },
    choices: {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', minLength: 2, maxLength: 48 },
          outcome: { type: 'string', minLength: 10, maxLength: 300 },
          effects: {
            type: 'array',
            maxItems: MAX_EFFECTS,
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: Object.keys(EFFECT_MENU) },
                // The menu's words only (B-015: a live model put the person's name here).
                target: { type: 'string', enum: [...new Set(Object.values(EFFECT_MENU).flatMap((m) => m.targets ?? []))] },
                amount: {
                  type: 'integer',
                  minimum: Math.min(...Object.values(EFFECT_MENU).map((m) => m.min)),
                  maximum: Math.max(...Object.values(EFFECT_MENU).map((m) => m.max)),
                },
              },
              required: ['kind'],
              additionalProperties: false,
            },
          },
        },
        required: ['label', 'outcome', 'effects'],
        additionalProperties: false,
      },
    },
  },
  required: ['pick', 'title', 'text', 'choices'],
  additionalProperties: false,
});

const STYLE = [
  'You write one small life event in a quiet, grounded slice-of-life story told in the second person ("you"), present tense.',
  "You are given numbered options: situations from the reader's own life, each with the people in it and a written opening.",
  'Pick the option that fits the reader best right now and write it in your own words.',
  'Use only the people, places and facts given. No new names, people, places or objects. Keep it suitable for a general audience.',
  'Never mention choices, options, the game, the reader, or yourself in the text.',
  'Write: a short title in sentence case ("A spare ticket", not "A Spare Ticket"); an opening of one to three sentences (under 60 words); exactly two choices, each with a short label',
  '(under 8 words, no times or durations) and an outcome of one or two sentences. The second choice is the passive one:',
  'what happens if you let it pass.',
  'Each choice has up to three effects from this menu, nothing else:',
  `need (target one of ${EFFECT_MENU.need.targets!.join(', ')}; amount ${EFFECT_MENU.need.min} to ${EFFECT_MENU.need.max}),`,
  `money (amount ${EFFECT_MENU.money.min} to ${EFFECT_MENU.money.max} in local currency),`,
  `opinion (how the person in the option feels about you; target is the word "affection" or "trust", never a name; amount ${EFFECT_MENU.opinion.min} to ${EFFECT_MENU.opinion.max}; only when the option has a person),`,
  'remember (you remember what happened; no target or amount).',
  'The two choices must have different effects. Reply with JSON only.',
].join(' ');

/** The facts the model may use (and the line check allows): the options, the people in them, recent history. */
export function eventFacts(game: Game, job: WriteJob): { facts: string; options: string[] } {
  const viewer = game.world.playerId;
  const me = game.char(viewer);
  const place = game.world.places[me.location];
  const options = job.options.map((o, i) => {
    const def = game.content.customRegistry<SituationDef>('drama-situations')?.get(o.situation);
    const story = def && game.content.customRegistry<StoryletDef>('storylets')?.get(def.story);
    const who = o.cast.who;
    const vars = {
      ...(who ? game.vars(who, viewer) : {}),
      ...o.cast.vars,
      ...(o.cast.kind ? { kind: o.cast.kind } : {}),
      ...(who ? { first: game.char(who).name.split(' ')[0]! } : {}),
    };
    const c: StoryCtx = { game, actor: me, ...(who ? { with: who } : {}), vars };
    const step = story?.steps[story.start ?? 'start'];
    const opening = step ? (typeof step.text === 'function' ? step.text(c) : step.text) : '';
    const person = who ? `With ${game.char(who).name}.` : 'Just you.';
    const romance = who && !storyDirectorConfigOf(game).boundaries.avoidRomance && game.romanceAllowed(viewer, who);
    const relationship = romance ? 'A gentle romantic moment is allowed if it fits.' : 'Keep this option platonic.';
    const history = who
      ? game
          .memoriesOf(viewer, who)
          .filter((m) => m.salience >= 4)
          .slice(-2)
          .map((m) => m.text)
      : [];
    return [
      `${i + 1}. ${person} ${relationship} A ${o.valence} thing.`,
      `   Written opening: ${opening}`,
      ...(history.length ? [`   Recently: ${history.join(' ')}`] : []),
    ].join('\n');
  });
  const facts = [
    `It is ${fmtDay(game.world.time)}, ${fmtClock(game.world.time)}.`,
    `You are ${me.name}${place ? `, at ${place.name}` : ''}.`,
    'Options:',
    ...options,
  ].join('\n');
  return { facts, options };
}

export function eventMessages(game: Game, job: WriteJob): ChatMessage[] {
  return [
    { role: 'system', content: STYLE },
    { role: 'user', content: eventFacts(game, job).facts },
  ];
}

/**
 * The line check for narrative text: a colon after a name ("A message from Jonas: ...") is not someone else's turn in
 * a conversation here, so a colon is read as the end of a sentence (and every name is still checked).
 */
export const checkNarrative = (text: string, ctx: ReturnType<typeof narrationContext>) => checkLine(text.replace(/\s*:\s*/g, '. '), ctx);

/** A label never says how long a choice takes (T-1402). */
const DURATION = /\(\s*(?:up to\s*)?\d+\s?h|\b\d+\s?(?:min|mins|minutes|h|hrs?|hours?)\b|\ban hour\b/i;
/** Generated life events stay within the bundled narrator's everyday subject matter. */
const NOT_HERE = /\b(sex\w*|naked|nude|kiss\w*|erotic|flirt\w*|seduc\w*|lover|in bed with|make out|making out|date night|romantic\w*)\b/i;

/**
 * A title is a heading, and a model writes headings in Title Case ("An Extra Ticket"): a capitalised word the event's
 * own words use in lower case ("two tickets") is just a word. An invented name never is one, so it is still caught.
 */
export function titleForCheck(title: string, body: string): string {
  const words = new Set(body.toLowerCase().match(/[\p{L}'’-]+/gu) ?? []);
  const plain = (w: string) => words.has(w) || words.has(`${w}s`) || (w.endsWith('s') && words.has(w.slice(0, -1)));
  return title.replace(/(?<=\s)\p{Lu}[\p{Ll}'’-]+/gu, (w) => (plain(w.toLowerCase()) ? w.toLowerCase() : w));
}

/** The situation's own title for an option, for a model's title that can't be used (B-015). */
function writtenTitle(game: Game, job: WriteJob, pick: number): string | null {
  const o = job.options[pick];
  const def = o && game.content.customRegistry<SituationDef>('drama-situations')?.get(o.situation);
  const story = def && game.content.customRegistry<StoryletDef>('storylets')?.get(def.story);
  if (!story) return null;
  const who = o.cast.who;
  const vars = {
    ...(who ? game.vars(who, game.world.playerId) : {}),
    ...o.cast.vars,
    ...(o.cast.kind ? { kind: o.cast.kind } : {}),
    ...(who ? { first: game.char(who).name.split(' ')[0]! } : {}),
  };
  const c: StoryCtx = { game, actor: game.player, ...(who ? { with: who } : {}), vars };
  const t = typeof story.title === 'function' ? story.title(c) : story.title;
  return t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k as keyof typeof vars] ?? m);
}

/** Check the model's reply. Any issue at all means the written event plays instead (but for the title: B-015). */
export function checkWritten(game: Game, job: WriteJob, json: unknown): { written: Written | null; issues: string[] } {
  const issues: string[] = [];
  const j = json as { pick?: unknown; title?: unknown; text?: unknown; choices?: unknown } | null;
  const n = job.options.length;
  const pick = typeof j?.pick === 'number' && Number.isInteger(j.pick) && j.pick >= 1 && j.pick <= n ? j.pick - 1 : -1;
  if (pick < 0) issues.push(`pick-out-of-range:${String(j?.pick)}`);
  const choices = Array.isArray(j?.choices) ? (j!.choices as { label?: unknown; outcome?: unknown; effects?: unknown }[]) : [];
  if (choices.length !== 2) issues.push(`choices:${choices.length}`);
  const who: Id | undefined = pick >= 0 ? job.options[pick]!.cast.who : undefined;
  const ctx = narrationContext(game, game.world.playerId, eventFacts(game, job).facts);
  const text = (field: string, v: unknown, min: number, max: number): string => {
    if (typeof v !== 'string') {
      issues.push(`${field}:missing`);
      return '';
    }
    const s = v.trim();
    if (s.length < min || s.length > max) issues.push(`${field}:length`);
    if (/[{}<>]|\bhttps?:/i.test(s)) issues.push(`${field}:markup`);
    if (NOT_HERE.test(s)) issues.push(`${field}:content`);
    for (const i of checkNarrative(s, ctx).issues) issues.push(`${field}:${i.kind}${i.word ? `:${i.word}` : ''}`);
    return s;
  };
  const opening = text('text', j?.text, 20, 420);
  const out = choices.slice(0, 2).map((ch, i) => {
    const label = text(`label${i + 1}`, ch?.label, 2, 48);
    if (DURATION.test(label)) issues.push(`label${i + 1}:duration`);
    const outcome = text(`outcome${i + 1}`, ch?.outcome, 10, 300);
    for (const e of effectIssues(ch?.effects, !!who)) issues.push(`effects${i + 1}:${e}`);
    return { label, outcome, effects: (Array.isArray(ch?.effects) ? ch.effects : []) as Effect[] };
  });
  if (out.length === 2) {
    if (JSON.stringify(out[0]!.effects) === JSON.stringify(out[1]!.effects)) issues.push('same-effects');
    if (out[0]!.label.toLowerCase() === out[1]!.label.toLowerCase()) issues.push('same-labels');
  }
  // The title last, checked like the rest but in sentence case; one that still can't be used gives way to the
  // situation's own title rather than losing a good event.
  const body = [opening, ...out.flatMap((c) => [c.label, c.outcome])].join(' ');
  const before = issues.length;
  const rawTitle = typeof j?.title === 'string' ? j.title.trim() : '';
  const checkedTitle = text('title', rawTitle ? titleForCheck(rawTitle, body) : j?.title, 3, 60);
  let title = rawTitle && checkedTitle ? rawTitle : checkedTitle;
  const titleIssues = issues.splice(before);
  const fallback = pick >= 0 ? writtenTitle(game, job, pick) : null;
  if (titleIssues.length && fallback && titleIssues.every((i) => /^title:(invented-name|invented-place|length)/.test(i))) title = fallback;
  else issues.push(...titleIssues);
  if (issues.length) return { written: null, issues };
  // Keep only what the menu knows (no stray fields).
  const clean = (e: Effect): Effect => ({
    kind: e.kind,
    ...(e.target !== undefined ? { target: e.target } : {}),
    ...(e.amount !== undefined ? { amount: e.amount } : {}),
  });
  return { written: { pick, title, text: opening, choices: out.map((c) => ({ ...c, effects: c.effects.map(clean) })) }, issues: [] };
}
