import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUILTIN_POSES, resolveArtStyle, rigPaletteFromVisualSpec, zipEntries } from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  createAnimeToonMaterial,
  createLinearDepthMaterial,
  createOutlineMesh,
  createZipBytes,
  evaluateUniversalHuman,
  positionCameraForRig,
  resolveStyleProfile,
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
      rig.update?.(0.016, 0.1);
      expect(oralGroup.visible).toBe(true);
      rig.setExpression?.('calm');
      rig.update?.(0.2, 0.3);
      expect(oralGroup.visible).toBe(false);

      // Verify throat expansion dilates lumen cleanly while uvula remains strictly posterior to mid-tongue
      rig.setOralState?.({ mode: 'wide-open', jawOpen: 0.9, throatExpansion: 0.0 });
      for (let f = 0; f < 10; f++) rig.update?.(0.05, 0.5 + f * 0.05);
      const baseMetrics = rig.getOralDebugMetrics?.();
      expect(baseMetrics).toBeTruthy();
      expect(baseMetrics!.visibleTeethCount).toBe(27); // 28 - 1 missing (#20)
      expect(baseMetrics!.uvulaZ).toBeLessThan(baseMetrics!.tongueMidZ);

      rig.setOralState?.({ mode: 'wide-open', jawOpen: 0.92, throatExpansion: 1.0 });
      for (let f = 0; f < 12; f++) rig.update?.(0.05, 1.2 + f * 0.05);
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
      for (let f = 0; f < 10; f++) rig.update?.(0.06, 2.0 + f * 0.06);

      const geometry = head.geometry;
      const tissueColors = geometry.getAttribute('color');
      expect(tissueColors.array).toBeInstanceOf(Uint8Array);
      expect(tissueColors.normalized).toBe(true);
      // Only the first hit on each viewing ray is exposed. The back of the
      // restored lining legitimately has forward-facing, downward normals.
      rig.setOralState?.({ mode: 'rest', jawOpen: 0, lipOpen: 0 });
      rig.update(0.1, 3);
      rig.root.updateMatrixWorld(true);
      const chin = new THREE.Box3().setFromObject(rig.root.getObjectByName('teeth_lower')!).min;
      for (const x of [-0.012, 0, 0.012]) {
        for (const below of [0.012, 0.018]) {
          const ray = new THREE.Raycaster(new THREE.Vector3(x, chin.y - below, chin.z + 0.3), new THREE.Vector3(0, 0, -1));
          expect(ray.intersectObject(head, false)[0]?.face?.materialIndex).toBe(0);
        }
      }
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
        for (let f = 0; f < 8; f++) rig.update?.(0.05, 4.02 + f * 0.01);
        let maxExprDelta = 0;
        const nextArr = headAttr.array as Float32Array;
        for (let i = 0; i < nextArr.length; i++) {
          const d = Math.abs(nextArr[i]! - calmSnapshot[i]!);
          if (d > maxExprDelta) maxExprDelta = d;
        }
        expect(maxExprDelta).toBeGreaterThan(0.002);
        expect(jawPivot.rotation.x - calmJawRot).toBeGreaterThan(0.12);

        rig.setExpression?.('smirk');
        rig.update?.(0.016, 0.2);
        const m = rig.getBoundingMetrics();
        expect(m.height).toBeGreaterThan(1.4);
      } finally {
        rig.dispose();
      }
    }
    const backdrops = new Set(styles.map((id) => resolveStudioLighting(resolveArtStyle(id).render).backdrop));
    expect(backdrops.size).toBe(5);
    const profiles = Object.fromEntries(styles.map((id) => [id, resolveStyleProfile(resolveArtStyle(id).render)]));
    expect(profiles['editorial-realism']!.poreStrength).toBeGreaterThan(profiles['semi-realistic-illustrated']!.poreStrength);
    expect(profiles['painterly-cozy']!.painterlyStrength).toBeGreaterThan(0.85);
    expect(profiles['soft-anime-cel']!.celMix).toBeGreaterThan(profiles['semi-realistic-anime']!.celMix);
    expect(profiles['soft-anime-cel']!.outlineWeight).toBeGreaterThan(profiles['semi-realistic-anime']!.outlineWeight);
  });

  it('pans vertically along camera-up at steep Below/Above pitches while staying vertical at level pitch', () => {
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'cam-pan-test' });
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('semi-realistic-anime').render);
    try {
      const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 30);
      const levelBase = positionCameraForRig(cam, rig, 'full', 0, 0, 1, 0);
      const levelPan = positionCameraForRig(cam, rig, 'full', 0, 0, 1, 0.12);
      expect(levelPan.y - levelBase.y).toBeCloseTo(0.12, 3);
      expect(Math.abs(levelPan.z - levelBase.z)).toBeLessThan(1e-4);

      const belowPitch = -Math.PI / 3;
      const belowBase = positionCameraForRig(cam, rig, 'full', 0, belowPitch, 1, 0);
      const belowPan = positionCameraForRig(cam, rig, 'full', 0, belowPitch, 1, 0.12);
      // Looking from Below (pitch < 0): panning "up" on screen moves forward (+Z) and gently up (+Y).
      expect(belowPan.z - belowBase.z).toBeGreaterThan(0.08);
      expect(belowPan.y - belowBase.y).toBeGreaterThan(0.04);
    } finally {
      rig.dispose();
    }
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
  it('maintains watertight geometry, outward normals, and collision-free clearances across teeth, oral cavity, tongue, and bangs', () => {
    const countBoundaryEdges = (idx: THREE.BufferAttribute): number => {
      const counts = new Map<string, number>();
      const addEdge = (u: number, v: number) => {
        const key = u < v ? `${u}_${v}` : `${v}_${u}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      };
      for (let t = 0; t < idx.count / 3; t++) {
        const i0 = idx.getX(t * 3);
        const i1 = idx.getX(t * 3 + 1);
        const i2 = idx.getX(t * 3 + 2);
        addEdge(i0, i1);
        addEdge(i1, i2);
        addEdge(i2, i0);
      }
      let open = 0;
      for (const c of counts.values()) if (c === 1) open++;
      return open;
    };

    const pal = rigPaletteFromVisualSpec(
      { chestStyle: 'developed', hairBangs: 'curtain', hairBack: 'shoulder', expression: 'surprised' },
      { actorId: 'geom-integrity-test' },
    );
    const rig = buildProceduralAnimeRig(pal, resolveArtStyle('editorial-realism').render);
    try {
      // The cutaway chamber animates only when the outer head is hidden.
      const outerHead = rig.root.getObjectByName('head_skin')!;
      outerHead.visible = false;
      rig.setOralState?.({ mode: 'rest', jawOpen: 0.05, throatExpansion: 0 });
      rig.update?.(0.2, 0.5);
      rig.root.updateMatrixWorld(true);
      const buccalMesh = rig.root.getObjectByName('buccal_chamber') as THREE.Mesh;
      expect(buccalMesh).toBeDefined();
      expect((buccalMesh.material as THREE.Material).side).toBe(THREE.FrontSide);
      const restBuccalBox = new THREE.Box3().setFromObject(buccalMesh);

      rig.setOralState?.({ mode: 'wide-open', jawOpen: 0.92, throatExpansion: 0.95, tongueOut: 0 });
      rig.update?.(0.2, 1.0);
      rig.root.updateMatrixWorld(true);
      const wideBuccalBox = new THREE.Box3().setFromObject(buccalMesh);
      expect(wideBuccalBox.min.y).toBeLessThan(restBuccalBox.min.y - 0.008);
      outerHead.visible = true;

      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const n = new THREE.Vector3();
      const tc = new THREE.Vector3();

      for (const name of ['gums_upper', 'gums_lower']) {
        const geometry = (rig.root.getObjectByName(name) as THREE.Mesh).geometry;
        const index = geometry.getIndex()!;
        const vertices = geometry.getAttribute('position').count;
        expect(
          index.array.every((i) => i < vertices),
          name,
        ).toBe(true);
        expect(geometry.getAttribute('normal').array.every(Number.isFinite), name).toBe(true);
        expect(countBoundaryEdges(index), name).toBe(0);
      }

      // 1. Per-crown outward normals on teeth_upper & teeth_lower
      for (const archName of ['teeth_upper', 'teeth_lower']) {
        const mesh = rig.root.getObjectByName(archName) as THREE.Mesh;
        expect(mesh).toBeDefined();
        const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const idx = mesh.geometry.getIndex()!;
        expect(countBoundaryEdges(idx)).toBe(0);
        const vertsPerCrown = 114;
        const trisPerCrown = 224;
        const crowns = Math.floor(idx.count / 3 / trisPerCrown);
        let ok = 0;
        let total = 0;
        for (let ci = 0; ci < crowns; ci++) {
          const centroid = new THREE.Vector3();
          for (let v = 0; v < vertsPerCrown; v++) {
            const vi = ci * vertsPerCrown + v;
            centroid.x += pos.getX(vi);
            centroid.y += pos.getY(vi);
            centroid.z += pos.getZ(vi);
          }
          centroid.divideScalar(vertsPerCrown);
          for (let lt = 0; lt < trisPerCrown; lt++) {
            const t = ci * trisPerCrown + lt;
            a.fromBufferAttribute(pos, idx.getX(t * 3));
            b.fromBufferAttribute(pos, idx.getX(t * 3 + 1));
            c.fromBufferAttribute(pos, idx.getX(t * 3 + 2));
            n.crossVectors(b.clone().sub(a), c.clone().sub(a));
            tc.copy(a)
              .add(b)
              .add(c)
              .multiplyScalar(1 / 3)
              .sub(centroid);
            if (n.dot(tc) > 0) ok++;
            total++;
          }
        }
        expect(ok / total).toBeGreaterThanOrEqual(0.98);
      }

      // 2. Watertight tongue & outward normals
      const tongue = rig.root.getObjectByName('tongue') as THREE.Mesh;
      const tgPos = tongue.geometry.getAttribute('position') as THREE.BufferAttribute;
      const tgIdx = tongue.geometry.getIndex()!;
      expect(countBoundaryEdges(tgIdx)).toBe(0);
      const tgRings = 28;
      const tgRadial = 22;
      const tgSideTris = (tgRings - 1) * tgRadial * 2;
      let tgOk = 0;
      const ringMid = (r: number) => {
        const v = new THREE.Vector3();
        for (let s = 0; s < tgRadial; s++) {
          const vi = r * tgRadial + s;
          v.x += tgPos.getX(vi);
          v.y += tgPos.getY(vi);
          v.z += tgPos.getZ(vi);
        }
        return v.divideScalar(tgRadial);
      };
      for (let t = 0; t < tgIdx.count / 3; t++) {
        a.fromBufferAttribute(tgPos, tgIdx.getX(t * 3));
        b.fromBufferAttribute(tgPos, tgIdx.getX(t * 3 + 1));
        c.fromBufferAttribute(tgPos, tgIdx.getX(t * 3 + 2));
        n.crossVectors(b.clone().sub(a), c.clone().sub(a));
        if (t < tgSideTris) {
          const r = Math.floor(t / (tgRadial * 2));
          const axisPt = ringMid(r).lerp(ringMid(r + 1), 0.5);
          tc.copy(a)
            .add(b)
            .add(c)
            .multiplyScalar(1 / 3)
            .sub(axisPt);
          if (n.dot(tc) > 0) tgOk++;
        } else if (t < tgSideTris + tgRadial) {
          if (n.z < 0) tgOk++;
        } else if (n.z > 0) {
          tgOk++;
        }
      }
      expect(tgOk / (tgIdx.count / 3)).toBeGreaterThanOrEqual(0.95);

      // 3. Watertight uvula & outward normals
      const uvula = rig.root.getObjectByName('uvula') as THREE.Mesh;
      const uvPos = uvula.geometry.getAttribute('position') as THREE.BufferAttribute;
      const uvIdx = uvula.geometry.getIndex()!;
      expect(countBoundaryEdges(uvIdx)).toBe(0);
      const uvC = new THREE.Vector3();
      for (let i = 0; i < uvPos.count; i++) uvC.add(new THREE.Vector3(uvPos.getX(i), uvPos.getY(i), uvPos.getZ(i)));
      uvC.divideScalar(uvPos.count);
      let uvOk = 0;
      for (let t = 0; t < uvIdx.count / 3; t++) {
        a.fromBufferAttribute(uvPos, uvIdx.getX(t * 3));
        b.fromBufferAttribute(uvPos, uvIdx.getX(t * 3 + 1));
        c.fromBufferAttribute(uvPos, uvIdx.getX(t * 3 + 2));
        n.crossVectors(b.clone().sub(a), c.clone().sub(a));
        tc.copy(a)
          .add(b)
          .add(c)
          .multiplyScalar(1 / 3)
          .sub(uvC);
        if (n.dot(tc) > 0) uvOk++;
      }
      expect(uvOk / (uvIdx.count / 3)).toBeGreaterThanOrEqual(0.95);

      // 4. Downward palate normals into oral cavity
      const palate = rig.root.getObjectByName('palate_and_fauces') as THREE.Mesh;
      const palPos = palate.geometry.getAttribute('position') as THREE.BufferAttribute;
      const palIdx = palate.geometry.getIndex()!;
      let palDown = 0;
      for (let t = 0; t < palIdx.count / 3; t++) {
        a.fromBufferAttribute(palPos, palIdx.getX(t * 3));
        b.fromBufferAttribute(palPos, palIdx.getX(t * 3 + 1));
        c.fromBufferAttribute(palPos, palIdx.getX(t * 3 + 2));
        n.crossVectors(b.clone().sub(a), c.clone().sub(a));
        if (n.y < 0) palDown++;
      }
      expect(palDown / (palIdx.count / 3)).toBeGreaterThanOrEqual(0.95);

      // 5. Hair bangs watertight, zero alphaTest holes, no forehead duck-bill projection
      const hbPos = new THREE.Vector3();
      rig.root.getObjectByName('head')!.getWorldPosition(hbPos);
      const bangs = rig.root.getObjectByName('hair_bangs')!;
      expect(bangs.children.length).toBeGreaterThan(0);
      for (const child of bangs.children) {
        const m = child as THREE.Mesh;
        expect(countBoundaryEdges(m.geometry.getIndex()!)).toBe(0);
        expect((m.material as THREE.MeshStandardMaterial).alphaTest).toBe(0);
        const box = new THREE.Box3().setFromObject(m);
        expect(box.max.z - hbPos.z).toBeLessThanOrEqual(0.125);
      }

      // 6. Lip-tooth clearance in wide-open & happy smile
      // Teeth and the head joint are in world space. Sample the deformed
      // surface in that same frame, including any lift from the soles.
      const lipProfile = (skin: THREE.Mesh, origin: THREE.Vector3) => {
        const lips: { y: number; z: number }[] = [];
        const v = new THREE.Vector3();
        for (let i = 0; i < skin.geometry.getAttribute('position').count; i++) {
          const { x, y, z } = skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld).sub(origin);
          if (Math.abs(x) < 0.008 && y > -0.075 && y < 0.015 && z > 0.082) lips.push({ y, z });
        }
        expect(lips.length).toBeGreaterThan(1);
        return lips.sort((a, b) => b.y - a.y);
      };
      const lipsWide = lipProfile(rig.root.getObjectByName('head_skin') as THREE.Mesh, hbPos);
      let gapW = 0;
      let lowerLipZ = 0;
      for (let i = 0; i < lipsWide.length - 1; i++) {
        const g = lipsWide[i]!.y - lipsWide[i + 1]!.y;
        if (g > gapW) {
          gapW = g;
          lowerLipZ = lipsWide[i + 1]!.z;
        }
      }
      const loBox = new THREE.Box3().setFromObject(rig.root.getObjectByName('teeth_lower')!);
      expect(loBox.max.z - hbPos.z).toBeLessThan(lowerLipZ);

      const smileRig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ chestStyle: 'developed', expression: 'happy' }, { actorId: 'smile-clear-test' }),
        resolveArtStyle('editorial-realism').render,
      );
      try {
        smileRig.setOralState?.({ mode: 'auto' });
        smileRig.root.position.set(0.17, 0.31, -0.4);
        smileRig.update?.(0.2, 0.5);
        smileRig.root.updateMatrixWorld(true);
        const shPos = new THREE.Vector3();
        smileRig.root.getObjectByName('head')!.getWorldPosition(shPos);
        const sLips = lipProfile(smileRig.root.getObjectByName('head_skin') as THREE.Mesh, shPos);
        let gapS = 0;
        let upperLipY = 0;
        for (let i = 0; i < sLips.length - 1; i++) {
          const g = sLips[i]!.y - sLips[i + 1]!.y;
          if (g > gapS) {
            gapS = g;
            upperLipY = sLips[i]!.y;
          }
        }
        const upBox = new THREE.Box3().setFromObject(smileRig.root.getObjectByName('teeth_upper')!);
        expect(upBox.min.y - shPos.y).toBeLessThan(upperLipY - 0.001);
      } finally {
        smileRig.dispose();
      }
      // 7. hair_cap (scalp + back curtain) outward normals >= 95%
      const hairCap = rig.root.getObjectByName('hair_cap') as THREE.Mesh;
      expect(hairCap).toBeDefined();
      const hcPos = hairCap.geometry.getAttribute('position') as THREE.BufferAttribute;
      const hcIdx = hairCap.geometry.getIndex()!;
      const skullLocal = new THREE.Vector3(0, 0.065, 0);
      let hcOut = 0;
      for (let t = 0; t < hcIdx.count / 3; t++) {
        a.fromBufferAttribute(hcPos, hcIdx.getX(t * 3));
        b.fromBufferAttribute(hcPos, hcIdx.getX(t * 3 + 1));
        c.fromBufferAttribute(hcPos, hcIdx.getX(t * 3 + 2));
        n.crossVectors(b.clone().sub(a), c.clone().sub(a));
        tc.copy(a)
          .add(b)
          .add(c)
          .multiplyScalar(1 / 3)
          .sub(skullLocal);
        if (n.dot(tc) > 0) hcOut++;
      }
      expect(hcOut / (hcIdx.count / 3)).toBeGreaterThanOrEqual(0.95);

      // 8. buccal_chamber vertices stay strictly behind exterior cheek skin in both happy smile and wide-open
      const checkBuccalInsideCheek = (testRig: ReturnType<typeof buildProceduralAnimeRig>) => {
        const thPos = new THREE.Vector3();
        testRig.root.getObjectByName('head')!.getWorldPosition(thPos);
        const hMesh = testRig.root.getObjectByName('head_skin') as THREE.Mesh;
        hMesh.visible = false;
        testRig.update(0.1, 2);
        const hPos = hMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const BINS = 30;
        const BIN_W = 0.002;
        const cheekMaxZ = new Float32Array(BINS).fill(-Infinity);
        for (let i = 0; i < hPos.count; i++) {
          const x = Math.abs(hPos.getX(i) - thPos.x);
          const y = hPos.getY(i) - thPos.y;
          const z = hPos.getZ(i) - thPos.z;
          if (z > 0.025 && y > -0.065 && y < -0.012) {
            const bin = Math.min(BINS - 1, Math.floor(x / BIN_W));
            if (z > cheekMaxZ[bin]!) cheekMaxZ[bin] = z;
          }
        }
        const bMesh = testRig.root.getObjectByName('buccal_chamber') as THREE.Mesh;
        const bPos = bMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const bWorld = new THREE.Vector3();
        for (let i = 0; i < bPos.count; i++) {
          bWorld.fromBufferAttribute(bPos, i).applyMatrix4(bMesh.matrixWorld);
          const absX = Math.abs(bWorld.x - thPos.x);
          const localZ = bWorld.z - thPos.z;
          const bin = Math.min(BINS - 1, Math.floor(absX / BIN_W));
          if (Number.isFinite(cheekMaxZ[bin]!)) {
            expect(localZ).toBeLessThan(cheekMaxZ[bin]! - 0.002);
          }
        }
      };
      checkBuccalInsideCheek(rig);

      const smileBuccalRig = buildProceduralAnimeRig(
        rigPaletteFromVisualSpec({ chestStyle: 'developed', expression: 'happy' }, { actorId: 'buccal-smile-test' }),
        resolveArtStyle('editorial-realism').render,
      );
      try {
        smileBuccalRig.setOralState?.({ mode: 'auto' });
        smileBuccalRig.update?.(0.2, 0.5);
        smileBuccalRig.root.updateMatrixWorld(true);
        checkBuccalInsideCheek(smileBuccalRig);
      } finally {
        smileBuccalRig.dispose();
      }

      // 9. oralLandmarks.palateApex tracks headJoint consistently across flat and developed morphs
      const edRender = resolveArtStyle('editorial-realism').render;
      const edProfile = resolveStyleProfile(edRender);
      const evFlat = evaluateUniversalHuman(rigPaletteFromVisualSpec({ chestStyle: 'flat' }, { actorId: 'flat-test' }), edRender, edProfile);
      const evDev = evaluateUniversalHuman(rigPaletteFromVisualSpec({ chestStyle: 'developed' }, { actorId: 'dev-test' }), edRender, edProfile);
      const hIdx = evFlat.asset.meta.boneNames.indexOf('head');
      const flatPalRel = evFlat.oralLandmarks.palateApex.y - evFlat.joints[hIdx * 3 + 1]!;
      const devPalRel = evDev.oralLandmarks.palateApex.y - evDev.joints[hIdx * 3 + 1]!;
      expect(Math.abs(flatPalRel - devPalRel)).toBeLessThan(0.005);
    } finally {
      rig.dispose();
    }
  });

  it('keeps a continuous lining and an independent lip seal throughout jaw motion', () => {
    const pal = rigPaletteFromVisualSpec({ expression: 'surprised', lipFullness: 'full' }, { actorId: 'contact' });
    const render = resolveArtStyle('editorial-realism').render;
    const { asset } = evaluateUniversalHuman(pal, render, resolveStyleProfile(render));
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const geo = head.geometry;
      const p = geo.getAttribute('position');
      const rim = asset.lipRings[0]!;
      const point = (column: number) => new THREE.Vector3().fromBufferAttribute(p, asset.headSrc.indexOf(rim[column]!));
      const panel = geo.groups[1]!;
      const edges = new Map<string, number>();
      const key = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)].join(',');
      for (let i = panel.start; i < panel.start + panel.count; i += 3) {
        for (let j = 0; j < 3; j++) {
          const edge = key(asset.headSrc[geo.index!.getX(i + j)]!, asset.headSrc[geo.index!.getX(i + ((j + 1) % 3))]!);
          edges.set(edge, (edges.get(edge) ?? 0) + 1);
        }
      }
      const opening = rim.map((v, i) => key(v, rim[(i + 1) % rim.length]!));
      expect(
        [...edges]
          .filter(([, n]) => n === 1)
          .map(([e]) => e)
          .sort(),
      ).toEqual(opening.sort());
      expect(Math.max(...edges.values())).toBe(2);

      const oral = rig.root.getObjectByName('oral_anatomy')!;
      rig.setOralState?.({ jawOpen: 0.9, lipOpen: 1, throatExpansion: 1 });
      rig.update(0.1, 1);
      expect(point(0).y - point(19).y).toBeGreaterThan(0.02);
      expect(oral.visible).toBe(true);
      // With only the skinned head in the ray test, an open mouth must hit its
      // lining even where no teeth, tongue or procedural cheeks cover the view.
      rig.root.updateMatrixWorld(true);
      // Cast from the mouth as posed. The geometry attribute above is
      // still in bind space, even after the jaw morph has run.
      const posed = (column: number) =>
        head.getVertexPosition(asset.headSrc.indexOf(rim[column]!), new THREE.Vector3()).applyMatrix4(head.matrixWorld);
      const mid = posed(0).lerp(posed(19), 0.5);
      for (const angle of [-0.48, 0, 0.48]) {
        const towardCamera = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
        const ray = new THREE.Raycaster(mid.clone().addScaledVector(towardCamera, 0.3), towardCamera.negate());
        expect(ray.intersectObject(head, false)[0]?.face?.materialIndex).toBe(1);
      }
      rig.setOralState?.({ lipOpen: 0 });
      expect(point(0).distanceTo(point(19))).toBeLessThan(0.00001);
      expect(rig.getOralDebugMetrics?.()?.jawOpen).toBeCloseTo(0.9);
      expect(oral.visible).toBe(false);
      const unpursed = point(12).distanceTo(point(26));
      const unpursedDepth = (point(0).z + point(19).z) / 2;
      rig.setOralState?.({ lipPurse: 1 });
      expect(point(12).distanceTo(point(26))).toBeLessThan(unpursed - 0.001);
      expect((point(0).z + point(19).z) / 2).toBeGreaterThan(unpursedDepth + 0.002);
      rig.setOralState?.({ lipPurse: 0 });
      const relaxedDepth = (point(0).z + point(19).z) / 2;
      for (const diameter of [4, 8, 12]) {
        rig.setOralState?.({ strawDiameterMm: diameter });
        const straw = rig.root.getObjectByName('drinking_straw')!;
        expect(straw.visible).toBe(true);
        expect(point(0).y - point(19).y).toBeCloseTo(diameter / 1000, 5);
        const center = point(0).lerp(point(19), 0.5);
        expect(center.z).toBeGreaterThan(relaxedDepth + 0.003);
        for (const column of [1, 2, 3, 16, 17, 18]) {
          const offset = point(column).sub(center);
          expect(Math.hypot(offset.x, offset.y)).toBeCloseTo(diameter / 2000, 5);
        }
      }
      rig.setOralState?.({ strawDiameterMm: 0, lipOpen: -1, lipPurse: 0 });
      expect(rig.root.getObjectByName('drinking_straw')!.visible).toBe(false);
      expect(oral.visible).toBe(true);
      expect(point(0).y - point(19).y).toBeGreaterThan(0.02);
    } finally {
      rig.dispose();
    }
  });

  it('animates popsicle licking and forms a pursed sucking seal', () => {
    const pal = rigPaletteFromVisualSpec({ expression: 'calm' }, { actorId: 'popsicle' });
    const render = resolveArtStyle('editorial-realism').render;
    const { asset } = evaluateUniversalHuman(pal, render, resolveStyleProfile(render));
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const positions = head.geometry.getAttribute('position');
      const rim = asset.lipRings[0]!;
      const point = (column: number) => new THREE.Vector3().fromBufferAttribute(positions, asset.headSrc.indexOf(rim[column]!));
      const popsicle = rig.root.getObjectByName('popsicle')!;
      expect(popsicle.visible).toBe(false);
      const restDepth = (point(0).z + point(19).z) / 2;

      rig.setOralState?.({ mode: 'rest', popsicleMode: 'lick', jawOpen: 0.48, lipOpen: 0.32, lipPurse: 0.2, tongueOut: -1 });
      expect(popsicle.visible).toBe(true);
      expect(popsicle.rotation.z).toBeGreaterThan(1);
      expect(rig.root.getObjectByName('drinking_straw')!.visible).toBe(false);
      rig.update(0.1, 0.5);
      const firstLickZ = rig.getOralDebugMetrics?.()?.tongueMidZ ?? 0;
      rig.update(0.1, 1.5);
      const secondLickZ = rig.getOralDebugMetrics?.()?.tongueMidZ ?? 0;
      expect(Math.abs(secondLickZ - firstLickZ)).toBeGreaterThan(0.0005);

      rig.setOralState?.({ popsicleMode: 'suck', jawOpen: 0.28, lipOpen: 0, lipPurse: 0.9, tongueOut: 0.1 });
      expect(popsicle.visible).toBe(true);
      expect(popsicle.rotation.z).toBeLessThan(0.1);
      expect(rig.root.getObjectByName('popsicle_stick')!.position.y).toBeLessThan(0);
      expect(point(0).y - point(19).y).toBeCloseTo(0.012, 5);
      expect((point(0).z + point(19).z) / 2).toBeGreaterThan(restDepth + 0.005);

      rig.setOralState?.({ popsicleMode: 'none', jawOpen: 0, lipOpen: 0, lipPurse: 0 });
      expect(popsicle.visible).toBe(false);
      expect(point(0).distanceTo(point(19))).toBeLessThan(0.00001);
    } finally {
      rig.dispose();
    }
  });

  it('culls clothed body skin, closed/shallow oral sub-meshes, deep oral skin triangles, and back-facing anatomy cleanly', () => {
    const styleRender = resolveArtStyle('editorial-realism').render;
    const clothed = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'trousers', shoeStyle: 'boots', expression: 'neutral' }, { actorId: 'cull-clothed' }),
      styleRender,
    );
    const basewear = buildProceduralAnimeRig(
      { ...rigPaletteFromVisualSpec({ chestStyle: 'developed', expression: 'neutral' }, { actorId: 'cull-base' }), dressState: 'basewear' },
      styleRender,
    );
    try {
      const clothedTris = (clothed.root.getObjectByName('torso_skin') as THREE.Mesh).geometry.getIndex()!.count / 3;
      const basewearTris = (basewear.root.getObjectByName('torso_skin') as THREE.Mesh).geometry.getIndex()!.count / 3;
      expect(clothedTris).toBeLessThan(basewearTris * 0.65);

      // Closed mouth hides oral_anatomy completely
      clothed.setOralState?.({ mode: 'rest', jawOpen: 0, throatExpansion: 0, tongueOut: 0 });
      clothed.update?.(0.5, 1.0);
      const oralGroup = clothed.root.getObjectByName('oral_anatomy')!;
      expect(oralGroup.visible).toBe(false);

      // Shallow smile hides deep throat & uvula while keeping teeth/tongue visible
      clothed.setOralState?.({ mode: 'auto', jawOpen: 0.1, throatExpansion: 0 });
      clothed.update?.(0.5, 1.5);
      expect(oralGroup.visible).toBe(true);
      expect(clothed.root.getObjectByName('pharynx_throat')!.visible).toBe(false);
      expect(clothed.root.getObjectByName('uvula')!.visible).toBe(false);

      // Wide-open reveals all internal oral parts
      clothed.setOralState?.({ mode: 'wide-open', jawOpen: 0.92, throatExpansion: 0.9 });
      clothed.update?.(0.5, 2.0);
      expect(clothed.root.getObjectByName('pharynx_throat')!.visible).toBe(true);
      expect(clothed.root.getObjectByName('uvula')!.visible).toBe(true);
      expect(clothed.root.getObjectByName('palate_and_fauces')!.visible).toBe(true);
      const fullHead = clothed.root.getObjectByName('head_skin')!;
      const chamber = clothed.root.getObjectByName('buccal_chamber')!;
      expect(chamber.visible).toBe(false);
      fullHead.visible = false;
      clothed.update(0.1, 2.1);
      expect(chamber.visible).toBe(true);
      fullHead.visible = true;
      clothed.update(0.1, 2.2);
      expect(chamber.visible).toBe(false);

      // Camera-facing occlusion culling hides interior oral & eye meshes from behind and restores them from the front
      clothed.root.updateMatrixWorld(true);
      const hb = new THREE.Vector3();
      clothed.root.getObjectByName('head')!.getWorldPosition(hb);
      const cam = new THREE.PerspectiveCamera(34, 1, 0.02, 20);

      cam.position.set(hb.x, hb.y, hb.z - 0.8);
      cam.lookAt(hb);
      cam.updateMatrixWorld();
      clothed.updateVisibility?.(cam);
      expect(oralGroup.visible).toBe(false);
      expect(clothed.root.getObjectByName('lEyeBall')!.visible).toBe(false);
      expect(clothed.root.getObjectByName('rEyeBall')!.visible).toBe(false);
      expect(clothed.root.getObjectByName('eyelashes')!.visible).toBe(false);

      cam.position.set(hb.x, hb.y, hb.z + 0.8);
      cam.lookAt(hb);
      cam.updateMatrixWorld();
      clothed.updateVisibility?.(cam);
      expect(oralGroup.visible).toBe(true);
      expect(clothed.root.getObjectByName('lEyeBall')!.visible).toBe(true);
      expect(clothed.root.getObjectByName('rEyeBall')!.visible).toBe(true);
      expect(clothed.root.getObjectByName('eyelashes')!.visible).toBe(true);

      // Zero skin-material (g0) triangles inside deep oral cavity
      const hs = clothed.root.getObjectByName('head_skin') as THREE.Mesh;
      const hp = hs.geometry.getAttribute('position') as THREE.BufferAttribute;
      const hIdx = hs.geometry.getIndex()!;
      const skinCount = hs.geometry.groups[0]!.count;
      let deepSkinCount = 0;
      for (let ti = 0; ti < skinCount; ti += 3) {
        const ia = hIdx.getX(ti);
        const ib = hIdx.getX(ti + 1);
        const ic = hIdx.getX(ti + 2);
        const cx = (hp.getX(ia) + hp.getX(ib) + hp.getX(ic)) / 3 - hb.x;
        const cy = (hp.getY(ia) + hp.getY(ib) + hp.getY(ic)) / 3 - hb.y;
        const cz = (hp.getZ(ia) + hp.getZ(ib) + hp.getZ(ic)) / 3 - hb.z;
        if (Math.abs(cx) < 0.022 && cy > -0.048 && cy < -0.022 && cz > 0.035 && cz < 0.072) deepSkinCount++;
      }
      expect(deepSkinCount).toBe(0);

      // Bare/basewear torso includes the subtle recessed navel surface region with zero folded triangles
      basewear.update(1 / 60, 0.1);
      const q = basewear.inspectMeshQuality?.();
      expect(q?.folded ?? 0).toBe(0);
      const navTint = (basewear.root.getObjectByName('torso_skin') as THREE.Mesh).geometry.getAttribute('regionTint') as THREE.BufferAttribute;
      expect(navTint).toBeDefined();
      let tintedCount = 0;
      for (let i = 0; i < navTint.count; i++) if (navTint.getW(i) < 0.9) tintedCount++;
      expect(tintedCount).toBeGreaterThan(0);
    } finally {
      clothed.dispose();
      basewear.dispose();
    }
  });
});
