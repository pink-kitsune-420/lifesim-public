import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec, zipEntries } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  createAnimeToonMaterial,
  createLinearDepthMaterial,
  createOutlineMesh,
  createZipBytes,
  positionCameraForRig,
  projectJointsToScreen2D,
} from '../src/lib/rig3d';

describe('Universal 3D Anime-Cel Rig & Multi-Pass AI Exporter', () => {
  it('writes valid standard ZIP archives round-tripped through zipEntries', async () => {
    const pngDummy = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const zipBytes = createZipBytes([
      { name: 'turnaround/color_000.png', data: pngDummy },
      { name: 'turnaround/color_000.txt', data: 'semi-realistic 2d anime girl, auburn hair' },
    ]);
    const entries = zipEntries(zipBytes);
    expect(entries.map((e) => e.name)).toEqual(['turnaround/color_000.png', 'turnaround/color_000.txt']);
    expect(await entries[0]!.read()).toEqual(pngDummy);
    expect(new TextDecoder().decode(await entries[1]!.read())).toContain('auburn hair');
  });

  it.each(['joggers', 'chinos'])('covers both legs for the %s wardrobe preset', (bottomStyle) => {
    const pal = rigPaletteFromVisualSpec({ bottomStyle }, { actorId: 'test-actor' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('semi-realistic-anime').render);
    try {
      const trousers = rig.root.getObjectByName('pelvis_bottoms') as THREE.Mesh;
      for (const side of ['l', 'r']) {
        const thigh = rig.root.getObjectByName(side + 'Hip')!.getObjectByName('thigh') as THREE.Mesh;
        const shin = rig.root.getObjectByName(side + 'Knee')!.getObjectByName('shin') as THREE.Mesh;
        expect(thigh.material).toBe(trousers.material);
        expect(shin.material).toBe(trousers.material);
      }
    } finally {
      rig.dispose();
    }
  });

  it('scales height non-uniformly without inflating chest/body width', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    function measure(heightPct: string, buildPct = '100') {
      const palette = rigPaletteFromVisualSpec({ heightPct, buildPct, bodyPreset: 'average' }, { actorId: 'test-actor' });
      const rig = buildProceduralAnimeRig(palette, render);
      try {
        rig.applyPose(BUILTIN_POSES['studio-stand']!);
        const metrics = rig.getBoundingMetrics();
        const chest = rig.root.getObjectByName('torso_skin')!;
        const chestWidth = new THREE.Box3().setFromObject(chest).getSize(new THREE.Vector3()).x;
        const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 30);
        positionCameraForRig(camera, rig, 'full', 0, 0.06, 1);
        const crown = new THREE.Vector3(0, metrics.maxY, 0).project(camera).y;
        const feet = new THREE.Vector3(0, metrics.minY, 0).project(camera).y;
        expect(crown).toBeLessThan(1);
        expect(feet).toBeGreaterThan(-1);
        return { height: metrics.height, chestWidth, screenHeight: crown - feet };
      } finally {
        rig.dispose();
      }
    }
    const short = measure('82'),
      average = measure('100'),
      tall = measure('118');
    expect(short.height).toBeLessThan(average.height);
    expect(average.height).toBeLessThan(tall.height);
    expect(tall.height / short.height).toBeGreaterThan(1.32);
    // Non-uniform height: changing height does not make the torso wider/heavier (only minor rotated-AABB delta < 1cm)
    expect(Math.abs(tall.chestWidth - short.chestWidth)).toBeLessThan(0.01);
    expect(tall.chestWidth / tall.height).toBeLessThan((short.chestWidth / short.height) * 0.8);
    expect(tall.screenHeight / short.screenHeight).toBeGreaterThan(1.3);
    expect(measure('100', '125').chestWidth).toBeGreaterThan(average.chestWidth * 1.15);
  });

  it('fits the eye sockets to the selected eye size while preserving the jaw and skull', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const small = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ eyeSizePct: '85' }, { actorId: 'test-actor' }), render);
    const large = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ eyeSizePct: '118' }, { actorId: 'test-actor' }), render);
    try {
      const head = (small.root.getObjectByName('head_skin') as THREE.Mesh).geometry;
      const a = head.getAttribute('position');
      const b = (large.root.getObjectByName('head_skin') as THREE.Mesh).geometry.getAttribute('position');
      const uv = head.getAttribute('uv');
      let socketChange = 0;
      let distantChange = 0;
      for (let i = 0; i < a.count; i++) {
        const delta = Math.abs(a.getZ(i) - b.getZ(i)) + Math.abs(a.getY(i) - b.getY(i));
        const u = Math.abs(uv.getX(i) - 0.5),
          v = uv.getY(i);
        if (u > 0.035 && u < 0.085 && v > 0.46 && v < 0.55) socketChange = Math.max(socketChange, delta);
        if (v < 0.26 || v > 0.78) distantChange = Math.max(distantChange, delta);
      }
      expect(socketChange).toBeGreaterThan(0.001);
      expect(distantChange).toBeLessThan(0.0001);
    } finally {
      small.dispose();
      large.dispose();
    }
  });

  it('changes the outer jaw without stretching the lips', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const build = (jawWidthPct: string) => buildProceduralAnimeRig(rigPaletteFromVisualSpec({ jawWidthPct }, { actorId: 'test-actor' }), render);
    const narrow = build('80'),
      broad = build('120');
    try {
      const head = (narrow.root.getObjectByName('head_skin') as THREE.Mesh).geometry;
      const a = head.getAttribute('position'),
        uv = head.getAttribute('uv');
      const b = (broad.root.getObjectByName('head_skin') as THREE.Mesh).geometry.getAttribute('position');
      let jawDelta = 0,
        lipDelta = 0;
      for (let i = 0; i < a.count; i++) {
        const delta = Math.abs(b.getX(i) - a.getX(i));
        const u = Math.abs(uv.getX(i) - 0.5),
          v = uv.getY(i);
        if (v > 0.14 && v < 0.34) {
          if (u < 0.035) lipDelta = Math.max(lipDelta, delta);
          if (u > 0.11) jawDelta = Math.max(jawDelta, delta);
        }
      }
      expect(jawDelta).toBeGreaterThan(0.006);
      expect(lipDelta).toBeLessThan(0.0001);
    } finally {
      narrow.dispose();
      broad.dispose();
    }
  });

  it('keeps chin-below-lip monotonicity across all 6 face shapes and chin sliders without NaNs', () => {
    const render = resolveArtStyle('semi-realistic-anime').render;
    const shapes = ['oval', 'heart', 'diamond', 'square', 'round', 'long'] as const;
    for (const faceShape of shapes) {
      for (const chinLengthPct of ['80', '100', '120']) {
        const rig = buildProceduralAnimeRig(rigPaletteFromVisualSpec({ faceShape, chinLengthPct }, { actorId: 'test-actor' }), render);
        try {
          const head = (rig.root.getObjectByName('head_skin') as THREE.Mesh).geometry;
          const pos = head.getAttribute('position');
          const uv = head.getAttribute('uv');
          let minChinY = Infinity;
          let maxLipLowerY = -Infinity;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i),
              y = pos.getY(i),
              z = pos.getZ(i);
            expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
            const u = Math.abs(uv.getX(i) - 0.5),
              v = uv.getY(i);
            if (u < 0.04 && z > 0.07) {
              if (v > 0.16 && v < 0.21) minChinY = Math.min(minChinY, y);
              if (v > 0.225 && v < 0.245) maxLipLowerY = Math.max(maxLipLowerY, y);
            }
          }
          expect(minChinY).toBeLessThan(maxLipLowerY);
        } finally {
          rig.dispose();
        }
      }
    }
  });

  it('builds layered 3D facial rig, 4-slot modular hair, and supports all 5 art styles & live expressions', () => {
    const styles = ['semi-realistic-anime', 'soft-anime-cel', 'semi-realistic-illustrated', 'painterly-cozy', 'editorial-realism'] as const;

    for (const styleId of styles) {
      const rig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec(
          {
            hairBangs: 'curtain',
            hairBack: 'shoulder',
            hairTexture: 'wavy',
            eyeShape: 'almond',
            browShape: 'soft-arch',
            noseStyle: 'delicate',
            lipFullness: 'medium',
          },
          { actorId: 'test-actor', expression: 'calm' },
        ),
        resolveArtStyle(styleId).render,
      );
      try {
        for (const nodeName of [
          'facial_rig',
          'rEyeBall',
          'lEyeBall',
          'rUpperLid',
          'lUpperLid',
          'rBrow',
          'lBrow',
          'hair_group',
          'hair_cap',
          'hair_bangs',
          'hair_sides',
          'hair_back',
        ]) {
          expect(rig.root.getObjectByName(nodeName)).toBeDefined();
        }
        rig.setExpression?.('happy');
        rig.update(0.016, 4.5);
        rig.setExpression?.('smirk');
        rig.update(0.016, 0.2);
        const m = rig.getBoundingMetrics();
        expect(Number.isFinite(m.height) && m.height > 1.4).toBe(true);
      } finally {
        rig.dispose();
      }
    }
  });

  it('builds procedural 3D anime rig, applies poses & projects OpenPose joints cleanly across 360°', () => {
    const style = resolveArtStyle('semi-realistic-anime');
    const pal = rigPaletteFromVisualSpec(
      {
        skin: 'peach',
        skinUndertone: 'warm',
        bodyPreset: 'athletic',
        chestStyle: 'developed',
        hairBangs: 'curtain',
        hairBack: 'mid-back',
        topStyle: 'hoodie',
        bottomStyle: 'skirt',
        shoeStyle: 'boots',
        bodyFatPct: '15',
        muscleTonePct: '82',
      },
      { actorId: 'test-actor' },
    );

    const rig = buildProceduralAnimeRig(pal, style.render);
    rig.applyPose(BUILTIN_POSES['studio-stand']!);
    const jointsFront = rig.getJointWorldPositions();

    expect(jointsFront.head).toBeDefined();
    expect(jointsFront.neck).toBeDefined();
    expect(jointsFront.rShoulder).toBeDefined();
    expect(jointsFront.lShoulder).toBeDefined();
    expect(jointsFront.rWrist).toBeDefined();
    expect(jointsFront.lAnkle).toBeDefined();
    expect(jointsFront.head!.y).toBeGreaterThan(jointsFront.rHip!.y);

    // Front camera (yaw = 0) places character right shoulder (-X) to viewer left
    const cam = new THREE.PerspectiveCamera(34, 512 / 768, 0.05, 30);
    positionCameraForRig(cam, rig, 'full', 0, 0.08, 1);
    const pFront = projectJointsToScreen2D(jointsFront, cam, 512, 768);
    expect(pFront.head!.visible).toBe(true);
    expect(pFront.rShoulder!.x).toBeLessThan(pFront.lShoulder!.x);
    expect(pFront.head!.y).toBeLessThan(pFront.rAnkle!.y);

    // Back camera (yaw = PI) mirrors left/right screen order consistently
    positionCameraForRig(cam, rig, 'full', Math.PI, 0.08, 1);
    const pBack = projectJointsToScreen2D(jointsFront, cam, 512, 768);
    expect(pBack.rShoulder!.x).toBeGreaterThan(pBack.lShoulder!.x);

    // Bust preset frames closely around upper head/chest
    const bustTarget = positionCameraForRig(cam, rig, 'bust', -0.45, 0.05, 1);
    expect(bustTarget.y).toBeGreaterThan(jointsFront.rHip!.y);

    // Materials & outline helper preserve uniforms & flags
    const mat = createAnimeToonMaterial({ baseColor: '#ecc3a8', render: style.render, faceNormalBlend: 0.75 });
    expect(mat.uniforms.uFaceNormalBlend!.value).toBeCloseTo(0.75);
    const dummy = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mat);
    const ol = createOutlineMesh(dummy, '#4b2a22', 0.003);
    expect(ol.userData.isOutline).toBe(true);
    const dMat = createLinearDepthMaterial(0.5, 2.0);
    expect(dMat.uniforms.uFarDist!.value).toBeCloseTo(2.0);

    dummy.geometry.dispose();
    mat.dispose();
    dMat.dispose();
    rig.dispose();
  });
});
