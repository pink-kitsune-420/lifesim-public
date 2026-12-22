import type { Game, Json } from '@lifesim/engine';

export type DialogueIntentKey = 'ask' | 'joke' | 'chat' | 'comfort' | 'flirt' | 'apologize' | 'promise';
export type DynamicTopicSource = 'activities' | 'date-spots' | 'self' | 'scene';

export interface DialoguePromptPreset {
  id: string;
  label: string;
  icon: string;
  intent: DialogueIntentKey;
  placeholder: string;
  promptHint: string;
  topicChips: string[];
  romantic?: boolean;
  requiresTension?: boolean;
  requiresKnown?: boolean;
  dynamicTopics?: DynamicTopicSource;
  custom?: boolean;
}

export const BUILTIN_DIALOGUE_PRESETS: readonly DialoguePromptPreset[] = [
  {
    id: 'ask',
    label: 'Ask a question',
    icon: '💬',
    intent: 'ask',
    placeholder: 'Optional topic (e.g. their day, favorite spot, plans)…',
    promptHint: 'Ask one short, genuine question from you to them about the chosen topic — never answer it for them.',
    topicChips: ['How their day is going', 'Favorite spot in town', 'Weekend plans', 'What keeps them busy'],
    dynamicTopics: 'scene',
  },
  {
    id: 'joke',
    label: 'Joke / banter',
    icon: '😄',
    intent: 'joke',
    placeholder: 'Optional topic to tease or joke about…',
    promptHint: 'Make a lighthearted joke, playful observation, or witty remark that fits your character voice.',
    topicChips: ['The weather today', 'Too much coffee', 'Endless to-do list', 'Small-town quirks'],
  },
  {
    id: 'share',
    label: 'Share about yourself',
    icon: '✨',
    intent: 'chat',
    placeholder: 'What to share (e.g. your day, hobby, moving here)…',
    promptHint: 'Share a brief, relatable personal detail, thought, or observation in your character voice.',
    topicChips: ['Settling into town', 'How your day is going', 'Something you enjoy', 'Taking a breather'],
    dynamicTopics: 'self',
  },
  {
    id: 'flirt',
    label: 'Flirt / compliment',
    icon: '💫',
    intent: 'flirt',
    placeholder: 'What to compliment or playfully tease…',
    promptHint: 'Offer a genuine, tasteful compliment or lightly flirtatious remark in character without being pushy.',
    topicChips: ['Great company', 'Their smile or laugh', 'Look forward to seeing them', 'Effortless vibe'],
    romantic: true,
  },
  {
    id: 'plan-activity',
    label: 'Plan an activity',
    icon: '📅',
    intent: 'ask',
    placeholder: 'Activity, time, or place to invite them to…',
    promptHint: 'Propose hanging out, sharing an activity, or meeting up at a concrete spot in town.',
    topicChips: ['Grab coffee or tea', 'Hang out sometime soon', 'Play a casual game', 'Walk together'],
    dynamicTopics: 'activities',
  },
  {
    id: 'plan-date',
    label: 'Plan a date',
    icon: '🌹',
    intent: 'flirt',
    placeholder: 'Date idea, spot, or evening plan…',
    promptHint: 'Sweetly invite them on a proper date or evening outing somewhere real in town, matching your relationship and voice.',
    topicChips: ['Dinner or drinks sometime', 'Evening walk together', 'Quiet café date', 'Weekend outing'],
    romantic: true,
    dynamicTopics: 'date-spots',
  },
  {
    id: 'comfort',
    label: 'Comfort / check in',
    icon: '🤍',
    intent: 'comfort',
    placeholder: 'Gentle encouragement or check-in topic…',
    promptHint: 'Check in gently, validate how they might be feeling, and offer warm, low-pressure support.',
    topicChips: ['How they are holding up', 'Offer to listen', 'No rush / take a breath', 'Wish them a lighter day'],
  },
  {
    id: 'apologize',
    label: 'Apologize',
    icon: '🙏',
    intent: 'apologize',
    placeholder: 'What to clear the air about…',
    promptHint: 'Offer a sincere, grounded apology and ask to clear the air cleanly.',
    topicChips: ['Clear the air', 'Own the mistake', 'Start fresh'],
    requiresTension: true,
  },
  {
    id: 'promise',
    label: 'Make a promise',
    icon: '🤝',
    intent: 'promise',
    placeholder: 'What you are promising (e.g. meeting on time)…',
    promptHint: 'Make a clear, reassuring commitment or promise they can count on.',
    topicChips: ['Be there on time', 'Keep your word', 'Follow through this week'],
    requiresKnown: true,
  },
] as const;

const FLAG_KEY = 'dialogue.customPresets';
const ALLOWED_INTENTS = new Set<DialogueIntentKey>(['ask', 'joke', 'chat', 'comfort', 'flirt', 'apologize', 'promise']);

function sanitizePreset(raw: Partial<DialoguePromptPreset>): DialoguePromptPreset | null {
  const id = String(raw.id ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const label = String(raw.label ?? '')
    .trim()
    .slice(0, 40);
  if (!id || !label) return null;
  const intent: DialogueIntentKey = ALLOWED_INTENTS.has(raw.intent as DialogueIntentKey) ? (raw.intent as DialogueIntentKey) : 'chat';
  const icon =
    String(raw.icon ?? '💬')
      .trim()
      .slice(0, 4) || '💬';
  const placeholder = String(raw.placeholder ?? `Optional ${label.toLowerCase()} note…`)
    .trim()
    .slice(0, 96);
  const promptHint = String(raw.promptHint ?? `Write a natural line matching "${label}" in character.`)
    .trim()
    .slice(0, 220);
  const topicChips = Array.isArray(raw.topicChips)
    ? raw.topicChips
        .map((x) => String(x).trim().slice(0, 44))
        .filter(Boolean)
        .slice(0, 6)
    : [];
  return {
    id,
    label,
    icon,
    intent,
    placeholder,
    promptHint,
    topicChips,
    ...(raw.romantic ? { romantic: true } : {}),
    ...(raw.requiresTension ? { requiresTension: true } : {}),
    ...(raw.requiresKnown ? { requiresKnown: true } : {}),
    ...(raw.dynamicTopics ? { dynamicTopics: raw.dynamicTopics } : {}),
    custom: true,
  };
}

/** Custom dialogue prompt presets registered on this world (saved alongside Director bundles). */
export function customDialoguePresetsOf(game: Game): DialoguePromptPreset[] {
  const list = game.world.flags[FLAG_KEY];
  if (!Array.isArray(list)) return [];
  const out: DialoguePromptPreset[] = [];
  for (const item of list) {
    if (item && typeof item === 'object') {
      const clean = sanitizePreset(item as Partial<DialoguePromptPreset>);
      if (clean) out.push(clean);
    }
  }
  return out;
}

/** Return built-in presets merged with any world-custom presets (custom overrides by id). */
export function listDialoguePresets(game: Game): DialoguePromptPreset[] {
  const custom = customDialoguePresetsOf(game);
  const byId = new Map<string, DialoguePromptPreset>(BUILTIN_DIALOGUE_PRESETS.map((p) => [p.id, p]));
  for (const p of custom) byId.set(p.id, p);
  return [...byId.values()];
}

/** Register or update a modular dialogue prompt preset on the current world. */
export function registerCustomDialoguePreset(game: Game, spec: Omit<DialoguePromptPreset, 'custom'>): DialoguePromptPreset {
  const clean = sanitizePreset({ ...spec, custom: true });
  if (!clean) throw new Error('Preset requires a valid id and label.');
  const next = customDialoguePresetsOf(game).filter((p) => p.id !== clean.id);
  next.push(clean);
  game.emit('story.dialogue-presets', { presets: next as unknown as Json });
  return clean;
}

/** Remove a custom dialogue prompt preset by id. */
export function removeCustomDialoguePreset(game: Game, id: string): boolean {
  const prev = customDialoguePresetsOf(game);
  const next = prev.filter((p) => p.id !== id);
  if (next.length === prev.length) return false;
  game.emit('story.dialogue-presets', { presets: next.length ? (next as unknown as Json) : null });
  return true;
}
