/** Portable keyframes. Time is measured in seconds, position in fractional key indices. */
import { type Registry, type Values, type Value, type Definition, validId, scalar } from './registry';

export const curves = { linear: 'Linear', smooth: 'Smooth', early: 'Early', late: 'Late', hold: 'Step at end', off: 'Keep current' };
export type Curve = keyof typeof curves;
export type Playback = { seconds: number; loop: boolean; tracks: Record<string, Curve> };
export const defaultPlayback = (): Playback => ({ seconds: 4, loop: false, tracks: {} });
export type Key = { label: string; fields: Values; seconds?: number };
export type Timeline = { points: Key[]; playback: Playback };
export const emptyTimeline = (): Timeline => ({ points: [], playback: defaultPlayback() });
export const maxKeys = 32;
export const validSeconds = (v: unknown): v is number => typeof v === 'number' && v >= 0.5 && v <= 60;
export function progress(t: number, curve: Curve = 'linear') {
  switch (curve) {
    case 'smooth':
      return t * t * (3 - 2 * t);
    case 'early':
      return t * (2 - t);
    case 'late':
      return t * t;
    case 'hold':
      return t === 1 ? 1 : 0;
    default:
      return t;
  }
}
export function advancePosition(position: number, elapsed: number, direction: 1 | -1, last: number, settings: Playback) {
  const next = position + (direction * elapsed) / settings.seconds;
  if (last <= 0) return { position: 0, done: true };
  if (settings.loop) return { position: ((next % last) + last) % last, done: false };
  return { position: Math.min(last, Math.max(0, next)), done: direction > 0 ? next >= last : next <= 0 };
}
export function clock(line: Timeline) {
  const starts = [0];
  for (let i = 0; i < line.points.length - 1; i++) starts.push(starts[i]! + (line.points[i]!.seconds ?? line.playback.seconds));
  const total = starts.at(-1)!;
  function time(position: number) {
    const x = Math.max(0, Math.min(starts.length - 1, position)),
      i = Math.floor(x);
    return starts[i]! + (x - i) * (starts[i + 1] !== undefined ? starts[i + 1]! - starts[i]! : 0);
  }
  function position(seconds: number) {
    if (seconds <= 0) return 0;
    const i = starts.findIndex((t) => t > seconds);
    return i < 0 ? starts.length - 1 : i - 1 + (seconds - starts[i - 1]!) / (starts[i]! - starts[i - 1]!);
  }
  function advance(at: number, elapsed: number, direction: 1 | -1) {
    const next = advancePosition(time(at), elapsed, direction, total, { ...line.playback, seconds: 1 });
    return { position: position(next.position), done: next.done };
  }
  return { total, starts, time, position, advance };
}
export function canTrack(d: Readonly<Definition> | undefined) {
  return !!d?.animatable && d.serialize !== false && d.control !== 'text' && d.level !== 'developer';
}
function requireTrack(registry: Registry, id: string) {
  const d = registry.get(id);
  if (!validId(id) || !d || !canTrack(d)) throw Error('A timeline property is unavailable. Enable the original providers.');
  return d;
}
export function trackIds(line: Timeline) {
  return [...new Set([...line.points.flatMap((p) => Object.keys(p.fields)), ...Object.keys(line.playback.tracks)])].sort();
}
export function tween(a: Value, b: Value, t: number, curve: Curve | undefined, step = 1, origin = 0): Value {
  const f = progress(t, curve);
  if (f === 0 || a === b) return a;
  if (f === 1) return b;
  if (typeof a !== 'number' || typeof b !== 'number') return f < 0.5 ? a : b;
  const raw = a + (b - a) * f;
  const v = Number((origin + Math.round((raw - origin) / step) * step).toPrecision(14));
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
}
/** Missing endpoints leave that track alone. A sampler never mutates the document. */
export function sample(line: Timeline, at: number, registry: Registry): Values {
  if (!line.points.length || !Number.isFinite(at)) throw Error('Choose a saved look.');
  const x = Math.max(0, Math.min(line.points.length - 1, at)),
    i = Math.floor(x);
  const a = line.points[i]!.fields,
    b = line.points[Math.ceil(x)]!.fields;
  const out: Values = {};
  for (const [id, v] of Object.entries(a)) {
    const curve = line.playback.tracks[id];
    if (curve === 'off' || b[id] === undefined) continue;
    const d = requireTrack(registry, id);
    out[id] =
      d.interpolation === 'step' && typeof v === 'number'
        ? progress(x - i, curve) < 0.5
          ? v
          : b[id]!
        : tween(v, b[id]!, x - i, curve, d.step, d.min);
  }
  return out;
}
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
export function readClip(data: unknown, registry: Registry): Timeline {
  const bad = (): never => {
    throw Error('Invalid appearance timeline. Check the keys, times and property values.');
  };
  if (
    !record(data) ||
    data.format !== 'lifesim.timeline' ||
    data.version !== 3 ||
    !Array.isArray(data.points) ||
    !data.points.length ||
    data.points.length > maxKeys
  )
    return bad();
  const p = data.playback;
  if (!record(p) || !validSeconds(p.seconds) || typeof p.loop !== 'boolean' || !record(p.tracks)) return bad();
  const playback: Playback = { seconds: p.seconds, loop: p.loop, tracks: {} };
  for (const [id, c] of Object.entries(p.tracks)) {
    requireTrack(registry, id);
    if (typeof c !== 'string' || !Object.hasOwn(curves, c)) return bad();
    playback.tracks[id] = c as Curve;
  }
  const versions = data.versions ?? {};
  if (!record(versions)) return bad();
  const points = data.points.map((point): Key => {
    if (
      !record(point) ||
      typeof point.label !== 'string' ||
      point.label.length > 48 ||
      !record(point.fields) ||
      (point.seconds !== undefined && !validSeconds(point.seconds))
    )
      return bad();
    const fields: Values = {};
    for (const [id, v] of Object.entries(point.fields)) {
      const d = requireTrack(registry, id);
      const version = Object.hasOwn(versions, id) ? versions[id] : 1;
      if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1 || version > d.version! || !scalar(v)) return bad();
      const value = version === d.version ? v : d.migrate?.(v, version);
      if (!scalar(value)) return bad();
      fields[id] = value;
    }
    for (const [id, v] of Object.entries(fields)) registry.check(id, v, (k) => fields[k] ?? registry.get(k)?.default, true);
    return { label: point.label, fields, ...(point.seconds === undefined ? {} : { seconds: point.seconds }) };
  });
  return { points, playback };
}
export function exportClip(line: Timeline, registry: Registry, includePrivate = false) {
  const ids = trackIds(line).filter((id) => includePrivate || !requireTrack(registry, id).private);
  const keys = new Set(ids);
  const filter = (obj: Values) => Object.fromEntries(Object.entries(obj).filter(([id]) => keys.has(id)));
  const versions = Object.fromEntries(ids.map((id) => [id, requireTrack(registry, id).version]));
  const clip = {
    format: 'lifesim.timeline',
    version: 3,
    versions,
    playback: { ...line.playback, tracks: filter(line.playback.tracks) },
    points: line.points.map(({ label, fields, seconds }) => ({ label, fields: filter(fields), seconds })),
  };
  readClip(clip, registry);
  return clip;
}
export function insertKey(line: Timeline, index: number, key: Key) {
  if (line.points.length >= maxKeys) throw Error('Up to 32 looks fit in this timeline.');
  const points = line.points.slice();
  points.splice(index, 0, key);
  return { ...line, points };
}
export function appendClip(current: Timeline, incoming: Timeline, keepSettings = false): Timeline {
  if (current.points.length + incoming.points.length > maxKeys) throw Error('Up to 32 looks fit in this timeline.');
  return { points: [...current.points, ...incoming.points], playback: keepSettings && current.points.length ? current.playback : incoming.playback };
}
