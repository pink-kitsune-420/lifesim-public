// Unified, setting-free action index shared across the Desktop Actions Rail, Bottom Dock,
// Unified Command/Action Drawer, Resident Sheet, and Place overview.

import { branchAt, buildTree, leavesOf, scoreOption, searchTree, stem, TREE, wordsOf, type ActBranch, type ActLeaf, type Found } from './act';
import type { ActionOption, Game } from './game';
import { buildMenu, MENU_URGENT } from './menu';
import { SLOTS, type RenderedPanel, type ResolvedHubSection, type SharedActivity } from './ui';

export type LocalItem = { kind: 'option'; option: ActionOption; label: string; note?: string } | { kind: 'activity'; activity: SharedActivity };

export interface LocalGroup {
  label: string;
  branch: ActBranch;
  items: LocalItem[];
  blocked: ActionOption[];
  enabledCount: number;
  blockedCount: number;
}

export interface LocalCategory {
  label: string;
  branch: ActBranch;
  items: LocalItem[];
  groups: LocalGroup[];
  blocked: ActionOption[];
  panels: RenderedPanel[];
  enabledCount: number;
  blockedCount: number;
  totalCount: number;
}

export interface ResidentActionItem {
  label: string;
  note?: string;
  timeLabel?: string;
  option: ActionOption;
}

export interface PersonActionIndex {
  who: string;
  name: string;
  known: boolean;
  branch: ActBranch;
  primary?: ActionOption;
  quick: ActLeaf[];
  boards: { label: string; option: ActionOption }[];
  shared: ResidentActionItem[];
  groups: { label: string; items: ResidentActionItem[] }[];
  blocked: ResidentActionItem[];
}

export interface TravelDestination {
  label: string;
  district: string;
  note?: string;
  closed: boolean;
  option: ActionOption;
}

export interface ActionSearchResult {
  options: Found[];
  activities: SharedActivity[];
  sections: ResolvedHubSection[];
}

export interface ActionIndex {
  options: ActionOption[];
  tree: ActBranch;
  catalog: ActBranch;
  activities: SharedActivity[];
  categoryPanels: RenderedPanel[];
  sharedByBranch: Map<ActBranch, SharedActivity[]>;
  blockedByBranch: Map<ActBranch, ActionOption[]>;
  localCategories: LocalCategory[];
  notYet: ActionOption[];
  solo: ActionOption[];
  urgent: ActionOption[];
  directNow: ActionOption[];
  nearbyPlaces: TravelDestination[];
  districts: ActBranch[];
  people: PersonActionIndex[];
  hubSections: ResolvedHubSection[];
  search(query: string): ActionSearchResult;
}

const byPriority = (
  a: { priority?: number; urgency?: number; minutes: number; label: string },
  b: { priority?: number; urgency?: number; minutes: number; label: string },
) => (a.priority ?? 50) - (b.priority ?? 50) || (b.urgency ?? 0) - (a.urgency ?? 0) || a.minutes - b.minutes || a.label.localeCompare(b.label);

/**
 * Build a single unified index of everything the player can do right now—local actions, shared activities,
 * nearby travel, present residents, and searchable Life Hub sections—without any setting-specific assumptions.
 */
export function buildActionIndex(game: Game, order: string[] = []): ActionIndex {
  const options = game.options();
  const viewer = game.player.id;
  const activities = game.panels(SLOTS.activities, { viewer }).flatMap((p) => p.blocks.flatMap((b) => (b.type === 'activities' ? b.choices : [])));
  const alternate = options.filter((o) => o.listed && game.content.actions.get(o.actionId)?.searchOnly);
  const browseOptions = alternate.length ? options.filter((o) => !alternate.includes(o)) : options;
  const tree = buildTree(game, browseOptions, order);
  const local = branchAt(tree, [TREE.do]).node;
  const categoryPanels = game.panels(SLOTS.actionCategory, { viewer });

  function ensureBranch(parent: ActBranch, label: string): ActBranch {
    const existing = parent.children.find((n) => n.kind === 'branch' && n.label === label);
    if (existing?.kind === 'branch') return existing;
    const branch: ActBranch = { kind: 'branch', label, children: [] };
    parent.children.push(branch);
    return branch;
  }

  for (const panel of categoryPanels) if (panel.title) ensureBranch(local, panel.title);

  const blockedByBranch = new Map<ActBranch, ActionOption[]>();
  for (const option of browseOptions) {
    if (!option.listed || option.target || option.category === 'Travel') continue;
    const group = game.content.actions.get(option.actionId)?.menuGroup;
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

  const categoryOrder = [...order, ...categoryPanels.flatMap((p) => (p.title ? [p.title] : []))];
  const rank = (label: string) => {
    const i = categoryOrder.indexOf(label);
    if (i >= 0) return i;
    return label.startsWith(`${TREE.notYet} (`) ? categoryOrder.length + 1 : categoryOrder.length;
  };
  local.children.sort((a, b) => rank(a.label) - rank(b.label) || a.label.localeCompare(b.label));

  // Build structured LocalCategory views (excluding the aggregate Not yet branch).
  const notYetBranch = local.children.find((n): n is ActBranch => n.kind === 'branch' && n.label.startsWith(`${TREE.notYet} (`));
  const notYet = notYetBranch ? leavesOf(notYetBranch).map((f) => f.leaf.option) : [];

  const localCategories: LocalCategory[] = [];
  for (const child of local.children) {
    if (child.kind !== 'branch' || child === notYetBranch) continue;
    const directOptions = child.children
      .filter((n): n is ActLeaf => n.kind === 'leaf')
      .map((l) => l.option)
      .sort(byPriority)
      .map((option): LocalItem => ({ kind: 'option', option, label: option.label, note: option.note }));
    const directShared = (sharedByBranch.get(child) ?? []).map((activity): LocalItem => ({ kind: 'activity', activity }));
    const items: LocalItem[] = [...directOptions, ...directShared];
    const groups: LocalGroup[] = [];
    for (const sub of child.children) {
      if (sub.kind !== 'branch') continue;
      const gOpts = sub.children
        .filter((n): n is ActLeaf => n.kind === 'leaf')
        .map((l) => l.option)
        .sort(byPriority)
        .map((option): LocalItem => ({ kind: 'option', option, label: option.label, note: option.note }));
      const gShared = (sharedByBranch.get(sub) ?? []).map((activity): LocalItem => ({ kind: 'activity', activity }));
      const gBlocked = blockedByBranch.get(sub) ?? [];
      const gItems: LocalItem[] = [...gOpts, ...gShared];
      groups.push({
        label: sub.label,
        branch: sub,
        items: gItems,
        blocked: gBlocked,
        enabledCount: gItems.length,
        blockedCount: gBlocked.length,
      });
    }
    const blocked = blockedByBranch.get(child) ?? [];
    const panels = categoryPanels.filter((p) => p.title === child.label);
    const enabledCount = items.length + groups.reduce((n, g) => n + g.enabledCount, 0);
    const blockedCount = blocked.length + groups.reduce((n, g) => n + g.blockedCount, 0);
    localCategories.push({
      label: child.label,
      branch: child,
      items,
      groups,
      blocked,
      panels,
      enabledCount,
      blockedCount,
      totalCount: enabledCount + blockedCount,
    });
  }

  // Catalog includes searchOnly alternatives for Action Search and pin resolution.
  const catalog: ActBranch = alternate.length
    ? {
        ...tree,
        children: [
          ...tree.children,
          ...alternate.map((option) => ({
            kind: 'leaf' as const,
            label: option.label,
            note: option.note,
            option,
          })),
        ],
      }
    : tree;

  // Travel: districts and flat top 4 nearest open destinations.
  const goBranch = branchAt(tree, [TREE.go]).node;
  const districts = goBranch.children.filter((n): n is ActBranch => n.kind === 'branch');
  const allDestinations: TravelDestination[] = [];
  for (const district of districts) {
    for (const node of district.children) {
      if (node.kind !== 'leaf') continue;
      const trip = node.option.data as { closed?: boolean } | undefined;
      allDestinations.push({
        label: node.label,
        district: district.label,
        note: node.note,
        closed: !!trip?.closed,
        option: node.option,
      });
    }
  }
  const nearbyPlaces = allDestinations
    .filter((d) => d.option.enabled)
    .sort((a, b) => Number(a.closed) - Number(b.closed) || a.option.minutes - b.option.minutes || a.label.localeCompare(b.label))
    .slice(0, 4);

  // People: unified per-resident action index driven by ActionOption.primary & ActionOption.priority.
  const byKey = new Map(options.map((o) => [o.key, o]));
  const peopleBranch = branchAt(tree, [TREE.people]).node;
  const people: PersonActionIndex[] = [];
  for (const branch of peopleBranch.children) {
    if (branch.kind !== 'branch' || !branch.who) continue;
    const who = branch.who;
    const known = !!game.rel(viewer, who).flags.knowsName;
    const listedLeaves = leavesOf(branch).map((f) => f.leaf);
    const primary = listedLeaves.find((l) => l.option.primary)?.option;
    const boards = activities.flatMap((a) => {
      const shortcut = a.boardShortcut;
      if (!shortcut || !a.companions.some((c) => c.who === who)) return [];
      const option = options.find((o) => o.actionId === shortcut.action && o.target === who);
      return option ? [{ label: shortcut.label, option }] : [];
    });
    const boardKeys = new Set(boards.map((b) => b.option.key));
    const quick = listedLeaves
      .filter((l) => l.option.enabled && !boardKeys.has(l.option.key))
      .sort((a, b) => byPriority(a.option, b.option))
      .slice(0, 4);

    const groupMap = new Map<string, ResidentActionItem[]>();
    const blocked: ResidentActionItem[] = [];
    const seen = new Set<string>();
    const addItem = (groupLabel: string, item: ResidentActionItem) => {
      if (seen.has(item.option.key)) return;
      seen.add(item.option.key);
      if (!item.option.enabled) {
        blocked.push(item);
        return;
      }
      groupMap.set(groupLabel, [...(groupMap.get(groupLabel) ?? []), item]);
    };

    const shared: ResidentActionItem[] = [];
    for (const activity of activities) {
      const choice = activity.companions.find((c) => c.who === who);
      const option = choice && byKey.get(choice.key);
      if (!option) continue;
      const item: ResidentActionItem = {
        label: activity.label,
        note: activity.price,
        timeLabel: activity.timeLabel,
        option,
      };
      if (option.enabled) shared.push(item);
      addItem('Shared activities', item);
    }
    for (const leaf of listedLeaves) {
      addItem(leaf.option.category, {
        label: leaf.label,
        note: leaf.note ?? leaf.option.note,
        option: leaf.option,
      });
    }
    const groups = [...groupMap.entries()].map(([label, items]) => ({
      label,
      items: items.sort((a, b) => byPriority(a.option, b.option)),
    }));
    people.push({ who, name: branch.label, known, branch, primary, quick, boards, shared, groups, blocked });
  }

  // Solo / urgent / direct-now actions for the Dock and top suggestions.
  const menu = buildMenu(browseOptions, order);
  const solo = menu.now;
  const urgent = solo.filter((o) => (o.urgency ?? 0) >= MENU_URGENT);
  const enabledLocal = browseOptions
    .filter((o) => o.listed && !o.target && o.category !== 'Travel' && o.enabled && (o.urgency ?? 0) >= 0)
    .sort((a, b) => {
      const ua = (a.urgency ?? 0) >= MENU_URGENT ? 1 : 0;
      const ub = (b.urgency ?? 0) >= MENU_URGENT ? 1 : 0;
      if (ua !== ub) return ub - ua;
      if (ua) return (b.urgency ?? 0) - (a.urgency ?? 0);
      const ra = rank(a.category);
      const rb = rank(b.category);
      if (ra !== rb) return ra - rb;
      return byPriority(a, b);
    });
  const directNow: ActionOption[] = [];
  for (const o of [...urgent, ...enabledLocal]) {
    if (!directNow.some((x) => x.key === o.key)) directNow.push(o);
    if (directNow.length >= 6) break;
  }

  const hubSections = game.hubSections();

  function search(query: string): ActionSearchResult {
    const typed = wordsOf(query);
    if (!typed.length) return { options: [], activities: [], sections: [] };
    const matchedOptions = searchTree(game, catalog, query);
    const matchedActivities = activities.filter((a) => {
      const option = options.find((o) => o.key === a.companions[0]?.key);
      return option && scoreOption(game, option, typed, [a.label, a.menuCategory ?? 'Together', 'Shared activities']) > 0;
    });
    const stemmed = typed.map(stem);
    const matchedSections = hubSections.filter((s) => {
      const hay = new Set([...wordsOf(s.label), ...wordsOf(s.summary), ...s.keywords].map(stem));
      return stemmed.some((w) => hay.has(w));
    });
    return { options: matchedOptions, activities: matchedActivities, sections: matchedSections };
  }

  return {
    options,
    tree,
    catalog,
    activities,
    categoryPanels,
    sharedByBranch,
    blockedByBranch,
    localCategories,
    notYet,
    solo,
    urgent,
    directNow,
    nearbyPlaces,
    districts,
    people,
    hubSections,
    search,
  };
}
