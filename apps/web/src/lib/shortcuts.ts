import {
  branchAt,
  buildMenu,
  buildTree,
  MENU_URGENT,
  SLOTS,
  type ActBranch,
  type ActionOption,
  type Game,
  type SharedActivity,
} from '@lifesim/engine';
import { MENU_ORDER } from '@lifesim/bundled';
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

export function actionView(g: Game, pins: string[], placement: 'dock' | 'scene') {
  const options = g.options();
  const activities = g
    .panels(SLOTS.activities, { viewer: g.player.id })
    .flatMap((p) => p.blocks.flatMap((b) => (b.type === 'activities' ? b.choices : [])));
  const alternate = options.filter((o) => o.listed && g.content.actions.get(o.actionId)?.searchOnly);
  const browseOptions = alternate.length ? options.filter((o) => !alternate.includes(o)) : options;
  const tree = buildTree(g, browseOptions, MENU_ORDER);
  const local = branchAt(tree, ['Do']).node;
  const panels = g.panels(SLOTS.actionCategory, { viewer: g.player.id });
  function ensureBranch(parent: ActBranch, label: string): ActBranch {
    const existing = parent.children.find((n) => n.kind === 'branch' && n.label === label);
    if (existing?.kind === 'branch') return existing;
    const branch: ActBranch = { kind: 'branch', label, children: [] };
    parent.children.push(branch);
    return branch;
  }
  for (const panel of panels) if (panel.title) ensureBranch(local, panel.title);
  const blockedByBranch = new Map<ActBranch, ActionOption[]>();
  for (const option of browseOptions) {
    if (!option.listed || option.target || option.category === 'Travel') continue;
    const group = g.content.actions.get(option.actionId)?.menuGroup;
    if (!group && option.enabled) continue;
    const category = ensureBranch(local, option.category);
    const target = group ? ensureBranch(category, group) : category;
    if (!option.enabled) {
      blockedByBranch.set(target, [...(blockedByBranch.get(target) ?? []), option]);
    } else {
      const index = category.children.findIndex((n) => n.kind === 'leaf' && n.option.key === option.key);
      if (index >= 0) target.children.push(...category.children.splice(index, 1));
    }
  }
  const sharedByBranch = new Map<ActBranch, SharedActivity[]>();
  for (const activity of activities) {
    const category = ensureBranch(local, activity.menuCategory ?? 'Together');
    const target = activity.menuGroup ? ensureBranch(category, activity.menuGroup) : category;
    sharedByBranch.set(target, [...(sharedByBranch.get(target) ?? []), activity]);
  }
  const categoryOrder = ['Order', ...panels.flatMap((p) => (p.title ? [p.title] : [])), ...MENU_ORDER];
  const rank = (label: string) => {
    const i = categoryOrder.indexOf(label);
    if (i >= 0) return i;
    return label.startsWith('Not yet (') ? categoryOrder.length + 1 : categoryOrder.length;
  };
  local.children.sort((a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label));
  const catalog: ActBranch = alternate.length
    ? {
        ...tree,
        children: [
          ...tree.children,
          ...alternate.map((option) => ({
            kind: 'leaf' as const,
            label: option.label,
            option,
          })),
        ],
      }
    : tree;
  const regular = pins.length ? resolvePins(catalog, pins) : [];
  const shortcuts: Shortcut[] = [];
  const represented = new Set<string>();
  function add(choice: Shortcut, category: string) {
    shortcuts.push(choice);
    represented.add(category);
  }
  for (const pin of pins) {
    const a = activities.find((a) => a.id === pinnedActivity(pin)?.id);
    const o = regular.find((p) => p.id === pin);
    if (a?.companions.some((c) => c.enabled)) add({ activity: a }, a.menuCategory ?? 'Together');
    else if (o) add({ option: o.option }, o.option.category);
  }
  // Routine venue actions come ahead of job applications. Urgent shifts and needs still win.
  const solo = buildMenu(browseOptions, ['Order', 'Needs', ...MENU_ORDER.filter((c) => c !== 'Order' && c !== 'Needs')]).now;
  for (const option of solo.filter((o) => (o.urgency ?? 0) >= MENU_URGENT)) {
    if (!shortcuts.some((s) => 'option' in s && s.option.key === option.key)) add({ option }, option.category);
  }
  function suggestCategory(category: string, label = category + '…') {
    if (!represented.has(category)) add({ category, label }, category);
  }
  if (solo[0]) suggestCategory(solo[0].category);
  for (const panel of panels) if (panel.title && panel.shortcutLabel) suggestCategory(panel.title, panel.shortcutLabel);
  if (placement === 'dock') {
    for (const a of activities) if (a.companions.some((c) => c.enabled)) suggestCategory(a.menuCategory ?? 'Together');
  }
  for (const option of solo) suggestCategory(option.category);
  return { options, tree, catalog, activities, shortcuts, solo, panels, sharedByBranch, blockedByBranch };
}
