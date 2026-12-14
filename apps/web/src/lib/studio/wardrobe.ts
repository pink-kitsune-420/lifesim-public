import { createWardrobe, validateWearable, type AnatomyModExtension, type WardrobePiece } from '@lifesim/bundled';
import human from '../rig3d/universal-human.json';

// The editor can inspect the rig's socket names without decoding the mesh.
export function wardrobeFor(extensions: AnatomyModExtension[], sockets: readonly string[] = human.meta.boneNames) {
  const pieces: WardrobePiece[] = [];
  for (const ext of extensions) {
    if (ext.adultOnly) continue;
    for (const field of ext.fields) {
      const meta = field.studio;
      if (!meta?.share || meta.level === 'developer' || !meta.garment || !['select', 'chips'].includes(field.kind)) continue;
      const id = ext.id + ':' + field.key;
      try {
        const fallback = { version: 1 as const, layer: 20, slots: [id], covers: [id], mounts: [{ cut: 'standard', sockets: ['hips'] }] };
        const initial = field.defaultValue ?? field.options?.[0]?.id;
        if (
          (initial !== 'worn' && initial !== 'removed') ||
          field.options?.length !== 2 ||
          !['worn', 'removed'].every((v) => field.options!.some((opt) => opt.id === v))
        )
          continue;
        const piece = { ...(meta.wearable ?? fallback), id, label: field.label, material: meta.garment, initial } satisfies WardrobePiece;
        validateWearable(piece);
        if (!pieces.some((p) => p.id === id)) pieces.push(piece);
      } catch {
        /* An unsupported descriptor cannot suppress another garment. */
      }
    }
  }
  return createWardrobe(pieces, sockets);
}
