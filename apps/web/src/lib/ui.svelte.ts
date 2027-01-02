// What is open on the play screen (M14): at most one small panel (Act, a person, the place, a need) and the pause
// screen. Display state only: never saved with the world.

import { tick } from 'svelte';

export type PopKind =
  | 'act'
  | 'activity'
  | 'games'
  | 'shop'
  | 'kitchen'
  | 'bag'
  | 'storage'
  | 'furnish'
  | 'health'
  | 'train'
  | 'person'
  | 'place'
  | 'need'
  | 'state'
  | 'keys'
  | 'stats'
  | 'layout'
  | 'house';

export type HubKind = 'character' | 'settings';

export function hubForSection(section: string): HubKind {
  if (
    section === 'settings' ||
    section === 'save' ||
    section === 'display' ||
    section === 'ai' ||
    section === 'director' ||
    section === 'studio' ||
    section === 'pictures' ||
    section === 'debug' ||
    section === 'menu'
  ) {
    return 'settings';
  }
  return 'character';
}

function defaultSectionForHub(hub: HubKind): string {
  return hub === 'settings' ? 'settings' : 'me';
}

export interface Anchor {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

import {
  WORLD_VIEW_MODE_STORAGE_KEY,
  WORLD_VIEW_MODES,
  isMultiplayerSupportedMode,
  isTurnFriendlyWorldMode,
  isWalkableWorldMode,
  isWorldViewMode,
  persistWorldViewMode,
  readStoredWorldViewMode,
  viewsOfGame,
  type WorldViewMode,
  type WorldViewModeOption,
} from './world/world-view-mode';

export {
  WORLD_VIEW_MODE_STORAGE_KEY,
  WORLD_VIEW_MODES,
  isMultiplayerSupportedMode,
  isTurnFriendlyWorldMode,
  isWalkableWorldMode,
  isWorldViewMode,
  persistWorldViewMode,
  readStoredWorldViewMode,
  type WorldViewMode,
  type WorldViewModeOption,
};
export type PicturesTabKind = 'place' | 'room' | 'map' | 'person' | 'item' | 'web' | 'moment' | 'recipe' | 'station' | 'body' | 'skill' | 'pose';

export type ActivityStage =
  | { kind: 'workout'; returnToPop?: PopKind }
  | {
      kind: 'cooking';
      recipe: unknown;
      mode: 'minigame' | 'freestyle';
      sweetHalf?: number;
      onFinish?: (score: number, garnishLabel: string) => void;
      onSkipAuto?: () => void;
      returnToPop?: PopKind;
    }
  | {
      kind: 'dishwash';
      dirtyCount: number;
      hasDishwasher?: boolean;
      onScrubComplete?: () => void;
      onQuickWash?: () => void;
      returnToPop?: PopKind;
    }
  | {
      kind: 'minigame';
      spec: unknown;
      optionKey?: string;
      optionLabel?: string;
      companionId?: string;
      onComplete?: (score: number, autoCompleted: boolean) => void;
      returnToPop?: PopKind;
    }
  | {
      kind: 'cutscene';
      plan: unknown;
      activityId?: string;
      returnToPop?: PopKind;
    };

export interface Pop {
  kind: PopKind;
  /** The person (kind 'person') or the need's stat id (kind 'need'). */
  id?: string;
  /** Where it was opened from, so a desktop panel sits next to it; a phone ignores it (bottom sheet). */
  anchor?: Anchor;
  fromAct?: boolean;
  /** Act: the branch to start in, as labels from the root ("Do"). */
  path?: string[];
}

/** Below this width panels slide up from the bottom instead of sitting next to what was clicked. */
export const NARROW = '(max-width: 860px)';

class Ui {
  pop = $state<Pop | null>(null);
  /** They have hold of something in the world: these keys are about that, and not about the menus. */
  handKeys = $state.raw<readonly string[]>([]);
  /** The modal hub screen: null when closed, 'me', 'settings', or a section id. */
  pause = $state<string | null>(null);
  /** Which top-level hub is open inside the modal ('character' | 'settings'). */
  pauseHub = $state<HubKind>('character');
  /** Tactile interactive handheld pocket device overlay (Phone / Grimoire / Ledger / Commlink). */
  deviceOpen = $state(false);
  /** Active app inside the handheld overlay ('home' or app id). */
  deviceApp = $state('home');
  /** Whether wider apps (Web Browser / Stock Exchange) use expanded desktop width. */
  deviceWide = $state(false);
  /** Optional target domain when deep-linking directly into the in-game Browser (e.g. 'recipes.local'). */
  browserDomain = $state<string | null>(null);
  /** Optional target tab when deep-linking directly into Pictures & Assets. */
  picturesTab = $state<PicturesTabKind | null>(null);
  /** Full-focus interactive Activity Stage brought directly onto the main screen when clicking Start. */
  stage = $state<ActivityStage | null>(null);
  /** Playable world mode ('text' classic default, '3d', '2.5d', 'side-2d', 'top-down', or 'vn'). */
  worldViewMode = $state<WorldViewMode>(readStoredWorldViewMode());
  /** What the game being played lets you switch between. */
  views = $state.raw<readonly WorldViewMode[]>(viewsOfGame(undefined));
  /** Dismissible slide-over drawer used in non-Text full-bleed modes for story log or floorplan/town map. */
  stageDrawer = $state<'story' | 'map' | null>(null);
  /** The chat box in the world. */
  chatOpen = $state(false);
  /** HUD-less Photo Mode active on a world stage (hides global chrome). */
  photoMode = $state(false);
  /** Multiplayer join/host modal open state. */
  multiplayerOpen = $state(false);
  /** Whether the user dismissed the first-play orientation guide strip. */
  guideDismissed = $state(typeof localStorage !== 'undefined' && localStorage.getItem('lifesim.guideDismissed') === '1');
  narrow = $state(typeof matchMedia !== 'undefined' && matchMedia(NARROW).matches);
  viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1280);
  /** The element that opened the panel, to give focus back when it closes. */
  planningFromAct = $state(false);
  private planningOpener: HTMLElement | null = null;
  private activityOpener: HTMLElement | null = null;
  private opener: HTMLElement | null = null;

  constructor() {
    if (typeof matchMedia !== 'undefined') {
      const mq = matchMedia(NARROW);
      mq.addEventListener('change', () => (this.narrow = mq.matches));
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => (this.viewportWidth = window.innerWidth), { passive: true });
    }
  }

  /** The top bar has no room for pinned shortcuts (TopBar.svelte hides them at this width), so they stay in the dock. */
  get slimBar(): boolean {
    return this.viewportWidth <= 1120;
  }

  get autoShortcutCount(): number {
    if (this.narrow) return 1;
    if (this.viewportWidth >= 1760) return 6;
    if (this.viewportWidth >= 1460) return 5;
    if (this.viewportWidth >= 1180) return 4;
    return 3;
  }

  private visit = '';
  private depth = 0;
  private returning = false;

  /** Only restore panels belonging to the current play session, including browser Forward. */
  bindHistory() {
    this.visit = String(performance.now());
    const restore = (event: PopStateEvent) => {
      const entry = event.state?.lifePanel;
      const active = entry?.visit === this.visit;
      const restoreActivity = this.pop?.fromAct && entry?.pop?.kind === 'act';
      const restorePlanning = this.planningFromAct && active && !entry.pause && entry.pop?.kind === 'act';
      this.planningFromAct = !!(active && entry.pause && entry.planning);
      if (restorePlanning) void tick().then(() => this.planningOpener?.focus({ preventScroll: true }));
      this.depth = active ? entry.depth : 0;
      this.pause = active ? entry.pause : null;
      this.pauseHub = active && entry.pauseHub ? entry.pauseHub : entry?.pause ? hubForSection(entry.pause) : 'character';
      this.deviceOpen = !!(active && entry.deviceOpen);
      this.deviceApp = active && entry.deviceApp ? entry.deviceApp : 'home';
      this.deviceWide = !!(active && entry.deviceWide);
      this.pop = active ? entry.pop : null;
      this.returning = false;
      if (restoreActivity) queueMicrotask(() => this.activityOpener?.focus({ preventScroll: true }));
      if (!this.depth) {
        const opener = this.opener;
        this.opener = null;
        // Wait for the native pause dialog to release the world before returning focus.
        void tick().then(() => {
          if (!this.depth && opener?.isConnected) opener.focus({ preventScroll: true });
        });
      }
    };
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('popstate', restore);
      this.pop = null;
      this.pause = null;
      this.deviceOpen = false;
      this.deviceApp = 'home';
      this.deviceWide = false;
      this.opener = null;
      this.activityOpener = null;
      this.planningFromAct = false;
      this.planningOpener = null;
      this.depth = 0;
      this.returning = false;
      this.photoMode = false;
    };
  }

  private push(
    pop: Pop | null,
    pause: string | null,
    pauseHub: HubKind = this.pauseHub,
    device: { open: boolean; app?: string; wide?: boolean } = { open: false, app: 'home', wide: false },
  ) {
    if (this.returning) return;
    const entry = {
      visit: this.visit,
      depth: this.depth + 1,
      planning: this.planningFromAct,
      pop: $state.snapshot(pop),
      pause,
      pauseHub,
      deviceOpen: device.open,
      deviceApp: device.app ?? 'home',
      deviceWide: !!device.wide,
    };
    history.pushState({ ...history.state, lifePanel: entry }, '');
    this.depth = entry.depth;
    this.pop = pop;
    this.pause = pause;
    this.pauseHub = pauseHub;
    this.deviceOpen = device.open;
    this.deviceApp = device.app ?? 'home';
    this.deviceWide = !!device.wide;
  }

  back(steps = 1) {
    if (this.depth && steps > 0 && !this.returning) {
      this.returning = true;
      history.go(-Math.min(steps, this.depth));
    }
  }

  open(kind: PopKind, from?: HTMLElement | null, extra: Omit<Pop, 'kind' | 'anchor'> = {}) {
    // Clicking what opened it closes it again.
    if (this.pop?.kind === kind && this.pop.id === extra.id && !extra.path) return this.close();
    if (!this.depth) this.opener = from ?? (document.activeElement as HTMLElement | null);
    const r = from?.getBoundingClientRect();
    const fromAct = kind === 'activity' && this.pop?.kind === 'act';
    if (fromAct) this.activityOpener = from ?? null;
    const pop = {
      kind,
      id: extra.id,
      ...(fromAct ? { fromAct, path: this.pop?.path } : {}),
      anchor: r ? { top: r.top, left: r.left, bottom: r.bottom, right: r.right } : undefined,
    };
    this.push(pop, null);
    for (const label of extra.path ?? []) this.enterBranch(label);
  }

  openCategory(category: string, from: HTMLElement) {
    this.open('act', from);
    this.enterBranch('Do', category);
  }

  enterBranch(...labels: string[]) {
    if (this.pop?.kind === 'act') this.push({ ...this.pop, path: [...(this.pop.path ?? []), ...labels] }, null);
  }

  dismiss() {
    if (this.pop?.fromAct) this.back();
    else this.close();
  }

  close() {
    if (this.pop) this.back(this.depth);
  }

  openPlanning(section: string, from: HTMLElement) {
    this.planningOpener = from;
    this.planningFromAct = true;
    this.openPause(section, from);
  }

  openHub(hub: HubKind, section?: string, from?: HTMLElement) {
    const targetSection = section ?? defaultSectionForHub(hub);
    if (!this.depth) this.opener = from ?? (document.activeElement as HTMLElement | null);
    if (this.pause) from?.focus({ preventScroll: true });
    this.push(null, targetSection, hub);
  }

  openPause(section = 'settings', from?: HTMLElement) {
    if (section === 'home') {
      this.openDevice('home', from);
      return;
    }
    this.openHub(hubForSection(section), section, from);
  }

  openDevice(app = 'home', from?: HTMLElement) {
    if (!this.depth) this.opener = from ?? (document.activeElement as HTMLElement | null);
    this.push(null, null, this.pauseHub, { open: true, app, wide: app === 'web' || app === 'markets' });
  }

  setDeviceApp(app: string) {
    if (!this.deviceOpen) {
      this.openDevice(app);
      return;
    }
    if (app === this.deviceApp) return;
    this.push(null, null, this.pauseHub, { open: true, app, wide: app === 'web' || app === 'markets' });
  }

  closeDevice() {
    if (this.deviceOpen) this.back(this.depth);
  }

  openBrowser(domain: string, from?: HTMLElement) {
    this.browserDomain = domain;
    this.openDevice('web', from);
  }

  openPictures(tab: PicturesTabKind = 'room', from?: HTMLElement) {
    this.picturesTab = tab;
    this.openPause('pictures', from);
  }

  /** Hands-on activities play out in the world where there is one to walk around in; Text and VN get their own screen. */
  get stageInWorld(): boolean {
    return !!this.stage && this.stage.kind !== 'cutscene' && isWalkableWorldMode(this.worldViewMode);
  }

  openStage(next: ActivityStage) {
    this.stage = next;
  }

  closeStage() {
    this.stage = null;
  }

  /**
   * A game starts, loads or (with nothing) closes. A game that names its views opens a new life in the main one; what
   * the player likes to use elsewhere is remembered.
   */
  offerViews(named?: readonly string[], fresh = false) {
    this.views = viewsOfGame(named);
    const liked = readStoredWorldViewMode();
    const limited = this.views.length < WORLD_VIEW_MODES.length;
    this.worldViewMode = (limited && fresh) || !this.views.includes(liked) ? this.views[0]! : liked;
    if (this.worldViewMode === 'text') this.stageDrawer = null;
  }

  setWorldViewMode(mode: WorldViewMode) {
    if (!isWorldViewMode(mode) || !this.views.includes(mode)) return;
    this.worldViewMode = mode;
    if (mode === 'text') this.stageDrawer = null;
    persistWorldViewMode(mode);
  }

  toggleStageDrawer(tab: 'story' | 'map') {
    this.stageDrawer = this.stageDrawer === tab ? null : tab;
  }

  closeStageDrawer() {
    this.stageDrawer = null;
  }

  openMultiplayer() {
    this.multiplayerOpen = true;
  }

  closeMultiplayer() {
    this.multiplayerOpen = false;
  }

  closePause() {
    this.back(this.depth);
  }

  dismissGuide() {
    this.guideDismissed = true;
    try {
      localStorage.setItem('lifesim.guideDismissed', '1');
    } catch {
      /* session only */
    }
  }
}

export const ui = new Ui();
// For the end-to-end tests, like `lifesim.session`.
Object.assign(((globalThis as { lifesim?: object }).lifesim ??= {}), { ui });
