// The narration eval (T-1301): every life event's opening, the want, date and hang-out scenes, and three day recaps,
// retold by a provider (the fake model by default) through the real follow-up step and line check.
import { Game, hm, loadMods, MINUTES_PER_DAY } from '@lifesim/engine';
import { setProvider, type Provider } from '@lifesim/mod-ai';
import { BUNDLED_MODS, DEFAULT_MODS } from '@lifesim/bundled';
import { DRAMA_STORIES, fireDrama } from '@lifesim/mod-drama';
import { startStory } from '@lifesim/mod-story';
import { defsOf, wantText } from '@lifesim/mod-social';
import { narrationContext, checkLine } from '@lifesim/mod-ai-dialogue';
import { Recording, type Call } from '../../ai-dialogue/test/harness';
import { narrationQueue, type NarrationJob } from '../src';

const content = loadMods(BUNDLED_MODS, [...DEFAULT_MODS, 'narrator']).content;

export interface NarrationRow {
  id: string;
  kind: NarrationJob['kind'];
  written: string;
  shown: string;
  source: 'ai' | 'written';
  issues: string[];
  /** Invented or unknown names still in what was shown (must be none). */
  remaining: string[];
  call?: Call;
}
export interface NarrationCard {
  requests: number;
  valid_pct: number;
  shown_pct: number;
  caught: number;
  invented_shown: number;
  p50: number;
  p95: number;
}

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))]! : 0;
};

/** The player and Mara know each other's names, in the park. */
function know(g: Game): void {
  for (const [a, b] of [
    ['player', 'mara'],
    ['mara', 'player'],
  ] as const)
    g.setRelFlag(a, b, 'knowsName', true);
  g.emit('move', { who: 'player', to: 'riverside.park' });
  g.emit('move', { who: 'mara', to: 'riverside.park' });
}

/** The cases: a fresh game each, set up so one narration is waiting. */
function cases(): { id: string; build(g: Game): void }[] {
  const out: { id: string; build(g: Game): void }[] = [];
  for (const s of DRAMA_STORIES) {
    const id = s.id.replace(/^drama\./, '');
    out.push({ id: `life-${id}`, build: (g) => fireDrama(g, id) });
  }
  // Mara's real want, told the way the want scene tells it.
  out.push({
    id: 'scene-want',
    build: (g) => {
      know(g);
      const want = defsOf(g).find((w) => w.who === 'mara')!;
      startStory(g, 'social.want', { with: 'mara', vars: { wantId: want.id, want: wantText(want, 'my'), name: 'Mara Kovač' } });
    },
  });
  for (const kind of ['date', 'hang-out'] as const)
    out.push({
      id: `scene-${kind}`,
      build: (g) => {
        know(g);
        startStory(g, `social.${kind}`, { with: 'mara', vars: { place: 'Riverside Park', topic: 'her painting' } });
      },
    });
  for (const day of [1, 2, 3]) out.push({ id: `recap-day-${day}`, build: (g) => g.advance(day * MINUTES_PER_DAY - g.world.time) });
  return out;
}

export async function runNarrationEval(provider: Provider): Promise<{ card: NarrationCard; rows: NarrationRow[] }> {
  const rec = new Recording(provider);
  const rows: NarrationRow[] = [];
  try {
    for (const c of cases()) {
      setProvider(content, null);
      const g = Game.create(content, 'city.new-in-town', { seed: 1, player: { name: 'Alex', pronouns: 'they', age: 24 } });
      g.advance(hm(19) - g.world.time);
      g.emit('stats.set', { who: 'player', values: { 'need.food': 80, 'need.energy': 80, 'need.hygiene': 80, 'need.fun': 60, 'need.social': 60 } });
      // Only the case's own narration: the model "answers" from here on.
      setProvider(content, rec);
      c.build(g);
      const job = narrationQueue(g).at(-1);
      if (!job) throw new Error(`${c.id}: nothing to narrate`);
      // Older waiting jobs (a recap from crossing midnight) go first, as in play.
      for (let i = 0; i < 4 && narrationQueue(g).some((j) => j.seq === job.seq); i++) {
        rec.calls = [];
        await g.performAsync(g.options().find((o) => o.actionId === 'narrator.tell')!.key);
      }
      const done = g.log.filter((e) => e.type === 'narrator.done' && e.data.seq === job.seq).at(-1)!.data as {
        source: 'ai' | 'written';
        issues: string[];
      };
      const shown = (g.log.filter((e) => e.type === 'narrate.revise' && e.data.seq === job.seq).at(-1)?.data.text as string | undefined) ?? job.text;
      const remaining =
        done.source === 'ai'
          ? checkLine(shown, narrationContext(g, 'player', job.text))
              .issues.filter((i) => ['unknown-person', 'invented-name', 'invented-place', 'meta'].includes(i.kind))
              .map((i) => `${i.kind}:${i.word ?? ''}`)
          : [];
      rows.push({
        id: c.id,
        kind: job.kind,
        written: job.text,
        shown,
        source: done.source,
        issues: done.issues,
        remaining,
        ...(rec.calls[0] ? { call: rec.calls[0] } : {}),
      });
    }
  } finally {
    setProvider(content, null);
  }
  const calls = rows.flatMap((r) => (r.call ? [r.call] : []));
  return {
    card: {
      requests: calls.length,
      valid_pct: pct(calls.filter((c) => c.ok).length, calls.length),
      shown_pct: pct(rows.filter((r) => r.source === 'ai').length, rows.length),
      caught: rows.filter((r) => r.source === 'written' && r.call?.ok).length,
      invented_shown: rows.reduce((n, r) => n + r.remaining.length, 0),
      p50: quantile(
        calls.map((c) => c.ms),
        0.5,
      ),
      p95: quantile(
        calls.map((c) => c.ms),
        0.95,
      ),
    },
    rows,
  };
}

/** The narration gates: as for lines (valid ≥ 98%, nothing invented shown; live p50 ≤ 2.5 s). */
export function narrationGates(card: NarrationCard, live: boolean): string[] {
  const fail: string[] = [];
  if (card.valid_pct < 98) fail.push(`narration valid ${card.valid_pct}% < 98%`);
  if (card.invented_shown > 0) fail.push(`${card.invented_shown} invented names in narration`);
  if (live && card.p50 > 2500) fail.push(`narration p50 ${card.p50} ms > 2500 ms`);
  return fail;
}
