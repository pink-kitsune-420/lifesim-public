// The model check (T-1703): Settings › AI asks the server which model is loaded and times two short replies the size
// of a line in a conversation, then says in words whether it is quick enough to talk with, next to how the replies in
// play have been lately. It never changes the game.
import { SLOW_REPLY_MS, type Provider } from './provider';

export interface ModelCheck {
  ok: boolean;
  /** One sentence for the player: what answered and how fast, or why nothing did. */
  message: string;
  model?: string;
  /** Each timed reply, ms. */
  times?: number[];
  verdict?: 'quick' | 'usable' | 'slow';
  /** Replies in play lately (short ones), ms. */
  recent?: number[];
}

const SAMPLE = {
  type: 'object' as const,
  properties: { say: { type: 'string' as const, maxLength: 120 } },
  required: ['say'],
};
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

export async function checkModel(p: Provider, samples = 2): Promise<ModelCheck> {
  if (!p.settings.enabled) return { ok: false, message: 'The AI is turned off: people use their written lines.' };
  const recent = p.recentTimes?.() ?? [];
  const h = await p.health();
  if (!h.ok) return { ok: false, message: h.message, recent };
  const times: number[] = [];
  for (let i = 0; i < samples; i++) {
    const r = await p.complete({
      messages: [
        { role: 'system', content: 'You are a barista in a small café. Reply with JSON: one short friendly line.' },
        { role: 'user', content: i ? 'Is it always this busy?' : 'Morning! A coffee, please.' },
      ],
      schema: SAMPLE,
      schemaName: 'check',
      maxTokens: 60,
    });
    if (!r.ok) return { ok: false, message: r.error.message, model: h.model, times, recent };
    times.push(r.ms);
  }
  const usual = median(times);
  const verdict = usual <= SLOW_REPLY_MS * 0.67 ? 'quick' : usual <= SLOW_REPLY_MS ? 'usable' : 'slow';
  const said = {
    quick: 'Quick enough to talk with.',
    usable: 'Usable: now and then a line will be a written one.',
    slow: `Too slow to talk with (over ${SLOW_REPLY_MS / 1000} s): people will mostly use their written lines.`,
  }[verdict];
  return {
    ok: true,
    model: h.model,
    times,
    verdict,
    recent,
    message: `${h.model ?? p.settings.model} answered in ${times.map(secs).join(' and ')}. ${said}`,
  };
}
