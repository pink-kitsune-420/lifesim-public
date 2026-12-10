<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    artStylePresets,
    BUILTIN_POSES,
    CHARACTER_BODY_OPTIONS,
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
    FURNITURE_PRESETS,
    createSceneTimelinePlayer,
    rig3DAnimationHooksOf,
    rig3DAttachmentHooksOf,
    subscribeRig3DModHooks,
    type AnatomyTelemetry,
    type BodyAnimationId,
    type BodyPartRotationOffsets,
    type FullAnimationInput,
    type FurnitureId,
    type GazeMode,
    type HandPoseId,
    type OralAnimationInput,
    type Rig3DCameraPreset,
    type Rig3DInstance,
    type Rig3DOrificeDefinition,
    type Rig3DOrificeInput,
    type Rig3DOrificeMetrics,
    type RigDebugOverlayOptions,
    type RigPlaybackOptions,
    type SceneAnimationTrack,
    type SceneKeyframe,
  } from '../lib/rig3d';
  import AnatomyExtensionsPanel from './AnatomyExtensionsPanel.svelte';
  import AnatomyTelemetryPanel from './AnatomyTelemetryPanel.svelte';
  import MakeupControls from './MakeupControls.svelte';
  import MultiOrificeControls, { type OrificeChoreographyPresetId } from './MultiOrificeControls.svelte';
  import OralAnimationControls from './OralAnimationControls.svelte';
  import StudioStage3D from './StudioStage3D.svelte';

  type LabTab = 'body' | 'hands' | 'eyes' | 'oral' | 'makeup' | 'character';

  let activeTab = $state<LabTab>('oral');
  let cameraMode = $state<Rig3DCameraPreset>('mouth');
  let initialYawDeg = $state(0);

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
    activeModAnimationId: null,
  });

  let playback = $state<RigPlaybackOptions>({ paused: false, speed: 1 });
  let debugOverlay = $state<RigDebugOverlayOptions>({ showBones: false, showMuscles: false, wireframe: false });
  let showTelemetry = $state(true);
  let telemetry = $state<AnatomyTelemetry | null>(null);
  let orificeDefinitions = $state<Rig3DOrificeDefinition[]>([]);
  let orificeInputs = $state<Record<string, Rig3DOrificeInput>>({});
  let orificeMetrics = $state<Record<string, Rig3DOrificeMetrics>>({});
  let selectedOrificeId = $state('mouth');
  let simultaneousOrifices = $state(true);
  let phaseOffsetChoreography = $state(false);
  let labRig: Rig3DInstance | null = null;
  let lastAppliedRig: Rig3DInstance | null = null;
  let lastOrificeRefreshMs = 0;
  let orificeSignature = '';
  const touchedOrificeIds = new Set<string>();

  const art = $derived(currentArtStyle());
  let modHookVersion = $state(0);
  const unsubModHooks = subscribeRig3DModHooks(() => {
    modHookVersion++;
  });
  const unsubEdition = onEditionChange(() => {
    modHookVersion++;
  });
  onDestroy(() => {
    unsubModHooks();
    unsubEdition();
  });

  const installedAddons = $derived.by(() => {
    void modHookVersion;
    return editionAddonsOf();
  });
  const adultAddon = $derived.by(() => {
    void modHookVersion;
    return activeEditionAddon(age);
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

  const palette = $derived(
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
  let seqActiveIndex = $state(0);
  const timelinePlayer = createSceneTimelinePlayer({ id: 'lab-sequence', title: 'Animation Sequence', loop: true, keyframes: [] });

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
    const step: SceneKeyframe = {
      id: `kf-${Date.now().toString(36)}`,
      label: `${animState.bodyLoop ?? 'idle'} · ${oralState.action ?? oralState.mode ?? 'auto'}`,
      durationSec: seqStepDuration,
      expression: expressionOverride,
      furnitureId,
      animation: structuredClone($state.snapshot(animState)),
      makeup: structuredClone($state.snapshot(makeupConfig)),
    };
    step.animation!.oral = structuredClone($state.snapshot(oralState));
    const nextKfs = [...seqTrack.keyframes, step];
    seqTrack = { ...seqTrack, keyframes: nextKfs };
    timelinePlayer.setTrack($state.snapshot(seqTrack));
  }

  function toggleSeqPlay() {
    if (seqPlaying) {
      seqPlaying = false;
      timelinePlayer.pause();
    } else if (seqTrack.keyframes.length > 0) {
      timelinePlayer.setTrack($state.snapshot(seqTrack));
      timelinePlayer.play(seqActiveIndex);
      seqPlaying = true;
    }
  }

  function refreshOrificeTelemetry(rig: Rig3DInstance) {
    const definitions = rig.getOrifices?.() ?? [];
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

  function focusOrifice(definition: Rig3DOrificeDefinition) {
    selectedOrificeId = definition.id;
    if (definition.defaultCameraPreset) cameraMode = definition.defaultCameraPreset;
    if (definition.defaultPoseId) animState = { ...animState, bodyLoop: definition.defaultPoseId };
    initialYawDeg = 0;
  }

  function handleFrameStep(dtSeconds: number, rig: Rig3DInstance) {
    labRig = rig;
    if (rig !== lastAppliedRig) {
      lastAppliedRig = rig;
      for (const id of touchedOrificeIds) {
        const input = orificeInputs[id];
        if (input) rig.setOrificeState?.(id, input);
      }
    }
    const now = performance.now();
    if (now - lastOrificeRefreshMs > 150) {
      lastOrificeRefreshMs = now;
      refreshOrificeTelemetry(rig);
    }
    if (!seqPlaying) return;
    const st = timelinePlayer.step(dtSeconds, rig);
    seqActiveIndex = st.activeIndex;
    if (!st.playing) seqPlaying = false;
  }

  const cameraButtons: { id: Rig3DCameraPreset; label: string }[] = [
    { id: 'full', label: 'Full' },
    { id: 'upper', label: 'Upper' },
    { id: 'lower', label: 'Lower' },
    { id: 'bust', label: 'Bust' },
    { id: 'hands', label: 'Hands' },
    { id: 'face', label: 'Face' },
    { id: 'mouth', label: 'Mouth' },
    { id: 'profile', label: 'Profile' },
    { id: 'perineal', label: 'Perineal' },
    { id: 'rear', label: 'Rear' },
  ];

  const bodyLoops: { id: BodyAnimationId; label: string }[] = [
    { id: 'idle', label: 'Idle' },
    { id: 'walk', label: 'Walk' },
    { id: 'dance', label: 'Dance' },
    { id: 'seated', label: 'Seated' },
    { id: 'leaning', label: 'Leaning' },
    { id: 'lying', label: 'Lying' },
    { id: 'kneeling', label: 'Kneeling' },
    { id: 'standing-wide', label: 'Wide Stance' },
    { id: 'kneeling-spread', label: 'Kneel Spread' },
    { id: 'lying-reclined', label: 'Reclined' },
    { id: 'all-fours', label: 'All Fours' },
    { id: 'talking', label: 'Talking' },
    { id: 'eating-drinking', label: 'Eat/Drink' },
    { id: 'reaching', label: 'Reach' },
    { id: 'stretching', label: 'Stretch' },
    { id: 'exercise', label: 'Exercise' },
    { id: 'pose-static', label: 'Static Pose' },
  ];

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
        heightPct: '101',
        buildPct: '103',
        chestPct: '100',
        shoulderPct: '104',
        waistPct: '96',
        hipPct: '106',
        bodyFatPct: '23',
        muscleTonePct: '48',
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
        buildPct: '106',
        chestPct: '122',
        shoulderPct: '92',
        waistPct: '84',
        hipPct: '124',
        bodyFatPct: '28',
        muscleTonePct: '34',
        facialHair: 'none',
      },
    },
    {
      label: 'Masc Athletic',
      frame: 'masculine' as const,
      pronouns: 'he/him',
      spec: {
        chestStyle: 'flat',
        heightPct: '108',
        buildPct: '110',
        chestPct: '104',
        shoulderPct: '120',
        waistPct: '90',
        hipPct: '94',
        bodyFatPct: '16',
        muscleTonePct: '78',
        facialHair: 'stubble',
      },
    },
    {
      label: 'Petite',
      frame: 'feminine' as const,
      pronouns: 'she/her',
      spec: {
        chestStyle: 'balanced',
        heightPct: '88',
        buildPct: '86',
        chestPct: '92',
        shoulderPct: '90',
        waistPct: '88',
        hipPct: '94',
        bodyFatPct: '20',
        muscleTonePct: '36',
        facialHair: 'none',
      },
    },
    {
      label: 'Tall Plus',
      frame: 'neutral' as const,
      pronouns: 'they/them',
      spec: {
        chestStyle: 'developed',
        heightPct: '112',
        buildPct: '124',
        chestPct: '118',
        shoulderPct: '112',
        waistPct: '116',
        hipPct: '122',
        bodyFatPct: '44',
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
</script>

<main class="animation-lab">
  <header>
    <div>
      <a
        href="./"
        onclick={(event) => {
          event.preventDefault();
          window.location.hash = '';
        }}
      >
        ← Back to LifeSim
      </a>
      <h1>Animation Lab</h1>
      <p>Full-anatomy 41-bone musculoskeletal, circulatory/perfusion, facial, eye, makeup, orifice, prop &amp; scene sandbox.</p>
    </div>
    <div class="header-actions">
      <button type="button" class="pill-btn" aria-pressed={!playback.paused} onclick={() => (playback = { ...playback, paused: !playback.paused })}>
        {playback.paused ? '▶ Play' : '⏸ Pause'}
      </button>
      <select
        aria-label="Playback speed"
        value={String(playback.speed ?? 1)}
        onchange={(e) => (playback = { ...playback, speed: Number(e.currentTarget.value) })}
      >
        <option value="0.25">0.25×</option>
        <option value="0.5">0.5×</option>
        <option value="1">1×</option>
        <option value="1.5">1.5×</option>
        <option value="2">2×</option>
      </select>
      <button type="button" class="pill-btn" onclick={resetAll}>Reset</button>
    </div>
  </header>

  <div class="toolbar-bar">
    <div class="btn-strip" role="group" aria-label="Lab camera preset">
      {#each cameraButtons as cam (cam.id)}
        <button
          type="button"
          class="pill-btn"
          aria-pressed={cameraMode === cam.id}
          onclick={() => {
            cameraMode = cam.id;
            if (cam.id === 'profile') initialYawDeg = 72;
            else if (cam.id === 'mouth' || cam.id === 'face' || cam.id === 'lower') initialYawDeg = 0;
            else initialYawDeg = -22;
          }}
        >
          {cam.label}
        </button>
      {/each}
    </div>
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
      <button type="button" class="pill-btn" aria-pressed={showTelemetry} onclick={() => (showTelemetry = !showTelemetry)}> Anatomy HUD </button>
    </div>
  </div>

  <div class="lab-layout">
    <section class="preview" aria-label="Animation preview">
      <StudioStage3D
        {palette}
        {pose}
        {cameraMode}
        {oralState}
        animationState={animState}
        {makeupConfig}
        {playback}
        {debugOverlay}
        {furnitureId}
        {expressionOverride}
        onTelemetry={(t) => (telemetry = t)}
        onFrameStep={handleFrameStep}
        {initialYawDeg}
        initialZoom={cameraMode === 'mouth' ? 1.05 : 1}
      />
      {#if showTelemetry}
        <AnatomyTelemetryPanel {telemetry} />
      {/if}
    </section>

    <section class="controls" aria-label="Animation controls">
      <div class="tabs-bar" role="tablist" aria-label="Animation control sections">
        <button type="button" role="tab" aria-selected={activeTab === 'body'} onclick={() => (activeTab = 'body')}>Body &amp; Poses</button>
        <button type="button" role="tab" aria-selected={activeTab === 'hands'} onclick={() => (activeTab = 'hands')}>Hands &amp; Props</button>
        <button type="button" role="tab" aria-selected={activeTab === 'eyes'} onclick={() => (activeTab = 'eyes')}>Eyes &amp; Face</button>
        <button type="button" role="tab" aria-selected={activeTab === 'oral'} onclick={() => (activeTab = 'oral')}>Oral &amp; Orifices</button>
        <button type="button" role="tab" aria-selected={activeTab === 'makeup'} onclick={() => (activeTab = 'makeup')}>Makeup</button>
        <button type="button" role="tab" aria-selected={activeTab === 'character'} onclick={() => (activeTab = 'character')}>
          Character &amp; Scene
        </button>
      </div>

      <div class="tab-panel" role="tabpanel">
        {#if activeTab === 'body'}
          <div class="panel-stack">
            <h3>Body Activity Loops</h3>
            <div class="btn-strip" role="group" aria-label="Body loop">
              {#each bodyLoops as b (b.id)}
                <button
                  type="button"
                  class="pill-btn"
                  aria-pressed={(animState.bodyLoop ?? 'idle') === b.id}
                  onclick={() => (animState = { ...animState, bodyLoop: b.id })}
                >
                  {b.label}
                </button>
              {/each}
            </div>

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
                    <option value={id}>{id}</option>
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
          <OralAnimationControls {oralState} onOralStateChange={handleOralStateChange} />
          <MultiOrificeControls
            definitions={orificeDefinitions}
            inputs={orificeInputs}
            metrics={orificeMetrics}
            selectedId={selectedOrificeId}
            simultaneous={simultaneousOrifices}
            phaseOffsets={phaseOffsetChoreography}
            onSelect={(id) => (selectedOrificeId = id)}
            onChange={updateOrifice}
            onSyncAll={syncAllOrifices}
            onResetAll={resetAllOrifices}
            onApplyPreset={applyOrificePreset}
            onModeChange={(enabled) => (simultaneousOrifices = enabled)}
            onPhaseOffsetsChange={(enabled) => (phaseOffsetChoreography = enabled)}
            onFocus={focusOrifice}
          />
        {:else if activeTab === 'makeup'}
          <MakeupControls makeup={makeupConfig} onChange={(next) => (makeupConfig = next)} />
        {:else if activeTab === 'character'}
          <div class="panel-stack">
            <h3>Modular Adult Character Builder</h3>
            <div class="btn-strip" role="group" aria-label="Character body presets">
              {#each charPresets as cp (cp.label)}
                <button
                  type="button"
                  class="pill-btn"
                  onclick={() => {
                    bodyFrame = cp.frame;
                    pronouns = cp.pronouns;
                    visualSpec = { ...visualSpec, ...cp.spec };
                  }}
                >
                  {cp.label}
                </button>
              {/each}
            </div>

            <div class="two-col">
              <label>
                <span>Body frame / gender</span>
                <select
                  aria-label="Body frame"
                  value={bodyFrame}
                  onchange={(e) => {
                    bodyFrame = e.currentTarget.value as typeof bodyFrame;
                    pronouns = bodyFrame === 'feminine' ? 'she/her' : bodyFrame === 'masculine' ? 'he/him' : 'they/them';
                  }}
                >
                  <option value="neutral">Androgynous / Balanced</option>
                  <option value="feminine">Feminine</option>
                  <option value="masculine">Masculine</option>
                </select>
              </label>
              <label>
                <span>Chest profile</span>
                <select
                  aria-label="Chest profile"
                  value={visualSpec.chestStyle ?? 'balanced'}
                  onchange={(e) => (visualSpec = { ...visualSpec, chestStyle: e.currentTarget.value })}
                >
                  <option value="flat">Flat / Pectoral</option>
                  <option value="balanced">Balanced</option>
                  <option value="developed">Developed / Full</option>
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
                <span>Skin tone</span>
                <select
                  aria-label="Skin tone"
                  value={visualSpec.skin ?? 'peach'}
                  onchange={(e) => (visualSpec = { ...visualSpec, skin: e.currentTarget.value })}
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
                  onchange={(e) => (visualSpec = { ...visualSpec, hairStyle: e.currentTarget.value })}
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
                  onchange={(e) => (visualSpec = { ...visualSpec, hairColor: e.currentTarget.value })}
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
                  onchange={(e) => (visualSpec = { ...visualSpec, facialHair: e.currentTarget.value })}
                >
                  {#each CHARACTER_VISUAL_OPTIONS.facialHair as fh (fh.id)}
                    <option value={fh.id}>{fh.label}</option>
                  {/each}
                </select>
              </label>
              <label>
                <span>Adult age <output>{age}</output></span>
                <input type="range" aria-label="Adult age" min="18" max="85" bind:value={age} />
              </label>
              <label>
                <span>Height <output>{visualSpec.heightPct ?? '100'}%</output></span>
                <input
                  type="range"
                  aria-label="Character height"
                  min="84"
                  max="116"
                  value={Number(visualSpec.heightPct ?? 100)}
                  oninput={(e) => (visualSpec = { ...visualSpec, heightPct: String(e.currentTarget.valueAsNumber) })}
                />
              </label>
              <label>
                <span>Chest size <output>{visualSpec.chestPct ?? '100'}%</output></span>
                <input
                  type="range"
                  aria-label="Chest size"
                  min="75"
                  max="135"
                  value={Number(visualSpec.chestPct ?? 100)}
                  oninput={(e) => (visualSpec = { ...visualSpec, chestPct: String(e.currentTarget.valueAsNumber) })}
                />
              </label>
              <label>
                <span>Body fat <output>{visualSpec.bodyFatPct ?? '24'}%</output></span>
                <input
                  type="range"
                  aria-label="Body fat"
                  min="8"
                  max="60"
                  value={Number(visualSpec.bodyFatPct ?? 24)}
                  oninput={(e) => (visualSpec = { ...visualSpec, bodyFatPct: String(e.currentTarget.valueAsNumber) })}
                />
              </label>
              <label>
                <span>Muscle tone <output>{visualSpec.muscleTonePct ?? '42'}%</output></span>
                <input
                  type="range"
                  aria-label="Muscle tone"
                  min="10"
                  max="95"
                  value={Number(visualSpec.muscleTonePct ?? 42)}
                  oninput={(e) => (visualSpec = { ...visualSpec, muscleTonePct: String(e.currentTarget.valueAsNumber) })}
                />
              </label>
              <label>
                <span>Hip width <output>{visualSpec.hipPct ?? '100'}%</output></span>
                <input
                  type="range"
                  aria-label="Hip width"
                  min="78"
                  max="132"
                  value={Number(visualSpec.hipPct ?? 100)}
                  oninput={(e) => (visualSpec = { ...visualSpec, hipPct: String(e.currentTarget.valueAsNumber) })}
                />
              </label>
            </div>

            {#if installedAddons.length > 0}
              <div class="panel-box">
                <strong>Installed Edition Add-ons</strong>
                <div class="btn-strip">
                  {#each installedAddons as ea (ea.id)}
                    <button
                      type="button"
                      class="pill-btn"
                      aria-pressed={isEditionAddonEnabled(ea.id)}
                      onclick={() => {
                        const nextEnabled = !isEditionAddonEnabled(ea.id);
                        setEditionAddonEnabled(ea.id, nextEnabled);
                        if (nextEnabled && age >= 18) dressState = 'uncensored';
                        else if (!nextEnabled && dressState === 'uncensored') dressState = 'basewear';
                      }}
                    >
                      {ea.label} ({isEditionAddonEnabled(ea.id) ? 'Enabled' : 'Disabled'})
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            {#if adultExtensions.length > 0}
              <AnatomyExtensionsPanel extensions={adultExtensions} values={customAnatomy} onChange={(next) => (customAnatomy = next)} />
            {/if}

            {#if modAttachments.length > 0 || modAnimations.length > 0}
              <div class="panel-box">
                <strong>External 3D Mod Hooks ({modAttachments.length} meshes · {modAnimations.length} animations)</strong>
                <div class="btn-strip">
                  {#each modAnimations as ma (ma.id)}
                    <button
                      type="button"
                      class="pill-btn"
                      aria-pressed={animState.activeModAnimationId === ma.id}
                      onclick={() =>
                        (animState = {
                          ...animState,
                          activeModAnimationId: animState.activeModAnimationId === ma.id ? null : ma.id,
                        })}
                    >
                      {ma.label}
                    </button>
                  {/each}
                </div>
              </div>
            {/if}

            <h3>Scene Animation Sequence</h3>
            <div class="btn-strip">
              <label class="inline-num">
                <span>Step sec</span>
                <input type="number" min="0.5" max="15" step="0.5" bind:value={seqStepDuration} />
              </label>
              <button type="button" class="pill-btn" onclick={addCurrentKeyframe}>+ Add Current Pose Step</button>
              <button type="button" class="pill-btn" aria-pressed={seqPlaying} disabled={seqTrack.keyframes.length === 0} onclick={toggleSeqPlay}>
                {seqPlaying ? 'Pause Sequence' : 'Play Sequence'}
              </button>
              <button type="button" class="pill-btn" onclick={() => (seqJsonDraft = JSON.stringify($state.snapshot(seqTrack), null, 2))}>
                Export JSON
              </button>
            </div>
            {#if seqTrack.keyframes.length > 0}
              <ol class="seq-list">
                {#each seqTrack.keyframes as kf, idx (kf.id)}
                  <li class:active={seqPlaying && idx === seqActiveIndex}>
                    <span>{idx + 1}. {kf.label} ({kf.durationSec}s)</span>
                    <button
                      type="button"
                      class="pill-btn"
                      onclick={() => {
                        seqTrack = { ...seqTrack, keyframes: seqTrack.keyframes.filter((x) => x.id !== kf.id) };
                        timelinePlayer.setTrack($state.snapshot(seqTrack));
                      }}
                    >
                      Remove
                    </button>
                  </li>
                {/each}
              </ol>
            {/if}
            {#if seqJsonDraft}
              <textarea rows="4" aria-label="Sequence JSON" bind:value={seqJsonDraft}></textarea>
              <button
                type="button"
                class="pill-btn"
                onclick={() => {
                  try {
                    const parsed = JSON.parse(seqJsonDraft) as SceneAnimationTrack;
                    if (Array.isArray(parsed.keyframes)) {
                      seqTrack = parsed;
                      timelinePlayer.setTrack(parsed);
                    }
                  } catch {
                    // Ignore invalid JSON
                  }
                }}
              >
                Load JSON
              </button>
            {/if}
          </div>
        {/if}
      </div>
    </section>
  </div>
</main>

<style>
  .animation-lab {
    width: min(1280px, 100%);
    min-height: 100dvh;
    margin: 0 auto;
    padding: clamp(0.85rem, 2.5vw, 1.75rem);
    box-sizing: border-box;
    display: grid;
    gap: 0.9rem;
    align-content: start;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.85rem;
  }
  .header-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }
  h1,
  h3,
  p {
    margin-top: 0;
  }
  h1 {
    margin: 0.3rem 0;
    font-size: clamp(1.6rem, 3.6vw, 2.2rem);
  }
  h3 {
    margin-bottom: 0.2rem;
    font-size: 0.95rem;
  }
  p {
    color: var(--muted);
    line-height: 1.45;
    margin-bottom: 0;
  }
  a {
    color: var(--sodium);
  }
  .toolbar-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem;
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
    padding: 0.36rem 0.68rem;
    font-size: 0.78rem;
    cursor: pointer;
    border-radius: 0.45rem;
    border: 1px solid var(--line);
    background: var(--sunken);
    color: inherit;
  }
  .pill-btn[aria-pressed='true'] {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .lab-layout {
    display: grid;
    grid-template-columns: minmax(0, 1.28fr) minmax(20rem, 0.95fr);
    gap: 1rem;
    align-items: start;
  }
  .preview,
  .controls {
    padding: 0.9rem;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--raised);
    display: grid;
    gap: 0.75rem;
    min-width: 0;
  }
  .preview :global(.rig3d-viewport) {
    height: min(60dvh, 36rem);
  }
  .tabs-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    border-bottom: 1px solid var(--line);
    padding-bottom: 0.55rem;
  }
  .tabs-bar button {
    flex: none;
    padding: 0.38rem 0.7rem;
    font-size: 0.8rem;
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
  .panel-stack {
    display: grid;
    gap: 0.75rem;
  }
  .panel-box {
    display: grid;
    gap: 0.45rem;
    padding: 0.55rem;
    border: 1px solid var(--line);
    border-radius: 0.45rem;
    background: var(--sunken);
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
  .seq-list li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }
  .seq-list li.active {
    color: var(--sodium);
    font-weight: 700;
  }
  @media (max-width: 860px) {
    .lab-layout {
      grid-template-columns: 1fr;
    }
    .preview :global(.rig3d-viewport) {
      height: min(48dvh, 28rem);
    }
  }
</style>
