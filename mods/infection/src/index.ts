// Infection: diseases that turn people into something else, what can be done in time, and a cure to work towards.
// Setting-free: a world says it has an outbreak with the world flag `outbreak`, and any world can have one switched on.
// Research is done at places tagged `lab`, or `clinic` where there is none; `safe-house` keeps the lost out.
import { SLOTS, type ActionCtx, type Game, type Id, type ItemDef, type ModDefinition, type Panel } from '@lifesim/engine';
import {
  bloodOf,
  boutOf,
  fallenOf,
  isDead,
  isLost,
  LIMB_NAMES,
  limbAt,
  limbsCanGo,
  setBlood,
  takeLimb,
  weaponOf,
  type BlowEffect,
  type FightEffect,
  type FightingStyle,
  type FoeKind,
  type Weapon,
} from '@lifesim/mod-combat';
import { registerActionCategory } from '@lifesim/mod-core-life';
import {
  BACK_WITHIN,
  bringBack,
  caseOf,
  casesOf,
  clean,
  clear,
  clearAll,
  expose,
  holdsFor,
  isIllWith,
  knownImmune,
  lostDown,
  lostOf,
  medicate,
  outbreak,
  stageOf,
  stepCases,
  test,
  type Case,
} from './cases';
import {
  closeness,
  CURE_PARTS,
  cureFound,
  cureMode,
  cureOf,
  isSet,
  learnFromBlood,
  likeliest,
  MEDICINE,
  nameOf,
  notesAt,
  partsOf,
  readNotes,
  setPart,
  stillPossible,
  tryMix,
  upToIt,
  worthLooking,
  type CurePart,
  type CureWork,
  type Mix,
} from './cure';
import {
  amongOthers,
  BITES,
  boardedUntil,
  boardUp,
  isSafe,
  lostAt,
  breatheIn,
  closeIn,
  CLUTCHING,
  lostFoe,
  lostName,
  makeNoise,
  TEETH,
  wander,
  type Noise,
} from './lost';
import { conditionOf, GRAVE_FEVER, STRAINS, strainOf, strains, type Strain } from './strains';

export * from './cases';
export * from './cure';
export * from './lost';
export * from './strains';

const CARE = ['medicine', 'sold:pharmacy', 'scavenge:medicine'];
export const INFECTION_ITEMS: readonly ItemDef[] = [
  {
    id: 'antiseptic',
    label: 'Antiseptic',
    price: 6,
    tags: CARE,
    description: 'Stings like anything. For the first hour after a bite, it is the best chance there is.',
  },
  {
    id: 'suppressant',
    label: 'Suppressant',
    price: 45,
    tags: CARE,
    description: 'Holds grave fever where it is for about a day. Each dose holds it for less.',
  },
  { id: 'antibiotics', label: 'Antibiotics', price: 18, tags: CARE, description: 'For ash cough. No use at all against a bite.' },
  {
    id: 'filter-mask',
    label: 'Filter mask',
    price: 14,
    tags: ['care', 'sold:pharmacy', 'scavenge:medicine'],
    description: 'Keeps ash cough out while you carry it with you.',
  },
  {
    id: 'surgeons-roll',
    label: 'Surgeon’s roll',
    price: 60,
    tags: ['care', 'sold:pharmacy', 'scavenge:medicine'],
    description: 'Everything needed for the worst decision there is, rolled up in clean canvas.',
  },
  { id: 'fever-sample', label: 'Sample', tags: ['sample'], description: 'Sealed, labelled, and not to be dropped.' },
  { id: 'cure-dose', label: 'Dose of the cure', tags: ['medicine'], description: 'It works before they turn, and for two weeks after.' },
];

const free = (ctx: ActionCtx) => !!ctx.actor.isPlayer && outbreak(ctx.game) && !boutOf(ctx.game.world) && !fallenOf(ctx.actor);
/** Places with the glass and the light for it. */
const bench = (ctx: ActionCtx) => {
  const { places } = ctx.game.world;
  return ctx.place.tags.includes('lab') || (ctx.place.tags.includes('clinic') && !Object.values(places).some((p) => p.tags.includes('lab')));
};
const list = (game: Game, who: Id): [Strain, Case][] =>
  Object.entries(casesOf(game, who)).flatMap(([id, c]) => {
    const s = strainOf(game, id);
    return s ? [[s, c] as [Strain, Case]] : [];
  });
/** You, and anyone here who can be seen to have it, or who has turned and is lying still. */
function patients(ctx: ActionCtx, ill: (s: Strain, c: Case) => boolean): { id: Id; strain: Strain }[] {
  const { game: g, actor, place } = ctx;
  return [actor, ...g.presentAt(place.id, actor.id)].flatMap((p) =>
    list(g, p.id)
      .filter(([s, c]) => (p.id === actor.id || isIllWith(c)) && ill(s, c))
      .map(([strain]) => ({ id: p.id, strain })),
  );
}
const called = (ctx: ActionCtx, id: Id) =>
  id === ctx.actor.id ? 'yourself' : isLost(ctx.game.char(id)) ? lostName(ctx.game, id) : ctx.game.displayName(ctx.actor.id, id);
const left = (minutes: number) =>
  minutes < 90 ? 'about an hour' : minutes < 48 * 60 ? `${Math.round(minutes / 60)} hours` : `${Math.round(minutes / 1440)} days`;
const has = (ctx: ActionCtx, item: Id) => ctx.game.has(ctx.actor.id, item) > 0;
const learn = (g: Game, who: Id, n: number) => g.addStats(who, { [MEDICINE]: n });
function thanks(g: Game, who: Id, id: Id, text: string): void {
  g.relate(id, who, { 'rel.trust': 25, 'rel.affection': 15 });
  g.remember(id, [who], text, { kind: 'life', salience: 9 });
}

export const infection: ModDefinition = {
  id: 'infection',
  name: 'Infection',
  version: '0.1.0',
  description:
    'Diseases that spread by bite, scratch and bad air, and what they make of people. Clean the wound, buy time, or find the cure. Only in worlds with an outbreak, unless you switch one on.',
  requires: { 'core-life': '^0.3.2', combat: '^0.2.1' },
  tags: ['health', 'horror'],
  setup(api) {
    api.worldOption({
      id: 'infection.outbreak',
      anytime: true,
      label: 'Outbreak',
      type: 'select',
      default: 'world',
      options: [
        { value: 'world', label: 'Only in worlds that have one' },
        { value: 'on', label: 'Here too' },
        { value: 'off', label: 'None' },
      ],
      description: 'A disease that turns people. Switched off, everyone who had it is well again.',
    });
    api.worldOption({
      id: 'infection.pace',
      anytime: true,
      label: 'How fast it works',
      type: 'select',
      default: 'usual',
      options: [
        { value: 'slow', label: 'Slowly: about six days' },
        { value: 'usual', label: 'About two days' },
        { value: 'fast', label: 'Fast: most of a day' },
      ],
      description: 'How long there is between a bite and the end, if nothing is done. It counts for whatever begins after you change it.',
    });
    api.worldOption({
      id: 'infection.turning',
      anytime: true,
      label: 'Who can turn',
      type: 'select',
      default: 'anyone',
      options: [
        { value: 'anyone', label: 'Anyone, you too' },
        { value: 'others', label: 'Others, not you' },
        { value: 'nobody', label: 'Nobody: the fever breaks' },
      ],
      description: 'What waits at the end of grave fever. If you turn, your life ends there.',
    });
    api.worldOption({
      id: 'infection.spread',
      anytime: true,
      label: 'How many it reaches',
      type: 'select',
      default: 'some',
      options: [
        { value: 'few', label: 'Few' },
        { value: 'some', label: 'Some' },
        { value: 'many', label: 'Many' },
      ],
      description: 'How often people are caught when the lost are about.',
    });

    api.worldOption({
      id: 'infection.blood',
      anytime: true,
      label: 'Your blood',
      type: 'select',
      default: 'usual',
      options: [
        { value: 'usual', label: 'Like anyone’s' },
        { value: 'resistant', label: 'Resistant: it takes hold half as often, and slower' },
        { value: 'immune', label: 'Immune: it can’t have you' },
        { value: 'unknown', label: 'Nobody knows yet' },
      ],
      description: 'What a bite means for you. If you turn out to be immune, your blood is worth something to a cure.',
    });
    api.worldOption({
      id: 'infection.cure',
      anytime: true,
      label: 'The cure',
      type: 'select',
      default: 'work',
      options: [
        { value: 'work', label: 'Can be worked out, or pieced together' },
        { value: 'notes', label: 'Only from the notes others left' },
        { value: 'none', label: 'There isn’t one' },
      ],
      description: 'Working it out takes samples, a bench and a good head. Notes are hidden about the world.',
    });
    const parts = api.defineRegistry<CurePart>('cure-parts');
    for (const p of CURE_PARTS) parts.add(p);

    const known = api.defineRegistry<Strain>('strains');
    for (const s of STRAINS) known.add(s);
    api.registry<Weapon>('weapons').add(TEETH);
    api.registry<FightingStyle>('fighting-styles').add(CLUTCHING);
    api.registry<FoeKind>('foe-kinds').add({ id: 'lost', of: lostFoe });
    api.registry<BlowEffect>('blow-effects').add(BITES);
    api.registry<FightEffect>('fight-effects').add({
      id: 'infection',
      of(game, who) {
        // They don’t tire, and they don’t hurry.
        if (isLost(game.world.characters[who])) return { breath: 1.6, legs: 0.6 };
        const all = list(game, who).flatMap(([s, c]) => stageOf(s, c).fight ?? []);
        if (!all.length) return null;
        const share = (k: 'power' | 'skill' | 'legs' | 'breath') => all.reduce((n, f) => n * (f[k] ?? 1), 1);
        return { power: share('power'), skill: share('skill'), legs: share('legs'), breath: share('breath') };
      },
    });
    for (const s of STRAINS)
      for (const st of s.stages.slice(1))
        api.condition({
          id: conditionOf(s.id, st.id),
          label: `${s.label}: ${st.label.toLowerCase()}`,
          description: st.feels,
          tone: 'bad',
          mood: st.mood ?? 0,
        });
    for (const i of INFECTION_ITEMS) if (!api.content.items.has(i.id)) api.item(i);
    registerActionCategory(api, { id: 'Infection', group: 'living', order: 122, description: 'Bites, medicine and the way to a cure' });
    api.stat({ id: MEDICINE, label: 'Medicine', kind: 'skill', skill: { category: 'Mental' }, min: 0, max: 100, initial: 0, format: 'level' });

    api.event<{ who: Id; strain: Id; case: Case | null }>({
      id: 'infection.case',
      noise: true,
      reduce(world, d) {
        const c = world.characters[d.who];
        if (!c) return;
        const { [d.strain]: _was, ...rest } = (c.flags.strains as unknown as Record<Id, Case> | undefined) ?? {};
        const next = d.case ? { ...rest, [d.strain]: structuredClone(d.case) } : rest;
        if (Object.keys(next).length) c.flags.strains = next as never;
        else delete c.flags.strains;
      },
    });
    api.event<Noise>({
      id: 'infection.noise',
      noise: true,
      reduce(world, d) {
        world.flags.lostHeard = { place: d.place, until: d.until } as never;
      },
    });
    api.event<{ place: Id; until: number }>({
      id: 'infection.boards',
      noise: true,
      reduce(world, d) {
        world.flags.boarded = { ...(world.flags.boarded as object | undefined), [d.place]: d.until } as never;
      },
    });
    api.event<{ work: CureWork }>({
      id: 'infection.cure',
      reduce(world, d) {
        world.flags.cureWork = { ...d.work } as never;
      },
    });

    // A shot can be heard streets away.
    api.on('combat.loose', (ev, game) => {
      const b = boutOf(game.world);
      const { by } = ev.data as { by: 'you' | 'them' };
      if (b?.real && outbreak(game) && weaponOf(game, b[by].weapon)?.shoots?.loud) makeNoise(game, b.place);
    });

    // So can drawers being tipped out on the floor.
    api.on('scavenging.search', (ev, game) => {
      const { place, how } = ev.data as { place: Id; how: string };
      if (outbreak(game) && how === 'quick' && game.rng.next() < 0.55) makeNoise(game, place, 60);
    });

    api.system({
      id: 'infection.course',
      every: 60,
      run(game) {
        const people = game.people();
        if (!outbreak(game)) {
          if (people.some((c) => c.flags.strains || c.flags.lost)) clearAll(game);
          return;
        }
        for (const c of people) if (c.flags.strains) game.as(c.id, () => stepCases(game, c.id));
        breatheIn(game);
        if (game.world.time % 1440 === 0) daily(game);
      },
    });
    api.system({
      id: 'infection.lost',
      every: 30,
      run(game) {
        if (!outbreak(game)) return;
        wander(game);
        amongOthers(game);
      },
    });
    api.system({
      id: 'infection.near',
      each: 'player',
      every: 15,
      run(game) {
        if (outbreak(game)) closeIn(game);
      },
    });

    // ---- What you can do

    /** Indoors, open to anybody, and not shut yet. */
    const boardable = (ctx: ActionCtx) => ctx.place.public && !ctx.place.tags.includes('outdoors') && ctx.place.viewpoint !== 'exterior';
    const material = (ctx: ActionCtx, tag: string) =>
      Object.keys(ctx.actor.inventory)
        .filter((id) => ctx.actor.inventory[id]! > 0 && ctx.game.content.items.get(id)?.tags.includes(`material:${tag}`))
        .sort((a, b) => (ctx.game.content.items.get(a)!.price ?? 0) - (ctx.game.content.items.get(b)!.price ?? 0));
    const spend = (ctx: ActionCtx, tag: string, n: number) => {
      for (const id of material(ctx, tag)) {
        const k = Math.min(n, ctx.game.has(ctx.actor.id, id));
        if (k > 0) ctx.game.give(ctx.actor.id, id, -k);
        n -= k;
      }
    };
    const enough = (ctx: ActionCtx, tag: string, n: number) => material(ctx, tag).reduce((k, id) => k + ctx.game.has(ctx.actor.id, id), 0) >= n;
    api.action({
      id: 'infection.board',
      label: 'Board the place up',
      category: 'Infection',
      description: 'Three planks and some nails. Nothing gets in for about five days, or less if they hear you.',
      visible: (ctx) => free(ctx) && boardable(ctx) && !ctx.place.tags.includes('safe-house'),
      available(ctx) {
        const until = boardedUntil(ctx.game, ctx.place.id);
        if (until && until - ctx.game.world.time > 3 * 1440) return 'The boards are still sound.';
        if (lostAt(ctx.game, ctx.place.id).length) return 'Not with one of them in here with you.';
        if (!enough(ctx, 'wood', 3)) return 'You need three planks.';
        return enough(ctx, 'fastening', 1) || 'You need nails.';
      },
      minutes: 75,
      perform(ctx) {
        spend(ctx, 'wood', 3);
        spend(ctx, 'fastening', 1);
        boardUp(ctx.game, ctx.place.id);
        ctx.game.addStats(ctx.actor.id, { 'need.energy': -8 });
        ctx.game.narrate('You put the last nail in, and lean on it, and it leans back. For now this is somewhere you can shut your eyes.', 'good');
      },
    });

    const cleanable = (ctx: ActionCtx) => list(ctx.game, ctx.actor.id).filter(([, c]) => c.stage === 0 && c.how !== 'air');
    api.action({
      id: 'infection.clean',
      label: 'Clean the bite',
      category: 'Infection',
      primary: true,
      description: 'The sooner the better. You will not know whether it was enough until later.',
      visible: (ctx) => free(ctx) && cleanable(ctx).some(([, c]) => !c.cleaned),
      available: (ctx) => has(ctx, 'antiseptic') || 'You need antiseptic.',
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        g.give(actor.id, 'antiseptic', -1);
        for (const [s] of cleanable(ctx)) clean(g, actor.id, s.id);
        learn(g, actor.id, 1);
        g.narrate('You pour it straight in and hold on to the edge of the sink until the room comes back. Now you wait.', 'info');
      },
    });
    const taken = (ctx: ActionCtx) => {
      const [, c] = cleanable(ctx).find(([s]) => s.ends === 'turns') ?? [];
      // Only where there is something to take off above it.
      return c?.zone && ['forearms', 'calves'].includes(c.zone) ? limbAt(ctx.game, ctx.actor.id, c.zone, 0) : null;
    };
    api.action({
      id: 'infection.sever',
      label: (ctx) => `Take off your ${LIMB_NAMES[taken(ctx) ?? 'leftForearm']}`,
      category: 'Infection',
      description: 'Before the fever starts, this always works. It is for good.',
      visible: (ctx) => free(ctx) && limbsCanGo(ctx.game) && !!taken(ctx),
      available(ctx) {
        if (!has(ctx, 'surgeons-roll')) return 'You need a surgeon’s roll.';
        if (!has(ctx, 'bandage')) return 'You need a bandage.';
        return bloodOf(ctx.game, ctx.actor.id) >= 75 || 'You have lost too much blood to live through it.';
      },
      minutes: 45,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const limb = taken(ctx)!;
        for (const [s] of cleanable(ctx)) if (s.ends === 'turns') clear(g, actor.id, s.id);
        g.give(actor.id, 'surgeons-roll', -1);
        g.give(actor.id, 'bandage', -1);
        takeLimb(g, actor.id, limb);
        setBlood(g, actor.id, Math.max(48, bloodOf(g, actor.id) - 28));
        g.addStats(actor.id, { 'need.energy': -45 });
        g.narrate(
          `You do it before you can think. Afterwards there is a long white quiet, and then a bandage, and then only the rest of your life, without your ${LIMB_NAMES[limb]}.`,
          'bad',
        );
        g.remember(actor.id, [], `Took off my own ${LIMB_NAMES[limb]} after a bite, and lived.`, { kind: 'life', salience: 10 });
      },
    });
    api.action({
      id: 'infection.medicine',
      label: 'Give medicine',
      category: 'Infection',
      primary: true,
      visible: (ctx) => free(ctx) && patients(ctx, () => true).length > 0,
      variants: (ctx) =>
        patients(ctx, () => true).map(({ id, strain }) => {
          const c = caseOf(ctx.game, id, strain.id)!;
          const it = ctx.game.content.items.get(strain.medicine.item)?.label ?? 'Medicine';
          return {
            key: `${id}|${strain.id}`,
            label: `${it} for ${called(ctx, id)}`,
            description:
              strain.medicine.does === 'holds'
                ? `Holds it off for about ${holdsFor(c)} hours. Each dose is worth less.`
                : 'Halves what is left of it.',
          };
        }),
      available(ctx) {
        const [, strain] = ctx.variant!.key.split('|');
        const { item } = strainOf(ctx.game, strain!)!.medicine;
        return has(ctx, item) || `You need ${ctx.game.content.items.require(item).label.toLowerCase()}.`;
      },
      minutes: 5,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const [id, sid] = ctx.variant!.key.split('|') as [Id, Id];
        const s = strainOf(g, sid)!;
        g.give(actor.id, s.medicine.item, -1);
        const hours = medicate(g, id, sid);
        learn(g, actor.id, 1);
        const text = s.medicine.does === 'holds' ? `That is about ${hours} hours it can’t have.` : 'It should be over in half the time.';
        g.narrate(text, 'good');
        if (id !== actor.id) thanks(g, actor.id, id, `${actor.name} gave me medicine when I was ill.`);
      },
    });
    api.action({
      id: 'infection.test',
      label: 'Have it tested',
      category: 'Infection',
      description: 'A drop of blood and half an hour, and you will know.',
      visible: (ctx) => free(ctx) && bench(ctx) && list(ctx.game, ctx.actor.id).some(([, c]) => c.stage === 0 && !c.known),
      minutes: 30,
      perform(ctx) {
        for (const { strain, takes } of test(ctx.game, ctx.actor.id))
          ctx.game.narrate(
            takes ? `${strain.label}. There is no doubt about it.` : `No ${strain.label.toLowerCase()}. You are clear.`,
            takes ? 'bad' : 'good',
          );
      },
    });
    api.action({
      id: 'infection.sample',
      label: 'Take a sample',
      category: 'Infection',
      primary: true,
      description: 'From someone who has turned, while they lie still. Work on a cure needs these.',
      visible: (ctx) => free(ctx) && lostDown(ctx.game, ctx.place.id).some((c) => !lostOf(c)!.sampled),
      minutes: 10,
      perform(ctx) {
        const { game: g, actor, place } = ctx;
        const it = lostDown(g, place.id).find((c) => !lostOf(c)!.sampled)!;
        g.setFlag(it.id, 'lost', { ...lostOf(it)!, sampled: true } as never);
        g.give(actor.id, 'fever-sample', 1);
        learn(g, actor.id, 0.5);
        g.narrate(`You take what you need from ${called(ctx, it.id)}, quickly, and apologise, in case any of them is listening.`, 'info');
      },
    });
    const working = (ctx: ActionCtx) => free(ctx) && bench(ctx) && cureMode(ctx.game) !== 'none' && !cureFound(ctx.game);
    const canTry = (ctx: ActionCtx): string | true => {
      const { game: g, actor } = ctx;
      if (cureMode(g) === 'notes' && stillPossible(g).length > 1) return 'Nobody could guess this. You need the rest of the notes.';
      if (!upToIt(g, actor.id)) return 'You don’t know enough medicine. Read up on it, or work beside somebody who does.';
      if (!has(ctx, 'fever-sample')) return 'You need a sample from someone who has turned.';
      return g.stat(actor.id, 'need.energy') >= 20 || 'You are too tired to see straight.';
    };
    const session = (ctx: ActionCtx, mix: Mix) => {
      const { game: g, actor } = ctx;
      g.give(actor.id, 'fever-sample', -1);
      const text = tryMix(g, actor.id, mix);
      g.addStats(actor.id, { [MEDICINE]: 2, 'need.energy': -12, 'need.fun': -4 });
      g.narrate(text, cureFound(g) ? 'good' : 'info');
      if (cureFound(g)) g.setFlag(actor.id, 'atBench', null);
    };
    const atBench = (g: Game, who: Id) => g.char(who).flags.atBench === g.char(who).location;
    api.action({
      id: 'infection.bench',
      label: 'Work on a cure',
      category: 'Infection',
      primary: true,
      description: 'Set out a mixture, and see what it does to a sample.',
      visible: (ctx) => working(ctx) && !atBench(ctx.game, ctx.actor.id),
      minutes: 0,
      perform: (ctx) => ctx.game.setFlag(ctx.actor.id, 'atBench', ctx.place.id),
    });
    api.action({
      id: 'infection.mix',
      label: 'Set out a part of the mixture',
      category: 'Infection',
      listed: false,
      visible: (ctx) => working(ctx) && atBench(ctx.game, ctx.actor.id),
      variants: (ctx) =>
        partsOf(ctx.game).flatMap((p) => p.choices.map((c) => ({ key: `${p.id}|${c.id}`, label: `${p.label}: ${c.label.toLowerCase()}` }))),
      available(ctx) {
        const [part, choice] = ctx.variant!.key.split('|') as [Id, Id];
        const { known, wrong } = cureOf(ctx.game);
        return !(known[part] ? known[part] !== choice : wrong[part]?.includes(choice)) || 'You know it isn’t this.';
      },
      minutes: 0,
      perform(ctx) {
        const [part, choice] = ctx.variant!.key.split('|') as [Id, Id];
        setPart(ctx.game, part, choice);
      },
    });
    api.action({
      id: 'infection.try',
      label: 'Try this mixture',
      category: 'Infection',
      listed: false,
      description: 'Three hours. Uses up a sample.',
      visible: (ctx) => working(ctx) && atBench(ctx.game, ctx.actor.id),
      available: (ctx) => (isSet(ctx.game) ? canTry(ctx) : 'Choose every part of it first.'),
      minutes: 180,
      perform: (ctx) => session(ctx, cureOf(ctx.game).mix),
    });
    api.action({
      id: 'infection.research',
      label: 'Let them work it out',
      category: 'Infection',
      listed: false,
      description: 'Your character chooses what to try. The better they are at medicine, the better they choose.',
      visible: (ctx) => working(ctx) && atBench(ctx.game, ctx.actor.id),
      available: canTry,
      minutes: 180,
      perform: (ctx) => session(ctx, likeliest(ctx.game, ctx.actor.id)),
    });
    api.action({
      id: 'infection.leave-bench',
      label: 'Leave the bench',
      category: 'Infection',
      listed: false,
      visible: (ctx) => !!ctx.actor.flags.atBench,
      minutes: 0,
      perform: (ctx) => ctx.game.setFlag(ctx.actor.id, 'atBench', null),
    });
    api.action({
      id: 'infection.notes',
      label: 'Look for somebody’s notes',
      category: 'Infection',
      description: 'Others worked on this before you. Some of them wrote things down.',
      visible: (ctx) => free(ctx) && cureMode(ctx.game) !== 'none' && !cureFound(ctx.game) && worthLooking(ctx.game, ctx.place.id),
      minutes: 60,
      perform(ctx) {
        const found = notesAt(ctx.game, ctx.place.id).length > 0;
        ctx.game.narrate(readNotes(ctx.game, ctx.place.id), found ? 'good' : 'info');
        learn(ctx.game, ctx.actor.id, 1);
      },
    });
    api.action({
      id: 'infection.study',
      label: 'Read up on medicine',
      category: 'Infection',
      visible: (ctx) => free(ctx) && ctx.place.tags.some((t) => t === 'library' || t === 'clinic' || t === 'lab'),
      available: (ctx) => ctx.game.stat(ctx.actor.id, MEDICINE) < 30 || 'You know what the books know. The rest is practice.',
      minutes: 90,
      perform(ctx) {
        learn(ctx.game, ctx.actor.id, 2.5);
        ctx.game.addStats(ctx.actor.id, { 'need.fun': -3 });
        ctx.game.narrate('Long words for simple things, and one or two simple words for terrible ones. Some of it stays with you.', 'info');
      },
    });
    api.action({
      id: 'infection.blood',
      label: 'Draw some of your own blood',
      category: 'Infection',
      description: 'It has met the fever and won. It works as a sample, and there is something to be learned from it.',
      visible: (ctx) => free(ctx) && bench(ctx) && knownImmune(ctx.game, ctx.actor.id) && cureMode(ctx.game) !== 'none',
      available(ctx) {
        const last = Number(ctx.actor.flags.gaveBlood ?? -Infinity);
        if (ctx.game.world.time - last < 2 * 1440) return 'Not again so soon.';
        return bloodOf(ctx.game, ctx.actor.id) >= 80 || 'You have none to spare.';
      },
      minutes: 20,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const first = actor.flags.gaveBlood === undefined;
        g.setFlag(actor.id, 'gaveBlood', g.world.time);
        setBlood(g, actor.id, bloodOf(g, actor.id) - 6);
        g.give(actor.id, 'fever-sample', 1);
        const hint = first && !cureFound(g) ? learnFromBlood(g) : null;
        g.narrate(hint ? `You hold the tube up to the light. ${hint}` : 'One more tube, labelled in your own hand.', 'good');
      },
    });
    api.action({
      id: 'infection.make',
      label: 'Make a dose of the cure',
      category: 'Infection',
      primary: true,
      description: 'Takes a sample and a suppressant.',
      visible: (ctx) => free(ctx) && bench(ctx) && cureFound(ctx.game),
      available: (ctx) => (has(ctx, 'fever-sample') ? has(ctx, 'suppressant') || 'You need suppressant.' : 'You need a sample.'),
      minutes: 90,
      perform(ctx) {
        const { game: g, actor } = ctx;
        g.give(actor.id, 'fever-sample', -1);
        g.give(actor.id, 'suppressant', -1);
        g.give(actor.id, 'cure-dose', 1);
        learn(g, actor.id, 1);
        g.narrate('One small dose, clear as water. You hold it up to the light longer than you need to.', 'good');
      },
    });
    api.action({
      id: 'infection.cure',
      label: 'Give the cure',
      category: 'Infection',
      primary: true,
      visible: (ctx) => free(ctx) && has(ctx, 'cure-dose') && curable(ctx).length > 0,
      variants: (ctx) => curable(ctx).map((id) => ({ key: id, label: `The cure for ${called(ctx, id)}` })),
      available(ctx) {
        const l = lostOf(ctx.game.world.characters[ctx.variant!.key]);
        return !l || ctx.game.world.time - l.at <= BACK_WITHIN || 'It has been too long. There is nobody left to bring back.';
      },
      minutes: 10,
      perform(ctx) {
        const { game: g, actor } = ctx;
        const id = ctx.variant!.key;
        g.give(actor.id, 'cure-dose', -1);
        learn(g, actor.id, 2);
        if (lostOf(g.char(id))) {
          bringBack(g, id);
          g.narrate(
            `The grey goes out of ${called(ctx, id)}’s face so slowly that you think you are imagining it. Then the breathing changes. Asleep. Only asleep.`,
            'good',
          );
          thanks(g, actor.id, id, `${actor.name} brought me back, when I was gone.`);
          return;
        }
        for (const [s] of list(g, id)) if (s.ends === 'turns') clear(g, id, s.id, 365);
        g.narrate(
          id === actor.id
            ? 'It burns all the way in. By evening the shivering has stopped, and it does not come back.'
            : `By evening ${called(ctx, id)} is sitting up and complaining about the soup.`,
          'good',
        );
        if (id !== actor.id) thanks(g, actor.id, id, `${actor.name} gave me the cure.`);
      },
    });

    api.panel({
      id: 'infection.at-bench',
      slot: SLOTS.dialog,
      open: (game, { viewer }) => atBench(game, viewer) && outbreak(game) && !cureFound(game) && cureMode(game) !== 'none',
      render(game, { viewer }) {
        if (!atBench(game, viewer) || !outbreak(game) || cureFound(game) || cureMode(game) === 'none') return null;
        const w = cureOf(game);
        const options = ['infection.mix', 'infection.try', 'infection.research', 'infection.leave-bench'].flatMap((action) =>
          game.options(viewer, { action }),
        );
        const button = (o: (typeof options)[number], label = o.label) => ({
          label,
          key: o.key,
          enabled: o.enabled,
          ...(o.reason ? { reason: o.reason } : {}),
          ...(o.minutes ? { minutes: o.minutes } : {}),
        });
        const samples = game.has(viewer, 'fever-sample');
        const said = (part: Id) => (w.mix[part] ? nameOf(game, part, w.mix[part]!) : 'nothing yet');
        const blocks: Panel['blocks'] = [
          {
            type: 'text',
            text: `One right choice for each part. ${samples ? `You have ${samples} ${samples === 1 ? 'sample' : 'samples'}, and each try uses one.` : 'You have no samples left.'}`,
          },
          {
            type: 'topics',
            label: 'The mixture',
            topics: partsOf(game).map((p) => ({
              label: `${p.label}: ${said(p.id)}${w.known[p.id] ? ' (certain)' : ''}`,
              actions: options.filter((o) => o.variant?.startsWith(`${p.id}|`)).map((o) => button(o, nameOf(game, p.id, o.variant!.split('|')[1]!))),
            })),
          },
          { type: 'actions', actions: options.filter((o) => !o.variant).map((o) => button(o)) },
        ];
        if (w.trials.length)
          blocks.push({
            type: 'rows',
            rows: w.trials
              .slice(-8)
              .reverse()
              .map((t) => ({
                label: partsOf(game)
                  .map((p) => nameOf(game, p.id, t.mix[p.id]!))
                  .join(', '),
                value: `${t.right} of ${partsOf(game).length} right`,
                ...(t.right ? { tone: 'good' as const } : {}),
              })),
          });
        return { title: 'The bench', blocks };
      },
    });
    api.panel({
      id: 'infection.you',
      slot: SLOTS.me,
      order: 42,
      render(game, ctx) {
        if (!outbreak(game)) return null;
        const t = game.world.time;
        const items = list(game, ctx.viewer).map(([s, c]) => {
          const st = stageOf(s, c);
          if (c.stage === 0 && !c.known)
            return { text: c.how === 'air' ? st.label : `A ${c.how}`, note: `${c.cleaned ? 'cleaned, ' : ''}you will know in ${left(c.until - t)}` };
          if (c.stage === 0 && !c.takes) return { text: `A ${c.how}`, note: 'tested: clear' };
          return { text: `${s.label}: ${st.label.toLowerCase()}`, note: `${left(c.until - t)} until ${endOf(s, c)}` };
        });
        if (knownImmune(game, ctx.viewer)) items.push({ text: 'Your blood', note: 'it can’t have you' });
        const { trials, known } = cureOf(game);
        if (cureFound(game)) items.push({ text: 'The cure', note: 'found' });
        else if (cureMode(game) !== 'none' && (trials.length || Object.keys(known).length))
          items.push({ text: 'Work on a cure', note: `${closeness(game)}% of the guessing is over` });
        const here = game.char(ctx.viewer).location;
        const boards = boardedUntil(game, here);
        if (boards) items.push({ text: 'The boards here', note: `will hold ${left(boards - t)}` });
        else if (isSafe(game, here)) items.push({ text: 'This place', note: 'kept shut against them' });
        if (!items.length) return null;
        const blocks: Panel['blocks'] = [{ type: 'list', items }];
        return { title: 'Infection', blocks };
      },
    });
  },
};

const endOf = (s: Strain, c: Case) => (c.stage < s.stages.length - 1 ? 'it gets worse' : s.ends === 'turns' ? 'the end' : 'it passes');
const curable = (ctx: ActionCtx): Id[] => [
  ...new Set([...patients(ctx, (s) => s.ends === 'turns').map((p) => p.id), ...lostDown(ctx.game, ctx.place.id).map((c) => c.id)]),
];

/** Once a day: the first of them, where an outbreak was switched on, and the cure finding its way round once there is one. */
function daily(game: Game): void {
  const people = Object.values(game.world.characters).filter((c) => !c.isPlayer && c.age >= 18 && !isDead(c));
  if (!game.world.flags.outbreak && !cureFound(game) && !people.some((c) => isLost(c) || casesOf(game, c.id)[GRAVE_FEVER])) {
    const first = people.filter((c) => c.homeId && !game.rel(game.player.id, c.id).flags.partner);
    const who = first[Math.floor(game.rng.next() * first.length)];
    if (who) expose(game, who.id, GRAVE_FEVER, 'bite', { takes: true, zone: 'forearms' });
  }
  if (!cureFound(game)) return;
  for (const c of people)
    for (const s of strains(game))
      if (s.ends === 'turns' && isIllWith(caseOf(game, c.id, s.id)) && game.rng.next() < 0.35) clear(game, c.id, s.id, 365);
}
