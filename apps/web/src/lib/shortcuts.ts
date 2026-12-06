import { buildMenu, buildTree, MENU_URGENT, SLOTS, type ActionOption, type Game, type SharedActivity } from '@lifesim/engine';
import { MENU_ORDER } from '@lifesim/bundled';
import { resolvePins } from './pins';

export type Shortcut = { activity: SharedActivity } | { option: ActionOption };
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

export function actionView(g: Game, pins: string[], placement: 'dock' | 'scene') {
  const options = g.options();
  const activities = g
    .panels(SLOTS.activities, { viewer: g.player.id })
    .flatMap((p) => p.blocks.flatMap((b) => (b.type === 'activities' ? b.choices : [])));
  const tree = buildTree(g, options, MENU_ORDER);
  const regular = pins.length ? resolvePins(tree, pins) : [];
  const shortcuts: Shortcut[] = [];
  function add(choice: Shortcut) {
    if (
      'option' in choice
        ? shortcuts.some((s) => 'option' in s && s.option.key === choice.option.key)
        : shortcuts.some((s) => 'activity' in s && s.activity.id === choice.activity.id)
    )
      return;
    shortcuts.push(choice);
  }
  for (const pin of pins) {
    const a = activities.find((a) => a.id === pinnedActivity(pin)?.id);
    const o = regular.find((p) => p.id === pin);
    if (a?.companions.some((c) => c.enabled)) add({ activity: a });
    else if (o) add({ option: o.option });
  }
  // Routine venue actions come ahead of job applications. Urgent shifts and needs still win.
  const solo = buildMenu(options, ['Order', 'Needs', ...MENU_ORDER.filter((c) => c !== 'Order' && c !== 'Needs')]).now;
  for (const option of solo.filter((o) => (o.urgency ?? 0) >= MENU_URGENT)) add({ option });
  const shared = placement === 'dock' ? activities.filter((a) => a.companions.some((c) => c.enabled)) : [];
  if (shared[0] && !shortcuts.some((s) => 'activity' in s)) add({ activity: shared[0] });
  if (solo[0]) add({ option: solo[0] });
  for (const activity of shared) add({ activity });
  for (const option of solo) add({ option });
  const practiceIds = new Set(activities.map((a) => a.soloAction).filter(Boolean));
  const practice = options.filter((o) => o.listed && o.enabled && practiceIds.has(o.actionId) && !solo.some((s) => s.key === o.key));
  return { options, tree, activities, shortcuts, solo, localChoices: [...solo, ...practice] };
}
