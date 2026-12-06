// Conversations: a Talk action opens a dialog; the other person speaks; the player picks a suggested line, presses a
// reply button or types their own. Every line is an event, so a conversation is in the save and replays without the
// model. The model only voices the other person (in `prepare`); what a line *does* to the relationship is decided
// here, by the engine's own roll, from a fixed list of intents.

import {
  fill,
  fmtClock,
  fmtDuration,
  money,
  freshPick,
  SLOTS,
  type ActionCtx,
  type ActionDef,
  type ActionOption,
  type SharedActivity,
  type Game,
  type Id,
  type Json,
  type ModApi,
  type Panel,
  type PanelBlock,
} from '@lifesim/engine';
import { checkSchema, providerFor, SLOW_REPLY_MS, type ChatMessage, type CompleteResult, type JsonSchema } from '@lifesim/mod-ai';
import { checkLine, lineContext, type LineIssue } from './check';
import { BOARD_SETUP_MINUTES, chessRules, startBoard } from '@lifesim/mod-activities';
import { chatTopics, diceFor, pickTopic, say } from '@lifesim/mod-core-life';
import {
  holdFor,
  cafeActivities,
  cafeActivityAvailable,
  reserveCafeBreak,
  shareCafeActivity,
  addFact,
  airPromises,
  AXES,
  both,
  noteBeat,
  isBusy,
  knows,
  noteTalk,
  receptiveness,
  rollOutcome,
  unsettled,
  type Outcome,
} from '@lifesim/mod-social';
import { newTableVisit, previousTable, tableQuestion } from './table-visit';
import { visitAt, visitReply, visitMemory, dayQuestion } from './visits';
import { canRecallSketch, isSketchCallback, sketchExchange, sketchOpening } from './sketch';
import { budgetFor, buildSceneCard, DIRECTOR_PREFIX } from './card';

// ---- state --------------------------------------------------------------------------------------

export const INTENTS = ['chat', 'ask', 'joke', 'comfort', 'flirt', 'apologize', 'promise', 'rude', 'leave'] as const;
export type Intent = (typeof INTENTS)[number];
export const TONES = ['warm', 'friendly', 'neutral', 'guarded', 'annoyed', 'playful', 'sad'] as const;
/** What the other person's own line does. */
export const LINE_INTENTS = ['chat', 'ask', 'share', 'joke', 'comfort', 'flirt', 'decline', 'leave'] as const;
export type LineIntent = (typeof LINE_INTENTS)[number];

export interface TalkLine {
  by: Id;
  text: string;
  t: number;
  /** For the player's lines: what the line was doing. */
  intent?: Intent;
  /** For the other person's lines. */
  tone?: string;
  source: 'player' | 'ai' | 'template';
  /** What the line check removed ("invented-place:Elm Street", "meta"), or why the model's line was not used. */
  issues?: string[];
  /** Something they suggest doing now, from the action menu: the player can accept (performs `key`, invited). */
  offer?: { key: string; label: string };
  /** The saved game memory this conversation opened with. */
  tableVisit?: string;
  /** Something they'd like that isn't possible right now (off the menu, or no longer allowed). */
  wish?: string;
}

/** What a suggested player line may be doing. */
const SUGGEST_INTENTS = ['chat', 'ask', 'joke', 'comfort', 'flirt', 'apologize', 'promise'] as const;

export interface Suggestion {
  text: string;
  intent: Intent;
}

export interface Talk {
  with: Id;
  /** Who opened it: absent means the player; the other person when they came over (T-902). */
  by?: Id;
  place: Id;
  started: number;
  last: number;
  lines: TalkLine[];
  suggestions: Suggestion[];
  /**
   * The other person's last line came from the model and the player's suggested lines are being asked for in a
   * second request (`talk.suggest`, T-207), so the line itself shows sooner.
   */
  suggesting?: boolean;
}

export interface PastTalk {
  with: Id;
  place: Id;
  started: number;
  ended: number;
  lines: TalkLine[];
}

/** Lines kept in an open conversation, and finished conversations kept in the world. */
const MAX_LINES = 60;
const MAX_PAST = 30;
/** A conversation nobody has added to for this long is over. */
const IDLE_MINUTES = 30;

export const activeTalk = (game: Game): Talk | undefined => game.world.flags.talk as unknown as Talk | undefined;
export const pastTalks = (game: Game): PastTalk[] => (game.world.flags['talk.past'] as unknown as PastTalk[] | undefined) ?? [];

// ---- what lines do --------------------------------------------------------------------------------

/** The relationship change for `intent` with `outcome`, from the other person's side. Bounded and fixed. */
export function effectOf(intent: Intent, outcome: Outcome): Record<string, number> {
  const pick = (t: Record<Outcome, number>) => t[outcome];
  switch (intent) {
    case 'chat':
      return { [AXES.affection]: pick({ great: 3, good: 2, meh: 0, bad: -2 }) };
    case 'ask':
      return { [AXES.trust]: pick({ great: 2, good: 1, meh: 0, bad: 0 }), [AXES.affection]: pick({ great: 2, good: 1, meh: 0, bad: -1 }) };
    case 'joke':
      return { [AXES.affection]: pick({ great: 4, good: 2, meh: -1, bad: -3 }), [AXES.tension]: pick({ great: 0, good: 0, meh: 0, bad: 3 }) };
    case 'comfort':
      return { [AXES.trust]: pick({ great: 4, good: 2, meh: 0, bad: -1 }), [AXES.affection]: pick({ great: 3, good: 2, meh: 0, bad: -1 }) };
    case 'flirt':
      return {
        [AXES.attraction]: pick({ great: 5, good: 2, meh: 0, bad: 0 }),
        [AXES.affection]: pick({ great: 2, good: 1, meh: -1, bad: -3 }),
        [AXES.tension]: pick({ great: 0, good: 0, meh: 0, bad: 5 }),
      };
    case 'apologize':
      return { [AXES.tension]: pick({ great: -8, good: -5, meh: -2, bad: 0 }), [AXES.affection]: pick({ great: 2, good: 1, meh: 0, bad: 0 }) };
    case 'promise':
      return { [AXES.trust]: pick({ great: 3, good: 2, meh: 0, bad: -1 }) };
    case 'rude':
      return { [AXES.affection]: -4, [AXES.tension]: 6 };
    case 'leave':
      return {};
  }
}

/** The most one exchange can move each relationship axis, whatever the table or the model says. */
export const AXIS_CAPS: Record<string, number> = {
  [AXES.affection]: 8,
  [AXES.trust]: 6,
  [AXES.tension]: 8,
  [AXES.attraction]: 5,
  [AXES.familiarity]: 3,
};

export function boundExchange(deltas: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [axis, d] of Object.entries(deltas)) {
    const cap = AXIS_CAPS[axis];
    out[axis] = cap === undefined ? d : Math.max(-cap, Math.min(cap, d));
  }
  return out;
}

const WARM_TONES = new Set(['warm', 'friendly', 'playful']);
const COLD_TONES = new Set(['guarded', 'annoyed']);

/**
 * The outcome of the player's line, from the tone the model chose for the reply, capped by the engine's own
 * receptiveness `p`: someone unreceptive can't be won over by one warm reply, and rudeness is always bad.
 */
export function outcomeOf(tone: string, p: number, intent: Intent): Outcome {
  if (intent === 'rude') return 'bad';
  if (WARM_TONES.has(tone) || (tone === 'sad' && intent === 'comfort')) return p < 0.3 ? 'meh' : p >= 0.7 ? 'great' : 'good';
  if (COLD_TONES.has(tone)) return 'bad';
  return 'meh';
}

/** How receptive someone is, in a word the model gets instead of a number. */
export function moodWord(p: number): string {
  return p >= 0.65 ? 'receptive' : p >= 0.35 ? 'so-so' : 'unreceptive';
}

/** How the odds shift for an intent, on top of social's receptiveness. */
function intentBonus(game: Game, npc: Id, player: Id, intent: Intent): number {
  const c = game.char(npc);
  const has = (t: string) => c.traits.includes(t);
  switch (intent) {
    case 'joke':
      return (has('outgoing') || has('flirty') ? 0.1 : 0) - (has('grumpy') ? 0.1 : 0);
    case 'comfort':
      return game.derived(npc, 'mood') < 45 ? 0.15 : -0.05;
    case 'flirt':
      return (has('flirty') ? 0.15 : 0) + game.axis(npc, player, AXES.attraction) / 200 - (game.axis(npc, player, AXES.familiarity) < 10 ? 0.2 : 0);
    case 'ask':
      return has('shy') ? -0.1 : 0.05;
    default:
      return 0;
  }
}

/** Without a model, guess what a typed line is doing from its words. */
export function guessIntent(text: string): Intent {
  const t = text.toLowerCase();
  if (/\b(sorry|apologi[sz]e|my bad|forgive)\b/.test(t)) return 'apologize';
  if (/\b(i promise|i'll make sure|you have my word|i swear)\b/.test(t)) return 'promise';
  if (/\b(shut up|idiot|stupid|loser|whatever)\b/.test(t)) return 'rude';
  if (/\b(are you ok|sounds hard|that's rough|here for you|hang in there)\b/.test(t)) return 'comfort';
  if (/\b(haha|lol|joke|funny)\b/.test(t)) return 'joke';
  if (/\b(bye|see you|got to go|gotta go|have to go)\b/.test(t)) return 'leave';
  if (/\?\s*$/.test(t) || /^(what|how|why|where|when|who|do you|are you|have you|can you)\b/.test(t)) return 'ask';
  return 'chat';
}

// ---- the model's part -------------------------------------------------------------------------------

/** The fixed reply format, sent with the director prefix (both are the same in every request). */
export const REPLY_FORMAT = `Reply format (JSON):
- "say": your character's next line, as spoken: one or two short sentences.
- "tone": how they say it: ${TONES.join(', ')}.
- "intent": what your line does: ${LINE_INTENTS.join(', ')} ("share" when you tell them something about yourself, "leave" only if your character ends the conversation).
- "heard": what the player's last line was doing: ${INTENTS.join(', ')} ("rude" for insults or meta talk).
- "do": if your line offers or agrees to one of the things your character could suggest doing now (listed with the player's line), that thing exactly as listed (for example, if you say "here, let me give you my number" and "swap phone numbers" is listed, "do" is "swap phone numbers"); otherwise "none".
- "wish": if your line says your character would like to do something with the player that is not on that list, a few words for it (for example "see a film together"); otherwise "".

When the last message asks for suggestions instead, don't reply in character. Write JSON with:
- "suggest": three short things (at most eight words each) the player might say next, in the player's own voice (first person, to your character). Make them different from each other.
- "suggest_as": the intent of each of those three, in order (one of ${SUGGEST_INTENTS.join(', ')}).`;

export const REPLY_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    // Short by design: every token is waited for (T-207 latency budget).
    say: { type: 'string', minLength: 1, maxLength: 200 },
    tone: { type: 'string', enum: [...TONES] },
    intent: { type: 'string', enum: [...LINE_INTENTS] },
    heard: { type: 'string', enum: [...INTENTS] },
  },
  required: ['say', 'tone', 'intent', 'heard'],
  additionalProperties: false,
};

/**
 * The player's suggested lines, asked for in their own request after the line is shown (T-207): about half of a
 * combined reply's tokens, so the line arrives sooner. Two flat arrays rather than three {text, intent} objects:
 * the same information in ~20% fewer tokens.
 */
export const SUGGEST_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    suggest: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'string', minLength: 1, maxLength: 60 } },
    suggest_as: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'string', enum: [...SUGGEST_INTENTS] } },
  },
  required: ['suggest', 'suggest_as'],
  additionalProperties: false,
};

/** The request's last message when asking for suggestions (the rest is the same as a reply's, for the cache). */
export const SUGGEST_NOW = 'Now the suggestions: three things the player might say next, as "suggest" and "suggest_as".';

export interface Reply {
  say: string;
  tone: string;
  intent: LineIntent;
  heard: Intent;
  do?: string;
  wish?: string;
}

/** Earlier lines sent with each request. */
const HISTORY_LINES = 12;

export function buildMessages(game: Game, npc: Id, player: Id, playerLine: string | null, situation: string): ChatMessage[] {
  const size = String(game.content.isLoaded('ai') ? (game.content.settings('ai').size ?? 'medium') : 'medium');
  const card = buildSceneCard(game, npc, player, budgetFor(size));
  const messages: ChatMessage[] = [{ role: 'system', content: `${DIRECTOR_PREFIX}\n\n${REPLY_FORMAT}\n\n${card.text}` }];
  for (const line of activeTalk(game)?.lines.slice(-HISTORY_LINES) ?? []) {
    messages.push(line.by === player ? { role: 'user', content: line.text } : { role: 'assistant', content: line.text });
  }
  const now = playerLine === null ? `(${situation})` : situation ? `${playerLine}\n\n(${situation})` : playerLine;
  messages.push({ role: 'user', content: now });
  return messages;
}

/** What `prepare` hands to `perform`: the checked reply, or only why it couldn't be used. */
export interface Voiced {
  reply?: Reply;
  issues: string[];
  /** The menu item the model picked (checked again in perform). */
  offer?: { key: string; label: string };
  /** An off-menu wish that passed the line check. */
  wish?: string;
}

export interface MenuItem {
  n: string;
  key: string;
  label: string;
}

/**
 * What the other person could suggest doing now: the player's enabled options with them that mods marked as
 * something the other side can offer, in the other side's words ("swap phone numbers").
 */
export function menuFor(game: Game, player: Id, npc: Id): MenuItem[] {
  return game
    .options(player)
    .filter((o) => o.enabled && o.target === npc && o.offer && !o.actionId.startsWith('talk.'))
    .filter((o, i, all) => all.findIndex((x) => x.offer === o.offer) === i)
    .slice(0, 9)
    .map((o) => ({ n: o.offer!, key: o.key, label: o.offer! }));
}

/**
 * The reply schema with this request's menu numbers. `do` and `wish` are required and come right after the line's
 * intent: grammar-constrained decoding writes fields in order, and optional fields at the end are simply skipped.
 */
function replySchema(menu: MenuItem[]): JsonSchema {
  const base = REPLY_SCHEMA as Extract<JsonSchema, { type: 'object' }>;
  const { say, tone, intent, heard } = base.properties;
  return {
    ...base,
    properties: {
      say: say!,
      tone: tone!,
      intent: intent!,
      do: { type: 'string', enum: ['none', ...menu.map((m) => m.n)] },
      wish: { type: 'string', maxLength: 100 },
      heard: heard!,
    },
    required: [...(base.required ?? []), 'do', 'wish'],
  };
}

const describeIssue = (i: LineIssue) => (i.word ? `${i.kind}:${i.word}` : i.kind);

/** The core of a reply, without the offer and wish: enough to salvage a reply whose `do` or `wish` is broken. */
const CORE_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    // Short by design: every token is waited for (T-207 latency budget).
    say: { type: 'string', minLength: 1, maxLength: 200 },
    tone: { type: 'string', enum: [...TONES] },
    intent: { type: 'string', enum: [...LINE_INTENTS] },
    heard: { type: 'string', enum: [...INTENTS] },
  },
  required: ['say', 'tone', 'intent', 'heard'],
};

/**
 * How long Talk waits for the model (T-1701): a checked reply (a retry included) or the suggestions have this long,
 * then the written line plays and the request is cancelled. A late answer is dropped, never swapped in. 3 s leaves
 * room for playing and showing it, so a line shows within 4 s of the player's, on a phone too.
 */
export const TALK_DEADLINE_MS = SLOW_REPLY_MS;
export const talkTiming = { deadlineMs: TALK_DEADLINE_MS };

/** A deadline for one turn's requests: `ask` gives up (an `aborted` result) once it has passed. */
export function turnDeadline(ms = talkTiming.deadlineMs) {
  const ctrl = new AbortController();
  const timer = Number.isFinite(ms) ? setTimeout(() => ctrl.abort(), ms) : undefined;
  const gaveUp = new Promise<CompleteResult>((resolve) =>
    ctrl.signal.addEventListener('abort', () => resolve({ ok: false, error: { kind: 'aborted', message: 'Too slow for a conversation.' }, ms })),
  );
  return {
    signal: ctrl.signal,
    get passed() {
      return ctrl.signal.aborted;
    },
    /** The request, or the deadline, whichever comes first (a provider that ignores the signal can't hold a turn up). */
    race: (p: Promise<CompleteResult>) => Promise.race([p, gaveUp]),
    done: () => clearTimeout(timer),
  };
}

/** Ask the model for the other person's reply, then check it. Undefined: the AI is off or absent. */
export async function voice(ctx: ActionCtx, playerLine: string | null, situation: string): Promise<Json | undefined> {
  const turn = turnDeadline();
  try {
    const voiced = await voiceWithin(ctx, playerLine, situation, turn);
    return turn.passed ? ({ issues: ['slow'] } as unknown as Json) : voiced;
  } finally {
    turn.done();
  }
}

async function voiceWithin(
  ctx: ActionCtx,
  playerLine: string | null,
  situation: string,
  turn: ReturnType<typeof turnDeadline>,
): Promise<Json | undefined> {
  const provider = providerFor(ctx.game.content);
  if (!provider || !provider.settings.enabled) return undefined;
  const npc = ctx.target!.id;
  // The character's mood toward the player, as a word: the model voices it, the engine owns the number.
  const mood = `Your mood toward them right now: ${moodWord(receptiveness(ctx.game, ctx.target!, ctx.actor))}.`;
  const menu = menuFor(ctx.game, ctx.actor.id, npc);
  const things = menu.length
    ? `Things your character could suggest doing now (for "do"):\n${menu.map((m) => `- ${m.label}`).join('\n')}`
    : 'Nothing to suggest doing right now ("do": "none").';
  const clock = `It is ${fmtClock(ctx.game.world.time)}.`;
  const messages = buildMessages(ctx.game, npc, ctx.actor.id, playerLine, `${clock} ${situation ? `${situation} ` : ''}${mood}\n${things}`);
  const schema = replySchema(menu);
  const ask = (msgs: ChatMessage[]) =>
    turn.race(provider.complete({ messages: msgs, schema, schemaName: 'reply', maxTokens: 200, signal: turn.signal }));
  const r = await ask(messages);
  if (turn.passed) return undefined;
  const first = checkReply(ctx.game, npc, ctx.actor.id, r, playerLine, menu);
  if (first.reply || !first.issues.some((i) => RETRYABLE.test(i))) return first as unknown as Json;
  // The whole line named things that aren't in the scene (or was meta talk): one more try, saying what to avoid.
  const named = first.issues.map((i) => i.split(':')[1]).filter(Boolean);
  const note = named.length
    ? `(Say that again without mentioning ${named.join(', ')}: they are not part of this scene. Mention only people and places from the scene card.)`
    : '(Say that again, in character, without talking about AI, prompts or the game.)';
  const said = r.ok ? (r.json as Reply).say : '';
  const second = checkReply(
    ctx.game,
    npc,
    ctx.actor.id,
    await ask([...messages, { role: 'assistant', content: said }, { role: 'user', content: note }]),
    playerLine,
    menu,
  );
  return { ...second, issues: [...first.issues, 'retried', ...second.issues] } as unknown as Json;
}

/** Dropped lines worth one retry: inventions, leaks, meta talk, another speaker's turn. */
const RETRYABLE = /^(invented-|unknown-person|meta|wrong-speaker)/;

/** Turn a provider result into a usable, checked reply (or the reasons it can't be used). */
export function checkReply(game: Game, npc: Id, player: Id, r: CompleteResult, playerLine: string | null = null, menu: MenuItem[] = []): Voiced {
  let reply: Reply | undefined;
  if (r.ok) reply = r.json as unknown as Reply;
  else if (r.error.kind === 'schema' && r.partial && checkSchema(CORE_SCHEMA, r.partial).length === 0) {
    // Only the offer or wish was broken: keep the line without them.
    const { do: _d, wish: _w, ...rest } = r.partial as unknown as Reply;
    reply = rest;
  }
  if (!reply) return { issues: [`model:${r.ok ? 'empty' : r.error.kind}`] };
  // The age guard covers the model's lines too: nothing romantic toward or from anyone under 18.
  if (reply.intent === 'flirt' && !game.romanceAllowed(player, npc)) return { issues: ['romance-guard'] };
  const ctx = lineContext(game, npc, player, playerLine);
  const checked = checkLine(reply.say, ctx);
  const issues = checked.issues.map(describeIssue);
  if (!checked.text) return { issues: issues.length ? issues : ['empty'] };
  const picked = menu.find((m) => m.n === reply.do);
  // A wish is shown and remembered, so it gets the same check as a line: nothing invented.
  const wishText = typeof reply.wish === 'string' ? reply.wish.trim().replace(/[.!]+$/, '') : '';
  const wishChecked = wishText ? checkLine(wishText, ctx) : null;
  const wish = wishChecked?.text && !wishChecked.issues.some((i) => i.word) ? wishChecked.text : undefined;
  if (wishChecked && !wish) issues.push(...wishChecked.issues.map((i) => `wish-${describeIssue(i)}`));
  return {
    reply: { ...reply, say: checked.text },
    issues,
    ...(picked ? { offer: { key: picked.key, label: picked.label } } : {}),
    ...(wish ? { wish } : {}),
  };
}

/**
 * Ask the model for the player's three suggested lines, after the other person's line is shown. The same system
 * message and history as a reply (so the server's prompt cache covers it) and a short last message. Undefined: no
 * model, or nothing usable came back (written suggestions are used).
 */
async function suggestFor(ctx: ActionCtx): Promise<Json | undefined> {
  const provider = providerFor(ctx.game.content);
  if (!provider || !provider.settings.enabled) return undefined;
  const g = ctx.game;
  const npc = ctx.target!.id;
  const player = ctx.actor.id;
  const turn = turnDeadline();
  const r = await turn
    .race(
      provider.complete({
        messages: buildMessages(g, npc, player, null, SUGGEST_NOW),
        schema: SUGGEST_SCHEMA,
        schemaName: 'suggest',
        maxTokens: 160,
        signal: turn.signal,
      }),
    )
    .finally(turn.done);
  return r.ok ? (checkSuggestions(g, npc, player, r.json) as unknown as Json) : undefined;
}

/** The model's suggestions, each through the line check (nothing invented); what doesn't pass is left out. */
export function checkSuggestions(game: Game, npc: Id, player: Id, json: unknown): Suggestion[] {
  const { suggest = [], suggest_as = [] } = (json ?? {}) as { suggest?: string[]; suggest_as?: string[] };
  const lastPlayer = [...(activeTalk(game)?.lines ?? [])].reverse().find((l) => l.by === player)?.text ?? null;
  const ctx = lineContext(game, npc, player, lastPlayer);
  return suggest
    .map((text, i) => ({ text: checkLine(text, ctx).text ?? '', intent: (suggest_as[i] ?? 'chat') as Intent }))
    .filter((s) => s.text && s.text.length <= 140 && (!isSketchCallback(s.text) || canRecallSketch(game, npc, player)));
}

export const asVoiced = (prepared: unknown): Voiced | undefined => prepared as Voiced | undefined;

/** The other person's line: the model's, checked, or a written one. Either way it records what the check found. */
export function npcLine(npc: Id, voiced: Voiced | undefined, written: () => string): Omit<TalkLine, 't'> {
  const issues = voiced?.issues.length ? voiced.issues : undefined;
  if (voiced?.reply) return { by: npc, text: voiced.reply.say, tone: voiced.reply.tone, source: 'ai', ...(issues ? { issues } : {}) };
  return { by: npc, text: written(), source: 'template', ...(issues ? { issues } : {}) };
}

/**
 * What they suggest or wish for, settled by the engine now: an offer stands only if the option is still enabled;
 * otherwise, like any off-menu wish, it becomes a note and a memory.
 */
export function settleOffer(game: Game, npc: Id, player: Id, voiced: Voiced | undefined): Pick<TalkLine, 'offer' | 'wish'> {
  if (!voiced?.reply) return {};
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  let wish = voiced.wish;
  if (voiced.offer) {
    const opt = game.options(player).find((o) => o.key === voiced.offer!.key);
    if (opt?.enabled) return { offer: { key: opt.key, label: opt.label } };
    wish = `${lower(voiced.offer.label)}${opt?.reason ? ` (${lower(opt.reason).replace(/\.$/, '')})` : ''}`;
  }
  if (!wish) return {};
  game.remember(npc, [player], `Wished: ${wish}.`, { kind: 'wish', salience: 3 });
  return { wish };
}

// ---- written lines ---------------------------------------------------------------------------------

function vars(game: Game, npc: Id): Record<string, string> {
  return game.vars(npc);
}

function greetingKey(game: Game, npc: Id, player: Id): string {
  if (!knows(game, npc, player)) return 'talk.greet.stranger';
  // A broken promise comes up first (T-301).
  const broken = unsettled(game, npc, player).at(-1);
  if (broken) return `talk.greet.unsettled.${broken.kind}`;
  if (game.axis(npc, player, AXES.tension) >= 30) return 'talk.greet.tense';
  if (game.axis(npc, player, AXES.affection) >= 25) return 'talk.greet.friend';
  return 'talk.greet.known';
}

export function writtenSuggestions(game: Game, npc: Id, player: Id): Suggestion[] {
  if (!activeTalk(game)?.lines.some((line) => line.by === player)) {
    const visit = visitAt(game);
    const memory = visitMemory(game, npc, player);
    const opening = sketchOpening(game, npc, player) ?? (memory ? [memory.callback, dayQuestion] : visit ? [visit.question, dayQuestion] : undefined);
    if (opening) return opening.map((text) => ({ text, intent: guessIntent(text) }));
  }
  const v = vars(game, npc);
  const pool: Intent[] = ['ask', 'chat', 'joke'];
  if (game.axis(npc, player, AXES.tension) > 0) pool[2] = 'apologize';
  else if (game.derived(npc, 'mood') < 45) pool[2] = 'comfort';
  return pool.map((intent) => ({ intent, text: game.text(`talk.suggest.${intent}`, v) }));
}

function writtenReply(game: Game, npc: Id, intent: Intent, outcome: Outcome): string {
  if (intent === 'leave') return say(game, 'talk.bye.plain', vars(game, npc), { who: npc });
  const bucket = outcome === 'great' || outcome === 'good' ? 'good' : outcome;
  // Their own words if their voice sheet has them, else lines that fit their mood, the stage and the place (T-1002),
  // about something real (T-1003): news they know, what they want, the weather.
  const salt = String(activeTalk(game)?.lines.length ?? 0);
  const topics = chatTopics(game, npc, game.world.playerId).filter((t) => !t.aboutListener);
  const topic = pickTopic(topics, diceFor(game, `topic|${npc}|${salt}`).next());
  const line = say(game, `talk.reply.${intent}.${bucket}`, { ...vars(game, npc), topic: topic?.text ?? 'this and that' }, { who: npc }, salt);
  if (topic && line.includes(topic.text)) topic.used?.(game);
  return line;
}

// ---- the flow --------------------------------------------------------------------------------------

/**
 * A line in the conversation. `suggestions`: the player's next options; 'model' when the line came from the model,
 * so its suggestions come from a second request (`talk.suggest`) the UI runs right after.
 */
export function sayLine(game: Game, line: Omit<TalkLine, 't'>, suggestions?: Suggestion[] | 'model'): void {
  if (suggestions === 'model') game.emit('talk.line', { line: { ...line, t: game.world.time }, suggestions: null, suggesting: true });
  else game.emit('talk.line', { line: { ...line, t: game.world.time }, suggestions: suggestions ?? null });
}

/** Quote the visible sale menu, including prices a broke shopper can still read. */
function pastryReply(ctx: ActionCtx, words: string) {
  if (!/\bpastr(?:y|ies)\b/i.test(words) || !/least|cheap|lowest/i.test(words)) return;
  const g = ctx.game;
  let cheapest: { label: string; price: number } | undefined;
  for (const option of g.options(ctx.actor.id, { action: 'core-life.buy' })) {
    const item = g.content.items.get(option.variant?.replace(/^cash:/, '') ?? '');
    if (item?.tags.includes('pastry') && item.price !== undefined && (!cheapest || item.price < cheapest.price))
      cheapest = { label: item.label, price: item.price };
  }
  let line = 'I don’t see any pastries for sale here.';
  if (cheapest) {
    const item = cheapest.label.toLowerCase();
    line = isBusy(ctx.target!, g.world.time)
      ? `Our cheapest is the ${item}. It’s ${money(cheapest.price)}.`
      : `The menu says the ${item} is ${money(cheapest.price)}. That’s the lowest I see.`;
  }
  return { line, next: ['Thanks for checking.', dayQuestion] };
}

/** The player says `text` (doing `intent`); the other person answers (model reply or written line). */
function exchange(ctx: ActionCtx, text: string, intent: Intent): void {
  const g = ctx.game;
  const a = ctx.actor.id;
  const npc = ctx.target!.id;
  if (activeTalk(g)?.with !== npc || g.char(npc).location !== ctx.actor.location) return;
  const voiced = asVoiced(ctx.prepared);
  const reply = voiced?.reply;
  // A typed line's intent comes from the model when it answered, otherwise from its words.
  let effective = intent;
  if (effective === 'flirt' && !g.romanceAllowed(a, npc)) effective = 'rude';
  const previous = activeTalk(g)?.lines.at(-1)?.text;
  const sketch = sketchExchange(g, npc, a, text, previous);
  const visit = text === tableQuestion ? previousTable(g, npc, a) : undefined;
  const opening = activeTalk(g)?.lines[0];
  const remembered = visit && opening?.tableVisit === visit.id ? visit : undefined;
  const authored = remembered
    ? { line: remembered.answer, next: [dayQuestion, 'See you later.'] }
    : (sketch ?? pastryReply(ctx, text) ?? visitReply(g, npc, a, text));
  sayLine(g, { by: a, text, intent: effective, source: 'player' });
  // The engine owns the outcome: from the model's tone (capped by receptiveness) when it answered, else a roll.
  const p = receptiveness(g, g.char(npc), ctx.actor) + intentBonus(g, npc, a, effective);
  const outcome = reply ? outcomeOf(reply.tone, p, effective) : effective === 'rude' ? 'bad' : rollOutcome(g, p);
  g.relate(npc, a, boundExchange(effectOf(effective, outcome)));
  both(g, a, npc, { [AXES.familiarity]: outcome === 'bad' ? 0.5 : 1.5 });
  g.addStats(a, { 'need.social': outcome === 'bad' ? 1 : 3, 'skill.charisma': 0.2 });
  if (effective === 'promise' && outcome !== 'bad') g.remember(npc, [a], `${ctx.actor.name} promised: "${text}"`, { kind: 'promise', salience: 4 });
  if (effective === 'rude') {
    g.remember(npc, [a], `${ctx.actor.name} was rude to me at ${ctx.place.name}.`, { kind: 'conflict', salience: 4 });
    // News that travels (T-303): one fact per day of rudeness between them.
    const today = Math.floor(g.world.time / 1440);
    addFact(
      g,
      {
        id: `rude:${a}:${npc}:${today}`,
        about: [a, npc],
        text: `${ctx.actor.name} was rude to ${g.char(npc).name} at ${ctx.place.name}.`,
        kind: 'event',
        juicy: 3,
      },
      [npc],
    );
  }
  // An argument, for the pair's shared history (T-302): rudeness, or a bad exchange when it's already tense.
  if (effective === 'rude' || (outcome === 'bad' && g.axis(npc, a, AXES.tension) >= 20)) noteBeat(g, a, npc, 'argument', { place: ctx.place.id });
  if (sketch?.remember && !g.memoriesOf(npc, a).some((m) => m.kind === 'talk:sketch'))
    g.remember(npc, [a], `${ctx.actor.name} asked me about my sketch: "${text}"`, { kind: 'talk:sketch', salience: 4 });
  sayLine(
    g,
    {
      ...npcLine(npc, voiced, () => authored?.line ?? writtenReply(g, npc, effective, outcome)),
      ...settleOffer(g, npc, a, voiced),
      ...(remembered && opening?.offer ? { offer: opening.offer } : {}),
    },
    reply ? 'model' : (authored?.next.map((text) => ({ text, intent: guessIntent(text) })) ?? writtenSuggestions(g, npc, a)),
  );
  // The player said goodbye (a typed line): that's the end, as with the Leave button.
  if (effective === 'leave') endTalk(g, 'left');
  // They may walk off, but only when the engine agrees: they're working, it's tense, or that went badly.
  else if (reply?.intent === 'leave' && (isBusy(g.char(npc), g.world.time) || g.axis(npc, a, AXES.tension) >= 20 || outcome === 'bad'))
    endTalk(g, 'they-left');
}

/** End the conversation: both remember it. */
export function endTalk(game: Game, reason: 'left' | 'they-left' | 'apart' | 'idle'): void {
  const talk = activeTalk(game);
  if (!talk) return;
  const player = game.world.playerId;
  const npc = talk.with;
  const mine = talk.lines.filter((l) => l.by === player);
  if (mine.length) {
    const intents = [...new Set(mine.map((l) => l.intent).filter((i): i is Intent => !!i && i !== 'chat' && i !== 'leave'))];
    const about = intents.length ? ` (${intents.map((i) => INTENT_WORDS[i]).join(', ')})` : '';
    const place = game.place(talk.place).name;
    game.remember(player, [npc], `Talked with ${game.displayName(player, npc)} at ${place}${about}.`, { kind: 'talk', salience: 2 });
    game.remember(npc, [player], `Talked with ${game.displayName(npc, player)} at ${place}${about}.`, { kind: 'talk', salience: 2 });
  }
  // Whatever was unsettled between them has had its chance to come up.
  if (talk.lines.some((l) => l.by === npc)) airPromises(game, npc, player);
  game.emit('talk.end', { reason });
}

const INTENT_WORDS: Record<Intent, string> = {
  chat: 'small talk',
  ask: 'questions',
  joke: 'jokes',
  comfort: 'comfort',
  flirt: 'flirting',
  apologize: 'an apology',
  promise: 'a promise',
  rude: 'rudeness',
  leave: 'goodbye',
};

const REPLY_BUTTONS: { key: Exclude<Intent, 'flirt' | 'rude' | 'leave' | 'chat'>; label: string }[] = [
  { key: 'ask', label: 'Ask' },
  { key: 'joke', label: 'Joke' },
  { key: 'comfort', label: 'Comfort' },
  { key: 'apologize', label: 'Apologize' },
  { key: 'promise', label: 'Promise' },
];

const inTalkWith = (ctx: ActionCtx) => !!ctx.target && activeTalk(ctx.game)?.with === ctx.target.id && ctx.actor.isPlayer === true;

/** Register both entry points with the same engine checks and consequence. */
export function registerSharedActivity(
  api: ModApi,
  kind: string,
  describe: (
    game: Game,
    o: ActionOption,
  ) => Pick<SharedActivity, 'label' | 'price' | 'illustration' | 'icon' | 'soloAction'> & { minutes?: number; timeLabel?: string },
  def: Omit<ActionDef, 'id' | 'category' | 'target' | 'listed'>,
) {
  for (const route of ['scene', 'talk']) {
    api.action({
      ...def,
      id: route + '.' + kind,
      explicitTarget: route === 'scene',
      category: 'Talk',
      target: 'character',
      listed: false,
      visible: (c) => {
        if (!c.actor.isPlayer || !c.target || c.target.activity) return false;
        const canApproach = route === 'talk' ? inTalkWith(c) : !activeTalk(c.game) && !c.world.flags.story;
        return canApproach && (def.visible?.(c) ?? true);
      },
    });
  }
  api.panel({
    id: kind + '.shared-choices',
    slot: SLOTS.activities,
    render(g, { viewer, subject }) {
      const action = (subject ? 'talk.' : 'scene.') + kind;
      const opts = g.options(viewer, { action }).filter((o) => o.target && (!subject || o.target === subject));
      const choices = new Map<string, SharedActivity>();
      for (const o of opts) {
        const id = kind + (o.variant ? '|' + o.variant : '');
        let choice = choices.get(id);
        if (!choice) {
          choice = { id, minutes: o.minutes, ...describe(g, o), companions: [] };
          choices.set(id, choice);
        }
        choice.companions.push({
          who: o.target!,
          name: g.displayName(viewer, o.target!),
          key: o.key,
          enabled: o.enabled,
          reason: o.reason,
        });
      }
      return choices.size
        ? {
            blocks: [
              {
                type: 'activities',
                place: g.place(g.player.location).name,
                companion: subject ? g.displayName(viewer, subject) : undefined,
                choices: [...choices.values()],
              },
            ],
          }
        : null;
    },
  });
}

export function registerTalk(api: ModApi): void {
  api.event<{ with: Id; place: Id; by?: Id }>({
    id: 'talk.start',
    reduce(world, d) {
      world.flags.talk = {
        with: d.with,
        ...(d.by ? { by: d.by } : {}),
        place: d.place,
        started: world.time,
        last: world.time,
        lines: [],
        suggestions: [],
      } satisfies Talk as unknown as Json;
    },
    describe: (d, world) =>
      d.by === d.with
        ? `${world.characters[d.with]?.name ?? d.with} came over to talk.`
        : `Started talking with ${world.characters[d.with]?.name ?? d.with}.`,
  });
  api.event<{ line: TalkLine; suggestions: Suggestion[] | null; suggesting?: boolean }>({
    id: 'talk.line',
    lines: (d) => [d.line.text],
    reduce(world, d) {
      const talk = world.flags.talk as unknown as Talk | undefined;
      if (!talk) return;
      talk.lines.push(d.line);
      if (talk.lines.length > MAX_LINES) talk.lines.splice(0, talk.lines.length - MAX_LINES);
      talk.last = world.time;
      if (d.suggesting) {
        talk.suggestions = [];
        talk.suggesting = true;
      } else if (d.suggestions) {
        talk.suggestions = d.suggestions;
        delete talk.suggesting;
      }
    },
    describe: (d, world) => `${world.characters[d.line.by]?.name ?? d.line.by}: ${d.line.text}`,
  });
  api.event<{ suggestions: Suggestion[]; source: 'ai' | 'template' }>({
    id: 'talk.suggestions',
    noise: true,
    reduce(world, d) {
      const talk = world.flags.talk as unknown as Talk | undefined;
      if (!talk) return;
      talk.suggestions = d.suggestions;
      delete talk.suggesting;
    },
  });
  api.event<{ reason: string }>({
    id: 'talk.end',
    reduce(world) {
      const talk = world.flags.talk as unknown as Talk | undefined;
      if (!talk) return;
      const past = ((world.flags['talk.past'] as unknown as PastTalk[] | undefined) ?? []).concat({
        with: talk.with,
        place: talk.place,
        started: talk.started,
        ended: world.time,
        lines: talk.lines,
      });
      world.flags['talk.past'] = past.slice(-MAX_PAST) as unknown as Json;
      delete world.flags.talk;
    },
  });

  const npcHere = (ctx: ActionCtx) => !!ctx.target && !ctx.target.isPlayer && !ctx.target.activity;

  api.action({
    id: 'talk.start',
    label: (ctx) => `Talk with ${ctx.game.displayName(ctx.actor.id, ctx.target!.id)}`,
    category: 'Social',
    description: 'Open a conversation: say what you like.',
    target: 'character',
    visible: (ctx) => npcHere(ctx) && ctx.actor.isPlayer === true && !activeTalk(ctx.game),
    minutes: 1,
    prepare: async (ctx) =>
      newTableVisit(ctx.game, ctx.target!.id, ctx.actor.id)
        ? undefined
        : voice(
            ctx,
            null,
            !knows(ctx.game, ctx.target!.id, ctx.actor.id)
              ? 'A stranger comes over to talk to you. React naturally.'
              : unsettled(ctx.game, ctx.target!.id, ctx.actor.id).length
                ? // The engine knows it's on their mind (T-301); the model only finds the words.
                  'The player comes over to talk to you. Something is unsettled between you (see "Unsettled"): bring it up in this line, in your own words and in character.'
                : 'The player comes over to talk to you. Greet them.',
          ),
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const npc = ctx.target!.id;
      const voiced = asVoiced(ctx.prepared);
      g.emit('talk.start', { with: npc, place: ctx.place.id });
      noteTalk(g, npc, a);
      const visit = newTableVisit(g, npc, a);
      if (visit) {
        if (visit.name === 'checkers') {
          g.setRelFlag(a, npc, 'checkersRematch', true);
          g.setRelFlag(npc, a, 'checkersRecall', null);
        }
        const available = g.options(a).some((o) => o.key === visit.key && o.enabled);
        const offer = available ? { key: visit.key, label: 'Play a ' + visit.name + ' rematch' } : undefined;
        const line = npcLine(npc, undefined, () => visit.line + (offer ? ' Fancy another game?' : ''));
        sayLine(
          g,
          { ...line, tableVisit: visit.id, ...(offer ? { offer } : {}) },
          [tableQuestion, dayQuestion].map((text) => ({ text, intent: 'ask' })),
        );
        g.setRelFlag(npc, a, 'talk.lastTableVisit', visit.id);
        return;
      }
      const recall = g.rel(npc, a).flags.checkersRecall;
      if (typeof recall === 'string' && ctx.place.tags.includes('cafe')) {
        sayLine(
          g,
          npcLine(npc, undefined, () => recall),
          writtenSuggestions(g, npc, a),
        );
        g.setRelFlag(npc, a, 'checkersRecall', null);
        g.setRelFlag(a, npc, 'checkersRematch', true);
        return;
      }
      sayLine(
        g,
        { ...npcLine(npc, voiced, () => say(g, greetingKey(g, npc, a), vars(g, npc), { who: npc })), ...settleOffer(g, npc, a, voiced) },
        voiced?.reply ? 'model' : writtenSuggestions(g, npc, a),
      );
    },
  });

  const replyAction = (def: Omit<ActionDef, 'category' | 'target' | 'listed' | 'minutes'> & { minutes?: ActionDef['minutes'] }): ActionDef => ({
    category: 'Talk',
    target: 'character',
    listed: false,
    minutes: 2,
    ...def,
  });

  registerSharedActivity(
    api,
    'activity',
    (g, o) => {
      const a = cafeActivities.find((a) => a.key === o.variant)!;
      return {
        label: a.title,
        icon: a.icon,
        illustration: a.key,
        minutes: a.minutes,
        ...(a.key === 'game' && g.content.actions.has('activities.checkers')
          ? { timeLabel: `${a.minutes} min quick · board from ${BOARD_SETUP_MINUTES} min` }
          : {}),
        price: a.cost ? '€' + a.cost : 'Free',
        ...(a.key === 'game' ? { soloAction: 'activities.practice-checkers' } : {}),
      };
    },
    {
      label: 'Shared activities',
      visible: (c) => c.place.tags.includes('cafe'),
      variants: () => cafeActivities,
      minutes: (c) =>
        c.variant?.key === 'game' && c.game.content.actions.has('activities.checkers')
          ? 0
          : cafeActivities.find((a) => a.key === c.variant?.key)!.minutes,
      available: cafeActivityAvailable,
      start(c) {
        endTalk(c.game, 'left');
        if (c.variant?.key !== 'game' || !c.game.content.actions.has('activities.checkers')) reserveCafeBreak(c);
      },
      perform: shareCafeActivity,
    },
  );
  registerSharedActivity(
    api,
    'chess',
    () => ({
      label: 'Play chess',
      icon: '♞',
      price: 'Free',
      timeLabel: `${BOARD_SETUP_MINUTES} min to start + 2 min/round`,
      soloAction: 'activities.practice-chess',
    }),
    {
      label: 'Play chess',
      timeNote: 'to start + 2 min/round',
      minutes: BOARD_SETUP_MINUTES,
      visible: (c) => c.game.content.actions.has('activities.local-chess') && (c.place.tags.includes('cafe') || c.place.tags.includes('library')),
      available: (c) => c.game.isOpen(c.place) || 'This venue is closed.',
      start(c) {
        endTalk(c.game, 'left');
        holdFor(c.game, c.target!.id, c.place.id, BOARD_SETUP_MINUTES + 1);
      },
      perform: (c) => startBoard(c.game, c.target!.id, chessRules),
    },
  );
  registerSharedActivity(
    api,
    'visit',
    (g) => {
      const v = visitAt(g)!;
      return { label: v.label, icon: v.icon, illustration: v.key, price: 'Free' };
    },
    {
      label: 'Spend time together',
      variants: (c) => {
        const v = visitAt(c.game);
        return v ? [{ key: v.key, label: v.label + ' · No charge' }] : [];
      },
      available: (c) => c.game.isOpen(c.place) || 'This place is closed.',
      minutes: (c) => visitAt(c.game)!.minutes,
      start(c) {
        endTalk(c.game, 'left');
        holdFor(c.game, c.target!.id, c.place.id, visitAt(c.game)!.minutes + 1);
      },
      perform(c) {
        const v = visitAt(c.game)!;
        c.game.addStats(c.actor.id, { 'need.fun': 3, 'need.social': 3 });
        both(c.game, c.actor.id, c.target!.id, { [AXES.familiarity]: 1 });
        c.game.narrate(v.outcome);
        c.game.remember(c.target!.id, [c.actor.id], v.outcome.replace(/^You /, c.actor.name + ' and I '), { kind: 'visit:' + v.key, salience: 3 });
      },
    },
  );
  api.on('move', (_event, g) => {
    const t = activeTalk(g);
    if (t && (g.player.location !== t.place || g.char(t.with).location !== t.place)) {
      g.narrate(`You and ${g.displayName(g.player.id, t.with)} are no longer in the same place.`, 'info');
      endTalk(g, 'apart');
    }
  });

  // A remembered sketch is an authored callback. The model cannot confer a memory.
  const voicePlayerLine = async (ctx: ActionCtx, words: string) =>
    isSketchCallback(words) || (words === tableQuestion && activeTalk(ctx.game)?.lines[0]?.tableVisit) ? undefined : voice(ctx, words, '');
  // Suggested lines and reply buttons.
  api.action(
    replyAction({
      id: 'talk.say',
      label: 'Say',
      visible: inTalkWith,
      variants(ctx) {
        const talk = activeTalk(ctx.game)!;
        return [
          ...talk.suggestions.map((s, i) => ({ key: `s${i}`, label: s.text, category: 'Suggested', data: { text: s.text, intent: s.intent } })),
          ...REPLY_BUTTONS.map((b) => spokenOption(ctx, b.key, b.key, b.label)),
        ];
      },
      available(ctx) {
        const k = ctx.variant!.key;
        if (k === 'apologize' && ctx.game.axis(ctx.target!.id, ctx.actor.id, AXES.tension) <= 0) return 'Nothing to apologize for.';
        if (k === 'promise' && !knows(ctx.game, ctx.actor.id, ctx.target!.id)) return 'You barely know each other.';
        return true;
      },
      prepare: (ctx) => voicePlayerLine(ctx, lineFor(ctx, intentFor(ctx))),
      perform: (ctx) => exchange(ctx, lineFor(ctx, intentFor(ctx)), intentFor(ctx)),
    }),
  );

  api.action(
    replyAction({
      id: 'talk.flirt',
      label: 'Flirt',
      variants: (ctx) => [spokenOption(ctx, '', 'flirt', 'Flirt')],
      romantic: true,
      visible: inTalkWith,
      prepare: (ctx) =>
        voice(ctx, lineFor(ctx, 'flirt'), 'The player is flirting with you. React as your character would, given how you feel about them.'),
      perform: (ctx) => exchange(ctx, lineFor(ctx, 'flirt'), 'flirt'),
    }),
  );

  api.action(
    replyAction({
      id: 'talk.type',
      label: 'Say',
      visible: inTalkWith,
      input: { label: 'Say something', placeholder: 'Type what you say…', maxLength: 200 },
      prepare: (ctx) => voicePlayerLine(ctx, ctx.input!),
      perform(ctx) {
        exchange(ctx, ctx.input!, asVoiced(ctx.prepared)?.reply?.heard ?? guessIntent(ctx.input!));
      },
    }),
  );

  api.action(
    replyAction({
      id: 'talk.leave',
      label: 'Leave',
      minutes: 1,
      visible: inTalkWith,
      prepare: (ctx) => voice(ctx, lineFor(ctx, 'leave'), 'The player is leaving. Say goodbye in one short line.'),
      perform(ctx) {
        const g = ctx.game;
        const npc = ctx.target!.id;
        sayLine(g, { by: ctx.actor.id, text: lineFor(ctx, 'leave'), intent: 'leave', source: 'player' });
        sayLine(
          g,
          npcLine(npc, asVoiced(ctx.prepared), () =>
            say(g, g.axis(npc, ctx.actor.id, AXES.affection) >= 10 ? 'talk.bye.good' : 'talk.bye.plain', vars(g, npc), { who: npc }),
          ),
          [],
        );
        endTalk(g, 'left');
      },
    }),
  );

  // The player's suggested lines after a model line: a second request the UI runs by itself (T-207).
  api.action({
    id: 'talk.suggest',
    label: 'Think of what to say',
    category: 'Talk',
    target: 'character',
    auto: true,
    minutes: 0,
    visible: (ctx) => inTalkWith(ctx) && activeTalk(ctx.game)!.suggesting === true,
    prepare: suggestFor,
    perform(ctx) {
      const g = ctx.game;
      const a = ctx.actor.id;
      const npc = ctx.target!.id;
      const got = (ctx.prepared as Suggestion[] | undefined) ?? [];
      const ok = got.filter((x) => x.intent !== 'flirt' || g.romanceAllowed(a, npc)).slice(0, 3);
      if (ok.length && canRecallSketch(g, npc, a) && activeTalk(g)?.lines.length === 1) {
        const [callback] = sketchOpening(g, npc, a)!;
        if (!ok.some((s) => isSketchCallback(s.text))) ok.unshift({ text: callback!, intent: 'ask' });
        ok.splice(3);
      }
      g.emit('talk.suggestions', ok.length ? { suggestions: ok, source: 'ai' } : { suggestions: writtenSuggestions(g, npc, a), source: 'template' });
    },
  });

  // Conversations end when someone walks off, or nobody says anything for a while.
  api.system({
    id: 'talk.timeout',
    every: 15,
    run(game) {
      const talk = activeTalk(game);
      if (!talk) return;
      const npc = game.world.characters[talk.with];
      const here = game.player.location;
      if (!npc || npc.location !== here || here !== talk.place) endTalk(game, 'apart');
      else if (game.world.time - talk.last > IDLE_MINUTES) endTalk(game, 'idle');
    },
  });

  api.panel({
    id: 'talk.dialog',
    slot: SLOTS.dialog,
    order: 10,
    render: renderDialog,
    // Asked often (is a conversation open?): without rendering, which would ask for their face (B-016).
    open: (game, ctx) => !!activeTalk(game) && ctx.viewer === game.world.playerId,
  });

  writtenLines(api);
}

/**
 * The player's words for a suggestion or button. Picked without the RNG (by how far the conversation has got), so
 * `prepare` and `perform` see the same line.
 */
function spokenOption(ctx: ActionCtx, key: string, intent: Intent, description: string) {
  const text = lineFor(ctx, intent);
  return { key, label: text, description, category: 'Reply', data: { text, intent } };
}

function lineFor(ctx: ActionCtx, intent: Intent): string {
  const data = ctx.variant?.data as { text?: string } | undefined;
  if (typeof data?.text === 'string') return data.text;
  return stableText(ctx.game, `talk.player.${intent}`, vars(ctx.game, ctx.target!.id), activeTalk(ctx.game)?.lines.length ?? 0);
}

/** The same line for the label and the turn (no dice), skipping lines said in the last two days while others remain. */
function stableText(game: Game, id: string, v: Record<string, string>, salt: number): string {
  const variants = game.content.texts.get(id)?.variants ?? [];
  return variants.length ? freshPick(variants, v, game.recentLines(), (salt % variants.length) / variants.length) : `[missing text: ${id}]`;
}

function intentFor(ctx: ActionCtx): Intent {
  return ((ctx.variant?.data as { intent?: Intent } | undefined)?.intent ?? 'chat') as Intent;
}

// ---- the dialog panel ---------------------------------------------------------------------------------

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Who said a line, for the transcript; none for narration that opens with their name (B-009). */
export function speakerLabel(game: Game, viewer: Id, l: { by: Id; text: string }): string {
  if (l.by === viewer) return 'You';
  const name = game.displayName(viewer, l.by);
  return l.text.startsWith(name) ? '' : name;
}

function renderDialog(game: Game, ctx: { viewer: Id }): Panel | null {
  const talk = activeTalk(game);
  if (!talk || ctx.viewer !== game.world.playerId) return null;
  const npc = talk.with;
  const name = game.displayName(ctx.viewer, npc);
  const opts = game.options(ctx.viewer).filter((o) => o.target === npc && o.actionId.startsWith('talk.'));
  const btn = (o: (typeof opts)[number]) => ({
    label: o.label,
    key: o.key,
    enabled: o.enabled,
    reason: o.reason,
    minutes: o.minutes,
    timeNote: o.timeNote,
  });
  // Who you're with, how they seem, and the time passing as you talk (T-1204).
  const mood = game.content.derived.get('mood');
  const moodText = mood?.describe ? `Seems ${mood.describe(game.derived(npc, 'mood'))}.` : undefined;
  const spent = game.world.time - talk.started;
  const blocks: PanelBlock[] = [
    {
      type: 'person',
      who: npc,
      name: capital(name),
      // Initials only once you know their name.
      ...(name === game.char(npc).name
        ? {
            initials: name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join(''),
          }
        : {}),
      ...(game.avatarOf(npc) ? { pic: game.avatarOf(npc) } : {}),
      ...(moodText ? { mood: moodText } : {}),
      clock: fmtClock(game.world.time),
      note: spent > 0 ? `Talking for ${fmtDuration(spent)}` : 'Just started',
    },
    {
      type: 'lines',
      lines: talk.lines.map((l) => ({
        speaker: speakerLabel(game, ctx.viewer, l),
        text: l.text,
        me: l.by === ctx.viewer,
        note: l.wish ? `would like to: ${l.wish}` : l.source === 'template' ? 'written line' : undefined,
      })),
    },
  ];
  // Their latest suggestion, while it is still possible.
  const offer = [...talk.lines].reverse().find((l) => l.by === npc)?.offer;
  const offered = offer && game.options(ctx.viewer).find((o) => o.key === offer.key && o.enabled);
  if (offered)
    blocks.push({ type: 'actions', label: `${capital(name)} suggests`, actions: [{ ...btn(offered), label: offer!.label, invited: true }] });
  const suggested = opts.filter((o) => o.actionId === 'talk.say' && o.variant?.startsWith('s'));
  if (suggested.length) blocks.push({ type: 'actions', label: 'Say', actions: suggested.slice(0, 2).map(btn) });
  else if (talk.suggesting) blocks.push({ type: 'text', text: 'Thinking of what you might say…', tone: 'muted' });
  const sharedChoices: SharedActivity[] = [];
  for (const panel of game.panels(SLOTS.activities, { viewer: ctx.viewer, subject: npc })) {
    for (const block of panel.blocks)
      if (block.type === 'activities') {
        const choices = block.choices
          .map((a) => ({ ...a, companions: a.companions.filter((c) => c.who === npc) }))
          .filter((a) => a.companions.length);
        sharedChoices.push(...choices);
      }
  }
  if (sharedChoices.length)
    blocks.push({ type: 'activities', place: game.place(game.player.location).name, companion: name, choices: sharedChoices });
  const typed = opts.find((o) => o.actionId === 'talk.type');
  if (typed)
    blocks.push({
      type: 'input',
      key: typed.key,
      label: typed.input!.label,
      placeholder: typed.input!.placeholder,
      maxLength: typed.input!.maxLength,
      submit: 'Say',
      minutes: typed.minutes,
      enabled: typed.enabled,
      reason: typed.reason,
    });
  const buttons = [
    ...suggested.slice(2),
    ...opts.filter((o) => o.actionId === 'talk.say' && !o.variant?.startsWith('s')),
    ...opts.filter((o) => o.actionId === 'talk.flirt'),
    ...opts.filter((o) => o.actionId === 'talk.leave'),
  ];
  blocks.push({
    type: 'actions',
    label: 'Replies',
    actions: buttons.map(btn),
    secondary: buttons.filter((o) => o.actionId !== 'talk.leave').map((o) => o.key),
  });
  // The suggestions request isn't them thinking: the line is already there.
  const waiting =
    game.pending?.target === npc && game.pending.actionId.startsWith('talk.') && game.pending.actionId !== 'talk.suggest'
      ? `${name} is thinking…`
      : undefined;
  return { title: `Talking with ${name}`, blocks, waiting };
}

// ---- written lines ---------------------------------------------------------------------------------

function writtenLines(api: ModApi): void {
  api.text('talk.greet.stranger', [
    '"Hi. Can I help you?"',
    '{Name} looks up. "Yes?"',
    '"Oh, hello." {They} wait{s} to see what you want.',
    '"Morning. Or afternoon. Whichever it is."',
    '{Name} glances over. "Sorry, do I know you?"',
    '"Hi there." A careful, friendly look.',
  ]);
  api.text('talk.greet.known', [
    '"Hey, you. What\'s up?"',
    '"Oh, hi again."',
    '"Hey. How are things?"',
    '"Oh, it\'s you! Hi."',
    '{Name} lifts a hand. "Hiya."',
    '"Look who it is."',
  ]);
  api.text('talk.greet.known.mood-high', ['"Hey! Isn\'t it a good day?"', '{Name} is grinning already. "Hi!"']);
  api.text('talk.greet.known.mood-low', ['"Oh. Hi." {They} sound{s} tired.', '{Name} manages a smile. "Hey. Long day."']);
  api.text('talk.greet.friend', [
    '"There you are! How are you doing?"',
    '"Hey! Good to see you."',
    '"Oh, perfect timing. Hi!"',
    '"Hey, you! I was hoping I\'d run into you."',
    '{Name} lights up. "Hi! Come here."',
    '"Finally, a friendly face."',
  ]);
  api.text('talk.greet.friend.stage-close', ['"There\'s my favourite person."', '{Name} hugs you hello.']);
  api.text('talk.greet.unsettled.meet', [
    '"Oh. You. I waited for you, you know."',
    '{Name} folds {their} arms. "So you didn\'t come. I waited."',
    '"I sat there for an hour, you know."',
    '{Name} doesn\'t smile. "You said you\'d come."',
    '"Did something happen? Because I waited."',
  ]);
  api.text('talk.greet.unsettled.repay', [
    '"Hey. About that money you owe me..."',
    '"So. Were you going to pay me back?"',
    '"Not to be awkward, but... the money?"',
    '{Name} clears {their} throat. "So, about what I lent you."',
    '"I could really use that money back, you know."',
  ]);
  api.text('talk.greet.unsettled.help', [
    '"I thought you were going to help me out. What happened?"',
    '"You said you\'d help. I ended up doing it on my own."',
    '{Name} gives you a long look. "I counted on you, you know."',
    '"So, the help you promised. Remember that?"',
    '"I kept a space for you. You never came."',
  ]);
  api.text('talk.greet.tense', [
    '"...What now?"',
    '"Oh. It\'s you."',
    '{Name} sighs. "Yes?"',
    '"What do you want?"',
    '{Name} barely looks up.',
    '"Make it quick."',
  ]);

  api.text('talk.suggest.ask', [
    'How long have you been around here?',
    "What do you do when you're not busy?",
    "What's good around here?",
    "What's the best thing about living here?",
    'Got any plans this week?',
    'Where would you go on a free afternoon?',
  ]);
  api.text('talk.suggest.chat', [
    'Nice place, this.',
    "How's your day going?",
    'Busy day?',
    "Quiet one today, isn't it?",
    'Good to see a familiar face.',
    'I needed a break. You?',
  ]);
  api.text('talk.suggest.joke', [
    "I'd tell you a joke about the weather, but it keeps changing.",
    'Is it me, or is this week a month long?',
    'My plants are doing better than I am. Barely.',
    "I've decided to be a morning person. Starting tomorrow. Probably.",
    'I tried to cook yesterday. The smoke alarm reviewed it.',
  ]);
  api.text('talk.suggest.apologize', [
    "About last time... I'm sorry.",
    'I think I owe you an apology.',
    "I've been thinking about what happened. Sorry.",
    "I didn't handle that well. I'm sorry.",
    'Can we start over?',
  ]);
  api.text('talk.suggest.comfort', [
    'You seem a bit down. Are you okay?',
    'Rough day?',
    'Want to talk about it?',
    'Is everything all right?',
    'You look like you could use a minute.',
  ]);

  api.text('talk.player.ask', [
    'So tell me about yourself.',
    'What keeps you busy these days?',
    'How did you end up here?',
    "What's the best thing that happened to you this week?",
    'Do you like it here?',
    'What would you be doing if you could do anything?',
  ]);
  api.text('talk.player.joke', [
    'You know what they say about this city? Neither do I. I just got here.',
    "I'm told I'm funny. The jury's still out.",
    "I'd tell you a chemistry joke, but I know I wouldn't get a reaction.",
    "I'm on a seafood diet. I see food, and then I panic about the price.",
    "My plants are thriving. I've never watered them. I'm scared to start now.",
  ]);
  api.text('talk.player.comfort', [
    "Hey. Whatever it is, you're handling it.",
    "If you want to talk about it, I'm listening.",
    "That sounds hard. I'm sorry.",
    "You don't have to be fine all the time, you know.",
    "Take your time. I'm not going anywhere.",
  ]);
  api.text('talk.player.apologize', [
    "I'm sorry about before.",
    'I was out of line. Sorry.',
    "I got that wrong. I'm sorry.",
    "I've been thinking about it, and I owe you an apology.",
    "That wasn't fair of me. Sorry.",
  ]);
  api.text('talk.player.promise', [
    "I'll be there next time, I promise.",
    "I won't forget. Promise.",
    'You can count on me this time.',
    "I'll make it up to you. I mean it.",
    "Next time, I'll be there. Early, even.",
  ]);
  api.text('talk.player.flirt', [
    "I have to say, you're the best part of this place.",
    'Is it just me, or is it easy talking to you?',
    "You've got a great laugh, you know that?",
    "I keep finding reasons to come back here. I think it's you.",
    'Is it warm in here, or is it just good company?',
  ]);
  api.text('talk.player.leave', [
    'I should get going. See you around.',
    "Anyway, I'll let you get on. Bye!",
    "I'd better be off. Good talking to you.",
    "Right, I'll leave you to it. Take care.",
    "I've kept you long enough. See you!",
    'I should make a move. This was nice.',
    "Okay, I'm off. Catch you later.",
    "Let's do this again. Bye for now.",
    "I'll get out of your way. See you soon.",
    'Time I was going. Take it easy.',
  ]);

  api.text('talk.reply.chat.good', [
    '"Yeah, it\'s not bad at all."',
    '"Ha, I know what you mean."',
    '"Honestly, pretty good so far."',
    '"Can\'t complain. Well, I can, but I won\'t."',
    '{Name} smiles. "It\'s better now, anyway."',
    '"Ha. Same here, honestly."',
    '{They} get{s} going about {topic}, and you let {them}.',
    'Somehow you end up on {topic}. {Name} has a lot to say.',
  ]);
  api.text('talk.reply.chat.good.mood-high', ['"Honestly? Best day in ages."', '{Name} is practically humming. "Good, really good."']);
  api.text('talk.reply.chat.meh', ['"Mm-hm."', '"I guess."', '"Sure."', '"Yeah."', '{Name} nods, half listening.', '"Mm. Could be."']);
  api.text('talk.reply.chat.meh.mood-low', ['"Mm. Sorry, I\'m not much company today."', '{Name} rubs {their} eyes. "Yeah."']);
  api.text('talk.reply.chat.bad', [
    '"Right." {They} look{s} away.',
    '"If you say so."',
    '"Is there something you wanted?"',
    '{Name} checks the time.',
    '"Mm." Nothing more.',
  ]);
  api.text('talk.reply.ask.good', [
    '"Oh, where do I start?" {They} tell{s} you a little about {their} week.',
    '"Not much to tell, but okay..." {They} warm{s} up as {they} talk{s}.',
    '"You really want to know? All right." {They} talk{s} for a while, and you listen.',
    "{Name} thinks about it, then tells you something you didn't expect.",
    '"Funny you should ask." {They} tell{s} you about {their} plans.',
    '"Honestly? Busy, but the good kind."',
    '"Honestly?" {They} tell{s} you about {topic}.',
    '{Name} ends up telling you all about {topic}.',
  ]);
  api.text('talk.reply.ask.meh', [
    '"This and that."',
    '"Oh, you know. Things."',
    '"Same as ever."',
    '{Name} shrugs. "Nothing exciting."',
    '"Work, mostly. You know how it is."',
  ]);
  api.text('talk.reply.ask.bad', [
    '"That\'s a bit personal."',
    '"Why do you want to know?"',
    '"I don\'t really talk about that."',
    '{Name} changes the subject.',
    '"Let\'s not."',
  ]);
  api.text('talk.reply.joke.good', [
    '{Name} laughs. "Okay, that was good."',
    '"Ha! Where did that come from?"',
    '{Name} snorts, then looks annoyed at having snorted.',
    '"Stop it. I\'m supposed to be serious today."',
    '{Name} laughs properly, head back.',
  ]);
  api.text('talk.reply.joke.meh', ['A polite smile.', '"...Sure."', '"Heh."', '{Name} smiles, just about.', '"Okay, okay."']);
  api.text('talk.reply.joke.bad', [
    '"Was that supposed to be funny?"',
    "{Name} doesn't laugh.",
    '"Not really the time."',
    '{Name} gives you a flat look.',
    '"Right. Hilarious."',
  ]);
  api.text('talk.reply.comfort.good', [
    '"Thanks. I mean it."',
    '{Name} lets out a breath. "Yeah. Thanks for asking."',
    '"I didn\'t know I needed someone to ask. Thank you."',
    '{Name}\'s shoulders drop a little. "It helps, talking."',
    '"You\'re kind. It\'s been a week."',
  ]);
  api.text('talk.reply.comfort.meh', [
    '"I\'m fine. Really."',
    '"It\'s nothing."',
    '"Just tired, I think."',
    '{Name} shrugs it off. "I\'ll be okay."',
    '"Don\'t worry about me."',
  ]);
  api.text('talk.reply.comfort.bad', [
    '"I don\'t need a pep talk."',
    '"I\'d rather not get into it."',
    '"You don\'t know anything about it."',
    '{Name} stiffens. "I\'m fine."',
    '"Please don\'t."',
  ]);
  api.text('talk.reply.flirt.good', [
    '{Name} grins. "Smooth."',
    '"Oh? Go on, then."',
    '{Name} laughs and looks away, pleased.',
    '"Careful. I might start believing you."',
    '"You\'re not so bad yourself."',
  ]);
  api.text('talk.reply.flirt.meh', [
    '"Ha. Okay."',
    '{Name} raises an eyebrow and lets it pass.',
    '"Is that so?"',
    '{Name} smiles, unreadable.',
    '"Nice try."',
  ]);
  api.text('talk.reply.flirt.bad', [
    '"Let\'s keep it friendly."',
    '"Uh. No."',
    '{Name} takes a step back.',
    '"I\'m not interested. Sorry."',
    '"That\'s not how I see us."',
  ]);
  api.text('talk.reply.apologize.good', [
    '"Thanks. Let\'s forget it."',
    '"Okay. Apology accepted."',
    '"I appreciate that. Really."',
    '{Name} nods slowly. "Okay. We\'re good."',
    '"Thank you for saying it."',
  ]);
  api.text('talk.reply.apologize.meh', ['"Fine."', '"Okay."', '"Right."', '{Name} nods without much warmth.', '"Noted."']);
  api.text('talk.reply.apologize.bad', [
    '"Words are cheap."',
    '"We\'ll see."',
    '"Sorry doesn\'t fix it."',
    '{Name} shakes {their} head.',
    '"I\'m not ready to hear that."',
  ]);
  api.text('talk.reply.promise.good', [
    '"I\'ll hold you to that."',
    '"Okay. Deal."',
    '"Good. I\'d like that."',
    '{Name} smiles. "Don\'t make me wait."',
    '"All right. I believe you."',
  ]);
  api.text('talk.reply.promise.meh', [
    '"Sure you will."',
    '"We\'ll see."',
    '"Mm. We\'ll see."',
    "{Name} doesn't look convinced.",
    '"If you say so."',
  ]);
  api.text('talk.reply.promise.bad', [
    '"Don\'t make promises you can\'t keep."',
    '"You said that last time."',
    '{Name} laughs, not kindly. "Sure."',
    '"I\'ll believe it when I see it."',
    '"Promises are easy."',
  ]);
  api.text('talk.reply.rude.bad', [
    '"Wow. Okay."',
    '{Name} stares at you. "Excuse me?"',
    '"I don\'t have to listen to this."',
    '"There\'s no need for that."',
    '{Name} turns away from you.',
  ]);

  api.text('talk.bye.good', [
    '"See you around!"',
    '"Bye! Don\'t be a stranger."',
    '"Take care of yourself!"',
    '"That was nice. See you soon."',
    '{Name} waves. "Bye for now!"',
  ]);
  api.text('talk.bye.good.stage-close', ['"Text me later, yeah?"', '{Name} squeezes your arm. "See you soon."']);
  api.text('talk.bye.plain', [
    '"Bye."',
    '"Okay. See you."',
    '"Bye, then."',
    '{Name} nods. "See you."',
    '"Right. Bye."',
    '"See you around."',
    '{Name} lifts a hand. "Later."',
    '"Take care."',
    '"Mm. Bye."',
  ]);
}
