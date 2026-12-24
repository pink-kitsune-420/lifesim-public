// The narrator (T-1301): with a model that is answering, scene openings (life events included) and the day's recap are
// retold in the model's words. The written text is always told first and stays when the model is off, down or slow,
// or when its retelling fails the line check (no names, people or places the player couldn't know; no meta talk).
//
// How: a hook notes each such narration in a small queue (an event), only while the model is known to be up, so a
// game with the AI off logs exactly what it did before. An `auto` follow-up step asks the model in `prepare` and
// records the checked retelling as events (`narrate.revise`, and `story.retell` for an open scene), so replay never
// needs the model. Headless runs perform the step without `prepare`: the written text stays.

import {
  fmtClock,
  fmtDay,
  SLOTS,
  type Game,
  type GameEvent,
  type Id,
  type Json,
  type ModDefinition,
  type NarrateData,
  type Panel,
  type PanelBlock,
} from '@lifesim/engine';
import { providerFor, type ChatMessage, type JsonSchema } from '@lifesim/mod-ai';
import { checkLine, continuityFor, narrationContext } from '@lifesim/mod-ai-dialogue';
import { candidates, matchWords, pickMessages, type Proposal } from './act';
import { settleWrite, writeJob, type DramaWriterDef, type Written } from '@lifesim/mod-drama';
import { checkWritten, EVENT_SCHEMA, eventMessages } from './events';

export * from './act';
export * from './events';

export interface NarrationJob {
  /** The `narrate` event to retell. */
  seq: number;
  kind: 'opening' | 'recap';
  /** The written text. */
  text: string;
  /** For an opening: the story it opened. */
  story?: string;
}
/** What `prepare` found out: the checked retelling, or why there is none. */
interface Told {
  seq: number;
  text: string | null;
  issues: string[];
  ms: number;
}

/** At most this many retellings wait; older ones are let go (their written text stays). */
export const NARRATOR_QUEUE = 3;
export const NARRATE_SCHEMA: JsonSchema = {
  type: 'object',
  properties: { text: { type: 'string', minLength: 1, maxLength: 600 } },
  required: ['text'],
  additionalProperties: false,
};
const MIN_CHARS = 20;
const MAX_CHARS = 420;

export const narrationQueue = (game: Game): NarrationJob[] => (game.world.flags.narratorQueue as unknown as NarrationJob[] | undefined) ?? [];
/** The model has answered and isn't known to be down: worth asking. */
const answering = (game: Game) => providerFor(game.content)?.status.state === 'ok';

const STYLE = [
  'You are the narrator of a quiet, grounded slice-of-life story told to the reader in the second person ("you"), present tense.',
  'Retell the passage you are given in your own words: one to three sentences, under 60 words, plain and warm, no purple prose.',
  'Keep every fact in it. Add nothing: no new people, names, places, objects, events or feelings the passage does not give.',
  'Use only names that appear in the facts. Never mention choices, options, the game, the reader, or yourself.',
  'Reply with JSON only: {"text": "..."}.',
].join(' ');

/** The prompt: what the narrator may use, and the passage to retell. */
export function narrationMessages(game: Game, viewer: Id, job: NarrationJob): ChatMessage[] {
  const me = game.char(viewer);
  const place = game.world.places[me.location];
  const here = game
    .presentAt(me.location, viewer)
    .map((c) => game.displayName(viewer, c.id))
    .slice(0, 6);
  const facts = [
    `It is ${fmtDay(game.world.time)}, ${fmtClock(game.world.time)}.`,
    place ? `You are at ${place.name}.` : '',
    here.length ? `Also here: ${here.join(', ')}.` : '',
    job.kind === 'recap' ? 'This is the end-of-day summary of the day that just ended; keep the day it names first.' : 'This opens a scene.',
  ]
    .filter(Boolean)
    .join(' ');
  return [
    { role: 'system', content: STYLE },
    { role: 'user', content: `Facts: ${facts}\nPassage:\n${job.text}` },
  ];
}

/** Check a retelling: any issue at all (a removed sentence included) means the written text stays. */
export function checkNarration(game: Game, viewer: Id, job: NarrationJob, raw: string): { text: string | null; issues: string[] } {
  const r = checkLine(raw, narrationContext(game, viewer, job.text));
  const issues = r.issues.map((i) => (i.word ? `${i.kind}:${i.word}` : i.kind));
  const text = r.text?.trim() ?? '';
  if (text.length < MIN_CHARS) issues.push('too-short');
  if (text.length > MAX_CHARS) issues.push('too-long');
  if (/[{}<>]|\bhttps?:/i.test(text)) issues.push('markup');
  return { text: issues.length ? null : text, issues };
}

export const narrator: ModDefinition = {
  id: 'narrator',
  name: 'AI narrator',
  version: '0.2.0',
  description:
    "Scene openings, life events and the day's recap retold by the AI model in its own words, checked like any line. Without the AI (or when it's down) the written text is used.",
  requires: { ai: '^0.1.0', 'ai-dialogue': '^0.1.0' },
  optional: { story: '^0.1.0', diary: '^0.1.0', drama: '^0.2.0' },
  setup(api) {
    // Each player has their own (see seats.ts).
    api.personal('narratorQueue');
    api.event<{ job: NarrationJob }>({
      id: 'narrator.queue',
      reduce(world, d) {
        const q = (world.flags.narratorQueue as unknown as NarrationJob[] | undefined) ?? [];
        world.flags.narratorQueue = [...q, d.job].slice(-NARRATOR_QUEUE) as unknown as Json;
      },
    });
    api.event<{ seq: number; source: 'ai' | 'written'; issues: string[]; ms?: number }>({
      id: 'narrator.done',
      reduce(world, d) {
        const q = (world.flags.narratorQueue as unknown as NarrationJob[] | undefined) ?? [];
        const left = q.filter((j) => j.seq !== d.seq);
        if (left.length) world.flags.narratorQueue = left as unknown as Json;
        else delete world.flags.narratorQueue;
      },
    });

    // What gets retold: a story's opening (its narration right after `story.start`) and the diary's recap.
    api.on('narrate', (ev, game) => {
      if (!answering(game)) return;
      const d = (ev as GameEvent<NarrateData>).data;
      const before = game.log.at(-2);
      let job: NarrationJob | null = null;
      if (d.tag === 'recap') job = { seq: ev.seq, kind: 'recap', text: d.text };
      else if (d.tag === 'story' && before?.type === 'story.start' && before.seq === ev.seq - 1) {
        const story = (before.data as { id: string }).id;
        // A life event the model wrote (T-1604) is in its words already.
        if (story !== 'drama.written') job = { seq: ev.seq, kind: 'opening', text: d.text, story };
      }
      if (job) game.emit('narrator.queue', { job });
    });

    // ---- life events written by the model (T-1604) ----------------------------------------------
    if (api.isLoaded('drama')) {
      api.worldOption({
        id: 'narrator.events',
        label: 'AI-written life events',
        type: 'boolean',
        default: true,
        description:
          'With the AI answering, life events from your own life are written by the model (checked: only people and places you know, small effects). Otherwise the written ones play.',
      });
      api.registry<DramaWriterDef>('drama-writers').add({
        id: 'narrator',
        ready: (game) => answering(game) && game.option<boolean>('narrator.events'),
      });
      api.action({
        id: 'narrator.write',
        label: 'The narrator writes what happens',
        category: 'Story',
        auto: true,
        minutes: 0,
        visible: (ctx) => ctx.actor.id === ctx.world.playerId && !!writeJob(ctx.game),
        async prepare(ctx): Promise<Json> {
          const job = writeJob(ctx.game)!;
          const provider = providerFor(ctx.game.content);
          if (!provider) return { at: job.at, written: null, issues: ['no-model'], ms: 0 };
          const r = await provider.complete({
            context: continuityFor(ctx.game, 'story'),
            messages: eventMessages(ctx.game, job),
            schema: EVENT_SCHEMA(job.options.length),
            schemaName: 'event',
            maxTokens: 500,
            temperature: 0.8,
          });
          if (!r.ok) return { at: job.at, written: null, issues: [r.error.kind], ms: r.ms };
          const checked = checkWritten(ctx.game, job, r.json);
          return { at: job.at, written: checked.written as unknown as Json, issues: checked.issues, ms: r.ms };
        },
        perform(ctx) {
          const job = writeJob(ctx.game);
          if (!job) return;
          const told = ctx.prepared as { at: number; written: Written | null; issues: string[] } | undefined;
          // Not asked (a headless run) or asked about another job: the written event plays.
          if (!told || told.at !== job.at) return settleWrite(ctx.game, null, 'written', ['not-asked']);
          settleWrite(ctx.game, told.written, 'ai', told.issues);
        },
      });
    }

    // ---- say what you do (T-1302) ----------------------------------------------------------------
    api.event<Proposal>({
      id: 'narrator.proposal',
      reduce(world, d) {
        world.flags.doProposal = d as unknown as Json;
      },
    });
    api.event<Record<string, never>>({
      id: 'narrator.dismiss',
      reduce(world) {
        delete world.flags.doProposal;
      },
    });
    api.action({
      id: 'narrator.do',
      label: 'Ask the narrator',
      category: 'Story',
      listed: false,
      minutes: 0,
      // The Act search box sends its text here when the player asks (T-1404): no box of its own.
      input: { label: 'What do you do?', placeholder: 'e.g. get something to eat', maxLength: 120, act: true },
      visible: (ctx) => ctx.actor.id === ctx.world.playerId,
      // With a model that isn't known to be down: it picks a number from the real options. Otherwise words decide.
      async prepare(ctx): Promise<Json> {
        const provider = providerFor(ctx.game.content);
        if (!provider?.settings.enabled || provider.status.state === 'down' || provider.status.state === 'disabled') return null;
        const options = candidates(ctx.game, ctx.actor.id);
        const r = await provider.complete({
          context: continuityFor(ctx.game, 'narration'),
          messages: pickMessages(ctx.input ?? '', options),
          schema: {
            type: 'object',
            properties: { pick: { type: 'integer', minimum: 0, maximum: options.length } },
            required: ['pick'],
            additionalProperties: false,
          },
          schemaName: 'pick',
          maxTokens: 20,
          temperature: 0,
        });
        const n = r.ok ? (r.json as { pick?: unknown } | undefined)?.pick : undefined;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > options.length) return null;
        return { key: n === 0 ? null : options[n - 1]!.key };
      },
      perform(ctx) {
        const g = ctx.game;
        const input = (ctx.input ?? '').trim();
        const options = candidates(g, ctx.actor.id);
        const picked = ctx.prepared as { key: string | null } | null | undefined;
        // The model's pick counts only if it is one of the options open now (the engine checks it again on "Do it").
        const fromModel = picked && (picked.key === null || options.some((o) => o.key === picked.key));
        const o = fromModel ? (options.find((x) => x.key === picked.key) ?? null) : matchWords(g, ctx.actor.id, input, options);
        g.emit<Proposal>('narrator.proposal', {
          input,
          key: o?.key ?? null,
          label: o?.label ?? null,
          actionId: o?.actionId ?? null,
          source: fromModel ? 'model' : 'words',
          seq: g.log.length ? g.log.at(-1)!.seq + 1 : 1,
        });
      },
    });
    api.action({
      id: 'narrator.dismiss',
      label: 'Never mind',
      category: 'Story',
      listed: false,
      minutes: 0,
      visible: (ctx) => ctx.actor.id === ctx.world.playerId && !!ctx.world.flags.doProposal,
      perform: (ctx) => ctx.game.emit('narrator.dismiss', {}),
    });
    api.panel({ id: 'narrator.act', slot: SLOTS.act, order: 10, render: renderAct });

    api.action({
      id: 'narrator.tell',
      label: 'The narrator retells it',
      category: 'Story',
      auto: true,
      minutes: 0,
      visible: (ctx) => ctx.actor.id === ctx.world.playerId && narrationQueue(ctx.game).length > 0,
      async prepare(ctx): Promise<Json> {
        const job = narrationQueue(ctx.game)[0]!;
        const provider = providerFor(ctx.game.content);
        if (!provider) return { seq: job.seq, text: null, issues: ['no-model'], ms: 0 } satisfies Told;
        const r = await provider.complete({
          context: continuityFor(ctx.game, 'narration'),
          messages: narrationMessages(ctx.game, ctx.actor.id, job),
          schema: NARRATE_SCHEMA,
          schemaName: 'narrate',
          maxTokens: 160,
          temperature: 0.8,
        });
        if (!r.ok) return { seq: job.seq, text: null, issues: [r.error.kind], ms: r.ms } satisfies Told;
        const raw = (r.json as { text?: unknown } | undefined)?.text;
        if (typeof raw !== 'string') return { seq: job.seq, text: null, issues: ['schema'], ms: r.ms } satisfies Told;
        return { seq: job.seq, ...checkNarration(ctx.game, ctx.actor.id, job, raw), ms: r.ms } satisfies Told;
      },
      perform(ctx) {
        const g = ctx.game;
        const job = narrationQueue(g)[0];
        if (!job) return;
        const told = ctx.prepared as unknown as Told | undefined;
        const text = told?.seq === job.seq ? told.text : null;
        g.emit('narrator.done', {
          seq: job.seq,
          source: text ? 'ai' : 'written',
          issues: told?.seq === job.seq ? told.issues : ['not-asked'],
          ...(told ? { ms: told.ms } : {}),
        });
        if (!text) return;
        g.emit('narrate.revise', { seq: job.seq, text });
        // The open scene's dialog shows its opening too.
        const story = g.world.flags.story as { id?: string } | undefined;
        if (job.story && story?.id === job.story && g.content.isLoaded('story')) g.emit('story.retell', { from: job.text, text });
      },
    });
  },
};

/** Events that don't count as the player doing something (a proposal stays fresh through them). */
const QUIET = (type: string) => type.startsWith('narrat') || type === 'story.retell';

/** The proposal still on offer: made now, with nothing done since. */
export function freshProposal(game: Game): Proposal | null {
  const p = game.world.flags.doProposal as unknown as Proposal | undefined;
  if (!p?.seq) return null;
  for (let i = game.log.length - 1; i >= 0; i--) {
    const ev = game.log[i]!;
    if (ev.seq <= p.seq) return ev.seq === p.seq ? p : null;
    if (!QUIET(ev.type) && game.mine(ev)) return null;
  }
  return null;
}

function renderAct(game: Game, ctx: { viewer: Id }): Panel | null {
  if (ctx.viewer !== game.world.playerId) return null;
  // The typed line comes from the Act search box (T-1404); this panel shows what the narrator made of it.
  const blocks: PanelBlock[] = [];
  const p = freshProposal(game);
  if (p) {
    // The real option, as it stands now: its own key, so "Do it" is exactly that button.
    const o = p.actionId ? game.options(ctx.viewer, { action: p.actionId }).find((x) => x.key === p.key) : undefined;
    const never = game.options(ctx.viewer, { action: 'narrator.dismiss' })[0];
    if (!o) blocks.push({ type: 'text', text: `Nothing you can do here fits "${p.input}".`, tone: 'muted' });
    else {
      blocks.push({
        type: 'text',
        text: `"${p.input}": ${o.label}${o.minutes ? ` (${o.minutes >= 60 ? `${Math.round(o.minutes / 6) / 10} h` : `${o.minutes} min`})` : ''}?`,
      });
      blocks.push({
        type: 'actions',
        actions: [
          { label: 'Do it', key: o.key, enabled: o.enabled, ...(o.reason ? { reason: o.reason } : {}) },
          ...(never ? [{ label: 'Never mind', key: never.key, enabled: true }] : []),
        ],
      });
    }
  }
  const waiting = game.pending?.actionId === 'narrator.do' ? 'Thinking about that…' : undefined;
  if (!blocks.length && !waiting) return null;
  return { blocks, waiting };
}
