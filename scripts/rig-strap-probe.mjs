// Diagnostic only. Compare the posed webbing with this handle's own fitted
// shoulder curve, before the sleeve, fingers and support move the strip.
import { Vector3 } from 'three';
import { bagMesh } from '../apps/web/src/lib/rig3d/shoulder-bag.ts';
import { strapSteps } from '../apps/web/src/lib/rig3d/strap-contact.ts';
import { inspectMeshQuality } from '../apps/web/src/lib/rig3d/mesh-quality.ts';

const digits = (v) => Math.round(100 * v) / 100;

export function createStrapProbe(worn, profile) {
  const count = 4 * (strapSteps + 1);
  const load = worn.geometry.getAttribute('position');
  const mid = load.count - count + 2 * strapSteps;
  const inset = -(load.getZ(mid) + load.getZ(mid + 2)) / 2;
  if (!Number.isFinite(inset)) throw Error('Missing shoulder bridge');
  const base = bagMesh(profile);
  const a = new Vector3(),
    b = new Vector3(),
    last = new Vector3();
  const rest = new Float64Array(strapSteps);
  const lengths = new Float64Array(strapSteps);
  function measure(p, spans) {
    const start = p.count - count;
    let length = 0;
    for (let i = 0; i <= strapSteps; i++) {
      const j = start + 4 * i;
      a.fromBufferAttribute(p, j).lerp(b.fromBufferAttribute(p, j + 2), 0.5);
      if (i > 0) {
        const segment = last.distanceTo(a);
        if (!Number.isFinite(segment)) throw Error('Non-finite strap segment');
        spans[i - 1] = segment;
        length += segment;
      }
      last.copy(a);
    }
    return length;
  }
  let original;
  try {
    base.shape(profile.strap, inset);
    original = measure(base.mesh.geometry.attributes.position, rest);
    if (!rest.every((d) => d > 1e-7)) throw Error('Missing span in fitted strap');
  } finally {
    base.mesh.geometry.dispose();
    base.mesh.material.dispose();
  }
  // Adjacent samples can slide while the whole loop remains the same
  // length. Keep these two numbers separate. No measurements enter a pose.
  return (active, local = false) => {
    const g = active.geometry;
    const arc = measure(g.attributes.position, lengths);
    let minRatio = Infinity,
      maxRatio = 0;
    for (let i = 0; i < strapSteps; i++) {
      const ratio = lengths[i] / rest[i];
      minRatio = Math.min(minRatio, ratio);
      maxRatio = Math.max(maxRatio, ratio);
    }
    const faces = 8 * strapSteps;
    const report = inspectMeshQuality(g, { triangleRange: { start: g.index.count / 3 - faces, count: faces } });
    if (report.triangles !== faces) throw Error('Incomplete strap audit');
    return {
      fittedMm: digits(original * 1000),
      loopMm: digits(arc * 1000),
      lengthPct: digits(100 * (arc / original - 1)),
      shortPct: digits(100 * (minRatio - 1)),
      longPct: digits(100 * (maxRatio - 1)),
      bandFolds: report.folded,
      bandSlivers: report.slivers,
      ...(local ? { spans: Array.from(lengths, (d, i) => digits(100 * (d / rest[i] - 1))) } : {}),
    };
  };
}
