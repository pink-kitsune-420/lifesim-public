import { placement, type PanelPlacement } from '@lifesim/engine';
import { ui } from './ui.svelte';

type Placement = 'dock' | 'scene';
type Mode = 'desktop' | 'phone';
export type RailMode = 'adaptive' | 'tabbed' | 'stacked' | 'wide';

const activityPlacement = (v: unknown): Placement | undefined => (v === 'scene' || v === 'dock' ? v : undefined);
const readRailMode = (v: unknown): RailMode => (v === 'tabbed' || v === 'stacked' || v === 'wide' ? v : 'adaptive');
const readCount = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 6 ? v : undefined);

const ids = ['life.scene', 'life.stats', 'life.people', 'life.map', 'life.actions'];
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(id);

const defaults = (mode: Mode = 'phone') =>
  ids.map((id) =>
    placement(id, {
      open: mode === 'desktop' ? id !== 'life.actions' : id === 'life.scene' || id === 'life.people',
    }),
  );

function normalize(raw: unknown, mode: Mode = 'phone') {
  if (!Array.isArray(raw)) return defaults(mode);
  const result: PanelPlacement[] = [];
  for (const item of raw.slice(0, 128)) {
    if (item && validId(item.id) && !result.some((p) => p.id === item.id)) result.push(placement(item.id, item));
  }
  return [...result, ...defaults(mode).filter((p) => !result.some((r) => r.id === p.id))];
}

function readSavedPresets(raw: unknown, mode: Mode) {
  const saved: Record<string, PanelPlacement[]> = Object.create(null);
  const placements: Record<string, Placement | undefined> = Object.create(null);
  const counts: Record<string, number | undefined> = Object.create(null);
  if (Array.isArray(raw)) {
    for (const [name, panels, activities, count] of raw.filter((pair: unknown) => Array.isArray(pair) && typeof pair[0] === 'string')) {
      counts[name] = readCount(count);
      saved[name] = normalize(panels, mode);
      placements[name] = activityPlacement(activities);
    }
  }
  return { saved, placements, counts };
}

function read(mode: Mode) {
  let data: any = null;
  let legacy: any = null;
  try {
    data = JSON.parse(localStorage.getItem('lifesim.layout.v4.' + mode) ?? 'null');
    if (!data)
      legacy = JSON.parse(
        localStorage.getItem('lifesim.layout.v3.' + mode) ??
          localStorage.getItem('lifesim.layout.v2.' + mode) ??
          localStorage.getItem('lifesim.layout.v1.' + mode) ??
          'null',
      );
  } catch {
    /* use defaults */
  }
  const presetSource = data?.saved ?? legacy?.saved;
  const { saved, placements, counts } = readSavedPresets(presetSource, mode);
  return {
    count: readCount(data?.count ?? legacy?.count),
    counts,
    preference: activityPlacement(data?.preference ?? legacy?.preference),
    suggestion: activityPlacement(data?.suggestion ?? legacy?.suggestion),
    railMode: readRailMode(data?.railMode),
    panels: data ? normalize(data.panels, mode) : defaults(mode),
    saved,
    placements,
  };
}

class Workspace {
  modes = $state({ desktop: read('desktop'), phone: read('phone') });
  draft = $state<{ mode: Mode; data: ReturnType<typeof read> } | null>(null);

  beginEdit(mode: Mode) {
    this.draft = { mode, data: $state.snapshot(this.modes[mode]) };
  }
  cancelEdit() {
    this.draft = null;
  }
  commitEdit() {
    if (this.draft?.mode !== this.mode) return;
    this.modes[this.mode] = this.draft.data;
    this.cancelEdit();
    this.persist();
  }
  get mode(): Mode {
    return ui.narrow ? 'phone' : 'desktop';
  }
  get data() {
    return this.draft?.mode === this.mode ? this.draft.data : this.modes[this.mode];
  }
  get activities(): Placement {
    return this.data.preference ?? this.data.suggestion ?? 'dock';
  }
  get railMode(): RailMode {
    return this.data.railMode ?? 'adaptive';
  }
  setRailMode(value: string) {
    this.data.railMode = readRailMode(value);
    this.persist();
  }
  get shortcutCount() {
    return this.data.count ?? ui.autoShortcutCount;
  }
  setShortcutCount(value: string) {
    this.data.count = value === 'auto' ? undefined : readCount(Number(value));
    this.persist();
  }
  setActivities(value: string) {
    this.data.preference = activityPlacement(value);
    this.persist();
  }
  persist() {
    if (this.draft?.mode === this.mode) return;
    try {
      localStorage.setItem(
        'lifesim.layout.v4.' + this.mode,
        JSON.stringify({
          count: this.data.count,
          preference: this.data.preference,
          suggestion: this.data.suggestion,
          railMode: this.data.railMode,
          panels: this.data.panels,
          saved: Object.entries(this.data.saved).map(([name, panels]) => [name, panels, this.data.placements[name], this.data.counts[name]]),
        }),
      );
    } catch {
      /* session only */
    }
  }
  list(available: string[], defaultOpen: ReadonlySet<string> = new Set()) {
    return [
      ...this.data.panels.filter((p) => available.includes(p.id)),
      ...available.filter((id) => !this.data.panels.some((p) => p.id === id)).map((id) => placement(id, { open: defaultOpen.has(id) })),
    ];
  }
  update(id: string, patch: Partial<PanelPlacement>) {
    const old = this.data.panels.find((p) => p.id === id);
    const next = placement(id, { ...old, ...patch });
    this.data.panels = old ? this.data.panels.map((p) => (p.id === id ? next : p)) : [...this.data.panels, next];
    this.persist();
  }
  move(id: string, delta: number, available: string[]) {
    const all = this.list(available);
    const from = all.findIndex((p) => p.id === id);
    const to = Math.min(all.length - 1, Math.max(0, from + delta));
    if (from < 0 || from === to) return;
    all.splice(to, 0, all.splice(from, 1)[0]!);
    this.data.panels = [...all, ...this.data.panels.filter((p) => !available.includes(p.id))];
    this.persist();
  }
  apply(raw: unknown, suggestion?: Placement) {
    this.data.suggestion = suggestion;
    this.data.panels = normalize(raw, this.mode);
    this.persist();
  }
  restore() {
    this.data.count = undefined;
    this.data.preference = undefined;
    this.data.railMode = 'adaptive';
    this.apply(defaults(this.mode));
  }
  reading() {
    this.apply(ids.map((id) => placement(id, { open: id === 'life.scene' || id === 'life.people' })));
  }
  statsFirst() {
    this.apply(['life.stats', 'life.scene', 'life.people', 'life.map', 'life.actions'].map((id) => placement(id, { open: true })));
  }
  save(name: string) {
    name = name.trim().slice(0, 60);
    if (!name) return;
    this.data.counts = { ...this.data.counts, [name]: this.data.count };
    this.data.placements = { ...this.data.placements, [name]: this.activities };
    this.data.saved = { ...this.data.saved, [name]: normalize(this.data.panels, this.mode) };
    this.persist();
  }
  pack(available: string[]) {
    const all = this.list(available);
    const open = all.filter((p) => p.open);
    const cols = Math.ceil(Math.sqrt(open.length));
    const rows = Math.ceil(open.length / cols);
    open.forEach((p, i) => {
      all[all.indexOf(p)] = {
        ...p,
        floating: !ui.narrow,
        x: ((i % cols) * 100) / cols,
        y: (Math.floor(i / cols) * 100) / rows,
        width: 100 / cols,
        height: 100 / rows,
      };
    });
    this.data.panels = [...all, ...this.data.panels.filter((p) => !available.includes(p.id))];
    this.persist();
  }
}

export const workspace = new Workspace();
