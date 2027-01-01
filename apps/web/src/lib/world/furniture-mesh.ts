import * as THREE from 'three';
import { BUILTIN_FURNITURE, type FurnitureBook, type FurnitureDesign, type WorldKitId } from '@lifesim/bundled';
import { designParts } from './furniture-parts';
import { buildPartsMesh, type WorldMaterials } from './prop-mesh';

/** A design in 3D with every part a group of its own, in the design's own space, for picking and moving them. */
export function designGroup(
  design: FurnitureDesign,
  mats: WorldMaterials,
  opts: { book?: FurnitureBook; kit?: WorldKitId | null; shadows?: boolean } = {},
): THREE.Group {
  const root = new THREE.Group();
  root.name = design.name;
  const byPart = new Map<string, ReturnType<typeof designParts>[number]['drawn']>();
  for (const { part, drawn } of designParts(design, opts.book ?? BUILTIN_FURNITURE, opts.kit)) {
    const list = byPart.get(part);
    if (list) list.push(...drawn);
    else byPart.set(part, [...drawn]);
  }
  for (const [part, parts] of byPart) {
    const group = buildPartsMesh([{ x: 0, y: 0, z: 0, parts }], mats, { bevel: 0.012, shadows: opts.shadows ?? true, localSpace: true });
    group.name = part;
    group.traverse((o) => (o.userData.part = part));
    root.add(group);
  }
  return root;
}
