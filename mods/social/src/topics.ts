// Small talk about what's actually going on (T-1003): news the speaker knows, what they want, what they like to talk
// about. Other mods add their own sources to core-life's `chat-topics` registry (the weather, the player's job).

import { voiceOf, type ChatTopic, type ChatTopicDef } from '@lifesim/mod-core-life';
import { MINUTES_PER_DAY, type Game, type Id, type ModApi } from '@lifesim/engine';
import { wantsOf, wantText } from './agendas';
import { factsKnownBy, learnFact } from './gossip';

/** News stops being small talk after a week. */
const NEWS_DAYS = 7;

/** When nothing real comes to mind. */
export const GENERIC_TOPICS = ['the neighbourhood', 'weekend plans', 'the price of everything', 'a show you both watched', 'the music playing'];

/** What the speaker knows that's worth mentioning: recent, believed, not a secret, not about the listener. */
function news(game: Game, speaker: Id, listener: Id): ChatTopic[] {
  const now = game.world.time;
  return factsKnownBy(game, speaker)
    .filter((f) => now - f.t <= NEWS_DAYS * MINUTES_PER_DAY && !f.secret && f.juicy >= 2 && !f.about.includes(listener) && !f.about.includes(speaker))
    .filter((f) => f.known.find((k) => k.who === speaker)!.believes !== false)
    .slice(-6)
    .map((f) => {
      const known = f.known.some((k) => k.who === listener);
      return {
        text: `the news that ${f.text.replace(/\.$/, '')}`,
        // Fresh news for the listener is what people talk about.
        weight: known ? 0.5 : 2.5,
        used: (g: Game) => {
          if (!known) learnFact(g, f, listener, speaker, 'told');
        },
      };
    });
}

export const SOCIAL_TOPICS: ChatTopicDef = {
  id: 'social.topics',
  topics(game, speaker, listener) {
    const their = game.vars(speaker).their ?? 'their';
    const out: ChatTopic[] = [...news(game, speaker, listener)];
    for (const w of wantsOf(game, speaker, listener)) out.push({ text: `${their} plan to ${wantText(w, their)}`, weight: 2 });
    for (const t of voiceOf(game, speaker)?.topics ?? []) out.push({ text: t, weight: 1 });
    if (out.length < 3) for (const t of GENERIC_TOPICS) out.push({ text: t, weight: 0.4 });
    return out;
  },
};

export function registerTopics(api: ModApi): void {
  api.registry<ChatTopicDef>('chat-topics').add(SOCIAL_TOPICS);
}
