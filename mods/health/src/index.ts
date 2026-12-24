// Health (T-501): injuries and illnesses with severity, progression and recovery; where to get treated; sick days.
// Setting-free: treatment is found by place tags (`shop:pharmacy`, `clinic`, `hospital`), work by the work mod's
// `excusedUntil` flag, and the skateboard fall by transport's `scraped` condition.

import { hm, minuteOfDay, MINUTES_PER_DAY, Rng, type Game, type Id, type Json, type ModDefinition, type Character } from '@lifesim/engine';
import {
  zoneRepair,
  inflictLocalizedInjury,
  bodyConditioningPerks,
  chronicHealthReport,
  immuneRiskMultiplier,
  performGpBloodwork,
  performGpCheckup,
  performSpecialistConsult,
  summarizeChronicForClinic,
  type TravelMode,
  type AirLimit,
} from '@lifesim/mod-core-life';
import { getJob, jobsRegistry } from '@lifesim/mod-work';
import { phoneCall, phonePost } from '@lifesim/mod-phone';

export type AilmentId = 'sprain' | 'flu';
export type Stage = 'incubating' | 'sick' | 'injured';
export interface Ailment {
  sev: number;
  stage: Stage;
  /** When the current stage began. */
  since: number;
  /** When the current stage ends (recovery, for the last one). */
  until: number;
  /** Who it was caught from, and where. */
  from?: Id;
  at?: Id;
  treated?: boolean;
}
type Health = Partial<Record<AilmentId, Ailment>>;

const DAY = MINUTES_PER_DAY;
const SPRAIN_DAYS = [0, 2, 4, 7];
const FLU_SICK_DAYS = [0, 3, 5];
const INCUBATION = 24 * 60;
const IMMUNE = 60 * DAY;
/** Hourly chance of catching flu from someone at the same place: sick, or in their last 12 h before symptoms. */
const SPREAD_SICK = 0.08;
const SPREAD_EARLY = 0.03;
/** Daily chance of catching it "going around" the city. */
const OUTSIDE_NPC = 0.005;
const OUTSIDE_PLAYER = 0.003;
const FALL_SPRAIN = 0.4;

export const healthOf = (game: Game, who: Id): Health => (game.char(who).flags.health as unknown as Health | undefined) ?? {};
export const ailmentOf = (game: Game, who: Id, id: AilmentId): Ailment | null => healthOf(game, who)[id] ?? null;
/** Ill or hurt right now (not just incubating). */
export const isIll = (game: Game, who: Id): boolean =>
  Object.values(healthOf(game, who)).some((a) => a && a.stage !== 'incubating' && a.until > game.world.time);
const sprained = (game: Game, who: Id) => (ailmentOf(game, who, 'sprain')?.until ?? -1) > game.world.time;
const fluSick = (game: Game, who: Id) => ailmentOf(game, who, 'flu')?.stage === 'sick';

/** Down with it: residents post about it (T-605), for whoever follows them. */
function flaredUp(game: Game, who: Id): void {
  if (!game.char(who).isPlayer) phonePost(game, who, 'Down with the flu. Sofa, blanket, tea. Send soup.', [who]);
}

/** Seeded dice that leave the shared stream alone. */
function roll(game: Game, salt: string): number {
  const s = `${game.world.seed}|${game.world.time}|health|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Rng.fromSeed(h >>> 0).next();
}

const CAUGHT_FLU = (game: Game, from?: Id, at?: Id) =>
  from
    ? `Caught the flu, probably from ${game.char(from).name}${at ? ` at ${game.world.places[at]?.name ?? at}` : ''}.`
    : 'Caught the flu that is going around.';

/**
 * Someone falls ill or gets hurt. Returns false if they already have it (or are immune to the flu).
 * `stage: 'sick'` skips the flu's incubation (for scenarios and tests).
 */
export function infect(
  game: Game,
  who: Id,
  id: AilmentId,
  opts: { sev?: number; stage?: 'incubating' | 'sick'; from?: Id; at?: Id; cause?: string } = {},
): boolean {
  if (ailmentOf(game, who, id)) return false;
  const now = game.world.time;
  const c = game.char(who);
  if (id === 'flu' && ((c.flags.fluImmune as number | undefined) ?? -1) > now) return false;
  const plan = zoneRepair(game, who, id === 'sprain' ? 'calves' : 'systemic');
  const sev = opts.sev ?? 1;
  if (id === 'flu' && plan.tissue !== 'living') return false;
  if (id === 'sprain' && (plan.tissue !== 'living' || !plan.rate)) {
    return inflictLocalizedInjury(game, who, 'inj.ankle-sprain', { severity: sev === 3 ? 3 : sev === 2 ? 2 : 1, cause: opts.cause }).ok;
  }
  let ailment: Ailment;
  if (id === 'sprain') ailment = { sev, stage: 'injured', since: now, until: now + Math.ceil((SPRAIN_DAYS[sev]! * DAY) / plan.rate) };
  else if (opts.stage === 'sick') ailment = { sev, stage: 'sick', since: now, until: now + FLU_SICK_DAYS[sev]! * DAY };
  else ailment = { sev, stage: 'incubating', since: now, until: now + INCUBATION };
  if (opts.from) ailment.from = opts.from;
  if (opts.at) ailment.at = opts.at;
  game.emit('health.onset', { who, id, ailment: ailment as unknown as Json });
  if (id === 'flu' && ailment.stage === 'sick') flaredUp(game, who);
  if (id === 'sprain') {
    game.addCondition(who, 'sprained', (ailment.until - now) / 60);
    const text = opts.cause ?? 'Sprained my ankle.';
    game.remember(who, [], `${text.replace(/\.$/, '')}: a ${['', 'mild', 'bad', 'severe'][sev]} sprain.`, { kind: 'health', salience: 5 });
    if (c.isPlayer) game.narrate(game.text(`health.sprain.${sev}`), 'bad');
  } else {
    game.remember(who, opts.from ? [opts.from] : [], opts.cause ?? CAUGHT_FLU(game, opts.from, opts.at), {
      kind: 'health',
      salience: c.isPlayer ? 5 : 3,
    });
    if (ailment.stage === 'sick') symptoms(game, who, ailment);
  }
  return true;
}

/** The flu turns into symptoms: the condition shows for as long as they last. */
function symptoms(game: Game, who: Id, a: Ailment): void {
  game.addCondition(who, 'flu', (a.until - game.world.time) / 60);
  if (game.char(who).isPlayer) game.narrate(game.text('health.flu.sick'), 'bad');
}

function recover(game: Game, who: Id, id: AilmentId): void {
  game.emit('health.recover', { who, id, immuneUntil: id === 'flu' ? game.world.time + IMMUNE : null });
  game.addCondition(who, id === 'flu' ? 'flu' : 'sprained', 0);
  if (game.char(who).isPlayer) game.narrate(game.text(`health.${id}.better`), 'good');
}

function treat(game: Game, who: Id, id: AilmentId, patch: Partial<Ailment>): void {
  game.emit('health.treat', { who, id, patch: { ...patch, treated: true } as unknown as Json });
  const a = ailmentOf(game, who, id)!;
  if (id === 'sprain') game.addCondition(who, 'sprained', Math.max(0, a.until - game.world.time) / 60);
}

const ITEM_USE: Record<string, { condition: string; hours: number; needs: (g: Game, who: Id) => string | null; text: string }> = {
  'flu-tablets': {
    condition: 'medicated',
    hours: 8,
    needs: (g, who) => (fluSick(g, who) ? null : "You're not ill."),
    text: 'You take two tablets with a glass of water. The aches back off a little.',
  },
  painkillers: {
    condition: 'painkillers',
    hours: 6,
    needs: (g, who) => (isIll(g, who) ? null : 'Nothing hurts.'),
    text: 'You take a painkiller. Twenty minutes later the throbbing is a dull ache.',
  },
};

export const health: ModDefinition = {
  id: 'health',
  name: 'Health',
  version: '0.1.0',
  description: 'Sprains and the flu, with severity and recovery; a pharmacy, a GP and A&E; calling in sick.',
  requires: { 'core-life': '^0.3.0', work: '^0.1.0' },
  optional: { transport: '^0.1.0' },
  setup(api) {
    api.condition({ id: 'flu', label: 'Flu', description: 'Aching, feverish and wiped out.', tone: 'bad', mood: -12 });
    api.condition({ id: 'sprained', label: 'Sprained ankle', description: 'Walking is fine. Anything faster is not.', tone: 'bad', mood: -4 });
    api.condition({ id: 'medicated', label: 'Medicated', description: 'Cold and flu tablets take the edge off.', tone: 'neutral', mood: 4 });
    api.condition({ id: 'painkillers', label: 'Painkillers', description: 'The ache is dulled for now.', tone: 'neutral', mood: 3 });
    api.item({
      id: 'flu-tablets',
      label: 'Cold & flu tablets',
      price: 6.5,
      tags: ['medicine', 'sold:pharmacy'],
      minutes: 2,
      description: 'Eases the aches and the fever for a few hours.',
    });
    api.item({
      id: 'painkillers',
      label: 'Painkillers',
      price: 3.2,
      tags: ['medicine', 'sold:pharmacy'],
      minutes: 2,
      description: 'For aches and sprains.',
    });

    api.event<{ who: Id; id: AilmentId; ailment: Ailment }>({
      id: 'health.onset',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        c.flags.health = { ...((c.flags.health as object | undefined) ?? {}), [d.id]: structuredClone(d.ailment) } as unknown as Json;
      },
      describe: (d, world) => `${world.characters[d.who]?.name ?? d.who}: ${d.id} (severity ${d.ailment.sev}).`,
    });
    api.event<{ who: Id; id: AilmentId; stage: Stage; until: number }>({
      id: 'health.stage',
      reduce(world, d) {
        const h = (world.characters[d.who]!.flags.health ?? {}) as unknown as Health;
        const a = h[d.id];
        if (a) h[d.id] = { ...a, stage: d.stage, since: world.time, until: d.until };
      },
    });
    api.event<{ who: Id; id: AilmentId; patch: Partial<Ailment> }>({
      id: 'health.treat',
      reduce(world, d) {
        const h = (world.characters[d.who]!.flags.health ?? {}) as unknown as Health;
        const a = h[d.id];
        if (a) h[d.id] = { ...a, ...d.patch };
      },
    });
    api.event<{ who: Id; id: AilmentId; immuneUntil: number | null }>({
      id: 'health.recover',
      reduce(world, d) {
        const c = world.characters[d.who]!;
        const h = { ...((c.flags.health ?? {}) as unknown as Health) };
        delete h[d.id];
        if (Object.keys(h).length) c.flags.health = h as unknown as Json;
        else delete c.flags.health;
        if (d.immuneUntil !== null) c.flags.fluImmune = d.immuneUntil;
      },
    });

    // No skating or cycling on a sprained ankle.
    if (api.registry<TravelMode>('travel-modes').has('skate')) {
      const modes = api.registry<TravelMode>('travel-modes');
      for (const id of ['skate', 'bike']) {
        if (!modes.has(id)) continue;
        modes.patch(id, (def) => ({
          ...def,
          available: (game, who, from, to, km) => {
            const base = def.available ? def.available(game, who, from, to, km) : true;
            return base !== false && sprained(game, who) ? 'Not with a sprained ankle.' : base;
          },
        }));
      }
    }

    if (api.registry<AirLimit>('air-limits'))
      api.registry<AirLimit>('air-limits').add({
        id: 'sprain',
        stops: (game, who, what) => (what !== 'fly' && sprained(game, who) ? 'Not with a sprained ankle.' : null),
      });

    // A fall can be worse than a scrape.
    api.on('condition.add', (ev, game) => {
      if (ev.data.id !== 'scraped' || ailmentOf(game, ev.data.who as Id, 'sprain')) return;
      const who = ev.data.who as Id;
      const sprainChance = FALL_SPRAIN * bodyConditioningPerks(game, who).sprainRiskMult;
      if (roll(game, `fall:${who}`) >= sprainChance) return;
      const r = roll(game, `fall-sev:${who}`);
      infect(game, who, 'sprain', { sev: r < 0.6 ? 1 : r < 0.9 ? 2 : 3, cause: 'Fell and sprained my ankle' });
    });

    api.worldOption({
      id: 'health.illness',
      label: 'Catching the flu',
      type: 'boolean',
      default: true,
      description: 'Colds and flu going around, catching it from people you spend time with. Accidents still happen.',
    });
    api.system({
      id: 'health.tick',
      every: 60,
      run(game) {
        const now = game.world.time;
        const chars = game.people();
        // Progression and recovery.
        const step = (c: Character) => {
          const h = c.flags.health as unknown as Health | undefined;
          if (!h) return;
          for (const [id, a] of Object.entries(h) as [AilmentId, Ailment][]) {
            if (id === 'flu' && a.stage === 'incubating' && now >= a.until) {
              const until = now + FLU_SICK_DAYS[a.sev]! * DAY;
              game.emit('health.stage', { who: c.id, id, stage: 'sick', until });
              flaredUp(game, c.id);
              symptoms(game, c.id, { ...a, stage: 'sick', until });
            } else if (now >= a.until) {
              recover(game, c.id, id);
            } else if (id === 'flu' && a.stage === 'sick') {
              const relief = game.hasCondition(c.id, 'medicated') ? 0.5 : 1;
              game.addStats(c.id, { 'need.energy': -1.5 * relief, 'need.fun': -1 * relief });
              // Residents work through a mild flu for two days (a bad one, one day), then stay home until they're well.
              const appt = c.flags.appointment as { place: Id; until: number } | undefined;
              if (
                !c.isPlayer &&
                c.homeId &&
                now - a.since >= (a.sev >= 2 ? 1 : 2) * DAY &&
                !(appt && appt.place === c.homeId && appt.until >= a.until)
              )
                game.setFlag(c.id, 'appointment', { place: c.homeId, from: now, until: a.until });
            }
          }
        };
        for (const c of chars) if (c.flags.health) game.as(c.id, () => step(c));
        // World option: with illness off, nobody catches the flu (an ailment already there runs its course).
        if (!game.option<boolean>('health.illness')) return;
        // Contagion: an hour at the same place as someone with the flu (most hours, nobody has it).
        const carriers = new Set(chars.filter((c) => (c.flags.health as Health | undefined)?.flu).map((c) => c.location));
        const byPlace = new Map<Id, Id[]>();
        for (const c of chars) if (carriers.has(c.location)) byPlace.set(c.location, [...(byPlace.get(c.location) ?? []), c.id]);
        for (const [place, here] of byPlace) {
          // Hidden places stand for many separate homes ("Riverside homes"): nobody there is together.
          if (here.length < 2 || game.world.places[place]?.hidden) continue;
          for (const src of here) {
            const a = ailmentOf(game, src, 'flu');
            if (!a) continue;
            const p = a.stage === 'sick' ? SPREAD_SICK : a.until - now <= 12 * 60 ? SPREAD_EARLY : 0;
            if (!p) continue;
            for (const other of here) {
              if (other === src || ailmentOf(game, other, 'flu')) continue;
              const adjP = p * (game.char(other).isPlayer ? immuneRiskMultiplier(game, other) : 1);
              if (roll(game, `spread:${src}:${other}`) < adjP)
                game.as(other, () => infect(game, other, 'flu', { sev: roll(game, `sev:${other}`) < 0.25 ? 2 : 1, from: src, at: place }));
            }
          }
        }
        // It goes around: now and then someone catches it somewhere off-screen.
        if (minuteOfDay(now) === hm(4)) {
          for (const c of chars) {
            const base = c.isPlayer ? OUTSIDE_PLAYER * immuneRiskMultiplier(game, c.id) : OUTSIDE_NPC;
            if (roll(game, `outside:${c.id}`) < base) game.as(c.id, () => infect(game, c.id, 'flu', { sev: 1 }));
          }
        }
      },
    });

    api.action({
      id: 'health.take',
      label: 'Take',
      category: 'Health',
      variants: (ctx) =>
        Object.keys(ctx.actor.inventory)
          .filter((id) => ITEM_USE[id] && ctx.actor.inventory[id]! > 0)
          .map((id) => ({ key: id, label: `Take ${ctx.game.content.items.require(id).label.toLowerCase()} (${ctx.actor.inventory[id]})` })),
      available: (ctx) => ITEM_USE[ctx.variant!.key]!.needs(ctx.game, ctx.actor.id) ?? true,
      minutes: 2,
      perform(ctx) {
        const use = ITEM_USE[ctx.variant!.key]!;
        ctx.game.give(ctx.actor.id, ctx.variant!.key, -1);
        ctx.game.addCondition(ctx.actor.id, use.condition, use.hours);
        ctx.game.narrate(use.text, 'info');
      },
    });

    api.action({
      id: 'health.gp',
      label: 'See the doctor',
      category: 'Health',
      description: 'A GP appointment. Free.',
      visible: (ctx) => ctx.place.tags.includes('clinic'),
      available(ctx) {
        const g = ctx.game;
        if (!g.isOpen(ctx.place)) return 'The practice is closed.';
        const h = healthOf(g, ctx.actor.id);
        const open = (Object.entries(h) as [AilmentId, Ailment][]).filter(([, a]) => a.stage !== 'incubating');
        if (!open.length) return "You're not ill or hurt.";
        if (open.every(([, a]) => a.treated)) return 'The doctor has already seen to it.';
        return true;
      },
      minutes: 40,
      perform(ctx) {
        const g = ctx.game;
        const who = ctx.actor.id;
        const s = ailmentOf(g, who, 'sprain');
        if (s && !s.treated) {
          treat(g, who, 'sprain', { until: Math.max(g.world.time + 60, s.until - 2 * DAY) });
          g.narrate(g.text('health.gp.sprain'), 'good');
        }
        const f = ailmentOf(g, who, 'flu');
        if (f && f.stage === 'sick' && !f.treated) {
          treat(g, who, 'flu', {});
          if (getJob(g, who)) g.setFlag(who, 'excusedUntil', Math.max(f.until, (g.char(who).flags.excusedUntil as number | undefined) ?? 0));
          g.narrate(g.text(getJob(g, who) ? 'health.gp.flu.note' : 'health.gp.flu'), 'info');
        }
      },
    });

    api.action({
      id: 'health.checkup',
      label: 'Get a GP physical & vitals checkup',
      category: 'Health',
      description: 'Check blood pressure, heart rate, temperature, lung peak flow, and talk through symptoms. Free at the GP.',
      visible: (ctx) => ctx.place.tags.includes('clinic'),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'The practice is closed.';
        return true;
      },
      minutes: 30,
      perform(ctx) {
        performGpCheckup(ctx.game, ctx.actor.id);
      },
    });

    api.action({
      id: 'health.bloodwork',
      label: 'Get bloodwork & hormone lab panel',
      category: 'Health',
      description:
        'Lab blood draw unlocking exact Estradiol/Testosterone, Vitamin D, Ferritin/B12, Cortisol, Glucose & A1C for 14 days. Free at the GP.',
      visible: (ctx) => ctx.place.tags.includes('clinic'),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'The practice is closed.';
        return true;
      },
      minutes: 35,
      perform(ctx) {
        performGpBloodwork(ctx.game, ctx.actor.id);
        const chronicNotes = summarizeChronicForClinic(ctx.game, ctx.actor.id);
        if (chronicNotes.length) {
          ctx.game.narrate(`Chronic care review: ${chronicNotes.join('; ')}.`, 'info');
        }
      },
    });

    api.action({
      id: 'health.specialist',
      label: 'Endocrinology & specialist consult',
      category: 'Health',
      description: 'Fine-tune HRT routes & blockers, diabetes care, or chronic action plans with a specialist. Free.',
      visible: (ctx) => ctx.place.tags.includes('clinic') || ctx.place.tags.includes('hospital'),
      available(ctx) {
        if (!ctx.game.isOpen(ctx.place)) return 'The clinic is closed.';
        return true;
      },
      minutes: 45,
      perform(ctx) {
        performSpecialistConsult(ctx.game, ctx.actor.id);
      },
    });

    api.action({
      id: 'health.ae',
      label: 'Go to A&E',
      category: 'Health',
      description: 'For emergencies. Expect a wait.',
      visible: (ctx) => ctx.place.tags.includes('hospital'),
      available(ctx) {
        const s = ailmentOf(ctx.game, ctx.actor.id, 'sprain');
        if (s && s.sev >= 3 && !s.treated) return true;
        return isIll(ctx.game, ctx.actor.id) ? 'The GP can see to that.' : 'A&E is for emergencies.';
      },
      minutes: 180,
      perform(ctx) {
        const g = ctx.game;
        const s = ailmentOf(g, ctx.actor.id, 'sprain')!;
        treat(g, ctx.actor.id, 'sprain', { sev: 2, until: Math.min(s.until, g.world.time + SPRAIN_DAYS[2]! * DAY) });
        g.narrate(g.text('health.ae'), 'info');
      },
    });

    api.action({
      id: 'health.call-in-sick',
      label: 'Call in sick',
      category: 'Phone',
      visible: (ctx) => !!getJob(ctx.game, ctx.actor.id),
      available(ctx) {
        const g = ctx.game;
        const flare = chronicHealthReport(g, ctx.actor.id).find((c) => c.active && c.flare >= 65);
        if (!isIll(g, ctx.actor.id) && !flare) return "You're not ill.";
        if (((g.char(ctx.actor.id).flags.excusedUntil as number | undefined) ?? -1) > g.world.time) return "You've already called in.";
        return true;
      },
      minutes: 5,
      perform(ctx) {
        const g = ctx.game;
        const acuteUntil = Math.max(0, ...Object.values(healthOf(g, ctx.actor.id)).map((a) => a?.until ?? 0));
        const flare = chronicHealthReport(g, ctx.actor.id).find((c) => c.active && c.flare >= 65);
        const until = Math.max(acuteUntil, flare ? g.world.time + DAY : 0);
        g.setFlag(ctx.actor.id, 'excusedUntil', until);
        if (!isIll(g, ctx.actor.id) && flare) {
          g.narrate(`You call in sick because of a ${flare.def.label.toLowerCase()} flare. Your manager excuses you for the day.`, 'info');
        } else {
          g.narrate(g.text('health.called-in'), 'info');
        }
        const st = getJob(g, ctx.actor.id);
        const place = st ? jobsRegistry(g).get(st.id)?.placeId : undefined;
        const name = place ? g.place(place).name : 'Work';
        phoneCall(
          g,
          { key: place ? `place:${place}` : 'work', name },
          'out',
          flare && !isIll(g, ctx.actor.id) ? `Called in sick (${flare.def.label} flare).` : 'Called in sick.',
        );
      },
    });

    api.text('health.sprain.1', ['Your ankle twists under you. It swells, but you can walk on it. A mild sprain: a couple of days off the board.']);
    api.text('health.sprain.2', ['Your ankle goes over with a sickening twist. It swells fast. A proper sprain: days, not hours.']);
    api.text('health.sprain.3', ['You land badly and something in your ankle gives. You can barely put weight on it. This needs looking at.']);
    api.text('health.flu.sick', [
      'You wake up aching all over, hot and cold at once. Flu.',
      'Your head is heavy, your throat raw, every joint aches. You have the flu.',
      "Hot, cold, aching. It's the flu, and it's winning.",
      'Everything hurts. Even blinking. Flu.',
      'You try to get up and decide against it. Flu.',
    ]);
    api.text('health.flu.better', [
      'The fever is gone. You feel like yourself again, mostly.',
      "You can taste food again. The flu's gone.",
      'You wake up and nothing hurts. Finally.',
    ]);
    api.text('health.sprain.better', ['Your ankle feels sound again.']);
    api.text('health.gp.sprain', ['The doctor straps your ankle and tells you to keep it up. It feels better already.']);
    api.text('health.gp.flu', ['"Rest, fluids, paracetamol," the doctor says. "It will pass."']);
    api.text('health.gp.flu.note', ['"Rest, fluids, paracetamol," the doctor says, and signs you off work until you are well.']);
    api.text('health.ae', ['Three hours in the waiting room, an X-ray, a brace. Nothing broken. It should heal faster now.']);
    api.text('health.called-in', ['You call in sick. Your manager sounds unthrilled but says to get well soon.']);
  },
};
