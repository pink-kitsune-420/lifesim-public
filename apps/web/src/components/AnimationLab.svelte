<script lang="ts">
  import BodyMaterialControls from './BodyMaterialControls.svelte';
  import GumControls from './GumControls.svelte';
  import { resolveLowerBodyPlan } from '../lib/rig3d/body-plan';
  import * as THREE from 'three';
  import StudioHistory from './StudioHistory.svelte';
  import { readSequence, writeSequence, readSceneTrack, validDuration, maxSteps } from '../lib/rig3d/scene-file';
  import { alignRigToFurniture } from '../lib/rig3d';
  import StudioWorkspace from './StudioWorkspace.svelte';
  import { onDestroy, tick } from 'svelte';
  import {
    artStylePresets,
    BUILTIN_POSES,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_FACE_OPTIONS,
    CHARACTER_SPECIES_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    activeEditionAddon,
    anatomyExtensionsOf,
    editionAddonsOf,
    isAdultHooksAllowed,
    isEditionAddonEnabled,
    onEditionChange,
    rigPaletteFromVisualSpec,
    setEditionAddonEnabled,
    type CharacterVisualSpec,
    type MakeupConfig,
    type PoseId,
  } from '@lifesim/bundled';
  import { chooseArtStyle, currentArtStyle } from '../lib/art-style.svelte';
  import {
    BODY_ANIMATION_CATALOG,
    FURNITURE_PRESETS,
    animationCatalogOf,
    createSceneTimelinePlayer,
    rig3DAnimationHooksOf,
    rig3DAttachmentHooksOf,
    subscribeRig3DModHooks,
    type AnatomyTelemetry,
    type AnimationCatalogEntry,
    type BodyPartRotationOffsets,
    type FullAnimationInput,
    type FurnitureId,
    type GazeMode,
    type HandPoseId,
    type OralAnimationInput,
    type Rig3DAnatomyFrameStats,
    type MeshQualityReport,
    inspectCrossings,
    type SurfaceBulgeReport,
    bulgeVerdict,
    type Rig3DCameraPreset,
    type Rig3DDetailState,
    type Rig3DInstance,
    applyPortScene,
    updatePortSceneObject,
    updatePortSceneHand,
    releasePortScene,
    normalizePortScene,
    type Rig3DPortSceneSpec,
    type Rig3DPortSceneHand,
    type Rig3DPortSceneObject,
    type Rig3DOrificeDefinition,
    type Rig3DOrificeInput,
    type Rig3DOrificeMetrics,
    type Rig3DSkinContactMode,
    type Rig3DSoftRegionGroup,
    type Rig3DSoftTissueSettings,
    defaultSoftTissueSettings,
    type RigDebugOverlayOptions,
    type RigPlaybackOptions,
    type SceneAnimationTrack,
    type SceneKeyframe,
    contactObjectAt,
    contactObjectShape,
    createColliderPreview,
    sidePressColliders,
    boneAvoidSegments,
    siteOnBone,
    type Rig3DColliderShapeKind,
    type Rig3DSceneCollider,
    type Rig3DInspectionSettings,
    type InteriorCameraState,
    type Rig3DPairTestPreset,
    type FluidQualityMode,
    type FluidProfileSpec,
    type PortFluidReservoirState,
  } from '../lib/rig3d';
  import { parseReview, parseStudioView, reviewMesh } from '../lib/rig3d/studio-review';
  import AnatomyExtensionsPanel from './AnatomyExtensionsPanel.svelte';
  import PairPanel from './PairPanel.svelte';
  import { PairSession } from '../lib/studio/pair-session.svelte';
  import { canPairFigure, pairPalettes, type Partner } from '../lib/rig3d/pair-preview';
  import { createStudio } from '../lib/studio/session.svelte';
  import { timed } from '../lib/studio/profile';
  import { onOuterwearChange, onAnatomyChange } from '@lifesim/bundled';
  import BodyShapeControls from './BodyShapeControls.svelte';
  import { independentLook, frameFor, preserveDefaults } from '../lib/body-shape';

  import AnatomyTelemetryPanel from './AnatomyTelemetryPanel.svelte';
  import AnimationLibrary from './AnimationLibrary.svelte';
  import MakeupControls from './MakeupControls.svelte';
  import MultiOrificeControls, { type OrificeChoreographyPresetId } from './MultiOrificeControls.svelte';
  import OralAnimationControls from './OralAnimationControls.svelte';
  import FluidTouchControls, { type FluidTouchToolId, type FluidProfileOption } from './FluidTouchControls.svelte';
  import NailFinishControls from './NailFinishControls.svelte';
  import ModHudOverlay from './ModHudOverlay.svelte';
  import IndividualFeatures from './IndividualFeatures.svelte';
  import BodyPlanControls from "./BodyPlanControls.svelte";
  import SkinMarks from './SkinMarks.svelte';
  let markTool=$state<SkinMarks>();
  let marking=$state(false);
  import StudioStage3D from './StudioStage3D.svelte';

  type LabTab = 'pair' | 'library' | 'body' | 'hands' | 'eyes' | 'oral' | 'orifices' | 'fluids' | 'makeup' | 'character' | 'sequence' | 'debug';
  type LabGroup = 'character' | 'poses' | 'orifices' | 'fluids' | 'scene' | 'debug';

  const workspaceGroups: { id: LabGroup; label: string; tabs: [LabTab, string, string?][] }[] = [
    {
      id: 'character',
      label: 'Character',
      tabs: [
        ['character', 'Character'],
        ['makeup', 'Makeup'],
      ],
    },
    {
      id: 'poses',
      label: 'Pose & Motion',
      tabs: [
        ['library', 'Library'],
        ['body', 'Body', 'Body & Poses'],
        ['hands', 'Hands', 'Hands & Props'],
        ['eyes', 'Face', 'Eyes & Face'],
        ['oral', 'Oral'],
      ],
    },
    { id: 'orifices', label: 'Orifices & Insertion', tabs: [['orifices', 'Orifices', 'Orifices & Insertion']] },
    { id: 'fluids', label: 'Fluids & Touch', tabs: [['fluids', 'Fluids', 'Fluids & Touch']] },
    {
      id: 'scene',
      label: 'Pair & Scenes',
      tabs: [
        ['pair', 'Pair'],
        ['sequence', 'Sequence'],
      ],
    },
    { id: 'debug', label: 'Debug', tabs: [['debug', 'Debug']] },
  ];
  let showDevTools = $state(false);
  let stageSize = $state<'normal' | 'tall' | 'compact'>('normal');
  function cycleStageSize() {
    stageSize = stageSize === 'normal' ? 'tall' : stageSize === 'tall' ? 'compact' : 'normal';
  }
  const activeGroup = $derived(workspaceGroups.find((g) => g.tabs.some(([id]) => id === activeTab)) ?? workspaceGroups[0]!);
  let stage = $state<StudioStage3D>();
  let pair = $state.raw<PairSession | null>(null);
  let partner = $state<Partner>('Rowan');
  let pairError = $state('');
  let savedFigure = $state.raw<import('@lifesim/bundled').RigPalette | null>(null);
  let pairPreferredActionId = $state('');
  function startPair(figures = false) {
    if (!stage || pair) return;
    pairError = '';
    pairPreferredActionId = '';
    const session = new PairSession(partner, figures);
    try {
      if (figures) {
        if (!savedFigure || !canPairFigure(savedFigure) || !canPairFigure(palette)) throw Error('Select two eligible figures.');
        stage.startPair(session, [
          { ...savedFigure, actorId: 'pair-A' },
          { ...$state.snapshot(palette), actorId: 'pair-B' },
        ]);
      } else stage.startPair(session, pairPalettes($state.snapshot(visualSpec), age, bodyFrame, partner));
      colliderPreview.update(null, []);
      pair = session;
    } catch (e) {
      session.dispose();
      pairError = e instanceof Error ? e.message : 'Could not start preview.';
    }
  }
  function launchPairPreset(preset: Rig3DPairTestPreset) {
    if (!stage || pair) return;
    if (!adultAddon || !Number.isFinite(age) || age < 18) {
      pairError = 'Adult edition and age 18+ are required.';
      return;
    }
    pairError = '';
    const pairAge = Math.max(18, Math.round(age));
    const buildActor = (spec: Rig3DPairTestPreset['actorA'], id: string) =>
      rigPaletteFromVisualSpec(
        {
          ...$state.snapshot(visualSpec),
          skin: (spec.skin as CharacterVisualSpec['skin']) ?? visualSpec.skin,
          hairStyle: (spec.hairStyle as CharacterVisualSpec['hairStyle']) ?? visualSpec.hairStyle,
          hairColor: (spec.hairColor as CharacterVisualSpec['hairColor']) ?? visualSpec.hairColor,
          heightPct: spec.heightPct ?? '100',
          buildPct: spec.buildPct ?? '100',
          frameBlendPct: spec.frameBlendPct ?? (spec.bodyFrame === 'masculine' ? '-45' : spec.bodyFrame === 'feminine' ? '65' : '0'),
          chestStyle: (spec.chestStyle as CharacterVisualSpec['chestStyle']) ?? 'flat',
        },
        {
          actorId: 'pair-' + id,
          age: pairAge,
          bodyFrame: spec.bodyFrame ?? 'neutral',
          chestTrait: spec.chestStyle ?? 'flat',
          dressState: 'uncensored',
          customAnatomy: (spec.customAnatomy as Record<string, string | boolean | number> | undefined) ?? {},
        },
      );
    const supplied = preset.actorCount === 4 && preset.extraActors?.D ? 4
      : (preset.actorCount ?? 2) >= 3 && preset.extraActors?.C ? 3 : 2;
    const session = new PairSession(partner, true, supplied);
    try {
      const palA = buildActor(preset.actorA, 'A');
      const palB = buildActor(preset.actorB, 'B');
      const extraPals: ReturnType<typeof rigPaletteFromVisualSpec>[] = [];
      if (preset.actorCount && preset.actorCount >= 3 && preset.extraActors?.C) {
        const specC = preset.extraActors.C;
        extraPals.push(buildActor(specC, 'C'));
        session.setExtraActor('C', {
          x: specC.x ?? -420,
          y: specC.y ?? 0,
          z: specC.z ?? 520,
          turn: specC.turn ?? 0,
          scale: specC.scale ?? 1,
          motion: specC.motion ?? 'squat-stand',
          allow: false,
        });
      }
      if (preset.actorCount && preset.actorCount >= 4 && preset.extraActors?.D) {
        if (!preset.extraActors.C) throw Error('Add actor C before actor D.');
        const specD = preset.extraActors.D;
        extraPals.push(buildActor(specD, 'D'));
        session.setExtraActor('D', {
          x: specD.x ?? 420,
          y: specD.y ?? 0,
          z: specD.z ?? 520,
          turn: specD.turn ?? 0,
          scale: specD.scale ?? 1,
          motion: specD.motion ?? 'squat-stand',
          allow: false,
        });
      }
      const allPals: [typeof palA, typeof palB, ...(typeof palA)[]] = [palA, palB, ...extraPals];
      if (!allPals.every((p) => canPairFigure(p))) throw Error('Preset actors are not eligible for figure pair preview.');
      if (preset.actorCount && preset.actorCount >= 3) session.setActorCount(preset.actorCount);
      pairPreferredActionId = preset.actionId ?? '';
      stage.startPair(session, allPals);
      if (preset.targetLinks?.length) {
        for (const tl of preset.targetLinks) session.addTargetLink(tl.from, tl.to, tl.actionId);
      }
      colliderPreview.update(null, []);
      pair = session;
    } catch (e) {
      session.dispose();
      pairPreferredActionId = '';
      pairError = e instanceof Error ? e.message : 'Could not start preset preview.';
    }
  }
  function stopPair() {
    if (!pair) return;
    stage?.stopPair();
    pair.dispose();
    pair = null;
    pairPreferredActionId = '';
  }

  let tabPanel = $state<HTMLDivElement>();
  // Navigate the rendered row so collapsed groups and hidden developer tabs
  // cannot be selected. Activate via click to share playback cleanup.
  function navigateTabs(event: KeyboardEvent) {
    const current = event.currentTarget as HTMLButtonElement;
    const tabs = current.parentElement?.querySelectorAll<HTMLButtonElement>('button[role="tab"]:enabled');
    if (!tabs?.length || event.altKey || event.ctrlKey || event.metaKey) return;
    const index = Array.from(tabs).indexOf(current);
    let target: number;
    switch (event.key) {
      case 'ArrowLeft': target = (index + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': target = (index + 1) % tabs.length; break;
      case 'Home': target = 0; break;
      case 'End': target = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs[target]?.focus();
    tabs[target]?.click();
  }
  let activeTab = $state<LabTab>('library');
  let cameraMode = $state<Rig3DCameraPreset>('full');
  let initialYawDeg = $state(-22);
  let inspectionSettings = $state<Rig3DInspectionSettings>({
    cutaway: false,
    cutawayAngleDeg: 180,
    cutawayConstant: 0,
    xray: false,
    xrayOpacity: 0.25,
    measurementOverlay: false,
    probeLight: false,
  });
  let interiorScopeActive = $state(false);
  let digestiveRoute = $state(false);
  let beforeScope: Rig3DCameraPreset = 'lower';
  let inspectionDepth = $state(120);
  let interiorDepthMm = $state(24);
  let interiorLookYawDeg = $state(0);
  let interiorLookPitchDeg = $state(0);
  let interiorFovDeg = $state(78);
  let interiorLightLumens = $state(18);

  let visualSpec = $state<Partial<CharacterVisualSpec>>({
    skin: 'peach',
    hairStyle: 'wavy',
    hairColor: 'espresso',
    eyeColor: 'brown',
    expression: 'calm',
    chestStyle: 'balanced',
    heightPct: '100',
    buildPct: '100',
    chestPct: '100',
    shoulderPct: '100',
    waistPct: '100',
    hipPct: '100',
    bodyFatPct: '24',
    muscleTonePct: '42',
    facialHair: 'none',
    topStyle: 'tee',
    bottomStyle: 'jeans',
    shoeStyle: 'sneakers',
  });
  let bodyFrame = $state<'neutral' | 'feminine' | 'masculine'>('neutral');
  let pronouns = $state('they/them');
  let age = $state(24);
  let dressState = $state<'clothed' | 'basewear' | 'uncensored'>('clothed');
  let expressionOverride = $state('calm');

  let poseId = $state<PoseId>('squat-stand');
  let furnitureId = $state<FurnitureId>('floor');
  let makeupConfig = $state<MakeupConfig>({ style: 'natural' });
  let customAnatomy = $state<Record<string, string | boolean | number>>({});

  let oralState = $state<OralAnimationInput>({
    mode: 'auto',
    action: 'auto',
    actionSpeed: 1,
    actionIntensity: 0.85,
    prop: {
      kind: 'none',
      diameterMm: 14,
      aspectRatio: 1,
      lengthMm: 110,
      insertionDepthMm: 16,
      pitchDeg: 0,
      yawDeg: 0,
      animateMotion: false,
      handHeld: true,
    },
  });

  let animState = $state<FullAnimationInput>({
    bodyLoop: 'idle',
    leftHandPose: 'relaxed',
    rightHandPose: 'relaxed',
    leftFingerCurl: 0,
    leftFingerSpread: 0,
    rightFingerCurl: 0,
    rightFingerSpread: 0,
    bodyParts: {},
    breathing: { rateBpm: 14, depth: 1, exertionPct: 15, sighTrigger: 0 },
    eyes: { gazeMode: 'auto', gazeYaw: 0, gazePitch: 0, convergence: 0, blinkL: -1, blinkR: -1, wideEyes: 0, eyeSquint: 0, pupilDilation: -1 },
    face: { smile: 0, frown: 0, pout: 0, browsUp: 0, browsFurrow: 0, nostrilFlare: 0, cheekPuff: 0, neckStrain: 0 },
    physiology: { heartRateBpm: -1, flushOverride: -1 },
    motionRhythm: 1,
    motionIntensity: 1,
    motionPhaseOffsetRad: 0,
    activeModAnimationId: null,
  });
  let motionRhythmUi = $state(1);
  let motionIntensityUi = $state(1);
  let motionPhaseDegUi = $state(0);
  $effect(() => {
    const phaseRad = (motionPhaseDegUi * Math.PI) / 180;
    if (
      animState.motionRhythm !== motionRhythmUi ||
      animState.motionIntensity !== motionIntensityUi ||
      Math.abs((animState.motionPhaseOffsetRad ?? 0) - phaseRad) > 1e-4
    ) {
      animState = {
        ...animState,
        motionRhythm: motionRhythmUi,
        motionIntensity: motionIntensityUi,
        motionPhaseOffsetRad: phaseRad,
      };
    }
  });

  let playback = $state<RigPlaybackOptions>({ paused: false, speed: 1 });
  const transport = $derived(pair ?? playback);
  let debugOverlay = $state<RigDebugOverlayOptions>({ showBones: false, showMuscles: false, wireframe: false });
  let telemetry = $state<AnatomyTelemetry | null>(null);
  let anatomyStats = $state<Rig3DAnatomyFrameStats | null>(null);
  let crossingReadout = $state('');
  function scanPose() {
    const skin = labRig?.root.getObjectByName('torso_skin') as import('three').Mesh | undefined;
    if (!skin) {
      crossingReadout = 'No procedural skin in this view.';
      return;
    }
    labRig?.root.updateMatrixWorld(true);
    const { count, pairs } = inspectCrossings(skin);
    crossingReadout = count + ' crossing pairs in this pose. ' + pairs.map(([a, b]) => a + ' / ' + b).join(' · ');
  }
  let meshQuality = $state<MeshQualityReport | null>(null);
  /** The surface region with the most folded triangles, or 'none'. */
  const worstQualityRegion = (q: MeshQualityReport) => {
    const worst = Object.entries(q.regions ?? {}).sort((x, y) => y[1].folded - x[1].folded)[0];
    return worst && worst[1].folded > 0 ? `${worst[0]} (${worst[1].folded})` : 'none';
  };
  // Regions with a fit audit (auditBulge): the one whose centre sits lowest against the skin round it (T-2547).
  const lowestBulgeRegion = (q: MeshQualityReport) => {
    const audited = Object.entries(q.regions ?? {}).filter((e): e is [string, MeshQualityReport & { bulge: SurfaceBulgeReport }] => !!e[1].bulge);
    if (!audited.length) return 'none';
    const [id, r] = audited.sort((x, y) => x[1].bulge.riseMm - y[1].bulge.riseMm)[0]!;
    const v = bulgeVerdict(r.bulge);
    const verdict = v.low ? 'sits low' : v.flat ? 'flat' : 'ok';
    return `${id}: ${r.bulge.riseMm.toFixed(2)} mm${v.domePct === null ? '' : `, dome ${v.domePct} %`} (${verdict})`;
  };
  let detailState = $state<Rig3DDetailState | null>(null);
  let orificeDefinitions = $state<Rig3DOrificeDefinition[]>([]);
  let orificeInputs = $state<Record<string, Rig3DOrificeInput>>({});
  let orificeMetrics = $state<Record<string, Rig3DOrificeMetrics>>({});
  const portLabels = $derived(Object.fromEntries(orificeDefinitions.map((d) => [d.id, d.label])));
  let fluidMode = $state<FluidQualityMode>('dynamic');
  let touchToolMode = $state(false);
  let fluidTool = $state<FluidTouchToolId>('emit');
  let fluidTypeId = $state('clear');
  let fluidBrushRadiusMm = $state(14);
  let fluidEmissionIntensity = $state(75);
  let fluidViscosityOverride = $state('auto');
  let fluidReservoirs = $state<PortFluidReservoirState[]>([]);
  let fluidActiveTexels = $state(0);
  const baseFluidProfiles: FluidProfileOption[] = [
    { id: 'clear', label: 'Clear Moisture / Saliva', colorHex: '#edf6fb', opacity: 0.16, viscosity: 0.3 },
    { id: 'gloss-gel', label: 'Gloss Gel / Lubricant', colorHex: '#e6f3fa', opacity: 0.24, viscosity: 0.56 },
    { id: 'creamy', label: 'Opaque Emulsion', colorHex: '#f5f2e8', opacity: 0.78, viscosity: 0.62 },
    { id: 'synth-glow', label: 'Bioluminescent Synth', colorHex: '#38e8ff', opacity: 0.68, viscosity: 0.45 },
  ];
  const viscosityPresetMap: Record<string, number> = { watery: 0.22, lubricant: 0.52, thick: 0.78, viscous: 0.92 };
  function resolveFluidSpec(id: string): FluidProfileSpec {
    const opt = baseFluidProfiles.find((o) => o.id === id) ?? baseFluidProfiles[0]!;
    const viscosity = fluidViscosityOverride !== 'auto' ? (viscosityPresetMap[fluidViscosityOverride] ?? opt.viscosity) : opt.viscosity;
    return {
      id: opt.id,
      colorHex: opt.colorHex,
      opacity: opt.opacity,
      viscosity,
      ...(opt.id === 'synth-glow' ? { emissiveHex: opt.colorHex, emissiveStrength: 0.85, paletteSlot: 3 as const } : {}),
    };
  }
  let oralFluid = $state<import('../lib/rig3d/saliva').SalivaReading>();
  function spitOnce() {
    if (!labRig?.requestSpit?.()) return;
    oralFluid = labRig.getSaliva?.();
  }
  function refreshFluidTelemetry(rig: Rig3DInstance) {
    oralFluid = rig.getSaliva?.();
    if (!rig.fluidSystem) {
      fluidReservoirs = [];
      fluidActiveTexels = 0;
      return;
    }
    fluidReservoirs = rig.fluidSystem.listPortReservoirs();
    fluidActiveTexels = rig.fluidSystem.activeTexelCount();
  }
  function setFluidMode(next: FluidQualityMode) {
    fluidMode = next;
    labRig?.fluidSystem?.setQualityMode(next);
  }
  function cleanAllFluids() {
    labRig?.fluidSystem?.cleanAll();
    if (labRig) refreshFluidTelemetry(labRig);
  }
  function handleFluidSurfaceInteract(ev: {
    point: THREE.Vector3;
    normal?: THREE.Vector3;
    tool: FluidTouchToolId;
    brushRadiusMm: number;
    fluidTypeId: string;
  }) {
    const fs = labRig?.fluidSystem;
    if (!labRig || !fs) return;
    if (fluidMode === 'off') setFluidMode('dynamic');
    const strength = Math.max(0.15, Math.min(1, fluidEmissionIntensity / 100));
    const prof = resolveFluidSpec(ev.fluidTypeId);
    if (ev.tool === 'emit') {
      fs.depositSurfaceFluid({
        point: ev.point,
        space: 'world',
        radiusMm: ev.brushRadiusMm,
        wetness: Math.min(1, 0.48 + strength * 0.48),
        thickness: Math.min(1, strength * 0.78),
        profile: prof,
      });
    } else if (ev.tool === 'lick') {
      fs.lickSurface({ point: ev.point, space: 'world', radiusMm: ev.brushRadiusMm, strength });
    } else if (ev.tool === 'wipe') {
      fs.wipeSurface({ point: ev.point, space: 'world', radiusMm: ev.brushRadiusMm * 1.35, strength });
    } else if (ev.tool === 'insert') {
      const pid = selectedOrificeId || orificeDefinitions[0]?.id || 'mouth';
      fs.depositPortFluid(pid, Math.max(0.8, strength * 3.8), prof);
      fs.setPortLeakEnabled(pid, true);
    }
    refreshFluidTelemetry(labRig);
  }
  function fillFluidPort(portId: string) {
    const fs = labRig?.fluidSystem;
    if (!labRig || !fs) return;
    if (fluidMode === 'off') setFluidMode('dynamic');
    fs.depositPortFluid(portId, Math.max(1.2, (fluidEmissionIntensity / 100) * 5.0), resolveFluidSpec(fluidTypeId));
    fs.setPortLeakEnabled(portId, true);
    refreshFluidTelemetry(labRig);
  }
  function drainFluidPort(portId: string) {
    labRig?.fluidSystem?.drainPort(portId);
    if (labRig) refreshFluidTelemetry(labRig);
  }
  function toggleFluidPortLeak(portId: string, enabled: boolean) {
    labRig?.fluidSystem?.setPortLeakEnabled(portId, enabled);
    if (labRig) refreshFluidTelemetry(labRig);
  }
  function pulseFluidRelease() {
    const fs = labRig?.fluidSystem;
    if (!labRig || !fs) return;
    if (fluidMode === 'off') setFluidMode('dynamic');
    const pid = selectedOrificeId || orificeDefinitions[0]?.id || 'mouth';
    const port = labRig.getInspectionPort?.(pid);
    const frame = port?.frameAt(0);
    const prof = resolveFluidSpec(fluidTypeId);
    const strength = Math.max(0.25, Math.min(2, fluidEmissionIntensity / 100));
    fs.depositPortFluid(pid, 4.5 * strength, prof);
    fs.setPortLeakEnabled(pid, true);
    if (frame) {
      fs.emitBallisticStream({
        originWorld: frame.position,
        velocityWorld: frame.axis
          .clone()
          .multiplyScalar(0.32 * strength)
          .add(new THREE.Vector3(0, 0.05, 0)),
        count: 6,
        radiusMm: Math.max(3, fluidBrushRadiusMm * 0.32),
        profile: prof,
      });
    } else {
      applyDefaultFluidRegion('lower');
    }
    refreshFluidTelemetry(labRig);
  }
  function applyDefaultFluidRegion(site: 'mouth' | 'upper' | 'lower') {
    const fs = labRig?.fluidSystem;
    if (!labRig || !fs) return;
    if (fluidMode === 'off') setFluidMode('dynamic');
    const prof = resolveFluidSpec(fluidTypeId);
    const strength = Math.max(0.2, Math.min(1, fluidEmissionIntensity / 100));
    if (site === 'mouth' || site === 'lower') {
      const targetPortId =
        site === 'mouth'
          ? 'mouth'
          : selectedOrificeId && selectedOrificeId !== 'mouth'
            ? selectedOrificeId
            : (orificeDefinitions.find((d) => d.id !== 'mouth')?.id ?? 'pelvis');
      const port = labRig.getInspectionPort?.(targetPortId);
      if (port) {
        const worldPt = port.centerAt(0);
        fs.depositSurfaceFluid({
          point: worldPt,
          space: 'world',
          radiusMm: fluidBrushRadiusMm * 1.4,
          wetness: 0.85 * strength,
          thickness: 0.72 * strength,
          profile: prof,
        });
      }
      if (site === 'lower') {
        const frontPelvis = labRig.resolveSkinSite?.('belly', { v: -55 }) ?? labRig.resolveSkinSite?.('belly');
        if (frontPelvis) {
          fs.depositSurfaceFluid({
            point: frontPelvis.worldPoint,
            space: 'world',
            radiusMm: Math.max(24, fluidBrushRadiusMm * 1.7),
            wetness: 0.9 * strength,
            thickness: 0.82 * strength,
            profile: prof,
          });
        }
        refreshFluidTelemetry(labRig);
        return;
      }
      if (port) {
        refreshFluidTelemetry(labRig);
        return;
      }
    }
    const anchorName = site === 'upper' ? 'chestL' : 'belly';
    const resolved = labRig.resolveSkinSite?.(anchorName);
    if (resolved) {
      fs.depositSurfaceFluid({
        point: resolved.modelPoint,
        space: 'model',
        radiusMm: fluidBrushRadiusMm * 1.5,
        wetness: 0.75 * strength,
        thickness: 0.62 * strength,
        profile: prof,
      });
    }
    refreshFluidTelemetry(labRig);
  }
  let inspectionIds = $state<string[]>([]);
  let selectedOrificeId = $state('mouth');
  let outletAvailable = $state(false);
  let extendRoute = $state(false);
  const cameraRoute = $derived(interiorScopeActive && digestiveRoute && selectedOrificeId === 'mouth'
    ? (outletAvailable && extendRoute ? 'digestive-outlet-study' : 'digestive-study') : selectedOrificeId);
  const interiorCameraState = $derived<InteriorCameraState | undefined>(
    interiorScopeActive && inspectionIds.includes(selectedOrificeId)
      ? {
          portId: cameraRoute,
          depthMm: Math.min(interiorDepthMm, inspectionDepth),
          lookYaw: (interiorLookYawDeg * Math.PI) / 180,
          lookPitch: (interiorLookPitchDeg * Math.PI) / 180,
          fovDeg: interiorFovDeg,
          lightLumens: interiorLightLumens,
        }
      : undefined,
  );
  let simultaneousOrifices = $state(false);
  let phaseOffsetChoreography = $state(false);
  let debugJsonDraft = $state('');
  let debugStatus = $state('Capture a snapshot to inspect, share, or restore the current lab state.');
  let labRig: Rig3DInstance | null = null;
  let syncLooks = $state(false);
  let sceneData = $state<Rig3DPortSceneSpec>({ version: 1, ports: [] });
  let sceneText = $state('');
  let sceneMessage = $state('');
  let sceneActive = false;
  let objectKind = $state('cylinder');
  let objectProfiles = $state<{ id: string; label: string; shape?: Rig3DPortSceneObject['shape'] }[]>([]);
  function useScene(rig: Rig3DInstance) {
    if (sceneData.ports.some((p) => p.objects?.some((o) => o.shape?.adultOnly)) && (dressState !== 'uncensored' || !isAdultHooksAllowed(age))) {
      releasePortScene(rig.root);
      sceneMessage = 'This scene requires an eligible figure and enabled edition.';
      return;
    }
    const result = applyPortScene(rig, $state.snapshot(sceneData), { actorAge: age });
    sceneMessage = result.refused.map((r) => r.what + ' · ' + r.reason).join(', ') || result.applied.length + ' active controls';
  }
  function setScene() {
    sceneActive = true;
    if (labRig) useScene(labRig);
  }
  function loadScene() {
    try {
      if (sceneText.length > 128000) throw Error();
      const parsed = normalizePortScene(JSON.parse(sceneText));
      if (!parsed) throw Error();
      sceneData = parsed;
      setScene();
    } catch {
      sceneMessage = 'Choose valid version 1 scene JSON under 128,000 characters.';
    }
  }
  function clearScene() {
    sceneActive = false;
    if (labRig) releasePortScene(labRig.root);
    sceneData = { version: 1, ports: [] };
    sceneMessage = 'Scene released';
  }
  let limbSide = $state<'self-left'|'self-right'>('self-right');
  let limbMode = $state<'fingers'|'fist'|'forearm'>('fingers');
  let handReports = $state<ReturnType<NonNullable<Rig3DInstance['getPortFingers']>>>([]);
  function addHand() {
    if (!adultAddon || !isAdultHooksAllowed(age) || !inspectionIds.includes(selectedOrificeId)) return;
    if (sceneData.ports.some(p=>p.hands?.some(h=>h.source===limbSide))) {
      sceneMessage = 'Release that hand before assigning a new target.';
      return;
    }
    let port = sceneData.ports.find(p=>p.portId===selectedOrificeId);
    if(!port){
      sceneData.ports.push({portId:selectedOrificeId});
      port=sceneData.ports.at(-1)!;
    }
    port.hands=[...(port.hands??[]),{source:limbSide,limb:limbMode,fingerCount:1,spread:'together',depthMm:0,adultOnly:true}];
    setScene();
  }
  function editHand(portId:string,hand:Rig3DPortSceneHand,change:Partial<Rig3DPortSceneHand>){
    Object.assign(hand,change);
    if(!sceneActive||!labRig||!adultAddon||!isAdultHooksAllowed(age)||!updatePortSceneHand(labRig,{...$state.snapshot(hand),portId})) setScene();
  }
  function removeHand(portId:string,i:number){
    const port=sceneData.ports.find(p=>p.portId===portId);
    port?.hands?.splice(i,1);
    if(!port?.hands?.length&&!port?.objects?.length&&!port?.contacts?.length)
      sceneData.ports=sceneData.ports.filter(p=>p.portId!==portId);
    setScene();
  }
  function addObject() {
    const portId = selectedOrificeId || 'mouth';
    let port = sceneData.ports.find((p) => p.portId === portId);
    if (!port) {
      sceneData.ports.push({ portId, objects: [] });
      port = sceneData.ports.at(-1)!;
    }
    port.objects ??= [];
    const objects = port.objects;
    if (objects.length >= 4) {
      sceneMessage = 'Four objects fit per opening.';
      return;
    }
    let n = 1;
    while (objects.some((o) => o.id === 'item-' + n)) n++;
    const shape = objectProfiles.find((p) => p.id === objectKind)?.shape;
    objects.push({ id: 'item-' + n, ...(shape ? { shape: $state.snapshot(shape) } : { profileId: objectKind }), depthMm: 12, grip: 'free' });
    setScene();
  }
  function adjustObject(portId: string, index: number, item: Rig3DPortSceneObject, change: Partial<Rig3DPortSceneObject>) {
    Object.assign(item, change);
    if (!labRig || !updatePortSceneObject(labRig, portId, index, item)) setScene();
  }
  function removeObject(portId: string, i: number) {
    const port = sceneData.ports.find((p) => p.portId === portId);
    port?.objects?.splice(i, 1);
    if (!port?.objects?.length && !port?.hands?.length && !port?.contacts?.length)
      sceneData.ports = sceneData.ports.filter((p) => p.portId !== portId);
    setScene();
  }
  let lastAppliedRig: Rig3DInstance | null = null;
  // T-2520: soft tissue (per-region jiggle and firmness, secondary motion) and skin contact tryouts.
  let softTissue = $state<Rig3DSoftTissueSettings>(defaultSoftTissueSettings());
  let skinContactStatus = $state('');
  const softRegions: { id: Rig3DSoftRegionGroup; label: string }[] = [
    { id: 'chest', label: 'Chest' },
    { id: 'glutes', label: 'Glutes' },
    { id: 'belly', label: 'Belly' },
    { id: 'thighs', label: 'Thighs' },
  ];
  const skinTryouts: { id: string; label: string; site: string; mode: Rig3DSkinContactMode; radiusMm: number; pull?: number }[] = [
    { id: 'press-belly', label: 'Press belly', site: 'belly', mode: 'press', radiusMm: 16 },
    { id: 'press-chest', label: 'Press chest', site: 'chestL', mode: 'press', radiusMm: 16 },
    { id: 'press-glute', label: 'Press glute', site: 'gluteR', mode: 'press', radiusMm: 16 },
    { id: 'press-thigh', label: 'Press thigh', site: 'innerThighL', mode: 'press', radiusMm: 14 },
    { id: 'grab-glute', label: 'Grab glute', site: 'gluteL', mode: 'grab', radiusMm: 45 },
    { id: 'pinch-belly', label: 'Pinch belly', site: 'belly', mode: 'pinch', radiusMm: 24 },
    { id: 'pull-belly', label: 'Pull belly', site: 'belly', mode: 'pull', radiusMm: 18, pull: 12 },
  ];
  function setSoftTissue(next: Rig3DSoftTissueSettings) {
    softTissue = next;
    labRig?.setSoftTissueSettings?.(next);
  }
  function tryoutSkinContact(t: (typeof skinTryouts)[number]) {
    const rig = labRig;
    if (!rig?.resolveSkinSite || !rig.addSkinContact) {
      skinContactStatus = 'This character has no skin contacts.';
      return;
    }
    const site = rig.resolveSkinSite(t.site);
    if (!site) {
      skinContactStatus = `No ${t.site} site on this character.`;
      return;
    }
    const ok = rig.addSkinContact({
      id: `lab:${t.id}`,
      mode: t.mode,
      worldPoint: site.modelPoint,
      normal: site.modelNormal,
      radiusMm: t.radiusMm,
      depthMm: t.mode === 'pull' ? 0 : 7,
      // Sideways across the site (n × up).
      pullVector: t.pull ? site.modelNormal.clone().set(-site.modelNormal.z, 0, site.modelNormal.x).normalize().multiplyScalar(t.pull) : undefined,
      space: 'model',
      source: 'lab',
    });
    skinContactStatus = ok ? `${t.label}: on.` : `${t.label}: refused for this character or turned off in Anatomy detail.`;
  }
  function clearSkinTryouts() {
    labRig?.clearSkinContacts?.('lab');
    pinnedSolids = [];
    contactObject = { ...contactObject, kind: 'none' };
    setSidePress(0);
    skinContactStatus = 'Contacts released.';
  }
  // T-2548: a shaped solid pressed on a skin site, and two capsules squeezing the chest from the sides.
  type ContactObjectKind = Exclude<Rig3DColliderShapeKind, 'plane'> | 'none';
  let contactObject = $state<{ kind: ContactObjectKind; site: string; sizeMm: number; pushMm: number }>({
    kind: 'none',
    site: 'chestL',
    sizeMm: 30,
    pushMm: 8,
  });
  let sidePressMm = $state(0);
  // The arms hang against the side of the chest: while the side squeeze is on, the Lab lifts them out a little so the
  // capsules sit between arm and chest, and puts back what they were when it ends (T-2549).
  const SQUEEZE_ARM_SPREAD_DEG = 35;
  let squeezeActive = false;
  let appliedSpreadDeltaL = 0;
  let appliedSpreadDeltaR = 0;
  function setSidePress(mm: number) {
    const on = mm > 0;
    const bp = animState.bodyParts ?? {};
    if (on && !squeezeActive) {
      squeezeActive = true;
      const curL = bp.lArmSpread ?? 0;
      const curR = bp.rArmSpread ?? 0;
      appliedSpreadDeltaL = Math.max(0, SQUEEZE_ARM_SPREAD_DEG - curL);
      appliedSpreadDeltaR = Math.max(0, SQUEEZE_ARM_SPREAD_DEG - curR);
      if (appliedSpreadDeltaL > 0 || appliedSpreadDeltaR > 0) {
        animState = {
          ...animState,
          bodyParts: {
            ...bp,
            ...(appliedSpreadDeltaL > 0 ? { lArmSpread: curL + appliedSpreadDeltaL } : {}),
            ...(appliedSpreadDeltaR > 0 ? { rArmSpread: curR + appliedSpreadDeltaR } : {}),
          },
        };
      }
    } else if (!on && squeezeActive) {
      squeezeActive = false;
      const nextBp = { ...bp };
      if (appliedSpreadDeltaL > 0 && nextBp.lArmSpread !== undefined) {
        const restored = nextBp.lArmSpread - appliedSpreadDeltaL;
        if (Math.abs(restored) < 0.05) delete nextBp.lArmSpread;
        else nextBp.lArmSpread = restored;
      }
      if (appliedSpreadDeltaR > 0 && nextBp.rArmSpread !== undefined) {
        const restored = nextBp.rArmSpread - appliedSpreadDeltaR;
        if (Math.abs(restored) < 0.05) delete nextBp.rArmSpread;
        else nextBp.rArmSpread = restored;
      }
      appliedSpreadDeltaL = 0;
      appliedSpreadDeltaR = 0;
      animState = { ...animState, bodyParts: nextBp };
    }
    sidePressMm = mm;
  }
  let pinnedSolids = $state<(typeof contactObject)[]>([]);
  const contactObjectKinds: { id: ContactObjectKind; label: string }[] = [
    { id: 'none', label: 'None' },
    { id: 'sphere', label: 'Sphere' },
    { id: 'capsule', label: 'Capsule' },
    { id: 'cylinder', label: 'Cylinder' },
    { id: 'box', label: 'Rounded box' },
  ];
  // Each site's solid rides one bone, so it stays put while the soft tissue under it gives way.
  const contactObjectSites: { id: string; label: string; bone: string }[] = [
    { id: 'chestL', label: 'Chest (left)', bone: 'chest' },
    { id: 'chestR', label: 'Chest (right)', bone: 'chest' },
    { id: 'belly', label: 'Belly', bone: 'spine' },
    { id: 'gluteL', label: 'Glute', bone: 'hips' },
    { id: 'innerThighL', label: 'Thigh (left)', bone: 'lThigh' },
    { id: 'innerThighR', label: 'Thigh (right)', bone: 'rThigh' },
    { id: 'gluteR', label: 'Glute (right)', bone: 'hips' },
    { id: 'sternum', label: 'Sternum', bone: 'chest' },
  ];
  const siteForObject = (rig: Rig3DInstance, id: string) => {
    const site = rig.resolveSkinSite?.(id);
    const bone = contactObjectSites.find((s) => s.id === id)?.bone ?? 'chest';
    return site ? siteOnBone(rig.root, site, bone) : null;
  };
  const colliderPreview = createColliderPreview();
  let collidersShown = false;
  function updateLabColliders(rig: Rig3DInstance) {
    const list: Rig3DSceneCollider[] = [];
    for (const [index, obj] of pinnedSolids.entries()) {
      const site = siteForObject(rig, obj.site);
      if (!site || obj.kind === 'none') continue;
      const shape = contactObjectShape(obj.kind, obj.sizeMm);
      list.push({ id: 'fixed-' + index, shape, matrixWorld: contactObjectAt(site, shape, obj.pushMm) });
    }
    const obj = contactObject;
    if (obj.kind !== 'none') {
      const site = siteForObject(rig, obj.site);
      if (site) {
        const shape = contactObjectShape(obj.kind, obj.sizeMm);
        list.push({ id: 'object', shape, matrixWorld: contactObjectAt(site, shape, obj.pushMm) });
      }
    }
    if (sidePressMm > 0) {
      const l = siteForObject(rig, 'chestL');
      const r = siteForObject(rig, 'chestR');
      // Just outside the tissue's sideways reach (the spring's painted half-width), from the body's own size.
      const chest = rig.getSoftBodies?.().find((b) => b.id === 'chestL');
      const reachMm = chest ? Math.max(40, (chest.tissueRadiusMm / 0.6) * 0.9) : 70;
      // Clear of the upper arms: the capsules step forward rather than run through them.
      const arms = boneAvoidSegments(
        rig.root,
        [
          ['lUpperArm', 'lForearm'],
          ['rUpperArm', 'rForearm'],
        ],
        48,
      );
      if (l && r) list.push(...sidePressColliders(l, r, sidePressMm, reachMm, 22, arms));
    }
    if (!list.length && !collidersShown) return;
    collidersShown = list.length > 0;
    rig.setSceneColliders?.('lab', list);
    colliderPreview.update(list.length ? (rig.root.parent ?? null) : null, list);
  }
  let lastOrificeRefreshMs = 0;
  let orificeSignature = '';
  const touchedOrificeIds = new Set<string>();

  const art = $derived(currentArtStyle());
  let modHookVersion = $state(0);
  const unsubModHooks = subscribeRig3DModHooks(() => {
    stopPair();
    savedFigure = null;
    modHookVersion++;
  });
  let pendingAddon = $state<string | null>(null);
  const unsubEdition = onEditionChange(() => {
    stopPair();
    savedFigure = null;
    modHookVersion++;
    pendingAddon = null;
    lastCheck = null;
    reviewMessage = '';
    testNote = '';
    debugJsonDraft = '';
  });
  onDestroy(() => {
    stopPair();
    unsubModHooks();
    unsubEdition();
    labRig?.setSceneColliders?.('lab', []);
    colliderPreview.dispose();
  });

  const installedAddons = $derived.by(() => {
    void modHookVersion;
    return editionAddonsOf().map((addon) => ({ ...addon, enabled: isEditionAddonEnabled(addon.id) }));
  });
  const adultAddon = $derived.by(() => {
    void modHookVersion;
    return isAdultHooksAllowed(age) ? activeEditionAddon(age) : null;
  });
  const showPortsTab = $derived(showDevTools || !!adultAddon || orificeDefinitions.length > 1);
  const visibleGroups = $derived(workspaceGroups.filter((g) => (g.id !== 'debug' || showDevTools) && (g.id !== 'orifices' || showPortsTab)));
  $effect(() => {
    if (!adultAddon || dressState !== 'uncensored' || !Number.isFinite(age) || age < 18) savedFigure = null;
  });
  const adultExtensions = $derived.by(() => {
    void modHookVersion;
    return anatomyExtensionsOf({ includeAdult: isAdultHooksAllowed(age) });
  });
  const modAnimations = $derived.by(() => {
    void modHookVersion;
    return rig3DAnimationHooksOf({ actorAge: age });
  });
  const modAttachments = $derived.by(() => {
    void modHookVersion;
    return rig3DAttachmentHooksOf({ actorAge: age });
  });
  const pairTestPresets = $derived.by(() => {
    if (!adultAddon || !Number.isFinite(age) || age < 18) return [] as readonly Rig3DPairTestPreset[];
    return modAttachments.flatMap((h) => h.pairTestPresets ?? []);
  });

  function changeProfile(style: string) {
    studio.choose(
      'Change chest profile',
      { ...independentLook(visualSpec, palette), chestStyle: style, chestContourPct: style === 'subtle' ? '30' : undefined },
      {},
      preserveDefaults(adultExtensions, customAnatomy, palette),
    );
  }

  const palette = $derived(
    timed('palette', () =>
      rigPaletteFromVisualSpec(visualSpec, {
        actorId: 'animation-lab',
        pronouns,
        bodyFrame,
        chestTrait: visualSpec.chestStyle,
        age,
        dressState,
        expression: expressionOverride,
        exertionPct: animState.breathing?.exertionPct ?? 15,
        makeupConfig,
        customAnatomy,
      }),
    ),
  );
  const pose = $derived(BUILTIN_POSES[poseId] ?? BUILTIN_POSES['squat-stand']);

  // Scene sequence queue
  let seqTrack = $state<SceneAnimationTrack>({
    id: 'lab-sequence',
    title: 'Animation Sequence',
    loop: true,
    keyframes: [],
  });
  let seqPlaying = $state(false);
  let seqStepDuration = $state(2.5);
  let seqJsonDraft = $state('');
  let seqTime = $state(0);
  let seqPreview = $state(false);
  let seqStamp = 0;
  let seqNote = $state('');
  const seqTotal = $derived(seqTrack.keyframes.reduce((t, k) => t + k.durationSec, 0));
  let seqActiveIndex = $state(0);
  const timelinePlayer = createSceneTimelinePlayer({ id: 'lab-sequence', title: 'Animation Sequence', loop: true, keyframes: [] });

  const animationCatalog = $derived(animationCatalogOf(modAnimations));
  const addonBodyEntries = $derived(
    animationCatalog.filter(
      (entry) =>
        entry.sourceKind === 'addon' &&
        (entry.category === 'body' ||
          entry.category === 'foreplay' ||
          entry.category === 'activity' ||
          entry.category === 'aftercare' ||
          entry.category === 'contact'),
    ),
  );
  const addonOralEntries = $derived(animationCatalog.filter((entry) => entry.sourceKind === 'addon' && entry.category === 'oral'));
  const activeAnimationIds = $derived.by(() => {
    const ids = [`body:${animState.bodyLoop ?? 'idle'}`, `oral:${oralState.action ?? oralState.mode ?? 'auto'}`];
    if (animState.activeModAnimationId) ids.push(`mod:${animState.activeModAnimationId}`);
    return ids;
  });
  const activeBodyLabel = $derived(animationCatalog.find((entry) => entry.id === `body:${animState.bodyLoop ?? 'idle'}`)?.label ?? 'Idle');
  const activeActionLabel = $derived(
    animationCatalog.find((entry) => entry.id === `oral:${oralState.action ?? oralState.mode ?? 'auto'}`)?.label ?? 'Auto',
  );

  function focusCamera(preset: Rig3DCameraPreset) {
    interiorScopeActive = false;
    cameraMode = preset;
    if (preset === 'profile') initialYawDeg = 72;
    else if (preset === 'mouth' || preset === 'face' || preset === 'lower') initialYawDeg = 0;
    else initialYawDeg = -22;
  }

  function applyOralAction(action: NonNullable<AnimationCatalogEntry['oralAction']>, propSpec?: AnimationCatalogEntry['propSpec']) {
    if (action === 'insert-cylinder') {
      handleOralStateChange({
        ...oralState,
        mode: 'rest',
        action,
        popsicleMode: 'none',
        strawDiameterMm: 0,
        prop: {
          kind: 'cylinder',
          diameterMm: propSpec?.diameterMm ?? oralState.prop?.diameterMm ?? 16,
          aspectRatio: propSpec?.aspectRatio ?? oralState.prop?.aspectRatio ?? 1,
          lengthMm: propSpec?.lengthMm ?? oralState.prop?.lengthMm ?? 110,
          insertionDepthMm: propSpec?.insertionDepthMm ?? oralState.prop?.insertionDepthMm ?? 18,
          pitchDeg: propSpec?.pitchDeg ?? oralState.prop?.pitchDeg ?? 0,
          yawDeg: propSpec?.yawDeg ?? oralState.prop?.yawDeg ?? 0,
          animateMotion: true,
          handHeld: propSpec?.handHeld ?? oralState.prop?.handHeld ?? true,
        },
      });
      return;
    }
    handleOralStateChange({
      ...oralState,
      mode: action === 'auto' || action === 'rest' || action === 'speaking' || action === 'yawn' || action === 'wide-open' ? action : 'rest',
      action,
      popsicleMode: 'none',
    });
  }

  let autoFrameOnPoseSelect = $state(false);
  const specializedOralActions = new Set(['lick', 'speaking', 'chew', 'swallow', 'yawn', 'kiss', 'sip', 'blow']);
  const mouthOwnerNotice = $derived.by(() => {
    const isSpecOral =
      specializedOralActions.has(oralState.action ?? '') ||
      oralState.mode === 'speaking' ||
      oralState.mode === 'yawn' ||
      oralState.mode === 'swallow';
    const hasPortProp = !!orificeInputs.mouth?.prop?.kind && orificeInputs.mouth.prop.kind !== 'none';
    if (isSpecOral && orificeInputs.mouth?.enabled === false) {
      return 'Oral controls own the mouth while a specialized oral action is active; Mouth port controller is paused.';
    }
    if (hasPortProp) {
      return 'Mouth port object insertion is active in Orifices & Insertion and overrides standard oral prop animation.';
    }
    return '';
  });

  // Only the renderer sees the preview. Active filters, saved poses and click
  // toggles must continue to reflect the committed layers while hovering.
  let previewId = $state<string | null>(null);
  const stageAnimation = $derived.by((): FullAnimationInput => {
    if (!previewId || pair || activeTab !== 'library') return animState;
    const entry = animationCatalog.find((item) => item.id === previewId);
    if (!entry?.modAnimationId && !entry?.bodyLoop) return animState;
    return {
      ...animState,
      activeModAnimationId: entry.modAnimationId ?? null,
      ...(entry.bodyLoop ? { bodyLoop: entry.bodyLoop } : {}),
    };
  });

  function selectAnimation(entry: AnimationCatalogEntry) {
    previewId = null;
    if (autoFrameOnPoseSelect) focusCamera(entry.cameraPreset);
    if (entry.modAnimationId) {
      const turningOff = animState.activeModAnimationId === entry.modAnimationId;
      if (turningOff) {
        animState = {
          ...animState,
          activeModAnimationId: null,
          ...(entry.bodyLoop ? { bodyLoop: 'idle' } : {}),
        };
        if (entry.oralAction) {
          applyOralAction('auto');
        }
        return;
      }
      animState = {
        ...animState,
        activeModAnimationId: entry.modAnimationId,
        ...(entry.bodyLoop ? { bodyLoop: entry.bodyLoop } : {}),
      };
      if (entry.oralAction) {
        applyOralAction(entry.oralAction, entry.propSpec);
      }
      return;
    }
    if (entry.bodyLoop) {
      animState = { ...animState, activeModAnimationId: null, bodyLoop: entry.bodyLoop };
      return;
    }
    if (!entry.oralAction) return;
    applyOralAction(entry.oralAction, entry.propSpec);
  }

  // Keep personal notes and roleplay preferences out of diagnostic downloads.
  function diagnosticFields() {
    const fields = new Set(
      adultExtensions.flatMap((ext) =>
        ext.fields
          .filter(
            (f) =>
              f.kind !== 'text' &&
              (f.progression || f.promptChannel === 'visual' || f.promptChannel === 'both' || ext.shapeSteps?.fields.includes(f.key)),
          )
          .flatMap((f) => [ext.id + ':' + f.key, f.key]),
      ),
    );
    return Object.fromEntries(Object.entries(customAnatomy).filter(([id]) => fields.has(id)));
  }
  function captureLabSnapshot() {
    return {
      version: 1 as const,
      view: stage?.readView(),
      artStyle: art.id,
      state: structuredClone(
        $state.snapshot({
          cameraMode,
          poseId,
          furnitureId,
          expressionOverride,
          playback,
          oralState,
          animState,
          orificeInputs,
          visualSpec,
          bodyFrame,
          pronouns,
          age,
          dressState,
          makeupConfig,
          customAnatomy: diagnosticFields(),
          seqTrack,
        }),
      ),
    };
  }

  function captureDebugSnapshot(status = 'Snapshot captured from the current lab state.') {
    debugJsonDraft = JSON.stringify(captureLabSnapshot(), null, 2);
    debugStatus = status;
  }

  function selectTab(tab: LabTab) {
    previewId = null;
    if (tab !== 'pair') stopPair();
    pendingAddon = null;
    if (activeTab === 'sequence' && tab !== activeTab) stopSequence();
    if (activeTab === 'character' && tab !== activeTab) studio.track.finish();
    activeTab = tab;

    if (tab === 'debug' && !debugJsonDraft) captureDebugSnapshot('Snapshot captured. Edit the JSON or load it to reproduce this state.');
  }

  async function copyDebugSnapshot() {
    captureDebugSnapshot();
    try {
      await navigator.clipboard.writeText(debugJsonDraft);
      debugStatus = 'Snapshot copied to the clipboard.';
    } catch {
      debugStatus = 'Clipboard access is unavailable. Select the JSON or use Download JSON instead.';
    }
  }

  function downloadDebugSnapshot() {
    captureDebugSnapshot();
    downloadJson(debugJsonDraft, 'animation');
    debugStatus = 'Snapshot downloaded.';
  }

  function downloadJson(text: string, kind: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `lifesim-${kind}-${new Date().toISOString().replaceAll(':', '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hasMesh = $derived(stage?.hasReviewMesh());
  const liveReview = $derived(hasMesh ? reviewMesh(anatomyStats, detailState, meshQuality) : null);
  let checkFile = $state<HTMLInputElement>();
  async function openCheck(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      debugJsonDraft = await file.text();
      loadDebugSnapshot();
      reviewMessage = debugStatus;
    } catch {
      reviewMessage = 'Could not read this file.';
    }
  }
  let lastCheck = $state.raw<{ metrics: NonNullable<ReturnType<typeof reviewMesh>>; snapshot: ReturnType<typeof captureLabSnapshot> } | null>(null);
  let reviewMessage = $state('');
  let testNote = $state('');
  function checkMesh() {
    selectTab('debug');
    if (window.matchMedia('(max-width: 960px)').matches) void tick().then(() => tabPanel?.scrollIntoView({ block: 'start' }));
    const scan = stage?.scanSkin();
    const metrics = scan && reviewMesh(scan.stats, scan.detail, scan.quality);
    if (!metrics) {
      reviewMessage = 'No new reading. Use the built-in 3D skin view and wait for edits to finish.';
      return;
    }
    lastCheck = { metrics, snapshot: captureLabSnapshot() };
    reviewMessage = 'Settings and counts captured. Edit the model to compare with this check.';
  }
  function saveCheck() {
    if (!lastCheck) return;
    downloadJson(JSON.stringify({ ...lastCheck.snapshot, review: { ...lastCheck.metrics, note: testNote } }, null, 2), 'mesh-check');
  }
  function loadDebugSnapshot() {
    try {
      const { review, ...parsed } = JSON.parse(debugJsonDraft) as ReturnType<typeof captureLabSnapshot> & { review?: unknown };
      const report = review === undefined ? null : parseReview(review);
      if (review !== undefined && !report) throw Error('Invalid measurements');
      const next = parsed.state;
      if (parsed.version !== 1 || !next?.animState || !next.oralState) throw new Error('Invalid snapshot');
      const view = parseStudioView(parsed.view);
      if (parsed.view !== undefined && !view) throw Error('Invalid camera');
      if (next.age !== undefined && (!Number.isFinite(next.age) || next.age < 18 || next.age > 85)) throw Error('Invalid adult age');
      if (next.dressState !== undefined && !['clothed', 'basewear', 'uncensored'].includes(next.dressState)) throw Error('Invalid wear mode');
      if (next.dressState === 'uncensored' && (next.age === undefined || !isAdultHooksAllowed(next.age))) {
        debugStatus = 'Enable the required adult edition before loading this snapshot.';
        return;
      }
      if (next.cameraMode) focusCamera(next.cameraMode);
      if (view) void stage?.restoreView(view);
      poseId = next.poseId ?? poseId;
      furnitureId = next.furnitureId ?? furnitureId;
      expressionOverride = next.expressionOverride ?? expressionOverride;
      playback = next.playback ?? playback;
      oralState = next.oralState;
      animState = next.animState;
      visualSpec = next.visualSpec ?? visualSpec;
      bodyFrame = next.bodyFrame ?? bodyFrame;
      pronouns = next.pronouns ?? pronouns;
      age = next.age ?? age;
      dressState = next.dressState ?? dressState;
      makeupConfig = next.makeupConfig ?? makeupConfig;
      if (next.customAnatomy) {
        const visual = diagnosticFields();
        const retained = Object.fromEntries(Object.entries(customAnatomy).filter(([id]) => !Object.hasOwn(visual, id)));
        customAnatomy = { ...retained, ...next.customAnatomy };
      }
      if (next.seqTrack && Array.isArray(next.seqTrack.keyframes)) {
        assignSequence(readSceneTrack(next.seqTrack));
      }
      orificeInputs = next.orificeInputs ?? {};
      touchedOrificeIds.clear();
      for (const id of Object.keys(orificeInputs)) touchedOrificeIds.add(id);
      orificeSignature = '';
      labRig?.resetAllOrifices?.();
      lastAppliedRig = null;
      if (labRig) refreshOrificeTelemetry(labRig);
      if (report) {
        lastCheck = { metrics: report.metrics, snapshot: parsed };
        testNote = report.note;
      }
      debugStatus =
        parsed.artStyle && parsed.artStyle !== art.id
          ? 'Snapshot loaded. For matching lighting, select ' + parsed.artStyle + ' in Character.'
          : 'Snapshot loaded. Camera and character settings restored.';
    } catch {
      debugStatus = 'Could not load this JSON. Use a valid version 1 Animation Lab snapshot.';
    }
  }

  function updateProp(patch: Partial<NonNullable<OralAnimationInput['prop']>>) {
    const nextProp = { ...(oralState.prop ?? {}), ...patch };
    const isActive = nextProp.kind && nextProp.kind !== 'none';
    oralState = {
      ...oralState,
      mode: isActive && oralState.mode === 'auto' ? 'rest' : oralState.mode,
      action: isActive && (oralState.action === 'auto' || !oralState.action) ? 'insert-cylinder' : oralState.action,
      strawDiameterMm: 0,
      popsicleMode: 'none',
      prop: nextProp,
    };
  }

  function updateBodyPart(key: keyof BodyPartRotationOffsets, val: number) {
    animState = {
      ...animState,
      bodyParts: { ...(animState.bodyParts ?? {}), [key]: val },
    };
  }

  function resetAll() {
    stopPair();
    interiorScopeActive = false;
    inspectionSettings = {
      cutaway: false,
      cutawayAngleDeg: 180,
      cutawayConstant: 0,
      xray: false,
      xrayOpacity: 0.25,
      measurementOverlay: false,
    };
    oralState = {
      mode: 'auto',
      action: 'auto',
      actionSpeed: 1,
      actionIntensity: 0.85,
      jawOpen: -1,
      lipOpen: -1,
      lipPurse: 0,
      lipRoll: 0,
      cheekPuff: 0,
      throatExpansion: -1,
      tongueOut: -1,
      tongueLift: 0,
      tongueLateral: 0,
      tongueGroove: 0,
      strawDiameterMm: 0,
      popsicleMode: 'none',
      prop: {
        kind: 'none',
        diameterMm: 14,
        aspectRatio: 1,
        lengthMm: 110,
        insertionDepthMm: 16,
        pitchDeg: 0,
        yawDeg: 0,
        animateMotion: false,
        handHeld: true,
      },
    };
    animState = {
      bodyLoop: 'idle',
      leftHandPose: 'relaxed',
      rightHandPose: 'relaxed',
      leftFingerCurl: 0,
      leftFingerSpread: 0,
      rightFingerCurl: 0,
      rightFingerSpread: 0,
      bodyParts: {},
      breathing: { rateBpm: 14, depth: 1, exertionPct: 15, sighTrigger: 0 },
      eyes: { gazeMode: 'auto', gazeYaw: 0, gazePitch: 0, convergence: 0, blinkL: -1, blinkR: -1, wideEyes: 0, eyeSquint: 0, pupilDilation: -1 },
      face: { smile: 0, frown: 0, pout: 0, browsUp: 0, browsFurrow: 0, nostrilFlare: 0, cheekPuff: 0, neckStrain: 0 },
      physiology: { heartRateBpm: -1, flushOverride: -1 },
      activeModAnimationId: null,
    };
    furnitureId = 'floor';
    expressionOverride = 'calm';
    playback = { paused: false, speed: 1 };
    resetAllOrifices();
  }

  function addCurrentKeyframe() {
    if (!validDuration(seqStepDuration) || seqTrack.keyframes.length >= maxSteps) return;
    const step: SceneKeyframe = {
      poseId,
      id: `kf-${Date.now().toString(36)}`,
      label: `${poseId} · ${animState.bodyLoop ?? 'idle'} · ${oralState.action ?? oralState.mode ?? 'auto'}`,
      durationSec: seqStepDuration,
      expression: expressionOverride,
      furnitureId,
      animation: structuredClone($state.snapshot(animState)),
      makeup: structuredClone($state.snapshot(makeupConfig)),
    };
    step.animation!.oral = structuredClone($state.snapshot(oralState));
    editSequence('Add pose', [...$state.snapshot(seqTrack.keyframes), step]);
  }
  function stopSequence(keep = false) {
    seqPlaying = false;
    timelinePlayer.stop();
    seqTime = seqActiveIndex = 0;
    if (studio.track.preview === 'sequence') studio.track.finish(keep);
    if (seqPreview && labRig) {
      labRig.applyPose(pose);
      alignRigToFurniture(labRig, furnitureId);
      labRig.setExpression?.(expressionOverride);
      labRig.setMakeup?.(makeupConfig);
      labRig.setAnimationState?.({ ...animState, oral: oralState });
    }
    seqPreview = false;
  }
  function assignSequence(next: SceneAnimationTrack) {
    stopSequence();
    seqTrack = next;
    timelinePlayer.setTrack(next);
  }
  function editSequence(label: string, keyframes: SceneKeyframe[], loop = seqTrack.loop) {
    const before = $state.snapshot(seqTrack);
    studio.run((d) => d.editState(label, before, { ...before, keyframes, loop }, assignSequence));
  }
  function modifyStep(i: number, action: 'remove' | 'earlier' | 'later' | number) {
    const keys = $state.snapshot(seqTrack.keyframes);
    if (typeof action === 'number') {
      if (!validDuration(action)) return;
      keys[i]!.durationSec = action;
    } else {
      const step = keys.splice(i, 1)[0]!;
      if (action !== 'remove') keys.splice(i + (action === 'earlier' ? -1 : 1), 0, step);
    }
    editSequence(typeof action === 'number' ? 'Time pose' : action === 'remove' ? 'Remove pose' : 'Move pose', keys);
  }
  function syncSequence() {
    const st = timelinePlayer.getState();
    seqPreview = true;
    seqActiveIndex = st.activeIndex;
    seqTime = timelinePlayer.time();
    seqPlaying = st.playing;
    if (syncLooks && studio.track.available && studio.track.points.length > 1 && seqTotal) {
      studio.track.follow(seqTime / seqTotal);
      if (studio.track.preview !== 'sequence') stopSequence();
    }
  }
  function seekSequence(t: number) {
    if (!labRig) return;
    timelinePlayer.pause();
    timelinePlayer.seek(t, labRig);
    syncSequence();
  }
  function toggleSeqPlay() {
    if (seqPlaying) timelinePlayer.pause();
    else {
      seqStamp = performance.now();
      timelinePlayer.resume();
    }
    seqPlaying = timelinePlayer.getState().playing;
  }
  function exportSequence(combined = false) {
    try {
      seqJsonDraft = writeSequence($state.snapshot(seqTrack), studio.registry, combined ? studio.track.line : undefined, syncLooks);
      seqNote = 'Copy the JSON below to save it. Check labels and speech before sharing.';
    } catch (e) {
      seqNote = String(e);
    }
  }
  function loadSequence() {
    try {
      const incoming = readSequence(seqJsonDraft, studio.registry);
      const sequence = $state.snapshot(seqTrack);
      const before = { sequence, line: studio.track.line, follow: syncLooks };
      if (incoming.line) {
        studio.run((d) =>
          d.editState('Load sequence and looks', before, incoming, (state) => {
            assignSequence(state.sequence);
            studio.track.install(state.line);
            syncLooks = state.follow;
          }),
        );
      } else studio.run((d) => d.editState('Load sequence', sequence, incoming.sequence, assignSequence));
      seqNote = studio.error || 'Loaded ' + incoming.sequence.keyframes.length + ' steps.';
    } catch (e) {
      seqNote = e instanceof SyntaxError ? 'Could not read this JSON.' : String(e);
    }
  }

  function refreshOrificeTelemetry(rig: Rig3DInstance) {
    const definitions = rig.getOrifices?.() ?? [];
    const ids = definitions.filter((def) => rig.getInspectionPort?.(def.id)).map((def) => def.id);
    if (ids.join('|') !== inspectionIds.join('|')) inspectionIds = ids;
    outletAvailable = !!(adultAddon && rig.adultContactsAllowed && rig.getPorts?.().some(p => p.adultOnly && p.spec.digestiveOutlet && p.spec.canal.closedEnd && p.status === 'ready'));
    if(!outletAvailable || !digestiveRoute || !interiorScopeActive || selectedOrificeId !== 'mouth') extendRoute=false;
    const depth = rig.getInspectionPort?.(cameraRoute)?.canalLengthMm();
    inspectionDepth = depth ? Math.max(0, Math.floor(depth - 1.5)) : 120;
    if ((cameraMode.startsWith('port-') || interiorScopeActive) && !ids.includes(selectedOrificeId)) focusCamera('full');
    const signature = definitions.map((definition) => definition.id).join('|');
    if (signature !== orificeSignature) {
      orificeSignature = signature;
      orificeDefinitions = definitions;
      const nextInputs = { ...orificeInputs };
      for (const definition of definitions) {
        nextInputs[definition.id] ??= rig.getOrificeState?.(definition.id) ?? {
          enabled: true,
          openPct: 0,
          clenchPct: 0,
          wetness: 40,
          action: 'rest',
          actionSpeed: 1,
          actionIntensity: 0.75,
          phaseOffsetDeg: 0,
          prop: { kind: 'none', handHeld: 'none' },
        };
      }
      orificeInputs = nextInputs;
      if (!definitions.some((definition) => definition.id === selectedOrificeId)) selectedOrificeId = definitions[0]?.id ?? '';
      for (const id of [...touchedOrificeIds]) if (!definitions.some((definition) => definition.id === id)) touchedOrificeIds.delete(id);
    }
    handReports = sceneActive ? rig.getPortFingers?.() ?? [] : [];
    orificeMetrics = rig.getOrificeMetrics?.() ?? {};
  }

  function updateOrifice(id: string, next: Partial<Rig3DOrificeInput>) {
    const previous = orificeInputs[id] ?? {};
    const merged: Rig3DOrificeInput = {
      ...previous,
      ...next,
      enabled: next.enabled ?? previous.enabled ?? true,
      prop: next.prop ? { ...(previous.prop ?? {}), ...next.prop } : previous.prop,
    };
    orificeInputs = { ...orificeInputs, [id]: merged };
    touchedOrificeIds.add(id);
    labRig?.setOrificeState?.(id, merged);
    if (labRig) orificeMetrics = labRig.getOrificeMetrics?.() ?? orificeMetrics;
  }

  function syncAllOrifices() {
    const activeDefs = orificeDefinitions.filter((definition) => (orificeInputs[definition.id]?.enabled ?? true) !== false);
    const definitions = activeDefs.length > 0 ? activeDefs : orificeDefinitions;
    const source = orificeInputs[selectedOrificeId] ?? orificeInputs[definitions[0]?.id] ?? {};
    definitions.forEach((definition, index) => {
      updateOrifice(definition.id, {
        ...source,
        enabled: true,
        phaseOffsetDeg: phaseOffsetChoreography ? Math.round((index * 360) / Math.max(1, definitions.length)) : source.phaseOffsetDeg,
        prop: source.prop ? { ...source.prop } : undefined,
      });
    });
  }

  function resetAllOrifices() {
    clearScene();
    touchedOrificeIds.clear();
    orificeInputs = {};
    orificeSignature = '';
    labRig?.resetAllOrifices?.();
    if (labRig) refreshOrificeTelemetry(labRig);
  }

  function applyOrificePreset(preset: OrificeChoreographyPresetId) {
    if (preset === 'rest-all') {
      resetAllOrifices();
      return;
    }
    const defs = orificeDefinitions;
    defs.forEach((definition, index) => {
      if (preset === 'breathe-all') {
        updateOrifice(definition.id, {
          enabled: true,
          openPct: 20,
          clenchPct: 10,
          action: 'breathe',
          actionSpeed: 1,
          actionIntensity: 0.75,
          phaseOffsetDeg: 0,
          prop: { kind: 'none', insertionDepthMm: 0 },
        });
      } else if (preset === 'sync-stroke') {
        updateOrifice(definition.id, {
          enabled: true,
          openPct: 45,
          clenchPct: 20,
          wetness: 75,
          action: 'stroke-slow',
          actionSpeed: 1,
          actionIntensity: 0.85,
          phaseOffsetDeg: phaseOffsetChoreography ? Math.round((index * 360) / Math.max(1, defs.length)) : 0,
          prop: { kind: 'dilator', diameterMm: definition.id === 'mouth' ? 18 : 22, lengthMm: 130, insertionDepthMm: 38, animateMotion: true },
        });
      } else if (preset === 'phase-wave') {
        phaseOffsetChoreography = true;
        updateOrifice(definition.id, {
          enabled: true,
          openPct: 38,
          clenchPct: 30,
          wetness: 70,
          action: 'wave-ripple',
          actionSpeed: 1.15,
          actionIntensity: 0.85,
          phaseOffsetDeg: Math.round((index * 360) / Math.max(1, defs.length)),
        });
      }
    });
  }

  function handleOralStateChange(next: OralAnimationInput) {
    oralState = next;
    const specialized =
      next.action === 'lick' ||
      next.action === 'speaking' ||
      next.action === 'chew' ||
      next.action === 'swallow' ||
      next.action === 'yawn' ||
      next.action === 'kiss' ||
      next.action === 'sip' ||
      next.action === 'blow' ||
      next.mode === 'speaking' ||
      next.mode === 'yawn' ||
      next.mode === 'swallow';
    if (specialized && orificeInputs.mouth && orificeInputs.mouth.enabled !== false) {
      orificeInputs = { ...orificeInputs, mouth: { ...orificeInputs.mouth, enabled: false } };
      touchedOrificeIds.add('mouth');
      labRig?.setOrificeState?.('mouth', { enabled: false });
    }
  }

  const previewPoses: [PoseId, string][] = [
    ['squat-stand', 'Stand'],
    ['sit-couch-relax', 'Relaxed seat'],
    ['squat-deep', 'Deep squat'],
    ['pushup-low', 'Low push-up'],
  ];
  function previewPose(id: PoseId) {
    stopSequence();
    poseId = id;
    animState = { ...animState, bodyLoop: 'pose-static', activeModAnimationId: null };
  }
  function focusOrifice(definition: Rig3DOrificeDefinition) {
    selectedOrificeId = definition.id;
    if (definition.defaultCameraPreset && !interiorScopeActive) cameraMode = definition.defaultCameraPreset;
    if (definition.defaultPoseId) animState = { ...animState, bodyLoop: definition.defaultPoseId };
    initialYawDeg = 0;
  }

  function handleFrameStep(_dtSeconds: number, rig: Rig3DInstance) {
    labRig = rig;
    if (rig !== lastAppliedRig) {
      lastAppliedRig?.setSceneColliders?.('lab', []);
      colliderPreview.update(null, []);
      collidersShown = false;
      lastAppliedRig = rig;
      crossingReadout = '';
      objectProfiles = (rig.getObjectProfiles?.() ?? []).filter((p) => !p.id.startsWith('scene:')).map((p) => ({ id: p.id, label: p.label ?? p.id }));
      for (const shape of rig.getSceneShapes?.() ?? []) objectProfiles.push({ id: 'template:' + shape.id, label: shape.label ?? shape.id, shape });
      if (sceneData.ports.some((p) => p.objects?.some((o) => o.shape?.adultOnly)) && (dressState !== 'uncensored' || !isAdultHooksAllowed(age))) {
        clearScene();
        sceneText = '';
      }
      if (!objectProfiles.some((p) => p.id === objectKind)) objectKind = 'cylinder';
      rig.setSoftTissueSettings?.(softTissue);
      rig.fluidSystem?.setQualityMode(fluidMode);
      for (const id of touchedOrificeIds) {
        const input = orificeInputs[id];
        if (input) rig.setOrificeState?.(id, input);
      }
      if (sceneActive) useScene(rig);
    }
    updateLabColliders(rig);
    const now = performance.now();
    if (now - lastOrificeRefreshMs > 150) {
      lastOrificeRefreshMs = now;
      refreshOrificeTelemetry(rig);
      refreshFluidTelemetry(rig);
    }
    if (seqPlaying) {
      // The physics tick is capped to keep the solver stable. Pose and look
      // time share a real clock even on slow, software-rendered frames.
      timelinePlayer.step((now - seqStamp) / 1000, rig);
      seqStamp = now;
      syncSequence();
    } else if (seqPreview) timelinePlayer.seek(seqTime, rig);
  }

  const trackingShots: { id: Rig3DCameraPreset; label: string }[] = [
    { id: 'port-front', label: 'Track front' },
    { id: 'port-oblique', label: 'Track angle' },
    { id: 'port-macro', label: 'Macro' },
  ];
  const allCameraButtons: { id: Rig3DCameraPreset; label: string; extendedOnly?: boolean }[] = [
    { id: 'full', label: 'Full' },
    { id: 'upper', label: 'Upper' },
    { id: 'lower', label: 'Lower' },
    { id: 'bust', label: 'Bust' },
    { id: 'hands', label: 'Hands' },
    { id: 'face', label: 'Face' },
    { id: 'mouth', label: 'Mouth' },
    { id: 'profile', label: 'Profile' },
    { id: 'perineal', label: 'Perineal', extendedOnly: true },
    { id: 'rear', label: 'Rear' },
  ];
  const cameraButtons = $derived(allCameraButtons.filter((cm) => !cm.extendedOnly || !!adultAddon || showDevTools));

  const handPoses: { id: HandPoseId; label: string }[] = [
    { id: 'relaxed', label: 'Relaxed' },
    { id: 'open', label: 'Open' },
    { id: 'fist', label: 'Fist' },
    { id: 'point', label: 'Point' },
    { id: 'pinch', label: 'Pinch' },
    { id: 'cylinder-grip', label: 'Cylinder Grip' },
    { id: 'popsicle-hold', label: 'Popsicle Hold' },
    { id: 'cup-hold', label: 'Cup Hold' },
    { id: 'wave', label: 'Wave' },
    { id: 'peace', label: 'Peace' },
  ];

  const propKinds = [
    { id: 'none', label: 'None' },
    { id: 'cylinder', label: 'Cylinder' },
    { id: 'oval', label: 'Oval' },
    { id: 'straw', label: 'Straw' },
    { id: 'popsicle', label: 'Popsicle' },
    { id: 'lollipop', label: 'Lollipop' },
    { id: 'spoon', label: 'Spoon' },
    { id: 'cup', label: 'Cup' },
  ];

  const speciesPresets = [
    {
      label: 'Human',
      spec: { speciesModel: 'human' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const, legStance: 'plantigrade' as const },
    },
    {
      label: 'Kemonomimi',
      spec: { speciesModel: 'kemonomimi' as const, coatColor: 'match-skin' as const, tailStyle: 'auto' as const, legStance: 'plantigrade' as const },
    },
    {
      label: 'Anthro Wolf',
      spec: {
        speciesModel: 'anthro-canine' as const,
        coatColor: 'silver-wolf' as const,
        tailStyle: 'canine-bushy' as const,
        legStance: 'digitigrade' as const,
      },
    },
    {
      label: 'Anthro Cat',
      spec: {
        speciesModel: 'anthro-feline' as const,
        coatColor: 'golden-tabby' as const,
        tailStyle: 'feline-slender' as const,
        legStance: 'digitigrade' as const,
      },
    },
    {
      label: 'Anthro Horse',
      spec: {
        speciesModel: 'anthro-equine' as const,
        coatColor: 'chestnut-bay' as const,
        tailStyle: 'equine-flowing' as const,
        legStance: 'digitigrade' as const,
      },
    },
    {
      label: 'Anthro Dragon',
      spec: {
        speciesModel: 'anthro-draconic' as const,
        coatColor: 'emerald-scale' as const,
        tailStyle: 'draconic-ridged' as const,
        legStance: 'digitigrade' as const,
      },
    },
    {
      label: 'Anthro Bunny',
      spec: {
        speciesModel: 'anthro-lagomorph' as const,
        coatColor: 'snow-white' as const,
        tailStyle: 'lagomorph-fluffy' as const,
        legStance: 'digitigrade' as const,
      },
    },
    {
      label: 'Synthetic Android',
      spec: {
        speciesModel: 'synthetic-android' as const,
        coatColor: 'match-skin' as const,
        tailStyle: 'none' as const,
        legStance: 'plantigrade' as const,
      },
    },
  ];

  const charPresets = [
    {
      label: 'Balanced Default',
      frame: 'neutral' as const,
      pronouns: 'they/them',
      spec: {
        chestStyle: 'balanced',
        heightPct: '100',
        buildPct: '100',
        chestPct: '100',
        shoulderPct: '100',
        waistPct: '100',
        hipPct: '100',
        legLenPct: '100',
        armPct: '100',
        thighPct: '100',
        headPct: '100',
        faceArchetype: 'modern-anime' as const,
        faceShape: 'oval' as const,
        eyeShape: 'almond' as const,
        eyeSizePct: '100',
        jawWidthPct: '100',
        chinLengthPct: '100',
        browShape: 'soft-arch' as const,
        noseStyle: 'delicate' as const,
        lipFullness: 'medium' as const,
        bodyFatPct: '24',
        muscleTonePct: '42',
        facialHair: 'none',
      },
    },
    {
      label: 'Intersex Varied',
      frame: 'neutral' as const,
      pronouns: 'they/them',
      spec: {
        chestStyle: 'balanced',
        heightPct: '102',
        buildPct: '103',
        chestPct: '100',
        shoulderPct: '106',
        waistPct: '96',
        hipPct: '108',
        legLenPct: '103',
        armPct: '102',
        thighPct: '105',
        headPct: '99',
        faceArchetype: 'manhwa' as const,
        faceShape: 'diamond' as const,
        eyeShape: 'upturned' as const,
        eyeSizePct: '102',
        jawWidthPct: '98',
        chinLengthPct: '102',
        browShape: 'angled' as const,
        noseStyle: 'straight' as const,
        lipFullness: 'medium' as const,
        bodyFatPct: '23',
        muscleTonePct: '50',
        facialHair: 'none',
      },
    },
    {
      label: 'Femme Curvy',
      frame: 'feminine' as const,
      pronouns: 'she/her',
      spec: {
        chestStyle: 'developed',
        heightPct: '96',
        buildPct: '108',
        chestPct: '126',
        shoulderPct: '90',
        waistPct: '82',
        hipPct: '126',
        legLenPct: '102',
        armPct: '94',
        thighPct: '118',
        headPct: '98',
        faceArchetype: 'classic-90s' as const,
        faceShape: 'heart' as const,
        eyeShape: 'wide' as const,
        eyeSizePct: '112',
        jawWidthPct: '88',
        chinLengthPct: '94',
        browShape: 'high-arch' as const,
        noseStyle: 'button' as const,
        lipFullness: 'full' as const,
        bodyFatPct: '30',
        muscleTonePct: '32',
        facialHair: 'none',
      },
    },
    {
      label: 'Masc Athletic',
      frame: 'masculine' as const,
      pronouns: 'he/him',
      spec: {
        chestStyle: 'flat',
        heightPct: '109',
        buildPct: '112',
        chestPct: '106',
        shoulderPct: '122',
        waistPct: '88',
        hipPct: '92',
        legLenPct: '105',
        armPct: '118',
        thighPct: '110',
        headPct: '96',
        faceArchetype: 'sharp-cool' as const,
        faceShape: 'square' as const,
        eyeShape: 'narrow' as const,
        eyeSizePct: '90',
        jawWidthPct: '114',
        chinLengthPct: '106',
        browShape: 'thick' as const,
        noseStyle: 'aquiline' as const,
        lipFullness: 'thin' as const,
        bodyFatPct: '15',
        muscleTonePct: '82',
        facialHair: 'stubble',
      },
    },
    {
      label: 'Petite',
      frame: 'feminine' as const,
      pronouns: 'she/her',
      spec: {
        chestStyle: 'balanced',
        heightPct: '86',
        buildPct: '84',
        chestPct: '90',
        shoulderPct: '88',
        waistPct: '86',
        hipPct: '94',
        legLenPct: '94',
        armPct: '88',
        thighPct: '90',
        headPct: '106',
        faceArchetype: 'soft-moe' as const,
        faceShape: 'round' as const,
        eyeShape: 'wide' as const,
        eyeSizePct: '116',
        jawWidthPct: '86',
        chinLengthPct: '88',
        browShape: 'soft-arch' as const,
        noseStyle: 'button' as const,
        lipFullness: 'heart' as const,
        bodyFatPct: '19',
        muscleTonePct: '34',
        facialHair: 'none',
      },
    },
    {
      label: 'Tall Plus',
      frame: 'neutral' as const,
      pronouns: 'they/them',
      spec: {
        chestStyle: 'developed',
        heightPct: '114',
        buildPct: '126',
        chestPct: '120',
        shoulderPct: '114',
        waistPct: '118',
        hipPct: '124',
        legLenPct: '106',
        armPct: '118',
        thighPct: '122',
        headPct: '95',
        faceArchetype: 'modern-anime' as const,
        faceShape: 'long' as const,
        eyeShape: 'downturned' as const,
        eyeSizePct: '96',
        jawWidthPct: '110',
        chinLengthPct: '108',
        browShape: 'straight' as const,
        noseStyle: 'broad' as const,
        lipFullness: 'full' as const,
        bodyFatPct: '46',
        muscleTonePct: '38',
        facialHair: 'none',
      },
    },
  ];

  const poseEntries = Object.entries(BUILTIN_POSES) as [PoseId, (typeof BUILTIN_POSES)[PoseId]][];
  const styleChoices = artStylePresets();
  const bodyPartSliders: readonly [keyof BodyPartRotationOffsets, string, number, number][] = [
    ['hipsPitch', 'Hips tilt', -35, 35],
    ['hipsYaw', 'Hips turn', -45, 45],
    ['spinePitch', 'Spine bend', -25, 38],
    ['spineYaw', 'Spine twist', -35, 35],
    ['chestPitch', 'Chest tilt', -20, 28],
    ['neckPitch', 'Neck pitch', -32, 36],
    ['headPitch', 'Head nod', -32, 35],
    ['headYaw', 'Head turn', -48, 48],
    ['headRoll', 'Head tilt', -30, 30],
    ['lShoulderLift', 'L shoulder lift', -20, 28],
    ['rShoulderLift', 'R shoulder lift', -20, 28],
    ['lArmPitch', 'L arm forward', -120, 60],
    ['lArmSpread', 'L arm out', -30, 110],
    ['lElbowBend', 'L elbow bend', 0, 135],
    ['rArmPitch', 'R arm forward', -120, 60],
    ['rArmSpread', 'R arm out', -30, 110],
    ['rElbowBend', 'R elbow bend', 0, 135],
    ['lWristPitch', 'L wrist tilt', -60, 60],
    ['rWristPitch', 'R wrist tilt', -60, 60],
    ['lHipPitch', 'L thigh raise', -35, 110],
    ['lKneeBend', 'L knee bend', 0, 135],
    ['rHipPitch', 'R thigh raise', -35, 110],
    ['rKneeBend', 'R knee bend', 0, 135],
    ['lAnklePitch', 'L ankle flex', -40, 45],
    ['rAnklePitch', 'R ankle flex', -40, 45],
    ['lToeCurl', 'L toe curl', -35, 50],
    ['rToeCurl', 'R toe curl', -35, 50],
  ];

  const studio = createStudio(
    () => ({ look: visualSpec, fields: customAnatomy, traits: { bodyFrame } }),
    () => palette,
    () => adultExtensions,
    (next, ids) => {
      if (ids.some((k) => k.startsWith('lifesim.look.'))) visualSpec = next.look as typeof visualSpec;
      if (ids.some((k) => k.includes(':'))) customAnatomy = next.fields;
      if (ids.includes('lifesim.trait.bodyFrame')) bodyFrame = next.traits.bodyFrame as typeof bodyFrame;
    },
    false,
    () => pair?.doc,
  );
  function suspendSequence() {
    if (document.hidden) pair?.interrupt();
    if (document.hidden && seqPlaying) {
      timelinePlayer.pause();
      seqPlaying = false;
    }
  }
  onDestroy(studio.onManual(() => stopSequence()));
  onDestroy(onOuterwearChange(() => modHookVersion++));
  onDestroy(onAnatomyChange(() => modHookVersion++));
</script>

{#snippet poseStrip()}
  <div class="btn-strip" role="group" aria-label="Pose previews">
    {#each previewPoses as [id, title]}
      <button type="button" class="pill-btn" aria-pressed={poseId === id && animState.bodyLoop === 'pose-static'} onclick={() => previewPose(id)}>
        {title}
      </button>
    {/each}
  </div>
{/snippet}

<svelte:document onvisibilitychange={suspendSequence} />
<svelte:window
  onblur={() => pair?.interrupt()}
  onkeydown={(e) => {
    if (e.key === 'Escape' && pair && !e.defaultPrevented) {
      e.preventDefault();
      stopPair();
      return;
    }
    if (e.key === 'Escape' && (seqPreview || seqPlaying)) {
      e.preventDefault();
      stopSequence();
    }
  }}
/>
<main class="animation-lab">
  <header class="lab-header">
    <div class="title-block">
      <a
        href="./"
        onclick={(event) => {
          event.preventDefault();
          window.location.hash = '';
        }}
      >
        ← Back to LifeSim
      </a>
      <div class="title-row">
        <h1>Animation Lab</h1>
      </div>
    </div>
    <div class="header-actions transport" role="group" aria-label="Animation playback">
      <button
        type="button"
        class="pill-btn transport-play"
        aria-pressed={!transport.paused}
        onclick={() => {
          if (pair) pair.paused = !pair.paused;
          else playback = { ...playback, paused: !transport.paused };
        }}
      >
        {transport.paused ? 'Play' : 'Pause'}
      </button>
      <label class="speed-control">
        <span>Speed</span>
        <select
          aria-label="Playback speed"
          value={String(transport.speed ?? 1)}
          onchange={(e) => {
            const speed = Number(e.currentTarget.value);
            if (pair) pair.speed = speed;
            else playback = { ...playback, speed };
          }}
        >
          <option value="0.25">0.25×</option>
          <option value="0.5">0.5×</option>
          <option value="1">1×</option>
          <option value="1.5">1.5×</option>
          <option value="2">2×</option>
        </select>
      </label>
      {#if pair}
        <button
          type="button"
          class="pill-btn"
          onclick={() => pair?.release(true)}
          disabled={!pair.canRelease}
          title="Release both actors"
        >
          Release
        </button>
      {:else}
        <button type="button" class="pill-btn" onclick={resetAll}>Reset pose</button>
        <button type="button" class="pill-btn" onclick={cleanAllFluids}>Clean fluids</button>
        <button
          type="button"
          class="pill-btn"
          onclick={() => {
            resetAll();
            cleanAllFluids();
          }}
        >
          Reset all
        </button>
      {/if}
      <button
        type="button"
        class="pill-btn"
        aria-pressed={showDevTools}
        title="Show mesh diagnostics and debug telemetry"
        onclick={() => {
          showDevTools = !showDevTools;
          if (!showDevTools && (activeTab === 'debug' || (activeTab === 'orifices' && !adultAddon && orificeDefinitions.length <= 1))) {
            selectTab('character');
          }
        }}
      >
        Dev tools
      </button>
    </div>
  </header>

  <StudioWorkspace page={activeTab} editing={activeTab === 'character'} openEditor={() => selectTab('character')}>
    {#snippet viewport()}
      <section
        class="preview"
        class:pairing={!!pair}
        class:stage-tall={stageSize === 'tall'}
        class:stage-compact={stageSize === 'compact'}
        aria-label="Animation preview"
      >
        <div class="preview-heading">
          {#if pair}<div><span class="eyebrow">Pair preview</span><strong>{pair.gap}</strong></div>{:else}
            <div>
              <span class="eyebrow">Live viewport</span>
              <strong>{activeBodyLabel} · {activeActionLabel}</strong>
            </div>
            {#if showDevTools}
              <div class="review-actions">
                <span class="detail-summary" class:warning={!!liveReview?.issues.length}>
                  {#if liveReview}{liveReview.level}{liveReview.far ? ' · far' : ''} · {liveReview.folded}
                    {liveReview.folded === 1 ? 'fold' : 'folds'}{:else}{hasMesh ? 'Waiting for mesh' : 'No skin view'}{/if}
                </span>
                <button type="button" class="pill-btn" onclick={checkMesh}>Check mesh</button>
              </div>
            {/if}
          {/if}
          <div class="preview-heading-actions">
            <button type="button" class="pill-btn stage-size-btn" onclick={cycleStageSize} title="Toggle 3D preview height on mobile">
              {stageSize === 'tall' ? 'Compact 3D' : stageSize === 'compact' ? 'Normal 3D' : 'Expand 3D'}
            </button>
            <span class="live-state" class:paused={transport.paused}>{transport.paused ? 'Paused' : 'Live'}</span>
          </div>
        </div>
        {#if !pair}
          <div class="btn-strip camera-strip" role="group" aria-label="Lab camera preset">
            {#each cameraButtons as cam (cam.id)}
              <button type="button" class="pill-btn" aria-pressed={cameraMode === cam.id} onclick={() => focusCamera(cam.id)}>
                {cam.label}
              </button>
            {/each}
          </div>
        {/if}
        <div style="position:relative;flex:1;min-height:0;display:flex;flex-direction:column;">
          <StudioStage3D
            bind:this={stage}
            reviewMode="lab"
            onSkinPoint={marking && activeTab==='character' && markTool ? (p)=>markTool?.place(p) : undefined}
            onMatchCamera={focusCamera}
            {palette}
            {pose}
            {cameraMode}
            inspectionPortId={selectedOrificeId}
            inspection={inspectionSettings}
            interiorCamera={interiorCameraState}
            {oralState}
            animationState={stageAnimation}
            {makeupConfig}
            {playback}
            {debugOverlay}
            {furnitureId}
            {expressionOverride}
            {touchToolMode}
            {fluidTool}
            {fluidBrushRadiusMm}
            {fluidTypeId}
            onToggleTouchMode={(active) => (touchToolMode = active)}
            onFluidToolChange={(tool) => (fluidTool = tool)}
            onFluidSurfaceInteract={handleFluidSurfaceInteract}
            onToggleInspection={(key) => (inspectionSettings = { ...inspectionSettings, [key]: !inspectionSettings[key] })}
            onTelemetry={(t) => (telemetry = t)}
            onAnatomyStats={(stats, detail, quality) => {
              anatomyStats = stats;
              detailState = detail;
              meshQuality = quality;
            }}
            onFrameStep={handleFrameStep}
            {initialYawDeg}
            initialZoom={cameraMode === 'mouth' ? 1.05 : 1}
          />
          <ModHudOverlay surface="studio" actorId={palette.actorId} {age} />
        </div>
        {#if !pair && showDevTools}<details class="inspection-tools">
            <summary>Overlays &amp; inspection</summary>
            <div class="btn-strip" role="group" aria-label="Anatomy debug overlays">
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!debugOverlay.showBones}
                onclick={() => (debugOverlay = { ...debugOverlay, showBones: !debugOverlay.showBones })}
              >
                Bones (41)
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!debugOverlay.showMuscles}
                onclick={() => (debugOverlay = { ...debugOverlay, showMuscles: !debugOverlay.showMuscles })}
              >
                Muscles
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!debugOverlay.wireframe}
                onclick={() => (debugOverlay = { ...debugOverlay, wireframe: !debugOverlay.wireframe })}
              >
                Wireframe
              </button>
              <button type="button" class="pill-btn" onclick={() => selectTab('debug')}>Open live telemetry</button>
            </div>
            {#if anatomyStats}
              <div class="detail-readout" aria-label="Anatomy Detail performance" data-testid="anatomy-detail-readout">
                <span>Level <strong data-stat="level">{detailState?.level ?? '—'}</strong></span>
                <span>Far LOD <strong data-stat="far">{detailState?.far ? 'on' : 'off'}</strong></span>
                <span>Focus <strong data-stat="focus">{detailState?.focusedRegion ?? 'none'}</strong></span>
                <span>Skin rebuilds <strong data-stat="rebuilds">{detailState?.rebuilds ?? 0}</strong></span>
                <span>Extra triangles <strong data-stat="triangles">{anatomyStats.anatomyTriangles.toLocaleString()}</strong></span>
                <span>Draw calls <strong data-stat="draw-calls">{anatomyStats.drawCalls}</strong></span>
                <span>Morph targets <strong data-stat="morph-targets">{anatomyStats.morphTargets}</strong></span>
                <span>Morph memory <strong data-stat="morph-mb">{(anatomyStats.morphBytes / 1048576).toFixed(2)} MB</strong></span>
              </div>
            {/if}
            {#if meshQuality}
              <button type="button" class="pill-btn" onclick={scanPose}>Scan posed skin for crossings</button>
              <p aria-live="polite">{crossingReadout} The scan includes layered internal faces and skips coplanar contact.</p>
              <div
                class="detail-readout"
                aria-label="Skin mesh quality"
                data-testid="mesh-quality-readout"
                data-regions={JSON.stringify(meshQuality.regions ?? {})}
              >
                <span>Folded triangles <strong data-stat="folded">{meshQuality.folded}</strong></span>
                <span>Slivers <strong data-stat="slivers">{meshQuality.slivers}</strong></span>
                <span>Short edges <strong data-stat="short-edges">{meshQuality.shortEdges}</strong></span>
                <span>Creases over 40° <strong data-stat="creases">{meshQuality.creases}</strong></span>
                <span>Sharpest edge <strong data-stat="max-dihedral">{meshQuality.maxDihedralDeg}°</strong></span>
                <span>Most folded region <strong data-stat="worst-region">{worstQualityRegion(meshQuality)}</strong></span>
                <span>Lowest audited centre <strong data-stat="lowest-bulge">{lowestBulgeRegion(meshQuality)}</strong></span>
              </div>
            {/if}
          </details>{/if}
      </section>
    {/snippet}
    <section class="controls" aria-label="Animation controls">
      <div class="tabs-bar" role="tablist" aria-label="Animation control sections">
        {#each visibleGroups as grp (grp.id)}
          {@const selected = activeGroup.id === grp.id}
          <button
            type="button"
            id={'lab-group-' + grp.id}
            role="tab"
            aria-label={grp.label}
            aria-controls="lab-panel"
            aria-selected={selected}
            tabindex={selected ? 0 : -1}
            onkeydown={navigateTabs}
            onclick={() => selectTab(selected ? activeTab : grp.tabs[0]![0])}
          >
            {grp.label}
          </button>
        {/each}
      </div>
      {#if activeGroup.tabs.length > 1}
        <div class="subtabs-bar" role="tablist" aria-label={activeGroup.label + ' views'}>
          {#each activeGroup.tabs as [id, label, full] (id)}
            <button
              type="button"
              id={'lab-tab-' + id}
              role="tab"
              aria-label={full ?? label}
              title={full ?? label}
              aria-controls="lab-panel"
              aria-selected={activeTab === id}
              tabindex={activeTab === id ? 0 : -1}
              onkeydown={navigateTabs}
              onclick={() => selectTab(id)}
            >
              {full ?? label}
            </button>
          {/each}
        </div>
      {/if}
      <div class="tab-panel" data-studio-scroll role="tabpanel" id="lab-panel" aria-labelledby={activeGroup.tabs.length > 1 ? 'lab-tab-' + activeTab : 'lab-group-' + activeGroup.id} bind:this={tabPanel}>
        {#if activeTab === 'pair'}
          {#if pair}
            <div class="panel-box" data-testid="pair-inspection-controls">
              <strong>Pair cutaway &amp; X-Ray</strong>
              <div class="btn-strip" role="group" aria-label="Pair inspection modes">
                <button
                  type="button"
                  class="pill-btn"
                  aria-pressed={!!inspectionSettings.cutaway}
                  onclick={() => (inspectionSettings = { ...inspectionSettings, cutaway: !inspectionSettings.cutaway })}
                >
                  Sagittal cutaway
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  aria-pressed={!!inspectionSettings.xray}
                  onclick={() => (inspectionSettings = { ...inspectionSettings, xray: !inspectionSettings.xray })}
                >
                  X-Ray
                </button>
                {#if inspectionSettings.cutaway}
                  <button
                    type="button"
                    class="pill-btn"
                    onclick={() => {
                      const next = (((inspectionSettings.cutawayAngleDeg ?? 0) + 180 + 180) % 360) - 180;
                      inspectionSettings = { ...inspectionSettings, cutawayAngleDeg: next };
                    }}
                  >
                    Flip cutaway side
                  </button>
                {/if}
              </div>
              {#if inspectionSettings.xray}
                <label>
                  <span>Skin opacity · {Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}%</span>
                  <input
                    type="range"
                    aria-label="Pair skin opacity"
                    min="5"
                    max="70"
                    step="1"
                    value={Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}
                    oninput={(e) =>
                      (inspectionSettings = {
                        ...inspectionSettings,
                        xrayOpacity: e.currentTarget.valueAsNumber / 100,
                      })}
                  />
                </label>
              {/if}
            </div>
            <PairPanel
              session={pair}
              stop={stopPair}
              preferredActionId={pairPreferredActionId}
              modClips={[...addonBodyEntries, ...addonOralEntries]
                .filter((e) => e.modAnimationId)
                .map((e) => ({ id: e.modAnimationId!, label: e.label }))}
            />
          {:else}
            <div class="panel-stack">
              {#if pairTestPresets.length > 0}
                <div class="panel-box" data-testid="quick-pair-presets">
                  <h3>Quick-launch pair scenarios · 18+</h3>
                  <p>
                    Stage two configured adult figures in 1 click. Each scenario starts with contact off — click <strong>
                      Enable both &amp; Align
                    </strong>
                    inside the preview to test live contact, bending, and X-Ray.
                  </p>
                  <div class="btn-strip" role="group" aria-label="Quick-launch pair scenarios">
                    {#each pairTestPresets as preset (preset.id)}
                      <button type="button" class="pill-btn" title={preset.description ?? preset.label} onclick={() => launchPairPreset(preset)}>
                        {preset.label}
                      </button>
                    {/each}
                  </div>
                </div>
              {/if}
              <h3>Stage two characters</h3>
              <p>
                Preview your Lab character alongside a second adult. Both wear a T-shirt and jeans. The solo character and camera return when you
                leave.
              </p>
              <label>
                Partner
                <select aria-label="Partner" bind:value={partner}>
                  <option>Rowan</option><option>Alex</option><option value="Match">Match A</option>
                </select>
              </label>
              <button type="button" class="pill-btn" onclick={() => startPair()} disabled={!Number.isFinite(age) || age < 18}>Start preview</button>
              {#if !Number.isFinite(age) || age < 18}<p>Choose an adult Lab character to start.</p>{/if}
              <p>
                Inspect clearance freely. Enable both actors for physical response. Stop or switch tabs to discard the placement, or copy its JSON
                first.
              </p>
              {#if adultAddon && canPairFigure(palette)}
                <h3>Figure pair · 18+</h3>
                <p>
                  Capture the current figure as A, edit B in Character, then return here. Both use cel shading. The capture stays in this Lab until
                  forgotten or access changes. Each session starts with contact off.
                </p>
                <div class="btn-strip">
                  <button type="button" class="pill-btn" onclick={() => (savedFigure = $state.snapshot(palette))}>
                    {savedFigure ? 'Replace A' : 'Capture A'}
                  </button>
                  {#if savedFigure}
                    <button type="button" class="pill-btn" onclick={() => startPair(true)}>Start figure pair</button>
                    <button type="button" class="pill-btn" onclick={() => (savedFigure = null)}>Forget A</button>
                  {/if}
                </div>
              {/if}
              {#if pairError}<p role="alert">{pairError}</p>{/if}
            </div>
          {/if}
        {:else if activeTab === 'library'}
          <label class="inline-check">
            <input type="checkbox" bind:checked={autoFrameOnPoseSelect} />
            <span>Frame camera on pose select</span>
          </label>
          <AnimationLibrary
            entries={animationCatalog}
            activeIds={activeAnimationIds}
            onSelect={selectAnimation}
            onHover={(entry) => (previewId = entry?.id ?? null)}
            bind:motionRhythm={motionRhythmUi}
            bind:motionIntensity={motionIntensityUi}
            bind:motionPhaseDeg={motionPhaseDegUi}
          />
        {:else if activeTab === 'body'}
          <div class="panel-stack">
            {@render poseStrip()}
            <h3>Body Activity Loops</h3>
            <div class="btn-strip" role="group" aria-label="Body loop">
              {#each BODY_ANIMATION_CATALOG as entry (entry.id)}
                <button type="button" class="pill-btn" aria-pressed={activeAnimationIds.includes(entry.id)} onclick={() => selectAnimation(entry)}>
                  {entry.label}
                </button>
              {/each}
            </div>
            {#if addonBodyEntries.length > 0}
              <h3>Add-on Poses &amp; Loops</h3>
              <div class="btn-strip" role="group" aria-label="Add-on body loops">
                {#each addonBodyEntries as entry (entry.id)}
                  <button type="button" class="pill-btn" aria-pressed={activeAnimationIds.includes(entry.id)} onclick={() => selectAnimation(entry)}>
                    {entry.label}
                  </button>
                {/each}
              </div>
            {/if}

            <div class="two-col">
              <label>
                <span>Base static pose</span>
                <select
                  aria-label="Static pose preset"
                  value={poseId}
                  onchange={(e) => {
                    poseId = e.currentTarget.value as PoseId;
                    animState = { ...animState, bodyLoop: 'pose-static' };
                  }}
                >
                  {#each poseEntries as [id] (id)}
                    <option value={id}>
                      {id
                        .split('-')
                        .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
                        .join(' ')}
                    </option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Furniture / surface</span>
                <select
                  aria-label="Furniture scene align"
                  value={furnitureId}
                  onchange={(e) => {
                    const f = e.currentTarget.value as FurnitureId;
                    furnitureId = f;
                    animState = { ...animState, bodyLoop: FURNITURE_PRESETS[f].bodyLoop };
                  }}
                >
                  {#each Object.values(FURNITURE_PRESETS) as furn (furn.id)}
                    <option value={furn.id}>{furn.label}</option>
                  {/each}
                </select>
              </label>
            </div>

            <h3>Breathing &amp; Exertion</h3>
            <div class="two-col">
              <label>
                <span>Breath rate <output>{animState.breathing?.rateBpm ?? 14} /min</output></span>
                <input
                  type="range"
                  aria-label="Breath rate"
                  min="6"
                  max="40"
                  value={animState.breathing?.rateBpm ?? 14}
                  oninput={(e) => (animState = { ...animState, breathing: { ...animState.breathing, rateBpm: e.currentTarget.valueAsNumber } })}
                />
              </label>
              <label>
                <span>Breath depth <output>{Math.round((animState.breathing?.depth ?? 1) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label="Breath depth"
                  min="20"
                  max="200"
                  value={Math.round((animState.breathing?.depth ?? 1) * 100)}
                  oninput={(e) => (animState = { ...animState, breathing: { ...animState.breathing, depth: e.currentTarget.valueAsNumber / 100 } })}
                />
              </label>
              <label>
                <span>Exertion <output>{animState.breathing?.exertionPct ?? 15}%</output></span>
                <input
                  type="range"
                  aria-label="Exertion level"
                  min="0"
                  max="100"
                  value={animState.breathing?.exertionPct ?? 15}
                  oninput={(e) => (animState = { ...animState, breathing: { ...animState.breathing, exertionPct: e.currentTarget.valueAsNumber } })}
                />
              </label>
              <div class="align-end">
                <button
                  type="button"
                  class="pill-btn"
                  onclick={() =>
                    (animState = {
                      ...animState,
                      breathing: { ...animState.breathing, sighTrigger: (animState.breathing?.sighTrigger ?? 0) + 1 },
                    })}
                >
                  Trigger Deep Sigh
                </button>
              </div>
            </div>

            <details>
              <summary>Per-Body-Part Joint Offsets (Hips, Spine, Chest, Neck, Head, Limbs, Toes)</summary>
              <div class="two-col parts-grid">
                {#each bodyPartSliders as [key, label, min, max] (key)}
                  <label>
                    <span>{label} <output>{animState.bodyParts?.[key as keyof BodyPartRotationOffsets] ?? 0}°</output></span>
                    <input
                      type="range"
                      aria-label={label}
                      {min}
                      {max}
                      value={animState.bodyParts?.[key as keyof BodyPartRotationOffsets] ?? 0}
                      oninput={(e) => updateBodyPart(key as keyof BodyPartRotationOffsets, e.currentTarget.valueAsNumber)}
                    />
                  </label>
                {/each}
              </div>
              <button type="button" class="pill-btn" onclick={() => (animState = { ...animState, bodyParts: {} })}> Reset Joint Offsets </button>
            </details>

            <details class="soft-tissue-lab" data-testid="soft-tissue-lab">
              <summary>Soft tissue &amp; skin contacts</summary>
              <label class="inline-check">
                <input
                  type="checkbox"
                  aria-label="Secondary motion"
                  checked={softTissue.secondaryMotion}
                  onchange={(e) => setSoftTissue({ ...softTissue, secondaryMotion: e.currentTarget.checked })}
                />
                <span>Secondary motion (off when Display motion is reduced)</span>
              </label>
              <div class="two-col">
                {#each softRegions as region (region.id)}
                  <label>
                    <span>{region.label} jiggle <output>{softTissue.jigglePct[region.id]}%</output></span>
                    <input
                      type="range"
                      aria-label={`${region.label} jiggle`}
                      min="0"
                      max="150"
                      value={softTissue.jigglePct[region.id]}
                      oninput={(e) =>
                        setSoftTissue({ ...softTissue, jigglePct: { ...softTissue.jigglePct, [region.id]: e.currentTarget.valueAsNumber } })}
                    />
                  </label>
                  <label>
                    <span>{region.label} firmness <output>{softTissue.firmness[region.id].toFixed(2)}×</output></span>
                    <input
                      type="range"
                      aria-label={`${region.label} firmness`}
                      min="25"
                      max="400"
                      value={Math.round(softTissue.firmness[region.id] * 100)}
                      oninput={(e) =>
                        setSoftTissue({ ...softTissue, firmness: { ...softTissue.firmness, [region.id]: e.currentTarget.valueAsNumber / 100 } })}
                    />
                  </label>
                {/each}
              </div>
              <button type="button" class="pill-btn" onclick={() => setSoftTissue(defaultSoftTissueSettings())}>Natural</button>
              <h3>Skin contacts</h3>
              <div class="btn-strip" role="group" aria-label="Skin contacts">
                {#each skinTryouts as t (t.id)}
                  <button type="button" class="pill-btn" onclick={() => tryoutSkinContact(t)}>{t.label}</button>
                {/each}
                <button type="button" class="pill-btn" onclick={clearSkinTryouts}>Release all</button>
              </div>
              {#if skinContactStatus}<p class="hint" role="status">{skinContactStatus}</p>{/if}
              <h3>Contact objects</h3>
              <button
                class="pill-btn"
                type="button"
                disabled={contactObject.kind === 'none' || pinnedSolids.length >= 8}
                onclick={() => {
                  pinnedSolids.push({ ...contactObject });
                  contactObject = { ...contactObject, kind: 'none' };
                }}
              >
                Keep solid and add another
              </button>
              {#each pinnedSolids as obj, i}
                <button type="button" class="pill-btn" onclick={() => pinnedSolids.splice(i, 1)}>Remove {i + 1} · {obj.kind} · {obj.site}</button>
              {/each}
              <p class="hint">A solid pressed into the skin: the skin takes its shape and the soft tissue gives way.</p>
              <div class="btn-strip" role="group" aria-label="Contact object shape">
                {#each contactObjectKinds as k (k.id)}
                  <button
                    type="button"
                    class="pill-btn"
                    aria-pressed={contactObject.kind === k.id}
                    onclick={() => (contactObject = { ...contactObject, kind: k.id })}
                  >
                    {k.label}
                  </button>
                {/each}
              </div>
              <div class="two-col">
                <label>
                  <span>Where</span>
                  <select
                    aria-label="Contact object site"
                    value={contactObject.site}
                    onchange={(e) => (contactObject = { ...contactObject, site: e.currentTarget.value })}
                  >
                    {#each contactObjectSites as site (site.id)}
                      <option value={site.id}>{site.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>Size <output>{contactObject.sizeMm} mm</output></span>
                  <input
                    type="range"
                    aria-label="Contact object size"
                    min="8"
                    max="80"
                    value={contactObject.sizeMm}
                    oninput={(e) => (contactObject = { ...contactObject, sizeMm: e.currentTarget.valueAsNumber })}
                  />
                </label>
                <label>
                  <span>Press <output>{contactObject.pushMm} mm</output></span>
                  <input
                    type="range"
                    aria-label="Contact object press depth"
                    min="0"
                    max="25"
                    value={contactObject.pushMm}
                    oninput={(e) => (contactObject = { ...contactObject, pushMm: e.currentTarget.valueAsNumber })}
                  />
                </label>
                <label>
                  <span>Squeeze chest from the sides <output>{sidePressMm} mm</output></span>
                  <input
                    type="range"
                    aria-label="Side squeeze"
                    min="0"
                    max="60"
                    value={sidePressMm}
                    oninput={(e) => setSidePress(e.currentTarget.valueAsNumber)}
                  />
                </label>
              </div>
            </details>
          </div>
        {:else if activeTab === 'hands'}
          <div class="panel-stack">
            <h3>Parametric Contact Prop (Cylinder / Oval / Food)</h3>
            <div class="btn-strip" role="group" aria-label="Oral prop kind">
              {#each propKinds as pk (pk.id)}
                <button
                  type="button"
                  class="pill-btn"
                  aria-pressed={(oralState.prop?.kind ?? 'none') === pk.id}
                  onclick={() =>
                    updateProp({
                      kind: pk.id,
                      aspectRatio: pk.id === 'oval' || pk.id === 'popsicle' ? 0.55 : 1,
                      diameterMm: pk.id === 'straw' ? 6 : pk.id === 'cup' ? 28 : 16,
                    })}
                >
                  {pk.label}
                </button>
              {/each}
            </div>

            <div class="btn-strip" role="group" aria-label="Prop hold mode">
              <button type="button" class="pill-btn" aria-pressed={oralState.prop?.handHeld !== false} onclick={() => updateProp({ handHeld: true })}>
                Hand-held (Arm IK)
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={oralState.prop?.handHeld === false}
                onclick={() => updateProp({ handHeld: false })}
              >
                Unobstructed Close-up
              </button>
              <label class="inline-check">
                <input
                  type="checkbox"
                  checked={!!oralState.prop?.animateMotion}
                  onchange={(e) => updateProp({ animateMotion: e.currentTarget.checked })}
                />
                <span>Animate insertion stroke</span>
              </label>
            </div>

            <div class="two-col">
              <label>
                <span>Diameter <output>{oralState.prop?.diameterMm ?? 14} mm</output></span>
                <input
                  type="range"
                  aria-label="Prop diameter"
                  min="4"
                  max="34"
                  value={oralState.prop?.diameterMm ?? 14}
                  oninput={(e) => updateProp({ diameterMm: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                <span>Oval aspect <output>{(oralState.prop?.aspectRatio ?? 1).toFixed(2)}</output></span>
                <input
                  type="range"
                  aria-label="Prop oval aspect ratio"
                  min="35"
                  max="120"
                  value={Math.round((oralState.prop?.aspectRatio ?? 1) * 100)}
                  oninput={(e) => updateProp({ aspectRatio: e.currentTarget.valueAsNumber / 100 })}
                />
              </label>
              <label>
                <span>Length <output>{oralState.prop?.lengthMm ?? 110} mm</output></span>
                <input
                  type="range"
                  aria-label="Prop length"
                  min="45"
                  max="200"
                  value={oralState.prop?.lengthMm ?? 110}
                  oninput={(e) => updateProp({ lengthMm: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                <span>Insertion depth <output>{oralState.prop?.insertionDepthMm ?? 16} mm</output></span>
                <input
                  type="range"
                  aria-label="Prop insertion depth"
                  min="0"
                  max="50"
                  value={oralState.prop?.insertionDepthMm ?? 16}
                  oninput={(e) => updateProp({ insertionDepthMm: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                <span>Prop pitch <output>{oralState.prop?.pitchDeg ?? 0}°</output></span>
                <input
                  type="range"
                  aria-label="Prop pitch angle"
                  min="-30"
                  max="30"
                  value={oralState.prop?.pitchDeg ?? 0}
                  oninput={(e) => updateProp({ pitchDeg: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                <span>Prop yaw <output>{oralState.prop?.yawDeg ?? 0}°</output></span>
                <input
                  type="range"
                  aria-label="Prop yaw angle"
                  min="-30"
                  max="30"
                  value={oralState.prop?.yawDeg ?? 0}
                  oninput={(e) => updateProp({ yawDeg: e.currentTarget.valueAsNumber })}
                />
              </label>
            </div>

            <h3>Articulated 5-Finger Hand Grips (20 Finger Bones)</h3>
            <div class="two-col">
              <div class="panel-box">
                <label>
                  <span>Left hand grip</span>
                  <select
                    aria-label="Left hand pose"
                    value={animState.leftHandPose ?? 'relaxed'}
                    onchange={(e) => (animState = { ...animState, leftHandPose: e.currentTarget.value as HandPoseId })}
                  >
                    {#each handPoses as hp (hp.id)}
                      <option value={hp.id}>{hp.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>L curl offset <output>{Math.round((animState.leftFingerCurl ?? 0) * 100)}%</output></span>
                  <input
                    type="range"
                    aria-label="Left finger curl"
                    min="-50"
                    max="80"
                    value={Math.round((animState.leftFingerCurl ?? 0) * 100)}
                    oninput={(e) => (animState = { ...animState, leftFingerCurl: e.currentTarget.valueAsNumber / 100 })}
                  />
                </label>
                <label>
                  <span>L spread <output>{Math.round((animState.leftFingerSpread ?? 0) * 100)}%</output></span>
                  <input
                    type="range"
                    aria-label="Left finger spread"
                    min="-50"
                    max="80"
                    value={Math.round((animState.leftFingerSpread ?? 0) * 100)}
                    oninput={(e) => (animState = { ...animState, leftFingerSpread: e.currentTarget.valueAsNumber / 100 })}
                  />
                </label>
              </div>
              <div class="panel-box">
                <label>
                  <span>Right hand grip</span>
                  <select
                    aria-label="Right hand pose"
                    value={animState.rightHandPose ?? 'relaxed'}
                    onchange={(e) => (animState = { ...animState, rightHandPose: e.currentTarget.value as HandPoseId })}
                  >
                    {#each handPoses as hp (hp.id)}
                      <option value={hp.id}>{hp.label}</option>
                    {/each}
                  </select>
                </label>
                <label>
                  <span>R curl offset <output>{Math.round((animState.rightFingerCurl ?? 0) * 100)}%</output></span>
                  <input
                    type="range"
                    aria-label="Right finger curl"
                    min="-50"
                    max="80"
                    value={Math.round((animState.rightFingerCurl ?? 0) * 100)}
                    oninput={(e) => (animState = { ...animState, rightFingerCurl: e.currentTarget.valueAsNumber / 100 })}
                  />
                </label>
                <label>
                  <span>R spread <output>{Math.round((animState.rightFingerSpread ?? 0) * 100)}%</output></span>
                  <input
                    type="range"
                    aria-label="Right finger spread"
                    min="-50"
                    max="80"
                    value={Math.round((animState.rightFingerSpread ?? 0) * 100)}
                    oninput={(e) => (animState = { ...animState, rightFingerSpread: e.currentTarget.valueAsNumber / 100 })}
                  />
                </label>
              </div>
            </div>
          </div>
        {:else if activeTab === 'eyes'}
          <div class="panel-stack">
            <h3>Facial Expression &amp; Eye Animation</h3>
            <div class="btn-strip" role="group" aria-label="Expression preset">
              {#each CHARACTER_VISUAL_OPTIONS.expression as exp (exp.id)}
                <button type="button" class="pill-btn" aria-pressed={expressionOverride === exp.id} onclick={() => (expressionOverride = exp.id)}>
                  {exp.label}
                </button>
              {/each}
            </div>

            <div class="btn-strip">
              <label class="inline-check">
                <input
                  type="checkbox"
                  aria-label="Reactive face & eyes"
                  checked={animState.reactiveExpressions !== false}
                  onchange={(e) => (animState = { ...animState, reactiveExpressions: e.currentTarget.checked })}
                />
                <span>Reactive gaze, brows &amp; eyelids</span>
              </label>
              <label class="inline-check">
                <input
                  type="checkbox"
                  aria-label="Natural body rhythm"
                  checked={!!animState.naturalRhythm}
                  onchange={(e) => (animState = { ...animState, naturalRhythm: e.currentTarget.checked })}
                />
                <span>Natural tempo drift</span>
              </label>
            </div>

            <div class="btn-strip" role="group" aria-label="Eye gaze mode">
              {#each [['auto', 'Auto Gaze'], ['prop', 'Look at Prop'], ['camera', 'Camera'], ['wander', 'Wander'], ['manual', 'Manual Gaze']] as [gid, glabel] (gid)}
                <button
                  type="button"
                  class="pill-btn"
                  aria-pressed={(animState.eyes?.gazeMode ?? 'auto') === gid}
                  onclick={() => (animState = { ...animState, eyes: { ...animState.eyes, gazeMode: gid as GazeMode } })}
                >
                  {glabel}
                </button>
              {/each}
            </div>

            <div class="two-col">
              <label>
                <span>Gaze yaw <output>{Math.round(((animState.eyes?.gazeYaw ?? 0) * 180) / Math.PI)}°</output></span>
                <input
                  type="range"
                  aria-label="Eye gaze yaw"
                  min="-25"
                  max="25"
                  value={Math.round(((animState.eyes?.gazeYaw ?? 0) * 180) / Math.PI)}
                  oninput={(e) =>
                    (animState = {
                      ...animState,
                      eyes: { ...animState.eyes, gazeMode: 'manual', gazeYaw: (e.currentTarget.valueAsNumber * Math.PI) / 180 },
                    })}
                />
              </label>
              <label>
                <span>Gaze pitch <output>{Math.round(((animState.eyes?.gazePitch ?? 0) * 180) / Math.PI)}°</output></span>
                <input
                  type="range"
                  aria-label="Eye gaze pitch"
                  min="-20"
                  max="20"
                  value={Math.round(((animState.eyes?.gazePitch ?? 0) * 180) / Math.PI)}
                  oninput={(e) =>
                    (animState = {
                      ...animState,
                      eyes: { ...animState.eyes, gazeMode: 'manual', gazePitch: (e.currentTarget.valueAsNumber * Math.PI) / 180 },
                    })}
                />
              </label>
              <label>
                <span>
                  Left blink / wink <output>{(animState.eyes?.blinkL ?? -1) < 0 ? 'Auto' : Math.round(animState.eyes!.blinkL! * 100) + '%'}</output>
                </span>
                <input
                  type="range"
                  aria-label="Left eye blink"
                  min="-5"
                  max="100"
                  value={(animState.eyes?.blinkL ?? -1) < 0 ? -5 : Math.round(animState.eyes!.blinkL! * 100)}
                  oninput={(e) =>
                    (animState = {
                      ...animState,
                      eyes: { ...animState.eyes, blinkL: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100 },
                    })}
                />
              </label>
              <label>
                <span>
                  Right blink / wink <output>{(animState.eyes?.blinkR ?? -1) < 0 ? 'Auto' : Math.round(animState.eyes!.blinkR! * 100) + '%'}</output>
                </span>
                <input
                  type="range"
                  aria-label="Right eye blink"
                  min="-5"
                  max="100"
                  value={(animState.eyes?.blinkR ?? -1) < 0 ? -5 : Math.round(animState.eyes!.blinkR! * 100)}
                  oninput={(e) =>
                    (animState = {
                      ...animState,
                      eyes: { ...animState.eyes, blinkR: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100 },
                    })}
                />
              </label>
              <label>
                <span>Wide eyes <output>{Math.round((animState.eyes?.wideEyes ?? 0) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label="Wide eyes"
                  min="0"
                  max="100"
                  value={Math.round((animState.eyes?.wideEyes ?? 0) * 100)}
                  oninput={(e) => (animState = { ...animState, eyes: { ...animState.eyes, wideEyes: e.currentTarget.valueAsNumber / 100 } })}
                />
              </label>
              <label>
                <span>Eye squint <output>{Math.round((animState.eyes?.eyeSquint ?? 0) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label="Eye squint"
                  min="0"
                  max="100"
                  value={Math.round((animState.eyes?.eyeSquint ?? 0) * 100)}
                  oninput={(e) => (animState = { ...animState, eyes: { ...animState.eyes, eyeSquint: e.currentTarget.valueAsNumber / 100 } })}
                />
              </label>
              <label>
                <span>
                  Pupil dilation <output>
                    {(animState.eyes?.pupilDilation ?? -1) < 0 ? 'Auto' : Math.round(animState.eyes!.pupilDilation! * 100) + '%'}
                  </output>
                </span>
                <input
                  type="range"
                  aria-label="Pupil dilation"
                  min="-5"
                  max="100"
                  value={(animState.eyes?.pupilDilation ?? -1) < 0 ? -5 : Math.round(animState.eyes!.pupilDilation! * 100)}
                  oninput={(e) =>
                    (animState = {
                      ...animState,
                      eyes: { ...animState.eyes, pupilDilation: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100 },
                    })}
                />
              </label>
              <label>
                <span>Nostril flare <output>{Math.round((animState.face?.nostrilFlare ?? 0) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label="Nostril flare"
                  min="0"
                  max="100"
                  value={Math.round((animState.face?.nostrilFlare ?? 0) * 100)}
                  oninput={(e) => (animState = { ...animState, face: { ...animState.face, nostrilFlare: e.currentTarget.valueAsNumber / 100 } })}
                />
              </label>
              <label>
                <span>Smile <output>{Math.round((animState.face?.smile ?? 0) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label="Smile intensity"
                  min="0"
                  max="100"
                  value={Math.round((animState.face?.smile ?? 0) * 100)}
                  oninput={(e) => (animState = { ...animState, face: { ...animState.face, smile: e.currentTarget.valueAsNumber / 100 } })}
                />
              </label>
              <label>
                <span>Brows raise <output>{Math.round((animState.face?.browsUp ?? 0) * 100)}%</output></span>
                <input
                  type="range"
                  aria-label="Brows raise"
                  min="0"
                  max="100"
                  value={Math.round((animState.face?.browsUp ?? 0) * 100)}
                  oninput={(e) => (animState = { ...animState, face: { ...animState.face, browsUp: e.currentTarget.valueAsNumber / 100 } })}
                />
              </label>
              <label>
                <span>
                  Heart rate BPM <output>{(animState.physiology?.heartRateBpm ?? -1) < 0 ? 'Auto' : animState.physiology!.heartRateBpm}</output>
                </span>
                <input
                  type="range"
                  aria-label="Heart rate BPM"
                  min="40"
                  max="180"
                  value={(animState.physiology?.heartRateBpm ?? -1) < 0 ? 68 : animState.physiology!.heartRateBpm!}
                  oninput={(e) =>
                    (animState = { ...animState, physiology: { ...animState.physiology, heartRateBpm: e.currentTarget.valueAsNumber } })}
                />
              </label>
              <label>
                <span>
                  Blood flush <output>
                    {(animState.physiology?.flushOverride ?? -1) < 0 ? 'Auto' : Math.round(animState.physiology!.flushOverride! * 100) + '%'}
                  </output>
                </span>
                <input
                  type="range"
                  aria-label="Blood flush override"
                  min="-5"
                  max="100"
                  value={(animState.physiology?.flushOverride ?? -1) < 0 ? -5 : Math.round(animState.physiology!.flushOverride! * 100)}
                  oninput={(e) =>
                    (animState = {
                      ...animState,
                      physiology: {
                        ...animState.physiology,
                        flushOverride: e.currentTarget.valueAsNumber < 0 ? -1 : e.currentTarget.valueAsNumber / 100,
                      },
                    })}
                />
              </label>
            </div>
          </div>
        {:else if activeTab === 'oral'}
          <div class="workspace-intro">
            <h3>Oral performance</h3>
            <p>Choose an action, then open manual overrides only when you need precise control.</p>
          </div>
          <OralAnimationControls
            {oralState}
            onOralStateChange={handleOralStateChange}
            {oralFluid}
            {spitOnce}
            paused={transport.paused}
            {addonOralEntries}
            activeIds={activeAnimationIds}
            onSelectAddon={selectAnimation}
            {mouthOwnerNotice}
            showExtendedOral={!!adultAddon}
          />
        {:else if activeTab === 'orifices'}
          <div class="workspace-intro">
            <h3>Body port controllers</h3>
            <p>Choose a target and camera to follow the surface during playback.</p>
            <div class="btn-strip" role="group" aria-label="Tracking preview">
              <select aria-label="Preview target" bind:value={selectedOrificeId} disabled={!orificeDefinitions.length}>
                {#each orificeDefinitions as def (def.id)}<option value={def.id}>{def.label}</option>{/each}
              </select>
              {#each trackingShots as shot}
                <button
                  type="button"
                  class="pill-btn"
                  disabled={!inspectionIds.includes(selectedOrificeId)}
                  aria-pressed={cameraMode === shot.id}
                  onclick={() => focusCamera(shot.id)}
                >
                  {shot.label}
                </button>
              {/each}
            </div>
            <div class="btn-strip" role="group" aria-label="Quick anatomy angles">
              <button type="button" class="pill-btn" aria-pressed={cameraMode === 'full'} onclick={() => focusCamera('full')}>Whole figure</button>
              <button type="button" class="pill-btn" aria-pressed={cameraMode === 'lower'} onclick={() => focusCamera('lower')}>
                Lower / Pelvis
              </button>
              <button type="button" class="pill-btn" aria-pressed={cameraMode === 'rear'} onclick={() => focusCamera('rear')}>Rear</button>
              <button type="button" class="pill-btn" aria-pressed={cameraMode === 'mouth'} onclick={() => focusCamera('mouth')}>Mouth</button>
            </div>
            {#if !inspectionIds.includes(selectedOrificeId)}<p>This controller has no live camera anchor.</p>{/if}
            {@render poseStrip()}
          </div>
          <div class="panel-box" data-testid="interior-cutaway-controls">
            <strong>Interior &amp; cutaway view</strong>
            <div class="btn-strip" role="group" aria-label="Interior inspection modes">
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!inspectionSettings.cutaway}
                onclick={() => (inspectionSettings = { ...inspectionSettings, cutaway: !inspectionSettings.cutaway })}
              >
                Sagittal cutaway
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!inspectionSettings.xray}
                onclick={() => (inspectionSettings = { ...inspectionSettings, xray: !inspectionSettings.xray })}
              >
                X-Ray
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!inspectionSettings.measurementOverlay}
                onclick={() =>
                  (inspectionSettings = {
                    ...inspectionSettings,
                    measurementOverlay: !inspectionSettings.measurementOverlay,
                  })}
              >
                Measurement overlay
              </button>
              <button
                type="button"
                class="pill-btn"
                disabled={!inspectionIds.includes(selectedOrificeId)}
                aria-pressed={interiorScopeActive}
                onclick={() => {
                  if (!interiorScopeActive) beforeScope = cameraMode;
                  interiorScopeActive = !interiorScopeActive;
                  cameraMode = interiorScopeActive ? 'interior' : beforeScope;
                }}
              >
                Interior scope
              </button>
              <button
                type="button"
                class="pill-btn"
                aria-pressed={!!inspectionSettings.probeLight}
                onclick={() =>
                  (inspectionSettings = {
                    ...inspectionSettings,
                    probeLight: !inspectionSettings.probeLight,
                  })}
              >
                Probe light
              </button>
              <button
                type="button"
                class="pill-btn"
                onclick={() => {
                  const portId = selectedOrificeId || 'mouth';
                  const existing = sceneData.ports.find((p) => p.portId === portId)?.objects?.length ?? 0;
                  if (!existing) addObject();
                  const port = sceneData.ports.find((p) => p.portId === portId);
                  const firstObj = port?.objects?.[0];
                  if (firstObj) {
                    adjustObject(portId, 0, firstObj, {
                      depthMm: Math.max(firstObj.depthMm ?? 0, 42),
                      motion: { kind: 'stroke', hz: 0.45, amplitudeMm: 18, amplitudeDeg: 0 },
                    });
                  }
                  inspectionSettings = { ...inspectionSettings, xray: true, xrayOpacity: inspectionSettings.xrayOpacity ?? 0.28 };
                  if (cameraMode === 'full') focusCamera('lower');
                }}
              >
                Test object + X-Ray
              </button>
            </div>
            {#if inspectionSettings.cutaway}
              <div class="btn-strip" role="group" aria-label="Cutaway orientation">
                <button
                  type="button"
                  class="pill-btn"
                  onclick={() => {
                    const next = (((inspectionSettings.cutawayAngleDeg ?? 0) + 180 + 180) % 360) - 180;
                    inspectionSettings = { ...inspectionSettings, cutawayAngleDeg: next };
                  }}
                >
                  Flip cutaway side
                </button>
              </div>
              <label>
                <span>Cutaway angle · {Math.round(inspectionSettings.cutawayAngleDeg ?? 0)} deg</span>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={Math.round(inspectionSettings.cutawayAngleDeg ?? 0)}
                  oninput={(e) => (inspectionSettings = { ...inspectionSettings, cutawayAngleDeg: e.currentTarget.valueAsNumber })}
                />
              </label>
              <label>
                <span>Slice offset · {Math.round((inspectionSettings.cutawayConstant ?? 0) * 1000)} mm</span>
                <input
                  type="range"
                  min="-60"
                  max="60"
                  step="1"
                  value={Math.round((inspectionSettings.cutawayConstant ?? 0) * 1000)}
                  oninput={(e) =>
                    (inspectionSettings = {
                      ...inspectionSettings,
                      cutawayConstant: e.currentTarget.valueAsNumber / 1000,
                    })}
                />
              </label>
            {/if}
            {#if inspectionSettings.xray}
              <label>
                <span>X-Ray layer</span>
                <select aria-label="X-Ray layer" value={debugOverlay.anatomyLayer ?? 'organs'}
                  onchange={(e) => debugOverlay = {...debugOverlay, anatomyLayer: e.currentTarget.value as RigDebugOverlayOptions['anatomyLayer']}}>
                  <option value="organs">Internal organs</option>
                  <option value="skeleton">Skeleton</option>
                  <option value="musculature">Muscle groups</option>
                  <option value="circulation">Major vessels</option>
                </select>
              </label>
              <p>Stylized study models. Use skin opacity to compare joint positions. Red shows arteries and blue shows veins.</p>
              <label>
                <span>Skin opacity · {Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}%</span>
                <input
                  type="range"
                  min="5"
                  max="70"
                  step="1"
                  value={Math.round((inspectionSettings.xrayOpacity ?? 0.25) * 100)}
                  oninput={(e) =>
                    (inspectionSettings = {
                      ...inspectionSettings,
                      xrayOpacity: e.currentTarget.valueAsNumber / 100,
                    })}
                />
              </label>
            {/if}
            {#if interiorScopeActive}
              {#if selectedOrificeId === 'mouth'}
                <label>
                  <input type="checkbox" aria-label="Digestive route" bind:checked={digestiveRoute} />
                  Continue into the digestive tract
                </label>
                {#if digestiveRoute}
                  {#if outletAvailable}
                    <label><input type="checkbox" aria-label="Include integrated outlet" bind:checked={extendRoute} />Include integrated outlet</label>
                  {/if}
                  <p>Stylized inspection model through the lower bowel. {extendRoute ? 'Continue through the outer rim.' : 'The route ends inside the pelvis.'}</p>
                {/if}
              {/if}
              <p>Probe POV follows the selected opening. Change depth or look around, then switch off Interior scope to return.</p>
              <label>
                <span>Scope depth · {Math.min(interiorDepthMm, inspectionDepth)} mm</span>
                <input
                  type="range"
                  min="0"
                  max={inspectionDepth}
                  step="1"
                  value={Math.min(interiorDepthMm, inspectionDepth)}
                  oninput={(e) => (interiorDepthMm = e.currentTarget.valueAsNumber)}
                />
              </label>
              <label>
                <span>Look yaw · {interiorLookYawDeg} deg</span>
                <input type="range" min="-90" max="90" step="1" bind:value={interiorLookYawDeg} />
              </label>
              <label>
                <span>Look pitch · {interiorLookPitchDeg} deg</span>
                <input type="range" min="-60" max="60" step="1" bind:value={interiorLookPitchDeg} />
              </label>
              <label>
                <span>FOV · {interiorFovDeg} deg</span>
                <input type="range" min="60" max="110" step="1" bind:value={interiorFovDeg} />
              </label>
              <label>
                <span>Scope light · {interiorLightLumens} lm</span>
                <input type="range" min="0" max="60" step="1" bind:value={interiorLightLumens} />
              </label>
            {/if}
          </div>
          <details class="panel-box">
            <summary>Scene objects and grip</summary>
            <p>
              Choose an opening below, then add up to four objects. Hold keeps the last solved depth. Remove releases the object. A blocked object
              stays out.
            </p>
            <div class="btn-strip">
              <select aria-label="Scene object profile" bind:value={objectKind}>
                {#each objectProfiles as p}<option value={p.id}>{p.label}</option>{/each}
              </select>
              {#if inspectionIds.includes(selectedOrificeId)}
                <button type="button" class="pill-btn" onclick={addObject}>Add to {selectedOrificeId}</button>
              {:else}
                <span>No opening selected for this body.</span>
              {/if}
              <button type="button" class="pill-btn" onclick={clearScene}>Release scene</button>
            </div>
            {#if adultAddon && isAdultHooksAllowed(age) && inspectionIds.includes(selectedOrificeId)}
              <div class="btn-strip">
                <select aria-label="Actor hand" bind:value={limbSide}>
                  <option value="self-left">Left hand</option>
                  <option value="self-right">Right hand</option>
                </select>
                <select aria-label="Contact surface" bind:value={limbMode}>
                  <option value="fingers">Fingers</option>
                  <option value="fist">Closed hand</option>
                  <option value="forearm">Hand and forearm</option>
                </select>
                <button type="button" class="pill-btn" onclick={addHand}>Reach toward {selectedOrificeId}</button>
              </div>
            {/if}
            {#each sceneData.ports as port}
              {#each port.hands ?? [] as hand, i}
                {#if adultAddon && isAdultHooksAllowed(age) && hand.source.startsWith('self-')}
                  {@const report = handReports.find(s=>s.source===hand.source && s.portId===port.portId)}
                  <p>{hand.source==='self-left'?'Left':'Right'} · {hand.limb??'fingers'} · {port.portId} · {report?.contacts ? (report.reachable?'Reached':'Limited')+' · '+Math.round(report.depthMm)+' mm' : 'No contact'}</p>
                  <div class="btn-strip">
                    {#if !hand.limb || hand.limb==='fingers'}
                      <label>Fingers
                        <select aria-label={hand.source+' finger count'} value={hand.fingerCount} onchange={e=>editHand(port.portId,hand,{fingerCount:Number(e.currentTarget.value) as 1|2|3|4})}>
                          {#each [1,2,3,4] as count}<option value={count}>{count}</option>{/each}
                        </select>
                      </label>
                    {/if}
                    <label>Depth · {hand.depthMm} mm
                      <input aria-label={hand.source+' depth'} type="range" min="-5" max={hand.limb==='forearm'?500:200} step="1" value={hand.depthMm} oninput={e=>editHand(port.portId,hand,{depthMm:e.currentTarget.valueAsNumber})} />
                    </label>
                    <label>Roll · {hand.rollDeg??0}°
                      <input aria-label={hand.source+' roll'} type="range" min="-180" max="180" value={hand.rollDeg??0} oninput={e=>editHand(port.portId,hand,{rollDeg:e.currentTarget.valueAsNumber})} />
                    </label>
                    <select aria-label={hand.source+' motion'} value={hand.motion?.kind??'hold'} onchange={e=>editHand(port.portId,hand,{motion:{...hand.motion,kind:e.currentTarget.value as NonNullable<Rig3DPortSceneHand['motion']>['kind']}})}>
                      <option value="hold">Hold</option>
                      <option value="stroke">Stroke</option>
                      <option value="twist">Twist</option>
                      {#if hand.motion?.kind==='pulse'||hand.motion?.kind==='circle'}<option value={hand.motion.kind}>{hand.motion.kind}</option>{/if}
                    </select>
                    {#if hand.motion && hand.motion.kind!=='hold'}
                      {@const motion=hand.motion}
                      <label>Speed · {motion.hz??0.5} Hz
                        <input aria-label={hand.source+' speed'} type="range" min="0" max="4" step="0.05" value={motion.hz??0.5} oninput={e=>editHand(port.portId,hand,{motion:{...motion,hz:e.currentTarget.valueAsNumber}})} />
                      </label>
                    {/if}
                    <button type="button" class="pill-btn" onclick={()=>removeHand(port.portId,i)}>Release hand</button>
                  </div>
                {/if}
              {/each}
              {#each port.objects ?? [] as obj, i}
                {@const solved = orificeMetrics[port.portId]?.contacts?.find((c) => c.id === (obj.id ?? 'object-' + (i + 1)))}
                <p>
                  {port.portId} · {obj.shape?.label ?? obj.shape?.id ?? obj.profileId} · {solved?.blocked
                    ? 'Blocked · outside'
                    : (solved?.depthMm ?? 0).toFixed(1) + ' mm' + (solved?.stopped ? ' · stopped at ' + solved.stopReason : '')}
                </p>
                <div class="btn-strip">
                  <input
                    type="range"
                    aria-label={port.portId + ' object ' + (i + 1) + ' depth'}
                    min="0"
                    max="200"
                    value={obj.depthMm}
                    disabled={obj.grip === 'locked'}
                    oninput={(e) => adjustObject(port.portId, i, obj, { depthMm: e.currentTarget.valueAsNumber })}
                  />
                  <select
                    aria-label={port.portId + ' object ' + (i + 1) + ' grip'}
                    value={obj.grip ?? 'free'}
                    onchange={(e) => {
                      adjustObject(port.portId, i, obj, {
                        depthMm: solved?.depthMm ?? obj.depthMm,
                        grip: e.currentTarget.value as Rig3DPortSceneObject['grip'],
                      });
                    }}
                  >
                    <option value="free">Free</option><option value="friction">Grip</option><option value="locked">Hold</option>
                  </select>
                  <button type="button" class="pill-btn" onclick={() => removeObject(port.portId, i)}>Remove {i + 1}</button>
                </div>
                <details>
                  <summary>Motion and angle · {i + 1}</summary>
                  <label>
                    Motion
                    <select
                      aria-label={port.portId + ' object ' + (i + 1) + ' motion'}
                      value={obj.motion?.kind ?? 'hold'}
                      onchange={(e) =>
                        adjustObject(port.portId, i, obj, {
                          motion: {
                            kind: e.currentTarget.value === 'stroke' ? 'stroke' : e.currentTarget.value === 'twist' ? 'twist' : 'hold',
                            hz: obj.motion?.hz ?? 0.5,
                            amplitudeMm: obj.motion?.amplitudeMm ?? 10,
                            amplitudeDeg: obj.motion?.amplitudeDeg ?? 35,
                          },
                        })}
                    >
                      <option value="hold">Still</option><option value="stroke">In and out</option><option value="twist">Twist</option>
                    </select>
                  </label>
                  {#if obj.motion?.kind === 'stroke' || obj.motion?.kind === 'twist'}
                    {@const motion = obj.motion}
                    {@const twist = motion.kind === 'twist'}
                    <label>
                      Speed · {motion.hz ?? 0.5} Hz
                      <input
                        type="range"
                        aria-label={port.portId + ' object ' + (i + 1) + ' speed'}
                        min="0"
                        max="4"
                        step="0.05"
                        value={motion.hz ?? 0.5}
                        oninput={(e) => adjustObject(port.portId, i, obj, { motion: { ...motion, hz: e.currentTarget.valueAsNumber } })}
                      />
                    </label>
                    <label>
                      Travel · {twist ? (motion.amplitudeDeg ?? 30) + '°' : (motion.amplitudeMm ?? 20) + ' mm'}
                      <input
                        type="range"
                        aria-label={port.portId + ' object ' + (i + 1) + ' travel'}
                        min="0"
                        max={twist ? 180 : 100}
                        value={twist ? (motion.amplitudeDeg ?? 30) : (motion.amplitudeMm ?? 20)}
                        oninput={(e) =>
                          adjustObject(port.portId, i, obj, {
                            motion: { ...motion, [twist ? 'amplitudeDeg' : 'amplitudeMm']: e.currentTarget.valueAsNumber },
                          })}
                      />
                    </label>
                    {#if obj.grip === 'locked' && !twist}<p>Hold fixes the depth. Choose Free or Grip to resume movement.</p>{/if}
                  {/if}
                  {#each ['rollDeg', 'pitchDeg', 'yawDeg'] as axis}
                    {@const key = axis as 'rollDeg' | 'pitchDeg' | 'yawDeg'}
                    {@const limit = key === 'rollDeg' ? 180 : 60}
                    <label>
                      {axis.charAt(0).toUpperCase() + axis.slice(1, -3)} · {obj[key] ?? 0}°
                      <input
                        type="range"
                        aria-label={port.portId + ' object ' + (i + 1) + ' ' + axis.slice(0, -3)}
                        min={-limit}
                        max={limit}
                        value={obj[key] ?? 0}
                        oninput={(e) => adjustObject(port.portId, i, obj, { [key]: e.currentTarget.valueAsNumber })}
                      />
                    </label>
                  {/each}
                </details>
              {/each}
            {/each}
            <textarea aria-label="Contact scene JSON" rows="4" style="width:100%" bind:value={sceneText}></textarea>
            <button class="pill-btn" type="button" onclick={() => (sceneText = JSON.stringify($state.snapshot(sceneData), null, 2))}>
              Export scene JSON
            </button>
            <button class="pill-btn" type="button" onclick={loadScene}>Apply scene JSON</button>
            <p aria-live="polite">{sceneMessage}</p>
          </details>
          {#if adultExtensions.length > 0}
            <details class="panel-box" open>
              <summary>Quick Modular Port Setup</summary>
              <AnatomyExtensionsPanel extensions={adultExtensions} values={customAnatomy} quickPortOnly={true} />
            </details>
          {/if}
          <MultiOrificeControls
            definitions={orificeDefinitions}
            inputs={orificeInputs}
            metrics={orificeMetrics}
            selectedId={selectedOrificeId}
            simultaneous={simultaneousOrifices}
            phaseOffsets={phaseOffsetChoreography}
            extendedControls={!!adultAddon}
            {mouthOwnerNotice}
            onSelect={(id) => (selectedOrificeId = id)}
            onChange={updateOrifice}
            onSyncAll={syncAllOrifices}
            onResetAll={resetAllOrifices}
            onApplyPreset={applyOrificePreset}
            onModeChange={(enabled) => (simultaneousOrifices = enabled)}
            onPhaseOffsetsChange={(enabled) => (phaseOffsetChoreography = enabled)}
            onFocus={focusOrifice}
          />
        {:else if activeTab === 'fluids'}
          <FluidTouchControls
            mode={fluidMode}
            activeTool={fluidTool}
            touchToolActive={touchToolMode}
            fluidType={fluidTypeId}
            brushRadiusMm={fluidBrushRadiusMm}
            emissionIntensity={fluidEmissionIntensity}
            viscosityOverride={fluidViscosityOverride}
            fluidOptions={baseFluidProfiles}
            reservoirs={fluidReservoirs}
            {portLabels}
            activeTexels={fluidActiveTexels}
            onModeChange={setFluidMode}
            onToolChange={(tool) => (fluidTool = tool)}
            onToggleViewportTool={(active) => (touchToolMode = active)}
            onFluidTypeChange={(id) => (fluidTypeId = id)}
            onBrushRadiusChange={(mm) => (fluidBrushRadiusMm = mm)}
            onEmissionIntensityChange={(pct) => (fluidEmissionIntensity = pct)}
            onViscosityOverrideChange={(val) => (fluidViscosityOverride = val)}
            onFillPort={fillFluidPort}
            onDrainPort={drainFluidPort}
            onToggleLeak={toggleFluidPortLeak}
            onPulseRelease={pulseFluidRelease}
            onCleanAll={cleanAllFluids}
            onApplyDefaultRegion={applyDefaultFluidRegion}
          />
        {:else if activeTab === 'makeup'}
          <MakeupControls makeup={makeupConfig} onChange={(next) => (makeupConfig = next)} />
        {:else if activeTab === 'character'}
          <div class="panel-stack">
            <BodyShapeControls look={visualSpec} {palette} extensions={adultExtensions} values={customAnatomy} />
            <h3 tabindex="-1" data-section="guided">Species &amp; Model Form</h3>
            <div class="btn-strip" role="group" aria-label="Species model presets">
              {#each speciesPresets as sp (sp.label)}
                <button
                  type="button"
                  class="pill-btn"
                  class:active={(visualSpec.speciesModel ?? 'human') === sp.spec.speciesModel}
                  onclick={() => {
                    studio.choose('Apply ' + sp.label, { ...sp.spec }, undefined, preserveDefaults(adultExtensions, customAnatomy, palette));
                  }}
                >
                  {sp.label}
                </button>
              {/each}
            </div>
            <div class="two-col">
              <label>
                <span>Species / Model Type</span>
                <select
                  aria-label="Species / Model Type"
                  value={visualSpec.speciesModel ?? 'human'}
                  onchange={(e) =>
                    studio.choose('Change species model', { speciesModel: e.currentTarget.value as CharacterVisualSpec['speciesModel'] })}
                >
                  {#each CHARACTER_SPECIES_OPTIONS.speciesModel as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
              <label>
                <span>Coat / Fur / Scale Color</span>
                <select
                  aria-label="Coat / Fur / Scale Color"
                  value={visualSpec.coatColor ?? 'match-skin'}
                  onchange={(e) => studio.choose('Change coat color', { coatColor: e.currentTarget.value as CharacterVisualSpec['coatColor'] })}
                >
                  {#each CHARACTER_SPECIES_OPTIONS.coatColor as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
              {#if visualSpec.speciesModel === 'skeleton'}
                <label><span>Skeletal body</span>
                  <select aria-label="Skeletal body" value={visualSpec.boneWardrobe ?? 'outfit'} onchange={(e) => studio.choose('Change Skeletal body', {boneWardrobe: e.currentTarget.value as CharacterVisualSpec['boneWardrobe']})}>
                    {#each CHARACTER_SPECIES_OPTIONS.boneWardrobe as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
                <label><span>Spectral forearm</span>
                  <select aria-label="Spectral forearm" value={visualSpec.spectralArm ?? 'attached'} onchange={(e) => studio.choose('Change Spectral forearm', {spectralArm: e.currentTarget.value as CharacterVisualSpec['spectralArm']})}>
                    {#each CHARACTER_SPECIES_OPTIONS.spectralArm as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
              {/if}
              {#if visualSpec.speciesModel === 'ghost'}
                <label>
                  <span>Ghost touch in Pair</span>
                  <select
                    aria-label="Ghost touch in Pair"
                    value={visualSpec.ghostTouch ?? 'phase'}
                    onchange={(e) => studio.choose('Change ghost touch', { ghostTouch: e.currentTarget.value as CharacterVisualSpec['ghostTouch'] })}
                  >
                    {#each CHARACTER_SPECIES_OPTIONS.ghostTouch as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                  </select>
                </label>
              {/if}
              <BodyPlanControls look={visualSpec} change={patch=>studio.choose("Edit body plan",patch)} />
              <IndividualFeatures focus={focusCamera} look={visualSpec} change={patch=>studio.choose('Edit individual features',patch)} />
              <label>
                <span>Glasses</span>
                <select
                  aria-label="Glasses"
                  value={visualSpec.glasses ?? palette.glassesStyle ?? 'none'}
                  onchange={(e) => studio.edit('lifesim.look.glasses', e.currentTarget.value)}
                >
                  {#each CHARACTER_VISUAL_OPTIONS.glasses as item (item.id)}
                    <option value={item.id}>{item.label}</option>
                  {/each}
                </select>
              </label>
              <SkinMarks bind:this={markTool} bind:armed={marking} look={visualSpec} change={patch=>studio.choose('Edit skin mark',patch)} />
              <BodyMaterialControls look={visualSpec} change={patch => studio.choose('Change body materials',patch)} />
              <label>
                <span>Cheek tattoo</span>
                <select
                  aria-label="Cheek tattoo"
                  value={visualSpec.tattooStyle ?? 'none'}
                  onchange={(e) => studio.choose('Change cheek tattoo', { tattooStyle: e.currentTarget.value as CharacterVisualSpec['tattooStyle'] })}
                >
                  {#each CHARACTER_SPECIES_OPTIONS.tattooStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
              <label>
                <span>Motion style</span>
                <select
                  aria-label="Motion style"
                  value={visualSpec.motionStyle ?? 'authored'}
                  onchange={(e) => studio.choose('Change motion style', { motionStyle: e.currentTarget.value as CharacterVisualSpec['motionStyle'] })}
                >
                  {#each CHARACTER_SPECIES_OPTIONS.motionStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
              <GumControls look={visualSpec} change={(patch) => studio.choose('Change gum', patch)} />
              <label>
                <span>Tail Style</span>
                <select
                  aria-label="Tail Style"
                  value={visualSpec.tailStyle ?? 'auto'}
                  onchange={(e) => studio.choose('Change tail style', { tailStyle: e.currentTarget.value as CharacterVisualSpec['tailStyle'] })}
                >
                  {#each CHARACTER_SPECIES_OPTIONS.tailStyle as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
              <label>
                <span>Leg Stance</span>
                <select
                  aria-label="Leg Stance"
                  value={visualSpec.legStance ?? (resolveLowerBodyPlan(visualSpec) === 'digitigrade' ? 'digitigrade' : 'plantigrade')}
                  onchange={(e) => studio.choose('Change leg stance', { legStance: e.currentTarget.value as CharacterVisualSpec['legStance'] })}
                >
                  {#each CHARACTER_SPECIES_OPTIONS.legStance as opt (opt.id)}<option value={opt.id}>{opt.label}</option>{/each}
                </select>
              </label>
            </div>
            <h3>Character settings</h3>
            <div class="btn-strip" role="group" aria-label="Character body presets">
              {#each charPresets as cp (cp.label)}
                <button
                  type="button"
                  class="pill-btn"
                  onclick={() => {
                    studio.choose(
                      'Apply ' + cp.label,
                      { ...cp.spec, frameBlendPct: frameFor(cp.frame), chestContourPct: undefined, pectoralPct: undefined },
                      { bodyFrame: cp.frame },
                      preserveDefaults(adultExtensions, customAnatomy, palette),
                    );
                  }}
                >
                  {cp.label}
                </button>
              {/each}
            </div>

            <div class="two-col">
              <label>
                <span>Body frame</span>
                <select
                  aria-label="Body frame"
                  value={bodyFrame}
                  onchange={(e) => {
                    const frame = e.currentTarget.value as typeof bodyFrame;
                    studio.choose('Change frame', { frameBlendPct: frameFor(frame) }, { bodyFrame: frame });
                  }}
                >
                  <option value="neutral">Androgynous / Balanced</option>
                  <option value="feminine">Feminine</option>
                  <option value="masculine">Masculine</option>
                </select>
              </label>
              <label>
                <span>Chest profile</span>
                <select aria-label="Chest profile" value={visualSpec.chestStyle ?? 'balanced'} onchange={(e) => changeProfile(e.currentTarget.value)}>
                  <option value="flat">Flat / Pectoral</option>
                  <option value="balanced">Balanced</option>
                  <option value="subtle">Subtle</option>
                  <option value="developed">Developed / Full</option>
                  <option value="bound">Compressed</option>
                  <option value="post-top">Post top-surgery</option>
                </select>
              </label>
              <label>
                <span>Wear mode</span>
                <select
                  aria-label="Character wear mode"
                  value={dressState}
                  onchange={(e) => (dressState = e.currentTarget.value as typeof dressState)}
                >
                  <option value="clothed">Clothed</option>
                  <option value="basewear">Basewear</option>
                  {#if adultAddon}
                    <option value="uncensored">Figure (18+ Add-on)</option>
                  {/if}
                </select>
              </label>
              <label>
                <span>Art style</span>
                <select
                  aria-label="Art style"
                  value={art.id}
                  onchange={(e) => chooseArtStyle({ id: e.currentTarget.value as (typeof styleChoices)[number]['id'] })}
                >
                  {#each styleChoices as st (st.id)}
                    <option value={st.id}>{st.label}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Face / Anime Style</span>
                <select
                  aria-label="Face and anime style"
                  value={visualSpec.faceArchetype ?? 'auto'}
                  onchange={(e) => studio.edit('lifesim.look.faceArchetype', e.currentTarget.value)}
                >
                  {#each CHARACTER_FACE_OPTIONS.faceArchetype as fa (fa.id)}
                    <option value={fa.id}>{fa.label}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Skin tone</span>
                <select
                  aria-label="Skin tone"
                  value={visualSpec.skin ?? 'peach'}
                  onchange={(e) => studio.edit('lifesim.look.skin', e.currentTarget.value)}
                >
                  {#each CHARACTER_VISUAL_OPTIONS.skin as sk (sk.id)}
                    <option value={sk.id}>{sk.label}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Hair style</span>
                <select
                  aria-label="Hair style"
                  value={visualSpec.hairStyle ?? 'wavy'}
                  onchange={(e) => studio.edit('lifesim.look.hairStyle', e.currentTarget.value)}
                >
                  {#each CHARACTER_VISUAL_OPTIONS.hairStyle as hs (hs.id)}
                    <option value={hs.id}>{hs.label}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Hair color</span>
                <select
                  aria-label="Hair color"
                  value={visualSpec.hairColor ?? 'espresso'}
                  onchange={(e) => studio.edit('lifesim.look.hairColor', e.currentTarget.value)}
                >
                  {#each CHARACTER_VISUAL_OPTIONS.hairColor as hc (hc.id)}
                    <option value={hc.id}>{hc.label}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Facial hair</span>
                <select
                  aria-label="Facial hair"
                  value={visualSpec.facialHair ?? 'none'}
                  onchange={(e) => studio.edit('lifesim.look.facialHair', e.currentTarget.value)}
                >
                  {#each CHARACTER_VISUAL_OPTIONS.facialHair as fh (fh.id)}
                    <option value={fh.id}>{fh.label}</option>
                  {/each}
                </select>
              </label>
            </div>
            <NailFinishControls look={visualSpec} change={(field, value) => studio.edit('lifesim.look.' + field, value)} />

            <div class="two-col">
              <label>
                <span>Pronouns</span>
                <input
                  type="text"
                  aria-label="Character pronouns"
                  maxlength="40"
                  value={pronouns}
                  onchange={(e) => {
                    customAnatomy = preserveDefaults(adultExtensions, customAnatomy, palette);
                    visualSpec = independentLook(visualSpec, palette);
                    pronouns = e.currentTarget.value.trim();
                  }}
                />
              </label>
              <label>
                <span>Adult age <output>{age}</output></span>
                <input type="range" aria-label="Adult age" min="18" max="85" bind:value={age} />
              </label>
            </div>

            {#if installedAddons.length > 0}
              <div class="panel-box">
                <strong>Installed Edition Add-ons</strong>
                <div class="btn-strip">
                  {#each installedAddons as ea (ea.id)}
                    {#if ea.enabled}
                      <button
                        type="button"
                        class="pill-btn"
                        onclick={() => {
                          setEditionAddonEnabled(ea.id, false);
                          if (dressState === 'uncensored') dressState = 'basewear';
                        }}
                      >
                        Disable {ea.label}
                      </button>
                    {:else if !ea.ageGate}
                      <button type="button" class="pill-btn" onclick={() => setEditionAddonEnabled(ea.id, true)}>Enable {ea.label}</button>
                    {:else if pendingAddon === ea.id}
                      <button type="button" class="pill-btn" onclick={() => setEditionAddonEnabled(ea.id, true)}>
                        I confirm I am {ea.ageGate}+ — Enable {ea.label}
                      </button>
                      <button type="button" class="pill-btn" onclick={() => (pendingAddon = null)}>Cancel</button>
                    {:else}
                      <button type="button" class="pill-btn" onclick={() => (pendingAddon = ea.id)}>Enable {ea.label} ({ea.ageGate}+)…</button>
                    {/if}
                  {/each}
                </div>
              </div>
            {/if}

            {#if adultExtensions.length > 0}
              <AnatomyExtensionsPanel extensions={adultExtensions} values={customAnatomy} />
            {/if}

            {#if modAttachments.length > 0 || modAnimations.length > 0}
              <div class="panel-box">
                <strong>External 3D Mod Hooks ({modAttachments.length} meshes · {modAnimations.length} animations)</strong>
                <p>Animation clips are available in the Library alongside the built-in layers.</p>
                <button type="button" class="pill-btn" onclick={() => selectTab('library')}>Open animation library</button>
              </div>
            {/if}
          </div>
        {:else if activeTab === 'sequence'}
          <div class="panel-stack" data-observer-private>
            <StudioHistory />
            <div class="workspace-intro">
              <h3>Scene animation sequence</h3>
              <label class="inline-check">
                <input
                  type="checkbox"
                  checked={syncLooks}
                  onchange={(e) => {
                    stopSequence();
                    syncLooks = e.currentTarget.checked;
                  }}
                  disabled={!studio.track.available || studio.track.points.length < 2}
                /> Follow appearance timeline
              </label>
              <p>Save two looks in Character to fit their transitions to the total pose time. Stop returns to your starting view.</p>
              <label class="inline-check">
                <input
                  type="checkbox"
                  checked={seqTrack.loop}
                  onchange={(e) => editSequence('Loop sequence', $state.snapshot(seqTrack.keyframes), e.currentTarget.checked)}
                /> Loop sequence
              </label>
            </div>
            <div class="btn-strip">
              <label class="inline-num">Step sec <input type="number" min="0.2" max="60" step="0.1" bind:value={seqStepDuration} /></label>
              <button
                type="button"
                class="pill-btn"
                disabled={!validDuration(seqStepDuration) || seqTrack.keyframes.length >= maxSteps}
                onclick={addCurrentKeyframe}
              >
                + Add Current Pose Step
              </button>
              <button type="button" class="pill-btn" aria-pressed={seqPlaying} disabled={!seqTotal} onclick={toggleSeqPlay}>
                {seqPlaying ? 'Pause Sequence' : 'Play Sequence'}
              </button>
              <button type="button" class="pill-btn" disabled={!seqPreview && !seqPlaying} onclick={() => stopSequence()}>Stop sequence</button>
              {#if studio.track.preview === 'sequence'}<button type="button" class="pill-btn" onclick={() => stopSequence(true)}>
                  Keep appearance frame
                </button>{/if}
            </div>
            {#if seqTotal}
              <label class="seq-time">
                Sequence position · {seqTime.toFixed(2)} / {seqTotal.toFixed(2)} s
                <input
                  type="range"
                  min="0"
                  max={seqTotal}
                  step="0.01"
                  value={seqTime}
                  aria-label="Sequence position"
                  oninput={(e) => seekSequence(e.currentTarget.valueAsNumber)}
                />
              </label>
              <ol class="seq-list">
                {#each seqTrack.keyframes as kf, idx (kf.id)}
                  <li class:active={seqPreview && idx === seqActiveIndex}>
                    <button
                      type="button"
                      class="pill-btn"
                      aria-pressed={seqPreview && idx === seqActiveIndex}
                      onclick={() => seekSequence(seqTrack.keyframes.slice(0, idx).reduce((t, k) => t + k.durationSec, 0))}
                    >
                      {idx + 1}. {kf.label}
                    </button>
                    <label class="inline-num">
                      <input
                        type="number"
                        min="0.2"
                        max="60"
                        step="0.1"
                        value={kf.durationSec}
                        aria-label={'Pose ' + (idx + 1) + ' seconds'}
                        onchange={(e) => {
                          modifyStep(idx, e.currentTarget.valueAsNumber);
                          e.currentTarget.value = String(seqTrack.keyframes[idx]!.durationSec);
                        }}
                      /> s
                    </label>
                    <button
                      type="button"
                      class="pill-btn"
                      aria-label={'Move pose ' + (idx + 1) + ' earlier'}
                      disabled={!idx}
                      onclick={() => modifyStep(idx, 'earlier')}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      class="pill-btn"
                      aria-label={'Move pose ' + (idx + 1) + ' later'}
                      disabled={idx === seqTrack.keyframes.length - 1}
                      onclick={() => modifyStep(idx, 'later')}
                    >
                      ↓
                    </button>
                    <button type="button" class="pill-btn" onclick={() => modifyStep(idx, 'remove')}>Remove</button>
                  </li>
                {/each}
              </ol>
            {/if}
            <div class="btn-strip">
              <button type="button" class="pill-btn" onclick={() => exportSequence()}>Export JSON</button>
              <button
                type="button"
                class="pill-btn"
                disabled={!studio.track.points.length || !studio.track.available}
                onclick={() => exportSequence(true)}
              >
                Export with looks
              </button>
            </div>
            <small>
              Pose files replace steps. Combined files also replace looks. Exports include pose settings, speech and labels. Private appearance tracks
              stay local.
            </small>
            <textarea rows="5" aria-label="Sequence JSON" placeholder="Paste a pose or combined file here" bind:value={seqJsonDraft}></textarea>
            <button type="button" class="pill-btn" disabled={!seqJsonDraft.trim()} onclick={loadSequence}>Load JSON</button>
            {#if seqNote}<p role="status">{seqNote}</p>{/if}
          </div>
        {:else if activeTab === 'debug'}
          <div class="panel-stack">
            <div class="workspace-intro">
              <h3>Debug &amp; reproduce</h3>
              <p>Check the current skin and compare the numbers as you edit. Use Pin view for a visual comparison.</p>
            </div>
            <section class="review-panel" aria-label="Mesh checks">
              <div class="snapshot-heading">
                <h3>Mesh checks</h3>
                <div class="btn-strip">
                  <input
                    hidden
                    type="file"
                    accept=".json,application/json"
                    aria-label="Check file"
                    bind:this={checkFile}
                    onchange={(e) => openCheck(e.currentTarget)}
                  />
                  <button type="button" class="pill-btn" onclick={() => checkFile?.click()}>Open JSON</button>
                  <button type="button" class="pill-btn" onclick={checkMesh}>{lastCheck ? 'Update check' : 'Run check'}</button>
                </div>
              </div>
              {#if liveReview}
                <div class="review-line" class:warning={!!liveReview.issues.length}>
                  {liveReview.issues.join(' · ') || 'No folds detected · within budget'}
                </div>
                <table>
                  <thead><tr><th>Skin</th><th>Live</th><th>Last check</th></tr></thead>
                  <tbody>
                    <tr>
                      <th>Detail</th><td>{liveReview.level}{liveReview.far ? ' · far' : ''}</td><td>
                        {lastCheck ? lastCheck.metrics.level + (lastCheck.metrics.far ? ' · far' : '') : '—'}
                      </td>
                    </tr>
                    <tr><th>Folded faces</th><td>{liveReview.folded}</td><td>{lastCheck?.metrics.folded ?? '—'}</td></tr>
                    <tr>
                      <th>Extra triangles</th><td>{liveReview.triangles.toLocaleString()}</td><td>
                        {lastCheck?.metrics.triangles.toLocaleString() ?? '—'}
                      </td>
                    </tr>
                    <tr>
                      <th>Morph memory</th><td>{(liveReview.morphBytes / 1048576).toFixed(2)} MiB</td><td>
                        {lastCheck ? (lastCheck.metrics.morphBytes / 1048576).toFixed(2) + ' MiB' : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Budget for {liveReview.level} detail · {liveReview.triangleBudget.toLocaleString()} triangles and {liveReview.morphBudget / 1048576} MiB.
                  {liveReview.contactsEnabled ? '' : 'Contacts are off at this level.'}
                </p>
                {#if liveReview.far}<p class="warning">Distance has reduced detail. Move closer for surface checks.</p>{/if}
                {#if lastCheck && (lastCheck.metrics.level !== liveReview.level || lastCheck.metrics.far !== liveReview.far)}<p class="warning">
                    Detail changed since the last check. Match it before comparing counts.
                  </p>{/if}
                {#if liveReview.regions.length}
                  <details>
                    <summary>Live surface regions ({liveReview.regions.length})</summary>
                    <table>
                      <thead><tr><th>Region</th><th>Folds</th><th>Rise</th></tr></thead>
                      <tbody>
                        {#each liveReview.regions as row (row.id)}<tr>
                            <th>{row.id}</th><td>{row.folded}</td><td>{row.rise === null ? '—' : row.rise.toFixed(3) + ' mm'}</td>
                          </tr>{/each}
                      </tbody>
                    </table>
                    <p>A dash means the surface fit was unavailable.</p>
                  </details>
                {/if}
              {:else}<p>{hasMesh ? 'Waiting for a settled 3D model.' : 'Select a 3D skin view on the built-in model to check the mesh.'}</p>{/if}
              <p>Counts cover visible torso geometry before bone animation. Check motion, clothing and shading by eye.</p>
              {#if reviewMessage}<p role="status">{reviewMessage}</p>{/if}
              {#if lastCheck}
                <label>Test note<input aria-label="Test note" placeholder="What did you notice?" maxlength="600" bind:value={testNote} /></label>
                <div class="btn-strip">
                  <button type="button" class="pill-btn" onclick={saveCheck}>Save check JSON</button>
                  <button
                    type="button"
                    class="pill-btn"
                    onclick={() => {
                      debugJsonDraft = JSON.stringify(lastCheck?.snapshot, null, 2);
                      loadDebugSnapshot();
                      reviewMessage = debugStatus;
                    }}
                  >
                    Restore check
                  </button>
                </div>
                <p>Includes captured character settings, camera and note. Pinned images stay in this tab.</p>
              {/if}
            </section>
            <AnatomyTelemetryPanel {telemetry} />
            <section class="snapshot-panel" aria-label="Animation state snapshot">
              <div class="snapshot-heading">
                <div>
                  <h3>State snapshot</h3>
                  <p>Character, animation, camera, body ports, playback, and sequence · version 1</p>
                </div>
                <button type="button" class="pill-btn" onclick={() => captureDebugSnapshot()}>Capture current state</button>
              </div>
              <div class="btn-strip">
                <button type="button" class="pill-btn" onclick={copyDebugSnapshot}>Copy JSON</button>
                <button type="button" class="pill-btn" onclick={downloadDebugSnapshot}>Download JSON</button>
                <button type="button" class="pill-btn" disabled={!debugJsonDraft.trim()} onclick={loadDebugSnapshot}>Load JSON</button>
              </div>
              <label>
                <span>Animation state JSON</span>
                <textarea rows="14" aria-label="Animation state JSON" spellcheck="false" bind:value={debugJsonDraft}></textarea>
              </label>
              <p class="snapshot-status" role="status">{debugStatus}</p>
            </section>
          </div>
        {/if}
      </div>
    </section>
  </StudioWorkspace>
</main>

<style>
  .animation-lab {
    width: min(1560px, 100%);
    height: 100dvh;
    grid-template-rows: auto minmax(0, 1fr);
    margin: 0 auto;
    padding: clamp(0.75rem, 2vw, 1.5rem);
    box-sizing: border-box;
    display: grid;
    gap: 0.85rem;
    align-content: start;
  }
  .lab-header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 1rem;
  }
  .title-block {
    display: grid;
    gap: 0.12rem;
    min-width: 0;
  }
  .title-row,
  .header-actions,
  .preview-heading,
  .snapshot-heading {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  .title-row {
    flex-wrap: wrap;
  }
  .eyebrow,
  .live-state {
    font-size: 0.65rem;
    font-weight: 750;
    letter-spacing: 0.07em;
    text-transform: uppercase;
  }
  .transport {
    justify-content: flex-end;
    padding: 0.35rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
  }
  .transport-play {
    min-width: 4.6rem;
  }
  .speed-control {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    width: auto;
  }
  .speed-control > span {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .speed-control select {
    width: 5rem;
  }
  h1,
  h3,
  p {
    margin: 0;
  }
  h1 {
    font-size: clamp(1.5rem, 3vw, 2rem);
    line-height: 1.15;
  }
  h3 {
    font-size: 0.95rem;
  }
  p {
    color: var(--muted);
    line-height: 1.45;
  }
  a {
    color: var(--sodium);
    font-size: 0.78rem;
  }
  .btn-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .inline-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .pill-btn {
    flex: none;
    min-height: 2rem;
    padding: 0.34rem 0.65rem;
    font-size: 0.76rem;
    cursor: pointer;
    border-radius: 0.45rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: inherit;
  }
  .pill-btn[aria-pressed='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--sunken));
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .pill-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .preview,
  .controls {
    padding: 0.8rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    display: grid;
    gap: 0.7rem;
    min-width: 0;
  }

  .preview {
    grid-auto-rows: max-content;
  }
  .preview-heading,
  .snapshot-heading {
    justify-content: space-between;
    align-items: center;
  }
  .preview-heading > div {
    display: grid;
    gap: 0.12rem;
  }
  .preview-heading strong {
    font-size: 0.8rem;
    text-transform: capitalize;
  }
  .eyebrow {
    color: var(--muted);
  }
  .live-state {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    color: #6ee7b7;
  }
  .live-state::before {
    content: '';
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: currentColor;
    box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 12%, transparent);
  }
  .live-state.paused {
    color: var(--sodium);
  }
  .camera-strip {
    min-height: 2.24rem;
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 0.15rem;
    scrollbar-width: thin;
  }
  .preview :global(.rig3d-viewport) {
    height: clamp(18rem, calc(100dvh - 26.5rem), 38rem);
  }
  .inspection-tools {
    padding: 0.4rem 0.55rem;
  }
  .inspection-tools[open] {
    display: grid;
    gap: 0.55rem;
  }
  .inspection-tools summary {
    color: var(--muted);
  }
  .detail-readout {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem 0.85rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
    color: var(--muted);
    font-size: 0.7rem;
    font-variant-numeric: tabular-nums;
  }
  .detail-readout span {
    display: inline-flex;
    gap: 0.25rem;
  }
  .detail-readout strong {
    color: var(--ink);
    font-weight: 600;
  }
  .review-actions {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    flex-wrap: wrap;
    margin-left: auto;
  }
  .preview-heading .review-actions {
    display: flex;
    gap: 0.6rem;
  }
  .review-actions button {
    border-color: color-mix(in srgb, var(--sodium) 55%, var(--line));
    color: var(--sodium);
    font-weight: 700;
  }
  .detail-summary,
  .review-line {
    font-size: 0.8rem;
    color: #74e3be;
    font-variant-numeric: tabular-nums;
  }
  .detail-summary {
    text-transform: capitalize;
  }
  .review-panel {
    display: grid;
    gap: 0.65rem;
    padding: 0.8rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.65rem;
    min-width: 0;
  }
  .review-panel p {
    font-size: 0.78rem;
  }
  .review-panel table {
    border-collapse: collapse;
    font-size: 0.8rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
    width: 100%;
    table-layout: fixed;
    overflow-wrap: anywhere;
  }
  .review-panel th,
  .review-panel td {
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--line);
  }
  .review-panel th:first-child {
    text-align: left;
    width: 42%;
  }
  .review-panel th {
    color: var(--muted);
    font-weight: 600;
  }
  .warning,
  .review-panel p.warning {
    color: var(--sodium);
  }
  .controls :global(select),
  .controls :global(input[type='search']),
  .controls :global(input[type='text']),
  .review-panel input,
  .speed-control select {
    background: var(--sunken);
    color: var(--paper);
    border-radius: 0.48rem;
    border: 1px solid var(--line);
    min-height: 2.1rem;
    padding: 0.3rem 0.45rem;
    font-size: 0.8rem;
  }
  .controls :global(input[type='range']) {
    accent-color: var(--sodium);
  }
  .preview,
  .controls,
  .tab-panel {
    grid-template-columns: minmax(0, 1fr);
  }
  .tabs-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    border-bottom: 1px solid var(--line);
    padding-bottom: 0.55rem;
  }
  .tabs-bar button {
    flex: 1 1 auto;
    min-height: 2.25rem;
    padding: 0.34rem 0.52rem;
    font-size: 0.76rem;
    white-space: nowrap;
    cursor: pointer;
    border-radius: 0.45rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: inherit;
  }
  .tabs-bar button[aria-selected='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: #0b101b;
    font-weight: 700;
  }
  .subtabs-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding-bottom: 0.45rem;
    border-bottom: 1px dashed var(--line);
  }
  .subtabs-bar button {
    min-height: 1.85rem;
    padding: 0.22rem 0.65rem;
    font-size: 0.74rem;
    cursor: pointer;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: inherit;
  }
  .subtabs-bar button[aria-selected='true'] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 22%, var(--raised));
    font-weight: 600;
  }
  .tab-panel,
  .panel-stack,
  .panel-box,
  .workspace-intro {
    display: grid;
  }
  .tab-panel {
    min-width: 0;
  }
  .panel-stack {
    gap: 0.75rem;
  }
  .workspace-intro {
    gap: 0.18rem;
  }
  .workspace-intro p,
  .snapshot-heading p {
    font-size: 0.75rem;
  }
  .panel-box,
  .snapshot-panel {
    gap: 0.55rem;
    padding: 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
  }
  .snapshot-panel {
    display: grid;
    gap: 0.75rem;
  }
  .snapshot-heading > div {
    display: grid;
    gap: 0.2rem;
  }
  .snapshot-status {
    min-height: 1.2rem;
    font-size: 0.75rem;
  }
  .two-col {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.55rem 0.75rem;
  }
  .parts-grid {
    margin-top: 0.5rem;
    margin-bottom: 0.5rem;
  }
  label {
    display: grid;
    gap: 0.22rem;
    font-size: 0.78rem;
    min-width: 0;
  }
  label > span {
    display: flex;
    justify-content: space-between;
    gap: 0.45rem;
  }
  output {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  input,
  select,
  textarea {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  textarea {
    resize: vertical;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 0.72rem;
    line-height: 1.45;
  }
  .inline-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    width: auto;
  }
  .inline-check input {
    width: auto;
  }
  .inline-num {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    width: auto;
  }
  .inline-num input {
    width: 4.2rem;
  }
  .align-end {
    display: flex;
    align-items: end;
  }
  details {
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    padding: 0.5rem 0.65rem;
    background: var(--sunken);
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.82rem;
  }
  .seq-list {
    margin: 0;
    padding-left: 1.2rem;
    display: grid;
    gap: 0.35rem;
    font-size: 0.8rem;
  }
  .seq-time input {
    margin: 0;
  }
  .seq-time {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    padding: 0.65rem;
    display: grid;
    gap: 0.4rem;
    font-variant-numeric: tabular-nums;
  }
  .seq-list li {
    flex-wrap: wrap;
    overflow-wrap: anywhere;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .seq-list li.active {
    color: var(--sodium);
    font-weight: 700;
  }
  @media (min-width: 961px) {
    .tab-panel {
      overflow: auto;
      scrollbar-gutter: stable;
      padding-right: 0.42rem;
      overscroll-behavior: contain;
      align-content: start;
    }
    .camera-strip {
      flex-wrap: wrap;
    }
    .camera-strip .pill-btn {
      padding-inline: 0.4rem;
      flex: 1;
    }
  }
  @media (max-width: 960px) {
    .preview :global(.rig3d-viewport) {
      height: clamp(12rem, 29dvh, 15rem);
    }
  }
  .controls {
    min-height: 0;
    overflow: hidden;
    grid-template-rows: auto minmax(0, 1fr);
    align-self: stretch;
    max-height: none;
    position: static;
  }
  .controls:has(.subtabs-bar) {
    grid-template-rows: auto auto minmax(0, 1fr);
  }
  .tab-panel {
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    align-content: start;
  }
  .panel-stack {
    grid-template-columns: minmax(0, 1fr);
  }
  .panel-stack > * {
    min-width: 0;
  }
  @media (max-height: 800px) {
    .animation-lab {
      padding: 0.55rem 0.8rem;
      gap: 0.5rem;
    }
    .title-block {
      display: flex;
      gap: 1rem;
      align-items: center;
      flex-wrap: wrap;
    }
    h1 {
      font-size: 1.25rem;
    }
    .preview,
    .controls {
      padding: 0.55rem;
      gap: 0.45rem;
    }
  }
  @media (max-width: 960px) {
    .lab-header {
      grid-template-columns: auto 1fr;
      gap: 0.3rem;
    }
    .title-block a {
      font-size: 0.69rem;
    }
    .title-block {
      display: grid;
      gap: 0.12rem;
    }
    .animation-lab {
      gap: 0.36rem;
      padding: 0.35rem;
    }
    h1 {
      font-size: 1rem;
    }
    .transport {
      display: flex;
      gap: 0.28rem;
      flex-wrap: wrap;
      padding: 0.2rem;
    }
    .transport select {
      width: 4rem;
    }
    .transport .pill-btn {
      padding: 0.18rem 0.38rem;
      min-width: 0;
    }
    .tabs-bar {
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 0.28rem;
      padding-bottom: 0.2rem;
    }
    .tabs-bar::-webkit-scrollbar {
      display: none;
    }
    .tabs-bar button {
      flex: 0 0 auto;
      white-space: nowrap;
      padding-inline: 0.62rem;
      font-size: 0.78rem;
      min-height: 2.15rem;
    }
    .camera-strip {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 0.25rem;
    }
    .camera-strip::-webkit-scrollbar {
      display: none;
    }
    .camera-strip .pill-btn {
      flex: 0 0 auto;
      white-space: nowrap;
      padding: 0.2rem 0.5rem;
      font-size: 0.74rem;
    }
    .controls,
    .preview {
      padding: 0.34rem;
      gap: 0.28rem;
    }
    .animation-lab :global(.live-panel) {
      max-height: 54dvh;
      overflow-y: auto;
      scrollbar-width: none;
    }
    .animation-lab :global(.live-panel)::-webkit-scrollbar {
      display: none;
    }
    .animation-lab:has(.stage-tall) :global(.live-panel) {
      max-height: 68dvh;
    }
    .animation-lab:has(.stage-compact) :global(.live-panel) {
      max-height: 28dvh;
    }
    .preview :global(.rig3d-viewport),
    .preview :global(.pr-puppet-wrap.studio) {
      height: clamp(10.5rem, 27dvh, 17.5rem);
    }
    .preview :global(.rig3d-stage.flat2d .rig3d-viewport) {
      height: clamp(9.8rem, 24dvh, 15.5rem);
    }
    .preview.stage-tall :global(.rig3d-viewport),
    .preview.stage-tall :global(.pr-puppet-wrap.studio) {
      height: clamp(17rem, 54dvh, 30rem);
    }
    .preview.stage-compact :global(.rig3d-viewport),
    .preview.stage-compact :global(.pr-puppet-wrap.studio) {
      height: clamp(7rem, 16dvh, 10rem);
    }
    .stage-size-btn {
      display: inline-flex;
      padding: 0.16rem 0.45rem;
      font-size: 0.72rem;
    }
    .speed-control > span {
      display: none;
    }
  }
  .preview-heading-actions {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  @media (min-width: 961px) {
    .stage-size-btn {
      display: none;
    }
  }
  @media (max-width: 960px) and (max-height: 650px) {
    .preview .preview-heading {
      order: 2;
    }
    .preview .camera-strip {
      order: 1;
    }
    .preview :global(.rig3d-viewport),
    .preview :global(.pr-puppet-wrap.studio) {
      height: 9rem;
    }
  }
  @media (min-width: 961px) and (max-height: 700px) {
    .preview :global(.rig3d-viewport),
    .preview :global(.pr-puppet-wrap.studio) {
      height: clamp(14rem, calc(100dvh - 22.5rem), 19rem);
    }
    .camera-strip {
      flex-wrap: nowrap;
    }
    .preview .camera-strip .pill-btn {
      flex: 1 0 auto;
    }
  }
  @media (max-width: 960px) {
    .preview .camera-strip {
      order: 1;
    }
    .preview .inspection-tools {
      order: 2;
    }
    .tab-panel {
      padding-right: 3px;
    }
    .panel-stack :global(.shape-body) {
      padding: 0.48rem;
    }
  }
  @media (min-width: 961px) {
    .preview.pairing {
      grid-template-rows: auto minmax(0, 1fr);
    }
    .preview.pairing :global(.rig3d-stage) {
      flex: 1;
      min-height: 0;
      height: 100%;
    }
    .preview.pairing :global(.rig3d-viewport) {
      height: auto;
      flex: 1;
      min-height: 22rem;
    }
  }
  .soft-tissue-lab .hint {
    margin: 0.35rem 0 0;
    font-size: 0.85em;
    opacity: 0.85;
  }
  @media (max-width: 600px) {
    .animation-lab {
      padding: 0.65rem;
      gap: 0.65rem;
    }
    .lab-header {
      grid-template-columns: 1fr;
      gap: 0.55rem;
    }
    .transport {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      justify-content: stretch;
    }
    .speed-control {
      justify-content: center;
    }
    .speed-control select {
      width: 4.6rem;
    }
    .preview,
    .controls {
      padding: 0.55rem;
      gap: 0.55rem;
    }
    .tabs-bar button {
      font-size: clamp(0.62rem, 2.85vw, 0.76rem);
      min-height: 2.35rem;
    }
    .preview-heading {
      flex-wrap: wrap;
    }
    .preview-heading .live-state,
    .eyebrow {
      display: none;
    }
    .preview-heading .review-actions {
      gap: 0.35rem;
    }
    .detail-summary {
      font-size: 0.68rem;
    }
    .preview-heading strong {
      font-size: 0.74rem;
    }
    .snapshot-heading {
      display: grid;
    }
  }
  @media (max-width: 390px) {
    .speed-control > span {
      display: none;
    }
  }
  /* Keep the actor and editable rows on screen together in portrait. */
  @media (max-width: 600px) {
    .animation-lab { padding: .36rem; gap: .35rem; }
    .title-block { display:flex; justify-content:space-between; align-items:center; }
    .lab-header { gap:.3rem; }
    .transport {display:flex;flex-wrap:nowrap;overflow-x:auto;justify-content:start}
    .transport > * {flex:none; white-space:nowrap}
    .controls,.preview {padding:.35rem;gap:.28rem}
    .animation-lab :global(.live-panel) {max-height:clamp(9rem,38dvh,22rem)}
    .preview :global(.stage-toolbar) {flex-wrap:nowrap; overflow-x:auto}
    .preview :global(.stage-toolbar > *) {flex:none;white-space:nowrap}
    .preview :global(.rig3d-viewport) {height:clamp(8rem,22dvh,13rem);min-height:8rem;}
    .tab-panel { scroll-padding-top: 3.6rem; }
  }
</style>
