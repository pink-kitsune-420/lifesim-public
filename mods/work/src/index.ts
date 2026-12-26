import { impression, MONEY, type ChatTopicDef, type TravelData, pay } from '@lifesim/mod-core-life';
import { phoneText } from '@lifesim/mod-phone';
import {
  dayOf,
  fmtClock,
  hm,
  money,
  SLOTS,
  startOfDay,
  weekdayOf,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  type Json,
  type PanelBlock,
  fmtDateTime,
  nextOpening,
  type Game,
  type Id,
  type ModDefinition,
} from '@lifesim/engine';

import { registerLamps, roundDone } from './lamps';

export { lampToken, type LampRound } from './lamps';

export interface Shift {
  /** 0 = Monday. */
  days: number[];
  /** Minutes of day; shifts end the same day. */
  from: number;
  to: number;
}

export interface JobDef {
  id: string;
  title: string;
  /** The place you work at; a place id from the scenario. */
  placeId: Id;
  wagePerHour: number;
  shifts: Shift[];
  /** Skill that grows on the job and helps performance. */
  skill?: string;
  /** Hard requirements to get hired. */
  requires?: ({ stat: string; min: number; label: string } | { flag: string; label: string })[];
  description: string;
  /** Base chance an application succeeds. */
  hiring?: number;
  /** false: reached only by promotion, never offered under Apply. */
  hireable?: boolean;
  /** How many can have it at once. Left out: there is always room for one more. */
  posts?: number;
  /** The next rung (T-601): checked at the weekly review. */
  promotion?: { to: string; days: number; performance: number; skill?: { stat: string; min: number; label: string } };
}

/** Saved on the character as flags.job. */
export interface JobState {
  id: string;
  since: number;
  /** 0..100. Below 20 you get let go. */
  performance: number;
  missed: number;
  /** Earned since the last payday. */
  owed: number;
  minutesWorked?: number;
  /** Previous versions saved accrued pay without the corresponding hours. */
  unrecordedHours?: boolean;
  /** Shift keys ("day:index") already worked or missed. */
  done: string[];
  /** Pay rise on top of the job's wage, as a fraction (0.05 = 5%). */
  raise?: number;
  /** Last raise or promotion (else `since`). */
  reviewed?: number;
}

export const getJob = (game: Game, who: Id): JobState | null => (game.char(who).flags.job as unknown as JobState | undefined) ?? null;

export function jobsRegistry(game: Game) {
  const reg = game.content.customRegistry<JobDef>('jobs');
  if (!reg) throw new Error('jobs registry missing');
  return reg;
}

export interface ShiftAt {
  key: string;
  start: number;
  end: number;
}

/** The shift of `job` that `t` falls in (or is about to: up to 30 minutes early). */
export function currentShift(job: JobDef, t: number): ShiftAt | null {
  const day0 = startOfDay(t);
  const wd = weekdayOf(t);
  for (let i = 0; i < job.shifts.length; i++) {
    const s = job.shifts[i]!;
    if (!s.days.includes(wd)) continue;
    const start = day0 + s.from;
    const end = day0 + s.to;
    if (t >= start - 30 && t < end) return { key: `${dayOf(t)}:${i}`, start, end };
  }
  return null;
}

export function shiftText(job: JobDef): string {
  return job.shifts.map((s) => `${s.days.map((d) => WEEKDAYS_SHORT[d]).join('/')} ${fmtClock(s.from)}–${fmtClock(s.to)}`).join(', ');
}

/** The workplace as a phone contact (T-605). */
const workContact = (game: Game, j: JobDef) => ({ key: `place:${j.placeId}`, name: game.place(j.placeId).name });

function setJob(game: Game, who: Id, job: JobState | null): void {
  game.setFlag(who, 'job', job as never);
}

const RAISE = 0.05;
const MAX_RAISE = 0.2;
const RAISE_AFTER = 21 * 1440;
const RAISE_STANDING = 75;
/** The hourly wage with any raise. */
export const wageOf = (def: JobDef, st: JobState) => Math.round(def.wagePerHour * (1 + (st.raise ?? 0)) * 100) / 100;
const standingWord = (p: number) => (p >= 80 ? 'great' : p >= 70 ? 'good' : p >= 40 ? 'okay' : 'shaky');
/** What the next rung needs, in words ("3 weeks in the job, standing great, customer service level 3"). */
export function promotionNeeds(def: JobDef): string | null {
  const p = def.promotion;
  if (!p) return null;
  const weeks = Math.round(p.days / 7);
  return [`${weeks} week${weeks === 1 ? '' : 's'} in the job`, `standing ${standingWord(p.performance)}`, p.skill?.label].filter(Boolean).join(', ');
}
/** Whether `st` meets its job's promotion rules now. */
export function canPromote(game: Game, who: Id, def: JobDef, st: JobState): boolean {
  const p = def.promotion;
  if (!p) return false;
  if (game.world.time - st.since < p.days * 1440) return false;
  if (st.performance < p.performance || st.missed > 1) return false;
  return !p.skill || game.stat(who, p.skill.stat) >= p.skill.min;
}

/** The odds of being hired on the spot: the job's base rate, charisma, mood, the job's skill and first impressions. */
export function hireChance(game: Game, who: Id, jobId: string): number {
  const j = jobsRegistry(game).require(jobId);
  let p = (j.hiring ?? 0.6) + game.stat(who, 'skill.charisma') / 300 + (game.derived(who, 'mood') - 50) / 400;
  p += impression(game, who, 'interview');
  if (j.skill) p += game.stat(who, j.skill) / 200;
  return Math.max(0.05, Math.min(0.95, p));
}

export interface PayrollRule {
  id: string;
  weekday: number;
  hour: number;
  allowance: number;
  rate: number;
}
/** Someone who sets what is taken from wages here, and gets it. Without one, the setting's payroll rule stands. */
export interface WageTax {
  id: string;
  /** The share taken for someone's work at a place, or null to leave it alone. */
  rate(game: Game, who: Id, place: Id): number | null;
  taken?(game: Game, who: Id, place: Id, amount: number): void;
}
const standardPay: PayrollRule = { id: 'weekly', weekday: 4, hour: 18, allowance: 0, rate: 0 };
const payrollRule = (game: Game) => game.content.customRegistry<PayrollRule>('payroll')?.get('weekly') ?? standardPay;
interface Payslip {
  at: number;
  employer: string;
  minutes: number | null;
  gross: number;
  deduction: number;
  net: number;
  note: string;
}
const slipsOf = (game: Game, who: Id) => (game.char(who).flags.payslips ?? []) as unknown as Payslip[];
function settlePay(game: Game, who: Id, st: JobState, note: string): number {
  if (st.owed <= 0) return 0;
  const rule = payrollRule(game);
  const at = jobsRegistry(game).get(st.id)?.placeId;
  const tax = at ? (game.content.customRegistry<WageTax>('wage-taxes')?.all() ?? []).find((t) => t.rate(game, who, at) !== null) : undefined;
  const rate = at ? (tax?.rate(game, who, at) ?? rule.rate) : rule.rate;
  const deduction = Math.round(Math.max(0, st.owed - rule.allowance) * rate * 100) / 100;
  if (at && deduction) tax?.taken?.(game, who, at, deduction);
  const net = Math.round((st.owed - deduction) * 100) / 100;
  const workplace = employer(game, st.id);
  pay(game, who, net, { with: workplace, category: 'wages', note });
  if (game.char(who).isPlayer) {
    const slip: Payslip = {
      at: game.world.time,
      employer: workplace,
      minutes: st.unrecordedHours ? null : (st.minutesWorked ?? null),
      gross: st.owed,
      deduction,
      net,
      note,
    };
    game.setFlag(who, 'payslips', [...slipsOf(game, who).slice(-19), slip] as unknown as Json);
  }
  return net;
}

/** Who pays a job's wages, for the ledger: its workplace's name. */
const employer = (game: Game, jobId: string): string => {
  const j = jobsRegistry(game).get(jobId);
  return j ? game.place(j.placeId).name : 'Work';
};

/** How news from work gets to you, in a world with phones or without. */
const wordComes = (game: Game): string => (game.content.isLoaded('phone') ? 'Your phone buzzes.' : 'Word reaches you.');
const managerSays = (game: Game, missed: number): string =>
  !game.content.isLoaded('phone') ? 'Whoever is in charge sends word' : missed === 2 ? 'Your manager texts' : 'A text from your manager';

/**
 * End someone's job from outside (a layoff, a closure): they are paid what they're owed. Returns false without a job.
 * `why` completes "...is letting you go" style lines, e.g. "cutting staff".
 */
export function layOff(game: Game, who: Id, why: string): boolean {
  const st = getJob(game, who);
  if (!st) return false;
  const j = jobsRegistry(game).get(st.id);
  const net = settlePay(game, who, st, 'Final pay');
  setJob(game, who, null);
  const place = j ? game.place(j.placeId).name : 'Work';
  if (game.char(who).isPlayer) {
    game.narrate(
      `${wordComes(game)} ${place} is ${why} and letting you go.${st.owed > 0 ? ` Your last ${money(net)} will be paid out.` : ''}`,
      'bad',
    );
    if (j) phoneText(game, workContact(game, j), false, `I'm sorry, we're ${why} and we have to let you go.`);
  }
  game.remember(who, [], `Laid off from ${place}: they were ${why}.`, { kind: 'career', salience: 7 });
  return true;
}

export const work: ModDefinition = {
  id: 'work',
  name: 'Work',
  version: '0.1.0',
  description: 'Jobs, applications, shifts, lateness, missed shifts, performance and weekly paydays.',
  requires: { 'core-life': '^0.3.0' },
  setup(api) {
    // A shift worked tired (T-1803): someone notices, said a few ways.
    api.text('work.shift.tired', [
      'You dragged yourself through it. Someone noticed.',
      'You were half asleep all shift, and it showed.',
      'You got through it, just. Your boss gave you a long look.',
      'A slow, foggy shift. You made mistakes someone had to fix.',
      'You yawned through the whole thing. It did not go unnoticed.',
    ]);
    api.defineRegistry<PayrollRule>('payroll');
    api.defineRegistry<WageTax>('wage-taxes');
    api.panel({
      id: 'work.payslips',
      slot: SLOTS.money,
      order: 34,
      render(game, ctx) {
        const slips = slipsOf(game, ctx.viewer);
        return slips.length
          ? {
              title: 'Payslips',
              blocks: slips
                .slice()
                .reverse()
                .map((s) => ({
                  type: 'rows',
                  rows: [
                    { label: `Day ${dayOf(s.at) + 1} · ${s.employer}`, value: s.note },
                    { label: 'Hours', value: s.minutes === null ? 'Unavailable for older earnings' : (s.minutes / 60).toFixed(2) + ' h' },
                    { label: 'Gross', value: money(s.gross) },
                    { label: 'Deduction', value: money(-s.deduction) },
                    { label: 'Net deposit', value: money(s.net) },
                  ],
                })),
            }
          : null;
      },
    });
    const jobs = api.defineRegistry<JobDef>('jobs');
    const job = (id: string) => jobs.require(id);

    // Small talk about the listener's work (T-1003): a new job is news, an old one is something to grumble about.
    api.registry<ChatTopicDef>('chat-topics').add({
      id: 'work.topics',
      topics: (game, _speaker, listener) => {
        const st = getJob(game, listener);
        const j = st && jobsRegistry(game).get(st.id);
        if (!st || !j) return listener === game.world.playerId ? [{ text: 'your job hunt', weight: 0.8, aboutListener: true }] : [];
        const at = game.world.places[j.placeId]?.name ?? 'work';
        const fresh = game.world.time - st.since < 7 * 1440;
        return [{ text: fresh ? `your new job at ${at}` : `your shifts at ${at}`, weight: fresh ? 2 : 1, aboutListener: true }];
      },
    });

    api.hubSection({
      id: 'jobs',
      keywords: ['job', 'jobs', 'work', 'employer', 'employment', 'hiring', 'career', 'shift'],
    });
    api.panel({
      id: 'work.job',
      slot: SLOTS.jobs,
      order: 20,
      render(game, ctx) {
        const st = getJob(game, ctx.viewer);
        const def = st && jobs.get(st.id);
        if (!st || !def) return { title: 'Work', blocks: [{ type: 'text', text: 'No job. Places that hire have an Apply option.', tone: 'muted' }] };
        const standing = standingWord(st.performance);
        return {
          title: 'Work',
          blocks: [
            { type: 'text', text: `${def.title}, ${game.world.places[def.placeId]?.name ?? ''}`, strong: true },
            {
              type: 'text',
              text: `${shiftText(def)}. ${money(wageOf(def, st))}/h${st.raise ? ` (with a ${Math.round(st.raise * 100)}% raise)` : ''}.`,
              tone: 'muted',
            },
            {
              type: 'text',
              text: `Standing ${standing}${st.missed ? `, ${st.missed} missed` : ''}. ${money(st.owed)} due ${WEEKDAYS[payrollRule(game).weekday]}.`,
              tone: standing === 'shaky' ? 'warn' : 'muted',
            },
            ...(def.promotion && jobs.get(def.promotion.to)
              ? [{ type: 'text' as const, text: `Next: ${jobs.get(def.promotion.to)!.title}: ${promotionNeeds(def)}.`, tone: 'muted' as const }]
              : []),
          ],
        };
      },
    });

    api.panel({
      id: 'work.next-shift',
      slot: SLOTS.commitments,
      render(g, { viewer }) {
        const st = getJob(g, viewer),
          job = st && jobs.get(st.id);
        if (!st || !job || !g.world.places[job.placeId]) return null;
        const now = g.world.time;
        const shifts = Array.from({ length: 8 }, (_, i) => startOfDay(now) + i * 1440).flatMap((d) =>
          job.shifts.flatMap((s, i) =>
            s.days.includes(weekdayOf(d)) && d + s.to > now && !(st.done ?? []).includes(dayOf(d) + ':' + i) ? [d + s.from] : [],
          ),
        );
        if (!shifts.length) return null;
        const at = Math.min(...shifts);
        return {
          title: 'Next commitment',
          dueAt: at,
          blocks: [{ type: 'text', text: fmtDateTime(at) + ' · ' + job.title + ' shift at ' + g.place(job.placeId).name }],
        };
      },
    });
    // Work you could get (T-1406): every job taken on directly, where it is, the pay and what it needs.
    api.panel({
      id: 'work.openings',
      slot: SLOTS.jobs,
      order: 30,
      render(game, ctx) {
        const mine = getJob(game, ctx.viewer)?.id;
        const applications = game.options(ctx.viewer, { action: 'work.apply' });
        const travel = game.options(ctx.viewer, { action: 'core-life.travel' });
        const blocks: PanelBlock[] = [];
        for (const job of jobs.all()) {
          const place = game.world.places[job.placeId];
          if (job.hireable === false || job.id === mine || !place) continue;
          const here = game.char(ctx.viewer).location === place.id;
          const next = here ? nextOpening(place.hours, game.world.time) : undefined;
          const missing = (job.requires ?? []).filter((r) =>
            'stat' in r ? game.stat(ctx.viewer, r.stat) < r.min : !game.char(ctx.viewer).flags[r.flag],
          );
          const requirements = missing.length
            ? 'Not yet: needs ' + missing.map((r) => r.label).join(', ')
            : job.requires?.length
              ? 'Qualified · ' + job.requires.map((r) => r.label).join(', ')
              : 'No qualifications required';
          blocks.push({
            type: 'list',
            items: [
              {
                text: job.title + ' · ' + place.name,
                note: [
                  money(job.wagePerHour) + '/h',
                  game.world.districts[place.district]?.name,
                  requirements,
                  shiftText(job),
                  next !== undefined && 'opens ' + fmtDateTime(next),
                ]
                  .filter(Boolean)
                  .join(' · '),
              },
            ],
          });
          if (here) {
            const opt = applications.find((o) => o.variant === job.id);
            if (opt) blocks.push({ type: 'actions', actions: [{ ...opt, label: 'Apply here · ' + job.title }] });
          } else {
            const routes = travel
              .filter((o) => (o.data as unknown as TravelData)?.to === place.id)
              .map((o) => {
                const t = o.data as unknown as TravelData;
                return {
                  key: o.key,
                  minutes: o.minutes,
                  enabled: o.enabled,
                  reason: o.reason,
                  label: [o.label, money(t.cost), t.opening ? 'opens ' + t.opening : t.closed ? 'closed on arrival' : 'open on arrival'].join(' · '),
                };
              });
            if (routes.length) blocks.push({ type: 'actions', disclosure: 'Travel to workplace · ' + job.title, actions: routes });
          }
        }
        return blocks.length ? { title: 'Work you could get', blocks } : null;
      },
    });

    api.action({
      id: 'work.apply',
      label: 'Apply',
      category: 'Work',
      variants: (ctx) =>
        jobs
          .all()
          .filter((j) => j.placeId === ctx.place.id && j.hireable !== false)
          .map((j) => ({
            key: j.id,
            label: `Apply: ${j.title} (${money(j.wagePerHour)}/h)`,
            description: `${j.description} Shifts: ${shiftText(j)}.`,
          })),
      available(ctx) {
        const g = ctx.game;
        const j = job(ctx.variant!.key);
        const current = getJob(g, ctx.actor.id);
        if (current?.id === j.id) return 'You already work here.';
        if (current) return `You already have a job (${job(current.id).title}). Quit first.`;
        const taken = g.people().filter((c) => c.id !== ctx.actor.id && getJob(g, c.id)?.id === j.id);
        if (j.posts !== undefined && taken.length >= j.posts)
          return `${taken[0]!.name} has the post, and there is only ${j.posts === 1 ? 'the one' : j.posts}.`;
        if (!g.isOpen(ctx.place)) return 'Closed. Come back during opening hours.';
        const rejected = ctx.actor.flags[`rejected:${j.id}`] as number | undefined;
        if (rejected !== undefined && g.world.time - rejected < 3 * 1440) return 'They turned you down recently. Try again in a few days.';
        for (const r of j.requires ?? [])
          if ('flag' in r ? ctx.actor.flags[r.flag] !== true : g.stat(ctx.actor.id, r.stat) < r.min) return `Needs ${r.label}.`;
        return true;
      },
      // An ongoing vacancy can fill an empty shortcut. Only an actual shift is time-sensitive.
      urgency: () => 0.1,
      minutes: 30,
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const j = job(ctx.variant!.key);
        if (g.rng.chance(hireChance(g, a, j.id))) {
          setJob(g, a, { id: j.id, since: g.world.time, performance: 60, missed: 0, owed: 0, done: [] });
          g.narrate(
            `You're hired as ${j.title.toLowerCase()} at ${ctx.place.name}. Shifts: ${shiftText(j)}. Pay is ${money(j.wagePerHour)} an hour, every ${WEEKDAYS[payrollRule(g).weekday]}.`,
            'good',
          );
          g.remember(a, [], `Got hired as ${j.title.toLowerCase()} at ${ctx.place.name}.`, { kind: 'career', salience: 6 });
        } else {
          g.setFlag(a, `rejected:${j.id}`, g.world.time);
          const why = impression(g, a, 'interview') <= -0.15 ? ' You catch the manager glancing at your clothes.' : '';
          g.narrate(`"We'll keep your details on file." It doesn't sound promising.${why}`, 'warn');
        }
      },
    });

    /** Pay, practice and standing for a shift, or for as much of one as was worked. */
    const finishShift = (g: Game, a: Id, s: ShiftAt | null, hours: number, share: number): void => {
      const st = getJob(g, a)!;
      const j = job(st.id);
      const paid = Math.round(hours * wageOf(j, st) * 100) / 100;
      const skill = j.skill ? g.stat(a, j.skill) : 0;
      const tired = g.stat(a, 'need.energy') < 20 || g.derived(a, 'mood') < 30;
      const perfDelta = Math.round(((tired ? -3 : 3) + Math.round(skill / 30)) * share);
      if (j.skill) g.addStats(a, { [j.skill]: Math.max(0.5, 3 - skill / 35) * share });
      setJob(g, a, {
        ...st,
        performance: Math.max(0, Math.min(100, st.performance + perfDelta)),
        minutesWorked: (st.minutesWorked ?? 0) + Math.round(hours * 60),
        unrecordedHours: st.unrecordedHours || (st.minutesWorked === undefined && st.owed > 0),
        owed: Math.round((st.owed + paid) * 100) / 100,
        done: [...st.done.slice(-20), ...(s ? [s.key] : [])],
      });
      g.narrate(g.content.texts.has(`work.shift.${j.id}`) ? g.text(`work.shift.${j.id}`) : `You finish your shift as ${j.title.toLowerCase()}.`);
      if (tired) g.narrate(g.text('work.shift.tired'), 'warn');
      g.narrate(`${money(paid)} added to ${WEEKDAYS[payrollRule(g).weekday]}'s pay.`, 'info');
    };
    registerLamps(api, {
      finish: (g, who, s, share) => finishShift(g, who, s, ((s.end - s.start) / 60) * share, share),
    });

    api.action({
      id: 'work.shift',
      label: 'Work your shift',
      category: 'Work',
      visible(ctx) {
        const st = getJob(ctx.game, ctx.actor.id);
        return !!st && job(st.id).placeId === ctx.place.id;
      },
      available(ctx) {
        const g = ctx.game;
        const st = getJob(g, ctx.actor.id)!;
        const j = job(st.id);
        const s = currentShift(j, g.world.time);
        if (!s) return `No shift now. Yours: ${shiftText(j)}.`;
        if (st.done.includes(s.key)) return 'This shift is over for you.';
        if (g.world.time > s.end - 30) return 'Too late; the shift is nearly over.';
        if (g.stat(ctx.actor.id, 'need.energy') < 8) return 'Too exhausted to work.';
        return true;
      },
      // Your shift is on: that comes first.
      urgency: () => 1,
      minutes(ctx) {
        const st = getJob(ctx.game, ctx.actor.id);
        const s = st && currentShift(job(st.id), ctx.world.time);
        return s ? s.end - ctx.world.time : 0;
      },
      start(ctx) {
        const g = ctx.game;
        const st = getJob(g, ctx.actor.id)!;
        const s = currentShift(job(st.id), g.world.time)!;
        const late = g.world.time - s.start;
        g.setFlag(ctx.actor.id, 'shiftStart', g.world.time);
        if (late > 10) {
          g.narrate(`You clock in ${late} minutes late. Your manager notices.`, 'warn');
          setJob(g, ctx.actor.id, { ...st, performance: Math.max(0, st.performance - Math.min(15, Math.round(late / 6))) });
        } else {
          g.narrate(`You clock in at ${fmtClock(g.world.time)}.`, 'info');
        }
      },
      tick(ctx, m) {
        ctx.game.addStats(ctx.actor.id, { 'need.energy': (-2.5 * m) / 60, 'need.fun': (-2.5 * m) / 60, 'need.social': (1.4 * m) / 60 });
      },
      perform(ctx) {
        const g = ctx.game;
        const a = ctx.actor.id;
        const st = getJob(g, a);
        // The job can end during the shift (a layoff, a promotion): then this shift just stops (B-004).
        if (!st || !jobs.get(st.id) || st.since > ((ctx.actor.flags.shiftStart as number | undefined) ?? g.world.time)) {
          g.setFlag(a, 'shiftStart', null);
          return;
        }
        const s = currentShift(job(st.id), g.world.time - 1);
        const began = (ctx.actor.flags.shiftStart as number | undefined) ?? g.world.time;
        const hours = Math.max(0, (g.world.time - Math.max(began, s?.start ?? began)) / 60);
        g.setFlag(a, 'shiftStart', null);
        const share = s ? Math.min(1, (hours * 60) / (s.end - s.start)) : 0;
        finishShift(g, a, s, hours, share);
        roundDone(g, st.id, share);
      },
    });

    api.action({
      id: 'work.quit',
      label: 'Quit your job',
      category: 'Work',
      visible: (ctx) => !!getJob(ctx.game, ctx.actor.id) && job(getJob(ctx.game, ctx.actor.id)!.id).placeId === ctx.place.id,
      // Drastic: never first in a menu.
      urgency: () => -1,
      minutes: 10,
      perform(ctx) {
        const g = ctx.game;
        const st = getJob(g, ctx.actor.id)!;
        const net = settlePay(g, ctx.actor.id, st, 'Final pay');
        setJob(g, ctx.actor.id, null);
        g.narrate(`You hand in your notice. ${st.owed > 0 ? `They pay out ${money(net)} after deductions.` : ''}`, 'info');
        g.remember(ctx.actor.id, [], `Quit my job as ${job(st.id).title.toLowerCase()}.`, { kind: 'career', salience: 5 });
      },
    });

    // Missed shifts: an hour into a shift you are not working, it counts as missed.
    api.system({
      id: 'work.attendance',
      run(game) {
        for (const c of game.people()) {
          const st = getJob(game, c.id);
          const j = st && jobs.get(st.id);
          const s = j && currentShift(j, game.world.time);
          if (!st || !j || !s || game.world.time !== s.start + 60) continue;
          game.as(c.id, () => {
            if (st.done.includes(s.key) || c.activity?.action === 'work.shift' || c.flags.lampRound) return;
            // Excused (called in sick, signed off): neither worked nor missed, and not paid.
            if (((c.flags.excusedUntil as number | undefined) ?? -1) > s.start) {
              setJob(game, c.id, { ...st, done: [...st.done.slice(-20), s.key] });
              return;
            }
            const missed = st.missed + 1;
            const performance = Math.max(0, st.performance - 15);
            if (missed >= 3 || performance < 20) {
              const net = settlePay(game, c.id, st, 'Final pay');
              setJob(game, c.id, null);
              if (c.isPlayer) {
                game.narrate(
                  `${wordComes(game)} ${game.place(j.placeId).name} is letting you go.${st.owed > 0 ? ` Your last ${money(net)} will be paid out.` : ''}`,
                  'bad',
                );
                phoneText(game, workContact(game, j), false, "That's three. Don't come in tomorrow.");
                game.remember(c.id, [], `Got fired from ${game.place(j.placeId).name} for missing shifts.`, { kind: 'career', salience: 7 });
              }
            } else {
              setJob(game, c.id, { ...st, missed, performance, done: [...st.done.slice(-20), s.key] });
              if (c.isPlayer) {
                const line = missed === 2 ? "One more and we're done." : 'Where are you?';
                game.narrate(`You missed your shift at ${game.place(j.placeId).name}. ${managerSays(game, missed)}: "${line}"`, 'bad');
                phoneText(game, workContact(game, j), false, line);
              }
            }
          });
        }
      },
    });

    // Payday: Fridays at 18:00.
    api.system({
      id: 'work.payday',
      every: 60,
      run(game) {
        const rule = payrollRule(game);
        if (weekdayOf(game.world.time) !== rule.weekday || game.world.time % 1440 !== hm(rule.hour)) return;
        for (const c of game.people())
          game.as(c.id, () => {
            const st = getJob(game, c.id);
            if (!st || st.owed <= 0) return;
            const net = settlePay(game, c.id, st, 'Weekly pay');
            setJob(game, c.id, { ...st, owed: 0, minutesWorked: 0, unrecordedHours: false });
            if (c.isPlayer) game.narrate(`Payday: ${money(net)} lands in your account.`, 'good');
          });
      },
    });

    // The weekly review, Friday night after every shift has ended: a promotion if you've earned it, otherwise maybe a
    // raise.
    api.system({
      id: 'work.review',
      every: 1440,
      offset: hm(23, 45),
      run(game) {
        if (weekdayOf(game.world.time) !== 4) return;
        const now = game.world.time;
        for (const c of game.people())
          game.as(c.id, () => {
            const st = getJob(game, c.id);
            const def = st && jobs.get(st.id);
            // Mid-shift (an evening shift over the review): next week.
            if (!st || !def || c.flags.shiftStart != null) return;
            const next = def.promotion && jobs.get(def.promotion.to);
            if (next && canPromote(game, c.id, def, st)) {
              setJob(game, c.id, { ...st, id: next.id, since: now, performance: 60, missed: 0, raise: 0, done: [], reviewed: now });
              if (c.isPlayer) {
                const place = game.world.places[next.placeId]?.name ?? '';
                game.narrate(
                  `An email from your manager: you're promoted to ${next.title.toLowerCase()} at ${place}: ${money(next.wagePerHour)} an hour, ${shiftText(next)}.`,
                  'good',
                );
              }
              game.remember(c.id, [], `Got promoted to ${next.title.toLowerCase()} at ${game.world.places[next.placeId]?.name ?? ''}.`, {
                kind: 'career',
                salience: 7,
              });
              return;
            }
            const raise = st.raise ?? 0;
            if (st.performance >= RAISE_STANDING && raise < MAX_RAISE && now - (st.reviewed ?? st.since) >= RAISE_AFTER) {
              const r = Math.round(Math.min(MAX_RAISE, raise + RAISE) * 100) / 100;
              setJob(game, c.id, { ...st, raise: r, reviewed: now });
              if (c.isPlayer)
                game.narrate(
                  `An email from your manager: a good review, and a ${Math.round(RAISE * 100)}% raise, to ${money(wageOf(def, { ...st, raise: r }))} an hour.`,
                  'good',
                );
              game.remember(c.id, [], `Got a raise as ${def.title.toLowerCase()}.`, { kind: 'career', salience: 5 });
            }
          });
      },
    });
  },
};
