// Say what you do (T-1302): the player types an action ("get something to eat"); a model picks one of the real options
// open right now, or, without one, word matching does; the player confirms before anything happens. The model only
// ever picks a number from the list; the engine checks the option when it is performed, like any button.

import { scoreOption, wordsOf, type ActionOption, type Game, type Id } from '@lifesim/engine';

/** What `narrator.do` found: the option it would do, or none. */
export interface Proposal {
  input: string;
  key: string | null;
  label: string | null;
  actionId: string | null;
  source: 'model' | 'words';
  /** The proposal event's seq: anything the player does after it makes it stale. */
  seq?: number;
}

/** So many trips at least are on the list, if there are that many. */
const TRIPS = 24;
/** Options the typed line may map to: enabled, not a follow-up, not needing their own typed text, not this mod's. */
/** Trips come last and once per destination (the first way there: walking, when you can). */
export function candidates(game: Game, viewer: Id, most = 80): ActionOption[] {
  const open = game
    .options(viewer)
    .filter(
      (o) =>
        o.enabled &&
        !o.auto &&
        !o.input &&
        !o.actionId.startsWith('narrator.') &&
        (o.listed || o.target) &&
        !game.content.actions.get(o.actionId)?.explicitTarget,
    );
  const seen = new Set<string>();
  const trips = open.filter((o) => {
    if (o.category !== 'Travel') return false;
    const to = destination(o) ?? o.key;
    if (seen.has(to)) return false;
    seen.add(to);
    return true;
  });
  // However much there is to do with what they carry, some of the places to go stay on the list.
  const here = open.filter((o) => o.category !== 'Travel');
  return [...here.slice(0, Math.max(0, most - Math.min(trips.length, TRIPS))), ...trips].slice(0, most);
}
const destination = (o: ActionOption) => o.key.match(/:([\w.-]+)$/)?.[1];

// ---- word matching (no model): the engine's search words (T-1404), mods' `api.words` included ------------------

/** The best option for a typed line by its words, or null when nothing shares a meaningful word with it. */
export function matchWords(game: Game, viewer: Id, input: string, options = candidates(game, viewer, Infinity)): ActionOption | null {
  const want = wordsOf(input);
  if (!want.length) return null;
  let best: { o: ActionOption; score: number } | null = null;
  for (const o of options) {
    const score = scoreOption(game, o, want);
    // Ties: what matters now first (menus' urgency), then fewer minutes.
    const tiebreak = (o.urgency ?? 0) * 0.5 - o.minutes / 100000;
    if (score > 0 && (!best || score + tiebreak > best.score)) best = { o, score: score + tiebreak };
  }
  return best?.o ?? null;
}

// ---- the model's pick ------------------------------------------------------------------------------

export const PICK_SYSTEM = [
  'You map what a player types into one of the actions they can take right now in a life simulation.',
  'Reply with JSON only: {"pick": N}, where N is the number of the action that best matches what they want to do,',
  'or 0 if none of the actions is what they mean. Never invent an action: pick from the list or 0.',
].join(' ');
export function pickMessages(input: string, options: ActionOption[]) {
  const list = options.map((o, i) => `${i + 1}. ${o.label}${o.minutes ? ` (${o.minutes} min)` : ''}`).join('\n');
  return [
    { role: 'system' as const, content: PICK_SYSTEM },
    { role: 'user' as const, content: `Actions:\n${list}\n\nThe player types: "${input.replace(/"/g, "'")}"` },
  ];
}
