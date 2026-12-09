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
  resolveStudioLighting,
} from '../src/lib/rig3d';

describe('Universal 3D Skinned Human Rig & Multi-Pass AI Exporter', () => {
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

  it.each(['joggers', 'chinos'])('covers both legs cleanly for the %s wardrobe preset', (bottomStyle) => {
    const pal = rigPaletteFromVisualSpec({ bottomStyle }, { actorId: 'test-actor' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('semi-realistic-anime').render);
    try {
      const trousers = rig.root.getObjectByName('pelvis_bottoms') as THREE.Mesh;
      const thigh = rig.root.getObjectByName('thigh') as THREE.Mesh;
      const shin = rig.root.getObjectByName('shin') as THREE.Mesh;
      expect(trousers).toBeDefined();
      expect(thigh).toBeDefined();
      expect(shin).toBeDefined();
      expect(thigh.material).toBe(trousers.material);
      expect(shin.material).toBe(trousers.material);
      const shinBox = new THREE.Box3().setFromObject(shin);
      // Both left (+X) and right (-X) legs are covered smoothly
      expect(shinBox.min.x).toBeLessThan(-0.12);
      expect(shinBox.max.x).toBeGreaterThan(0.12);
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
        const joints = rig.getJointWorldPositions();
        const chestWidth = Math.abs(joints.lShoulder!.x - joints.rShoulder!.x);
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
    // Non-uniform height: changing height does not widen shoulder/chest X width
    expect(Math.abs(tall.chestWidth - short.chestWidth)).toBeLessThan(0.01);
    expect(tall.chestWidth / tall.height).toBeLessThan((short.chestWidth / short.height) * 0.8);
    expect(tall.screenHeight / short.screenHeight).toBeGreaterThan(1.3);
    expect(measure('100', '125').chestWidth).toBeGreaterThan(average.chestWidth * 1.15);
  });

  it('fits the eye sockets to the selected eye size while preserving the neck and crown', () => {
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
        if (u > 0.035 && u < 0.14 && v > 0.78 && v < 0.86) socketChange = Math.max(socketChange, delta);
        if ((v > 0.542 && v < 0.59) || v > 0.96) distantChange = Math.max(distantChange, delta);
      }
      expect(socketChange).toBeGreaterThan(0.001);
      expect(distantChange).toBeLessThan(0.0005);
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
        if (v > 0.705 && v < 0.745 && u < 0.04) lipDelta = Math.max(lipDelta, delta);
        if (v > 0.59 && v < 0.69 && u > 0.12) jawDelta = Math.max(jawDelta, delta);
      }
      expect(jawDelta).toBeGreaterThan(0.004);
      expect(lipDelta).toBeLessThan(0.001);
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
            if (u < 0.04 && z > 0.08) {
              if (v > 0.59 && v < 0.68) minChinY = Math.min(minChinY, y);
              if (v > 0.7 && v < 0.745) maxLipLowerY = Math.max(maxLipLowerY, y);
            }
          }
          expect(minChinY).toBeLessThan(maxLipLowerY);
        } finally {
          rig.dispose();
        }
      }
    }
  });

  it('keeps exposed chin triangles on skin, masks face-interior outlines, and maps anatomical palate/uvula/throat/tongue/3D teeth', () => {
    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec(
        {
          faceShape: 'heart',
          dentalAlignment: 'prominent-canines',
          orthodontics: 'metal-braces',
          dentalTeeth: '8:chipped,14:gold-crown,20:missing',
        },
        { actorId: 'test-actor', hygienePct: 88, hydrationPct: 82 },
      ),
      resolveArtStyle('semi-realistic-anime').render,
    );
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const materials = head.material as THREE.Material[];
      expect(materials).toHaveLength(2);
      expect(materials[1]!.side).toBe(THREE.DoubleSide);
      expect((materials[1] as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0);
      expect((materials[1] as THREE.MeshStandardMaterial).vertexColors).toBe(true);

      const headOutline = rig.root.getObjectByName('head_skin_outline') as THREE.SkinnedMesh | undefined;
      if (headOutline) expect((headOutline.material as THREE.Material[])[1]!.visible).toBe(false);

      const outlineMask = head.geometry.getAttribute('aOutlineMask');
      expect(outlineMask).toBeDefined();
      let zeroMasked = 0;
      let fullMasked = 0;
      for (let i = 0; i < outlineMask.count; i++) {
        const v = outlineMask.getX(i);
        if (v < 0.05) zeroMasked++;
        if (v > 0.95) fullMasked++;
      }
      expect(zeroMasked).toBeGreaterThan(200);
      expect(fullMasked).toBeGreaterThan(1000);

      for (const name of [
        'oral_anatomy',
        'palate_and_fauces',
        'uvula',
        'pharynx_throat',
        'tongue',
        'teeth_upper',
        'teeth_lower',
        'gums_upper',
        'gums_lower',
        'gold_teeth_upper',
        'braces_upper',
        'braces_lower',
      ]) {
        expect(rig.root.getObjectByName(name)).toBeDefined();
      }

      const oralGroup = rig.root.getObjectByName('oral_anatomy')!;
      rig.setExpression?.('happy');
      rig.update(0.016, 0.1);
      expect(oralGroup.visible).toBe(true);
      rig.setExpression?.('calm');
      rig.update(0.2, 0.3);
      expect(oralGroup.visible).toBe(false);

      // Verify throat expansion dilates lumen cleanly while uvula remains strictly posterior to mid-tongue
      rig.setOralState?.({ mode: 'wide-open', jawOpen: 0.9, throatExpansion: 0.0 });
      for (let f = 0; f < 10; f++) rig.update(0.05, 0.5 + f * 0.05);
      const baseMetrics = rig.getOralDebugMetrics?.();
      expect(baseMetrics).toBeTruthy();
      expect(baseMetrics!.visibleTeethCount).toBe(27); // 28 - 1 missing (#20)
      expect(baseMetrics!.uvulaZ).toBeLessThan(baseMetrics!.tongueMidZ);

      rig.setOralState?.({ mode: 'wide-open', jawOpen: 0.92, throatExpansion: 1.0 });
      for (let f = 0; f < 12; f++) rig.update(0.05, 1.2 + f * 0.05);
      const expandedMetrics = rig.getOralDebugMetrics?.();
      expect(expandedMetrics!.throatRadiusMm).toBeGreaterThan(baseMetrics!.throatRadiusMm * 1.25);
      expect(expandedMetrics!.uvulaZ).toBeLessThan(expandedMetrics!.tongueMidZ);

      // Verify pharyngeal vertices stay strictly bounded inside neck skin
      const throatMesh = rig.root.getObjectByName('pharynx_throat') as THREE.Mesh;
      const thPos = throatMesh.geometry.getAttribute('position');
      for (let i = 0; i < thPos.count; i++) {
        const x = thPos.getX(i);
        const y = thPos.getY(i);
        const z = thPos.getZ(i);
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        expect(Math.abs(x)).toBeLessThan(0.042);
      }

      // Trigger swallow wave and confirm clean progression
      rig.setOralState?.({ mode: 'auto', jawOpen: -1, throatExpansion: -1, swallowTrigger: 1 });
      for (let f = 0; f < 10; f++) rig.update(0.06, 2.0 + f * 0.06);

      const geometry = head.geometry;
      const tissueColors = geometry.getAttribute('color');
      expect(tissueColors.array).toBeInstanceOf(Uint8Array);
      expect(tissueColors.normalized).toBe(true);
      const index = geometry.index!;
      const position = geometry.getAttribute('position');
      const triangleMaterials = new Int32Array(index.count / 3);
      for (const group of geometry.groups) {
        for (let i = group.start; i < group.start + group.count; i += 3) triangleMaterials[i / 3] = group.materialIndex ?? 0;
      }

      let oralTriangles = 0;
      let exposedChinTriangles = 0;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      for (let ti = 0; ti < triangleMaterials.length; ti++) {
        if (triangleMaterials[ti] !== 1) continue;
        oralTriangles++;
        a.fromBufferAttribute(position, index.getX(ti * 3));
        b.fromBufferAttribute(position, index.getX(ti * 3 + 1)).sub(a);
        c.fromBufferAttribute(position, index.getX(ti * 3 + 2)).sub(a);
        const normal = b.cross(c).normalize();
        if (normal.y < -0.05 && normal.z > 0.5) exposedChinTriangles++;
      }
      expect(oralTriangles).toBeGreaterThan(150);
      expect(exposedChinTriangles).toBe(0);
    } finally {
      rig.dispose();
    }
  });

  it('builds layered 3D sculpted facial rig, 4-slot modular hair, and supports all 5 art styles & live FACS expressions', () => {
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
          'eyelashes',
          'oral_anatomy',
          'teeth_upper',
          'teeth_lower',
          'tongue',
          'hair_group',
          'hair_cap',
          'hair_bangs',
          'hair_sides',
          'hair_back',
        ]) {
          expect(rig.root.getObjectByName(nodeName)).toBeDefined();
        }
        const headAttr = (rig.root.getObjectByName('head_skin') as THREE.Mesh).geometry.getAttribute('position');
        const jawPivot = rig.root.getObjectByName('lower_oral_pivot')!;
        const calmSnapshot = Float32Array.from(headAttr.array as Float32Array);
        const calmJawRot = jawPivot.rotation.x;

        rig.setExpression?.('surprised');
        for (let f = 0; f < 8; f++) rig.update(0.05, 4.02 + f * 0.01);
        let maxExprDelta = 0;
        const nextArr = headAttr.array as Float32Array;
        for (let i = 0; i < nextArr.length; i++) {
          const d = Math.abs(nextArr[i]! - calmSnapshot[i]!);
          if (d > maxExprDelta) maxExprDelta = d;
        }
        expect(maxExprDelta).toBeGreaterThan(0.002);
        expect(jawPivot.rotation.x - calmJawRot).toBeGreaterThan(0.12);

        rig.setExpression?.('smirk');
        rig.update(0.016, 0.2);
        const m = rig.getBoundingMetrics();
        expect(m.height).toBeGreaterThan(1.4);
      } finally {
        rig.dispose();
      }
    }
    expect(resolveStudioLighting(resolveArtStyle('editorial-realism').render).backdrop).not.toBe(
      resolveStudioLighting(resolveArtStyle('painterly-cozy').render).backdrop,
    );
  });

  it('supports anatomical basewear mode cleanly alongside clothed mode', () => {
    const pal = {
      ...rigPaletteFromVisualSpec({ chestStyle: 'developed' }, { actorId: 'test-actor' }),
      dressState: 'basewear' as const,
    };
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('editorial-realism').render);
    try {
      expect(rig.root.getObjectByName('torso_skin')).toBeDefined();
      expect(rig.root.getObjectByName('underwear_top')).toBeDefined();
      expect(rig.root.getObjectByName('underwear_bottom')).toBeDefined();
      expect(rig.root.getObjectByName('torso_clothing')).toBeUndefined();
    } finally {
      rig.dispose();
    }
  });

  it('builds procedural 3D rig, applies poses & projects OpenPose joints cleanly across 360°', () => {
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
