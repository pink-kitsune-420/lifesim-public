// Things the player could bring up (choose a topic, then how to put it): what they know, what's going on, and what this
// person has told them about before. The words come from the text registry, so a mod or a setting can add its own.

import { chatTopics, say, voiceOf, type ChatTopic } from '@lifesim/mod-core-life';
import type { Game, Id } from '@lifesim/engine';
import { activeTalk, pastTalks, type Intent } from './talk';

export interface TopicLine {
  key: 'ask' | 'share' | 'joke';
  text: string;
  intent: Intent;
}

export interface TalkTopic {
  /** The same for as long as the topic is: part of an option's key. */
  id: string;
  label: string;
  /** How a written reply to it names it, from the other person's side ("her shifts at the café"). */
  heard: string;
  lines: TopicLine[];
  /** What bringing it up does: telling them the news, say. */
  used?: (game: Game) => void;
}

/** Topics offered at a time. */
const OFFERED = 6;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What `player` could bring up with `npc` now, the likeliest first. A topic already raised in this conversation is left out. */
export function topicsFor(game: Game, player: Id, npc: Id): TalkTopic[] {
  const talk = activeTalk(game);
  const raised = (talk?.lines ?? []).filter((l) => l.by === player).map((l) => l.text);
  // Their own interests, once they have come up: you can't ask about what nobody has told you.
  const told = [...pastTalks(game).filter((t) => t.with === npc), ...(talk?.with === npc ? [talk] : [])].flatMap((t) =>
    t.lines.filter((l) => l.by === npc).map((l) => l.text),
  );
  const theirs = (voiceOf(game, npc)?.topics ?? []).filter((t) => told.some((line) => line.includes(t)));
  return build(
    game,
    [...chatTopics(game, player, npc), ...theirs.map((text) => ({ text, weight: 2.2 })), here(game, npc)],
    game.vars(npc).their ?? 'their',
    raised,
  );
}

/** The same for a chat with other players, whose lives this game doesn't know. */
export function openingTopics(game: Game, player: Id): TalkTopic[] {
  const own = chatTopics(game, player, player).map((t) =>
    t.aboutListener ? { ...t, text: t.text.replace(/^your\b/, 'my'), aboutListener: false } : t,
  );
  return build(game, [...own, here(game, player)], 'my', []);
}

const here = (game: Game, who: Id): ChatTopic => ({ text: game.place(game.char(who).location).name, weight: 0.5 });

function build(game: Game, topics: ChatTopic[], their: string, raised: string[]): TalkTopic[] {
  // "their plan to…" and "a show you both watched" only work from the outside.
  const found = topics.filter((t) => !/ plan to | you both /.test(t.text)).sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1));
  const out = new Map<string, TalkTopic>();
  for (const t of found) {
    const id = slug(t.text);
    if (!id || out.has(id) || raised.some((line) => line.includes(t.text))) continue;
    const about = t.aboutListener === true;
    const news = t.text.startsWith('the news that ');
    const line = (key: string) => say(game, `talk.topic.${key}`, { topic: t.text, Topic: capital(t.text) }, {}, id);
    const lines: TopicLine[] = [{ key: 'ask', text: line(news ? 'news' : about ? 'theirs' : 'ask'), intent: 'ask' }];
    if (!about) lines.push({ key: 'share', text: line('share'), intent: 'chat' });
    if (!news && !about) lines.push({ key: 'joke', text: line('joke'), intent: 'joke' });
    out.set(id, {
      id,
      label: capital(news ? t.text.slice('the news that '.length) : t.text),
      heard: about ? t.text.replace(/^your\b/, their) : t.text,
      lines,
      ...(t.used ? { used: t.used } : {}),
    });
    if (out.size === OFFERED) break;
  }
  return [...out.values()];
}
