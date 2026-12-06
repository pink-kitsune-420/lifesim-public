import { type ModApi } from '@lifesim/engine';
import { activeStory, startStory, type StoryletDef, type StoryStep, type StoryChoice } from '@lifesim/mod-story';
import { matchOf, startBoard, type BoardRules, type BoardResult } from '@lifesim/mod-activities';

type Ending = 'win' | 'loss' | 'draw' | 'forfeit';
type SceneChoice = { label: string; next: string; hotspot?: [number, number] };
type Puzzle = { board: string; branches: Record<Ending, string> };
type Frame = {
  id: string;
  caption: string;
  image?: string;
  audio?: string;
  video?: string;
  seconds?: number;
  next?: string;
  choices?: SceneChoice[];
  puzzle?: Puzzle;
  reward?: number;
};
export type ScenePack = { id: string; version: string; title: string; venues: string[]; frames: Frame[] };
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const short = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
function safeMedia(v: unknown, kind: 'image' | 'audio' | 'video') {
  const mime = { image: 'png|jpeg|webp', audio: 'wav|mpeg|ogg', video: 'mp4|webm' }[kind];
  return typeof v === 'string' && v.length <= 2_000_000 && new RegExp('^data:' + kind + '/(' + mime + ');base64,[a-zA-Z0-9+/]+=*$').test(v);
}
export function readScene(v: unknown, where: string, errors: string[], boards: string[]): ScenePack | undefined {
  const problem = (msg: string) => errors.push(where + ': ' + msg);
  if (
    !obj(v) ||
    !short(v.id, 96) ||
    !short(v.title, 80) ||
    !short(v.version, 24) ||
    !/^\d+\.\d+\.\d+$/.test(v.version) ||
    !Array.isArray(v.venues) ||
    !v.venues.length ||
    !v.venues.every((t) => short(t, 64)) ||
    !Array.isArray(v.frames) ||
    !v.frames.length ||
    v.frames.length > 64
  ) {
    problem('provide an id, title, version, venue tags and 1–64 frames');
    return;
  }
  const start = errors.length;
  const ids = new Set(v.frames.map((f) => (obj(f) ? f.id : null)));
  if (ids.size !== v.frames.length) problem('each frame needs a distinct id');
  for (const f of v.frames) {
    if (!obj(f) || !short(f.id, 60) || !/^[a-z][a-z0-9-]*$/.test(f.id) || !short(f.caption, 1500)) {
      problem('each frame needs a simple id and a caption');
      continue;
    }
    for (const k of ['image', 'audio', 'video'] as const)
      if (f[k] !== undefined && !safeMedia(f[k], k)) problem(f.id + ' has unsupported ' + k + ' media');
    if (f.seconds !== undefined && (typeof f.seconds !== 'number' || !Number.isFinite(f.seconds) || f.seconds < 1 || f.seconds > 120))
      problem(f.id + ' duration must be 1–120 seconds');
    if (f.reward !== undefined && (!Number.isInteger(f.reward) || Number(f.reward) < 0 || Number(f.reward) > 5))
      problem(f.id + ' reward must be 0–5 fun');
    if (f.next !== undefined && !ids.has(f.next)) problem(f.id + ' next frame is missing');
    if ([f.next, f.choices, f.puzzle].filter((x) => x !== undefined).length > 1) problem(f.id + ' must have a single transition type');
    if (f.choices !== undefined) {
      if (!Array.isArray(f.choices) || !f.choices.length || f.choices.length > 12) problem(f.id + ' choices must contain 1–12 entries');
      else
        for (const ch of f.choices) {
          if (!obj(ch) || !short(ch.label) || !ids.has(ch.next)) problem(f.id + ' has an invalid choice');
          else if (
            ch.hotspot !== undefined &&
            (!Array.isArray(ch.hotspot) ||
              ch.hotspot.length !== 2 ||
              ch.hotspot.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100))
          )
            problem(f.id + ' has invalid hotspot percentages');
        }
    }
    if (f.puzzle !== undefined) {
      if (!obj(f.puzzle) || !boards.includes(String(f.puzzle.board)) || !obj(f.puzzle.branches))
        problem(f.id + ' needs a board from this pack and outcome branches');
      else {
        const b = f.puzzle.branches;
        if (!['win', 'loss', 'draw', 'forfeit'].every((k) => ids.has(b[k]))) problem(f.id + ' has an invalid puzzle branch');
      }
    }
    if (f.reward && (f.next || f.choices || f.puzzle)) problem(f.id + ' grants a reward before the ending');
  }
  if (errors.length === start) return v as unknown as ScenePack;
}
export function registerScene(api: ModApi, scene: ScenePack) {
  const steps: Record<string, StoryStep> = {};
  const rewardKey = 'scene.reward.' + scene.id;
  for (const frame of scene.frames) {
    const choices: StoryChoice[] = [];
    if (frame.next) {
      choices.push({ id: 'next', label: 'Next frame', choose: () => ({ next: frame.next }) });
      choices.push({
        id: 'skip',
        label: 'Skip presentation',
        choose: () => {
          const seen = new Set([frame.id]);
          let next = frame.next!;
          while (!seen.has(next)) {
            seen.add(next);
            const target = scene.frames.find((f) => f.id === next)!;
            if (!target.next) break;
            next = target.next;
          }
          return { next };
        },
      });
    } else if (frame.choices)
      for (const [i, ch] of frame.choices.entries()) choices.push({ id: 'choice-' + i, label: ch.label, choose: () => ({ next: ch.next }) });
    else if (frame.puzzle) {
      const puzzle = frame.puzzle;
      choices.push({
        id: 'play',
        label: 'Play the postcard puzzle',
        choose: (c) => {
          const rules = c.game.content.customRegistry<BoardRules>('board-rules')?.get(puzzle.board);
          if (!rules) return { next: puzzle.branches.forfeit };
          startBoard(c.game, c.with ?? c.actor.id, rules, true);
          return { next: '$' + frame.id, vars: { match: matchOf(c.game)!.id } };
        },
      });
      steps['$' + frame.id] = {
        text: 'The puzzle is on the table.',
        suspended: (g) => !!matchOf(g),
        choices: [
          {
            id: 'resolve',
            label: 'Read the postcard',
            choose: (c) => {
              const last = c.game.world.flags['activities.lastResult'] as { id: string; outcome: BoardResult } | undefined;
              const key: Ending =
                last?.id === c.vars.match ? ({ red: 'win', black: 'loss', draw: 'draw', forfeit: 'forfeit' } as const)[last.outcome] : 'forfeit';
              return { next: puzzle.branches[key] };
            },
          },
        ],
      };
    } else
      choices.push({
        id: 'finish',
        label: 'Return to your day',
        choose: (c) => {
          if (frame.reward && !c.game.world.flags[rewardKey]) {
            c.game.setFlag(undefined, rewardKey, true);
            c.game.addStats(c.actor.id, { 'need.fun': frame.reward });
          }
          return {};
        },
      });
    steps[frame.id] = {
      text: frame.caption,
      choices,
      frame: {
        image: frame.image,
        audio: frame.audio,
        video: frame.video,
        seconds: frame.seconds ?? 5,
        advance: frame.next ? 'next' : undefined,
        hotspots: frame.choices?.flatMap((ch, i) => (ch.hotspot ? [{ choice: 'choice-' + i, x: ch.hotspot[0], y: ch.hotspot[1] }] : [])),
      },
    };
  }
  api
    .registry<StoryletDef>('storylets')
    .add({ id: scene.id, title: scene.title, start: scene.frames[0]!.id, steps, awaitPlayer: true, version: scene.version });
  api.action({
    id: scene.id,
    label: scene.title,
    category: 'Story',
    minutes: 0,
    visible: (c) => !!c.actor.isPlayer && scene.venues.some((t) => c.place.tags.includes(t)),
    available: (c) => !activeStory(c.game) || 'Finish the current scene first.',
    perform: (c) => {
      const companion = Object.values(c.world.characters).find((p) => !p.isPlayer && p.location === c.place.id);
      startStory(c.game, scene.id, { with: companion?.id, vars: { sceneVersion: scene.version } });
    },
  });
}
