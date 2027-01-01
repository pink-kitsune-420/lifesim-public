// Universal declarative equipment items & unlocked activities (setting-free, place-tag driven).

import { money, type ModApi, owns } from '@lifesim/engine';
import { hasEquipmentTag, pay, registerEquipment } from './index';

export function registerCoreEquipment(api: ModApi): void {
  registerEquipment(api, {
    id: 'laptop',
    tags: ['from:connected'],
    label: 'Refurbished Laptop',
    slot: 'tech',
    price: 320,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 1.6,
    description: 'Slim secondhand laptop. Unlocks remote freelance gigs at cafés, libraries, or home and speeds up computing practice.',
    resaleRatio: 0.55,
    effects: {
      unlocksTags: ['can:freelance'],
      skillMultipliers: { 'skill.computing': 1.2 },
      impressionBonus: { interview: 0.04 },
    },
  });

  registerEquipment(api, {
    id: 'film-camera',
    tags: ['from:digital'],
    label: '35mm Film Camera',
    slot: 'hobby',
    price: 145,
    soldAt: 'gear',
    size: 'small',
    weightKg: 0.7,
    description: 'Mechanical rangefinder with a crisp 50mm lens. Unlocks street photography walks.',
    resaleRatio: 0.6,
    effects: {
      unlocksTags: ['can:photograph'],
      impressionBonus: { social: 0.03, date: 0.03 },
    },
  });

  registerEquipment(api, {
    id: 'acoustic-guitar',
    label: 'Acoustic Guitar',
    slot: 'hobby',
    price: 130,
    soldAt: 'gear',
    size: 'large',
    weightKg: 3.4,
    description: 'Warm cedar-top guitar in a padded gig bag. Practice at home or busk in parks.',
    resaleRatio: 0.6,
    effects: {
      unlocksTags: ['can:busk'],
      needModifiers: { 'need.fun': 1.1 },
    },
  });

  registerEquipment(api, {
    id: 'espresso-maker',
    tags: ['from:digital'],
    label: 'Compact Espresso Maker',
    slot: 'appliance',
    price: 95,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 2.2,
    description: 'Stovetop moka & frother set. Brew café-grade coffee and mochas at home.',
    resaleRatio: 0.5,
    effects: {
      unlocksTags: ['can:brew-coffee', 'appliance:espresso'],
    },
  });

  registerEquipment(api, {
    id: 'chef-knife-set',
    label: "Chef's Knife & Prep Board",
    slot: 'appliance',
    price: 68,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 1.4,
    description: 'Balanced 8-inch chef knife and walnut board. Cuts cooking prep time by 20% and widens minigame sweet spots.',
    resaleRatio: 0.55,
    effects: {
      unlocksTags: ['appliance:chef-knife'],
      skillMultipliers: { 'skill.cooking': 1.18 },
    },
  });

  registerEquipment(api, {
    id: 'air-fryer',
    tags: ['from:connected'],
    label: 'Countertop Air Fryer',
    slot: 'appliance',
    price: 115,
    soldAt: 'gear',
    size: 'large',
    weightKg: 4.1,
    description: 'Crisps chicken, salmon, and potatoes fast with one-basket cleanup.',
    resaleRatio: 0.55,
    effects: {
      unlocksTags: ['appliance:air-fryer'],
    },
  });

  registerEquipment(api, {
    id: 'slow-cooker',
    tags: ['from:connected'],
    label: 'Smart Rice & Slow Cooker',
    slot: 'appliance',
    price: 88,
    soldAt: 'gear',
    size: 'large',
    weightKg: 3.6,
    description: 'One-pot slow cooker & rice maker — unlocks 3-portion batch stews and curries with only 1 dish to wash.',
    resaleRatio: 0.55,
    effects: {
      unlocksTags: ['appliance:slow-cooker'],
    },
  });

  registerEquipment(api, {
    id: 'diving-gear',
    tags: ['from:electric'],
    label: 'Diving Gear',
    slot: 'carry',
    price: 240,
    soldAt: 'gear',
    size: 'large',
    weightKg: 9,
    description: 'Mask, tank and regulator. Breathe under water, down to thirty metres.',
    resaleRatio: 0.5,
    effects: {},
  });

  registerEquipment(api, {
    id: 'umbrella',
    tags: ['from:renaissance'],
    label: 'Sturdy Umbrella',
    slot: 'carry',
    price: 18,
    soldAt: 'gear',
    size: 'small',
    weightKg: 0.4,
    description: 'Windproof folding umbrella. Keeps rain off your coat and mood.',
    resaleRatio: 0.4,
    effects: {
      weatherProtection: ['rain'],
    },
  });

  registerEquipment(api, {
    id: 'gym-gear',
    tags: ['from:electric'],
    label: 'Gym Duffle & Gear',
    slot: 'carry',
    price: 35,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 2.0,
    description: 'Proper trainers, grips, and a bottle. Boosts fitness gains when working out.',
    resaleRatio: 0.45,
    effects: {
      skillMultipliers: { 'skill.fitness': 1.25 },
    },
  });

  registerEquipment(api, {
    id: 'canvas-tote',
    tags: ['shoulder-bag'],
    label: 'Canvas Tote Bag',
    slot: 'bag',
    price: 16,
    soldAt: 'gear',
    size: 'small',
    weightKg: 0.25,
    carry: { capacity: 4, maxSize: 'medium' },
    description: 'Heavy-cotton market tote. Comfortably carries groceries or a couple of everyday items.',
    resaleRatio: 0.4,
  });

  registerEquipment(api, {
    id: 'canvas-daypack',
    label: 'Canvas Daypack',
    slot: 'bag',
    price: 48,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 0.65,
    carry: { capacity: 7, maxSize: 'medium' },
    description: 'Padded commuter backpack with laptop sleeve and side bottle pockets.',
    resaleRatio: 0.5,
  });

  registerEquipment(api, {
    id: 'messenger-bag',
    tags: ['shoulder-bag'],
    label: 'Waxed Messenger Bag',
    slot: 'bag',
    price: 85,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 0.9,
    carry: { capacity: 6, maxSize: 'medium' },
    description: 'Weatherproof canvas bag that holds a laptop, camera, and daily essentials cleanly.',
    resaleRatio: 0.55,
    effects: {
      impressionBonus: { interview: 0.04, social: 0.02 },
    },
  });

  registerEquipment(api, {
    id: 'weekender-duffel',
    label: 'Weekender Duffel',
    slot: 'bag',
    price: 95,
    soldAt: 'gear',
    size: 'medium',
    weightKg: 1.1,
    carry: { capacity: 10, maxSize: 'large' },
    description: 'Roomy heavy-duty carryall built for big grocery hauls, spare coats, and large gear.',
    resaleRatio: 0.55,
  });

  // ---- Unlocked Equipment Activities (place-tag driven, 100% setting-free) ----

  api.action({
    id: 'core-life.freelance',
    label: 'Do freelance work',
    category: 'Work',
    priority: 30,
    note: 'Uses laptop',
    description: 'Take a short remote gig from your laptop.',
    visible: (ctx) =>
      !!ctx.actor.isPlayer &&
      hasEquipmentTag(ctx.game, ctx.actor.id, 'can:freelance') &&
      (owns(ctx.place, ctx.actor.id) || ctx.place.tags.some((t) => t === 'cafe' || t === 'library')),
    available(ctx) {
      if (!owns(ctx.place, ctx.actor.id) && !ctx.game.isOpen(ctx.place)) return 'Closed.';
      if (ctx.game.stat(ctx.actor.id, 'need.energy') < 18) return "You're too tired to focus.";
      return true;
    },
    minutes: 60,
    perform(ctx) {
      const comp = ctx.game.stat(ctx.actor.id, 'skill.computing');
      const mind = ctx.game.stat(ctx.actor.id, 'attribute.intelligence');
      const earned = Math.round(18 + comp * 0.45 + Math.max(0, mind - 50) * 0.12);
      pay(ctx.game, ctx.actor.id, earned, { with: 'Remote client', category: 'income', note: 'Freelance gig' });
      ctx.game.addStats(ctx.actor.id, { 'need.energy': -10, 'need.fun': -4, 'skill.computing': 1.5, 'attribute.intelligence': 0.25 });
      ctx.game.addCondition(ctx.actor.id, 'in-the-zone', 2);
      ctx.game.narrate(`An hour on the laptop wrapping up a quick remote brief. You invoice ${money(earned)}.`, 'good');
    },
  });

  api.action({
    id: 'core-life.photograph',
    label: 'Go street shooting',
    category: 'Leisure',
    priority: 35,
    note: 'Uses camera',
    description: 'Wander with your camera and capture the light.',
    visible: (ctx) =>
      !!ctx.actor.isPlayer &&
      hasEquipmentTag(ctx.game, ctx.actor.id, 'can:photograph') &&
      ctx.place.tags.some((t) => t === 'outdoors' || t === 'park' || t === 'cafe' || t === 'quay'),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 12 ? "You're too tired to walk around." : true),
    minutes: 45,
    perform(ctx) {
      const creativity = ctx.game.stat(ctx.actor.id, 'attribute.creativity');
      ctx.game.addStats(ctx.actor.id, { 'need.fun': 16, 'need.energy': -5, 'attribute.creativity': 0.3 });
      ctx.game.addCondition(ctx.actor.id, 'inspired', 2.5);
      const soldPrint = ctx.rng.chance(0.3 + Math.max(0, creativity - 50) * 0.003);
      if (soldPrint) {
        pay(ctx.game, ctx.actor.id, 14, { with: 'Print buyer', category: 'income', note: 'Sold street print' });
        ctx.game.narrate(`Great light today—one of your shots catches a local collector’s eye online for ${money(14)}.`, 'good');
      } else {
        ctx.game.narrate('You shoot half a roll catching shadows, shopfronts, and passers-by. Your head feels clearer.', 'good');
      }
    },
  });

  api.action({
    id: 'core-life.busk',
    label: 'Play guitar',
    category: 'Leisure',
    priority: 36,
    note: 'Uses guitar',
    description: 'Practice chords at home or play a few tunes outside.',
    visible: (ctx) =>
      !!ctx.actor.isPlayer &&
      hasEquipmentTag(ctx.game, ctx.actor.id, 'can:busk') &&
      (owns(ctx.place, ctx.actor.id) || ctx.place.tags.some((t) => t === 'park' || t === 'outdoors')),
    available: (ctx) => (ctx.game.stat(ctx.actor.id, 'need.energy') < 12 ? "You're too tired to play." : true),
    minutes: 40,
    perform(ctx) {
      const outside = !owns(ctx.place, ctx.actor.id);
      const charisma = ctx.game.stat(ctx.actor.id, 'skill.charisma');
      const presence = ctx.game.stat(ctx.actor.id, 'attribute.presence');
      ctx.game.addStats(ctx.actor.id, {
        'need.fun': 18,
        'need.social': outside ? 10 : 0,
        'skill.charisma': 1.2,
        'attribute.creativity': 0.25,
        ...(outside ? { 'attribute.presence': 0.2 } : {}),
      });
      ctx.game.addCondition(ctx.actor.id, 'inspired', 2);
      if (outside) {
        const tips = Math.round(6 + charisma * 0.25 + Math.max(0, presence - 50) * 0.1 + ctx.rng.next() * 8);
        pay(ctx.game, ctx.actor.id, tips, { with: 'Passers-by', category: 'income', note: 'Busking tips' });
        ctx.game.narrate(`You find a sunny bench and play a handful of acoustic sets. People drop ${money(tips)} into your open case.`, 'good');
      } else {
        ctx.game.narrate('Forty minutes working through fingerpicking patterns by the window. Your hands know the chords better now.', 'good');
      }
    },
  });

  api.action({
    id: 'core-life.brew-coffee',
    label: 'Brew espresso at home',
    category: 'Needs',
    priority: 18,
    note: 'Free · uses espresso maker',
    description: 'Pull a rich shot on the stove without leaving home.',
    visible: (ctx) =>
      !!ctx.actor.isPlayer &&
      owns(ctx.place, ctx.actor.id) &&
      ctx.place.tags.includes('kitchen') &&
      hasEquipmentTag(ctx.game, ctx.actor.id, 'can:brew-coffee'),
    minutes: 5,
    perform(ctx) {
      ctx.game.addStats(ctx.actor.id, { 'need.energy': 14, 'need.fun': 6 });
      ctx.game.addCondition(ctx.actor.id, 'caffeinated', 2);
      ctx.game.narrate('Rich crema, dark roast aroma filling the kitchen. Beats paying café prices.', 'good');
    },
  });
}
