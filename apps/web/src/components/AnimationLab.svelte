<script lang="ts">
  import PuppetAnimator from './PuppetAnimator.svelte';
  import { defaultPuppetKeys, type PuppetKey } from '../lib/scene2d/puppet-timeline';
  let puppetCanvas = $state<HTMLCanvasElement>();
  let puppetKeys = $state<PuppetKey[]>(defaultPuppetKeys());

  import * as THREE from 'three';
  import { readSequence, writeSequence, readSceneTrack, validDuration, maxSteps } from '../lib/rig3d/scene-file';
  import { alignRigToFurniture } from '../lib/rig3d';
  import StudioWorkspace from './StudioWorkspace.svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import {
    BUILTIN_POSES,
    CHARACTER_BODY_OPTIONS,
    CHARACTER_FACE_OPTIONS,
    CHARACTER_SPECIES_OPTIONS,
    CHARACTER_VISUAL_OPTIONS,
    SPECIES_COAT_TYPES,
    activeEditionAddon,
    anatomyExtensionsOf,
    artStyleForCharacter,
    editionAddonsOf,
    identityAnatomyOf,
    isAdultHooksAllowed,
    isEditionAddonEnabled,
    onEditionChange,
    resolveCharacterStyle,
    resolveModularHair,
    rigPaletteFromVisualSpec,
    setEditionAddonEnabled,
    visualSpecFromCharacter,
    type CharacterVisualSpec,
    type MakeupConfig,
    type MeasurementUnit,
    type PoseId,
  } from '@lifesim/bundled';
  import { session } from '../lib/session.svelte';
  import { currentArtStyle } from '../lib/art-style.svelte';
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
    type BodyAnimationId,
    type BodyPartRotationOffsets,
    setDqsWeight,
    setLegIkEnabled,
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
  import { PairSession } from '../lib/studio/pair-session.svelte';
  import { canPairFigure, pairPalettes, type Partner } from '../lib/rig3d/pair-preview';
  import { createStudio } from '../lib/studio/session.svelte';
  import { timed } from '../lib/studio/profile';
  import { onOuterwearChange, onAnatomyChange } from '@lifesim/bundled';
  import CharacterEditorTabs from './character/CharacterEditorTabs.svelte';
  import type { CharacterEditorTabId } from '../lib/studio/sections';
  import { loadMeasureUnit } from '../lib/units';
  import { independentLook, preserveDefaults } from '../lib/body-shape';

  import { type OrificeChoreographyPresetId } from './MultiOrificeControls.svelte';
  import { type FluidTouchToolId, type FluidProfileOption } from './FluidTouchControls.svelte';
  import ModHudOverlay from './ModHudOverlay.svelte';
  import SkinMarks from './SkinMarks.svelte';
  let markTool = $state<SkinMarks>();
  let marking = $state(false);
  import StudioStage3D from './StudioStage3D.svelte';
  import { FRAMINGS, framingsFor } from '../lib/studio/framing';
  import LabPosesTab from './lab/LabPosesTab.svelte';
  import LabInteractionsTab from './lab/LabInteractionsTab.svelte';
  import LabScenePairTab from './lab/LabScenePairTab.svelte';
  import LabDebugTab from './lab/LabDebugTab.svelte';
  import { createLabDrawerDefaults, downloadLabJson, LAB_PRIMARY_TABS, type LabTab } from './lab/lab-helpers';

  const primaryTabs = LAB_PRIMARY_TABS;
  let showDevTools = $state(false);
  let resetMenuOpen = $state(false);
  // Keep each drawer open across edits and tab changes. Advanced toggles the whole set.
  const drawerDefaults = createLabDrawerDefaults;
  let drawers = $state(drawerDefaults(false));
  const showAdvanced = $derived(Object.values(drawers).every(Boolean));
  let stageSize = $state<'normal' | 'tall' | 'compact'>('normal');
  function cycleStageSize() {
    stageSize = stageSize === 'normal' ? 'tall' : stageSize === 'tall' ? 'compact' : 'normal';
  }
  const visibleTabs = $derived(primaryTabs.filter((t) => !t.devOnly || showDevTools));
  let stage = $state<StudioStage3D>();
  let pair = $state.raw<PairSession | null>(null);
  let partner = $state<Partner>('Rowan');
  let pairError = $state('');
  let saveBridgeNotice = $state('');
  function loadFromActiveSave() {
    const g = session.game;
    if (!g) {
      saveBridgeNotice = 'Start or load a life first to import your active character.';
      return;
    }
    const spec = visualSpecFromCharacter(g.player);
    const idProf = identityAnatomyOf(g, g.player.id);
    visualSpec = { ...visualSpec, ...spec };
    bodyFrame = idProf.bodyFrame === 'feminine' || idProf.bodyFrame === 'masculine' ? idProf.bodyFrame : 'neutral';
    age = g.player.age;
    customAnatomy = { ...(idProf.customAnatomy ?? {}) };
    makeupConfig = spec.makeupStyle ? { style: spec.makeupStyle } : { style: 'none' };
    saveBridgeNotice = `Loaded ${g.player.name} from active save.`;
    debugStatus = saveBridgeNotice;
  }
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
    const extraEntries = Object.entries(preset.extraActors ?? {}).filter(([, spec]) => !!spec);
    const targetCount = Math.max(2, Math.floor(preset.actorCount ?? 2 + extraEntries.length));
    const supplied = Math.max(2, Math.min(targetCount, 2 + extraEntries.length));
    const session = new PairSession(partner, true, supplied);
    try {
      const palA = buildActor(preset.actorA, 'A');
      const palB = buildActor(preset.actorB, 'B');
      const extraPals: ReturnType<typeof rigPaletteFromVisualSpec>[] = [];
      for (const [slotId, spec] of extraEntries) {
        if (!spec) continue;
        extraPals.push(buildActor(spec, slotId));
        session.setExtraActor(slotId, {
          x: spec.x ?? 0,
          y: spec.y ?? 0,
          z: spec.z ?? 640,
          turn: spec.turn ?? 0,
          scale: spec.scale ?? 1,
          motion: spec.motion ?? 'squat-stand',
          allow: false,
        });
      }
      const allPals: [typeof palA, typeof palB, ...(typeof palA)[]] = [palA, palB, ...extraPals];
      if (!allPals.every((p) => canPairFigure(p))) throw Error('Preset actors are not eligible for figure pair preview.');
      if (targetCount >= 3) session.setActorCount(targetCount);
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
      case 'ArrowLeft':
        target = (index + tabs.length - 1) % tabs.length;
        break;
      case 'ArrowRight':
        target = (index + 1) % tabs.length;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs[target]?.focus();
    tabs[target]?.click();
  }
  let activeTab = $state<LabTab>('poses');
  let charEditorTab = $state<CharacterEditorTabId>('species');
  let charMeasureUnit = $state<MeasurementUnit>(loadMeasureUnit());
  let charShowFine = $state(false);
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
  let beforeScope = $state<Rig3DCameraPreset>('lower');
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
  const cameraRoute = $derived(
    interiorScopeActive && digestiveRoute && selectedOrificeId === 'mouth'
      ? outletAvailable && extendRoute
        ? 'digestive-outlet-study'
        : 'digestive-study'
      : selectedOrificeId,
  );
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
  let limbSide = $state<'self-left' | 'self-right'>('self-right');
  let limbMode = $state<'fingers' | 'fist' | 'forearm'>('fingers');
  let handReports = $state<ReturnType<NonNullable<Rig3DInstance['getPortFingers']>>>([]);
  function addHand() {
    if (!adultAddon || !isAdultHooksAllowed(age) || !inspectionIds.includes(selectedOrificeId)) return;
    if (sceneData.ports.some((p) => p.hands?.some((h) => h.source === limbSide))) {
      sceneMessage = 'Release that hand before assigning a new target.';
      return;
    }
    let port = sceneData.ports.find((p) => p.portId === selectedOrificeId);
    if (!port) {
      sceneData.ports.push({ portId: selectedOrificeId });
      port = sceneData.ports.at(-1)!;
    }
    port.hands = [...(port.hands ?? []), { source: limbSide, limb: limbMode, fingerCount: 1, spread: 'together', depthMm: 0, adultOnly: true }];
    setScene();
  }
  function editHand(portId: string, hand: Rig3DPortSceneHand, change: Partial<Rig3DPortSceneHand>) {
    Object.assign(hand, change);
    if (!sceneActive || !labRig || !adultAddon || !isAdultHooksAllowed(age) || !updatePortSceneHand(labRig, { ...$state.snapshot(hand), portId }))
      setScene();
  }
  function removeHand(portId: string, i: number) {
    const port = sceneData.ports.find((p) => p.portId === portId);
    port?.hands?.splice(i, 1);
    if (!port?.hands?.length && !port?.objects?.length && !port?.contacts?.length)
      sceneData.ports = sceneData.ports.filter((p) => p.portId !== portId);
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
  onMount(() => {
    const host = window as unknown as {
      __lifesimLabProbe?: {
        setDqsWeight: (w: number) => void;
        setLegIkEnabled: (v: boolean) => void;
        stopPair: () => void;
        setCameraView: (opts: { yawDeg?: number; pitchDeg?: number; zoom?: number }) => Promise<void>;
        applyActivityGraph: (
          graphId: string,
          opts?: {
            actorCount?: number;
            paused?: boolean;
            allowA?: boolean;
            allowB?: boolean;
            scaleA?: number;
            scaleB?: number;
            heightPctA?: number;
            heightPctB?: number;
            yawDeg?: number;
            pitchDeg?: number;
            zoom?: number;
          },
        ) => Promise<boolean>;
        startGroupPreview: (opts: {
          actorCount?: number;
          scaleA?: number;
          scaleB?: number;
          speciesA?: string;
          speciesB?: string;
          furniture?: import('../lib/rig3d/choreography').FurnitureKind;
          values?: Record<string, number | string>;
          extras?: Array<{
            id: string;
            partner?: 'Rowan' | 'Alex' | 'Match';
            x?: number;
            y?: number;
            z?: number;
            turn?: number;
            scale?: number;
            motion?: string;
            allow?: boolean;
          }>;
          allowA?: boolean;
          allowB?: boolean;
          yawDeg?: number;
          pitchDeg?: number;
          zoom?: number;
          paused?: boolean;
        }) => Promise<void>;
        setState: (opts: {
          bodyLoop?: BodyAnimationId;
          poseId?: PoseId;
          furnitureId?: FurnitureId;
          speciesModel?: string;
          bottomStyle?: string;
          topStyle?: string;
          shoeStyle?: string;
          /** Any other part of how the character looks. */
          look?: Partial<CharacterVisualSpec>;
          expression?: string;
          face?: Partial<NonNullable<FullAnimationInput['face']>>;
          eyes?: Partial<NonNullable<FullAnimationInput['eyes']>>;
          oral?: Partial<OralAnimationInput>;
          yawDeg?: number;
          pitchDeg?: number;
          zoom?: number;
          paused?: boolean;
        }) => Promise<void>;
      };
    };
    host.__lifesimLabProbe = {
      setDqsWeight,
      setLegIkEnabled,
      stopPair: () => stopPair(),
      setCameraView: async (opts) => {
        if (!stage) return;
        const view = stage.readView();
        await stage.restoreView(
          {
            ...view,
            ...(opts.yawDeg !== undefined ? { yaw: opts.yawDeg } : {}),
            ...(opts.pitchDeg !== undefined ? { pitch: opts.pitchDeg } : {}),
            ...(opts.zoom !== undefined ? { zoom: opts.zoom } : {}),
          },
          true,
        );
      },
      applyActivityGraph: async (graphId, opts) => {
        if (!stage) return false;
        const { choreographyDirector } = await import('../lib/rig3d/choreography');
        const plan = choreographyDirector.instantiate(graphId, {
          actorCount: opts?.actorCount,
          actorAge: Math.max(18, age),
          includeAdult: !!adultAddon && age >= 18,
        });
        if (!plan) return false;
        stopPair();
        const baseSpec = $state.snapshot(visualSpec);
        const [palA, palB] = pairPalettes(baseSpec, Math.max(18, age), bodyFrame, partner);
        const specA =
          opts?.heightPctA !== undefined
            ? rigPaletteFromVisualSpec(
                { ...baseSpec, heightPct: String(opts.heightPctA), topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
                { actorId: 'pair-A', age: Math.max(18, age), bodyFrame, dressState: 'clothed' },
              )
            : palA;
        const specB =
          opts?.heightPctB !== undefined
            ? rigPaletteFromVisualSpec(
                { ...baseSpec, heightPct: String(opts.heightPctB), topStyle: 'tee', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
                { actorId: 'pair-B', age: Math.max(18, age), bodyFrame: 'neutral', dressState: 'clothed' },
              )
            : palB;
        const session = new PairSession(partner, false);
        const ok = choreographyDirector.applyToSession(session, graphId, {
          actorCount: opts?.actorCount,
          actorAge: Math.max(18, age),
          includeAdult: !!adultAddon && age >= 18,
        });
        if (!ok) return false;
        if (opts?.scaleA !== undefined) session.scaleA = opts.scaleA;
        if (opts?.scaleB !== undefined) session.scaleB = opts.scaleB;
        if (opts?.allowA !== undefined) session.allowA = opts.allowA;
        if (opts?.allowB !== undefined) session.allowB = opts.allowB;
        if (opts?.paused !== undefined) session.paused = opts.paused;
        stage.startPair(session, [
          { ...specA, top: '#147d87', topAccent: '#185664' },
          { ...specB, top: '#ce613f', topAccent: '#88352c' },
        ]);
        pair = session;
        await tick();
        if (stage && (opts?.yawDeg !== undefined || opts?.pitchDeg !== undefined || opts?.zoom !== undefined)) {
          const view = stage.readView();
          await stage.restoreView(
            {
              ...view,
              ...(opts.yawDeg !== undefined ? { yaw: opts.yawDeg } : {}),
              ...(opts.pitchDeg !== undefined ? { pitch: opts.pitchDeg } : {}),
              ...(opts.zoom !== undefined ? { zoom: opts.zoom } : {}),
            },
            true,
          );
        }
        return true;
      },
      startGroupPreview: async (opts) => {
        if (!stage) return;
        stopPair();
        const baseSpec = $state.snapshot(visualSpec);
        const [palA, palB] = pairPalettes(baseSpec, Math.max(18, age), bodyFrame, partner);
        const specA = opts.speciesA
          ? rigPaletteFromVisualSpec(
              {
                ...baseSpec,
                speciesModel: opts.speciesA as CharacterVisualSpec['speciesModel'],
                topStyle: 'tee',
                bottomStyle: 'shorts',
                shoeStyle: 'sneakers',
              },
              { actorId: 'pair-A', age: Math.max(18, age), bodyFrame, dressState: 'clothed' },
            )
          : palA;
        const specB = opts.speciesB
          ? rigPaletteFromVisualSpec(
              {
                ...baseSpec,
                speciesModel: opts.speciesB as CharacterVisualSpec['speciesModel'],
                topStyle: 'tee',
                bottomStyle: 'shorts',
                shoeStyle: 'sneakers',
              },
              { actorId: 'pair-B', age: Math.max(18, age), bodyFrame: 'neutral', dressState: 'clothed' },
            )
          : palB;
        const session = new PairSession(partner, false);
        const n = Math.max(2, Math.floor(opts.actorCount ?? 2));
        session.setActorCount(n);
        if (opts.scaleA !== undefined) session.scaleA = opts.scaleA;
        if (opts.scaleB !== undefined) session.scaleB = opts.scaleB;
        if (opts.furniture) session.furniture = opts.furniture;
        if (opts.allowA !== undefined) session.allowA = opts.allowA;
        if (opts.allowB !== undefined) session.allowB = opts.allowB;
        if (opts.values) session.doc.setMany(opts.values, 'Probe group layout');
        for (const ext of opts.extras ?? []) session.setExtraActor(ext.id, ext);
        if (opts.paused !== undefined) session.paused = opts.paused;
        stage.startPair(session, [
          { ...specA, top: '#147d87', topAccent: '#185664' },
          { ...specB, top: '#ce613f', topAccent: '#88352c' },
        ]);
        pair = session;
        await tick();
        if (stage && (opts.yawDeg !== undefined || opts.pitchDeg !== undefined || opts.zoom !== undefined)) {
          const view = stage.readView();
          await stage.restoreView({
            ...view,
            ...(opts.yawDeg !== undefined ? { yaw: opts.yawDeg } : {}),
            ...(opts.pitchDeg !== undefined ? { pitch: opts.pitchDeg } : {}),
            ...(opts.zoom !== undefined ? { zoom: opts.zoom } : {}),
          });
        }
      },
      setState: async (opts) => {
        const specPatch: Partial<CharacterVisualSpec> = { ...opts.look };
        if (opts.speciesModel !== undefined) specPatch.speciesModel = opts.speciesModel as CharacterVisualSpec['speciesModel'];
        if (opts.bottomStyle !== undefined) specPatch.bottomStyle = opts.bottomStyle as CharacterVisualSpec['bottomStyle'];
        if (opts.topStyle !== undefined) specPatch.topStyle = opts.topStyle as CharacterVisualSpec['topStyle'];
        if (opts.shoeStyle !== undefined) specPatch.shoeStyle = opts.shoeStyle as CharacterVisualSpec['shoeStyle'];
        if (Object.keys(specPatch).length > 0) visualSpec = { ...visualSpec, ...specPatch };
        if (opts.furnitureId !== undefined) furnitureId = opts.furnitureId;
        if (opts.poseId !== undefined) {
          poseId = opts.poseId;
          animState = { ...animState, bodyLoop: opts.bodyLoop ?? 'pose-static', activeModAnimationId: null };
        } else if (opts.bodyLoop !== undefined) {
          animState = { ...animState, bodyLoop: opts.bodyLoop, activeModAnimationId: null };
        }
        if (opts.expression !== undefined) expressionOverride = opts.expression;
        if (opts.face) animState = { ...animState, face: { ...animState.face, ...opts.face } };
        if (opts.eyes) animState = { ...animState, eyes: { ...animState.eyes, ...opts.eyes } };
        if (opts.oral) oralState = { ...oralState, ...opts.oral };
        if (opts.paused !== undefined) playback = { ...playback, paused: opts.paused };
        await tick();
        if (stage && (opts.yawDeg !== undefined || opts.pitchDeg !== undefined || opts.zoom !== undefined)) {
          const view = stage.readView();
          await stage.restoreView({
            ...view,
            ...(opts.yawDeg !== undefined ? { yaw: opts.yawDeg } : {}),
            ...(opts.pitchDeg !== undefined ? { pitch: opts.pitchDeg } : {}),
            ...(opts.zoom !== undefined ? { zoom: opts.zoom } : {}),
          });
        }
      },
    };
  });
  onDestroy(() => {
    delete (window as unknown as { __lifesimLabProbe?: unknown }).__lifesimLabProbe;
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
    else if (preset === 'side-body') initialYawDeg = 0;
    else if (preset === 'mouth' || preset === 'face' || preset === 'lower' || preset === 'feet') initialYawDeg = 0;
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
    if (!previewId || pair || activeTab !== 'poses') return animState;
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
    if (tab !== 'scene') stopPair();
    pendingAddon = null;
    if (activeTab === 'poses' && tab !== activeTab) stopSequence();
    if (activeTab === 'character' && tab !== activeTab) studio.track.finish();
    activeTab = tab;

    if (tab === 'debug' && !debugJsonDraft) captureDebugSnapshot('Snapshot captured. Edit the JSON or load it to reproduce this state.');
    if (labRig && (tab === 'interactions' || tab === 'debug')) {
      refreshOrificeTelemetry(labRig);
      refreshFluidTelemetry(labRig);
      if (tab === 'debug') stage?.scanSkin();
    }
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

  const downloadJson = downloadLabJson;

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
      if (next.age !== undefined && (!Number.isFinite(next.age) || next.age < 18 || next.age > 85)) {
        debugStatus = 'Could not load this JSON: 18+ adult age required (must be between 18 and 85).';
        return;
      }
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
      probeLight: false,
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
      speechText: undefined,
      motionDriver: 'both',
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
    motionRhythmUi = 1;
    motionIntensityUi = 1;
    motionPhaseDegUi = 0;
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
    outletAvailable = !!(
      adultAddon &&
      rig.adultContactsAllowed &&
      rig.getPorts?.().some((p) => p.adultOnly && p.spec.digestiveOutlet && p.spec.canal.closedEnd && p.status === 'ready')
    );
    if (!outletAvailable || !digestiveRoute || !interiorScopeActive || selectedOrificeId !== 'mouth') extendRoute = false;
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
    handReports = sceneActive ? (rig.getPortFingers?.() ?? []) : [];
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
    if (now - lastOrificeRefreshMs > 150 && (activeTab === 'interactions' || activeTab === 'debug' || showDevTools)) {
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
  const labFramings = $derived(framingsFor(FRAMINGS, !!adultAddon || showDevTools));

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

  const speciesResetSpec = {
    lowerBody: 'auto',
    headMorph: 'auto',
    armPairs: 'auto',
    wingPairs: 'auto',
    wingMount: 'auto',
    surfaceMedium: 'auto',
    coatHex: '',
    markingHex: '',
    markingPattern: 'auto' as const,
  } as const;
  function coatPresetSpec(speciesId: keyof typeof SPECIES_COAT_TYPES, coatTypeId: string) {
    const t = SPECIES_COAT_TYPES[speciesId]?.find((c) => c.id === coatTypeId);
    if (!t) return { coatColor: 'species-palette' as const, coatHex: '', markingHex: '', markingPattern: 'auto' as const };
    return {
      coatColor: 'species-palette' as const,
      coatHex: t.base,
      markingHex: t.accent,
      markingPattern: (t.pattern ?? 'auto') as CharacterVisualSpec['markingPattern'],
    };
  }
  const speciesPresets = [
    {
      label: 'Human',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'human' as const,
        coatColor: 'match-skin' as const,
        tailStyle: 'auto' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Kemonomimi',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'kemonomimi' as const,
        coatColor: 'match-skin' as const,
        tailStyle: 'auto' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Anthro Wolf',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'anthro-canine' as const,
        ...coatPresetSpec('anthro-canine', 'timber'),
        tailStyle: 'canine-bushy' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Anthro Cat',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'anthro-feline' as const,
        ...coatPresetSpec('anthro-feline', 'ginger'),
        tailStyle: 'feline-slender' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Anthro Horse',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'anthro-equine' as const,
        ...coatPresetSpec('anthro-equine', 'chestnut'),
        tailStyle: 'equine-flowing' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Anthro Dragon',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'dragonkin' as const,
        ...coatPresetSpec('dragonkin', 'emerald'),
        tailStyle: 'draconic-ridged' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Anthro Bunny',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'anthro-lagomorph' as const,
        ...coatPresetSpec('anthro-lagomorph', 'white'),
        tailStyle: 'lagomorph-fluffy' as const,
        legStance: 'auto' as const,
      },
    },
    {
      label: 'Synthetic Android',
      spec: {
        ...speciesResetSpec,
        speciesModel: 'synthetic-android' as const,
        coatColor: 'match-skin' as const,
        tailStyle: 'none' as const,
        legStance: 'auto' as const,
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
        <a href="#creator-studio">Creator Hub ↗</a>
        <a href="#scene-studio">2D Scene Studio ↗</a>
        <button
          type="button"
          class="pill-btn"
          data-testid="lab-load-active-save"
          disabled={!session.game}
          title={session.game
            ? `Import ${session.game.player.name} from the active save`
            : 'Start or load a life first to import your active character'}
          onclick={loadFromActiveSave}
        >
          Load from Active Save
        </button>
      </div>
      {#if saveBridgeNotice}<p class="save-bridge-note" role="status">{saveBridgeNotice}</p>{/if}
    </div>
    {#if activeTab !== 'puppet'}<div class="header-actions transport" role="group" aria-label="Animation playback">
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
          <button type="button" class="pill-btn" onclick={() => pair?.release(true)} disabled={!pair.canRelease} title="Release both actors">
            Release
          </button>
        {:else}
          <details class="reset-menu" bind:open={resetMenuOpen}>
            <summary class="pill-btn" title="Reset the pose, clean fluids, or both">Reset</summary>
            <div class="reset-items" role="group" aria-label="Reset">
              <button
                type="button"
                class="pill-btn"
                onclick={() => {
                  resetAll();
                  resetMenuOpen = false;
                }}
              >
                Reset pose
              </button>
              <button
                type="button"
                class="pill-btn"
                onclick={() => {
                  cleanAllFluids();
                  resetMenuOpen = false;
                }}
              >
                Clean fluids
              </button>
              <button
                type="button"
                class="pill-btn"
                onclick={() => {
                  resetAll();
                  cleanAllFluids();
                  resetMenuOpen = false;
                }}
              >
                Reset all
              </button>
            </div>
          </details>
        {/if}
        <button
          type="button"
          class="pill-btn"
          aria-pressed={showAdvanced}
          title="Expand or collapse advanced control drawers"
          onclick={() => (drawers = drawerDefaults(!showAdvanced))}
        >
          Advanced
        </button>
        <button
          type="button"
          class="pill-btn"
          aria-pressed={showDevTools}
          title="Show mesh diagnostics and debug telemetry"
          onclick={() => {
            showDevTools = !showDevTools;
            if (!showDevTools && activeTab === 'debug') {
              selectTab('poses');
            }
          }}
        >
          Dev tools
        </button>
      </div>{/if}
  </header>

  <StudioWorkspace page={activeTab} editing={activeTab === 'character'} openEditor={() => selectTab('character')}>
    {#snippet viewport()}
      {#if activeTab === 'puppet'}<canvas
          class="puppet-stage"
          data-testid="puppet-stage"
          width="640"
          height="800"
          aria-label="Puppet preview"
          bind:this={puppetCanvas}
        ></canvas>{:else}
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
          <div style="position:relative;flex:1;min-height:0;display:flex;flex-direction:column;">
            <StudioStage3D
              bind:this={stage}
              reviewMode="lab"
              onSkinPoint={marking && activeTab === 'character' && markTool ? (p) => markTool?.place(p) : undefined}
              onMatchCamera={focusCamera}
              framings={pair ? undefined : labFramings}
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
              onTelemetry={(t) => {
                if (activeTab === 'interactions' || activeTab === 'poses' || activeTab === 'debug' || showDevTools) telemetry = t;
              }}
              onAnatomyStats={(stats, detail, quality) => {
                if (activeTab === 'interactions' || activeTab === 'debug' || showDevTools) {
                  anatomyStats = stats;
                  detailState = detail;
                  meshQuality = quality;
                }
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
        </section>{/if}
    {/snippet}
    <section class="controls" aria-label="Animation controls">
      <div class="tabs-bar" role="tablist" aria-label="Animation control sections">
        {#each visibleTabs as tab (tab.id)}
          {@const selected = activeTab === tab.id}
          <button
            type="button"
            id={'lab-group-' + tab.id}
            role="tab"
            aria-label={tab.label}
            aria-controls="lab-panel"
            aria-selected={selected}
            tabindex={selected ? 0 : -1}
            onkeydown={navigateTabs}
            onclick={() => selectTab(tab.id)}
          >
            {tab.label}
          </button>
        {/each}
      </div>
      <div class="tab-panel" data-studio-scroll role="tabpanel" id="lab-panel" aria-labelledby={'lab-group-' + activeTab} bind:this={tabPanel}>
        {#if activeTab === 'puppet'}
          {@const playerId = session.game?.player.id}
          {@const savedStyle = session.game && playerId ? resolveCharacterStyle(session.game, playerId) : null}
          {@const puppetArt = session.game && playerId ? artStyleForCharacter(session.game, playerId, art) : art}
          <PuppetAnimator
            canvas={puppetCanvas}
            bind:keys={puppetKeys}
            name={session.game?.player.name ?? 'Puppet'}
            {palette}
            style={puppetArt}
            regularDesign={savedStyle?.regular2D ?? null}
            chibiLook={savedStyle?.chibi2D ?? null}
          />
        {:else if activeTab === 'poses'}
          <LabPosesTab
            bind:drawers
            {poseStrip}
            {animationCatalog}
            {activeAnimationIds}
            {selectAnimation}
            onHoverPreview={(id) => (previewId = id)}
            bind:autoFrameOnPoseSelect
            bind:motionRhythmUi
            bind:motionIntensityUi
            bind:motionPhaseDegUi
            bind:animState
            bind:poseId
            bind:furnitureId
            bind:expressionOverride
            {poseEntries}
            {addonOralEntries}
            {bodyPartSliders}
            {updateBodyPart}
            {handPoses}
            {propKinds}
            {updateProp}
            {oralState}
            onOralStateChange={handleOralStateChange}
            {oralFluid}
            {spitOnce}
            paused={!!transport.paused}
            {mouthOwnerNotice}
            showExtendedOral={!!adultAddon}
            {seqTrack}
            {seqTotal}
            {seqTime}
            {seqPlaying}
            {seqPreview}
            {seqActiveIndex}
            {seqNote}
            bind:seqJsonDraft
            bind:seqStepDuration
            bind:syncLooks
            trackAvailable={studio.track.available}
            trackPointsCount={studio.track.points.length}
            onStopSequence={stopSequence}
            onEditSequence={editSequence}
            onAddCurrentKeyframe={addCurrentKeyframe}
            onToggleSeqPlay={toggleSeqPlay}
            onSeekSequence={seekSequence}
            onModifyStep={modifyStep}
            onExportSequence={exportSequence}
            onLoadSequence={loadSequence}
          />
        {:else if activeTab === 'interactions'}
          <LabInteractionsTab
            bind:drawers
            viewportInspect={!pair}
            {orificeDefinitions}
            {orificeInputs}
            {orificeMetrics}
            bind:selectedOrificeId
            {inspectionIds}
            bind:cameraMode
            {trackingShots}
            {focusCamera}
            bind:simultaneousOrifices
            bind:phaseOffsetChoreography
            extendedControls={!!adultAddon}
            {mouthOwnerNotice}
            {updateOrifice}
            {syncAllOrifices}
            {resetAllOrifices}
            {applyOrificePreset}
            {focusOrifice}
            {adultExtensions}
            {customAnatomy}
            {fluidMode}
            {fluidTool}
            {touchToolMode}
            {fluidTypeId}
            {fluidBrushRadiusMm}
            {fluidEmissionIntensity}
            {fluidViscosityOverride}
            {baseFluidProfiles}
            {fluidReservoirs}
            {portLabels}
            {fluidActiveTexels}
            {setFluidMode}
            onToolChange={(tool) => (fluidTool = tool)}
            onToggleViewportTool={(active) => (touchToolMode = active)}
            onFluidTypeChange={(id) => (fluidTypeId = id)}
            onBrushRadiusChange={(mm) => (fluidBrushRadiusMm = mm)}
            onEmissionIntensityChange={(pct) => (fluidEmissionIntensity = pct)}
            onViscosityOverrideChange={(val) => (fluidViscosityOverride = val)}
            {fillFluidPort}
            {drainFluidPort}
            {toggleFluidPortLeak}
            {pulseFluidRelease}
            {cleanAllFluids}
            applyDefaultFluidRegion={(regionId) => applyDefaultFluidRegion(regionId as 'mouth' | 'upper' | 'lower')}
            bind:inspectionSettings
            bind:debugOverlay
            bind:interiorScopeActive
            bind:beforeScope
            bind:digestiveRoute
            bind:extendRoute
            {outletAvailable}
            bind:interiorDepthMm
            {inspectionDepth}
            bind:interiorLookYawDeg
            bind:interiorLookPitchDeg
            bind:interiorFovDeg
            bind:interiorLightLumens
            {sceneData}
            {addObject}
            {adjustObject}
            {softTissue}
            {setSoftTissue}
            {softRegions}
            {skinTryouts}
            {tryoutSkinContact}
            {clearSkinTryouts}
            {skinContactStatus}
            bind:contactObject
            bind:pinnedSolids
            {contactObjectKinds}
            {contactObjectSites}
            {sidePressMm}
            {setSidePress}
            bind:objectKind
            {objectProfiles}
            {clearScene}
            {adultAddon}
            {age}
            {isAdultHooksAllowed}
            bind:limbSide
            bind:limbMode
            {addHand}
            {handReports}
            {editHand}
            {removeHand}
            {removeObject}
            bind:sceneText
            {loadScene}
            {sceneMessage}
          />
        {:else if activeTab === 'scene'}
          <LabScenePairTab
            bind:drawers
            {pair}
            bind:inspectionSettings
            {stopPair}
            {pairPreferredActionId}
            {addonBodyEntries}
            {addonOralEntries}
            {pairTestPresets}
            {launchPairPreset}
            bind:partner
            {age}
            {startPair}
            {adultAddon}
            {palette}
            bind:savedFigure
            {pairError}
          />
        {:else if activeTab === 'character'}
          <CharacterEditorTabs
            look={visualSpec}
            {palette}
            extensions={adultExtensions}
            {customAnatomy}
            onCustomAnatomyChange={(next) => (customAnatomy = next)}
            {bodyFrame}
            bind:activeTab={charEditorTab}
            bind:measureUnit={charMeasureUnit}
            bind:showFineProportions={charShowFine}
            {makeupConfig}
            onMakeupChange={(next) => (makeupConfig = next)}
            {dressState}
            onDressStateChange={(next) => (dressState = next)}
            adultAddonEnabled={!!adultAddon}
            installedAddons={installedAddons.map((ea) => ({ addon: ea, enabled: ea.enabled }))}
            onAddonToggled={(id, enabled) => {
              const addon = installedAddons.find((entry) => entry.id === id);
              if (!addon?.extraWearModes?.some((mode) => mode.dressState === 'uncensored')) return;
              if (!enabled && dressState === 'uncensored') dressState = 'basewear';
              if (enabled && isAdultHooksAllowed(age) && dressState === 'clothed') dressState = 'uncensored';
            }}
            {pronouns}
            onPronounsChange={(next) => (pronouns = next)}
            {age}
            onAgeChange={(next) => (age = next)}
            onIndependentLook={() => (visualSpec = independentLook(visualSpec, palette))}
            modAttachmentsCount={modAttachments.length}
            modAnimationsCount={modAnimations.length}
            onOpenLibrary={() => selectTab('poses')}
            onFocusCamera={focusCamera}
            bind:markTool
            bind:marking
            showSwatches={false}
          ></CharacterEditorTabs>
        {:else if activeTab === 'debug'}
          <LabDebugTab
            bind:checkFile
            {openCheck}
            {checkMesh}
            {lastCheck}
            {liveReview}
            {hasMesh}
            bind:reviewMessage
            bind:testNote
            {saveCheck}
            bind:debugJsonDraft
            {loadDebugSnapshot}
            {debugStatus}
            {telemetry}
            {captureDebugSnapshot}
            {copyDebugSnapshot}
            {downloadDebugSnapshot}
            onSwitch2D={() => {
              stage?.setRendererKind('drawing');
              saveBridgeNotice = 'Switched to 2D Puppet & Sprite Parity mode.';
            }}
          />
        {/if}
      </div>
    </section>
  </StudioWorkspace>
</main>

<style>
  .puppet-stage {
    display: block;
    margin: auto;
    width: 100%;
    height: min(68dvh, 740px);
    object-fit: contain;
    min-width: 0;
    background: radial-gradient(ellipse at center, #414e65, #181e2a);
    border-radius: 1rem;
  }
  @media (max-width: 960px) {
    .puppet-stage {
      height: 34dvh;
    }
  }
  .save-bridge-note {
    margin: 0.2rem 0 0;
    font-size: 0.72rem;
    color: var(--good);
  }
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
  .tab-panel :global(.snapshot-heading) {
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
  p {
    margin: 0;
  }
  h1 {
    font-size: clamp(1.5rem, 3vw, 2rem);
    line-height: 1.15;
  }
  p {
    color: var(--muted);
    line-height: 1.45;
  }
  a {
    color: var(--sodium);
    font-size: 0.78rem;
  }
  .btn-strip,
  .tab-panel :global(.btn-strip) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .tab-panel :global(.inline-check) {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    cursor: pointer;
  }
  .pill-btn,
  .tab-panel :global(.pill-btn) {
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
  .pill-btn[aria-pressed='true'],
  .tab-panel :global(.pill-btn[aria-pressed='true']) {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 12%, var(--sunken));
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .pill-btn:disabled,
  .tab-panel :global(.pill-btn:disabled) {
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
  .tab-panel :global(.snapshot-heading) {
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
  .tab-panel :global(.review-line) {
    font-size: 0.8rem;
    color: #74e3be;
    font-variant-numeric: tabular-nums;
  }
  .detail-summary {
    text-transform: capitalize;
  }
  .tab-panel :global(.review-panel) {
    display: grid;
    gap: 0.65rem;
    padding: 0.8rem;
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.65rem;
    min-width: 0;
  }
  .tab-panel :global(.review-panel p) {
    font-size: 0.78rem;
  }
  .tab-panel :global(.review-panel table) {
    border-collapse: collapse;
    font-size: 0.8rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
    width: 100%;
    table-layout: fixed;
    overflow-wrap: anywhere;
  }
  .tab-panel :global(.review-panel th),
  .tab-panel :global(.review-panel td) {
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--line);
  }
  .tab-panel :global(.review-panel th:first-child) {
    text-align: left;
    width: 42%;
  }
  .tab-panel :global(.review-panel th) {
    color: var(--muted);
    font-weight: 600;
  }
  .warning,
  .tab-panel :global(.review-panel p.warning),
  .tab-panel :global(.warning) {
    color: var(--sodium);
  }
  .controls :global(select),
  .controls :global(input[type='search']),
  .controls :global(input[type='text']),
  .tab-panel :global(.review-panel input),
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
  .tab-panel,
  .tab-panel :global(.panel-stack),
  .tab-panel :global(.panel-box),
  .tab-panel :global(.workspace-intro) {
    display: grid;
  }
  .tab-panel {
    min-width: 0;
  }
  .tab-panel :global(.panel-stack) {
    gap: 0.75rem;
    grid-template-columns: minmax(0, 1fr);
  }
  .tab-panel :global(.panel-stack > *) {
    min-width: 0;
  }
  .tab-panel :global(.workspace-intro) {
    gap: 0.18rem;
  }
  .tab-panel :global(.workspace-intro p),
  .tab-panel :global(.snapshot-heading p) {
    font-size: 0.75rem;
  }
  .tab-panel :global(.panel-box),
  .tab-panel :global(.snapshot-panel) {
    gap: 0.55rem;
    padding: 0.65rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
  }
  .tab-panel :global(.snapshot-panel) {
    display: grid;
    gap: 0.75rem;
  }
  .tab-panel :global(.snapshot-heading) {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.55rem;
  }
  .tab-panel :global(.snapshot-heading > div) {
    display: grid;
    gap: 0.2rem;
  }
  .tab-panel :global(.snapshot-status) {
    min-height: 1.2rem;
    font-size: 0.75rem;
  }
  .tab-panel :global(.two-col) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.55rem 0.75rem;
  }
  .tab-panel :global(.parts-grid) {
    margin-top: 0.5rem;
    margin-bottom: 0.5rem;
  }
  .tab-panel :global(.lab-adv) {
    display: grid;
    gap: 0.55rem;
  }
  .tab-panel :global(.lab-adv-body) {
    padding-top: 0.25rem;
  }
  .tab-panel :global(h3) {
    margin: 0;
    font-size: 0.95rem;
  }
  .tab-panel :global(p) {
    margin: 0;
    color: var(--muted);
    line-height: 1.45;
  }
  label,
  .tab-panel :global(:where(label:not(.active-filter):not(.inline-check):not(.inline-num))) {
    display: grid;
    gap: 0.22rem;
    font-size: 0.78rem;
    min-width: 0;
  }
  .tab-panel :global(label > span) {
    display: flex;
    justify-content: space-between;
    gap: 0.45rem;
  }
  .tab-panel :global(output) {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .tab-panel :global(:where(input:not([type='checkbox']):not([type='radio']))),
  select,
  .tab-panel :global(select),
  .tab-panel :global(textarea) {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }
  .tab-panel :global(textarea) {
    resize: vertical;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    font-size: 0.72rem;
    line-height: 1.45;
  }
  .tab-panel :global(.inline-check) {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    width: auto;
  }
  .tab-panel :global(.inline-check input) {
    width: auto;
  }
  .tab-panel :global(.inline-num) {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    width: auto;
  }
  .tab-panel :global(.inline-num input) {
    width: 4.2rem;
  }
  .tab-panel :global(.align-end) {
    display: flex;
    align-items: end;
  }
  details,
  .tab-panel :global(details) {
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    padding: 0.5rem 0.65rem;
    background: var(--sunken);
  }
  summary,
  .tab-panel :global(summary) {
    cursor: pointer;
    font-weight: 600;
    font-size: 0.82rem;
  }
  .tab-panel :global(.seq-list) {
    margin: 0;
    padding-left: 1.2rem;
    display: grid;
    gap: 0.35rem;
    font-size: 0.8rem;
  }
  .tab-panel :global(.seq-time input) {
    margin: 0;
  }
  .tab-panel :global(.seq-time) {
    background: var(--sunken);
    border: 1px solid var(--line);
    border-radius: 0.55rem;
    padding: 0.65rem;
    display: grid;
    gap: 0.4rem;
    font-variant-numeric: tabular-nums;
  }
  .tab-panel :global(.seq-list li) {
    flex-wrap: wrap;
    overflow-wrap: anywhere;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .tab-panel :global(.seq-list li.active) {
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
  .tab-panel {
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
    align-content: start;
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
      padding: 0.24rem 0.48rem;
      min-height: 36px;
      min-width: 0;
    }
    .tabs-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 0.28rem;
      padding-bottom: 0.2rem;
    }
    .tabs-bar::-webkit-scrollbar {
      display: none;
    }
    .tabs-bar button {
      flex: 1 1 auto;
      white-space: nowrap;
      padding-inline: 0.4rem;
      font-size: 0.78rem;
      min-height: 36px;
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
    .animation-lab:has(:global([data-compare-modes='open'])) :global(.live-panel) {
      max-height: 78dvh;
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
    .preview :global(.rig3d-viewport),
    .preview :global(.pr-puppet-wrap.studio) {
      height: 14.5rem;
    }
    .tabs-bar {
      display: flex;
      flex-wrap: wrap;
      overflow-x: visible;
      gap: 0.25rem;
    }
    .tabs-bar button {
      flex: 1 1 auto;
      min-height: 36px;
      padding: 0.28rem 0.5rem;
    }
  }
  @media (min-width: 961px) and (max-height: 700px) {
    .preview :global(.rig3d-viewport),
    .preview :global(.pr-puppet-wrap.studio) {
      height: clamp(14rem, calc(100dvh - 22.5rem), 19rem);
    }
  }
  @media (max-width: 960px) {
    .preview .inspection-tools {
      order: 2;
    }
    .tab-panel {
      padding-right: 3px;
    }
    .tab-panel :global(.panel-stack .shape-body) {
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
  .tab-panel :global(.soft-tissue-lab .hint) {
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
    .tab-panel :global(.snapshot-heading) {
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
    .animation-lab {
      padding: 0.36rem;
      gap: 0.35rem;
    }
    .title-block {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .lab-header {
      gap: 0.3rem;
    }
    .transport {
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      justify-content: start;
    }
    .transport > * {
      flex: none;
      white-space: nowrap;
    }
    .controls,
    .preview {
      padding: 0.35rem;
      gap: 0.28rem;
    }
    .animation-lab :global(.live-panel) {
      max-height: clamp(9rem, 38dvh, 22rem);
    }
    .preview :global(.stage-toolbar) {
      flex-wrap: nowrap;
      overflow-x: auto;
    }
    /* The clothing tools need the width for themselves. */
    .preview :global(.stage-toolbar:has(.direct-tools.wide)) {
      flex-wrap: wrap;
    }
    .preview :global(.stage-toolbar > .direct-tools.wide) {
      flex: 1 1 100%;
    }
    /* While they are open, the person and the settings below share what is left. */
    .preview :global(.direct-tools.wide + .compare-bar) {
      display: none;
    }
    .animation-lab:has(:global(.direct-tools.wide)) .tabs-bar {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .animation-lab:has(:global(.direct-tools.wide)) .tabs-bar button {
      flex: none;
    }
    .preview :global(.stage-toolbar > *) {
      flex: none;
      white-space: nowrap;
    }
    .preview :global(.rig3d-viewport) {
      height: clamp(14.5rem, 33dvh, 17.5rem);
      min-height: 14.5rem;
    }
    .tab-panel {
      scroll-padding-top: 3.6rem;
    }
  }
  .reset-menu {
    position: relative;
  }
  .reset-menu > summary {
    list-style: none;
    cursor: pointer;
  }
  .reset-menu > summary::-webkit-details-marker {
    display: none;
  }
  .reset-menu > summary::after {
    content: ' ▾';
  }
  .reset-items {
    position: absolute;
    z-index: 20;
    top: calc(100% + 0.3rem);
    right: 0;
    display: grid;
    gap: 0.3rem;
    min-width: 9.5rem;
    padding: 0.4rem;
    border: 1px solid var(--line, #34515a);
    border-radius: 0.6rem;
    background: var(--raised, #1a2230);
    box-shadow: 0 8px 24px #0008;
  }
</style>
