// Storylets (T-1101): situations in a few steps, with choices, instead of one-off actions. A storylet is data
// (steps, each with text and choices); the mod keeps which one is playing, offers the current step's choices as
// options, and shows them in the dialog slot. Text is worked out when a step is reached and stored in the event, so
// replay never recomputes it. Settings and other mods add storylets to the `storylets` registry and start them with
// `startStory`; one plays at a time, and others wait their turn (or for a conversation to end).

import { SLOTS, type ActionCtx, type Character, type Game, type Id, type Json, type ModApi, type ModDefinition, type Panel } from '@lifesim/engine';

export type StoryTone = 'scene' | 'good' | 'warn' | 'bad';

/** What a storylet's text and choices can see. */
export interface StoryCtx {
  game: Game;
  /** The player. */
  actor: Character;
  /** Who the story is with, if anyone. */
  with?: Id;
  /** Values set when it started or by earlier choices ("amount": "€40"). */
  vars: Record<string, string>;
  /** Nobody chose: the story timed out and took its fallback (the player wasn't there, so it wasn't a refusal). */
  timedOut?: boolean;
}

export interface StoryOutcome {
  /** Shown after the choice (narrated). */
  text?: string;
  tone?: StoryTone;
  /** The next step's id; none ends the story. */
  next?: string;
  /** Values for later steps. */
  vars?: Record<string, string>;
}

export interface StoryChoice {
  id: string;
  label: string | ((c: StoryCtx) => string);
  /** true, false (not offered), or the reason it can't be chosen (shown, disabled). */
  available?(c: StoryCtx): boolean | string;
  /** Game minutes the choice takes. Default 0. */
  minutes?: number;
  timeNote?: string;
  /** Reserve people or resources before the choice advances the clock. */
  start?(c: StoryCtx): void;
  /** What happens. Change the world only through events and helpers that emit them. */
  choose(c: StoryCtx): StoryOutcome | void;
  /** Taken by itself if nobody chooses for STORY_TIMEOUT (a player who walked away). Default: the last choice. */
  fallback?: boolean;
}

/** A story left unanswered this long (game minutes) ends with its fallback choice. */
export const STORY_TIMEOUT = 12 * 60;

export interface StoryStep {
  frame?: {
    image?: string;
    audio?: string;
    video?: string;
    seconds: number;
    advance?: string;
    hotspots?: { choice: string; x: number; y: number }[];
  };
  suspended?(game: Game): boolean;
  text: string | ((c: StoryCtx) => string);
  tone?: StoryTone;
  choices: StoryChoice[];
}

export interface StoryletDef {
  awaitPlayer?: boolean;
  version?: string;
  illustration?: 'leak' | 'companions';
  id: string;
  title: string | ((c: StoryCtx) => string);
  /**
   * What a picture of this moment shows (T-1605), for a mod that draws pictures: things and a setting, no people
   * ("a heavy wardrobe on a narrow stairwell landing"). Worked out when the story starts and kept with it.
   */
  picture?: string | ((c: StoryCtx) => string);
  /** The first step is `start` unless given. */
  start?: string;
  steps: Record<string, StoryStep>;
}

/** The story playing now (world.flags.story). */
export interface ActiveStory {
  id: string;
  title: string;
  step: string;
  with?: Id;
  vars: Record<string, string>;
  since: number;
  /** What has been said and chosen in this story, for the dialog. */
  lines: { text: string; me?: boolean; tone?: StoryTone }[];
  /** What a picture of this moment shows, if the storylet says (T-1605). */
  picture?: string;
  pictureIdentity?: string;
}

export interface QueuedStory {
  step?: string;
  id: string;
  with?: Id;
  vars: Record<string, string>;
  at: number;
}

export const storylets = (game: Game) => game.content.customRegistry<StoryletDef>('storylets');
export const activeStory = (game: Game): ActiveStory | undefined => game.world.flags.story as unknown as ActiveStory | undefined;
export const storyQueue = (game: Game): QueuedStory[] => (game.world.flags.storyQueue as unknown as QueuedStory[] | undefined) ?? [];

interface RuntimeCustomChoiceSpec {
  id: string;
  label: string;
  outcomeText: string;
  tone?: StoryTone;
  minutes?: number;
  nextStepId?: string;
  effects?: {
    moneyDelta?: number;
    energyDelta?: number;
    funDelta?: number;
    socialDelta?: number;
    affectionDelta?: number;
    familiarityDelta?: number;
    memoryText?: string;
    conditionId?: Id;
    conditionMinutes?: number;
  };
}

interface RuntimeCustomStepSpec {
  id: string;
  text: string;
  tone?: StoryTone;
  choices: RuntimeCustomChoiceSpec[];
}

interface RuntimeCustomStoryletSpec {
  id: Id;
  title: string;
  startStepId?: string;
  steps: RuntimeCustomStepSpec[];
}

function compileCustomStorylet(spec: RuntimeCustomStoryletSpec): StoryletDef {
  const steps: Record<string, StoryStep> = {};
  for (const st of spec.steps) {
    steps[st.id] = {
      text: st.text,
      tone: st.tone ?? 'scene',
      choices: st.choices.map((ch) => ({
        id: ch.id,
        label: ch.label,
        minutes: ch.minutes ?? 10,
        choose(c) {
          const eff = ch.effects;
          if (eff) {
            const statDelta: Record<string, number> = {};
            if (eff.energyDelta) statDelta['need.energy'] = eff.energyDelta;
            if (eff.funDelta) statDelta['need.fun'] = eff.funDelta;
            if (eff.socialDelta) statDelta['need.social'] = eff.socialDelta;
            if (eff.moneyDelta) statDelta['money'] = eff.moneyDelta;
            if (Object.keys(statDelta).length) c.game.addStats(c.actor.id, statDelta);
            if (c.with && (eff.affectionDelta || eff.familiarityDelta)) {
              c.game.relate(c.actor.id, c.with, {
                ...(eff.affectionDelta ? { affection: eff.affectionDelta } : {}),
                ...(eff.familiarityDelta ? { familiarity: eff.familiarityDelta } : {}),
              });
            }
            if (eff.conditionId && c.game.content.conditions.has(eff.conditionId)) {
              c.game.addCondition(c.actor.id, eff.conditionId, eff.conditionMinutes ?? 180);
            }
            if (eff.memoryText) {
              c.game.remember(c.actor.id, c.with ? [c.with] : [c.actor.id], eff.memoryText, { kind: 'story', salience: 6 });
            }
          }
          return {
            text: ch.outcomeText,
            tone: ch.tone ?? 'scene',
            ...(ch.nextStepId && spec.steps.some((x) => x.id === ch.nextStepId) ? { next: ch.nextStepId } : {}),
          };
        },
      })),
    };
  }
  return {
    id: spec.id,
    title: spec.title,
    start: spec.startStepId ?? spec.steps[0]?.id ?? 'start',
    steps,
  };
}

/** Resolve a registered storylet OR a runtime user/AI-authored custom storylet from `world.flags.customStorylets`. */
export function resolveStorylet(game: Game, id: string): StoryletDef | undefined {
  const builtIn = storylets(game)?.get(id);
  if (builtIn) return builtIn;
  const custom = (game.world.flags.customStorylets as unknown as RuntimeCustomStoryletSpec[] | undefined) ?? [];
  const found = custom.find((s) => s.id === id);
  return found ? compileCustomStorylet(found) : undefined;
}

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{([A-Za-z_.]+)\}/g, (w, k: string) => vars[k] ?? w);

function storyCtx(game: Game, s: { with?: Id; vars: Record<string, string> }): StoryCtx {
  const vars = { ...(s.with && game.world.characters[s.with] ? game.vars(s.with) : {}), ...s.vars };
  return { game, actor: game.player, ...(s.with ? { with: s.with } : {}), vars };
}

const textOf = (t: string | ((c: StoryCtx) => string), c: StoryCtx) => fill(typeof t === 'function' ? t(c) : t, c.vars);

/** Another mod's dialog (a conversation) is open: a story waits for it. */
function otherDialogOpen(game: Game): boolean {
  return game.openPanels(SLOTS.dialog, { viewer: game.world.playerId }).some((id) => id !== 'story.dialog');
}

/**
 * Start a storylet now, or queue it if one is playing or a conversation is open. `vars` fill `{placeholders}` in its
 * text; `with` is who it is with (their name and pronouns are placeholders too). Returns false if `id` is unknown.
 */
export function startStory(game: Game, id: string, opts: { with?: Id; vars?: Record<string, string>; step?: string } = {}): boolean {
  const story = resolveStorylet(game, id);
  if (!story || (opts.step && !story.steps[opts.step])) return false;
  const q: QueuedStory = {
    id,
    ...(opts.step ? { step: opts.step } : {}),
    vars: opts.vars ?? {},
    at: game.world.time,
    ...(opts.with ? { with: opts.with } : {}),
  };
  game.emit('story.queue', { story: q as unknown as Json });
  next(game);
  return true;
}

/** Begin the next queued story if nothing is in the way. */
function next(game: Game): void {
  if (activeStory(game) || otherDialogOpen(game)) return;
  const q = storyQueue(game)[0];
  if (!q) return;
  const def = resolveStorylet(game, q.id);
  if (!def) {
    game.emit('story.unqueue', {});
    return;
  }
  const c = storyCtx(game, q);
  const step = q.step ?? def.start ?? 'start';
  const text = textOf(def.steps[step]!.text, c);
  const picture = def.picture ? textOf(def.picture, c).trim() : '';
  game.emit('story.start', {
    id: def.id,
    title: textOf(def.title, c),
    step,
    with: q.with ?? null,
    vars: q.vars,
    text,
    tone: def.steps[step]!.tone ?? 'scene',
    ...(picture
      ? {
          picture,
          pictureIdentity: JSON.stringify([
            game.content.scenarios.ownerOf(game.world.scenario),
            game.player.location,
            def.id,
            step,
            q.with ?? null,
            q.with ? game.world.characters[q.with]?.descriptor : null,
            q.with ? game.world.characters[q.with]?.flags.appearance : null,
          ]),
        }
      : {}),
  });
  game.narrate(text, def.steps[step]!.tone ?? 'scene', undefined, { tag: 'story', who: q.with ? [q.with] : [] });
  // A wait or a quiet evening stops here: the scene wants an answer (T-1203).
  game.interrupt(textOf(def.title, c));
}

function choicesNow(game: Game): { def: StoryletDef; step: StoryStep; c: StoryCtx } | null {
  const s = activeStory(game);
  let def = s && resolveStorylet(game, s.id);
  if (s && (!def?.steps[s.step] || (def.version && s.vars.sceneVersion !== def.version))) {
    def = {
      id: s.id,
      title: s.title,
      awaitPlayer: true,
      steps: {
        [s.step]: {
          text: 'Scene unavailable',
          choices: [{ id: 'recover', label: 'End unavailable scene and return to your day', choose: () => ({}) }],
        },
      },
    };
  }
  const step = def?.steps[s!.step];
  return s && def && step ? { def, step, c: storyCtx(game, s) } : null;
}

/** Take choice `id` of the current step (the action, or the timeout). */
function choose(g: Game, id: string | undefined, timedOut = false): void {
  const now = choicesNow(g);
  const ch = now?.step.choices.find((x) => x.id === id);
  if (!now || !ch) return;
  const label = textOf(ch.label, now.c);

  const out = ch.choose(timedOut ? { ...now.c, timedOut } : now.c) ?? {};
  // The outcome's text sees the values the choice set.
  const c2 = { ...now.c, vars: { ...now.c.vars, ...(out.vars ?? {}) } };
  const text = out.text ? fill(out.text, c2.vars) : null;
  const step = out.next ? now.def.steps[out.next] : undefined;
  const nextText = step ? textOf(step.text, c2) : null;
  const s = activeStory(g)!;
  g.emit('story.choose', {
    choice: ch.id,
    label,
    text,
    tone: out.tone ?? 'scene',
    next: step ? out.next! : null,
    nextText,
    vars: out.vars ?? {},
  });
  const who = s.with ? [s.with] : [];
  if (text) g.narrate(text, out.tone ?? 'scene', undefined, { tag: 'story', who });
  if (nextText) g.narrate(nextText, step!.tone ?? 'scene', undefined, { tag: 'story', who });
  if (!step) next(g);
}

export function registerStory(api: ModApi): void {
  api.defineRegistry<StoryletDef>('storylets');

  api.event<{ story: QueuedStory }>({
    id: 'story.queue',
    noise: true,
    reduce(world, d) {
      world.flags.storyQueue = [...((world.flags.storyQueue as unknown as QueuedStory[] | undefined) ?? []), d.story] as unknown as Json;
    },
  });
  api.event<Record<string, never>>({
    id: 'story.unqueue',
    noise: true,
    reduce(world) {
      const q = (world.flags.storyQueue as unknown as QueuedStory[] | undefined) ?? [];
      world.flags.storyQueue = q.slice(1) as unknown as Json;
    },
  });
  // A later telling of a line already in the story (a narrator's, T-1301): the dialog shows it in its place.
  api.event<{ from: string; text: string }>({
    id: 'story.retell',
    reduce(world, d) {
      const s = world.flags.story as unknown as ActiveStory | undefined;
      const line = s?.lines.find((l) => l.text === d.from && !l.me);
      if (line) line.text = d.text;
    },
    lines: (d) => [d.text],
  });
  api.event<{
    id: string;
    title: string;
    step: string;
    with: Id | null;
    vars: Record<string, string>;
    text: string;
    tone: StoryTone;
    picture?: string;
    pictureIdentity?: string;
  }>({
    id: 'story.start',
    reduce(world, d) {
      const q = (world.flags.storyQueue as unknown as QueuedStory[] | undefined) ?? [];
      world.flags.storyQueue = q.slice(1) as unknown as Json;
      const s: ActiveStory = {
        id: d.id,
        title: d.title,
        step: d.step,
        vars: d.vars,
        since: world.time,
        lines: [{ text: d.text, tone: d.tone }],
        ...(d.with ? { with: d.with } : {}),
        ...(d.picture ? { picture: d.picture } : {}),
        ...(d.pictureIdentity ? { pictureIdentity: d.pictureIdentity } : {}),
      };
      world.flags.story = s as unknown as Json;
    },
    describe: (d) => d.title,
  });
  api.event<{
    choice: string;
    label: string;
    text: string | null;
    tone: StoryTone;
    next: string | null;
    nextText: string | null;
    vars: Record<string, string>;
  }>({
    id: 'story.choose',
    reduce(world, d) {
      const s = world.flags.story as unknown as ActiveStory | undefined;
      if (!s) return;
      s.lines.push({ text: d.label, me: true });
      if (d.text) s.lines.push({ text: d.text, tone: d.tone });
      s.vars = { ...s.vars, ...d.vars };
      if (d.next) {
        s.step = d.next;
        if (d.nextText) s.lines.push({ text: d.nextText });
      } else delete world.flags.story;
    },
    describe: (d) => `Chose: ${d.label}`,
  });

  api.action({
    id: 'story.choose',
    label: (ctx) => ctx.variant?.label ?? 'Choose',
    category: 'Story',
    listed: false,
    visible: (ctx) => ctx.actor.id === ctx.world.playerId && !!activeStory(ctx.game),
    variants(ctx) {
      const now = choicesNow(ctx.game);
      if (!now) return [];
      return now.step.choices
        .filter((ch) => (ch.available ? ch.available(now.c) : true) !== false)
        .map((ch) => ({ key: ch.id, label: textOf(ch.label, now.c), data: { choice: ch.id } }));
    },
    available(ctx) {
      const now = choicesNow(ctx.game);
      const ch = now?.step.choices.find((x) => x.id === (ctx.variant?.data as { choice?: string } | undefined)?.choice);
      if (!now || !ch) return 'Not now.';
      const ok = ch.available ? ch.available(now.c) : true;
      return ok === false ? 'Not now.' : ok;
    },
    minutes: (ctx) => {
      const now = choicesNow(ctx.game);
      return now?.step.choices.find((x) => x.id === (ctx.variant?.data as { choice?: string } | undefined)?.choice)?.minutes ?? 0;
    },
    start(ctx) {
      const now = choicesNow(ctx.game);
      now?.step.choices.find((ch) => ch.id === ctx.variant?.key)?.start?.(now.c);
    },
    perform(ctx: ActionCtx) {
      choose(ctx.game, (ctx.variant?.data as { choice?: string } | undefined)?.choice);
    },
  });

  // Waiting stories start when the way is clear (a conversation ended); one left unanswered ends by itself.
  api.system({
    id: 'story.next',
    each: 'player',
    run(game) {
      const s = activeStory(game);
      if (s && game.world.time - s.since >= STORY_TIMEOUT) {
        const now = choicesNow(game);
        if (now?.def.awaitPlayer) return;
        const ok = now?.step.choices.filter((ch) => (ch.available ? ch.available(now.c) : true) === true) ?? [];
        const pick = ok.find((ch) => ch.fallback) ?? ok.at(-1);
        if (pick) choose(game, pick.id, true);
        else game.emit('story.choose', { choice: '', label: 'Let it go', text: null, tone: 'scene', next: null, nextText: null, vars: {} });
      }
      next(game);
    },
  });
  api.on('talk.end', (_e, game) => next(game));
  // Each player has their own (see seats.ts).
  api.personal('story', 'storyQueue');

  api.panel({ id: 'story.dialog', slot: SLOTS.dialog, order: 5, render: renderStory });
}

function renderStory(game: Game, ctx: { viewer: Id }): Panel | null {
  const s = activeStory(game);
  if (!s || ctx.viewer !== game.world.playerId) return null;
  // Only this action's options: panels render often (other mods ask whether a dialog is open).
  const opts = game.options(ctx.viewer, { action: 'story.choose' });
  const current = choicesNow(game);
  const step = current?.step;
  const title = typeof current?.def.title === 'string' ? textOf(current.def.title, current.c) : s.title;
  if (step?.suspended?.(game)) return null;
  const frame = step?.frame;
  if (frame) {
    const caption = s.lines.at(-1)?.text ?? '';
    return {
      title,
      blocks: [
        {
          type: 'frame',
          id: s.id + '-' + s.step,
          caption,
          seconds: frame.seconds,
          image: frame.image,
          audio: frame.audio,
          video: frame.video,
          advance: opts.find((o) => o.enabled && o.variant === frame.advance)?.key,
          hotspots: (frame.hotspots ?? []).flatMap((h) => {
            const o = opts.find((o) => o.enabled && o.variant === h.choice);
            return o ? [{ key: o.key, label: o.label, x: h.x, y: h.y }] : [];
          }),
        },
        { type: 'actions', actions: opts.map((o) => ({ label: o.label, key: o.key, enabled: o.enabled, reason: o.reason })) },
      ],
    };
  }
  // Choices the step offers but can't be taken now are shown with the reason.
  return {
    title,
    card: true,
    blocks: [
      {
        type: 'lines',
        lines: s.lines.map((l) => ({
          speaker: l.me ? 'You' : '',
          text: l.text,
          me: !!l.me,
          ...(l.tone && l.tone !== 'scene' ? { tone: l.tone } : {}),
        })),
      },
      {
        type: 'actions',
        actions: opts.map((o) => ({
          label: o.label,
          key: o.key,
          enabled: o.enabled,
          reason: o.reason,
          ...(o.minutes > 0 ? { minutes: o.minutes, timeNote: step?.choices.find((ch) => ch.id === o.variant)?.timeNote } : {}),
        })),
      },
    ],
  };
}

export const story: ModDefinition = {
  id: 'story',
  name: 'Storylets',
  version: '0.1.1',
  description: 'Situations in a few steps, with choices: life events, wants, dates. Other mods add the stories.',
  setup(api) {
    registerStory(api);
  },
};
