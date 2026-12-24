// A diary (T-1104): at midnight the day just gone is written up in the player's own words, from what happened (the
// places they went, the scenes they played and what they chose, what they remember, the money), with no model. It
// shows in the feed as a short recap, in the Journal as an entry per day, and as a "Previously" card when a save is
// loaded. Setting-free: it reads the log and the player's memories, never another mod's state.

import {
  dayOf,
  fmtClock,
  MINUTES_PER_DAY,
  money,
  SLOTS,
  stripCurrencySuffix,
  WEEKDAYS,
  type Game,
  type Json,
  type ModApi,
  type ModDefinition,
  type Panel,
  type PanelBlock,
} from '@lifesim/engine';
import { MONEY, say } from '@lifesim/mod-core-life';

export interface DiaryEntry {
  day: number;
  /** The entry, first person: "A good day. Went to Bean & Bloom and Riverside Park. ..." */
  text: string;
  /** One line for the feed: "Tuesday, in short: a burst pipe; talked with Greta Holm. €12 down." */
  recap: string;
}
export interface PlayerDiaryNote {
  t: number;
  day: number;
  text: string;
}
interface DiaryState {
  entries: DiaryEntry[];
  /** Money at the start of the day being written. */
  money: number;
}

/** Entries kept in the save (the oldest go first). */
export const DIARY_KEEP = 120;

const stateOf = (game: Game): DiaryState | undefined => game.world.flags.diary as unknown as DiaryState | undefined;
export const diaryEntries = (game: Game): DiaryEntry[] => stateOf(game)?.entries ?? [];
export const playerDiaryNotesOf = (game: Game): PlayerDiaryNote[] => (game.world.flags.diaryNotes as unknown as PlayerDiaryNote[] | undefined) ?? [];

export function addPlayerDiaryNote(game: Game, rawText: string): { ok: boolean; message: string } {
  const text = rawText.trim().slice(0, 400);
  if (!text) return { ok: false, message: 'Write a short note first.' };
  game.emit('diary.note.add', { text });
  return { ok: true, message: 'Note saved to your journal.' };
}

const andList = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const sentence = (s: string) => (/[.!?…"”]$/.test(s) ? s : `${s}.`);
/** Lower-case the first letter mid-sentence, unless it starts a name ("Greta Holm came over", "Old Town Library"). */
function lowerFor(game: Game): (s: string) => string {
  const names = new Set<string>();
  for (const c of Object.values(game.world.characters)) names.add(c.name.split(' ')[0]!);
  for (const p of Object.values(game.world.places)) names.add(p.name.split(' ')[0]!);
  return (s) => {
    const first = s.split(/[ ,.;:]/)[0]!;
    return names.has(first) || first === 'I' ? s : s.charAt(0).toLowerCase() + s.slice(1);
  };
}
const fmtDelta = (n: number) => money(Math.abs(n), { compact: true });

interface DayFacts {
  places: string[];
  /** When they first went out (for where "Went to..." goes in the entry). */
  out: number;
  /** Scenes played: "A burst pipe (mop up and wait for the morning)". */
  scenes: { t: number; text: string; short: string }[];
  memories: { t: number; text: string; salience: number }[];
}

/** What happened to the player between `from` and `to`, from the log and their memories. */
export function factsOf(game: Game, from: number, to: number): DayFacts {
  const lower = lowerFor(game);
  const player = game.world.playerId;
  const home = game.player.homeId;
  const places: string[] = [];
  let out = to;
  const scenes: DayFacts['scenes'] = [];
  let open: { t: number; title: string; chose: string[]; remembered: boolean } | null = null;
  /** The player's memories made by a scene's choices (just before its story.choose events), by time. */
  let lastMemory: number | null = null;
  const close = (t: number) => {
    if (!open) return;
    // A scene whose choice left a memory is told by the memory ("A pipe burst at home; no shower...").
    if (open.remembered) {
      open = null;
      return;
    }
    const chose = open.chose.filter(Boolean).map((c) => lower(stripCurrencySuffix(c)));
    scenes.push({ t, text: chose.length ? `${open.title} (${chose.join(', then ')})` : open.title, short: open.title });
    open = null;
  };
  for (const e of game.log) {
    if (e.t < from || !game.mine(e)) continue;
    if (e.t >= to) break;
    const d = e.data as Record<string, unknown>;
    if (e.type === 'move' && d.who === player && d.to !== home) {
      const p = game.world.places[d.to as string];
      if (p && !p.hidden && !places.includes(p.name)) {
        if (!places.length) out = e.t;
        places.push(p.name);
      }
    } else if (e.type === 'memory.add' && (d.memory as { who?: string } | undefined)?.who === player) {
      lastMemory = e.seq;
    } else if (e.type === 'story.start') {
      close(e.t);
      open = { t: e.t, title: String(d.title ?? ''), chose: [], remembered: false };
    } else if (e.type === 'story.choose' && open) {
      open.chose.push(String(d.label ?? ''));
      if (lastMemory === e.seq - 1) open.remembered = true;
      if (!d.next) close(e.t);
    } else if (e.type !== 'memory.add') lastMemory = null;
  }
  close(to);
  const memories = game
    .memoriesOf(player)
    .filter((m) => m.t >= from && m.t < to)
    .map((m) => ({ t: m.t, text: m.text, salience: m.salience }));
  return { places, out, scenes, memories };
}

/** The day's entry and its one-line recap. */
export function writeDay(game: Game, day: number, moneyAtStart: number | null): DiaryEntry {
  const lower = lowerFor(game);
  const from = day * MINUTES_PER_DAY;
  const f = factsOf(game, from, from + MINUTES_PER_DAY);
  const player = game.world.playerId;
  const weekday = WEEKDAYS[day % 7]!;
  // What mattered most, in the order it happened.
  const items = [
    ...f.memories.map((m) => ({ t: m.t, text: m.text, weight: m.salience, short: m.text })),
    ...f.scenes.map((s) => ({ t: s.t, text: s.text, weight: 4, short: s.short })),
  ];
  const top = items
    .slice()
    .sort((a, b) => b.weight - a.weight || a.t - b.t)
    .slice(0, 5)
    .sort((a, b) => a.t - b.t);
  const parts: string[] = [say(game, 'diary.open', { weekday }, { who: player }, String(day))];
  // In the order it happened: "Went to ..." where they first went out.
  const went = f.places.length
    ? `Went to ${andList(f.places.slice(0, 4))}${f.places.length > 4 ? ', and more' : ''}.`
    : say(game, 'diary.stayed-in', { weekday }, { who: player }, String(day));
  let placed = false;
  for (const it of top) {
    if (!placed && it.t > f.out) {
      parts.push(went);
      placed = true;
    }
    parts.push(sentence(it.text));
  }
  if (!placed) parts.splice(f.places.length ? parts.length : 1, 0, went);
  if (!top.length) parts.push(say(game, 'diary.quiet', { weekday }, { who: player }, String(day)));
  const delta = moneyAtStart === null ? 0 : Math.round((game.stat(player, MONEY) - moneyAtStart) * 100) / 100;
  if (Math.abs(delta) >= 1) parts.push(delta > 0 ? `Ended the day ${fmtDelta(delta)} up.` : `Ended the day ${fmtDelta(delta)} down.`);
  const highlights = top
    .slice()
    .sort((a, b) => b.weight - a.weight || a.t - b.t)
    .slice(0, 3)
    .sort((a, b) => a.t - b.t)
    .map((it) => lower(it.short.replace(/\.$/, '')));
  const recap =
    `${weekday}, in short: ${highlights.length ? highlights.join('; ') : f.places.length ? `out to ${andList(f.places.slice(0, 3))}` : 'a quiet day in'}.` +
    (Math.abs(delta) >= 1 ? ` ${fmtDelta(delta)} ${delta > 0 ? 'up' : 'down'}.` : '');
  return { day, text: parts.join(' '), recap };
}

export function registerDiary(api: ModApi): void {
  api.event<{ entry?: DiaryEntry; money: number }>({
    id: 'diary.write',
    reduce(world, d) {
      const st = (world.flags.diary as unknown as DiaryState | undefined) ?? { entries: [], money: 0 };
      const entries = d.entry ? [...st.entries, d.entry].slice(-DIARY_KEEP) : st.entries;
      world.flags.diary = { entries, money: d.money } as unknown as Json;
    },
  });

  api.event<{ text: string }>({
    id: 'diary.note.add',
    reduce(world, d) {
      const prev = (world.flags.diaryNotes as unknown as PlayerDiaryNote[] | undefined) ?? [];
      const next: PlayerDiaryNote[] = [...prev, { t: world.time, day: dayOf(world.time), text: d.text }].slice(-DIARY_KEEP);
      world.flags.diaryNotes = next as unknown as Json;
    },
  });

  // Each player has their own (see seats.ts).
  api.personal('diary', 'diaryNotes');

  // Midnight: write up the day just gone (the first night, from the morning the game began).
  api.system({
    id: 'diary.day',
    each: 'player',
    every: 60,
    run(game) {
      const st = stateOf(game);
      const money = game.stat(game.world.playerId, MONEY);
      if (!st) {
        game.emit('diary.write', { money });
        return;
      }
      if (game.world.time % MINUTES_PER_DAY !== 0) return;
      const day = dayOf(game.world.time) - 1;
      if (day < 0) return;
      const entry = writeDay(game, day, st.money);
      game.emit('diary.write', { entry, money });
      game.narrate(entry.recap, 'scene', undefined, { tag: 'recap' });
    },
  });

  api.panel({
    id: 'diary.journal',
    slot: SLOTS.journal,
    render(game, ctx): Panel | null {
      const blocks: PanelBlock[] = [];
      const today = dayOf(game.world.time);
      const sofar = factsOf(game, today * MINUTES_PER_DAY, game.world.time + 1);
      const now = [...sofar.memories.map((m) => m.text), ...sofar.scenes.map((s) => s.text)].map(sentence);
      const query = (ctx.query ?? '').trim().toLowerCase();
      const number = query.match(/^(?:day\s*)?(\d+)$/i);
      const person = query && Object.values(game.world.characters).find((c) => c.name.toLowerCase() === query);
      const entries = [{ day: today, text: now.join(' ') || 'Nothing to write yet.' }, ...diaryEntries(game).slice().reverse()];
      for (const e of entries) {
        const label = WEEKDAYS[e.day % 7] + ', day ' + (e.day + 1) + (e.day === today ? ' (today)' : '');
        const searchable = (label + ' ' + e.text).toLowerCase();
        if (
          number
            ? e.day + 1 !== Number(number[1])
            : !searchable.includes(query) && !(person && searchable.includes(person.name.split(' ')[0]!.toLowerCase()))
        )
          continue;
        blocks.push({ type: 'text', text: label, strong: true }, { type: 'text', text: e.text });
      }
      if (!blocks.length) blocks.push({ type: 'text', text: 'No matching diary entries.', tone: 'muted' });
      return { title: 'Diary', blocks };
    },
  });

  api.panel({
    id: 'diary.previously',
    slot: SLOTS.previously,
    render(game): Panel | null {
      const last = diaryEntries(game).at(-1);
      const today = dayOf(game.world.time);
      const sofar = factsOf(game, today * MINUTES_PER_DAY, game.world.time + 1);
      const now = [...sofar.memories.map((m) => m.text), ...sofar.scenes.map((s) => s.text)].map(sentence);
      if (!last && !now.length) return null;
      const place = game.world.places[game.player.location]?.name ?? 'somewhere';
      const blocks: PanelBlock[] = [];
      if (last) blocks.push({ type: 'text', text: `${last.day === today - 1 ? 'Yesterday' : WEEKDAYS[last.day % 7]}: ${last.text}` });
      if (now.length) blocks.push({ type: 'text', text: `Today so far: ${now.slice(-3).join(' ')}` });
      blocks.push({
        type: 'text',
        text: `It's ${fmtClock(game.world.time % MINUTES_PER_DAY)} on ${WEEKDAYS[today % 7]}, and you're at ${place}.`,
        tone: 'muted',
      });
      return { title: 'Previously', blocks };
    },
  });

  api.text('diary.open', ['{weekday}.', 'Dear diary: {weekday}.', '{weekday}, then.', 'So, {weekday}.', 'Another {weekday}.']);
  api.text('diary.open.mood-high', [
    'A good {weekday}.',
    '{weekday}, and a good one.',
    'A {weekday} worth writing down.',
    'Good day today.',
    'What a {weekday}.',
  ]);
  api.text('diary.open.mood-low', [
    'A hard {weekday}.',
    '{weekday}. Not my best day.',
    'Rough {weekday}.',
    'I want to forget this {weekday}.',
    'A long {weekday}.',
  ]);
  api.text('diary.stayed-in', ['Stayed in all day.', "Didn't go out.", 'Never left the flat.', 'A day at home.', 'Stayed home.']);
  api.text('diary.quiet', [
    'Nothing much happened.',
    'A quiet one.',
    'Not much to say about it.',
    'Uneventful, which is fine.',
    'Nothing worth writing down.',
  ]);
}

export const diary: ModDefinition = {
  id: 'diary',
  name: 'Diary',
  version: '0.1.0',
  description: 'Your days, written up at midnight: a recap in the feed, a diary in the Journal, and "Previously" when you load.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    registerDiary(api);
  },
};
