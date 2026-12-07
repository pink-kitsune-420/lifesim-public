/// <reference types="vite/client" />
import type { Game } from '@lifesim/engine';
import { providerFor } from '@lifesim/bundled';

const localDevelopment = import.meta.env.DEV && typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const key = 'lifesim.play-observer.v1.' + (localDevelopment ? 'dev' : 'opt-in');
const maxChars = 1_000_000;
function read(suffix: string) {
  try {
    return sessionStorage.getItem(key + suffix);
  } catch {
    return null;
  }
}
function write(suffix: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key + suffix);
    else sessionStorage.setItem(key + suffix, value);
    return true;
  } catch {
    return false;
  }
}
function safeValue(field: string, value: unknown) {
  if (/^(api[-_]?key|authorization|password|secret|access[-_]?token|token|pairing[-_]?code|endpoint|baseUrl)$/i.test(field)) return '[omitted]';
  if (typeof value === 'string' && /^data:(image|audio|video)\//.test(value)) return '[media omitted]';
  return value;
}

export const timingLabels = {
  'timing.board.move': 'Tap to board update',
  'timing.board.reply': 'Opponent reply',
  'timing.autosave': 'Autosave',
} as const;
type TimingKind = keyof typeof timingLabels;

class PlayObserver {
  latestTimings = $state<Partial<Record<TimingKind, number>>>({});
  private visibilityChanges = 0;
  enabled = $state(read('.enabled') === 'yes');
  count = $state(0);
  notice = $state('');
  dialogue = $state.raw<{ by: string; source: string; text: string }[]>([]);
  private rows: string[] = [];

  private remember(row: { kind: string; data?: { ms?: number; type?: string; data?: { line?: { by?: string; source?: string; text?: string } } } }) {
    if (Object.hasOwn(timingLabels, row.kind) && typeof row.data?.ms === 'number')
      this.latestTimings = { ...this.latestTimings, [row.kind]: row.data.ms };
    if (row.kind !== 'event' || row.data?.type !== 'talk.line') return;
    const line = row.data.data?.line;
    if (typeof line?.text === 'string')
      this.dialogue = [...this.dialogue.slice(-11), { by: line.by ?? '', source: line.source ?? '', text: line.text }];
  }
  private chars = 0;
  private game: Game | null = null;
  private release: (() => void)[] = [];
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const saved = read('.records');
    if (saved && saved.length <= maxChars) {
      try {
        const rows: unknown = JSON.parse(saved);
        if (Array.isArray(rows) && rows.every((r, i) => r && r.id === i + 1 && typeof r.kind === 'string')) {
          rows.forEach((row) => this.remember(row));
          this.rows = rows.map((row) => JSON.stringify(row));
          this.count = this.rows.length;
          this.chars = saved.length;
        }
      } catch {
        /* A damaged audit file never blocks loading a life. */
      }
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.flush());
      document.addEventListener('visibilitychange', () => {
        this.visibilityChanges++;
        if (document.hidden) this.flush();
      });
    }
  }

  private flush() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!write('.records', '[' + this.rows.join(',') + ']')) this.notice = 'Tab storage is unavailable. Download this session before leaving.';
  }

  record(kind: string, data: unknown) {
    if (!this.enabled) return;
    const id = this.rows.length + 1;
    const row = JSON.stringify({ id, at: Date.now(), minute: this.game?.world.time, kind, data }, safeValue);
    if (this.chars + row.length + 2 > maxChars) {
      this.setEnabled(false);
      this.notice = 'Recording stopped at the size limit. Download this session, then clear it to start another.';
      return;
    }
    this.rows.push(row);
    if (Object.hasOwn(timingLabels, kind) || (kind === 'event' && (data as { type?: string })?.type === 'talk.line')) this.remember(JSON.parse(row));
    this.chars += row.length + 2;
    this.count = id;
    this.timer ??= setTimeout(() => this.flush(), 250);
    return id;
  }

  setEnabled(on: boolean) {
    if (this.enabled === on) return;
    this.enabled = on;
    write('.enabled', on ? 'yes' : 'no');
    this.bind(this.game);
    if (!on) this.flush();
  }

  bind(game: Game | null) {
    this.generation++;
    for (const off of this.release) off();
    this.release = [];
    this.game = game;
    if (!this.enabled) return;
    if (!game) {
      this.record('title', {});
      return;
    }
    // The checkpoint is exactly the state on entry, also when observation starts mid-life.
    this.record('checkpoint', { world: game.world, rng: game.rng.snapshot(), lastEvent: game.log.at(-1)?.seq ?? 0 });
    if (!this.enabled) return;
    this.release.push(
      game.onEvent((event) => {
        this.record('event', event);
      }),
    );
    const off = providerFor(game.content)?.observeRequests?.((purpose) => {
      const request = this.record('ai.request', { purpose, actionKey: game.pending?.key, target: game.pending?.target });
      return (r) => {
        this.record(
          'ai.response',
          r.ok
            ? { request, purpose, ok: true, model: r.model, ms: r.ms, text: r.text, usage: r.usage, repaired: r.repaired }
            : { request, purpose, ok: false, error: r.error.kind, ms: r.ms, text: r.text },
        );
      };
    });
    if (off) this.release.push(off);
  }

  /** Discard spans crossing a hidden tab, a changed life or a different recording. */
  timing(game: Game | null) {
    if (!this.enabled || !game || this.game !== game || document.hidden) return;
    const epoch = this.generation,
      visibility = this.visibilityChanges;
    return (kind: TimingKind, start: number, end = performance.now()) => {
      if (this.enabled && epoch === this.generation && visibility === this.visibilityChanges && !document.hidden)
        this.record(kind, { ms: Math.max(0, Math.round((end - start) * 10) / 10) });
    };
  }

  action(game: Game, key: string, input: string | undefined, invited: boolean | undefined, automatic: boolean) {
    if (!this.enabled || game !== this.game) return;
    const epoch = this.generation;
    const action = this.record('action', { key, input, invited, automatic });
    return (result: { ok: boolean; reason?: string; minutes?: number }) => {
      if (this.enabled && epoch === this.generation)
        this.record('action.result', { action, ok: result.ok, reason: result.reason, minutes: result.minutes, rng: game.rng.snapshot() });
    };
  }

  clear() {
    this.setEnabled(false);
    this.flush();
    this.rows = [];
    this.dialogue = [];
    this.latestTimings = {};
    this.count = 0;
    this.chars = 0;
    this.notice = '';
    write('.records', null);
  }

  download() {
    const data = new Blob(['{"format":"lifesim-play-observer","version":1,"records":[', this.rows.join(','), ']}'], { type: 'application/json' });
    const url = URL.createObjectURL(data),
      a = document.createElement('a');
    a.href = url;
    a.download = 'lifesim-play-observer-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const observer = new PlayObserver();

/** Semantic input inside the game. Only explicitly marked gameplay fields expose their written contents. */
export function observeControls(root: HTMLElement) {
  const controller = new AbortController();
  const events = ['click', 'input', 'change', 'keydown', 'focusin', 'pointerup', 'scrollend'];
  for (const type of events)
    root.addEventListener(
      type,
      (event) => {
        if (!observer.enabled || !(event.target instanceof Element)) return;
        const target = event.target;
        if (target.closest('[data-observer-private],input[type=password],input[type=file]')) return;
        const control = target.closest<HTMLElement>('button,input,select,textarea,summary,a,[role=button],[role=radio],[contenteditable=true]');
        if (!control && type !== 'scrollend') return;
        const field = control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement;
        const name =
          control?.getAttribute('aria-label') ||
          control?.dataset.observeText ||
          control?.id ||
          control?.getAttribute('name') ||
          (field ? 'field' : control?.textContent?.trim().slice(0, 160));
        const scope = target.closest('[data-panel],[data-window],[role=dialog]');
        const panel = scope?.getAttribute('data-panel') ?? scope?.getAttribute('data-window') ?? scope?.getAttribute('aria-label');
        if (type === 'keydown') {
          const e = event as KeyboardEvent;
          if (
            e.ctrlKey ||
            e.metaKey ||
            e.altKey ||
            !/^(Tab|Enter|Escape|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown| |[1-9aApP?])$/.test(e.key)
          )
            return;
          if (field && e.key.length === 1) return;
          observer.record('ui.key', { name, panel, key: e.key, shift: e.shiftKey });
          return;
        }
        if (type === 'pointerup') {
          if (!control?.matches('.handle,.resize')) return;
          const e = event as PointerEvent;
          observer.record('ui.drag-end', { name, panel, x: e.clientX, y: e.clientY });
          return;
        }
        if (type === 'scrollend') {
          if (target.scrollHeight > target.clientHeight) observer.record('ui.scroll', { panel, top: target.scrollTop });
          return;
        }
        if (type === 'change' || type === 'input') {
          if (!field) return;
          if (control.dataset.observeText) {
            observer.record('ui.' + type, { name, panel, value: control.value });
            return;
          }
          if (type === 'input') return;
          const value =
            control instanceof HTMLSelectElement
              ? control.value
              : control instanceof HTMLInputElement && ['radio', 'checkbox'].includes(control.type)
                ? { checked: control.checked, value: control.value }
                : undefined;
          observer.record('ui.change', { name, panel, value });
          return;
        }
        observer.record('ui.' + type, { name, panel });
      },
      { capture: true, signal: controller.signal },
    );
  return () => controller.abort();
}
