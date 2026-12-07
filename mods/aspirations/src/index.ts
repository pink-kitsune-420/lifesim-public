// Aspirations (T-604): long-term goals the player picks (up to three at a time), tracked under Goals and
// reached through what actually happens in the world. Each goal reads the state another mod keeps, so a goal is only
// offered when that mod is on. Mods add goals to the `aspirations` registry.

import { MINUTES_PER_DAY, SLOTS, skillLevel, type Game, type Id, type Json, type ModDefinition, type PanelBlock } from '@lifesim/engine';
import { SAVINGS } from '@lifesim/mod-bank';
import { canEnter } from '@lifesim/mod-core-life';
import type { JobDef } from '@lifesim/mod-work';
import { certFlag, type CourseDef, type ExamDef } from '@lifesim/mod-learning';
import { decorOf } from '@lifesim/mod-home';
import { stageOf, STAGES } from '@lifesim/mod-social';
import { LICENCE_FLAG } from '@lifesim/mod-transport';

export interface Progress {
  value: number;
  of: number;
  /** "€400.00 of €1,000.00 saved". */
  text: string;
}
export interface AspirationDef {
  id: string;
  /** "Put €1,000.00 aside": an aim, in the imperative. */
  label: string;
  description: string;
  /** Offered only while this mod is on. */
  needs?: string;
  /** A world can load a mod without supplying the venues or opportunities for this goal. */
  unavailable?(game: Game, who: Id): string | undefined;
  next?(game: Game, who: Id): string;
  /** How far along `who` is, counting only what happened after `since` where that matters. */
  progress(game: Game, who: Id, since: number): Progress;
}
export interface AspirationState {
  /** Goal id → when it was picked. */
  active: Record<string, number>;
  /** Goal id → when it was reached. */
  done: Record<string, number>;
}

export const MAX_ACTIVE = 3;
export const aspirationsOf = (game: Game, who: Id): AspirationState => {
  const s = game.char(who).flags.aspirations as unknown as Partial<AspirationState> | undefined;
  return { active: s?.active ?? {}, done: s?.done ?? {} };
};
const setState = (game: Game, who: Id, s: AspirationState) => game.setFlag(who, 'aspirations', s as unknown as Json);
/** €1,000.00: grouped, for goals that talk in round sums. */
const euros = (n: number) => `€${n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
const of = (value: number, total: number, text: string): Progress => ({ value: Math.min(value, total), of: total, text });

const venues = (g: Game, who: Id) => Object.values(g.world.places).filter((p) => !p.hidden && canEnter(g, who, p));
const certificateCourse = (g: Game, who: Id) =>
  g.content
    .customRegistry<CourseDef>('courses')
    ?.all()
    .find((c) => c.certificate && c.sessions && venues(g, who).some((p) => p.tags.includes(c.tag)));
const drivingExam = (g: Game, who: Id) =>
  g.content
    .customRegistry<ExamDef>('exams')
    ?.all()
    .find((e) => e.grants.flag === LICENCE_FLAG && venues(g, who).some((p) => p.tags.includes(e.tag)));
function promotionJob(g: Game, who: Id) {
  const jobs = g.content.customRegistry<JobDef>('jobs');
  const places = new Set(venues(g, who).map((p) => p.id));
  const held = (g.char(who).flags.job as { id?: string } | undefined)?.id;
  return jobs
    ?.all()
    .filter(
      (j) => (j.hireable !== false || j.id === held) && places.has(j.placeId) && j.promotion && places.has(jobs.get(j.promotion.to)?.placeId ?? ''),
    )
    .sort((a, b) => Number(b.id === held) - Number(a.id === held))[0];
}

/** The goals that ship with the bundled mods. */
const BUILTIN: AspirationDef[] = [
  {
    id: 'promotion',
    label: 'Get a promotion',
    description: 'Work well enough, long enough, that they move you up.',
    needs: 'work',
    unavailable: (g, who) => (promotionJob(g, who) ? undefined : 'Employers in this world offer no promotion path.'),
    next(g, who) {
      const job = promotionJob(g, who)!;
      return (g.char(who).flags.job as { id?: string } | undefined)?.id === job.id
        ? 'Open Jobs for your next shift and promotion requirements.'
        : 'Open Jobs and look for the ' + job.title + ' opening at ' + g.place(job.placeId).name + '.';
    },
    progress(game, who, since) {
      const n = game.memoriesOf(who).filter((m) => m.kind === 'career' && m.t >= since && /promoted/i.test(m.text)).length;
      return of(n, 1, n ? 'Promoted.' : 'Awaiting a promotion.');
    },
  },
  {
    id: 'savings',
    next: () => 'Open Money and move spare funds into savings.',
    label: `Put ${euros(1000)} aside`,
    description: 'A cushion in a savings account, for when things go wrong.',
    needs: 'bank',
    progress: (game, who) => of(game.stat(who, SAVINGS), 1000, `${euros(game.stat(who, SAVINGS))} of ${euros(1000)} saved`),
  },
  {
    id: 'friends',
    next: () => 'Introduce yourself to someone nearby, then visit and talk again.',
    label: 'Make three good friends',
    description: 'People who would notice if you disappeared.',
    needs: 'social',
    progress(game, who) {
      const n = Object.keys(game.world.relations[who] ?? {}).filter(
        (id) => game.world.characters[id] && STAGES.indexOf(stageOf(game, who, id)) >= STAGES.indexOf('friend'),
      ).length;
      return of(n, 3, `${Math.min(n, 3)} of 3 friends`);
    },
  },
  {
    id: 'love',
    next: () => 'Spend time with someone you know and check your relationship in Contacts.',
    label: 'Find someone special',
    description: 'Someone to come home to, or at least to text goodnight.',
    needs: 'social',
    progress(game, who) {
      const best = Math.max(0, ...Object.keys(game.world.relations[who] ?? {}).map((id) => STAGES.indexOf(stageOf(game, who, id))));
      const partner = STAGES.indexOf('partner');
      const words = best >= partner ? 'Together.' : best >= STAGES.indexOf('dating') ? 'Seeing someone.' : 'Nobody yet.';
      return of(best >= partner ? 1 : 0, 1, words);
    },
  },
  {
    id: 'licence',
    unavailable: (g, who) => (drivingExam(g, who) ? undefined : 'This world has no venue offering a driving licence exam.'),
    next(g, who) {
      const exam = drivingExam(g, who)!;
      return 'Visit ' + venues(g, who).find((p) => p.tags.includes(exam.tag))!.name + ' for the ' + exam.label + '.';
    },
    label: 'Pass your driving test',
    description: 'Lessons, then the test, then the open road (or the ring road).',
    needs: 'learning',
    progress(game, who) {
      const has = game.char(who).flags[LICENCE_FLAG] === true;
      const missing = drivingExam(game, who)?.needs.filter((r) => game.stat(who, r.stat) < r.min) ?? [];
      return of(
        has ? 1 : 0,
        1,
        has ? 'Passed.' : missing.length ? 'Prepare for the test: ' + missing.map((r) => r.label).join(', ') + '.' : 'Ready to take the test.',
      );
    },
  },
  {
    id: 'certificate',
    unavailable: (g, who) => (certificateCourse(g, who) ? undefined : 'This world has no venue offering a certificate course.'),
    next(g, who) {
      const c = certificateCourse(g, who)!;
      return 'Attend ' + c.title + ' at ' + venues(g, who).find((p) => p.tags.includes(c.tag))!.name + '.';
    },
    label: 'Earn a certificate',
    description: 'Finish an evening course and get the paper to prove it.',
    needs: 'learning',
    progress(game, who) {
      const has = Object.keys(game.char(who).flags).some((k) => k.startsWith(certFlag('')) && game.char(who).flags[k] === true);
      return of(has ? 1 : 0, 1, has ? 'Certified.' : 'No certificate earned yet.');
    },
  },
  {
    id: 'home',
    unavailable: (g, who) => (venues(g, who).some((p) => p.tags.includes('shop:furniture')) ? undefined : 'No furniture shop serves this world.'),
    next: () => 'Buy decorative furniture, then install it at home.',
    label: 'Make your flat a home',
    description: 'Plants, pictures, a rug: enough that it feels like yours.',
    needs: 'home',
    progress(game, who) {
      const home = game.char(who).homeId;
      const d = home ? decorOf(game, home) : 0;
      return of(d, 3, `Decor ${Math.min(d, 3)} of 3`);
    },
  },
  {
    id: 'fit',
    next: () => 'Walk between places or take an active shift to train Fitness.',
    label: 'Get fit',
    description: 'Fitness level 5: stairs stop being a problem.',
    progress: (game, who) =>
      of(
        skillLevel(game.content.stats.get('skill.fitness'), game.stat(who, 'skill.fitness')).level,
        5,
        `Fitness level ${skillLevel(game.content.stats.get('skill.fitness'), game.stat(who, 'skill.fitness')).level} of 5`,
      ),
  },
];

export const aspirations: ModDefinition = {
  id: 'aspirations',
  name: 'Aspirations',
  version: '0.1.0',
  description: 'Long-term goals you pick, tracked under Goals, reached through what actually happens.',
  requires: { 'core-life': '^0.3.0' },
  optional: { work: '^0.1.0', social: '^0.2.0', bank: '^0.1.0', learning: '^0.1.0', home: '^0.1.0', transport: '^0.1.0' },
  setup(api) {
    const goals = api.defineRegistry<AspirationDef>('aspirations');
    for (const g of BUILTIN) if (!g.needs || api.isLoaded(g.needs)) goals.add(g);
    api.condition({ id: 'proud', label: 'Proud', description: 'You did what you set out to do.', tone: 'good', mood: 10 });

    api.event<{ who: Id; id: string }>({
      id: 'aspiration.done',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const s = (c.flags.aspirations as unknown as AspirationState | undefined) ?? { active: {}, done: {} };
        const active = { ...s.active };
        delete active[d.id];
        c.flags.aspirations = { active, done: { ...s.done, [d.id]: world.time } } as unknown as Json;
      },
    });

    api.system({
      id: 'aspirations.check',
      every: 60,
      run(game) {
        const who = game.world.playerId;
        for (const [id, since] of Object.entries(aspirationsOf(game, who).active)) {
          const def = goals.get(id);
          if (!def) continue;
          const p = def.progress(game, who, since);
          if (p.value < p.of) continue;
          game.emit('aspiration.done', { who, id });
          game.narrate(`Goal reached: ${def.label}. ${p.text}`, 'good');
          game.remember(who, [], `Reached a goal I set myself: ${def.label.charAt(0).toLowerCase()}${def.label.slice(1)}.`, {
            kind: 'aspiration',
            salience: 8,
          });
          game.addCondition(who, 'proud', 24);
        }
      },
    });

    api.action({
      id: 'aspirations.pick',
      label: 'Set a goal',
      category: 'Goals',
      listed: false,
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) => {
        const s = aspirationsOf(ctx.game, ctx.actor.id);
        return goals
          .all()
          .filter((g) => s.active[g.id] === undefined)
          .map((g) => ({ key: g.id, label: `Aim to: ${g.label}` }));
      },
      available(ctx) {
        const s = aspirationsOf(ctx.game, ctx.actor.id);
        if (s.done[ctx.variant!.key] !== undefined) return 'Already reached.';
        const reason = goals.get(ctx.variant!.key)?.unavailable?.(ctx.game, ctx.actor.id);
        if (reason) return reason;
        if (Object.keys(s.active).length >= MAX_ACTIVE) return 'You already have three goals. Drop one first.';
        return true;
      },
      minutes: 0,
      perform(ctx) {
        const s = aspirationsOf(ctx.game, ctx.actor.id);
        setState(ctx.game, ctx.actor.id, { ...s, active: { ...s.active, [ctx.variant!.key]: ctx.game.world.time } });
        ctx.game.narrate(`New goal: ${goals.require(ctx.variant!.key).label}.`, 'info');
      },
    });

    api.action({
      id: 'aspirations.drop',
      label: 'Drop a goal',
      category: 'Goals',
      listed: false,
      visible: (ctx) => ctx.actor.isPlayer === true,
      variants: (ctx) =>
        Object.keys(aspirationsOf(ctx.game, ctx.actor.id).active).map((id) => ({ key: id, label: `Drop: ${goals.get(id)?.label ?? id}` })),
      minutes: 0,
      perform(ctx) {
        const s = aspirationsOf(ctx.game, ctx.actor.id);
        const active = { ...s.active };
        delete active[ctx.variant!.key];
        setState(ctx.game, ctx.actor.id, { ...s, active });
      },
    });

    api.panel({
      id: 'aspirations.goals',
      slot: SLOTS.goals,
      order: 15,
      render(game, ctx) {
        const s = aspirationsOf(game, ctx.viewer);
        const blocks: PanelBlock[] = [];
        for (const [id, since] of Object.entries(s.active)) {
          const def = goals.get(id);
          const reason = def ? def.unavailable?.(game, ctx.viewer) : 'The provider for this goal is unavailable.';
          if (reason || !def) {
            blocks.push({ type: 'text', text: (def?.label ?? id) + ' — ' + reason + ' You can drop this goal below.', tone: 'warn' });
            continue;
          }
          const p = def.progress(game, ctx.viewer, since);
          blocks.push({ type: 'meter', label: def.label, value: p.value, max: p.of });
          blocks.push({ type: 'text', text: p.text, tone: 'muted' });
          if (def.next) blocks.push({ type: 'text', text: def.next(game, ctx.viewer) });
        }
        if (!blocks.length) blocks.push({ type: 'text', text: `No goals yet. Pick up to ${MAX_ACTIVE} below.`, tone: 'muted' });
        return { title: 'Your goals', blocks };
      },
    });

    // What's new (T-1406): no goals yet, from the first day.
    api.panel({
      id: 'aspirations.note',
      slot: SLOTS.notes,
      order: 10,
      render(game, ctx) {
        if (!game.world.characters[ctx.viewer]?.isPlayer) return null;
        if (Object.keys(aspirationsOf(game, ctx.viewer).active).length) return null;
        return {
          title: 'Set yourself some goals',
          opens: 'goals',
          blocks: [{ type: 'text', text: `Up to ${MAX_ACTIVE}: choose what you want to work toward.`, tone: 'muted' }],
        };
      },
    });

    api.panel({
      id: 'aspirations.choose',
      slot: SLOTS.goals,
      order: 20,
      render(game, ctx) {
        if (!game.world.characters[ctx.viewer]?.isPlayer) return null;
        const opts = game.options(ctx.viewer).filter((o) => o.actionId === 'aspirations.pick' || o.actionId === 'aspirations.drop');
        const btn = (o: (typeof opts)[number]) => ({ label: o.label.replace(/^Aim to: /, ''), key: o.key, enabled: o.enabled, reason: o.reason });
        const s = aspirationsOf(game, ctx.viewer);
        const blocks: PanelBlock[] = [
          {
            type: 'text',
            text: `Pick up to ${MAX_ACTIVE} long-term goals. They are reached through what you do, and their progress shows here.`,
            tone: 'muted',
          },
        ];
        const pick = opts.filter((o) => o.actionId === 'aspirations.pick');
        const drop = opts.filter((o) => o.actionId === 'aspirations.drop');
        if (pick.length) blocks.push({ type: 'actions', label: 'Aim to', actions: pick.map(btn) });
        if (drop.length) blocks.push({ type: 'actions', label: 'Current goals', actions: drop.map(btn) });
        const done = Object.entries(s.done).filter(([id]) => goals.get(id));
        if (done.length)
          blocks.push({
            type: 'list',
            items: done.map(([id, t]) => ({
              text: goals.require(id).label,
              note: `Reached on day ${Math.floor(t / MINUTES_PER_DAY) + 1}`,
              tone: 'good' as const,
            })),
          });
        return { title: 'Goals', blocks };
      },
    });
  },
};
