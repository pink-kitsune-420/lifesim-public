// Modular Core Attributes, Dynamic Character States (Moodlets), Lifestyle Habits, and Trait Actions.

import { weatherOver } from './grounds';
import { minuteOfDay, type ConditionDef, type Game, type GarmentDef, type Id, type ModApi, type TraitDef, owns } from '@lifesim/engine';
import { worldPositionOf } from './street';
import { dryOff, isWet } from './wet';
import { NEEDS, ownedEquipment, say, type ImpressionDef } from './index';

export const ATTRIBUTES = {
  mind: 'attribute.intelligence',
  vitality: 'attribute.vitality',
  presence: 'attribute.presence',
  creativity: 'attribute.creativity',
  composure: 'attribute.composure',
} as const;

export function attributeWord(value: number): string {
  if (value >= 82) return 'Exceptional';
  if (value >= 66) return 'Sharp';
  if (value >= 46) return 'Steady';
  if (value >= 28) return 'Developing';
  return 'Untested';
}

/** True when worn wardrobe garments or owned equipment shield `who` from rain or cold. */
export function hasWeatherProtection(game: Game, who: Id, kind: 'rain' | 'cold'): boolean {
  for (const eq of ownedEquipment(game, who)) {
    if (eq.effects?.weatherProtection?.includes(kind)) return true;
  }
  const garments = game.content.customRegistry<GarmentDef>('garments');
  if (garments) {
    const c = game.world.characters[who];
    const kept = (game.world.flags['style.garments'] as { pieces?: { item: Id; at: Id; wear?: number }[] } | undefined)?.pieces;
    for (const gid of Object.values((c?.flags.worn as Record<string, string> | undefined) ?? {})) {
      if (!garments.get(gid)?.weatherProtection?.includes(kind)) continue;
      // Something falling apart keeps nothing out.
      if ((kept?.find((p) => p.item === gid && p.at === who)?.wear ?? 0) < 100) return true;
    }
  }
  return false;
}

/** Increment a named habit counter on `who` and grant `habitId` once `threshold` is reached. */
export function recordHabitStep(game: Game, who: Id, key: string, habitId: string, threshold: number, notice: string): void {
  const c = game.world.characters[who];
  if (!c?.isPlayer) return;
  if (c.traits.includes(habitId)) return;
  const counters = { ...((c.flags.habitCounters as Record<string, number> | undefined) ?? {}) };
  const next = (counters[key] ?? 0) + 1;
  counters[key] = next;
  game.setFlag(who, 'habitCounters', counters);
  if (next >= threshold && game.content.traits.has(habitId)) {
    game.addTrait(who, habitId);
    game.narrate(notice, 'good');
  }
}

export const CORE_CONDITIONS: ConditionDef[] = [
  {
    id: 'well-rested',
    label: 'Well rested',
    description: 'A full night of sleep.',
    tone: 'good',
    category: 'physical',
    mood: 8,
    gains: { 'attribute.intelligence': 1.15, 'attribute.composure': 1.15 },
    drains: { 'need.energy': 0.92 },
    impressions: { general: 0.02, interview: 0.03 },
    remedyHint: 'Sustained by getting a full night of sleep.',
  },
  {
    id: 'caffeinated',
    label: 'Caffeinated',
    description: 'Tiredness creeps up more slowly.',
    tone: 'good',
    category: 'physical',
    mood: 3,
    drains: { 'need.energy': 0.5 },
    gains: { 'skill.computing': 1.1, 'skill.service': 1.1 },
    remedyHint: 'Wears off naturally over a couple of hours.',
  },
  {
    id: 'tipsy',
    label: 'Tipsy',
    description: 'Warm, loose and a little louder than usual.',
    tone: 'neutral',
    category: 'social',
    mood: 6,
    impressions: { social: 0.04, interview: -0.08 },
    drains: { 'need.energy': 1.1 },
    remedyHint: 'Eat something, drink water, or sleep it off.',
    remedyTags: ['need.food', 'need.energy'],
  },
  {
    id: 'full',
    label: 'Satisfied',
    description: 'A proper meal.',
    tone: 'good',
    category: 'physical',
    mood: 4,
    gains: { 'attribute.vitality': 1.1 },
    remedyHint: 'From eating a proper meal.',
  },
  {
    id: 'endorphins',
    label: 'Endorphins',
    description: 'That post-workout glow.',
    tone: 'good',
    category: 'physical',
    mood: 7,
    gains: { 'skill.fitness': 1.15, 'attribute.vitality': 1.15 },
    drains: { 'need.fun': 0.85 },
    impressions: { social: 0.03 },
    remedyHint: 'Earned from exercise and physical activity.',
  },
  {
    id: 'inspired',
    label: 'Inspired',
    description: 'Ideas are clicking together easily right now.',
    tone: 'good',
    category: 'mood',
    mood: 6,
    gains: { 'attribute.creativity': 1.25, 'skill.cooking': 1.15, 'skill.computing': 1.1 },
    drains: { 'need.fun': 0.85 },
    impressions: { social: 0.04, date: 0.04 },
    remedyHint: 'Great window for creative hobbies, cooking, writing, or freelance work.',
  },
  {
    id: 'in-the-zone',
    label: 'In the zone',
    description: 'Deep, steady focus without distractions.',
    tone: 'good',
    category: 'mood',
    mood: 5,
    gains: { 'skill.computing': 1.2, 'skill.service': 1.15, 'attribute.intelligence': 1.2 },
    impressions: { interview: 0.05 },
    remedyHint: 'Ideal for studying, shifts, interviews, or freelance work.',
  },
  {
    id: 'energized',
    label: 'Energized',
    description: 'Light on your feet with spare stamina to burn.',
    tone: 'good',
    category: 'physical',
    mood: 5,
    drains: { 'need.energy': 0.85 },
    gains: { 'skill.fitness': 1.15, 'attribute.vitality': 1.15 },
    impressions: { general: 0.03 },
    remedyHint: 'Keep moving or tackle demanding errands while it lasts.',
  },
  {
    id: 'cozy',
    label: 'Cozy',
    description: 'Warm, sheltered, and unhurried.',
    tone: 'good',
    category: 'mood',
    mood: 5,
    drains: { 'need.fun': 0.88 },
    gains: { 'attribute.composure': 1.15 },
    remedyHint: 'From relaxing in a comfortable home or warm café out of bad weather.',
  },
  {
    id: 'stressed',
    label: 'Stressed',
    description: 'Too many things pulling at once. Hard to unwind.',
    tone: 'bad',
    category: 'mood',
    mood: -8,
    drains: { 'need.fun': 1.2, 'need.energy': 1.12 },
    impressions: { social: -0.04, date: -0.04 },
    remedyHint: 'Take a quiet breather, rest at home, eat, or step into a park.',
    remedyTags: ['breathe', 'need.energy', 'need.fun'],
  },
  {
    id: 'social-battery-low',
    label: 'Social battery low',
    description: 'Crowds and small talk feel heavier than usual right now.',
    tone: 'bad',
    category: 'social',
    mood: -4,
    drains: { 'need.energy': 1.15 },
    impressions: { social: -0.06, date: -0.04 },
    remedyHint: 'Take a quiet breather or spend a little solo time at home or a park.',
    remedyTags: ['breathe', 'need.energy'],
  },
  {
    id: 'rain-soaked',
    label: 'Rain-soaked',
    description: 'Damp sleeves, cold shoes, and water in your collar.',
    tone: 'bad',
    category: 'weather',
    mood: -6,
    drains: { 'need.fun': 1.12 },
    impressions: { general: -0.04, interview: -0.05, date: -0.04 },
    remedyHint: 'Dry off indoors, shower at home, or wear a waterproof coat / carry an umbrella.',
    remedyTags: ['dry-off', 'need.hygiene'],
  },
];

export const LIFESTYLE_HABITS: TraitDef[] = [
  {
    id: 'habit.night-owl',
    label: 'Night Owl',
    kind: 'habit',
    description: 'Most alert once the streets quiet down after dark.',
    gains: { 'attribute.creativity': 1.15, 'attribute.intelligence': 1.1 },
    habitRule: 'Earned by staying active late into the night.',
  },
  {
    id: 'habit.home-cook',
    label: 'Home Cook',
    kind: 'habit',
    description: 'Knows their way around a pan and gets more out of home meals.',
    gains: { 'skill.cooking': 1.2, 'attribute.creativity': 1.1 },
    habitRule: 'Earned by cooking meals regularly.',
  },
  {
    id: 'habit.cafe-regular',
    label: 'Café Regular',
    kind: 'habit',
    description: 'At ease around espresso steam and neighborhood chatter.',
    gains: { 'need.fun': 1.08, 'need.social': 1.08 },
    impressions: { social: 0.04 },
    habitRule: 'Earned by visiting cafés often.',
  },
  {
    id: 'habit.fitness-buff',
    label: 'Fitness Buff',
    kind: 'habit',
    description: 'Consistent movement keeps your stamina steady all day.',
    gains: { 'skill.fitness': 1.2, 'attribute.vitality': 1.15 },
    drains: { 'need.energy': 0.9 },
    habitRule: 'Earned through regular exercise and active habits.',
  },
  {
    id: 'habit.grounded',
    label: 'Grounded',
    kind: 'habit',
    description: 'You know how to pause and reset before pressure piles up.',
    gains: { 'attribute.composure': 1.2 },
    drains: { 'need.fun': 0.9 },
    impressions: { interview: 0.04 },
    habitRule: 'Earned by taking quiet breathers and restorative breaks.',
  },
];

export function registerCharacterStates(api: ModApi): void {
  // ---- 5 Modular Core Attributes (100% setting/pack overridable) ----
  api.stat({
    id: ATTRIBUTES.mind,
    label: 'Mind',
    kind: 'attribute',
    min: 0,
    max: 100,
    initial: 50,
    format: 'number',
    description: 'Focus, problem-solving, studying, games, and technical work.',
    describe: attributeWord,
    attribute: {
      category: 'Core',
      boostsSkills: ['skill.computing'],
      impressions: { interview: 0.06 },
    },
  });
  api.stat({
    id: ATTRIBUTES.vitality,
    label: 'Vitality',
    kind: 'attribute',
    min: 0,
    max: 100,
    initial: 50,
    format: 'number',
    description: 'Stamina, physical pace, fitness growth, and daily energy resilience.',
    describe: attributeWord,
    attribute: {
      category: 'Core',
      boostsSkills: ['skill.fitness'],
    },
  });
  api.stat({
    id: ATTRIBUTES.presence,
    label: 'Presence',
    kind: 'attribute',
    min: 0,
    max: 100,
    initial: 50,
    format: 'number',
    description: 'Social warmth, ease in conversation, charm, and first impressions.',
    describe: attributeWord,
    attribute: {
      category: 'Core',
      boostsSkills: ['skill.charisma', 'skill.service'],
      impressions: { social: 0.08, date: 0.08, interview: 0.05 },
    },
  });
  api.stat({
    id: ATTRIBUTES.creativity,
    label: 'Creativity',
    kind: 'attribute',
    min: 0,
    max: 100,
    initial: 50,
    format: 'number',
    description: 'Artistic eye, improvisation, photography, music, and cooking flair.',
    describe: attributeWord,
    attribute: {
      category: 'Core',
      boostsSkills: ['skill.cooking'],
      impressions: { date: 0.04 },
    },
  });
  api.stat({
    id: ATTRIBUTES.composure,
    label: 'Composure',
    kind: 'attribute',
    min: 0,
    max: 100,
    initial: 50,
    format: 'number',
    description: 'Keeping cool under pressure, shrugging off stress, and steady recovery.',
    describe: attributeWord,
    attribute: {
      category: 'Core',
      impressions: { interview: 0.05, social: 0.03 },
    },
  });

  // ---- Declarative Impression Contributors (Attributes, Traits, Conditions) ----
  const impressions = api.registry<ImpressionDef>('impressions');
  impressions.add({
    id: 'core-life.attributes',
    apply(game, who, context) {
      let sum = 0;
      for (const s of game.content.stats.all()) {
        if (s.kind !== 'attribute' || !s.attribute?.impressions) continue;
        const weight = s.attribute.impressions[context] ?? s.attribute.impressions.general;
        if (!weight) continue;
        const val = game.stat(who, s.id);
        const mid = ((s.min ?? 0) + (s.max ?? 100)) / 2;
        const half = Math.max(1, ((s.max ?? 100) - (s.min ?? 0)) / 2);
        sum += ((val - mid) / half) * weight;
      }
      return sum;
    },
  });
  impressions.add({
    id: 'core-life.traits',
    apply(game, who, context) {
      let sum = 0;
      for (const tid of game.char(who).traits) {
        const imp = game.content.traits.get(tid)?.impressions;
        if (!imp) continue;
        sum += imp[context] ?? imp.general ?? 0;
      }
      return sum;
    },
  });
  impressions.add({
    id: 'core-life.conditions',
    apply(game, who, context) {
      let sum = 0;
      const c = game.char(who);
      for (const [cid, until] of Object.entries(c.conditions)) {
        if (until <= game.world.time) continue;
        const imp = game.content.conditions.get(cid)?.impressions;
        if (!imp) continue;
        sum += imp[context] ?? imp.general ?? 0;
      }
      return sum;
    },
  });

  impressions.add({
    id: 'core-life.modifiers',
    apply(game, who, context) {
      let sum = 0;
      for (const m of game.modifiersOf(who)) sum += m.impressions?.[context] ?? m.impressions?.general ?? 0;
      return sum;
    },
  });

  // ---- Conditions & Lifestyle Habits ----
  for (const cond of CORE_CONDITIONS) api.condition(cond);
  for (const habit of LIFESTYLE_HABITS) api.trait(habit);

  // ---- Signature Trait-Unlocked Actions ----
  api.action({
    id: 'core-life.trait-sketch',
    label: 'Sketch the scene',
    category: 'Leisure',
    priority: 32,
    note: 'Creative trait',
    description: 'Pull out a pocket notebook and capture the light, faces, and corners around you.',
    benefits: () => ({ 'need.fun': 14 }),
    visible: (ctx) =>
      !!ctx.actor.isPlayer &&
      ctx.actor.traits.includes('creative') &&
      (owns(ctx.place, ctx.actor.id) || ctx.place.tags.some((t) => t === 'cafe' || t === 'park' || t === 'outdoors' || t === 'quay')),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 12 ? "You're too tired to focus on sketching." : true),
    minutes: 30,
    perform(ctx) {
      ctx.game.addStats(ctx.actor.id, { 'need.fun': 14, 'need.energy': -3, [ATTRIBUTES.creativity]: 0.35 });
      ctx.game.addCondition(ctx.actor.id, 'inspired', 3);
      ctx.game.narrate('Half an hour with a pen and the corner of a table—lines start flowing without forcing them.', 'good');
    },
  });

  api.action({
    id: 'core-life.trait-deep-study',
    label: 'Deep study session',
    category: 'Skills',
    priority: 33,
    note: 'Bookish / Ambitious trait',
    description: 'Put your phone face-down and sink into focused reading and notes.',
    benefits: () => ({ 'need.fun': 6 }),
    visible: (ctx) =>
      !!ctx.actor.isPlayer &&
      (ctx.actor.traits.includes('bookish') || ctx.actor.traits.includes('ambitious')) &&
      (owns(ctx.place, ctx.actor.id) || ctx.place.tags.some((t) => t === 'library' || t === 'cafe')),
    available(ctx) {
      if (!owns(ctx.place, ctx.actor.id) && !ctx.game.isOpen(ctx.place)) return 'Closed.';
      if (ctx.game.stat(ctx.actor.id, 'need.energy') < 18) return "You're too tired for deep study.";
      return true;
    },
    minutes: 45,
    perform(ctx) {
      ctx.game.addStats(ctx.actor.id, {
        'need.energy': -7,
        'need.fun': 4,
        [ATTRIBUTES.mind]: 0.35,
        'skill.computing': 1.2,
      });
      ctx.game.addCondition(ctx.actor.id, 'in-the-zone', 3);
      ctx.game.narrate('Quiet focus. Forty-five minutes pass in a blink and your notes actually make sense.', 'good');
    },
  });

  api.action({
    id: 'core-life.trait-jog',
    label: 'Go for a brisk jog',
    category: 'Fitness',
    priority: 34,
    note: 'Sporty trait',
    description: 'Shake off stiffness with a crisp neighborhood loop.',
    benefits: () => ({ 'need.fun': 10 }),
    visible: (ctx) =>
      !!ctx.actor.isPlayer && ctx.actor.traits.includes('sporty') && ctx.place.tags.some((t) => t === 'park' || t === 'outdoors' || t === 'gym'),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 22 ? "You don't have the stamina for a jog right now." : true),
    minutes: 30,
    perform(ctx) {
      ctx.game.addStats(ctx.actor.id, {
        'need.energy': -11,
        'need.hygiene': -8,
        'need.fun': 12,
        'skill.fitness': 1.8,
        [ATTRIBUTES.vitality]: 0.35,
      });
      ctx.game.addCondition(ctx.actor.id, 'energized', 3);
      ctx.game.addCondition(ctx.actor.id, 'endorphins', 2.5);
      ctx.game.narrate('Steady breathing, fast cadence—you finish flushed and wired with fresh energy.', 'good');
    },
  });

  // ---- Varied text pools (avoids repetition in long runs) ----
  api.text('core-life.state.stressed', [
    'Everything is piling up at once—you feel stressed and stretched thin.',
    'Your shoulders tighten up; the day is starting to feel like too much at once.',
    'A low hum of tension settles behind your eyes. You could use a proper reset.',
    'Every small errand feels twice as heavy right now. Stress is catching up.',
    'Your focus frays around the edges—you have been running too hot for too long.',
    'A restless knot sits in your chest. Something needs to give before you burn out.',
  ]);
  api.text('core-life.state.social-battery', [
    'The steady hum of people around you is draining your social battery.',
    'All the chatter in the room starts blending together—you could use some quiet.',
    'Your social energy is running low; a few quiet minutes alone would help.',
    'Small talk feels like uphill work right now. Time to recharge somewhere calm.',
  ]);
  api.text('core-life.state.breathe-clear', [
    'Ten quiet minutes and a slow breath out. The tight knot in your shoulders finally lets go.',
    'You step back, drop your shoulders, and let the noise fade. Your head feels clear again.',
    'A slow inhale, a longer exhale, and the static behind your eyes finally eases off.',
    'Fifteen unhurried minutes to yourself take the sharp edge right off the day.',
    'You sit still long enough to hear yourself think again. The tension loosens.',
  ]);
  api.text('core-life.state.breathe-calm', [
    'You pause for a quiet fifteen minutes and let the day catch up with you.',
    'A brief stillness between errands leaves you feeling steadier.',
    'You take a calm breather and watch the light shift for a few minutes.',
    'Fifteen quiet minutes with nothing demanding your attention. Simple and grounding.',
  ]);
  api.text('core-life.state.dry-off', [
    'You towel off, warm your hands, and finally stop dripping onto the floor.',
    'Wringing out your sleeves and warming up indoors feels like a small rescue.',
    'You shake the rain out of your coat and let the warmth soak back into your hands.',
    'Dry sleeves and warm air—your mood lifts the moment the chill leaves.',
  ]);

  // ---- Interactive State Recovery Actions ----
  api.action({
    id: 'core-life.breathe',
    label: 'Take a quiet breather',
    category: 'Needs',
    priority: 65,
    note: 'Clears stress / social fatigue',
    description: 'Step back for fifteen quiet minutes to steady your breathing and clear your head.',
    visible: (ctx) => {
      if (!ctx.actor.isPlayer) return false;
      if (ctx.game.hasCondition(ctx.actor.id, 'stressed') || ctx.game.hasCondition(ctx.actor.id, 'social-battery-low')) return true;
      const last = ctx.actor.flags.breathedAt as number | undefined;
      if (last !== undefined && ctx.game.world.time - last < 240) return false;
      return owns(ctx.place, ctx.actor.id) || ctx.place.tags.some((t) => t === 'park' || t === 'library');
    },
    minutes: 15,
    perform(ctx) {
      const hadStress = ctx.game.hasCondition(ctx.actor.id, 'stressed');
      const hadBattery = ctx.game.hasCondition(ctx.actor.id, 'social-battery-low');
      if (hadStress) ctx.game.removeCondition(ctx.actor.id, 'stressed');
      if (hadBattery) ctx.game.removeCondition(ctx.actor.id, 'social-battery-low');
      ctx.game.setFlag(ctx.actor.id, 'breathedAt', ctx.game.world.time);
      ctx.game.addStats(ctx.actor.id, { 'need.fun': 6, 'need.energy': 4, [ATTRIBUTES.composure]: 0.25 });
      recordHabitStep(
        ctx.game,
        ctx.actor.id,
        'grounded',
        'habit.grounded',
        3,
        'Taking regular pauses has become second nature—you developed the Grounded lifestyle habit.',
      );
      ctx.game.narrate(
        say(ctx.game, hadStress || hadBattery ? 'core-life.state.breathe-clear' : 'core-life.state.breathe-calm', {}, { who: ctx.actor.id }),
        'good',
      );
    },
  });

  api.action({
    id: 'core-life.dry-off',
    label: 'Dry off & warm up',
    category: 'Needs',
    priority: 12,
    note: 'Clears being wet',
    description: 'Shake out your wet layers, wipe dry, and get warm indoors.',
    benefits: () => ({ 'need.hygiene': 8, 'need.fun': 5 }),
    visible: (ctx) =>
      !!ctx.actor.isPlayer && isWet(ctx.game, ctx.actor.id) && !ctx.place.tags.includes('outdoors') && worldPositionOf(ctx.game.world)?.room !== null,
    minutes: 10,
    perform(ctx) {
      dryOff(ctx.game, ctx.actor.id);
      ctx.game.addStats(ctx.actor.id, { 'need.hygiene': 8, 'need.fun': 5 });
      if (owns(ctx.place, ctx.actor.id) || ctx.place.tags.includes('cafe')) ctx.game.addCondition(ctx.actor.id, 'cozy', 2);
      ctx.game.narrate(say(ctx.game, 'core-life.state.dry-off', {}, { who: ctx.actor.id }), 'good');
    },
  });

  // ---- Habit Triggers on Everyday Actions ----
  api.on('stats.add', (ev, game) => {
    const d = ev.data as { who?: Id; deltas?: Record<string, number> };
    if (!d.who || d.who !== game.world.playerId || !d.deltas) return;
    if ((d.deltas['skill.cooking'] ?? 0) >= 0.4) {
      recordHabitStep(
        game,
        d.who,
        'homeCook',
        'habit.home-cook',
        4,
        'All those home-cooked meals are paying off—you developed the Home Cook lifestyle habit.',
      );
    }
    if ((d.deltas['skill.fitness'] ?? 0) >= 0.5) {
      recordHabitStep(
        game,
        d.who,
        'fitnessBuff',
        'habit.fitness-buff',
        4,
        'Consistent workouts have reshaped your routine—you developed the Fitness Buff lifestyle habit.',
      );
    }
  });

  api.on('move', (ev, game) => {
    const d = ev.data as { who?: Id; to?: Id };
    if (!d.who || d.who !== game.world.playerId || !d.to) return;
    const place = game.world.places[d.to];
    if (place?.tags.includes('cafe')) {
      recordHabitStep(
        game,
        d.who,
        'cafeRegular',
        'habit.cafe-regular',
        6,
        'The baristas recognize your order before you speak—you developed the Café Regular lifestyle habit.',
      );
    }
  });

  api.on('activity.set', (ev, game) => {
    const d = ev.data as { who?: Id; activity?: unknown };
    if (d.who && d.who === game.world.playerId && d.activity && !game.player.flags.hasActed) {
      game.setFlag(d.who, 'hasActed', true);
    }
  });

  // ---- Periodic Automatic States & Night-Owl Habit Check ----
  api.system({
    id: 'core-life.character-states',
    each: 'player',
    every: 30,
    run(game) {
      const p = game.player;
      if (!p || !p.flags.hasActed) return;
      const place = game.world.places[p.location];
      const lowCount = NEEDS.filter((n) => game.stat(p.id, n.id) < 25).length;
      const composure = game.stat(p.id, ATTRIBUTES.composure);

      // Automatic Stressed when multiple needs are neglected and fun is already wearing thin.
      const energy = game.stat(p.id, 'need.energy');
      const fun = game.stat(p.id, 'need.fun');
      const critical = (lowCount >= 3 && fun < 45) || (energy < 15 && fun < 22);
      if ((lowCount >= 2 && fun < 45 && composure < 75) || critical) {
        if (!game.hasCondition(p.id, 'stressed')) {
          game.addCondition(p.id, 'stressed', 2.5);
          const lastWarn = p.flags.stressedNarratedAt as number | undefined;
          if (lastWarn === undefined || game.world.time - lastWarn >= 720) {
            game.narrate(say(game, 'core-life.state.stressed', {}, { who: p.id }), 'warn');
            game.setFlag(p.id, 'stressedNarratedAt', game.world.time);
          }
        }
      }

      // Automatic Cozy when indoors at home or a warm café during rain/cold (unless soaked or stressed).
      const w = weatherOver(game.world) as { id?: string } | undefined;
      const badWeather = w?.id === 'rain' || w?.id === 'cold' || w?.id === 'snow';
      const warmSpot = !!place && !place.tags.includes('outdoors') && (owns(place, p.id) || place.tags.includes('cafe'));
      if (badWeather && warmSpot && !game.hasCondition(p.id, 'rain-soaked') && !game.hasCondition(p.id, 'stressed')) {
        if (!game.hasCondition(p.id, 'cozy')) game.addCondition(p.id, 'cozy', 2);
      }

      // Automatic Social Battery Low for shy characters in busy public places.
      if (p.traits.includes('shy') && place && !place.owner) {
        const others = Object.values(game.world.characters).filter((c) => c.id !== p.id && c.location === p.location).length;
        if (others >= 2 && energy < 55 && !game.hasCondition(p.id, 'social-battery-low')) {
          game.addCondition(p.id, 'social-battery-low', 2);
          const lastBat = p.flags.socialBatNarratedAt as number | undefined;
          if (lastBat === undefined || game.world.time - lastBat >= 720) {
            game.narrate(say(game, 'core-life.state.social-battery', {}, { who: p.id }), 'warn');
            game.setFlag(p.id, 'socialBatNarratedAt', game.world.time);
          }
        }
      }

      // Track late-night awake periods toward Night Owl lifestyle habit.
      const m = minuteOfDay(game.world.time);
      const isLate = m >= 22 * 60 || m < 3 * 60;
      if (isLate && !p.activity?.action?.includes('sleep')) {
        recordHabitStep(game, p.id, 'nightOwl', 'habit.night-owl', 6, 'Late hours feel natural now—you developed the Night Owl lifestyle habit.');
      }
    },
  });
}
