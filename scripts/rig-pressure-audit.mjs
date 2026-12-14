// Compare local pressure and the fitted response in the same two motion cycles.
// Use node --import tsx scripts/rig-pressure-audit.mjs [--cycles] [--verify] [profile ...].
import assert from 'node:assert/strict';
import { Vector3, Float32BufferAttribute, Mesh, BufferGeometry } from 'three';
import { profiles, createAuditRig } from './rig-audit-fixture.mjs';
import { BUILTIN_POSES } from '../packages/bundled/src/index.ts';
import { garmentSourceIndices, getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { inspectCrossings } from '../apps/web/src/lib/rig3d/mesh-quality.ts';

const full = process.argv.includes('--cycles'),
  verify = process.argv.includes('--verify');
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const sites = ['belly', 'sternum', 'chestL', 'gluteL', 'innerThighL'];
const asMm = (d) => Math.round(1e5 * d) / 100;
const vector = new Vector3();
const pending = [];

function probe(rig, site) {
  const body = rig.root.getObjectByName('torso_skin'),
    g = body.geometry;
  const s = rig.resolveSkinSite(site);
  assert(s, site);
  const { modelPoint: point, modelNormal: normal } = s;
  let center = -1;
  for (let i = 0; i < g.attributes.position.count; i++) {
    if (vector.fromBufferAttribute(g.attributes.position, i).distanceToSquared(point) < 1e-12) {
      center = i;
      break;
    }
  }
  assert(center >= 0 && normal.length() > 0.99);
  const hidden = !g.index.array.includes(center);
  const asset = getUniversalHumanAsset();
  // Keep the same local patch throughout the movement. It includes the original
  // skin even where the renderer omits a face, plus every linked layer.
  const vertices = [],
    indices = [],
    faces = [],
    centerPanels = [];
  const seen = new Set();
  rig.root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.visible || seen.has(o.geometry)) return;
    const geo = o.geometry;
    const src = garmentSourceIndices(geo);
    if (o !== body && !src) return;
    seen.add(geo);
    const skin = o === body;
    const srcIds = skin ? asset.torsoSrc : src;
    const p = geo.attributes.position,
      idx = skin ? asset.torsoTris : geo.index.array;
    const close = new Uint8Array(p.count);
    for (let i = 0; i < p.count; i++) {
      if (vector.fromBufferAttribute(p, i).distanceToSquared(point) <= 0.15 ** 2) close[i] = 1;
      if (!skin && srcIds[i] === asset.torsoSrc[center]) centerPanels.push({ name: o.name, distance: asMm(vector.distanceTo(point)) });
    }
    const local = new Map();
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2];
      if (!close[a] && !close[b] && !close[c]) continue;
      faces.push({ name: o.name, i: i / 3, skin });
      for (const j of [a, b, c]) {
        if (!local.has(j)) {
          local.set(j, vertices.length);
          vertices.push({ o, j, p, skin, rest: new Vector3().fromBufferAttribute(p, j) });
        }
        indices.push(local.get(j));
      }
    }
  });
  const patch = new BufferGeometry();
  patch.setIndex(indices);
  const q = new Float32BufferAttribute(new Float32Array(vertices.length * 3), 3);
  patch.setAttribute('position', q);
  const mesh = new Mesh(patch);
  const axis = new Vector3(0, 1, 0).cross(normal).normalize();
  const control = (frame) => {
    if (frame === 37) {
      assert(rig.removeSkinContact('probe'));
      return;
    }
    if (frame > 36) return;
    const phase = Math.min(1, Math.max(0, (frame - 10) / 18));
    const reach = Math.sin(phase * Math.PI);
    assert(
      rig.addSkinContact({
        id: 'probe',
        mode: 'press',
        space: 'model',
        worldPoint: point,
        normal,
        radiusMm: 14 + 8 * reach,
        depthMm: 7,
        pullVector: axis.clone().multiplyScalar(8 * reach),
      }),
    );
  };
  const read = () => {
    let skinMotion = 0,
      clothMotion = 0,
      affected = 0;
    rig.root.updateMatrixWorld(true);
    for (let k = 0; k < vertices.length; k++) {
      const { o, j, p, rest, skin } = vertices[k];
      const d = vector.fromBufferAttribute(p, j).distanceTo(rest);
      if (skin) skinMotion = Math.max(skinMotion, d);
      else {
        clothMotion = Math.max(clothMotion, d);
        if (d > 1e-6) affected++;
      }
      o.getVertexPosition(j, vector).applyMatrix4(o.matrixWorld);
      assert(Number.isFinite(vector.lengthSq()));
      q.setXYZ(k, vector.x, vector.y, vector.z);
    }
    const { pairs } = inspectCrossings(mesh, Infinity);
    const crossed = { skin: 0, cloth: 0, mixed: 0 };
    const examples = [];
    for (const [a, b] of pairs) {
      const A = faces[a],
        B = faces[b];
      crossed[A.skin !== B.skin ? 'mixed' : A.skin ? 'skin' : 'cloth']++;
      if (examples.length < 3) examples.push([A.name, A.i, B.name, B.i]);
    }
    const stretch = g.attributes.skinStretch;
    return {
      center,
      hidden,
      centerPanels,
      faces: faces.length,
      vertices: vertices.length,
      skinMm: asMm(skinMotion),
      clothMm: asMm(clothMotion),
      affected,
      intensity: +stretch.getY(center).toFixed(4),
      strain: +stretch.getX(center).toFixed(4),
      crossed,
      examples,
    };
  };
  return {
    control,
    read,
    dispose() {
      patch.dispose();
      mesh.material.dispose();
    },
  };
}

for (const name of names.length ? names : Object.keys(profiles)) {
  const rig = createAuditRig(name);
  try {
    let t = 0;
    const advance = () => rig.update(1 / 60, (t += 1 / 60));
    rig.setDetailViewDistance(0.35);
    for (let i = 0; i < 4; i++) advance();
    for (const pose of ['squat-stand', 'sit-couch-relax']) {
      rig.applyPose(BUILTIN_POSES[pose]);
      rig.setAnimationState({ bodyLoop: 'pose-static' });
      for (let i = 0; i < 34; i++) advance();
      for (const site of sites) {
        const sample = probe(rig, site);
        for (let cycle = 1; cycle <= (full ? 2 : 1); cycle++) {
          for (let frame = 0; frame <= 64; frame++) {
            if (frame) {
              sample.control(frame);
              advance();
            }
            if (!full && ![0, 10, 19, 36, 44, 64].includes(frame)) continue;
            const row = { name, pose, site, cycle, frame, ...sample.read() };
            console.log(JSON.stringify(row));
            if (!verify) continue;
            if (row.crossed.skin || row.crossed.mixed || row.crossed.cloth) pending.push([row, 'crossing']);
            if (row.clothMm > 15 || row.skinMm > 15 || !Number.isFinite(row.strain) || row.intensity < 0 || row.intensity > 1)
              pending.push([row, 'range']);
            if (frame > 0 && frame <= 36 && (!(row.intensity > 0) || !row.affected || !row.skinMm)) pending.push([row, 'inactive']);
            if (frame === 0 || frame === 64) {
              if (row.intensity || row.strain || row.skinMm || row.affected) pending.push([row, 'rest']);
            } else if (frame === 10 || frame === 19) {
              if (row.intensity <= 0.4 || row.skinMm < 1 || row.clothMm < 0.5) pending.push([row, 'pressure']);
              if (row.centerPanels.some((v) => v.distance < 22) && !row.affected) pending.push([row, 'transfer']);
            }
          }
        }
        sample.dispose();
      }
    }
  } finally {
    rig.dispose();
  }
}
if (pending.length) {
  console.error(pending.slice(0, 4));
  throw Error(pending.length + ' violations');
}
