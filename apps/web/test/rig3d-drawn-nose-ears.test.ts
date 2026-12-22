import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  evaluateUniversalHuman,
  INK_ATTR,
  INK_PART_EAR,
  paintedFaceViewWeights,
  resolveStyleProfile,
  type PaintedFace,
} from '../src/lib/rig3d';
import { outerEarVertices } from '../src/lib/rig3d/auricle';
import { buildHeadGeometry } from '../src/lib/rig3d/universal-human-data';

// Follow-up to the drawn anime mouth: the anime styles draw the nose and ears simply over the anatomical 3D shapes.
// The nose stays flat into 3/4 and a drawn mark carries it until the real nose comes out for the profile; the ears
// keep their outline and their deepest fold but lose every crease, the hull's curls and their soft shading.

type Style = Parameters<typeof resolveArtStyle>[0];
function build(style: Style, traits: Record<string, string> = {}) {
  const pal = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', hairBack: 'low-ponytail', ...traits } as never, {
    actorId: 'nose-ears-test',
    age: 30,
    dressState: 'clothed',
  });
  return buildProceduralAnimeRig(pal, resolveArtStyle(style).render);
}
const deg = THREE.MathUtils.degToRad;
// The painted face needs a canvas; a stand-in that accepts every 2D call (as in rig3d-painted-face.test.ts).
function fakeDocument() {
  const any: object = new Proxy(function () {}, {
    get: (_t, k) => (k === 'canvas' ? canvas : k === Symbol.toPrimitive ? () => 0 : any),
    apply: () => any,
    set: () => true,
  });
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 1 }) : any), set: () => true });
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} };
  return { createElement: () => canvas };
}
beforeEach(() => vi.stubGlobal('document', fakeDocument()));
afterEach(() => vi.unstubAllGlobals());
const part = (geo: THREE.BufferGeometry, i: number) => Math.round((geo.getAttribute(INK_ATTR) as THREE.BufferAttribute).getY(i)) % 64;

describe('drawn anime nose', () => {
  it('stays flat into 3/4 with a drawn mark, and the 3D nose comes out for the profile without a step', () => {
    const front = paintedFaceViewWeights(0, 0);
    const threeQ = paintedFaceViewWeights(deg(-28), 0);
    const half = paintedFaceViewWeights(deg(-50), 0);
    const profile = paintedFaceViewWeights(deg(-90), 0);
    // Front: the painted tick alone.
    expect(front.noseFlat).toBeGreaterThan(0.99);
    expect(front.noseMark).toBeLessThan(0.01);
    // The set 3/4 view: still flat (no shaded 3D nose), the mark fully drawn.
    expect(threeQ.noseFlat).toBeGreaterThan(0.99);
    expect(threeQ.noseMark).toBeGreaterThan(0.95);
    // Halfway to profile the real nose is coming out while the mark still shows.
    expect(half.noseFlat).toBeGreaterThan(0.2);
    expect(half.noseFlat).toBeLessThan(0.9);
    expect(half.noseMark).toBeGreaterThan(0.5);
    // Profile: the real nose is the silhouette; no mark.
    expect(profile.noseFlat).toBeLessThan(0.01);
    expect(profile.noseMark).toBeLessThan(0.01);
    // A 2° sweep through the hand-over: both change smoothly (no pop).
    let prev = paintedFaceViewWeights(deg(-180), 0);
    for (let d = -178; d <= 180; d += 2) {
      const w = paintedFaceViewWeights(deg(d), 0);
      expect(Math.abs(w.noseFlat - prev.noseFlat), `noseFlat at ${d}°`).toBeLessThan(0.12);
      expect(Math.abs(w.noseMark - prev.noseMark), `noseMark at ${d}°`).toBeLessThan(0.12);
      prev = w;
    }
    // Editorial amount: nothing.
    expect(paintedFaceViewWeights(deg(30), 0, 0).noseMark).toBe(0);
  });

  it('draws the mark on the side turning away, and never on a muzzle', () => {
    for (const [traits, drawn] of [
      [{}, true],
      [{ speciesModel: 'anthro-canine' }, false],
    ] as const) {
      const rig = build('soft-anime-cel', traits);
      const pf = rig.paintedFace as PaintedFace;
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      rig.root.updateMatrixWorld(true);
      const look = (yaw: number) => {
        const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
        cam.position.set(Math.sin(deg(yaw)) * 4, 1.6, Math.cos(deg(yaw)) * 4);
        cam.lookAt(0, 1.6, 0);
        cam.updateMatrixWorld(true);
        pf.view(cam, head.matrixWorld, [head]);
        return pf.uniforms.uFaceNoseMark.value.clone();
      };
      const left = look(28),
        right = look(-28),
        front = look(0);
      if (drawn) {
        expect(left.x + left.y).toBeGreaterThan(0.9);
        expect(left.z).toBe(-right.z);
        expect(front.x + front.y).toBeLessThan(0.01);
      } else {
        expect([left.x, left.y, right.x, right.y]).toEqual([0, 0, 0, 0]);
      }
      rig.dispose();
    }
  });
});

describe('drawn anime ears', () => {
  const render = resolveArtStyle('soft-anime-cel').render;
  it.each([
    ['human', '100'],
    ['human', '82'],
    ['human', '118'],
    ['elf', '100'],
  ])('finds the outer ear of a %s head (height %s) on both sides, and nothing of the face', (speciesModel, heightPct) => {
    const pal = rigPaletteFromVisualSpec({ speciesModel, heightPct } as never, { age: 24 });
    const ev = evaluateUniversalHuman(pal, render, resolveStyleProfile(render));
    const g = buildHeadGeometry(ev);
    const lobes: [THREE.Vector3, THREE.Vector3] = [ev.oralLandmarks.earLobeL, ev.oralLandmarks.earLobeR];
    const ear = outerEarVertices(g, lobes);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    const left = Array.from(ear).filter((i) => pos.getX(i) > 0).length;
    const right = ear.length - left;
    expect(left).toBeGreaterThan(200);
    expect(Math.abs(left - right)).toBeLessThan(left * 0.1);
    // The auricle's inside vertices (the seeds) are in; every vertex is near its own lobe and behind the cheek.
    for (const i of [4275, 4276, 2078, 2080]) expect(ear).toContain(i);
    const eyeZ = ev.eyeCenterL.z;
    for (const i of ear) {
      p.fromBufferAttribute(pos, i);
      const lobe = p.x > 0 ? lobes[0] : lobes[1];
      expect(p.distanceTo(lobe)).toBeLessThan(0.075);
      expect(p.z).toBeLessThan(eyeZ - 0.02);
    }
  });

  it('the anime styles give the ears their own ink part with no hull; editorial realism has no line art', () => {
    const rig = build('soft-anime-cel');
    const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
    const ear = head.geometry.userData.inkEarVerts as Uint32Array;
    expect(ear.length).toBeGreaterThan(400);
    const ink = head.geometry.getAttribute(INK_ATTR) as THREE.BufferAttribute;
    for (const i of ear) {
      expect(part(head.geometry, i)).toBe(INK_PART_EAR);
      expect(ink.getX(i)).toBeGreaterThan(0.9);
    }
    // The rest of the head keeps the head's part and full hull.
    const earSet = new Set(ear);
    let others = 0;
    for (let i = 0; i < ink.count; i += 37) {
      if (earSet.has(i)) continue;
      expect(part(head.geometry, i)).not.toBe(INK_PART_EAR);
      others++;
    }
    expect(others).toBeGreaterThan(50);
    rig.dispose();

    const editorial = build('editorial-realism');
    const eh = editorial.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
    expect(eh.geometry.userData.inkEarVerts).toBeUndefined();
    expect(eh.geometry.getAttribute(INK_ATTR)).toBeUndefined();
    editorial.dispose();
  });

  it("a head with grown fantasy ears keeps the painted face's corrective shapes and its shading volume", () => {
    for (const speciesModel of ['elf', 'orc', 'goblin']) {
      const rig = build('soft-anime-cel', { speciesModel });
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      expect(rig.root.getObjectByName('species_pinna_1'), speciesModel).toBeTruthy();
      expect(
        (head.geometry.morphAttributes.position ?? []).map((a) => a.name),
        speciesModel,
      ).toEqual(['paint_eye_fill', 'paint_nose_flat', 'paint_chin_sharp', 'paint_lips_flat', 'paint_lower_face', 'paint_profile_nose']);
      expect(head.geometry.userData.shadeHead, speciesModel).toBeTruthy();
      rig.dispose();
    }
  });

  it('a fantasy pinna is all ear to the line art and its inner bowl is one flat tone (shaded in editorial)', () => {
    const tones = (style: Style) => {
      const rig = build(style, { speciesModel: 'elf' });
      const pinnae: THREE.Mesh[] = [];
      rig.root.traverse((o) => {
        if (/^species_pinna_/.test(o.name) && (o as THREE.Mesh).isMesh) pinnae.push(o as THREE.Mesh);
      });
      expect(pinnae.length, String(style)).toBe(2);
      const seen = new Set<string>();
      for (const m of pinnae) {
        if (style !== 'editorial-realism') {
          expect(m.userData.inkEar).toBe(true);
          for (let i = 0; i < m.geometry.getAttribute('position').count; i += 11) expect(part(m.geometry, i)).toBe(INK_PART_EAR);
        }
        const tint = m.geometry.getAttribute('regionTint') as THREE.BufferAttribute;
        for (let i = 0; i < tint.count; i++) {
          if (tint.getW(i) > 0.01) continue; // only fully pigmented vertices
          seen.add([tint.getX(i), tint.getY(i), tint.getZ(i)].map((v) => v.toFixed(3)).join(','));
        }
      }
      rig.dispose();
      return seen.size;
    };
    expect(tones('soft-anime-cel')).toBe(1);
    expect(tones('editorial-realism')).toBeGreaterThan(3);
  });
});
