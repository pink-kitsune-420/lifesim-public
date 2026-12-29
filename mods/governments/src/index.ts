// Governments & law: cities, counties, states and countries, or manors, shires and realms. A government is a group from
// the factions mod that runs an area. Areas have laws, laws do something, and people vote. Setting-free: a world
// lists its areas in the `areas` registry, and any mod can add a law to `laws` and ask what it comes to with `lawAt`.
import {
  dayOf,
  MINUTES_PER_DAY,
  money,
  SLOTS,
  type ActionCtx,
  type ActionVariant,
  type Game,
  type Id,
  type ModDefinition,
  type PanelBlock,
  type World,
} from '@lifesim/engine';
import { type Justice } from '@lifesim/mod-combat';
import { MONEY, pay, registerActionCategory, registerDialogueContextHook } from '@lifesim/mod-core-life';
import { Called, called, changeStanding, factionsOf, fillPurse, purseOf, rankOf, ranksOf, standingOf } from '@lifesim/mod-factions';
import { addFact, AXES } from '@lifesim/mod-social';
import type { WageTax } from '@lifesim/mod-work';
import {
  areaOf,
  areasAt,
  areasOf,
  areaState,
  CAMPAIGN,
  contentIn,
  contentWord,
  costsOf,
  governmentOf,
  headOf,
  keptBy,
  lawAt,
  lawIn,
  lawsOf,
  livingIn,
  nextVote,
  runBy,
  type AreaDef,
  type AreaState,
  type AreaStates,
  type Candidate,
  type LawDef,
} from './areas';
import { marketPriceFactor, marketPriceLabel, registerDiplomacy, syncCivicStreets, TREATY_LABEL, treatiesForArea } from './diplomacy';
import {
  canTableCouncilMotion,
  claimBountyContract,
  completeBountyContract,
  contestCourtCase,
  recordRuling,
  courtThemeForArea,
  openBountiesOf,
  openCasesOf,
  openMotionsOf,
  payCourtFine,
  primaryJusticeAreaAt,
  resolveCouncilMotion,
  smugglingRiskOf,
  speakOnMotion,
  stepCivicJustice,
  tableCouncilMotion,
  type CivicJusticeState,
} from './justice';
import { LAWS } from './laws';
import { checkPatrolEncounter, ensurePatrolGuards, patrolGuardsInArea, patrolMetaOf, registerPatrols } from './patrols';
import { changeable, count, namesFor, nextAfter, standingFor, takeOffice } from './votes';

export * from './areas';
export * from './diplomacy';
export * from './justice';
export { LAWS } from './laws';
export * from './patrols';
export * from './votes';

const WEEK = 7 * MINUTES_PER_DAY;
/** Days between one change of the law and the next. */
const PAUSE = 3;
const POOR = 40;
const today = (game: Game) => dayOf(game.world.time);

/** The law changes, everybody hears, and those who mind say so to whoever did it. */
export function setLaw(game: Game, a: AreaDef, law: Id, choice: Id, by?: Id): void {
  const def = lawsOf(game).find((l) => l.id === law);
  const now = def?.choices.find((c) => c.id === choice);
  if (!def || !now || keptBy(game, a, law) || lawIn(game, a, def).id === choice) return;
  const was = lawIn(game, a, def);
  game.emit('government.law', { area: a.id, law, choice, day: today(game) });
  syncCivicStreets(game);
  const text = `In ${a.name}, ${now.says}.`;
  for (const id of livingIn(game, a)) if (game.world.characters[id]!.isPlayer) game.as(id, () => game.narrate(text, 'info'));
  addFact(
    game,
    { id: `law:${a.id}:${law}:${choice}:${today(game)}`, about: by ? [by] : [], text, kind: 'event', juicy: 3 },
    livingIn(game, a).filter((id) => !game.world.characters[id]!.isPlayer),
  );
  if (!by) return;
  for (const f of factionsOf(game)) {
    if (f.id === a.government || !f.seat || !areasAt(game, f.seat).some((x) => x.id === a.id)) continue;
    const by10 = (now.minds?.[f.kind] ?? 0) - (was.minds?.[f.kind] ?? 0);
    if (by10) changeStanding(game, f, by, by10, { alone: true });
  }
}

/** What they stand for, after their name. */
const promised = (game: Game, c: Candidate): string => {
  const law = lawsOf(game).find((l) => l.id === c.promise?.law);
  const choice = law?.choices.find((x) => x.id === c.promise!.choice);
  return law && choice ? `promises a change: ${law.label.toLowerCase()}, ${choice.label.toLowerCase()}` : 'promises more of the same';
};

/** Names go down, and on the day everyone votes. */
function votes(game: Game): void {
  for (const a of areasOf(game)) {
    const on = nextVote(game, a);
    if (on === null || !governmentOf(game, a)) continue;
    const day = today(game);
    const locals = livingIn(game, a);
    const tell = (text: string, tone: 'info' | 'good' | 'warn' = 'info') => {
      for (const id of locals) if (game.world.characters[id]!.isPlayer) game.as(id, () => game.narrate(text, tone));
    };
    if (day >= on - CAMPAIGN && day < on && !areaState(game, a.id).standing) {
      const names = namesFor(game, a);
      game.emit('government.names', { area: a.id, names });
      const list = names.map((c) => `${game.char(c.who).name} ${promised(game, c)}`);
      tell(
        `${a.name} votes in ${on - day === 1 ? 'a day' : `${on - day} days`}. ${list.length ? `${list.join('. ')}. ` : ''}Anyone who lives here can stand.`,
      );
      continue;
    }
    if (day < on) continue;
    const names = standingFor(game, a).length ? standingFor(game, a) : namesFor(game, a);
    const result = count(game, a, names);
    game.emit('government.voted', { area: a.id, next: nextAfter(day) });
    if (!result) continue;
    const winner = names.find((c) => c.who === result.won)!;
    const held = headOf(game, a);
    takeOffice(game, a, winner.who);
    const tally = Object.entries(result.votes)
      .sort((x, y) => y[1] - x[1])
      .map(([id, n]) => `${game.char(id).name} ${n}`)
      .join(', ');
    const text = `${a.name} has voted: ${tally}. ${game.char(winner.who).name} ${held === winner.who ? 'carries on' : `takes over ${called(governmentOf(game, a)!)}`}.`;
    tell(text, game.char(winner.who).isPlayer ? 'good' : 'info');
    addFact(
      game,
      { id: `vote:${a.id}:${day}`, about: [winner.who], text, kind: 'event', juicy: 4 },
      locals.filter((id) => !game.world.characters[id]!.isPlayer),
    );
    if (game.char(winner.who).isPlayer) game.remember(winner.who, [], `Was voted in to run ${a.name}.`, { kind: 'life', salience: 9 });
    if (winner.promise) setLaw(game, a, winner.promise.law, winner.promise.choice, winner.who);
  }
}

/** What comes in and what goes out, once a week. */
function books(game: Game): void {
  for (const a of areasOf(game)) {
    const f = governmentOf(game, a);
    if (!f) continue;
    const tax = lawsOf(game).find((l) => l.id === 'tax');
    const others = livingIn(game, a).filter((id) => !game.world.characters[id]!.isPlayer).length;
    // Everyone else’s taxes, on ordinary wages; yours come out of your own pay.
    const income = others * 100 * (tax ? (lawIn(game, a, tax).value ?? 0) : 0);
    const costs = costsOf(game, a);
    const broke = purseOf(game, f) + income < costs;
    if (broke !== !!areaState(game, a.id).broke) {
      game.emit('government.broke', { area: a.id, broke });
      if (broke)
        for (const id of livingIn(game, a))
          if (game.world.characters[id]!.isPlayer)
            game.as(id, () => game.narrate(`There is no money left in ${a.name} for what was promised.`, 'warn'));
    }
    fillPurse(game, f, broke ? income : income - costs);
  }
}

/** The places where those who run an area can be spoken to. */
function here(ctx: ActionCtx): AreaDef[] {
  const { game: g, actor, place } = ctx;
  if (!actor.isPlayer) return [];
  return areasAt(g, place.id).filter((a) => {
    const f = governmentOf(g, a);
    const head = headOf(g, a);
    return f && (f.seat === place.id || head === actor.id || (head && g.char(head).location === place.id));
  });
}
const leads = (game: Game, a: AreaDef, who: Id) => headOf(game, a) === who;
const ways = (ctx: ActionCtx, of: AreaDef[]): ActionVariant[] =>
  of.flatMap((a) =>
    changeable(ctx.game, a).map(({ law, choice }) => ({
      key: `${a.id}:${law.id}:${choice.id}`,
      label: `${law.label}: ${choice.label.toLowerCase()} (${a.name})`,
      description: `${law.about} Now: ${lawIn(ctx.game, a, law).label.toLowerCase()}.${choice.costs ? ` Costs ${money(choice.costs)} a week.` : ''}`,
    })),
  );
const picked = (ctx: ActionCtx): [AreaDef, Id, Id] | null => {
  const [area, law, choice] = (ctx.variant?.key ?? '').split(':');
  const a = areaOf(ctx.game, area!);
  return a ? [a, law!, choice!] : null;
};

export const governments: ModDefinition = {
  id: 'governments',
  name: 'Governments & law',
  version: '0.1.0',
  description:
    'Cities, counties, states and countries, or manors, shires and realms: who runs them, their laws and taxes, and votes you can stand in.',
  requires: { 'core-life': '^0.3.2', social: '^0.2.0', combat: '^0.2.1', factions: '^0.1.0', work: '^0.1.0' },
  tags: ['social', 'society', 'politics'],
  setup(api) {
    api.defineRegistry<AreaDef>('areas');
    const laws = api.defineRegistry<LawDef>('laws');
    for (const l of LAWS) laws.add(l);
    registerActionCategory(api, { id: 'Government', group: 'purpose', order: 26, description: 'Laws, votes and those who run the place' });
    api.worldOption({
      id: 'governments.votes',
      anytime: true,
      label: 'Votes',
      type: 'boolean',
      default: true,
      description: 'Every four weeks people choose who runs the place they live in, where it is theirs to choose. Off: whoever runs it now stays.',
    });

    const change = (world: World, id: Id, to: (was: AreaState) => AreaState) => {
      const all = (world.flags.governments as unknown as AreaStates | undefined) ?? {};
      world.flags.governments = { ...all, [id]: to(all[id] ?? {}) } as never;
    };
    api.event<{ area: Id; law: Id; choice: Id; day: number }>({
      id: 'government.law',
      reduce: (w, d) => change(w, d.area, (s) => ({ ...s, laws: { ...s.laws, [d.law]: d.choice }, changed: d.day })),
    });
    api.event<{ area: Id; names: Candidate[] }>({
      id: 'government.names',
      reduce: (w, d) => change(w, d.area, (s) => ({ ...s, standing: structuredClone(d.names) })),
    });
    api.event<{ area: Id; next: number }>({
      id: 'government.voted',
      reduce: (w, d) => change(w, d.area, ({ standing: _, campaigned: __, ...s }) => ({ ...s, next: d.next })),
    });
    api.event<{ area: Id; broke: boolean }>({ id: 'government.broke', reduce: (w, d) => change(w, d.area, (s) => ({ ...s, broke: d.broke })) });
    api.event<{ area: Id; who: Id; day: number; what: 'asked' | 'campaigned' }>({
      id: 'government.did',
      reduce: (w, d) => change(w, d.area, (s) => ({ ...s, [d.what]: { ...s[d.what], [d.who]: d.day } })),
    });
    api.event<{ state: CivicJusticeState }>({
      id: 'government.justice',
      reduce: (w, d) => {
        w.flags.civicJustice = structuredClone(d.state) as never;
      },
      describe: () => null,
    });

    registerDiplomacy(api);
    registerPatrols(api);

    // ---- what the laws do
    api.registry<WageTax>('wage-taxes').add({
      id: 'governments',
      rate: (game, _who, place) => lawAt(game, place, 'tax')?.value ?? null,
      taken(game, _who, place, amount) {
        const f = areasAt(game, place)
          .map((a) => governmentOf(game, a))
          .find((x) => x);
        if (f) fillPurse(game, f, amount);
      },
    });
    api.registry<Justice>('justice').add({
      id: 'governments',
      scale: (game, place, it) => (lawAt(game, place, 'order')?.value ?? 1) * (it.armed ? (lawAt(game, place, 'arms')?.value ?? 1) : 1),
    });
    api.system({
      id: 'governments.patrols',
      every: 30,
      run(game) {
        ensurePatrolGuards(game);
        syncCivicStreets(game);
        stepCivicJustice(game);
      },
    });
    api.system({
      id: 'governments.curfew',
      each: 'player',
      every: 30,
      run(game) {
        checkPatrolEncounter(game, game.player.id);
      },
    });
    api.system({
      id: 'governments.relief',
      each: 'player',
      every: WEEK,
      offset: 10 * 60,
      run(game) {
        const me = game.player;
        const home = me.homeId;
        const law = home ? lawAt(game, home, 'relief') : null;
        if (!home || !law || law.id === 'none' || game.stat(me.id, MONEY) >= POOR) return;
        const a = areasAt(game, home).find((x) => governmentOf(game, x));
        if (!a || areaState(game, a.id).broke) return;
        if (law.value) {
          pay(game, me.id, law.value, { with: a.name, category: 'relief', note: 'Help for those with nothing' });
          game.narrate(`You are down as someone who has next to nothing, so there is ${money(law.value)} for you this week.`, 'good');
        } else {
          game.addStats(me.id, { 'need.food': 45 });
          game.narrate('There is a meal for anyone who has nothing. Nobody asks you anything.', 'good');
        }
      },
    });
    api.system({
      id: 'governments.week',
      every: WEEK,
      offset: 9 * 60 + 45,
      run: books,
    });
    api.system({
      id: 'governments.votes',
      every: MINUTES_PER_DAY,
      offset: 18 * 60,
      run(game) {
        if (game.option<boolean>('governments.votes')) votes(game);
      },
    });

    // ---- what you can do
    api.action({
      id: 'governments.law',
      label: 'Change a law',
      category: 'Government',
      minutes: 60,
      visible: (ctx) => here(ctx).some((a) => leads(ctx.game, a, ctx.actor.id)),
      variants: (ctx) =>
        ways(
          ctx,
          here(ctx).filter((a) => leads(ctx.game, a, ctx.actor.id)),
        ),
      available(ctx) {
        const it = picked(ctx);
        if (!it) return false;
        const wait = PAUSE - (today(ctx.game) - (areaState(ctx.game, it[0].id).changed ?? -PAUSE));
        return wait <= 0 || `People are still reading the last one. Wait ${wait === 1 ? 'a day' : `${wait} days`}.`;
      },
      perform(ctx) {
        const [a, law, choice] = picked(ctx)!;
        const was = contentIn(ctx.game, a);
        setLaw(ctx.game, a, law, choice, ctx.actor.id);
        const now = contentIn(ctx.game, a);
        ctx.game.narrate(
          `You sign it. ${a.name} is ${contentWord(now)}${now > was ? ', and better pleased than yesterday' : now < was ? ', and less pleased than yesterday' : ''}.`,
          now >= was ? 'good' : 'warn',
        );
      },
    });
    api.action({
      id: 'governments.ask',
      label: 'Ask for a law to be changed',
      category: 'Government',
      minutes: 45,
      visible: (ctx) => here(ctx).some((a) => headOf(ctx.game, a) && !leads(ctx.game, a, ctx.actor.id)),
      variants: (ctx) =>
        ways(
          ctx,
          here(ctx).filter((a) => headOf(ctx.game, a) && !leads(ctx.game, a, ctx.actor.id)),
        ),
      available(ctx) {
        const it = picked(ctx);
        if (!it) return false;
        const { game: g, actor } = ctx;
        const wait = 7 - (today(g) - (areaState(g, it[0].id).asked?.[actor.id] ?? -7));
        if (wait > 0) return `You have asked for something already. Give them ${wait === 1 ? 'a day' : `${wait} days`}.`;
        return standingOf(g, governmentOf(g, it[0])!, actor.id) > -15 || 'They stop listening when they see who it is.';
      },
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [a, law, choice] = picked(ctx)!;
        const f = governmentOf(g, a)!;
        const head = headOf(g, a)!;
        const def = lawsOf(g).find((l) => l.id === law)!;
        const better = def.choices.find((c) => c.id === choice)!.liked - lawIn(g, a, def).liked;
        g.emit('government.did', { area: a.id, who: actor.id, day: today(g), what: 'asked' });
        // Something people want is easier to say yes to, and so is someone they know.
        const chance = 0.12 + standingOf(g, f, actor.id) * 0.006 + g.axis(head, actor.id, AXES.trust) * 0.003 + better * 0.02;
        if (g.rng.next() < chance) {
          g.narrate(`${Called(f)} ${f.many ? 'hear' : 'hears'} you out. Somebody asks a sensible question, and then hands go up.`, 'good');
          setLaw(g, a, law, choice);
        } else {
          g.narrate(`${Called(f)} ${f.many ? 'thank' : 'thanks'} you for coming. It will be looked into.`, 'info');
          changeStanding(g, f, actor.id, 1, { alone: true });
        }
      },
    });

    const open = (ctx: ActionCtx) =>
      ctx.actor.isPlayer && ctx.actor.homeId && ctx.game.option<boolean>('governments.votes')
        ? areasAt(ctx.game, ctx.actor.homeId).filter((a) => areaState(ctx.game, a.id).standing)
        : [];
    const running = (ctx: ActionCtx) => open(ctx).filter((a) => standingFor(ctx.game, a).some((c) => c.who === ctx.actor.id));
    api.action({
      id: 'governments.stand',
      label: 'Put your name down',
      category: 'Government',
      minutes: 20,
      visible: (ctx) => open(ctx).some((a) => !running(ctx).includes(a)),
      variants: (ctx) =>
        open(ctx)
          .filter((a) => !running(ctx).includes(a))
          .flatMap((a) => [
            { key: `${a.id}::`, label: `Stand in ${a.name}, and promise nothing` },
            ...(leads(ctx.game, a, ctx.actor.id)
              ? []
              : changeable(ctx.game, a).map(({ law, choice }) => ({
                  key: `${a.id}:${law.id}:${choice.id}`,
                  label: `Stand in ${a.name} for: ${law.label.toLowerCase()}, ${choice.label.toLowerCase()}`,
                  description: law.about,
                }))),
          ]),
      available: (ctx) => (ctx.actor.age ?? 0) >= 18,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [a, law, choice] = picked(ctx)!;
        const mine: Candidate = { who: actor.id, support: 0, ...(law ? { promise: { law, choice } } : {}) };
        g.emit('government.names', { area: a.id, names: [...standingFor(g, a), mine] });
        const on = nextVote(g, a)! - today(g);
        g.narrate(
          `Your name goes on the list. The vote is ${on <= 0 ? 'this evening' : on === 1 ? 'tomorrow evening' : `in ${on} days`}. Talk to people.`,
          'good',
        );
      },
    });
    api.action({
      id: 'governments.campaign',
      label: 'Shake hands',
      category: 'Government',
      minutes: 60,
      visible: (ctx) => running(ctx).length > 0 && ctx.place.public && areasAt(ctx.game, ctx.place.id).some((a) => running(ctx).includes(a)),
      available: ({ game: g, actor, place }) => {
        const a = areasAt(g, place.id).find((x) => standingFor(g, x).some((c) => c.who === actor.id))!;
        if (areaState(g, a.id).campaigned?.[actor.id] === today(g)) return 'Your hand hurts. Tomorrow.';
        return g.presentAt(place.id, actor.id).length > 0 || 'There is nobody here to talk to.';
      },
      perform({ game: g, actor, place }) {
        const a = areasAt(g, place.id).find((x) => standingFor(g, x).some((c) => c.who === actor.id))!;
        g.emit('government.did', { area: a.id, who: actor.id, day: today(g), what: 'campaigned' });
        const charm = g.content.stats.has('skill.charisma') ? g.stat(actor.id, 'skill.charisma') : 0;
        const won = Math.round(3 + charm * 0.06 + g.rng.next() * 4);
        g.emit('government.names', {
          area: a.id,
          names: standingFor(g, a).map((c) => (c.who === actor.id ? { ...c, support: Math.min(30, c.support + won) } : c)),
        });
        for (const c of g.presentAt(place.id, actor.id)) g.relate(c.id, actor.id, { [AXES.familiarity]: 3, [AXES.affection]: 1 });
        if (g.content.stats.has('skill.charisma')) g.addStats(actor.id, { 'skill.charisma': 0.8 });
        g.narrate(
          won >= 6
            ? 'People stop, and some of them stay. You hear your own words coming back to you from the next table.'
            : 'You shake hands, and hear about a drain. You write it down.',
          'good',
        );
      },
    });
    const nameable = (ctx: ActionCtx) =>
      here(ctx).filter(
        (a) => a.chosen === 'named' && !leads(ctx.game, a, ctx.actor.id) && rankOf(ctx.game, governmentOf(ctx.game, a)!, ctx.actor.id),
      );
    api.action({
      id: 'governments.named',
      label: 'Ask to be put in charge',
      category: 'Government',
      minutes: 60,
      visible: (ctx) => nameable(ctx).length > 0,
      variants: (ctx) => nameable(ctx).map((a) => ({ key: `${a.id}::`, label: `Ask to run ${a.name}` })),
      available(ctx) {
        const it = picked(ctx);
        if (!it) return false;
        const { game: g, actor } = ctx;
        const f = governmentOf(g, it[0])!;
        const need = ranksOf(g, f).find((r) => r.leads)?.at ?? 75;
        const head = headOf(g, it[0]);
        if (standingOf(g, f, actor.id) < need) return 'Nobody would put your name forward yet.';
        return !head || standingOf(g, f, actor.id) > standingOf(g, f, head) || `They think more of ${g.char(head).name}.`;
      },
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [a] = picked(ctx)!;
        const old = headOf(g, a);
        takeOffice(g, a, actor.id);
        if (old) g.relate(old, actor.id, { [AXES.tension]: 12 });
        g.narrate(`A letter goes off, and a letter comes back. ${a.name} is yours to look after.`, 'good');
        g.remember(actor.id, old ? [old] : [], `Was put in charge of ${a.name}.`, { kind: 'life', salience: 9 });
      },
    });

    api.action({
      id: 'governments.table-motion',
      label: 'Table council motion',
      category: 'Government',
      minutes: 15,
      visible: (ctx) => !!ctx.actor.isPlayer && canTableCouncilMotion(ctx.game, primaryJusticeAreaAt(ctx.game, ctx.place.id) ?? undefined),
      variants: (ctx) => {
        const areaId = primaryJusticeAreaAt(ctx.game, ctx.place.id);
        const area = areaId ? areaOf(ctx.game, areaId) : undefined;
        if (!area) return [];
        return changeable(ctx.game, area)
          .slice(0, 8)
          .map(({ law, choice }) => ({
            key: `${area.id}:${law.id}:${choice.id}`,
            label: `Motion: ${law.label} → ${choice.label}`,
            description: law.about,
          }));
      },
      perform(ctx) {
        const [areaId, lawId, choiceId] = (ctx.variant?.key ?? '').split(':');
        if (!areaId || !lawId || !choiceId) return;
        const r = tableCouncilMotion(ctx.game, areaId, lawId, choiceId, ctx.actor.id);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not table motion.', 'warn');
      },
    });

    api.action({
      id: 'governments.council-speech',
      label: 'Speak on council motion',
      category: 'Government',
      minutes: 15,
      visible: (ctx) => !!ctx.actor.isPlayer && openMotionsOf(ctx.game.world).length > 0,
      variants: (ctx) =>
        openMotionsOf(ctx.game.world).flatMap((m) => [
          { key: `support:${m.id}`, label: `Back: ${m.label}` },
          { key: `oppose:${m.id}`, label: `Oppose: ${m.label}` },
        ]),
      perform(ctx) {
        const [stance, ...rest] = (ctx.variant?.key ?? '').split(':');
        const motionId = rest.join(':');
        if (!motionId) return;
        const r = speakOnMotion(ctx.game, motionId, ctx.actor.id, stance === 'oppose' ? 'oppose' : 'support');
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not speak on motion.', 'warn');
      },
    });

    api.action({
      id: 'governments.resolve-motion',
      label: 'Call council vote',
      category: 'Government',
      minutes: 10,
      visible: (ctx) => !!ctx.actor.isPlayer && openMotionsOf(ctx.game.world).length > 0,
      variants: (ctx) => openMotionsOf(ctx.game.world).map((m) => ({ key: m.id, label: `Vote on: ${m.label}` })),
      perform(ctx) {
        const motionId = ctx.variant?.key ?? '';
        const r = resolveCouncilMotion(ctx.game, motionId);
        if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not call vote.', 'warn');
      },
    });

    // Whoever holds people says how it went when they are heard.
    api.on('jail.heard', (ev, game) => recordRuling(game, ev.data as unknown as Parameters<typeof recordRuling>[1]));
    api.action({
      id: 'governments.court-docket',
      label: 'Check court docket',
      category: 'Government',
      minutes: 15,
      visible: (ctx) => !!ctx.actor.isPlayer && !!primaryJusticeAreaAt(ctx.game, ctx.place.id),
      variants: (ctx) => {
        const areaId = primaryJusticeAreaAt(ctx.game, ctx.place.id);
        const cases = openCasesOf(ctx.game.world, areaId ?? undefined);
        const out = cases.flatMap((c) => [
          { key: `pay:${c.id}`, label: `Pay fine (${money(c.fine)}): ${c.summary}` },
          { key: `contest:${c.id}`, label: `Contest hearing: ${c.summary}` },
        ]);
        if (!out.length) return [{ key: 'inspect', label: 'Inspect empty docket' }];
        return out;
      },
      perform(ctx) {
        const key = ctx.variant?.key ?? 'inspect';
        if (key === 'inspect') {
          const areaId = primaryJusticeAreaAt(ctx.game, ctx.place.id);
          const theme = areaId ? courtThemeForArea(ctx.game, areaId) : null;
          ctx.game.narrate(`${theme?.courtName ?? 'Court'} docket is clear today.`, 'info');
          return;
        }
        const [op, ...rest] = key.split(':');
        const caseId = rest.join(':');
        if (op === 'pay') {
          const r = payCourtFine(ctx.game, caseId, ctx.actor.id);
          if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not pay fine.', 'warn');
        } else {
          const r = contestCourtCase(ctx.game, caseId, ctx.actor.id, 'advocate');
          if (!r.ok) ctx.game.narrate(r.reason ?? 'Could not contest case.', 'warn');
        }
      },
    });

    api.action({
      id: 'governments.bounty',
      label: 'Civic peacekeeping contract',
      category: 'Government',
      minutes: 30,
      visible: (ctx) => !!ctx.actor.isPlayer && openBountiesOf(ctx.game.world).length > 0,
      variants: (ctx) =>
        openBountiesOf(ctx.game.world).map((b) => ({
          key: `${b.status === 'claimed' ? 'complete' : 'claim'}:${b.id}`,
          label: `${b.status === 'claimed' ? 'Complete' : 'Claim'}: ${b.title} (${money(b.reward)})`,
        })),
      perform(ctx) {
        const [op, ...rest] = (ctx.variant?.key ?? '').split(':');
        const id = rest.join(':');
        if (op === 'complete') completeBountyContract(ctx.game, id, ctx.actor.id);
        else claimBountyContract(ctx.game, id, ctx.actor.id);
      },
    });

    // ---- what you see
    api.panel({
      id: 'governments.here',
      slot: SLOTS.me,
      order: 56,
      render(game, { viewer }) {
        const me = game.world.characters[viewer];
        const chain = areasAt(game, me?.homeId ?? me?.location ?? '');
        if (!chain.length) return null;
        const name = (id: Id) => (id === viewer ? 'you' : game.displayName(viewer, id));
        const blocks = chain.flatMap((a): PanelBlock[] => {
          const head = headOf(game, a);
          const f = governmentOf(game, a);
          const on = nextVote(game, a);
          const days = on === null ? 0 : on - today(game);
          const standing = standingFor(game, a);
          const own = lawsOf(game).filter((l) => (f ? !keptBy(game, a, l.id) : a.keeps?.includes(l.id)));
          const guards = patrolGuardsInArea(game.world, a.id);
          const guardLine = guards.length ? guards.map((g) => `${g.name} (${patrolMetaOf(g)?.role ?? 'Patrol'})`).join(', ') : 'None posted';
          const samplePlace = Object.values(game.world.places).find((p) => a.districts?.includes(p.district));
          const mktFactor = samplePlace ? marketPriceFactor(game, samplePlace.id) : 1;
          const mktText = marketPriceLabel(mktFactor) ?? 'Standard (100%)';
          const treaties = treatiesForArea(game.world, a.id);
          const treatyText = treaties.length ? treaties.map((t) => `${t.bName}: ${TREATY_LABEL[t.status]}`).join(', ') : 'None';
          return [
            { type: 'text', text: `${a.name} · ${a.level}`, strong: true },
            { type: 'text', text: a.silent ?? a.about },
            ...(a.silent
              ? []
              : [
                  {
                    type: 'rows' as const,
                    rows: [
                      {
                        label: 'Run by',
                        value: f ? `${f.name}${head ? `, led by ${name(head)}` : ''}` : runBy(game, a).replace(/^./, (c) => c.toUpperCase()),
                      },
                      ...(f ? [{ label: 'People here are', value: contentWord(contentIn(game, a)) }] : []),
                      ...(f && head === viewer
                        ? [{ label: 'In the purse', value: `${money(purseOf(game, f))}, less ${money(costsOf(game, a))} a week` }]
                        : []),
                      ...(on !== null && game.option<boolean>('governments.votes')
                        ? [{ label: 'Next vote', value: days <= 0 ? 'This evening' : days === 1 ? 'Tomorrow' : `In ${days} days` }]
                        : []),
                      ...(standing.length ? [{ label: 'Standing', value: standing.map((c) => name(c.who)).join(', ') }] : []),
                      { label: 'Patrols', value: guardLine },
                      { label: 'Market', value: mktText },
                      { label: 'Treaties', value: treatyText },
                      { label: 'Court', value: `${courtThemeForArea(game, a.id).courtName} (${openCasesOf(game.world, a.id).length} open)` },
                      {
                        label: 'Council motions',
                        value:
                          openMotionsOf(game.world, a.id)
                            .map((m) => m.label)
                            .join('; ') || 'None open',
                      },
                      { label: 'Smuggling risk', value: `${smugglingRiskOf(game.world, a.id)}%` },
                      {
                        label: 'Bounties',
                        value:
                          openBountiesOf(game.world, a.id)
                            .map((b) => `${b.title} (${money(b.reward)})`)
                            .join('; ') || 'None',
                      },
                      ...own.map((l) => ({ label: l.label, value: lawIn(game, a, l).label })),
                    ],
                  },
                ]),
          ];
        });
        return { title: 'Where you live', blocks };
      },
    });

    registerDialogueContextHook({
      id: 'governments',
      resolve({ game, speakerId, listenerId }) {
        if (!game.content.isLoaded('governments')) return null;
        const home = game.world.characters[speakerId]?.homeId;
        const a = home ? areasAt(game, home).find((x) => governmentOf(game, x)) : undefined;
        if (!a) return null;
        const head = headOf(game, a);
        const names = standingFor(game, a);
        const who = (id: Id) => (id === speakerId ? 'you' : id === listenerId ? 'the person you are talking to' : game.char(id).name);
        const odd = lawsOf(game).filter((l) => lawIn(game, a, l).id !== l.usual && !keptBy(game, a, l.id));
        const notes = [
          ...(head === speakerId || head === listenerId || names.length
            ? [`${a.name} is run by ${runBy(game, a)}${head ? `, led by ${who(head)}` : ''}. People there are ${contentWord(contentIn(game, a))}.`]
            : []),
          ...(names.length
            ? [`${a.name} votes soon. Standing: ${names.map((c) => `${who(c.who)}${c.promise ? ` (${promised(game, c)})` : ''}`).join('; ')}.`]
            : []),
          ...(odd.length && (names.length || head === speakerId)
            ? [`The law in ${a.name}: ${odd.map((l) => lawIn(game, a, l).says).join('; ')}.`]
            : []),
        ];
        return notes.length ? { sceneNotes: notes } : null;
      },
    });
  },
};
