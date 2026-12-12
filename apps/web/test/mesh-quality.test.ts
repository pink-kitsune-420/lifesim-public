import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bulgeVerdict, inspectSurfaceBulge, inspectMeshQuality } from '../src/lib/rig3d';

/** A flat 6×6 grid in the xy plane, normals +z. */
const grid = () => {
  const geo = new THREE.PlaneGeometry(0.06, 0.06, 6, 6);
  return geo;
};

describe('mesh-quality probe (T-2546)', () => {
  it('reports a clean flat grid as clean', () => {
    const r = inspectMeshQuality(grid());
    expect(r.triangles).toBe(72);
    expect(r).toMatchObject({ folded: 0, slivers: 0, shortEdges: 0, normalMismatch: 0, creases: 0 });
    expect(r.maxDihedralDeg).toBe(0);
    expect(r.worstQuality).toBeGreaterThan(0.8);
  });

  it('counts a fold, a sliver, a short edge and the creases a pushed vertex makes', () => {
    const geo = grid();
    const pos = geo.getAttribute('position');
    // Vertex 24 (row 3, col 3) slides 12 mm sideways past its neighbour: its triangles turn over against the +z normals.
    pos.setX(24, pos.getX(24) + 0.012);
    // Vertex 9 nearly onto vertex 8: a 0.2 mm edge and sliver triangles.
    pos.setX(9, pos.getX(8) + 0.0002);
    // Vertex 40 rises 8 mm: sharp creases around it.
    pos.setZ(40, 0.008);
    const r = inspectMeshQuality(geo);
    expect(r.folded).toBeGreaterThan(0);
    expect(r.slivers).toBeGreaterThan(0);
    expect(r.shortEdges).toBe(1);
    expect(r.creases).toBeGreaterThan(0);
    expect(r.maxDihedralDeg).toBeGreaterThan(40);
    expect(r.normalMismatch).toBeGreaterThan(0);
  });

  it('counts triangles under a covered footprint apart, not as faults', () => {
    const geo = grid();
    const pos = geo.getAttribute('position');
    pos.setX(24, pos.getX(24) + 0.012);
    const all = inspectMeshQuality(geo);
    const centre = new THREE.Vector3(pos.getX(24), pos.getY(24), 0);
    const hidden = inspectMeshQuality(geo, { covered: [{ point: centre, radiusMm: 14 }] });
    expect(all.folded).toBeGreaterThan(0);
    expect(hidden.folded).toBe(0);
    expect(hidden.covered).toBeGreaterThan(0);
    expect(hidden.triangles + hidden.covered).toBe(all.triangles);
  });

  it('inspects only the given vertices and triangle range, and treats UV seams as joined', () => {
    const geo = grid();
    const pos = geo.getAttribute('position');
    pos.setZ(40, 0.008);
    const far = inspectMeshQuality(geo, { vertices: [0, 1, 2, 7, 8, 9] });
    expect(far.triangles).toBe(4);
    expect(far.creases).toBe(0);
    expect(inspectMeshQuality(geo, { triangleRange: { start: 0, count: 10 } }).triangles).toBe(10);
    // Split the mesh along a seam: duplicated vertices at the same place still join their edges.
    const split = geo.toNonIndexed();
    split.computeVertexNormals();
    expect(inspectMeshQuality(split).creases).toBe(inspectMeshQuality(geo).creases);
  });
});

describe('inspectSurfaceBulge (T-2547)', () => {
  // A breast-like dome seen from its outward normal (+z), positions in metres like the rig's.
  const dome = (u: number, v: number) => 40 * Math.exp(-(u * u + v * v) / (2 * 30 * 30));
  const sheet = (field: (u: number, v: number) => number) => {
    const p: number[] = [];
    for (let u = -50; u <= 50; u += 1.5) for (let v = -50; v <= 50; v += 1.5) p.push(u / 1000, v / 1000, field(u, v) / 1000);
    return p;
  };
  const top = { x: 0, y: 0, z: dome(0, 0) / 1000 };
  const up = { x: 0, y: 0, z: 1 };
  const opts = { innerMm: 15, outerMm: 27, excludeMm: 4 };

  it('reads skin that follows the curve round it as neither raised nor flat', () => {
    const r = inspectSurfaceBulge(sheet(dome), null, top, up, opts)!;
    expect(Math.abs(r.riseMm)).toBeLessThan(0.25);
    expect(r.diskSagMm).toBeGreaterThan(0.7 * r.ringSagMm);
  });

  it('reads a cap shaved flat (a plane fit across a summit) as low and flat', () => {
    const cap = dome(15, 0);
    const r = inspectSurfaceBulge(
      sheet((u, v) => Math.min(dome(u, v), cap)),
      null,
      top,
      up,
      opts,
    )!;
    expect(r.riseMm).toBeLessThan(-0.5);
    expect(r.diskSagMm).toBeLessThan(0.3 * r.ringSagMm);
  });

  it('gives a verdict: the shaved cap is flat and low, the plain dome passes', () => {
    const cap = dome(15, 0);
    const shaved = bulgeVerdict(
      inspectSurfaceBulge(
        sheet((u, v) => Math.min(dome(u, v), cap)),
        null,
        top,
        up,
        opts,
      )!,
    );
    expect(shaved).toMatchObject({ low: true, flat: true });
    expect(bulgeVerdict(inspectSurfaceBulge(sheet(dome), null, top, up, opts)!)).toMatchObject({ low: false, flat: false });
    // On a nearly flat ring, doming as a share means nothing.
    expect(bulgeVerdict({ riseMm: 0, minRiseMm: 0, diskSagMm: 0.01, ringSagMm: 0.05, diskSamples: 9, ringSamples: 20 }).domePct).toBeNull();
  });

  it('reads a raised disc as a rise', () => {
    const raised = (u: number, v: number) => dome(u, v) + 1.5 * (1 - Math.min(1, Math.hypot(u, v) / 15) ** 2);
    const r = inspectSurfaceBulge(sheet(raised), null, top, up, opts)!;
    expect(r.riseMm).toBeGreaterThan(0.6);
  });

  it('skips skin folded behind the front, and refuses too little skin', () => {
    const p = sheet(dome);
    // An underside sharing u/v with the front, 60 mm behind it.
    for (let u = -30; u <= 30; u += 1.5) for (let v = -30; v <= 30; v += 1.5) p.push(u / 1000, v / 1000, (dome(u, v) - 60) / 1000);
    const r = inspectSurfaceBulge(p, null, top, up, opts)!;
    expect(Math.abs(r.riseMm)).toBeLessThan(0.25);
    expect(inspectSurfaceBulge([0, 0, 0], null, top, up, opts)).toBeNull();
  });
});
