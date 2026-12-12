import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { inspectMeshQuality } from '../src/lib/rig3d';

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
