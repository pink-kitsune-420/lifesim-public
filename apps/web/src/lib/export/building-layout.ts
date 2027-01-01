import * as THREE from 'three';
import type { FurnitureDesign, RoomWall } from '@lifesim/bundled';
import { sourceOf, type PlacedParts } from '../world/prop-mesh';
import type { PropPart } from '../world/prop-parts';
import { piecesOf } from './split-parts';

// Where everything in a building stands, for its file: read off the same pieces the model of it is made of, so that the
// two never say something different.

/** One thing in a building. Metres, measured from the middle of the building on the ground; z runs south. */
export interface LayoutPiece {
  /** What it is called, as in the model. */
  name: string;
  /** What kind of thing it is, as the game knows it. */
  kind: string;
  /** The middle of its foot. */
  x: number;
  y: number;
  z: number;
  /** How wide, high and deep it is as it stands. */
  w: number;
  h: number;
  d: number;
  /** Quarter turns. */
  turns: number;
  /** Further round than that, in degrees. Left out when it stands square. */
  spin?: number;
  roomId?: string;
  /** 0 for the ground floor. */
  floor?: number;
  /** Somebody's own design: its id among the `designs` of the file. */
  design?: string;
  /** Where its middle is, how wide and deep it was made before any turning, how far off its floor, and the wall it hangs on. */
  foot?: { x: number; z: number; w: number; d: number; y?: number; wall?: RoomWall };
}

const round = (n: number) => Math.round(n * 1000) / 1000;

function bounds(parts: readonly PropPart[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const p of parts) {
    const [lx, lz] = [p.lean?.[0] ?? 0, p.lean?.[1] ?? 0];
    box.expandByPoint(new THREE.Vector3(p.x - p.w / 2 + Math.min(0, lx), p.y, p.z - p.d / 2 + Math.min(0, lz)));
    box.expandByPoint(new THREE.Vector3(p.x + p.w / 2 + Math.max(0, lx), p.y + p.h, p.z + p.d / 2 + Math.max(0, lz)));
  }
  return box;
}

/** The furniture in one thing made of parts: a house, or a piece that stands by itself. */
export function layoutOfItem(item: PlacedParts, roomId?: string): LayoutPiece[] {
  const out: LayoutPiece[] = [];
  const inside = item.parts.some((p) => p.of);
  for (const piece of piecesOf(item)) {
    if (piece.sort !== 'furniture') continue;
    const first = piece.parts[0]!;
    const box = bounds(piece.parts);
    // In a building all is one, measured from its middle already. In a room each thing stands by itself.
    const [x, y, z] = inside ? [0, 0, 0] : [item.x, item.y, item.z];
    const placed = item as { turns?: number; spin?: number; design?: { id?: string } };
    const turns = (first.of ? first.of.turns : placed.turns) ?? 0;
    const spin = Math.round((((first.of ? first.of.spin : placed.spin) ?? 0) * 1800) / Math.PI) / 10;
    const room = first.of?.room ?? roomId;
    const design = first.of ? first.of.design : placed.design?.id;
    out.push({
      name: piece.name,
      kind: design ? 'design' : (first.of?.name ?? item.kind ?? 'thing'),
      x: round(x + (box.min.x + box.max.x) / 2),
      y: round(y + box.min.y),
      z: round(z + (box.min.z + box.max.z) / 2),
      w: round(box.max.x - box.min.x),
      h: round(box.max.y - box.min.y),
      d: round(box.max.z - box.min.z),
      turns: ((Math.round(turns) % 4) + 4) % 4,
      ...(spin ? { spin } : {}),
      ...(room ? { roomId: room } : {}),
      ...(first.houseLayer ? { floor: first.houseLayer.level } : {}),
      ...(design ? { design } : {}),
      ...(first.of?.foot
        ? {
            foot: {
              x: round(first.of.foot.x),
              z: round(first.of.foot.z),
              w: round(first.of.foot.w),
              d: round(first.of.foot.d),
              ...(first.of.foot.y ? { y: round(first.of.foot.y) } : {}),
              ...(first.of.foot.wall ? { wall: first.of.foot.wall as RoomWall } : {}),
            },
          }
        : {}),
    });
  }
  return out;
}

/** The furniture in what is shown of a building or a room. */
export function layoutOf(objects: readonly THREE.Object3D[], roomId?: string): LayoutPiece[] {
  const out: LayoutPiece[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible && !o.userData.cutAway) return;
    // What is cut open has a whole house beside it.
    if (o.userData.cutOpen) return;
    const source = o instanceof THREE.Mesh ? null : sourceOf(o);
    if (!source) return o.children.forEach(walk);
    for (const item of source.items) out.push(...layoutOfItem(item, roomId));
  };
  objects.forEach(walk);
  return out;
}

/** What can be read of the layout in a file: the entries that make sense. Files from before there was one have none. */
export function readLayout(raw: unknown): LayoutPiece[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 2000).flatMap((row): LayoutPiece[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Record<string, unknown>;
    const n = (key: string, most: number) => (typeof r[key] === 'number' && Number.isFinite(r[key]) && Math.abs(r[key]) <= most ? r[key] : null);
    const [x, y, z, w, h, d] = [n('x', 500), n('y', 500), n('z', 500), n('w', 50), n('h', 50), n('d', 50)];
    if (x === null || y === null || z === null || !w || !h || !d || w < 0 || h < 0 || d < 0) return [];
    const text = (key: string) => (typeof r[key] === 'string' ? r[key].slice(0, 80) : '');
    const floor = n('floor', 100);
    const f = r.foot && typeof r.foot === 'object' ? (r.foot as Record<string, unknown>) : null;
    const m = (key: string, least: number, most: number) => (typeof f?.[key] === 'number' && f[key] >= least && f[key] <= most ? f[key] : null);
    const [fx, fz, fw, fd] = [m('x', -500, 500), m('z', -500, 500), m('w', 0.01, 50), m('d', 0.01, 50)];
    const wall = (['back', 'left', 'right', 'front'] as const).find((q) => q === f?.wall);
    return [
      {
        name: text('name') || 'Thing',
        kind: text('kind') || 'thing',
        x, y, z, w, h, d,
        turns: (((Math.round(n('turns', 1000) ?? 0) % 4) + 4) % 4),
        ...(n('spin', 45) ? { spin: n('spin', 45)! } : {}),
        ...(text('roomId') ? { roomId: text('roomId') } : {}),
        ...(floor !== null ? { floor: Math.round(floor) } : {}),
        ...(text('design') ? { design: text('design') } : {}),
        ...(fx !== null && fz !== null && fw !== null && fd !== null ? { foot: { x: fx, z: fz, w: fw, d: fd, ...(m('y', 0.001, 20) ? { y: m('y', 0.001, 20)! } : {}), ...(wall ? { wall } : {}) } } : {}),
      },
    ];
  }); // prettier-ignore
}

/** The designs a layout speaks of, whole, so that the file works where nobody has them. */
export const designsIn = (layout: readonly LayoutPiece[], known: readonly (FurnitureDesign | undefined)[]): FurnitureDesign[] => {
  const used = new Set(layout.map((p) => p.design));
  return [...new Map(known.flatMap((d) => (d && used.has(d.id) ? [[d.id, structuredClone(d)] as const] : []))).values()];
};
