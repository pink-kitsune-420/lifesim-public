import { Stretches } from './in-view';
import * as THREE from 'three';
import { LAND_CELLS, LAND_STEP } from '@lifesim/bundled';
import type { OutdoorChunk } from './open-world';
import { outlineOf } from './ground-outline';

type Pt = [number, number];

/** What is left of a convex outline on the side where `a·x + b·z <= c`. */
function cut(pts: readonly Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [p, q] = [pts[i]!, pts[(i + 1) % pts.length]!];
    const [dp, dq] = [a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c];
    if (dp <= 0) out.push(p);
    if (dp < 0 !== dq < 0 && dp !== dq) {
      const t = dp / (dp - dq);
      if (t > 0 && t < 1) out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/**
 * The ground of a hilly chunk: every road, path and field is cut along the triangles of the height grid, so layers lie
 * exactly on each other however the ground runs.
 */
export function buildLandMesh(land: NonNullable<OutdoorChunk['land']>, material: THREE.Material, hue = (hex: string) => hex): THREE.Mesh {
  const { patch, ground } = land;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const colour = new THREE.Color();
  // Soft normals from the slope around each corner.
  const slope = (i: number, j: number): [number, number] => [
    (patch.corner(i + 1, j) - patch.corner(i - 1, j)) / (2 * LAND_STEP),
    (patch.corner(i, j + 1) - patch.corner(i, j - 1)) / (2 * LAND_STEP),
  ];
  const vertex = ([x, z]: Pt, y: number, i: number, j: number) => {
    pos.push(x, patch.at(x, z) + y, z);
    const [u, v] = [(x - patch.ox) / LAND_STEP - i, (z - patch.oz) / LAND_STEP - j];
    let [gx, gz] = [0, 0];
    for (const [di, dj, k] of [
      [0, 0, (1 - u) * (1 - v)],
      [1, 0, u * (1 - v)],
      [0, 1, (1 - u) * v],
      [1, 1, u * v],
    ] as const) {
      const g = slope(i + di, j + dj);
      gx += g[0] * k;
      gz += g[1] * k;
    }
    const len = Math.hypot(gx, 1, gz);
    nor.push(-gx / len, 1 / len, -gz / len);
    col.push(colour.r, colour.g, colour.b);
  };
  const fan = (pts: readonly Pt[], y: number, i: number, j: number) => {
    for (let k = 2; k < pts.length; k++) {
      const [a, b, c] = [pts[0]!, pts[k - 1]!, pts[k]!];
      const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(turn) < 1e-9) continue;
      // Seen from above.
      for (const p of turn > 0 ? [a, c, b] : [a, b, c]) vertex(p, y, i, j);
    }
  };
  for (const part of ground) {
    const outline = outlineOf(part);
    colour.set(hue(part.c));
    const [xs, zs] = [outline.map((p) => p[0]), outline.map((p) => p[1])];
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const y = part.y + part.h;
    const cell = (v: number, o: number) => Math.max(0, Math.min(LAND_CELLS - 1, Math.floor((v - o) / LAND_STEP)));
    const [i0, i1, j0, j1] = [cell(x0, patch.ox), cell(x1, patch.ox), cell(z0, patch.oz), cell(z1, patch.oz)];
    let flat = true;
    for (let j = j0; flat && j <= j1 + 1; j++) for (let i = i0; flat && i <= i1 + 1; i++) flat = patch.corner(i, j) === 0;
    if (flat) {
      // Water and the like: any shape, laid out in one go.
      for (const t of THREE.ShapeUtils.triangulateShape(
        outline.map(([a, b]) => new THREE.Vector2(a, b)),
        [],
      )) {
        const pts = t.map((k): Pt => [outline[k]![0], outline[k]![1]]);
        const [a, b, c] = pts as [Pt, Pt, Pt];
        const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        for (const [px, pz] of turn > 0 ? [a, c, b] : [a, b, c]) {
          pos.push(px, y, pz);
          nor.push(0, 1, 0);
          col.push(colour.r, colour.g, colour.b);
        }
      }
      continue;
    }
    for (let j = j0; j <= j1; j++) {
      const oz = patch.oz + j * LAND_STEP;
      const row = cut(cut(outline as Pt[], 0, -1, -oz), 0, 1, oz + LAND_STEP);
      if (row.length < 3) continue;
      for (let i = i0; i <= i1; i++) {
        const ox = patch.ox + i * LAND_STEP;
        const piece = cut(cut(row, -1, 0, -ox), 1, 0, ox + LAND_STEP);
        if (piece.length < 3) continue;
        fan(cut(piece, -1, 1, oz - ox), y, i, j);
        fan(cut(piece, 1, -1, ox - oz), y, i, j);
      }
    }
  }
  // A block of land after another, to draw only those in the picture.
  const sorted = Stretches.sorted(pos, nor, col);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(sorted.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(sorted.by[0]!, 3));
  g.setAttribute('color', new THREE.BufferAttribute(sorted.by[1]!, 3));
  const mesh = new THREE.Mesh(g, material);
  sorted.spans.watch(mesh);
  mesh.receiveShadow = true;
  return mesh;
}
