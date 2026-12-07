import { voiceOf, type VoiceSheet } from '@lifesim/mod-core-life';
import type { Game } from '@lifesim/engine';
import type { Match } from './index';

const backToGame = 'Back to the game?';
const shareCompany = 'I’m glad we sat down together.';
const shareBoard = 'I’m still learning.';
const askInterest = 'What do you like doing?';
const day = 'How’s your day?';
const goodDay = 'It’s been a good day.';
const dayBreak = 'How’s the break treating you?';
const longDay = 'It’s been a long day.';
const generalInterest = 'What do you enjoy about it?';
const shareInterest = 'I like having time for a hobby, too.';
const written: Record<string, string> = {
  [backToGame]: 'Sure. Let’s play.',
  [shareCompany]: 'Me too. It’s nice having someone across the table.',
  [shareBoard]: 'Take your time. We can talk through a move whenever you like.',
  [dayBreak]: 'It’s good to sit down and have some company. I’ve been looking forward to that.',
  [goodDay]: 'Glad to hear it. This game’s a nice bit of mine.',
  [longDay]: 'Then let’s take our time over this game.',
  [generalInterest]: 'I get so caught up in it that I forget to check the time.',
  [shareInterest]: 'A little time to yourself makes a difference, doesn’t it?',
};

export function tablePrompts(g: Game, m: Match): string[] {
  // Keep the choices beside the line they belong to until the resident has answered.
  const latest = m.chat?.at(-1);
  const last = latest?.reply ? latest : m.chat?.at(-2);
  const words = ' ' + (last?.reply ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
  const matches = voiceOf(g, m.resident!)?.tableThreads?.filter((thread) =>
    thread.mentions.some((cue) => words.includes(' ' + cue.toLowerCase() + ' ')),
  );
  if (matches?.length) {
    const followUp = matches.find((thread) => thread.followUp.said !== last?.said)?.followUp.said;
    const share = matches.find((thread) => thread.share.said !== last?.said)?.share.said;
    return [followUp, share, backToGame].filter((line): line is string => !!line);
  }
  if (last?.topic === 'day') return [dayBreak, longDay, backToGame];
  if (last?.topic === 'interest') return [generalInterest, shareInterest, backToGame];
  if (last?.topic === 'move' || last?.topic === 'hint') return ['Any advice?', shareBoard, backToGame].filter((said) => said !== last.said);
  if (last?.topic && last.topic !== 'close') return [askInterest, shareCompany, backToGame].filter((said) => said !== last.said);
  return [day, askInterest, 'Any advice?'];
}

const normal = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[.!?]+$/, '');

export function writtenFollowUp(sheet: VoiceSheet | undefined, said: string) {
  const words = normal(said);
  for (const thread of sheet?.tableThreads ?? []) {
    for (const line of [thread.followUp, thread.share]) {
      if (normal(line.said) === words) return { topic: 'follow-up', written: line.answer };
    }
  }
  for (const [prompt, answer] of Object.entries(written)) {
    if (normal(prompt) === words) return { topic: prompt === backToGame ? 'close' : 'follow-up', written: answer };
  }
}
