import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig, registerRig3DAttachmentHook, unregisterRig3DAttachmentHook } from '../src/lib/rig3d';
import { computeShadeProxy, type ShadeVolumes } from '../src/lib/rig3d/shade-proxy';

// Phase 2 designed shading: anime styles shade simple volumes (proxy normals) instead of every polygon, with a
// shadow-bias channel; editorial realism keeps the mesh normals.

type Style = Parameters<typeof resolveArtStyle>[0];

function build(style: Style, traits: Record<string, string> = {}, dressState: 'basewear' | 'clothed' = 'basewear') {
  const pal = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', ...traits } as never, { actorId: 'shade-test', age: 30, dressState });
  return buildProceduralAnimeRig(pal, resolveArtStyle(style).render);
}

const mesh = (rig: ReturnType<typeof build>, name: string) => rig.root.getObjectByName(name) as THREE.SkinnedMesh;
const restOf = (m: THREE.SkinnedMesh, bone: string) => {
  const i = m.skeleton.bones.findIndex((b) => b.name === bone);
  return new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i]!.clone().invert());
};
const proxyDir = (attr: THREE.BufferAttribute, i: number) => new THREE.Vector3(attr.getX(i), attr.getY(i), attr.getZ(i)).normalize();
const deg = (a: THREE.Vector3, b: THREE.Vector3) => THREE.MathUtils.radToDeg(a.angleTo(b));

/** Front abdomen vertices: trunk skin between the navel and the lower ribs. */
function abdomen(torso: THREE.SkinnedMesh) {
  const hips = restOf(torso, 'hips');
  const chest = restOf(torso, 'chest');
  const pos = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
  const out: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > hips.y + 0.08 && y < chest.y - 0.05 && Math.abs(pos.getX(i)) < 0.09 && pos.getZ(i) > hips.z + 0.03) out.push(i);
  }
  return out;
}

describe('designed shading: proxy normals', () => {
  it('gives anime skin a smooth volume normal that ignores dents in the mesh', () => {
    const rig = build('soft-anime-cel');
    const torso = mesh(rig, 'torso_skin');
    const geo = torso.geometry;
    const proxy = geo.getAttribute('aShadeProxy') as THREE.BufferAttribute;
    expect(proxy, 'torso_skin carries aShadeProxy').toBeTruthy();
    expect(proxy.count).toBe(geo.getAttribute('position').count);
    const patch = abdomen(torso);
    expect(patch.length).toBeGreaterThan(40);
    // The abdomen front faces forward like a volume, not like its polygons.
    const front = new THREE.Vector3(0, 0, 1);
    const centre = patch.filter((i) => Math.abs(geo.getAttribute('position').getX(i)) < 0.025);
    for (const i of centre) expect(deg(proxyDir(proxy, i), front)).toBeLessThan(25);

    // Dent the patch: push a vertex 12 mm in and replace the buffer, as a slider rebuild does.
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const v = centre[Math.floor(centre.length / 2)]!;
    const before = proxyDir(proxy, v);
    const dented = pos.clone();
    const n = new THREE.Vector3().fromBufferAttribute(nrm, v);
    dented.setXYZ(v, pos.getX(v) - n.x * 0.012, pos.getY(v) - n.y * 0.012, pos.getZ(v) - n.z * 0.012);
    geo.setAttribute('position', dented);
    // The dent's rim: vertices sharing a triangle with the dented one.
    const index = geo.index!;
    const ring = new Set<number>();
    for (let t = 0; t < index.count; t += 3) {
      const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
      if (tri.includes(v)) for (const k of tri) if (k !== v) ring.add(k);
    }
    expect(ring.size).toBeGreaterThan(3);
    // The dented mesh's own normals swing hard around the dent...
    const meshNormals = geo.clone();
    meshNormals.computeVertexNormals();
    const mn = meshNormals.getAttribute('normal') as THREE.BufferAttribute;
    const undented = geo.clone();
    undented.setAttribute('position', pos);
    undented.computeVertexNormals();
    const un = undented.getAttribute('normal') as THREE.BufferAttribute;
    const swing = Math.max(
      ...[...ring].map((k) => deg(new THREE.Vector3().fromBufferAttribute(mn, k), new THREE.Vector3().fromBufferAttribute(un, k))),
    );
    expect(swing).toBeGreaterThan(8);
    const ringBefore = [...ring].map((k) => proxyDir(proxy, k));
    rig.update(1 / 60, 1 / 60);
    const after = geo.getAttribute('aShadeProxy') as THREE.BufferAttribute;
    expect(after, 'the proxy is recomputed for the new buffer').not.toBe(proxy);
    // ...while the shading normal stays on the volume.
    expect(deg(proxyDir(after, v), before)).toBeLessThan(1.5);
    [...ring].forEach((k, j) => expect(deg(proxyDir(after, k), ringBefore[j]!)).toBeLessThan(1.5));
    rig.dispose();
  });

  it('follows a live slider once the drag settles', async () => {
    const pal = rigPaletteFromVisualSpec({ chestStyle: 'developed' } as never, { actorId: 'shade-test', age: 30, dressState: 'basewear' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('soft-anime-cel').render);
    type Vols = { chest: Array<{ prot: number }> };
    const torso = mesh(rig, 'torso_skin');
    const before = torso.geometry.getAttribute('aShadeProxy');
    const prot = Math.max(...(rig.root.userData.shadeVolumes as Vols).chest.map((c) => c.prot));
    expect(rig.previewPalette!({ ...pal, chestScale: 1.35 })).toBe(true);
    rig.update(1 / 60, 1 / 60);
    // Mid-drag the old proxy stays (no refit per drag step)...
    expect(torso.geometry.getAttribute('aShadeProxy')).toBe(before);
    await new Promise((r) => setTimeout(r, 180));
    rig.update(1 / 60, 2 / 60);
    // ...and once the drag pauses the volumes are refitted to the new chest.
    expect(torso.geometry.getAttribute('aShadeProxy')).not.toBe(before);
    expect(Math.max(...(rig.root.userData.shadeVolumes as Vols).chest.map((c) => c.prot))).toBeGreaterThan(prot);
    rig.dispose();
  });

  it('uses capsules for limbs and blends volumes by skin weight', () => {
    const rig = build('semi-realistic-anime');
    const torso = mesh(rig, 'torso_skin');
    const proxy = torso.geometry.getAttribute('aShadeProxy') as THREE.BufferAttribute;
    const pos = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
    const sIdx = torso.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
    const sW = torso.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
    const thigh = torso.skeleton.bones.findIndex((b) => b.name === 'lThigh');
    const a = restOf(torso, 'lThigh');
    const b = restOf(torso, 'lShin');
    const axis = b.clone().sub(a).normalize();
    let n = 0;
    for (let i = 0; i < pos.count; i++) {
      if (sIdx.getX(i) !== thigh || sW.getX(i) < 0.98) continue;
      const p = new THREE.Vector3().fromBufferAttribute(pos, i);
      const t = p.clone().sub(a).dot(axis) / a.distanceTo(b);
      if (t < 0.35 || t > 0.65) continue;
      // Mid-thigh: the normal is perpendicular to the bone (a capsule), whatever the polygons do.
      expect(Math.abs(proxyDir(proxy, i).dot(axis))).toBeLessThan(0.08);
      n++;
    }
    expect(n).toBeGreaterThan(20);
    rig.dispose();
  });

  it('fits the volumes to the current body: a developed chest gets chest volumes, a flat one does not', () => {
    const flat = build('soft-anime-cel', { chestStyle: 'flat', bodyPreset: 'lean' });
    const full = build('soft-anime-cel', { chestStyle: 'developed' });
    type Vols = { chest: Array<{ prot: number }>; trunk: { yTop: number; yBot: number } };
    const vf = flat.root.userData.shadeVolumes as Vols;
    const vd = full.root.userData.shadeVolumes as Vols;
    expect(vd.chest.length).toBe(2);
    expect(Math.min(...vd.chest.map((c) => c.prot))).toBeGreaterThan(Math.max(0, ...vf.chest.map((c) => c.prot)));
    const tall = build('soft-anime-cel', { heightPct: '118' });
    const short = build('soft-anime-cel', { heightPct: '82' });
    const span = (r: typeof tall) => (r.root.userData.shadeVolumes as Vols).trunk.yTop - (r.root.userData.shadeVolumes as Vols).trunk.yBot;
    expect(span(tall) / span(short)).toBeGreaterThan(1.2);
    for (const r of [flat, full, tall, short]) r.dispose();
  });
});

describe('designed shading: shadow bias', () => {
  it.each(['82', '100', '118'])('confines the jaw shadow to the throat at height setting %s', (heightPct) => {
    const rig = build('soft-anime-cel', { heightPct, topStyle: 'tank', bottomStyle: 'shorts' }, 'clothed');
    try {
      const volumes = rig.root.userData.shadeVolumes as ShadeVolumes;
      const chin = volumes.chin!;
      const scale = Number(heightPct) / 100;
      let throat = 0;
      let spill = 0;
      for (const m of [mesh(rig, 'head_skin'), mesh(rig, 'torso_skin')]) {
        const proxy = m.geometry.getAttribute('aShadeProxy');
        const pos = m.geometry.getAttribute('position');
        // Subtract all other biases, including the shadow under clothing.
        const withoutJaw = computeShadeProxy(m, { volumes: { ...volumes, chin: null }, painters: [], amount: 1 }, 'skinned');
        const p = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          const extra = proxy.getW(i) - withoutJaw.getW(i);
          if (extra <= 0.001) continue;
          p.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
          const below = chin.y - p.y;
          if (Math.abs(p.x - chin.x) > 0.09 * scale || below > 0.09 * scale) spill++;
          if (below > 0 && below < 0.05 * scale && Math.abs(p.x - chin.x) < 0.04 && extra > 0.5) throat++;
        }
      }
      expect(spill).toBe(0);
      expect(throat).toBeGreaterThan(20);
    } finally {
      rig.dispose();
    }
  });

  it('keeps the face front lit and the throat under the jaw shadowed', () => {
    const rig = build('soft-anime-cel');
    const head = mesh(rig, 'head_skin');
    const hp = head.geometry.getAttribute('aShadeProxy') as THREE.BufferAttribute;
    const mask = head.geometry.getAttribute('aFaceFlatMask') as THREE.BufferAttribute;
    let face = 0;
    for (let i = 0; i < hp.count; i++)
      if (mask.getX(i) > 0.9) {
        // A little less under a small chin, which curves away sooner.
        expect(hp.getW(i) - 1).toBeLessThan(-0.8);
        face++;
      }
    expect(face).toBeGreaterThan(50);
    let jaw = 0;
    for (const m of [head, mesh(rig, 'torso_skin')]) {
      const a = m.geometry.getAttribute('aShadeProxy') as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) if (a.getW(i) - 1 > 0.5) jaw++;
    }
    expect(jaw).toBeGreaterThan(20);
    rig.dispose();
  });
});

describe('designed shading: generic bias hook', () => {
  it('lets an attachment paint the bias channel on the rig surfaces, and take it back', () => {
    let off: (() => void) | undefined;
    registerRig3DAttachmentHook({
      id: 'test.shade-bias',
      mount: (ctx) => {
        // Everything below the hips joint stays in shadow.
        const hipsY = ctx.anchors.hipsCenter.y;
        off = ctx.registerShadowBias?.('test.below-hips', (_x, y) => (y < hipsY - 0.3 ? 1 : 0));
      },
    });
    try {
      const rig = build('soft-anime-cel');
      const torso = mesh(rig, 'torso_skin');
      const shin = (a: THREE.BufferAttribute) => {
        const pos = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
        let n = 0,
          sum = 0;
        for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.4) ((sum += a.getW(i) - 1), n++);
        return sum / n;
      };
      expect(off).toBeTypeOf('function');
      expect(shin(torso.geometry.getAttribute('aShadeProxy') as THREE.BufferAttribute)).toBeGreaterThan(0.95);
      off!();
      rig.update(1 / 60, 1 / 60);
      expect(shin(torso.geometry.getAttribute('aShadeProxy') as THREE.BufferAttribute)).toBeLessThan(0.3);
      rig.dispose();
    } finally {
      unregisterRig3DAttachmentHook('test.shade-bias');
    }
  });
});

describe('designed shading: editorial realism', () => {
  it('keeps the mesh normals and the existing face normals', () => {
    const rig = build('editorial-realism');
    expect(mesh(rig, 'torso_skin').geometry.getAttribute('aShadeProxy')).toBeUndefined();
    const head = mesh(rig, 'head_skin');
    const hp = head.geometry.getAttribute('aShadeProxy') as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i += 37) {
      expect(hp.getW(i)).toBe(1);
      expect(Math.hypot(hp.getX(i), hp.getY(i), hp.getZ(i))).toBeCloseTo(1, 5);
    }
    const mat = (Array.isArray(head.material) ? head.material[0] : head.material) as THREE.Material;
    expect(mat.userData.shadeProxy).toBe(true);
    rig.dispose();
  });
});
