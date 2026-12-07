// A paid landing and a referral, tied to the residents who actually work these mornings.
import { dayOf, money, SLOTS, type ActionCtx, type ModApi } from '@lifesim/engine';
import { AXES } from '@lifesim/mod-social';
import { pay, routineSpot } from '@lifesim/mod-core-life';

const stageFlag = 'town.landing';
const instructions = [
  'There is a landing notice on the chalkboard at the Harbour quay.',
  'Find Bryn at the Fish Market between 05:00 and 10:30, Monday to Saturday. Allow 20 minutes to tally the catch.',
  'Bryn asked you back on a later morning. Find him at the Fish Market between 05:00 and 10:30, Monday to Saturday.',
  'Take Bryn’s tally to Gwen at Hughes Boatyard. She works weekdays from 08:00 to 16:30.',
];
const steps = [
  { tag: 'quay', label: 'Read the landing notice', minutes: 2 },
  { tag: 'fish-market', label: 'Help Bryn tally the catch · earn ' + money(18), minutes: 20, resident: 'bryn' },
  { tag: 'fish-market', label: 'Return to Bryn for the tally', minutes: 3, resident: 'bryn' },
  { tag: 'boatyard', label: 'Deliver the tally to Gwen', minutes: 5, resident: 'gwen' },
];

export function registerLanding(api: ModApi) {
  const id = 'town.landing';
  const stage = (ctx: ActionCtx) => Number(ctx.actor.flags[stageFlag] ?? 0);
  api.action({
    id,
    category: 'Work',
    label: (c) => steps[stage(c)]!.label,
    visible(c) {
      const step = steps[stage(c)];
      return !!step && c.place.tags.includes(step.tag);
    },
    minutes: (c) => steps[stage(c)]!.minutes,
    available(c) {
      const index = stage(c),
        step = steps[index]!;
      if (index === 2 && dayOf(c.world.time) <= Number(c.actor.flags['town.landingDay']))
        return 'Bryn needs the rest of today to check the tally. Return on a later market morning.';
      if (step.resident) {
        const resident = c.game.char(step.resident);
        if (
          !c.game.isOpen(c.place) ||
          resident.location !== c.place.id ||
          routineSpot(resident, c.world.time)?.at !== c.place.id ||
          routineSpot(resident, c.world.time + step.minutes - 1)?.at !== c.place.id
        )
          return instructions[index]!;
      }
      return true;
    },
    perform(c) {
      const index = stage(c),
        step = steps[index]!;
      const lines = [
        'The chalkboard reads “Pair of hands wanted to tally the Morwenna’s catch.” Bryn pays ' +
          money(18) +
          ' at the Fish Market. He leaves at 10:30.',
        'You chalk each crate as it comes off the Morwenna. Bryn counts out ' +
          money(18) +
          ' and folds the wet tally. “Come back another morning. I’ll have something for Gwen.”',
        'Bryn taps the chalk marks you made. “Every crate accounted for. Take this tally to Gwen at Hughes Boatyard. Tell her you counted them yourself.”',
        'Gwen checks your figures against the waterline on the hull. “That settles how low she rode. I’ll mark the supports here.” She pencils your name beside Bryn’s in the yard book.',
      ];
      if (index === 1) {
        pay(c.game, c.actor.id, 18, { with: 'Fish Market', category: 'wages', note: 'Morwenna catch tally' });
        c.game.setFlag(c.actor.id, 'town.landingDay', dayOf(c.world.time));
      }
      if (step.resident) {
        for (const [a, b] of [
          [step.resident, c.actor.id],
          [c.actor.id, step.resident],
        ] as const) {
          c.game.setRelFlag(a, b, 'knowsName', true);
          c.game.relate(a, b, { [AXES.familiarity]: 3 });
        }
        c.game.remember(step.resident, [c.actor.id], lines[index]!, { kind: 'work', salience: 6 });
      }
      c.game.remember(c.actor.id, step.resident ? [step.resident] : [], lines[index]!, { kind: 'work', salience: 6 });
      c.game.setFlag(c.actor.id, stageFlag, index + 1);
      c.game.narrate(lines[index]!);
    },
  });
  for (const slot of [SLOTS.sceneActions, SLOTS.goals]) {
    api.panel({
      id: 'town.landing-' + slot,
      slot,
      render(g, { viewer }) {
        const who = g.char(viewer),
          index = Number(who.flags[stageFlag] ?? 0),
          step = steps[index];
        if (!step || (slot === SLOTS.sceneActions && !g.place(who.location).tags.includes(step.tag)) || (slot === SLOTS.goals && index === 0))
          return null;
        const actions = g
          .options(viewer, { action: id })
          .map((o) => ({ key: o.key, label: o.label, enabled: o.enabled, reason: o.reason, minutes: o.minutes }));
        return {
          title: 'The Morwenna’s landing tally',
          blocks: [
            { type: 'text', text: instructions[index]! },
            { type: 'actions', actions },
          ],
        };
      },
    });
  }
}
