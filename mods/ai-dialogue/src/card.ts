import { buildAiContinuityContext, type AiContinuityPurpose, weatherOver } from '@lifesim/mod-core-life';
// The director's prefix and the scene card: what a model is told before it speaks for a character.
//
// The prefix is the same text in every request, so a llama.cpp server reuses its cached tokens. The card is built
// only from what the speaking character knows: their own facts and memories, the names they have learned, and their
// side of each relationship, in words rather than numbers. Nothing another character knows, believes or remembers
// reaches it.

import {
  fmtClock,
  inWindow,
  minuteOfDay,
  partOfDay,
  routineAt,
  WEEKDAYS,
  dayOf,
  type Character,
  type Game,
  type Id,
  type Memory,
} from '@lifesim/engine';
import {
  AXES,
  describePledge,
  digest,
  historyLines,
  partnerOf,
  promisesOf,
  stageOf,
  unsettled,
  wantsOf,
  wantText,
  type Stage,
} from '@lifesim/mod-social';
import {
  chronicHealthOf,
  genderIdentityLabel,
  hasCustomStoryDirector,
  identityAnatomyOf,
  medicalOverviewReport,
  resolveDialogueContext,
  storyDirectorConfigOf,
  voiceOf,
} from '@lifesim/mod-core-life';

const GENERAL_AUDIENCE_RULE = '- Keep conversations suitable for a general audience. Romance is only between adults; keep it to light flirting.';

export const DIRECTOR_PREFIX = `You are the voice of one character in a text life simulation. The game engine decides what happens; you only decide what your character says and how they say it.

Rules:
- Speak only as the character under "You are". Never speak for anyone else, and never describe the player's actions, thoughts or feelings.
- Mention only people, places and things that appear in the scene card or in the conversation. Do not invent names, places, shops, events or plans.
- Stay in the setting and in character. Never mention being an AI, a model, a game, prompts or rules; if asked, stay in character and change the subject.
- Keep each line short: one to three sentences of natural speech. No stage directions, no quotation marks around the line.
- Your feelings toward the player come from the card. They change slowly; one remark does not make a stranger a friend.
- Facts about yourself are true. Share them only when it fits, a little at a time.
${GENERAL_AUDIENCE_RULE}
Answer only with the JSON the request asks for.`;

export function directorPrefixFor(game: Game, speakerId: Id, listenerId: Id): string {
  const ctx = resolveDialogueContext(game, speakerId, listenerId);
  if (!ctx.toneRule) return DIRECTOR_PREFIX;
  return DIRECTOR_PREFIX.replace(GENERAL_AUDIENCE_RULE, `- ${ctx.toneRule}`);
}

export type ModelSize = 'small' | 'medium' | 'large';

export interface CardBudget {
  tokens: number;
  memories: number;
}

export function budgetFor(size: string): CardBudget {
  if (size === 'small') return { tokens: 1100, memories: 5 };
  if (size === 'large') return { tokens: 3000, memories: 14 };
  return { tokens: 1800, memories: 8 };
}

/** A conservative token estimate for English prose (real tokenizers average ~4 characters per token). */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 3.5);

export interface SceneCard {
  /** The card as sent (after the prefix). */
  text: string;
  /** Estimated tokens of the card alone. */
  tokens: number;
  memories: Memory[];
  /** What was left out to fit the budget. */
  dropped: { memories: number; detail: string[] };
}

const PRONOUNS: Record<string, string> = { she: 'she/her', he: 'he/him', they: 'they/them' };

/** How `from` feels about `to`, in words, from `from`'s side. */
export function relationWords(game: Game, from: Id, to: Id): string {
  const ax = (a: string) => game.axis(from, to, a);
  const fam = ax(AXES.familiarity);
  const aff = ax(AXES.affection);
  const trust = ax(AXES.trust);
  const ten = ax(AXES.tension);
  const parts = [
    fam < 10 ? 'you barely know them' : fam < 30 ? 'an acquaintance' : fam < 60 ? 'you know them fairly well' : 'you know them well',
    aff >= 40
      ? "you're fond of them"
      : aff >= 15
        ? 'you like them'
        : aff > -10
          ? 'no strong feelings either way'
          : aff > -40
            ? "you're cool toward them"
            : 'you dislike them',
  ];
  if (trust >= 30) parts.push('you trust them');
  else if (trust <= -20) parts.push("you don't trust them");
  if (ten >= 30) parts.push('things are tense between you');
  else if (ten >= 10) parts.push("there's some friction");
  if (game.romanceAllowed(from, to) && ax(AXES.attraction) >= 40) parts.push('you find them attractive');
  return parts.join('; ');
}

/** The name `viewer` knows `id` by, or how they look to a stranger. */
function seenAs(game: Game, viewer: Id, id: Id): string {
  const c = game.char(id);
  if (game.rel(viewer, id).flags.knowsName) return c.name;
  const d = c.descriptor && c.descriptor !== 'you' ? c.descriptor : 'someone you have not met';
  return `${d} (you don't know their name)`;
}

function when(now: number, t: number): string {
  const days = dayOf(now) - dayOf(t);
  const clock = fmtClock(t);
  if (days === 0) return `today ${clock}`;
  if (days === 1) return `yesterday ${clock}`;
  if (days < 14) return `${days} days ago`;
  return `${Math.round(days / 7)} weeks ago`;
}

/** Score a memory for this scene: important, recent, and about the people here. */
export function memoryScore(m: Memory, now: number, listener: Id, present: Set<Id>): number {
  const days = Math.max(0, (now - m.t) / 1440);
  let s = m.salience + 3 * Math.exp(-days / 7);
  if (m.about.includes(listener)) s += 3;
  if (m.about.some((id) => present.has(id))) s += 2;
  return s;
}

interface Built {
  scene: string[];
  you: string[];
  them: string[];
  /** Shared history with the listener (T-302). */
  history: string[];
  others: string[];
  memories: Memory[];
}

function render(b: Built, now: number): string {
  const out = ['## Scene', ...b.scene, '', ...b.you, '', ...b.them];
  if (b.history.length) out.push('', '## Between you', ...b.history);
  if (b.others.length) out.push('', '## Others here', ...b.others);
  if (b.memories.length) {
    out.push('', '## What you remember');
    for (const m of b.memories) out.push(`- (${when(now, m.t)}) ${m.text}`);
  }
  return out.join('\n');
}

const STAGE_LINE: Partial<Record<Stage, string>> = {
  friend: 'You are friends.',
  'close-friend': 'You are close friends; you trust them.',
  dating: "You are dating: it's still new, and you're both finding out where it goes.",
  partner: 'They are your partner.',
  'living-together': 'They are your partner, and you live together.',
};

/** "## Between you": how things stand (trend, what you heard, when you last talked), then the shared history. */
function betweenYou(game: Game, me: Id, other: Id): string[] {
  const now = digest(game, me, other, 'card');
  return [...(now.length ? [`- How things stand: ${now.join(' ')}`] : []), ...historyLines(game, me, other)];
}

/** "a, b and c". */
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** "You're exhausted and hungry." when it's true (T-401); words only, no numbers. */
function bodyLine(game: Game, who: Id): string | null {
  const energy = game.stat(who, 'need.energy');
  const food = game.stat(who, 'need.food');
  const parts = [energy < 15 ? 'exhausted' : energy < 30 ? 'tired' : '', food < 15 ? 'starving' : food < 30 ? 'hungry' : ''].filter(Boolean);
  return parts.length ? `You're ${parts.join(' and ')}.` : null;
}

export function buildSceneCard(game: Game, speakerId: Id, listenerId: Id, budget: CardBudget = budgetFor('medium')): SceneCard {
  const w = game.world;
  const now = w.time;
  const me: Character = game.char(speakerId);
  const place = game.place(me.location);
  const district = w.districts[place.district]?.name;
  const weather = weatherOver(w) as { label?: string; line?: string } | undefined;
  const ambience = place.ambience?.find((a) => inWindow(minuteOfDay(now), a.from, a.to))?.text;

  const scene = [
    // Day and part of day only: the exact time goes with each turn (buildMessages), so this card stays the same for a
    // whole conversation and the server can reuse its prompt cache (T-207).
    `${WEEKDAYS[Math.floor(now / 1440) % 7]} ${partOfDay(now)}.${weather?.label ? ` Weather: ${weather.label.toLowerCase()}. ${weather.line ?? ''}` : ''}`.trim(),
    `Place: ${place.name}${district ? `, ${district}` : ''}. ${place.description}`,
  ];
  if (ambience) scene.push(`Right now: ${ambience}`);
  if (place.hours && !game.isOpen(place)) scene.push('It is closed at the moment.');
  if (hasCustomStoryDirector(game)) {
    const dir = storyDirectorConfigOf(game);
    const notes = [`Story tone: ${dir.genre}.`];
    if (dir.directorPrompt.trim()) notes.push(dir.directorPrompt.trim());
    if (dir.pinnedThreads.length) notes.push(`Active themes: ${dir.pinnedThreads.join('; ')}.`);
    if (dir.boundaries.avoidRomance) notes.push('Keep interactions strictly platonic.');
    scene.push(notes.join(' '));
  }

  const spot = routineAt(me, now);
  const doing = spot && spot.at === me.location ? spot : null;
  const traits = me.traits.map((t) => game.content.traits.get(t)).filter((t) => !!t);
  const mood = game.content.derived.get('mood');
  const mePronouns = me.flags.identityAnatomy ? identityAnatomyOf(game, me.id).pronounDisplay : (PRONOUNS[me.pronouns] ?? me.pronouns);
  const you = [`## You are ${me.name}`, `${me.age}, ${mePronouns}.${me.bio ? ` ${me.bio}` : ''}`];
  const meMed = medicalOverviewReport(game, me.id);
  const meBodyNotes: string[] = [];
  for (const inj of meMed.activeInjuries) meBodyNotes.push(`dealing with ${inj.def.label.toLowerCase()}`);
  for (const ail of meMed.activeAilments) meBodyNotes.push(`recovering from ${ail.def.label.toLowerCase()}`);
  if (chronicHealthOf(game, me.id).autism) meBodyNotes.push('you prefer calm, direct conversation and pace your sensory battery');
  if (meBodyNotes.length) you.push(`How you feel physically/mentally: ${meBodyNotes.join('; ')}.`);
  if (traits.length)
    you.push(`Personality: ${traits.map((t) => `${t.label.toLowerCase()} (${t.description.replace(/\.$/, '').toLowerCase()})`).join('; ')}.`);
  const appt = me.flags.appointment as { place: string } | undefined;
  if (appt?.place === me.location) you.push('You are here to meet someone, as agreed.');
  else if (doing?.doing) you.push(`You are ${doing.doing}${doing.busy ? "; you're on the clock, so friendly but brief" : ''}.`);
  if (mood?.describe) you.push(`Mood: ${mood.describe(game.derived(me.id, 'mood'))}.`);
  const body = bodyLine(game, me.id);
  if (body) you.push(body);
  const partner = partnerOf(game, me.id);
  if (partner) you.push(`You're in a relationship with ${game.char(partner).name}.`);
  for (const w of wantsOf(game, me.id)) you.push(`What you want right now: to ${wantText(w, 'your')}.`);
  // The voice sheet (T-1001): how they talk, what they like, and lines that sound like them. Fixed text, so the
  // card stays the same through a conversation.
  const voice = voiceOf(game, me.id);
  if (voice) {
    you.push(`How you talk: ${voice.style}`);
    const likes = [voice.likes.length ? `You like ${list(voice.likes)}` : '', voice.dislikes.length ? `you can't stand ${list(voice.dislikes)}` : '']
      .filter(Boolean)
      .join('; ');
    if (likes) you.push(`${likes}.`);
    if (voice.topics.length) you.push(`You tend to talk about ${list(voice.topics)}.`);
  }
  const samples = voice?.samples.slice(0, 2) ?? [];
  const sampleLine = samples.length ? ['Lines that sound like you:', ...samples.map((x) => `- ${x}`)].join('\n') : '';
  if (sampleLine) you.push(sampleLine);
  const facts = (me.flags.facts as string[] | undefined) ?? [];
  if (facts.length) you.push('About yourself (true; share only when it fits):', ...facts.map((f) => `- ${f.charAt(0).toUpperCase()}${f.slice(1)}.`));

  const listener = game.char(listenerId);
  const listenerIdProf = listener.flags.identityAnatomy ? identityAnatomyOf(game, listener.id) : null;
  const listenerPronouns = listenerIdProf ? listenerIdProf.pronounDisplay : (PRONOUNS[listener.pronouns] ?? listener.pronouns);
  const listenerIdHint = listenerIdProf && game.axis(me.id, listener.id, AXES.familiarity) >= 25 ? ` (${genderIdentityLabel(listenerIdProf)})` : '';
  const them = [
    `## Talking to you: ${seenAs(game, me.id, listener.id)}`,
    `${listenerPronouns}${listenerIdHint}. How you feel about them: ${relationWords(game, me.id, listener.id)}.`,
  ];
  const listenerCues: string[] = [];
  const wardrobeWorn = ((listener.flags.wardrobe as { worn?: Record<string, string> } | undefined)?.worn ??
    (listener.flags.worn as Record<string, string> | undefined) ??
    {}) as Record<string, string>;
  const garmentReg = game.content.customRegistry<{ id: string; wear: string }>('garments');
  if (garmentReg && Object.keys(wardrobeWorn).length) {
    const pieces = Object.values(wardrobeWorn)
      .map((id) => garmentReg.get(id)?.wear)
      .filter((w): w is string => !!w)
      .slice(0, 3);
    if (pieces.length) listenerCues.push(`wearing ${pieces.join(', ')}`);
  }
  const eqReg = game.content.customRegistry<{ id: string; label: string; slot: string }>('equipment');
  if (eqReg) {
    const carried = eqReg
      .all()
      .filter((e) => (listener.inventory[e.id] ?? 0) > 0 && e.slot !== 'appliance' && e.slot !== 'device')
      .map((e) => e.label.toLowerCase())
      .slice(0, 2);
    if (carried.length) listenerCues.push(`carrying a ${carried.join(' and ')}`);
  }
  const activeStates = Object.entries(listener.conditions)
    .filter(([, until]) => until > now)
    .map(([id]) => game.content.conditions.get(id)?.label.toLowerCase())
    .filter((l): l is string => !!l)
    .slice(0, 3);
  if (activeStates.length) listenerCues.push(`currently looking ${activeStates.join(', ')}`);
  const strongAttrs = game.content.stats
    .all()
    .filter((s) => s.kind === 'attribute' && !s.hidden && game.stat(listener.id, s.id) >= 66)
    .map((s) => `${(s.describe?.(game.stat(listener.id, s.id)) ?? 'notable').toLowerCase()} ${s.label.toLowerCase()}`)
    .slice(0, 2);
  if (strongAttrs.length) listenerCues.push(`comes across with ${strongAttrs.join(' and ')}`);
  if (typeof listener.flags.appearanceNote === 'string' && listener.flags.appearanceNote.trim()) {
    listenerCues.push(listener.flags.appearanceNote.trim());
  }
  if (typeof listener.flags.voiceNote === 'string' && listener.flags.voiceNote.trim()) {
    listenerCues.push(`speaks in a ${listener.flags.voiceNote.trim().toLowerCase()} way`);
  }
  const listenerMed = medicalOverviewReport(game, listener.id);
  for (const inj of listenerMed.activeInjuries.slice(0, 1)) listenerCues.push(inj.def.visibleClue);
  for (const ail of listenerMed.activeAilments.slice(0, 1)) listenerCues.push(ail.def.visibleClue);
  if (chronicHealthOf(game, listener.id).autism) listenerCues.push('wearing comfortable noise-cancelling headphones');
  if (listenerCues.length) them.push(`You notice: ${listenerCues.join('; ')}.`);
  const dialogueExt = resolveDialogueContext(game, me.id, listener.id);
  for (const noteLine of dialogueExt.sceneNotes ?? []) {
    them.push(`Scene & roleplay context: ${noteLine}`);
  }
  // Where you two are (T-603): from the records, so the model plays the relationship, never decides it.
  const stage = STAGE_LINE[stageOf(game, me.id, listener.id)];
  if (stage) them.push(stage);
  // Promises between you (T-301): what's still planned, and what they broke that you haven't talked about yet.
  for (const p of promisesOf(game, listener.id).filter((x) => x.by === listener.id && x.to === me.id))
    them.push(`- Plans: they promised to ${describePledge(game, p)}.`);
  for (const p of unsettled(game, me.id, listener.id))
    them.push(
      `- Unsettled: they promised to ${describePledge(game, p)} and ${p.kind === 'meet' ? 'never came' : 'never did'}. You haven't talked about it since; it's on your mind.`,
    );

  const present = game.presentAt(place.id).filter((c) => c.id !== me.id && c.id !== listener.id);
  const othersFull = present.map((c) => {
    const d = routineAt(c, now);
    const activity = d && d.at === c.location && d.doing ? `, ${d.doing}` : '';
    const known = !!game.rel(me.id, c.id).flags.knowsName;
    // What you think of them (T-1001), only once you know who they are.
    const opinion = known ? voice?.opinions?.[c.id] : undefined;
    return `- ${seenAs(game, me.id, c.id)}${activity}${known ? `: ${relationWords(game, me.id, c.id)}` : ''}${opinion ? `. You think: ${opinion.replace(/\.?$/, '.')}` : ''}`;
  });
  const othersShort = present.map((c) => `- ${seenAs(game, me.id, c.id)}`);

  const presentIds = new Set(present.map((c) => c.id));
  const all = game.memoriesOf(me.id);
  const order = new Map(all.map((m, i) => [m, i]));
  const ranked = all
    .map((m) => ({ m, s: memoryScore(m, now, listener.id, presentIds) }))
    .sort((a, b) => b.s - a.s || b.m.t - a.m.t)
    .map((x) => x.m);
  /** Shown in the order they happened (record order breaks ties within a minute). */
  const chronological = (ms: Memory[]) => [...ms].sort((a, b) => order.get(a)! - order.get(b)!);
  let kept = ranked.slice(0, budget.memories);
  const dropped = { memories: ranked.length - kept.length, detail: [] as string[] };

  const built: Built = { scene, you, them, history: betweenYou(game, me.id, listener.id), others: othersFull, memories: chronological(kept) };
  let text = render(built, now);
  const prefix = directorPrefixFor(game, me.id, listener.id);
  const fits = () => estimateTokens(prefix) + estimateTokens(text) <= budget.tokens;
  // Trim, least important first.
  while (!fits() && kept.length > 0) {
    kept = kept.slice(0, -1);
    built.memories = chronological(kept);
    dropped.memories++;
    text = render(built, now);
  }
  if (!fits() && othersFull.length) {
    built.others = othersShort.slice(0, 8);
    dropped.detail.push('others');
    text = render(built, now);
  }
  if (!fits() && sampleLine) {
    built.you = built.you.filter((l) => l !== sampleLine);
    dropped.detail.push('voice samples');
    text = render(built, now);
  }
  if (!fits()) {
    built.scene = scene.slice(0, 1).concat(`Place: ${place.name}${district ? `, ${district}` : ''}.`);
    dropped.detail.push('place description');
    text = render(built, now);
  }
  if (!fits()) {
    built.you = built.you.filter((l) => !l.startsWith('Personality:'));
    dropped.detail.push('personality');
    text = render(built, now);
  }
  return { text, tokens: estimateTokens(text), memories: built.memories, dropped };
}

/**
 * The shared continuity block (core-life's buildAiContinuityContext) for a model request, sized for dialogue when
 * `purpose` is 'dialogue' (the scene card already holds the conversation, so no recent lines). Pass as `context`.
 */
export function continuityFor(game: Game, purpose: AiContinuityPurpose, about: readonly Id[] = []): string {
  try {
    return buildAiContinuityContext(game, {
      purpose,
      about,
      ...(purpose === 'dialogue' ? { recent: 0, maxChars: 700 } : {}),
    }).text;
  } catch {
    return '';
  }
}
