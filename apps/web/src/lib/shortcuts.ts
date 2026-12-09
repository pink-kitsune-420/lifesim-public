import {
  buildActionIndex,
  inWindow,
  MENU_URGENT,
  minuteOfDay,
  type ActionIndex,
  type ActionOption,
  type Game,
  type SharedActivity,
} from '@lifesim/engine';
import {
  currentRoomOf,
  currentSpotOf,
  resolveActionCategoryOrder,
  resolveActionLaunchers,
  roomIdForOption,
  roomsOfPlace,
  spotIdForOption,
  type ResolvedLauncher,
} from '@lifesim/bundled';
import { resolvePins } from './pins';

export type Shortcut = { activity: SharedActivity } | { option: ActionOption } | { category: string; label: string } | { launcher: ResolvedLauncher };

export function activityPin(a: SharedActivity) {
  return 'shared:' + encodeURIComponent(a.id) + ':' + encodeURIComponent(a.label);
}

export function pinnedActivity(pin: string) {
  if (!pin.startsWith('shared:')) return;
  const [, id, label] = pin.split(':');
  try {
    if (id && label) return { id: decodeURIComponent(id), label: decodeURIComponent(label) };
  } catch {
    /* malformed legacy preference */
  }
}

export interface ActionView extends ActionIndex {
  shortcuts: Shortcut[];
  panels: ActionIndex['categoryPanels'];
}

export interface ActionViewOptions {
  includePins?: boolean;
  needSamples?: Record<string, { t: number; v: number }[]>;
}

function needSlope(samples: { t: number; v: number }[] | undefined): number {
  if (!samples || samples.length < 2) return 0;
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  const dtHours = Math.max(0.1, (last.t - first.t) / 60);
  return (last.v - first.v) / dtHours;
}

export function actionView(g: Game, pins: string[], placement: 'dock' | 'scene', opts: ActionViewOptions = {}): ActionView {
  const canonical = resolveActionCategoryOrder(g);
  const order = ['Order', 'Needs', ...canonical.filter((c) => c !== 'Order' && c !== 'Needs')];
  const index = buildActionIndex(g, order);
  const includePins = opts.includePins ?? true;
  const regular = includePins && pins.length ? resolvePins(index.catalog, pins) : [];

  const shortcuts: Shortcut[] = [];
  const usedKeys = new Set<string>();
  const usedActivities = new Set<string>();
  const usedCategories = new Set<string>();
  const usedLaunchers = new Set<string>();

  function addOption(option: ActionOption) {
    if (usedKeys.has(option.key)) return;
    usedKeys.add(option.key);
    usedCategories.add(option.category);
    shortcuts.push({ option });
  }

  function addActivity(activity: SharedActivity) {
    if (usedActivities.has(activity.id)) return;
    usedActivities.add(activity.id);
    usedCategories.add(activity.menuCategory ?? 'Together');
    shortcuts.push({ activity });
  }

  function addLauncher(launcher: ResolvedLauncher) {
    if (usedLaunchers.has(launcher.id)) return;
    usedLaunchers.add(launcher.id);
    shortcuts.push({ launcher });
  }

  // 1. Player-pinned actions and shared activities always come first (when Dock hosts pins).
  if (includePins) {
    for (const pin of pins) {
      const a = index.activities.find((item) => item.id === pinnedActivity(pin)?.id);
      const o = regular.find((p) => p.id === pin);
      if (a?.companions.some((c) => c.enabled)) addActivity(a);
      else if (o) addOption(o.option);
    }
  }

  // 2. Compute weighted contextual signals for intelligent option & launcher ranking.
  const place = g.world.places[g.player.location];
  const rooms = roomsOfPlace(place);
  const activeRoom = place && rooms.length > 1 ? currentRoomOf(g, place.id) : null;
  const activeSpot = place && rooms.length > 1 ? currentSpotOf(g, place.id) : null;

  const hunger = g.stat(g.player.id, 'need.food');
  const energy = g.stat(g.player.id, 'need.energy');
  const hygiene = g.stat(g.player.id, 'need.hygiene');
  const fun = g.stat(g.player.id, 'need.fun');
  const social = g.stat(g.player.id, 'need.social');

  const hungerSlope = needSlope(opts.needSamples?.['need.food']);
  const energySlope = needSlope(opts.needSamples?.['need.energy']);
  const hygieneSlope = needSlope(opts.needSamples?.['need.hygiene']);

  const foodUrgent = hunger < 40 || (hunger < 60 && hungerSlope < -4);
  const energyUrgent = energy < 35 || (energy < 55 && energySlope < -4);
  const hygieneUrgent = hygiene < 40 || (hygiene < 60 && hygieneSlope < -4);
  const funLow = fun < 38;
  const socialLow = social < 35;

  const micro = (g.player.flags.microNeeds as Record<string, number> | undefined) ?? {};
  const mind = (g.player.flags.mindWellbeing as Record<string, number> | undefined) ?? {};
  const sensoryHigh = (micro['sensory-load'] ?? mind.sensoryLoad ?? 0) >= 65;
  const spoonsLow = (micro['executive-spoons'] ?? mind.executiveSpoons ?? 100) <= 35;
  const batteryLow = (micro['social-battery'] ?? mind.socialBattery ?? 100) <= 35;

  // Venue closing-soon urgency (within 90 min of closing)
  let venueClosingSoon = false;
  if (place?.hours) {
    const mod = minuteOfDay(g.world.time);
    const later = (mod + 90) % 1440;
    if (inWindow(mod, place.hours.open, place.hours.close) && !inWindow(later, place.hours.open, place.hours.close)) {
      venueClosingSoon = true;
    }
  }

  // Urgent enabled actions (pressing needs, active shifts).
  for (const option of index.solo.filter((o) => (o.urgency ?? 0) >= MENU_URGENT)) {
    addOption(option);
  }

  // Resolve venue launchers eligible for Dock surface
  const shopCat = index.localCategories.find((c) => c.label === 'Shop' && c.totalCount > 0);
  const gamesCat = index.localCategories.find((c) => c.label === 'Games' && c.enabledCount > 0);
  const dockLaunchers = place
    ? resolveActionLaunchers({
        game: g,
        place,
        room: activeRoom ?? null,
        spot: activeSpot ?? null,
        surface: 'dock',
        hasShop: !!shopCat,
        shopCount: shopCat?.totalCount ?? 0,
        hasGames: !!gamesCat,
        gameCount: gamesCat?.enabledCount ?? 0,
      })
    : [];

  // Score direct options + launchers together
  type Candidate = { kind: 'option'; option: ActionOption; score: number } | { kind: 'launcher'; launcher: ResolvedLauncher; score: number };
  const candidates: Candidate[] = [];

  for (const option of index.directNow) {
    let score = (option.urgency ?? 0) * 1.4;
    if (activeRoom && roomIdForOption(place, option) === activeRoom.id) {
      score += 38;
      if (activeSpot && spotIdForOption(place, activeRoom.id, option) === activeSpot.id) score += 45;
    }
    if (option.category === 'Order' && foodUrgent) score += 42;
    if (option.category === 'Needs') {
      if (foodUrgent || energyUrgent || hygieneUrgent) score += 36;
    }
    if (option.category === 'Shop' && venueClosingSoon) score += 40;
    if (option.category === 'Work' && (option.urgency ?? 0) > 0) score += 48;
    if ((option.category === 'Health' || option.category === 'Leisure') && (sensoryHigh || spoonsLow)) score += 28;
    if (option.category === 'Leisure' && funLow) score += 24;
    if (option.category === 'Social' && socialLow && !batteryLow) score += 20;
    candidates.push({ kind: 'option', option, score });
  }

  for (const launcher of dockLaunchers) {
    let score = 18;
    if (launcher.id === 'core.kitchen') {
      if (foodUrgent) score += 52;
      if (activeRoom?.id === 'kitchen') score += 36;
    } else if (launcher.id === 'core.shop') {
      if (venueClosingSoon) score += 46;
      else if (place?.tags.some((t) => t.startsWith('shop'))) score += 32;
    } else if (launcher.id === 'core.train') {
      if (launcher.badge === 'Live') score += 50;
      else if (activeRoom?.kind === 'weights' || activeRoom?.kind === 'mats' || activeRoom?.kind === 'studio') score += 34;
    } else if (launcher.id === 'core.health') {
      if (sensoryHigh || spoonsLow) score += 40;
      else if (launcher.tone === 'warn') score += 22;
    } else if (launcher.id === 'core.games') {
      if (funLow) score += 26;
    }
    candidates.push({ kind: 'launcher', launcher, score });
  }

  candidates.sort((a, b) => b.score - a.score);

  // First pass: diverse categories & top-scoring contextual launchers. A launcher only opens a panel, so it never
  // takes the first Dock slot (key 1) while there is an action that can be done right now.
  const hasDirect = () => shortcuts.some((sc) => 'option' in sc || 'activity' in sc);
  const deferred: ResolvedLauncher[] = [];
  for (const c of candidates) {
    if (c.kind === 'launcher') {
      if (c.score < 30) continue;
      if (hasDirect() || !index.directNow.length) addLauncher(c.launcher);
      else deferred.push(c.launcher);
    } else if (!usedCategories.has(c.option.category)) {
      addOption(c.option);
      for (const d of deferred.splice(0)) addLauncher(d);
    }
  }
  for (const d of deferred) addLauncher(d);
  // Second pass: remaining direct options & launchers
  for (const c of candidates) {
    if (c.kind === 'option') addOption(c.option);
    else addLauncher(c.launcher);
  }

  // 4. Shared activity or category panel fallbacks if few direct actions exist.
  if (placement === 'dock') {
    for (const a of index.activities) {
      if (a.companions.some((c) => c.enabled) && !usedCategories.has(a.menuCategory ?? 'Together')) addActivity(a);
    }
    for (const a of index.activities) {
      if (a.companions.some((c) => c.enabled)) addActivity(a);
    }
  }
  for (const panel of index.categoryPanels) {
    if (panel.title && panel.shortcutLabel && !usedCategories.has(panel.title)) {
      usedCategories.add(panel.title);
      shortcuts.push({ category: panel.title, label: panel.shortcutLabel });
    }
  }

  return {
    ...index,
    panels: index.categoryPanels,
    shortcuts,
  };
}
