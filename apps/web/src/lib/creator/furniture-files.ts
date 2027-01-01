import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BUILTIN_FURNITURE,
  PACK_FORMAT,
  designPrice,
  designSolids,
  furnitureFromDesign,
  slotsInWorld,
  type DesignSolid,
  type FurnitureBook,
  type FurnitureDesign,
  type WorldKitId,
} from '@lifesim/bundled';
import { exportScene, slugifyExportName, type SceneExportFormat, type SceneExportResult } from '../export/scene-exporter';
import { ExportMaterials, canWritePictures, laySurface } from '../export/export-materials';
import { feelOf } from '../export/surface-tiles';
import { finishNumber } from '../world/finish-3d';
import { designParts } from '../world/furniture-parts';
import { buildPartsMesh, createWorldMaterials, disposeParts } from '../world/prop-mesh';
import { shade, type WallFinish } from '../world/prop-parts';
import { partLabel } from './furniture-edit';

// Furniture as files: the design itself, a content pack, and models with a named object for every part and a named
// material for every material slot, so that each can be worked on by itself elsewhere.

const json = (data: unknown) => new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });

export const furnitureFile = (design: FurnitureDesign): { blob: Blob; filename: string } => ({
  blob: json(design),
  filename: `${slugifyExportName(design.name)}.lifesim-furniture.json`,
});

/** A content pack that sells these pieces in the shops of any world. */
export function furniturePack(designs: readonly FurnitureDesign[], name: string, book: FurnitureBook = BUILTIN_FURNITURE): Record<string, unknown> {
  const id = `furniture-${slugifyExportName(name).slice(0, 40)}`;
  // A pack brings along the parts and materials that not every game has.
  const parts = new Set(designs.flatMap((d) => d.parts.map((p) => p.kind)));
  const materials = new Set(designs.flatMap((d) => Object.values(d.slots).map((s) => s.material)));
  const ownParts = book.parts().filter((p) => parts.has(p.id) && !BUILTIN_FURNITURE.part(p.id));
  const ownMaterials = book.materials().filter((m) => materials.has(m.id) && !BUILTIN_FURNITURE.material(m.id));
  // Everything in a pack goes by the pack's name, so that packs with the same part get along.
  const ours = (from: readonly { id: string }[], it: string) => (from.some((q) => q.id === it) ? `${id}.${it.split('.').at(-1)}` : it);
  const renamed = (design: FurnitureDesign): FurnitureDesign => ({
    ...design,
    id: `${id}.${design.id}`,
    parts: design.parts.map((p) => ({ ...p, kind: ours(ownParts, p.kind) })),
    slots: Object.fromEntries(Object.entries(design.slots).map(([k, s]) => [k, { ...s, material: ours(ownMaterials, s.material) }])),
  });
  return {
    format: PACK_FORMAT,
    id,
    name,
    version: '0.1.0',
    description: `Furniture: ${designs.map((d) => d.name).join(', ')}.`.slice(0, 280),
    requires: { 'core-life': '^0.3.0', home: '^0.1.0' },
    ...(ownParts.length ? { furnitureParts: ownParts.map((p) => ({ ...p, id: ours(ownParts, p.id) })) } : {}),
    ...(ownMaterials.length ? { furnitureMaterials: ownMaterials.map((m) => ({ ...m, id: ours(ownMaterials, m.id) })) } : {}),
    furniture: designs.map((design) => {
      const def = furnitureFromDesign(design, book);
      return {
        id: `${id}.${design.id}`,
        label: design.name,
        name: def.name,
        slot: def.slot,
        size: def.size,
        decor: def.decor ?? 1,
        ...(def.storage ? { storage: def.storage } : {}),
        price: designPrice(design, book),
        description: `${design.name}.`,
        design: renamed(design),
      };
    }),
  };
}
export const furniturePackFile = (designs: readonly FurnitureDesign[], name: string, book?: FurnitureBook): { blob: Blob; filename: string } => ({
  blob: json(furniturePack(designs, name, book)),
  filename: `${slugifyExportName(name)}.lifesim-pack.json`,
});

/** Shine and metal of each surface, for programs that light things physically. */
const PBR: Record<string, { finish?: WallFinish; roughness: number; metalness?: number; opacity?: number; glow?: true }> = {
  wood: { finish: 'grain', ...feelOf('grain') },
  painted: { roughness: 0.5 },
  metal: { finish: 'metal', ...feelOf('metal') },
  iron: { finish: 'iron', ...feelOf('iron') },
  glass: { roughness: 0.05, opacity: 0.34 },
  stone: { finish: 'marble', ...feelOf('marble') },
  ceramic: { ...feelOf('glaze') },
  plastic: { roughness: 0.4 },
  fabric: { finish: 'weave', ...feelOf('weave') },
  leather: { finish: 'leather', ...feelOf('leather') },
  glow: { roughness: 0.6, glow: true },
};

function shapeOf(s: DesignSolid, finish?: WallFinish): THREE.BufferGeometry {
  let g: THREE.BufferGeometry;
  if (s.s === 'ball') g = new THREE.SphereGeometry(0.5, 20, 14).scale(s.w, s.h, s.d);
  else if (s.s === 'cyl') g = new THREE.CylinderGeometry(0.5 * (s.taper ?? 1), 0.5, 1, 28).scale(s.w, s.h, s.d);
  else g = new THREE.BoxGeometry(s.w, s.h, s.d);
  const whole = g.translate(s.x, s.y + s.h / 2, s.z).toNonIndexed();
  g.dispose();
  // Measured in metres, so that wood and cloth are as coarse on every part, and wood runs along its boards.
  laySurface(whole, finishNumber(finish, s), s.s === 'cyl' ? { x: s.x, z: s.z, r: (s.w + s.d) / 4 } : undefined);
  return whole;
}

/** The model for export: an object per part, called what the builder calls it, with a mesh per material. */
export function furnitureModel(
  design: FurnitureDesign,
  book: FurnitureBook = BUILTIN_FURNITURE,
  kit?: WorldKitId | null,
  opts: { textures?: boolean } = {},
): { group: THREE.Group; dispose: () => void } {
  const surfaces = new ExportMaterials(opts.textures ?? canWritePictures());
  const slots = slotsInWorld(design, kit, book);
  const made = new Map<string, THREE.MeshStandardMaterial>();
  const materialOf = (slotId: string, tone: number) => {
    const slot = slots[slotId] ?? { label: 'Plain', material: 'painted', color: '#b9b2a6' };
    // Small differences are for the game's flat light. What is meant to stand out, like a pillow, gets its own.
    const side = tone >= 0.1 ? ' light' : tone <= -0.1 ? ' dark' : '';
    const key = slotId + side;
    let m = made.get(key);
    if (!m) {
      const look = PBR[book.material(slot.material)?.surface ?? ''] ?? PBR.painted!;
      const color = side ? shade(slot.color, tone) : slot.color;
      m = new THREE.MeshStandardMaterial({
        name: `${slot.label}${side}`,
        ...surfaces.surface(look.finish ?? null, new THREE.Color(color)),
        roughness: look.roughness,
        metalness: look.metalness ?? 0,
        ...(look.opacity ? { transparent: true, opacity: look.opacity } : {}),
        ...(look.glow ? { emissive: color, emissiveIntensity: 1 } : {}),
      });
      made.set(key, m);
    }
    return m;
  };

  const root = new THREE.Group();
  root.name = design.name;
  const shapes: THREE.BufferGeometry[] = [];
  const solids = designSolids(design, book);
  const drawn = designParts(design, book, kit);
  let mats: ReturnType<typeof createWorldMaterials> | null = null;
  const props: THREE.Group[] = [];
  const names = new Map<string, number>();
  for (const part of design.parts) {
    const label = partLabel(part, book);
    const nth = (names.get(label) ?? 0) + 1;
    names.set(label, nth);
    const group = new THREE.Group();
    group.name = nth > 1 ? `${label} ${nth}` : label;
    const byMaterial = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>();
    solids.forEach((s, i) => {
      if (s.part !== part.id) return;
      if (s.s === 'prop') {
        // An existing piece of the game comes with its own colours.
        mats ??= createWorldMaterials({ cel: false, ink: null });
        const built = buildPartsMesh([{ x: 0, y: 0, z: 0, parts: drawn[i]!.drawn }], mats, { ink: false, shadows: false });
        props.push(built);
        group.add(built);
        return;
      }
      const m = materialOf(s.slot, s.shade);
      byMaterial.set(m, [...(byMaterial.get(m) ?? []), shapeOf(s, PBR[book.material(slots[s.slot]?.material ?? '')?.surface ?? '']?.finish)]);
    });
    for (const [m, list] of byMaterial) {
      const whole = merged(list);
      shapes.push(whole);
      const mesh = new THREE.Mesh(whole, m);
      mesh.name = byMaterial.size > 1 ? `${group.name} (${m.name})` : group.name;
      group.add(mesh);
    }
    // One mesh is the part itself: no empty parent to click through.
    const only = group.children.length === 1 && !props.includes(group.children[0] as THREE.Group) ? group.children[0]! : group;
    if (group.children.length) root.add(only);
  }
  return {
    group: root,
    dispose: () => {
      for (const g of shapes) g.dispose();
      for (const m of made.values()) m.dispose();
      surfaces.dispose();
      for (const p of props) disposeParts(p);
      mats?.dispose();
    },
  };
}

function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const all = list.length === 1 ? list[0]! : mergeGeometries(list)!;
  const whole = mergeVertices(all);
  for (const g of [...list, all]) g.dispose();
  return whole;
}

export async function exportFurniture(
  design: FurnitureDesign,
  format: SceneExportFormat,
  book?: FurnitureBook,
  kit?: WorldKitId | null,
  opts: { textures?: boolean; useToonShading?: boolean } = {},
): Promise<SceneExportResult> {
  const model = furnitureModel(design, book, kit, opts);
  try {
    return await exportScene({ furnitureAndProps: [model.group] }, { useToonShading: false, ...opts, name: design.name, format });
  } finally {
    model.dispose();
  }
}
