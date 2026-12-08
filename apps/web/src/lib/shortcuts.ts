import { buildActionIndex, MENU_URGENT, type ActionIndex, type ActionOption, type Game, type SharedActivity } from '@lifesim/engine';
import { currentRoomOf, currentSpotOf, resolveActionCategoryOrder, roomIdForOption, roomsOfPlace, spotIdForOption } from '@lifesim/bundled';
import { resolvePins } from './pins';

export type Shortcut = { activity: SharedActivity } | { option: ActionOption } | { category: string; label: string };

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

export function actionView(g: Game, pins: string[], placement: 'dock' | 'scene'): ActionView {
  const canonical = resolveActionCategoryOrder(g);
  const order = ['Order', 'Needs', ...canonical.filter((c) => c !== 'Order' && c !== 'Needs')];
  const index = buildActionIndex(g, order);
  const regular = pins.length ? resolvePins(index.catalog, pins) : [];

  const shortcuts: Shortcut[] = [];
  const usedKeys = new Set<string>();
  const usedActivities = new Set<string>();
  const usedCategories = new Set<string>();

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

  // 1. Player-pinned actions and shared activities always come first.
  for (const pin of pins) {
    const a = index.activities.find((item) => item.id === pinnedActivity(pin)?.id);
    const o = regular.find((p) => p.id === pin);
    if (a?.companions.some((c) => c.enabled)) addActivity(a);
    else if (o) addOption(o.option);
  }

  // 2. Urgent enabled actions (pressing needs, active shifts).
  for (const option of index.solo.filter((o) => (o.urgency ?? 0) >= MENU_URGENT)) {
    addOption(option);
  }

  // 2.5 Spatial room & spot prioritization inside multi-room interiors (prefer current spot -> current room first).
  const place = g.world.places[g.player.location];
  const rooms = roomsOfPlace(place);
  if (place && rooms.length > 1) {
    const activeRoom = currentRoomOf(g, place.id);
    const activeSpot = currentSpotOf(g, place.id);
    if (activeRoom) {
      const inRoom = index.directNow.filter((o) => roomIdForOption(place, o) === activeRoom.id);
      const atSpot = activeSpot ? inRoom.filter((o) => spotIdForOption(place, activeRoom.id, o) === activeSpot.id) : [];
      // First pass: diverse categories right at the active spot, then active room
      for (const option of atSpot) {
        if (!usedCategories.has(option.category)) addOption(option);
      }
      for (const option of inRoom) {
        if (!usedCategories.has(option.category)) addOption(option);
      }
      // Second pass: remaining actions at this exact spot (e.g. Shower + Freshen up in Bathroom)
      for (const option of atSpot) {
        addOption(option);
      }
    }
  }

  // 3. Direct, immediately executable venue actions (preferring diverse categories first).
  for (const option of index.directNow) {
    if (!usedCategories.has(option.category)) addOption(option);
  }
  for (const option of index.directNow) {
    addOption(option);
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
