import { placement, type PanelPlacement } from '@lifesim/engine';
import { ui } from './ui.svelte';
type Mode = 'desktop' | 'phone';
const ids = ['life.scene', 'life.people', 'life.stats'];
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(id);
const defaults = () => ids.map((id) => placement(id, { open: id !== 'life.stats' }));
function normalize(raw: unknown) {
  if (!Array.isArray(raw)) return defaults();
  const result: PanelPlacement[] = [];
  for (const item of raw.slice(0, 128)) if (item && validId(item.id) && !result.some((p) => p.id === item.id)) result.push(placement(item.id, item));
  return [...result, ...defaults().filter((p) => !result.some((r) => r.id === p.id))];
}
function read(mode: Mode) {
  let data;
  try {
    data = JSON.parse(localStorage.getItem('lifesim.layout.v1.' + mode) ?? 'null');
  } catch {
    /* use defaults */
  }
  const saved: Record<string, PanelPlacement[]> = Object.create(null);
  if (Array.isArray(data?.saved))
    for (const [name, panels] of data.saved.filter((pair: unknown) => Array.isArray(pair) && typeof pair[0] === 'string'))
      saved[name] = normalize(panels);
  return { panels: !data && mode === 'desktop' ? defaults().map((p) => ({ ...p, open: true })) : normalize(data?.panels), saved };
}
class Workspace {
  modes = $state({ desktop: read('desktop'), phone: read('phone') });
  get mode(): Mode {
    return ui.narrow ? 'phone' : 'desktop';
  }
  get data() {
    return this.modes[this.mode];
  }
  persist() {
    try {
      localStorage.setItem('lifesim.layout.v1.' + this.mode, JSON.stringify({ panels: this.data.panels, saved: Object.entries(this.data.saved) }));
    } catch {
      /* session only */
    }
  }
  list(available: string[]) {
    return [
      ...this.data.panels.filter((p) => available.includes(p.id)),
      ...available.filter((id) => !this.data.panels.some((p) => p.id === id)).map((id) => placement(id, { open: false })),
    ];
  }
  update(id: string, patch: Partial<PanelPlacement>) {
    const old = this.data.panels.find((p) => p.id === id),
      next = placement(id, { ...old, ...patch });
    this.data.panels = old ? this.data.panels.map((p) => (p.id === id ? next : p)) : [...this.data.panels, next];
    this.persist();
  }
  move(id: string, delta: number, available: string[]) {
    const all = this.list(available),
      from = all.findIndex((p) => p.id === id),
      to = Math.min(all.length - 1, Math.max(0, from + delta));
    if (from < 0 || from === to) return;
    all.splice(to, 0, all.splice(from, 1)[0]!);
    this.data.panels = [...all, ...this.data.panels.filter((p) => !available.includes(p.id))];
    this.persist();
  }
  apply(raw: unknown) {
    this.data.panels = normalize(raw);
    this.persist();
  }
  restore() {
    this.apply(defaults().map((p) => ({ ...p, open: p.open || !ui.narrow })));
  }
  statsFirst() {
    this.apply(['life.stats', 'life.scene', 'life.people'].map((id) => placement(id)));
  }
  save(name: string) {
    name = name.trim().slice(0, 60);
    if (!name) return;
    this.data.saved = { ...this.data.saved, [name]: normalize(this.data.panels) };
    this.persist();
  }
  pack(available: string[]) {
    const all = this.list(available),
      open = all.filter((p) => p.open),
      cols = Math.ceil(Math.sqrt(open.length)),
      rows = Math.ceil(open.length / cols);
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
