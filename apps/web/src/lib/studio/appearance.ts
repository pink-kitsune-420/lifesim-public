import { garmentHandles, visualSpecFromCharacter, type AnatomyModExtension, type RigPalette } from '@lifesim/bundled';
import { captureShape, preserveDefaults, readProgression, type Milestone, type Fields, limits } from '../body-shape';
import type { StudioDocument } from './document';
import { axes, prefix, project, type Source } from './character';
import type { Registry, Values, Value, Patch } from './registry';
import { canTrack, readClip, type Timeline, type Key, type Playback } from './timeline';

const resolvedIds = new Set([...axes, ...garmentHandles.map((h) => h.key)].map((key) => prefix + key));
/** A partial look may inherit the frame, fit and garment state. Export
 * those effective values only for portable, selected definitions. */
export function appearancePreset(studio: { doc: StudioDocument; value: (id: string) => Value | undefined }, ids?: string[]) {
  return studio.doc.copy(ids, (def) => {
    if (!def.garment && !resolvedIds.has(def.id)) return;
    const value = studio.value(def.id);
    if (def.garment) return value;
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  });
}

const qualify = (name: string) => (Object.hasOwn(limits, name) ? prefix + name : name);
function keyOf({ label, shape, fields }: Milestone): Key {
  return { label, fields: { ...fields, ...Object.fromEntries(Object.entries(shape).map(([k, v]) => [prefix + k, v])) } };
}

/** Preserve missing axes in v1 and v2. Their original validators still own
 * bounds, extension eligibility and the old, unqualified base track names. */
export function readAppearance(data: unknown, registry: Registry, extensions: AnatomyModExtension[]) {
  if ((data as { version?: number })?.version === 3) return readClip(data, registry);
  const { points, playback } = readProgression(data, extensions);
  const tracks = Object.fromEntries(Object.entries(playback.tracks).map(([k, v]) => [qualify(k), v]));
  const line = { points: points.map(keyOf), playback: { ...playback, tracks } };
  for (const p of line.points)
    for (const id of Object.keys(p.fields)) if (!canTrack(registry.get(id))) throw Error('Enable the original timeline controls.');
  return line;
}
export function captureKey(label: string, registry: Registry, source: Source, pal: RigPalette, extensions: AnatomyModExtension[]): Key {
  const { look, fields } = source;
  const point = keyOf(captureShape(label, pal, extensions, preserveDefaults(extensions, fields, pal), look));
  // Resolve seeded choices the same way as the rig. Keep effective numeric
  // dimensions from captureShape (including frame and training adjustments).
  const defaults = visualSpecFromCharacter({ id: String(pal.actorId ?? 'player'), pronouns: pal.pronouns, flags: { visualLook: look } });
  const resolved = project(registry, { ...source, look: { ...defaults, ...look } });
  for (const { key } of garmentHandles) resolved[prefix + key] ??= 0;
  for (const d of registry.list('', { animatable: true })) {
    if (!canTrack(d)) continue;
    const v = point.fields[d.id] ?? resolved[d.id] ?? (d.garment ? d.default : undefined) ?? (d.owner !== 'lifesim' ? d.default : undefined);
    if (v !== undefined) point.fields[d.id] = v;
  }
  for (const id of Object.keys(point.fields)) if (!canTrack(registry.get(id))) delete point.fields[id];
  return point;
}

/** Avoid materializing inferred defaults and restore inherited values when
 * a preview returns to its starting point. */
export function framePatch(frame: Values, start: Readonly<Values>, effective: Values, current: Readonly<Values>): Patch {
  const patch: Patch = {};
  for (const id of new Set([...Object.keys(frame), ...Object.keys(current), ...Object.keys(start)])) {
    const value = frame[id] === undefined || frame[id] === effective[id] ? start[id] : frame[id];
    if (value !== current[id]) patch[id] = value;
  }
  return patch;
}

/** Explicit compatibility export. Older readers have no representation for
 * categorical Base tracks or per-segment times. */
export function legacyClip(line: Timeline, registry: Registry, extensions: AnatomyModExtension[], includePrivate = false) {
  const allowed = (id: string) => {
    const def = registry.get(id);
    return !!def && canTrack(def) && (includePrivate || !def.private);
  };
  const tracks: Playback['tracks'] = {};
  for (const [id, curve] of Object.entries(line.playback.tracks)) {
    if (!allowed(id)) continue;
    if (id.startsWith(prefix)) {
      const key = id.slice(prefix.length);
      if (Object.hasOwn(limits, key)) tracks[key] = curve;
    } else tracks[id] = curve;
  }
  const points = line.points.map(({ label, fields }) => {
    const shape: Fields = {},
      custom: Fields = {};
    for (const [id, v] of Object.entries(fields)) {
      if (!allowed(id)) continue;
      if (id.startsWith(prefix)) {
        const key = id.slice(prefix.length);
        if (Object.hasOwn(limits, key)) shape[key] = v;
      } else custom[id] = v;
    }
    return { label, shape, fields: custom };
  });
  const data = { version: 2, points, playback: { ...line.playback, tracks } };
  readProgression(data, extensions);
  return data;
}
