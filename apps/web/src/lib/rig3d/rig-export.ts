import * as THREE from 'three';
import type { BodyAnimationId, Rig3DInstance } from './rig3d-types';
import type { Rig3DAnimationHook } from './mod-hooks';

export interface ExportPreparation {
  root: THREE.Object3D;
  /** Lookup by identity, including unnamed meshes. Each returned mesh owns its geometry. */
  copies: ReadonlyMap<THREE.Object3D, THREE.Object3D>;
}
interface RigExportSource {
  lightweight?: boolean;
  createSampler: () => Pick<Rig3DInstance, 'root' | 'setAnimationState' | 'update' | 'dispose'>;
  clips: () => Rig3DAnimationHook[];
  prepare: (context: ExportPreparation) => void;
}
// Keep callbacks out of serialized Object3D extras.
const sources = new WeakMap<THREE.Object3D, RigExportSource>();
export function registerRigExport(root: THREE.Object3D, source: RigExportSource) {
  sources.set(root, source);
  return () => sources.delete(root);
}
const loops: Record<string, BodyAnimationId> = { Idle: 'idle', Walk: 'walk', Run: 'run', Sit: 'seated', Lay: 'lying' };
export function rigClipChoices(roots: THREE.Object3D[]) {
  const options = new Map(Object.keys(loops).map((id) => [id, id]));
  for (const root of roots) for (const hook of sources.get(root)?.clips() ?? []) options.set('mod:' + hook.id, hook.label);
  return Array.from(options, ([id, label]) => ({ id, label }));
}

export function prepareRigExport(live: THREE.Object3D, root: THREE.Object3D, owned: THREE.BufferGeometry[]) {
  const copies = new Map<THREE.Object3D, THREE.Object3D>();
  function copy(from: THREE.Object3D, to: THREE.Object3D) {
    copies.set(from, to);
    if (from instanceof THREE.Mesh && to instanceof THREE.Mesh) {
      const g: THREE.BufferGeometry = (to.geometry = from.geometry.clone());
      owned.push(g);
      // Shader-only normalized byte attributes confuse Blender's integer custom-data importer.
      // Portable PBR, UV, skin and morph channels are sufficient outside the runtime.
      for (const attr of Object.keys(g.attributes)) {
        if (!/^(position|normal|tangent|color|uv[0-9]*|skinIndex|skinWeight)$/.test(attr)) g.deleteAttribute(attr);
      }
      // Some appendages proxy a shared driver. Snapshot only channels actually present on this geometry.
      const attrs = g.morphAttributes.position ?? [];
      const names = Object.entries(from.morphTargetDictionary ?? {});
      to.morphTargetInfluences = attrs.map((_, i) => from.morphTargetInfluences?.[i] ?? 0);
      to.morphTargetDictionary = Object.fromEntries(attrs.map((a, i) => [names.find(([, index]) => index === i)?.[0] || a.name || 'Target_' + i, i]));
    }
    from.children.forEach((child, i) => copy(child, to.children[i]!));
  }
  copy(live, root);
  sources.get(live)?.prepare({ root, copies });
}

function channels(root: THREE.Object3D) {
  const result = new Map<string, THREE.Bone | THREE.Mesh>();
  const counts = new Map<string, number>();
  root.traverseVisible((node) => {
    if (!(node instanceof THREE.Bone || (node instanceof THREE.Mesh && node.morphTargetInfluences?.length))) return;
    const name = node.type + ':' + node.name;
    const index = counts.get(name) ?? 0;
    counts.set(name, index + 1);
    result.set(name + ':' + index, node);
  });
  return result;
}
/** Sample the same procedural controller used in play. UUID bindings keep duplicate cast names independent. */
export function bakeClipsToGltfAnimations(live: THREE.Object3D, root: THREE.Object3D, ids: readonly string[]): THREE.AnimationClip[] {
  const source = sources.get(live);
  if (!source || !ids.length) return [];
  const destinations = channels(root);
  const result: THREE.AnimationClip[] = [];
  for (const id of new Set(ids)) {
    const mod = source.clips().find((h) => 'mod:' + h.id === id);
    if (!mod && !Object.hasOwn(loops, id)) continue;
    const rig = source.createSampler();
    try {
      rig.setAnimationState?.({
        bodyLoop: mod?.bodyLoop ?? loops[id] ?? 'idle',
        activeModAnimationId: mod?.id ?? null,
        ...(mod?.oralAction ? { oral: { action: mod.oralAction } } : {}),
      });
      const times = Array.from({ length: 61 }, (_, i) => i / 30);
      const tracks: THREE.KeyframeTrack[] = [];
      const readers: Array<() => void> = [];
      const writers: Array<() => void> = [];
      function bind(
        name: string,
        read: () => number[],
        kind: typeof THREE.VectorKeyframeTrack | typeof THREE.QuaternionKeyframeTrack | typeof THREE.NumberKeyframeTrack,
      ) {
        const values: number[] = [];
        readers.push(() => values.push(...read()));
        writers.push(() => tracks.push(new kind(name, times, values)));
      }
      for (const [key, node] of channels(rig.root)) {
        const target = destinations.get(key);
        if (!target) continue;
        if (node instanceof THREE.Bone) {
          bind(target.uuid + '.quaternion', () => node.quaternion.toArray(), THREE.QuaternionKeyframeTrack);
          bind(target.uuid + '.position', () => node.position.toArray(), THREE.VectorKeyframeTrack);
          bind(target.uuid + '.scale', () => node.scale.toArray(), THREE.VectorKeyframeTrack);
        } else if (target instanceof THREE.Mesh && target.morphTargetInfluences?.length) {
          bind(
            target.uuid + '.morphTargetInfluences',
            () => target.morphTargetInfluences!.map((v, i) => node.morphTargetInfluences?.[i] ?? v),
            THREE.NumberKeyframeTrack,
          );
        }
      }
      for (const t of times) {
        rig.update(t ? 1 / 30 : 0, t, undefined, t === 0);
        for (const read of readers) read();
      }
      for (const write of writers) write();
      if (tracks.length) result.push(new THREE.AnimationClip(mod?.label ?? id, 2, tracks));
    } finally {
      rig.dispose();
    }
  }
  return result;
}

// World LOD omits spring weights. Rebuild once for export, preserving the visible actor's transform and pose.
export function fullExportRoot(live: THREE.Object3D, cleanup: Array<() => void>) {
  const source = sources.get(live);
  if (!source?.lightweight) return live;
  const rig = source.createSampler();
  cleanup.push(() => rig.dispose());
  const root = rig.root;
  root.position.copy(live.position);
  root.scale.copy(live.scale);
  root.quaternion.copy(live.quaternion);
  root.traverse((o) => {
    if (!(o instanceof THREE.Bone) || o.name.startsWith('soft_')) return;
    const current = live.getObjectByName(o.name);
    if (current instanceof THREE.Bone) {
      o.position.copy(current.position);
      o.quaternion.copy(current.quaternion);
      o.scale.copy(current.scale);
    }
  });
  root.updateMatrixWorld(true);
  return root;
}
