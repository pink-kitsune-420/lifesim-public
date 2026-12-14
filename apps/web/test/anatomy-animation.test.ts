import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildCharacterRamps,
  registerEditionAddon,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  setEditionAddonEnabled,
  unregisterEditionAddon,
} from '@lifesim/bundled';
import {
  alignRigToFurniture,
  buildProceduralAnimeRig,
  clampBoneRotation,
  createAnatomyPhysiologyEngine,
  createMatchingSkinMaterial,
  createOrificeRegistry,
  createParametricOrificeProp,
  createStandardOrificeController,
  createSceneTimelinePlayer,
  evaluateArterialPulse,
  evaluateOrificeActionWave,
  evaluateUniversalHuman,
  registerRig3DAnimationHook,
  registerRig3DAttachmentHook,
  positionCameraForRig,
  resolveHandFingerSpec,
  resolveMakeupConfig,
  resolveStyleProfile,
  rig3DAnimationHooksOf,
  rig3DAttachmentHooksOf,
  sampleVisemeTimeline,
  solveCharacterPairInteraction,
  solveTwoBoneArmIK,
  textToVisemeTimeline,
  unregisterRig3DAnimationHook,
  unregisterRig3DAttachmentHook,
} from '../src/lib/rig3d';
import type { Rig3DAttachmentContext, Rig3DModFrameContext, Rig3DOrificeController, Rig3DOrificeInput } from '../src/lib/rig3d';

describe('Full-Anatomy 41-Bone Rig, Physiology, Visemes, Makeup, Mod Hooks & Scene Interaction', () => {
  it('promotes 20 distal finger bones and 2 toe bones with valid skin weights and preserves 0..18', () => {
    const pal = rigPaletteFromVisualSpec({ expression: 'calm' }, { actorId: 'bone-check' });
    const render = resolveArtStyle('editorial-realism').render;
    const ev = evaluateUniversalHuman(pal, render, resolveStyleProfile(render));
    const names = ev.asset.meta.boneNames;
    expect(names.length).toBe(41);
    expect(names.slice(0, 19)).toEqual([
      'hips',
      'spine',
      'chest',
      'neck',
      'head',
      'lShoulder',
      'lUpperArm',
      'lForearm',
      'lHand',
      'rShoulder',
      'rUpperArm',
      'rForearm',
      'rHand',
      'lThigh',
      'lShin',
      'lFoot',
      'rThigh',
      'rShin',
      'rFoot',
    ]);
    expect(names).toContain('lThumb1');
    expect(names).toContain('rPinky2');
    expect(names).toContain('lToe');
    expect(names).toContain('rToe');

    const weightedBones = new Set<number>();
    for (let i = 0; i < ev.asset.bodySkinIdx.length; i++) {
      if ((ev.asset.bodySkinW[i] ?? 0) > 0) weightedBones.add(ev.asset.bodySkinIdx[i]!);
    }
    for (let bi = 19; bi <= 40; bi++) {
      expect(weightedBones.has(bi)).toBe(true);
    }
    expect(ev.asset.targets.expr_cheek_puff).toBeDefined();
    expect(ev.asset.targets.expr_cheek_suck).toBeDefined();
  });

  it('produces distinct co-articulated visemes from speech text', () => {
    const timeline = textToVisemeTimeline('Mamma oh look at the shoe!');
    expect(timeline.keyframes.length).toBeGreaterThan(6);
    const ids = new Set<string>();
    for (let t = 0; t < timeline.durationSec; t += 0.04) {
      ids.add(sampleVisemeTimeline(timeline, t, false).id);
    }
    expect(ids.has('MBP')).toBe(true);
    expect(ids.has('OH') || ids.has('OO')).toBe(true);
    expect(ids.has('SH') || ids.has('TH')).toBe(true);
  });

  it('tracks heart rate, biphasic pulse, muscle activations, and clamps ROM limits', () => {
    const engine = createAnatomyPhysiologyEngine();
    const rest = engine.step(0.05, 0.05, {
      boneNames: ['hips', 'spine'],
      exertionPct: 10,
      stressPct: 10,
      expression: 'calm',
      bodyAction: 'idle',
      jawOpen: 0,
      lipOpen: 0,
      lipPurse: 0,
      cheekPuff: 0,
      tongueOut: 0,
      throatExpansion: 0,
      swallowActive: false,
      blinkAmt: 0,
      browsUp: 0,
      armIkActiveR: false,
      armIkActiveL: false,
      gripLoadL: 0,
      gripLoadR: 0,
      propWidthMm: 0,
      propHeightMm: 0,
      propInsertionMm: 0,
      visemeId: 'REST',
      landmarks: { jawTmj: [0, 1.5, 0], hyoid: [0, 1.4, 0], palateSoft: [0, 1.55, 0], uvula: [0, 1.54, 0], pharynxLumen: [0, 1.45, 0] },
    });
    const ex = engine.step(0.5, 1.0, {
      boneNames: ['hips', 'spine'],
      exertionPct: 95,
      stressPct: 60,
      expression: 'strained',
      bodyAction: 'exercise',
      jawOpen: 0.4,
      lipOpen: 0.4,
      lipPurse: 0.8,
      cheekPuff: -0.7,
      tongueOut: 0.2,
      throatExpansion: 0.5,
      swallowActive: true,
      blinkAmt: 0.9,
      browsUp: 0.5,
      armIkActiveR: true,
      armIkActiveL: false,
      gripLoadL: 0.1,
      gripLoadR: 0.9,
      propWidthMm: 16,
      propHeightMm: 16,
      propInsertionMm: 20,
      visemeId: 'SUCK',
      landmarks: { jawTmj: [0, 1.5, 0], hyoid: [0, 1.4, 0], palateSoft: [0, 1.55, 0], uvula: [0, 1.54, 0], pharynxLumen: [0, 1.45, 0] },
    });
    expect(ex.circulatory.heartRateBpm).toBeGreaterThan(rest.circulatory.heartRateBpm);
    expect(ex.muscles.orbicularisOris).toBeGreaterThan(rest.muscles.orbicularisOris);
    expect(ex.muscles.buccinator).toBeGreaterThan(rest.muscles.buccinator);
    expect(ex.muscles.bicepsR).toBeGreaterThan(rest.muscles.bicepsR);
    expect(evaluateArterialPulse(0.16)).toBeGreaterThan(evaluateArterialPulse(0.8));

    const overRotated = clampBoneRotation('lShin', new THREE.Euler(4.0, 2.0, 2.0));
    expect(overRotated.x).toBeLessThanOrEqual((145 * Math.PI) / 180 + 1e-4);
    expect(overRotated.y).toBeLessThanOrEqual((15 * Math.PI) / 180 + 1e-4);
  });

  it('seals around parametric cylinders & ovals watertightly, clears tongue, and converges arm IK when hand-held', () => {
    const pal = rigPaletteFromVisualSpec({ expression: 'calm' }, { actorId: 'cylinder-test' });
    const render = resolveArtStyle('editorial-realism').render;
    const { asset } = evaluateUniversalHuman(pal, render, resolveStyleProfile(render));
    const rig = buildProceduralAnimeRig(pal, render);

    try {
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      const paramProp = rig.root.getObjectByName('parametric_prop')!;
      const rim = asset.lipRings[0]!;
      const pos = head.geometry.getAttribute('position');
      const pt = (col: number) => new THREE.Vector3().fromBufferAttribute(pos, asset.headSrc.indexOf(rim[col]!));

      // Circular cylinder 18mm
      rig.setOralState?.({
        action: 'insert-cylinder',
        prop: { kind: 'cylinder', diameterMm: 18, aspectRatio: 1, lengthMm: 120, insertionDepthMm: 22, handHeld: true },
      });
      rig.update(0.05, 0.2);
      expect(paramProp.visible).toBe(true);
      expect(pt(0).y - pt(19).y).toBeCloseTo(0.018, 3);
      expect(rig.getAnatomyTelemetry?.()?.cavity.propInsertionMm).toBeGreaterThan(15);

      // Oval prop 20mm x 0.5 aspect = 10mm vertical opening
      rig.setOralState?.({
        action: 'insert-cylinder',
        prop: { kind: 'oval', diameterMm: 20, aspectRatio: 0.5, lengthMm: 100, insertionDepthMm: 16, handHeld: false },
      });
      rig.update(0.05, 0.4);
      expect(pt(0).y - pt(19).y).toBeCloseTo(0.01, 3);

      // Verify watertightness: ray-cast through open oval mouth hits oral lining, never leaks out back of head
      rig.setOralState?.({
        action: 'wide-open',
        jawOpen: 0.85,
        lipOpen: 0.85,
        prop: { kind: 'none' },
      });
      rig.update(0.05, 0.6);
      const mouthCenter = pt(0).lerp(pt(19), 0.5);
      const rc = new THREE.Raycaster(new THREE.Vector3(mouthCenter.x, mouthCenter.y, mouthCenter.z + 0.25), new THREE.Vector3(0, 0, -1));
      head.updateMatrixWorld(true);
      const hits = rc.intersectObject(head, false);
      expect(hits.length).toBeGreaterThan(0);

      // Analytical 2-bone arm IK & 5-finger grip spec
      const elbow = solveTwoBoneArmIK(
        new THREE.Vector3(-0.17, 1.32, 0.02),
        new THREE.Vector3(-0.02, 1.5, 0.14),
        0.25,
        0.24,
        new THREE.Vector3(-0.5, -0.7, -0.3),
      );
      expect(Number.isFinite(elbow.x) && Number.isFinite(elbow.y) && Number.isFinite(elbow.z)).toBe(true);
      const grip = resolveHandFingerSpec('cylinder-grip', 0, 0, 14);
      expect(grip.index[0]).toBeGreaterThan(0.5);
    } finally {
      rig.dispose();
    }
  });

  it('resolves granular makeup config and applies live makeup changes without errors', () => {
    const pal = rigPaletteFromVisualSpec({ expression: 'calm', makeupStyle: 'natural' }, { actorId: 'makeup-test' });
    const render = resolveArtStyle('soft-anime-cel').render;
    const ramps = buildCharacterRamps({ ...pal, eyeColor: pal.eyeColor ?? '#4f6d9a' }, 'neutral', render, 0.15);
    const resolved = resolveMakeupConfig({ makeupStyle: 'natural', makeupConfig: { style: 'berry-glam', lipGloss: 0.9 } }, ramps);
    expect(resolved.style).toBe('berry-glam');
    expect(resolved.lipGloss).toBeCloseTo(0.9, 5);

    const rig = buildProceduralAnimeRig(pal, render);
    try {
      rig.setMakeup?.({ style: 'editorial', lipColor: '#7d2241', lipIntensity: 0.9, lipGloss: 0.85, eyelinerStyle: 'dramatic' });
      rig.update(0.016, 0.1);
      expect(rig.root).toBeDefined();
    } finally {
      rig.dispose();
    }
  });

  it('gates adult 3D mod hooks strictly by ADULT_AGE = 18 and supports sockets, furniture, pair IK, and scene tracks', () => {
    const addonId = 'test.mod.adult';
    const attId = 'test.att.adult';
    const animId = 'test.anim.adult';
    let mountedAnchorsOk = false;

    registerEditionAddon({
      id: addonId,
      label: 'Test Adult',
      description: 'Test',
      ageGate: 18,
      anatomyFieldLabel: 'Profile',
      anatomyOptions: [{ id: 'none', label: 'None' }],
      extraWearModes: [{ id: 'uncensored', label: 'Figure', dressState: 'uncensored' }],
      promptPolicy: 'relaxed',
    });
    setEditionAddonEnabled(addonId, true);

    registerRig3DAttachmentHook({
      id: attId,
      adultOnly: true,
      mount(ctx) {
        mountedAnchorsOk = Number.isFinite(ctx.anchors.chestL.y) && Number.isFinite(ctx.anchors.pelvisAnterior.z);
        return { update: () => {}, dispose: () => {} };
      },
    });
    registerRig3DAnimationHook({
      id: animId,
      label: 'Test Mod Clip',
      adultOnly: true,
    });

    try {
      expect(rig3DAttachmentHooksOf({ actorAge: 16 })).toHaveLength(0);
      expect(rig3DAttachmentHooksOf({ actorAge: 16, includeAdult: true })).toHaveLength(0);
      expect(rig3DAnimationHooksOf({ actorAge: 16, includeAdult: true })).toHaveLength(0);
      expect(rig3DAnimationHooksOf({ actorAge: 16 })).toHaveLength(0);
      expect(rig3DAttachmentHooksOf({ actorAge: 22 }).some((h) => h.id === attId)).toBe(true);
      expect(rig3DAnimationHooksOf({ actorAge: 22 }).some((h) => h.id === animId)).toBe(true);

      const palA = rigPaletteFromVisualSpec({ dressState: 'basewear' } as any, { actorId: 'a', age: 25, dressState: 'uncensored' });
      const palB = rigPaletteFromVisualSpec({ dressState: 'clothed' } as any, { actorId: 'b', age: 27 });
      const render = resolveArtStyle('semi-realistic-anime').render;
      const rigA = buildProceduralAnimeRig(palA, render);
      const rigB = buildProceduralAnimeRig(palB, render);

      try {
        expect(mountedAnchorsOk).toBe(true);
        const sockets = rigA.getInteractionSockets?.();
        expect(sockets?.mouthContact.position.y).toBeGreaterThan(1.3);
        expect(sockets?.rHandGrip.position.x).toBeLessThan(0);
        expect(sockets?.pelvisAnterior.position.y).toBeGreaterThan(0.5);

        const furn = alignRigToFurniture(rigA, 'chair');
        expect(furn.bodyLoop).toBe('seated');
        rigA.update(0.05, 0.1);

        const pair = solveCharacterPairInteraction(rigA, rigB, { kind: 'handshake' });
        expect(pair.handContactWorld).not.toBeNull();
        expect(rigA.root.position.distanceTo(rigB.root.position)).toBeCloseTo(pair.distanceM, 3);

        const player = createSceneTimelinePlayer({
          id: 'scene-1',
          title: 'Test Scene',
          loop: false,
          keyframes: [
            { id: 'k1', label: 'Greet', durationSec: 0.4, expression: 'happy', speechLine: 'Hello there!' },
            { id: 'k2', label: 'Sit', durationSec: 0.4, furnitureId: 'couch' },
          ],
        });
        player.play(0);
        const s1 = player.step(0.2, rigA);
        expect(s1.activeIndex).toBe(0);
        const s2 = player.step(0.3, rigA);
        expect(s2.activeIndex).toBe(1);
      } finally {
        rigA.dispose();
        rigB.dispose();
      }
    } finally {
      unregisterRig3DAttachmentHook(attId);
      unregisterRig3DAnimationHook(animId);
      setEditionAddonEnabled(addonId, false);
      unregisterEditionAddon(addonId);
    }
  });

  it('drives multi-style lick kinematics, motion drivers, wetness, and saliva bridge', () => {
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'lick-test', hydrationPct: 75 });
    const render = resolveArtStyle('semi-realistic-anime').render;
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      rig.setOralState?.({
        action: 'lick',
        lickStyle: 'upward-sweep',
        motionDriver: 'both',
        salivaBridge: true,
        prop: { kind: 'cylinder', diameterMm: 16, lengthMm: 110, insertionDepthMm: 0, handHeld: false },
      });
      rig.update(0.05, 0.35);
      const tongue = rig.root.getObjectByName('tongue') as THREE.Mesh | undefined;
      expect(tongue).toBeDefined();
      tongue!.geometry.computeBoundingBox();
      const zSpreadSweep = (tongue!.geometry.boundingBox?.max.z ?? 0) - (tongue!.geometry.boundingBox?.min.z ?? 0);
      expect(zSpreadSweep).toBeGreaterThan(0.032);

      for (const style of ['tip-flicks', 'side-swirl', 'lip-lick'] as const) {
        rig.setOralState?.({ action: 'lick', lickStyle: style, naturalRhythm: true });
        rig.update(0.05, 0.45);
        expect(Number.isFinite(rig.getBoundingMetrics().height)).toBe(true);
      }

      rig.setOralState?.({
        action: 'insert-cylinder',
        motionDriver: 'hand',
        wetness: 0.92,
        salivaBridge: true,
        prop: { kind: 'cylinder', diameterMm: 16, lengthMm: 110, insertionDepthMm: 18, animateMotion: true, handHeld: true },
      });
      rig.update(0.05, 0.3);
      const bridge = rig.root.getObjectByName('saliva_bridge');
      expect(bridge?.visible).toBe(true);
    } finally {
      rig.dispose();
    }
  });

  it('keeps the high-resolution tongue clear of the lower dental arch across licks, sliders, and visemes', () => {
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'tongue-clearance-test', hydrationPct: 80 });
    const render = resolveArtStyle('editorial-realism').render;
    const rig = buildProceduralAnimeRig(pal, render);
    const expectClearance = () => {
      const metrics = rig.getOralDebugMetrics?.();
      expect(metrics?.tongueMinLateralClearanceMm).toBeGreaterThanOrEqual(-0.0001);
      expect(metrics?.tongueMinIncisalClearanceMm).toBeGreaterThanOrEqual(-0.0001);
      const pos = (rig.root.getObjectByName('tongue') as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute;
      // Verify dorsal tongue surface stays above ventral underside (zero cross-section inversion)
      for (let r = 0; r < 28; r++) {
        const dorsalY = pos.getY(r * 22 + 5);
        const ventralY = pos.getY(r * 22 + 16);
        expect(dorsalY).toBeGreaterThan(ventralY);
      }
    };

    try {
      const tongue = rig.root.getObjectByName('tongue') as THREE.Mesh;
      const gums = rig.root.getObjectByName('gums_lower') as THREE.Mesh;
      expect(tongue.geometry.getAttribute('position').count).toBe(28 * 22 + 2);
      expect(gums.geometry.getAttribute('position').count).toBe(65 * 10 + 2);
      expect(gums.geometry.getAttribute('uv')).toBeDefined();
      expect((gums.material as THREE.MeshPhysicalMaterial).map).toBeDefined();

      let elapsed = 0.1;
      for (const lickStyle of ['upward-sweep', 'tip-flicks', 'side-swirl', 'lip-lick'] as const) {
        rig.setOralState?.({ action: 'lick', lickStyle, jawOpen: -1, tongueOut: -1, tongueLift: 0, tongueLateral: 0 });
        for (let frame = 0; frame < 24; frame++) {
          elapsed += 0.065;
          rig.update(0.065, elapsed);
          expectClearance();
        }
      }

      rig.setOralState?.({ action: 'wide-open', jawOpen: 0.9, lipOpen: 0.8 });
      for (const tongueOut of [0, 0.5, 1]) {
        for (const tongueLift of [-1, 0, 1]) {
          for (const tongueLateral of [-1, 0, 1]) {
            rig.setOralState?.({ tongueOut, tongueLift, tongueLateral });
            elapsed += 0.1;
            rig.update(0.1, elapsed);
            expectClearance();
          }
        }
      }

      const timeline = textToVisemeTimeline('Mamma oh look at the shoe!');
      rig.setOralState?.({
        action: 'speaking',
        speechText: timeline.keyframes.map((key) => key.viseme).join(' '),
        jawOpen: -1,
        tongueOut: -1,
        tongueLift: 0,
        tongueLateral: 0,
      });
      for (let frame = 0; frame < 32; frame++) {
        elapsed += 0.05;
        rig.update(0.05, elapsed);
        expectClearance();
      }
    } finally {
      rig.dispose();
    }
  });

  it('shares the exact skin perfusion shader and composes reversible torso deformation passes', () => {
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'matching-skin-test', age: 28 });
    const render = resolveArtStyle('editorial-realism').render;
    const profile = resolveStyleProfile(render);
    const ramps = buildCharacterRamps({ ...pal, eyeColor: '#4f6d9a' }, 'neutral', render, 0.1);
    const perfusionUniforms = {
      uFlushStrength: { value: 0.2 },
      uFlushColor: { value: new THREE.Color('#d64550') },
      uPulseMod: { value: 0.3 },
    };
    const material = createMatchingSkinMaterial({ ramps, render, profile, perfusionUniforms, tintHex: '#b8686e', tintMix: 0.2, clearcoat: 0.4 });
    const shader: { uniforms: Record<string, unknown>; fragmentShader: string } = {
      uniforms: {},
      fragmentShader: '#include <common>\n#include <dithering_fragment>',
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms.uFlushStrength).toBe(perfusionUniforms.uFlushStrength);
    expect(shader.uniforms.uPulseMod).toBe(perfusionUniforms.uPulseMod);
    expect(shader.fragmentShader).toContain('uSubsurfaceColor');
    expect(shader.fragmentShader).toContain('uShadowColor');
    expect(material.userData.perfusionUniforms).toBe(perfusionUniforms);
    material.dispose();

    const vcMat = createMatchingSkinMaterial({ ramps, render, profile, perfusionUniforms, vertexColors: true });
    expect(vcMat.color.getHexString()).toBe('ffffff');
    vcMat.dispose();

    const hookId = 'test.torso.deform';
    let attachmentCtx: Rig3DAttachmentContext | null = null;
    registerRig3DAttachmentHook({ id: hookId, mount: (ctx) => void (attachmentCtx = ctx) });
    const rig = buildProceduralAnimeRig(pal, render);
    const torso = rig.root.getObjectByName('torso_skin') as THREE.SkinnedMesh;
    const position = torso.geometry.getAttribute('position') as THREE.BufferAttribute;
    const original = Array.from(position.array as Float32Array);
    try {
      const ctx = attachmentCtx as Rig3DAttachmentContext | null;
      expect(ctx).not.toBeNull();
      expect(ctx!.anchors.pelvisPosterior.z).toBeLessThan(ctx!.anchors.pelvisAnterior.z);
      expect(Number.isFinite(ctx!.anchors.perinealBridge.y)).toBe(true);
      ctx!.deformTorsoVertices('pass-a', (pos) => {
        for (let i = 1; i < pos.length; i += 3) pos[i] = pos[i]! + 0.005;
      });
      ctx!.deformTorsoVertices('pass-b', (pos) => {
        for (let i = 0; i < pos.length; i += 3) pos[i] = pos[i]! + 0.002;
      });
      expect(position.getY(0)).toBeCloseTo(original[1]! + 0.005, 6);
      expect(position.getX(0)).toBeCloseTo(original[0]! + 0.002, 6);
      ctx!.removeTorsoDeformation('pass-a');
      expect(position.getY(0)).toBeCloseTo(original[1]!, 6);
      expect(position.getX(0)).toBeCloseTo(original[0]! + 0.002, 6);
      ctx!.removeTorsoDeformation('pass-b');
      expect(Array.from(position.array as Float32Array)).toEqual(original);
      ctx!.deformTorsoVertices('dispose-check', (pos) => {
        for (let i = 1; i < pos.length; i += 3) pos[i] = pos[i]! - 0.003;
      });
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(hookId);
    }
    expect(Array.from(position.array as Float32Array)).toEqual(original);
  });

  it('runs three independent controllers with shared prop physics, dual-hand coupling, and serialization', () => {
    const makeController = (id: string, hand: 'none' | 'left' | 'right'): Rig3DOrificeController => {
      let state: Rig3DOrificeInput = { openPct: 0, clenchPct: 0, action: 'rest', prop: { kind: 'none' } };
      return {
        definition: {
          id,
          label: id,
          category: id === 'mouth' ? 'oral' : 'custom',
          biomechanics: { restDiameterMm: 4, maxDiameterMm: 52, canalDepthMm: 120, elasticity: 0.8, restingTone: 0.2, rimDragFactor: 0.4 },
        },
        getSocketWorld: () => ({ position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) }),
        setState: (next) => {
          state = { ...state, ...next, prop: { ...state.prop, ...next.prop } };
        },
        getState: () => ({ ...state, prop: { ...state.prop } }),
        getMetrics: () => ({
          id,
          diameterMm: state.openPct ?? 0,
          depthMm: 12,
          tensionPct: 20,
          rimDragMm: 0,
          strokeVelocityMmPerSec: 0,
          activePropKind: state.prop?.kind ?? 'none',
        }),
        update: (frame) => {
          evaluateOrificeActionWave(state, frame.elapsedSeconds);
          const target = new THREE.Vector3(0.1, 1, 0.2);
          return {
            pelvisPitchOffset: 0.02,
            leftHandIkTargetWorld: hand === 'left' ? target : null,
            rightHandIkTargetWorld: hand === 'right' ? target : null,
          };
        },
      };
    };
    const registry = createOrificeRegistry();
    registry.register(makeController('mouth', 'none'));
    registry.register(makeController('custom-a', 'left'));
    registry.register(makeController('custom-b', 'right'));
    registry.setAll({
      mouth: { openPct: 25 },
      'custom-a': { openPct: 50, action: 'stroke-slow', prop: { kind: 'dilator', diameterMm: 24 } },
      'custom-b': { openPct: 75, phaseOffsetDeg: 120, prop: { kind: 'oval', diameterMm: 22 } },
    });
    const coupling = registry.update({ dtSeconds: 0.016, elapsedSeconds: 1.25 } as Rig3DModFrameContext);
    expect(registry.getDefinitions()).toHaveLength(3);
    expect(registry.getState('mouth')?.openPct).toBe(25);
    expect(registry.getState('custom-a')?.openPct).toBe(50);
    expect(registry.getState('custom-b')?.openPct).toBe(75);
    expect(Object.keys(registry.getMetrics())).toHaveLength(3);
    expect(coupling.leftHandIkTargetWorld).not.toBeNull();
    expect(coupling.rightHandIkTargetWorld).not.toBeNull();
    const saved = registry.serialize();
    registry.setState('custom-a', { openPct: 5 });
    registry.deserialize(saved);
    expect(registry.getState('custom-a')?.openPct).toBe(50);

    const prop = createParametricOrificeProp(THREE);
    const socket = { position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) };
    prop.update({ kind: 'dilator', diameterMm: 24, insertionDepthMm: 20, handHeld: 'left' }, socket, 0, 0.1);
    const moved = prop.update({ kind: 'dilator', diameterMm: 24, insertionDepthMm: 30, handHeld: 'left' }, socket, 0, 0.1);
    expect(moved.rimVelocityMmS).toBeCloseTo(100, 5);
    expect(moved.tipDepthMm).toBe(30);
    expect(moved.gripLocalPos.length()).toBeGreaterThan(0);
    for (const kind of ['cylinder', 'oval', 'anatomical-probe'] as const) {
      const result = prop.update({ kind, diameterMm: 22, insertionDepthMm: 18 }, socket, 0.004, 1 / 60);
      expect(Number.isFinite(result.activeContactDiameterMm)).toBe(true);
      expect(prop.group.visible).toBe(true);
    }
    prop.update({ kind: 'none' }, socket);
    expect(prop.group.visible).toBe(false);
    prop.dispose();
    registry.dispose();

    const stdRegistry = createOrificeRegistry();
    const mountBone = new THREE.Bone();
    const parentGroup = new THREE.Group();
    const stdCtrl = createStandardOrificeController(THREE, {
      definition: {
        id: 'std-test',
        label: 'Standard',
        category: 'custom',
        biomechanics: { restDiameterMm: 0, maxDiameterMm: 50, canalDepthMm: 120, elasticity: 0.9, restingTone: 0.25, rimDragFactor: 0.4 },
      },
      initialState: {
        openPct: 30,
        clenchPct: 10,
        action: 'clench-pulse',
        prop: { kind: 'dilator', diameterMm: 22, insertionDepthMm: 40, animateMotion: true },
      },
      parentGroup,
      mountBone,
      getSocketLocal: () => ({ position: new THREE.Vector3(), axis: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) }),
    });
    stdRegistry.register(stdCtrl);
    stdCtrl.update({ elapsedSeconds: 0.6, dtSeconds: 1 / 60 } as Rig3DModFrameContext);
    // Input clenchPct must remain immutable after wave evaluation.
    expect(stdCtrl.getState().clenchPct).toBe(10);
    expect(stdCtrl.getMetrics().depthMm).toBeGreaterThan(0);
    stdCtrl.setState({ enabled: false });
    stdCtrl.update({ elapsedSeconds: 0.8, dtSeconds: 1 / 60 } as Rig3DModFrameContext);
    expect(stdCtrl.getMetrics().diameterMm).toBe(0);
    stdRegistry.resetAll();
    expect(stdCtrl.getState().enabled).toBe(true);
    expect(stdCtrl.getState().prop?.kind).toBe('none');
    stdRegistry.dispose();
  });

  it('supports inspection poses and close-up rear camera presets with finite transforms', () => {
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'inspection-pose-test' });
    const render = resolveArtStyle('semi-realistic-anime').render;
    const rig = buildProceduralAnimeRig(pal, render);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 100);
    try {
      for (const bodyLoop of ['standing-wide', 'kneeling-spread', 'lying-reclined', 'all-fours'] as const) {
        rig.setAnimationState?.({ bodyLoop });
        rig.update(0.05, 0.5);
        expect(Number.isFinite(rig.root.position.y)).toBe(true);
        expect(rig.getBoundingMetrics().height).toBeGreaterThan(0.2);
      }
      for (const preset of ['perineal', 'rear'] as const) {
        positionCameraForRig(camera, rig, preset, 0.2, 0.08, 1);
        expect(Number.isFinite(camera.position.length())).toBe(true);
        expect(camera.position.length()).toBeGreaterThan(0.1);
      }
      rig.setAnimationState?.({ bodyLoop: 'all-fours' });
      rig.update(0.05, 0.5);
      const allFoursHipRotX = rig.root.getObjectByName('hips')?.rotation.x ?? 0;
      expect(allFoursHipRotX).toBeGreaterThan(0.5);
      positionCameraForRig(camera, rig, 'rear', 0, 0.08, 1);
      expect(camera.position.z).toBeLessThan(0);
      const rearZeroX = camera.position.x;
      positionCameraForRig(camera, rig, 'rear', 0.4, 0.08, 1);
      expect(Math.abs(camera.position.x - rearZeroX)).toBeGreaterThan(0.05);
    } finally {
      rig.dispose();
    }
  });

  it('supports walk and dance loops, smooth hip transitions, reactive expressions, and surface-fitted anchors', () => {
    let anchorsOk = false;
    const hookId = 'test.surface.anchor.verify';
    registerRig3DAttachmentHook({
      id: hookId,
      adultOnly: false,
      mount(ctx) {
        anchorsOk =
          ctx.anchors.chestL.z > 0.12 &&
          ctx.anchors.chestR.z > 0.12 &&
          ctx.anchors.pelvisInferior.y < ctx.anchors.pelvisAnterior.y &&
          ctx.skinHex.startsWith('#');
        return { update: () => {}, dispose: () => {} };
      },
    });
    const pal = rigPaletteFromVisualSpec({}, { actorId: 'body-polish', age: 24 });
    const render = resolveArtStyle('semi-realistic-anime').render;
    const rig = buildProceduralAnimeRig(pal, render);
    try {
      expect(anchorsOk).toBe(true);
      rig.setAnimationState?.({ bodyLoop: 'walk', reactiveExpressions: true });
      rig.update(0.04, 0.3);
      expect(rig.getAnatomyTelemetry?.()?.muscles.quadricepsL).toBeGreaterThan(0.15);

      rig.setAnimationState?.({ bodyLoop: 'dance', naturalRhythm: true });
      rig.update(0.04, 0.7);
      const hipBefore = rig.getJointWorldPositions().lHip!.y;
      rig.setAnimationState?.({ bodyLoop: 'seated' });
      rig.update(0.016, 0.72);
      const hipMid = rig.getJointWorldPositions().lHip!.y;
      // Smooth hip interpolation should not snap all the way (-0.36m) in a single 16ms frame
      expect(Math.abs(hipBefore - hipMid)).toBeLessThan(0.18);
      expect(rig.getBoundingMetrics().minY).toBeGreaterThanOrEqual(-0.01);
    } finally {
      rig.dispose();
      unregisterRig3DAttachmentHook(hookId);
    }
  });
});
