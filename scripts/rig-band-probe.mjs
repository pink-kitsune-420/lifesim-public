import { Mesh, BufferGeometry, Float32BufferAttribute, Vector3, Vector4 } from 'three';
import { garmentSourceIndices, getUniversalHumanAsset } from '../apps/web/src/lib/rig3d/universal-human-data.ts';
import { inspectCrossings, inspectMeshQuality } from '../apps/web/src/lib/rig3d/mesh-quality.ts';

// Collar, or the wider coat band. Select on the welded reference body,
// then follow exactly the same faces through every proportion and frame.
function atTorso(asset, source, coat) {
  const i = 3 * source,
    k = asset.meta.posQuant;
  const y = asset.bodyPos[i + 1] / k;
  if (coat) return y >= 0.94 && y <= 1.438;
  return y >= 1.3 && y <= 1.438 && Math.abs(asset.bodyPos[i] / k) <= 0.19;
}

// Shared by the numeric audits and the optional local developer viewer.
// Always count original skin, including masked faces and UV splits.
export function bandProbe(rig, skin, band = false) {
  const feet = band === 'feet';
  // Keep the original boolean form for the hip and shoulder checks.
  const upper = band === true;
  const coat = band === 'coat';
  const bySource = band === 'collar' || coat;
  const details = upper || feet || bySource;
  const asset = getUniversalHumanAsset();
  const { boneInverses: bi, bones } = skin.skeleton;
  function center(name) {
    return new Vector3().setFromMatrixPosition(bi[bones.findIndex((b) => b.name === name)].clone().invert());
  }
  // Include any triangle touching the band. Test all original skin,
  // including faces normally hidden by clothing, with no pair limit.
  const h = center('lThigh'),
    knee = center('lShin'),
    foot = center('lFoot');
  const leg = h.y - knee.y,
    shin = knee.y - foot.y;
  const hips = center('hips');
  const trunk = center('lUpperArm').y - hips.y;
  const hi = feet ? foot.y + shin * 0.42 : upper ? center('neck').y + trunk * 0.16 : h.y + leg * 0.4,
    lo = feet ? -Infinity : upper ? hips.y + trunk * 0.27 : knee.y - shin * 0.4;
  const lookup = [],
    ids = [],
    faces = [];
  const xyz = new Vector3();
  const pieces = bySource
    ? ['head_skin', 'torso_skin', 'jacket_lining', 'torso_clothing', 'underwear_top']
    : feet
      ? ['torso_skin', 'shoes', 'shin']
      : upper
        ? ['torso_skin', 'torso_clothing', 'underwear_top']
        : ['torso_skin', 'pelvis_bottoms', 'thigh', 'shin'];
  for (const name of pieces) {
    const obj = rig.root.getObjectByName(name);
    if (!obj || (bySource && !obj.visible)) continue;
    const g = obj.geometry;
    const pos = g.attributes.position;
    const torso = name === 'torso_skin',
      head = name === 'head_skin',
      skin = torso || head;
    const source = bySource ? (head ? asset.headSrc : torso ? asset.torsoSrc : garmentSourceIndices(g)) : null;
    if (bySource && !source) throw Error('Missing source map for ' + name);
    const visible = torso
      ? new Set(Array.from({ length: g.index.count / 3 }, (_, i) => [...g.index.array.slice(3 * i, 3 * i + 3)].join('/')))
      : undefined;
    const all = torso ? asset.torsoTris : g.index.array;
    const group = new Map();
    for (let i = 0; i < all.length; i += 3) {
      const a = all[i],
        b = all[i + 1],
        c = all[i + 2];
      const t = [pos.getY(a), pos.getY(b), pos.getY(c)];
      if (bySource) {
        if (!atTorso(asset, source[a], coat) && !atTorso(asset, source[b], coat) && !atTorso(asset, source[c], coat)) continue;
      } else if (Math.min(...t) > hi || Math.max(...t) < lo) continue;
      for (let l = 0; l < 3; l++) {
        const vertex = all[i + l];
        if (!group.has(vertex)) {
          group.set(vertex, lookup.length);
          lookup.push({ obj, vertex });
        }
        ids.push(group.get(vertex));
      }
      faces.push({
        skin,
        at:
          feet || bySource
            ? name
            : upper
              ? bones[g.attributes.skinIndex.getX(a)].name.replace(/^[lr](Upper|Shoulder|Fore)/, '$1')
              : (t[0] + t[1] + t[2]) / 3 > (h.y + knee.y) / 2
                ? 'hip'
                : 'knee',
        name,
        index: i / 3,
        visible: !visible || visible.has(a + '/' + b + '/' + c),
      });
    }
  }
  if (!faces.some((f) => f.skin) || (!feet && !faces.some((f) => !f.skin))) throw Error('Missing skin or panel');
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(lookup.length * 3), 3));
  geo.setIndex(ids);
  const mesh = new Mesh(geo);
  const normal = new Vector4();
  if (bySource) geo.setAttribute('normal', new Float32BufferAttribute(new Float32Array(lookup.length * 3), 3));
  const stats = {
    skin: faces.filter((f) => f.skin).length,
    cloth: faces.filter((f) => !f.skin).length,
    visible: faces.filter((f) => f.skin && f.visible).length,
  };
  return function (bind, markers, highlight) {
    for (const [i, { obj, vertex }] of lookup.entries()) {
      if (bind) xyz.fromBufferAttribute(obj.geometry.attributes.position, vertex);
      else obj.getVertexPosition(vertex, xyz);
      if (bySource) {
        const n = obj.geometry.attributes.normal;
        normal.set(n.getX(vertex), n.getY(vertex), n.getZ(vertex), 0);
        if (!bind) {
          xyz.applyMatrix4(obj.matrixWorld);
          obj.applyBoneTransform(vertex, normal).applyMatrix4(obj.matrixWorld);
        }
        normal.normalize();
        if (!Number.isFinite(normal.lengthSq())) throw Error('Invalid normal');
        geo.attributes.normal.setXYZ(i, normal.x, normal.y, normal.z);
      }
      if (!Number.isFinite(xyz.lengthSq())) throw Error('Invalid point');
      geo.attributes.position.setXYZ(i, xyz.x, xyz.y, xyz.z);
    }
    geo.attributes.position.needsUpdate = true;
    const { count, pairs } = inspectCrossings(mesh, Infinity);
    const counts = details
      ? { skin: 0, cloth: 0, mixed: 0, visible: 0 }
      : { skin: 0, cloth: 0, mixed: 0, visible: 0, kneeSkin: 0, kneeCloth: 0, kneeMixed: 0 };
    const parts = {},
      examples = [];
    for (const [i, j] of pairs) {
      const a = faces[i],
        b = faces[j];
      const type = a.skin !== b.skin ? 'mixed' : a.skin ? 'skin' : 'cloth';
      counts[type]++;
      if (type === 'mixed' && a.visible && b.visible) counts.visible++;
      if (!details && (a.at === 'knee' || b.at === 'knee')) counts['knee' + type[0].toUpperCase() + type.slice(1)]++;
      if (details && examples.length < 2) examples.push([a.name, a.index, b.name, b.index]);
      const pair = details
        ? [+a.skin + '-' + a.at, +b.skin + '-' + b.at].sort().join('/')
        : [a.name + '-' + a.at, b.name + '-' + b.at].sort().join('/');
      parts[pair] = (parts[pair] || 0) + 1;
    }
    if (counts.skin + counts.cloth + counts.mixed !== count) throw Error('Missing crossing');
    if (markers) {
      const seen = new Set();
      for (const pair of pairs)
        for (const i of pair) {
          if (seen.has(i)) continue;
          seen.add(i);
          const center = new Vector3();
          for (let j = 0; j < 3; j++) center.add(xyz.fromBufferAttribute(geo.attributes.position, ids[3 * i + j]));
          markers.push(center.multiplyScalar(1 / 3));
        }
    }
    if (bySource) {
      const flagged = [];
      const mark = (i, why) => {
        const face = faces[i];
        if (flagged.length < 8) flagged.push([face.name, face.index, why, face.visible]);
        if (highlight) highlight(face.name, face.index, why, face.visible);
      };
      let minFacing = 1,
        degenerate = 0;
      const q = inspectMeshQuality(geo, {
        visitFace(i, quality, dot, area) {
          if (!Number.isFinite(area) || !Number.isFinite(quality) || area <= 0) {
            degenerate++;
            mark(i, 'degenerate');
          }
          if (dot !== null) minFacing = Math.min(minFacing, dot);
          if (dot < 0) mark(i, 'fold');
          if (quality < 0.06) mark(i, 'sliver');
        },
      });
      for (const [a, b] of pairs) {
        mark(a, 'cross');
        mark(b, 'cross');
      }
      const { folded, slivers, worstQuality, normalMismatch } = q;
      return {
        ...stats,
        counts,
        parts,
        examples,
        quality: { folded, slivers, degenerate, normalMismatch, worstQuality: +worstQuality.toFixed(6), minFacing: +minFacing.toFixed(6) },
        flagged,
      };
    }
    return details ? { ...stats, counts, parts, examples } : { ...stats, counts, parts };
  };
}
