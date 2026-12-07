// What is open on the play screen (M14): at most one small panel (Act, a person, the place, a need) and the pause
// screen. Display state only: never saved with the world.

import { tick } from 'svelte';

export type PopKind = 'act' | 'activity' | 'games' | 'person' | 'place' | 'need' | 'keys' | 'stats' | 'layout';

export interface Anchor {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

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
  /** The pause screen: null when closed, 'home', or a section id. */
  pause = $state<string | null>(null);
  narrow = $state(typeof matchMedia !== 'undefined' && matchMedia(NARROW).matches);
  /** The element that opened the panel, to give focus back when it closes. */
  planningFromAct = $state(false);
  private planningOpener: HTMLElement | null = null;
  private activityOpener: HTMLElement | null = null;
  private opener: HTMLElement | null = null;

  constructor() {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia(NARROW);
    mq.addEventListener('change', () => (this.narrow = mq.matches));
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
      this.opener = null;
      this.activityOpener = null;
      this.planningFromAct = false;
      this.planningOpener = null;
      this.depth = 0;
      this.returning = false;
    };
  }

  private push(pop: Pop | null, pause: string | null) {
    if (this.returning) return;
    const entry = { visit: this.visit, depth: this.depth + 1, planning: this.planningFromAct, pop: $state.snapshot(pop), pause };
    history.pushState({ ...history.state, lifePanel: entry }, '');
    this.depth = entry.depth;
    this.pop = pop;
    this.pause = pause;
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

  openPause(section = 'home', from?: HTMLElement) {
    if (!this.depth) this.opener = from ?? (document.activeElement as HTMLElement | null);
    // Touch browsers can activate a button without focusing it. Preserve the same return path.
    if (this.pause) from?.focus({ preventScroll: true });
    this.push(null, section);
  }

  closePause() {
    this.back(this.depth);
  }
}

export const ui = new Ui();
