// What is open on the play screen (M14): at most one small panel (Act, a person, the place, a need) and the pause
// screen. Display state only: never saved with the world.

export type PopKind = 'act' | 'person' | 'place' | 'need' | 'keys' | 'stats' | 'layout';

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
      this.depth = active ? entry.depth : 0;
      this.pause = active ? entry.pause : null;
      this.pop = active ? entry.pop : null;
      this.returning = false;
      if (!this.depth && this.opener?.isConnected) this.opener.focus({ preventScroll: true });
      if (!this.depth) this.opener = null;
    };
    window.addEventListener('popstate', restore);
    return () => {
      window.removeEventListener('popstate', restore);
      this.pop = null;
      this.pause = null;
      this.opener = null;
      this.depth = 0;
      this.returning = false;
    };
  }

  private push(pop: Pop | null, pause: string | null) {
    if (this.returning) return;
    const entry = { visit: this.visit, depth: this.depth + 1, pop: $state.snapshot(pop), pause };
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
    const pop = { kind, id: extra.id, anchor: r ? { top: r.top, left: r.left, bottom: r.bottom, right: r.right } : undefined };
    this.push(pop, null);
    for (const label of extra.path ?? []) this.enterBranch(label);
  }

  enterBranch(label: string) {
    if (this.pop?.kind === 'act') this.push({ ...this.pop, path: [...(this.pop.path ?? []), label] }, null);
  }

  close() {
    if (this.pop) this.back(this.depth);
  }

  openPause(section = 'home') {
    if (!this.depth) this.opener = document.activeElement as HTMLElement | null;
    this.push(null, section);
  }

  closePause() {
    this.back(this.depth);
  }
}

export const ui = new Ui();
