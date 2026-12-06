// Learning (T-602): night classes with fixed sessions and a certificate at the end, pay-as-you-go lessons, and exams
// that grant something (a driving licence). Setting-free: courses and exams come from registries, are held at places
// with a tag, and grant flags that other mods read (`cert:<id>` for certificates; an exam names its own flag).

import {
  fmtClock,
  money,
  Rng,
  SLOTS,
  startOfDay,
  weekdayOf,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  type ActionCtx,
  type Game,
  type Id,
  type Json,
  type ModDefinition,
} from '@lifesim/engine';
import { MONEY, pay } from '@lifesim/mod-core-life';

export interface Session {
  /** 0 = Monday. */
  days: number[];
  from: number;
  to: number;
}

export interface CourseDef {
  id: string;
  /** "Bookkeeping". */
  title: string;
  /** Held at places with this tag. */
  tag: string;
  /** Paid once, on enrolling (courses with a schedule). */
  fee: number;
  /** Paid per lesson (courses without a schedule). */
  lessonFee?: number;
  /** Fixed class times. Without: a lesson any time the place is open. */
  schedule?: Session[];
  /** A lesson's length (courses without a schedule). */
  minutes?: number;
  /** Sessions attended for the certificate. */
  sessions?: number;
  /** What a session teaches: `gain` points per session. */
  skill?: { stat: string; gain: number };
  certificate?: { id: string; label: string };
  /** "Take a driving lesson": the option label for a lesson. */
  lessonLabel?: string;
  /** Narrated after the first lesson. */
  firstLesson?: string;
  description: string;
}

export interface ExamDef {
  id: string;
  /** "Driving test". */
  label: string;
  tag: string;
  fee: number;
  minutes: number;
  needs: { stat: string; min: number; label: string }[];
  /** The odds of passing now. */
  chance(game: Game, who: Id): number;
  /** The flag set on a pass. */
  grants: { flag: string; label: string };
  retakeDays: number;
}

export interface LearningState {
  courses: Record<string, { attended: number; enrolled: number; last?: string }>;
  exams: Record<string, { tries: number; nextTry?: number }>;
}

const DAY = 1440;
export const certFlag = (id: string) => `cert:${id}`;
export const learningOf = (game: Game, who: Id): LearningState => {
  const l = game.char(who).flags.learning as unknown as Partial<LearningState> | undefined;
  return { courses: l?.courses ?? {}, exams: l?.exams ?? {} };
};
const setLearning = (game: Game, who: Id, l: LearningState) => game.setFlag(who, 'learning', JSON.parse(JSON.stringify(l)) as Json);
const scheduleText = (c: CourseDef) =>
  (c.schedule ?? []).map((s) => `${s.days.map((d) => WEEKDAYS_SHORT[d]).join('/')} ${fmtClock(s.from)}–${fmtClock(s.to)}`).join(', ');

/** The session `t` falls in (from 15 minutes before it starts until 15 minutes in). */
function sessionNow(c: CourseDef, t: number): { key: string; start: number; end: number } | null {
  const day0 = startOfDay(t);
  const wd = weekdayOf(t);
  for (const s of c.schedule ?? []) {
    if (!s.days.includes(wd)) continue;
    if (t >= day0 + s.from - 15 && t <= day0 + s.from + 15) return { key: `${Math.floor(t / DAY)}`, start: day0 + s.from, end: day0 + s.to };
  }
  return null;
}

/** "Mon 19:00": the next session after `t`. */
function nextSession(c: CourseDef, t: number): string {
  const current = sessionNow(c, t);
  if (current) return `${WEEKDAYS_SHORT[weekdayOf(t)]} ${fmtClock(current.start)}`;
  for (let i = 0; i < 8; i++) {
    const d0 = startOfDay(t) + i * DAY;
    const wd = weekdayOf(d0);
    const s = (c.schedule ?? []).filter((x) => x.days.includes(wd) && d0 + x.from > t).sort((a, b) => a.from - b.from)[0];
    if (s) return `${WEEKDAYS_SHORT[wd]} ${fmtClock(s.from)}`;
  }
  return '?';
}

/** Seeded dice that leave the shared stream alone. */
function roll(game: Game, salt: string): number {
  const s = `${game.world.seed}|${game.world.time}|learning|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Rng.fromSeed(h >>> 0).next();
}

const here = (ctx: ActionCtx, tag: string) => ctx.place.tags.includes(tag);

export const learning: ModDefinition = {
  id: 'learning',
  name: 'Learning',
  version: '0.1.0',
  description: 'Night classes with certificates, lessons, and exams such as the driving test.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    const courses = api.defineRegistry<CourseDef>('courses');
    const exams = api.defineRegistry<ExamDef>('exams');

    /** One session or lesson done: skill, progress, and the certificate when it's earned. */
    function attended(game: Game, who: Id, c: CourseDef): void {
      const l = learningOf(game, who);
      const st = l.courses[c.id] ?? { attended: 0, enrolled: game.world.time };
      const n = st.attended + 1;
      if (c.skill) game.addStats(who, { [c.skill.stat]: c.skill.gain });
      setLearning(game, who, { ...l, courses: { ...l.courses, [c.id]: { ...st, attended: n, last: `${Math.floor(game.world.time / DAY)}` } } });
      if (c.certificate && c.sessions && n === c.sessions) {
        game.setFlag(who, certFlag(c.certificate.id), true);
        if (game.char(who).isPlayer)
          game.narrate(`Last class of ${c.title.toLowerCase()}. You walk out with a ${c.certificate.label.toLowerCase()}.`, 'good');
        game.remember(who, [], `Got my ${c.certificate.label.toLowerCase()}.`, { kind: 'learning', salience: 6 });
      }
    }

    api.action({
      id: 'learning.enrol',
      label: 'Enrol',
      category: 'Learning',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        courses
          .all()
          .filter((c) => c.schedule && here(ctx, c.tag) && !learningOf(ctx.game, ctx.actor.id).courses[c.id])
          .map((c) => ({ key: c.id, label: `Enrol: ${c.title}, ${scheduleText(c)} (${c.sessions} sessions, ${money(c.fee)})` })),
      available(ctx) {
        const c = courses.require(ctx.variant!.key);
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        if (ctx.game.stat(ctx.actor.id, MONEY) < c.fee) return "You can't afford it.";
        return true;
      },
      minutes: 15,
      perform(ctx) {
        const g = ctx.game;
        const c = courses.require(ctx.variant!.key);
        pay(g, ctx.actor.id, -c.fee, { with: ctx.place.name, category: 'learning', note: c.title });
        const l = learningOf(g, ctx.actor.id);
        setLearning(g, ctx.actor.id, { ...l, courses: { ...l.courses, [c.id]: { attended: 0, enrolled: g.world.time } } });
        const current = sessionNow(c, g.world.time);
        const first = current ? `You can join now. Class ends at ${fmtClock(current.end)}.` : `Your first class is ${nextSession(c, g.world.time)}.`;
        g.narrate(`You sign up for ${c.title.toLowerCase()}. ${first}`, 'info');
      },
    });

    api.action({
      id: 'learning.attend',
      label: 'Go to class',
      category: 'Learning',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        courses
          .all()
          .filter((c) => {
            const st = learningOf(ctx.game, ctx.actor.id).courses[c.id];
            return c.schedule && here(ctx, c.tag) && st && (!c.sessions || st.attended < c.sessions);
          })
          .map((c) => ({ key: c.id, label: `Go to ${c.title.toLowerCase()} class` })),
      available(ctx) {
        const c = courses.require(ctx.variant!.key);
        const s = sessionNow(c, ctx.world.time);
        if (!s) return `Next class: ${nextSession(c, ctx.world.time)}.`;
        if (learningOf(ctx.game, ctx.actor.id).courses[c.id]?.last === s.key) return "You've been to today's class.";
        if (ctx.game.stat(ctx.actor.id, 'need.energy') < 15) return 'Too tired to take anything in.';
        return true;
      },
      // Class is on now.
      urgency: () => 0.9,
      minutes: (ctx) => {
        const s = sessionNow(courses.require(ctx.variant!.key), ctx.world.time);
        return s ? s.end - ctx.world.time : 0;
      },
      tick: (ctx, m) => ctx.game.addStats(ctx.actor.id, { 'need.energy': (-2 * m) / 60, 'need.social': (2 * m) / 60 }),
      perform(ctx) {
        const c = courses.require(ctx.variant!.key);
        const st = learningOf(ctx.game, ctx.actor.id).courses[c.id]!;
        ctx.game.narrate(`${c.title}, session ${st.attended + 1} of ${c.sessions}.`);
        attended(ctx.game, ctx.actor.id, c);
      },
    });

    api.action({
      id: 'learning.lesson',
      label: 'Take a lesson',
      category: 'Learning',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        courses
          .all()
          .filter((c) => !c.schedule && here(ctx, c.tag))
          .map((c) => ({ key: c.id, label: `${c.lessonLabel ?? `Take a ${c.title.toLowerCase()} lesson`} (${money(c.lessonFee ?? 0)})` })),
      available(ctx) {
        const c = courses.require(ctx.variant!.key);
        if (!ctx.game.isOpen(ctx.place)) return 'Closed.';
        if (ctx.game.stat(ctx.actor.id, MONEY) < (c.lessonFee ?? 0)) return "You can't afford it.";
        if (ctx.game.stat(ctx.actor.id, 'need.energy') < 15) return 'Too tired to take anything in.';
        return true;
      },
      minutes: (ctx) => courses.require(ctx.variant!.key).minutes ?? 60,
      perform(ctx) {
        const c = courses.require(ctx.variant!.key);
        pay(ctx.game, ctx.actor.id, -(c.lessonFee ?? 0), { with: ctx.place.name, category: 'learning', note: c.title });
        attended(ctx.game, ctx.actor.id, c);
        const n = learningOf(ctx.game, ctx.actor.id).courses[c.id]!.attended;
        ctx.game.narrate(n === 1 ? (c.firstLesson ?? `Your first ${c.title.toLowerCase()} lesson.`) : `${c.title}: lesson ${n}.`);
      },
    });

    api.action({
      id: 'learning.exam',
      label: 'Take a test',
      category: 'Learning',
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        exams
          .all()
          .filter((e) => here(ctx, e.tag) && ctx.actor.flags[e.grants.flag] !== true)
          .map((e) => ({ key: e.id, label: `Take the ${e.label.toLowerCase()} (${money(e.fee)})` })),
      available(ctx) {
        const e = exams.require(ctx.variant!.key);
        const g = ctx.game;
        if (!g.isOpen(ctx.place)) return 'Closed.';
        for (const n of e.needs) if (g.stat(ctx.actor.id, n.stat) < n.min) return `Needs ${n.label}.`;
        const next = learningOf(g, ctx.actor.id).exams[e.id]?.nextTry;
        if (next !== undefined && g.world.time < next) return `You can retake the test on ${WEEKDAYS[weekdayOf(next)]}.`;
        if (g.stat(ctx.actor.id, MONEY) < e.fee) return "You can't afford it.";
        return true;
      },
      minutes: (ctx) => exams.require(ctx.variant!.key).minutes,
      perform(ctx) {
        const g = ctx.game;
        const who = ctx.actor.id;
        const e = exams.require(ctx.variant!.key);
        pay(g, who, -e.fee, { with: ctx.place.name, category: 'learning', note: e.label });
        const l = learningOf(g, who);
        const tries = (l.exams[e.id]?.tries ?? 0) + 1;
        const chance = Math.max(0.05, Math.min(0.95, e.chance(g, who)));
        if (roll(g, `${who}|${e.id}|${tries}`) < chance) {
          setLearning(g, who, { ...l, exams: { ...l.exams, [e.id]: { tries } } });
          g.setFlag(who, e.grants.flag, true);
          g.narrate(`You pass the ${e.label.toLowerCase()}${tries === 1 ? ' first time' : ''}. ${e.grants.label}.`, 'good');
          g.remember(who, [], `Passed my ${e.label.toLowerCase()}${tries > 1 ? ` on try ${tries}` : ''}.`, { kind: 'learning', salience: 7 });
        } else {
          const nextTry = startOfDay(g.world.time) + e.retakeDays * DAY;
          setLearning(g, who, { ...l, exams: { ...l.exams, [e.id]: { tries, nextTry } } });
          g.narrate(`You fail the ${e.label.toLowerCase()}. You can book a retake for ${WEEKDAYS[weekdayOf(nextTry)]}.`, 'bad');
          g.remember(who, [], `Failed my ${e.label.toLowerCase()}.`, { kind: 'learning', salience: 4 });
        }
      },
    });

    api.panel({
      id: 'learning.learning',
      slot: SLOTS.me,
      order: 25,
      render(game, ctx) {
        const l = learningOf(game, ctx.viewer);
        const me = game.char(ctx.viewer);
        const items: { text: string; note?: string }[] = [];
        for (const [id, st] of Object.entries(l.courses)) {
          const c = courses.get(id);
          if (!c) continue;
          if (c.sessions && c.certificate && st.attended >= c.sessions) continue;
          items.push({
            text: c.title,
            note: c.sessions
              ? `${st.attended} of ${c.sessions}${c.schedule ? `, next ${nextSession(c, game.world.time)}` : ''}`
              : `${st.attended} lesson${st.attended === 1 ? '' : 's'}`,
          });
        }
        for (const c of courses.all())
          if (c.certificate && me.flags[certFlag(c.certificate.id)] === true) items.push({ text: c.certificate.label, note: 'certificate' });
        return items.length ? { title: 'Learning', blocks: [{ type: 'list', items }] } : null;
      },
    });
  },
};
