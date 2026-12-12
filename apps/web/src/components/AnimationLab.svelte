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
    type SurfaceBulgeReport,
    bulgeVerdict,
    type Rig3DCameraPreset,
    type Rig3DDetailState,
    type Rig3DInstance,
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
  } from '../lib/rig3d';
  import AnatomyExtensionsPanel from './AnatomyExtensionsPanel.svelte';
  import AnatomyTelemetryPanel from './AnatomyTelemetryPanel.svelte';
  import AnimationLibrary from './AnimationLibrary.svelte';
  import MakeupControls from './MakeupControls.svelte';
  import MultiOrificeControls, { type OrificeChoreographyPresetId } from './MultiOrificeControls.svelte';
  import OralAnimationControls from './OralAnimationControls.svelte';
  import StudioStage3D from './StudioStage3D.svelte';

  type LabTab = 'library' | 'body' | 'hands' | 'eyes' | 'oral' | 'orifices' | 'makeup' | 'character' | 'sequence' | 'debug';

  let activeTab = $state<LabTab>('library');
  let cameraMode = $state<Rig3DCameraPreset>('full');
  let initialYawDeg = $state(-22);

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
  let telemetry = $state<AnatomyTelemetry | null>(null);
  let anatomyStats = $state<Rig3DAnatomyFrameStats | null>(null);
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
  let selectedOrificeId = $state('mouth');
  let simultaneousOrifices = $state(false);
  let phaseOffsetChoreography = $state(false);
  let debugJsonDraft = $state('');
  let debugStatus = $state('Capture a snapshot to inspect, share, or restore the current lab state.');
  let labRig: Rig3DInstance | null = null;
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
  let armsBeforeSqueeze: { l: number | undefined; r: number | undefined } | null = null;
  function setSidePress(mm: number) {
    const on = mm > 0;
    if (on && !armsBeforeSqueeze) {
      const bp = animState.bodyParts ?? {};
      armsBeforeSqueeze = { l: bp.lArmSpread, r: bp.rArmSpread };
      animState = {
        ...animState,
        bodyParts: {
          ...bp,
          lArmSpread: Math.max(bp.lArmSpread ?? 0, SQUEEZE_ARM_SPREAD_DEG),
          rArmSpread: Math.max(bp.rArmSpread ?? 0, SQUEEZE_ARM_SPREAD_DEG),
        },
      };
    } else if (!on && armsBeforeSqueeze) {
      const { l, r } = armsBeforeSqueeze;
      armsBeforeSqueeze = null;
      const bp = { ...(animState.bodyParts ?? {}) };
      if (l === undefined) delete bp.lArmSpread;
      else bp.lArmSpread = l;
      if (r === undefined) delete bp.rArmSpread;
      else bp.rArmSpread = r;
      animState = { ...animState, bodyParts: bp };
    }
    sidePressMm = mm;
  }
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
    { id: 'innerThighL', label: 'Thigh', bone: 'hips' },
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
    modHookVersion++;
  });
  const unsubEdition = onEditionChange(() => {
    modHookVersion++;
  });
  onDestroy(() => {
    unsubModHooks();
    unsubEdition();
    labRig?.setSceneColliders?.('lab', []);
    colliderPreview.dispose();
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

  const animationCatalog = $derived(animationCatalogOf(modAnimations));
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
    cameraMode = preset;
    if (preset === 'profile') initialYawDeg = 72;
    else if (preset === 'mouth' || preset === 'face' || preset === 'lower') initialYawDeg = 0;
    else initialYawDeg = -22;
  }

  function selectAnimation(entry: AnimationCatalogEntry) {
    focusCamera(entry.cameraPreset);
    if (entry.bodyLoop) {
      animState = { ...animState, bodyLoop: entry.bodyLoop };
      return;
    }
    if (entry.modAnimationId) {
      animState = {
        ...animState,
        activeModAnimationId: animState.activeModAnimationId === entry.modAnimationId ? null : entry.modAnimationId,
      };
      return;
    }
    if (!entry.oralAction) return;
    const action = entry.oralAction;
    if (action === 'insert-cylinder') {
      handleOralStateChange({
        ...oralState,
        mode: 'rest',
        action,
        popsicleMode: 'none',
        strawDiameterMm: 0,
        prop: {
          kind: 'cylinder',
          diameterMm: oralState.prop?.diameterMm ?? 16,
          aspectRatio: oralState.prop?.aspectRatio ?? 1,
          lengthMm: oralState.prop?.lengthMm ?? 110,
          insertionDepthMm: oralState.prop?.insertionDepthMm ?? 18,
          pitchDeg: oralState.prop?.pitchDeg ?? 0,
          yawDeg: oralState.prop?.yawDeg ?? 0,
          animateMotion: true,
          handHeld: oralState.prop?.handHeld ?? true,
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

  function captureLabSnapshot() {
    return {
      version: 1 as const,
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
          customAnatomy,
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
    const url = URL.createObjectURL(new Blob([debugJsonDraft], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `lifesim-animation-${new Date().toISOString().replaceAll(':', '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    debugStatus = 'Snapshot downloaded.';
  }

  function loadDebugSnapshot() {
    try {
      const parsed = JSON.parse(debugJsonDraft) as Partial<ReturnType<typeof captureLabSnapshot>>;
      const next = parsed.state;
      if (parsed.version !== 1 || !next?.animState || !next.oralState) throw new Error('Invalid snapshot');
      cameraMode = next.cameraMode ?? cameraMode;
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
      customAnatomy = next.customAnatomy ?? customAnatomy;
      if (next.seqTrack && Array.isArray(next.seqTrack.keyframes)) {
        seqPlaying = false;
        timelinePlayer.pause();
        seqTrack = next.seqTrack;
        timelinePlayer.setTrack($state.snapshot(seqTrack));
      }
      orificeInputs = next.orificeInputs ?? {};
      touchedOrificeIds.clear();
      for (const id of Object.keys(orificeInputs)) touchedOrificeIds.add(id);
      orificeSignature = '';
      labRig?.resetAllOrifices?.();
      lastAppliedRig = null;
      if (labRig) refreshOrificeTelemetry(labRig);
      debugStatus = 'Snapshot loaded. The lab now matches the imported state.';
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
      lastAppliedRig?.setSceneColliders?.('lab', []);
      colliderPreview.update(null, []);
      collidersShown = false;
      lastAppliedRig = rig;
      rig.setSoftTissueSettings?.(softTissue);
      for (const id of touchedOrificeIds) {
        const input = orificeInputs[id];
        if (input) rig.setOrificeState?.(id, input);
      }
    }
    updateLabColliders(rig);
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
        <span class="lab-badge">Workbench</span>
      </div>
      <p>Pose, animate, inspect, and share reproducible states.</p>
    </div>
    <div class="header-actions transport" role="group" aria-label="Animation playback">
      <button
        type="button"
        class="pill-btn transport-play"
        aria-pressed={!playback.paused}
        onclick={() => (playback = { ...playback, paused: !playback.paused })}
      >
        {playback.paused ? 'Play' : 'Pause'}
      </button>
      <label class="speed-control">
        <span>Speed</span>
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
      </label>
      <button type="button" class="pill-btn" onclick={resetAll}>Reset all</button>
    </div>
  </header>

  <div class="lab-layout">
    <section class="preview" aria-label="Animation preview">
      <div class="preview-heading">
        <div>
          <span class="eyebrow">Live viewport</span>
          <strong>{activeBodyLabel} · {activeActionLabel}</strong>
        </div>
        <span class="live-state" class:paused={playback.paused}>{playback.paused ? 'Paused' : 'Live'}</span>
      </div>
      <div class="btn-strip camera-strip" role="group" aria-label="Lab camera preset">
        {#each cameraButtons as cam (cam.id)}
          <button type="button" class="pill-btn" aria-pressed={cameraMode === cam.id} onclick={() => focusCamera(cam.id)}>
            {cam.label}
          </button>
        {/each}
      </div>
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
        onAnatomyStats={(stats, detail, quality) => {
          anatomyStats = stats;
          detailState = detail;
          meshQuality = quality;
        }}
        onFrameStep={handleFrameStep}
        {initialYawDeg}
        initialZoom={cameraMode === 'mouth' ? 1.05 : 1}
      />
      <details class="inspection-tools">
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
      </details>
    </section>

    <section class="controls" aria-label="Animation controls">
      <div class="tabs-bar" role="tablist" aria-label="Animation control sections">
        <button type="button" role="tab" aria-selected={activeTab === 'library'} onclick={() => selectTab('library')}>Library</button>
        <button type="button" role="tab" aria-selected={activeTab === 'body'} onclick={() => selectTab('body')}>Body &amp; Poses</button>
        <button type="button" role="tab" aria-selected={activeTab === 'hands'} onclick={() => selectTab('hands')}>Hands &amp; Props</button>
        <button type="button" role="tab" aria-selected={activeTab === 'eyes'} onclick={() => selectTab('eyes')}>Eyes &amp; Face</button>
        <button type="button" role="tab" aria-selected={activeTab === 'oral'} onclick={() => selectTab('oral')}>Oral</button>
        <button type="button" role="tab" aria-selected={activeTab === 'orifices'} onclick={() => selectTab('orifices')}>Orifices</button>
        <button type="button" role="tab" aria-selected={activeTab === 'makeup'} onclick={() => selectTab('makeup')}>Makeup</button>
        <button type="button" role="tab" aria-selected={activeTab === 'character'} onclick={() => selectTab('character')}>Character</button>
        <button type="button" role="tab" aria-selected={activeTab === 'sequence'} onclick={() => selectTab('sequence')}>Sequence</button>
        <button type="button" role="tab" aria-selected={activeTab === 'debug'} onclick={() => selectTab('debug')}>Debug</button>
      </div>

      <div class="tab-panel" role="tabpanel">
        {#if activeTab === 'library'}
          <AnimationLibrary entries={animationCatalog} activeIds={activeAnimationIds} onSelect={selectAnimation} />
        {:else if activeTab === 'body'}
          <div class="panel-stack">
            <h3>Body Activity Loops</h3>
            <div class="btn-strip" role="group" aria-label="Body loop">
              {#each BODY_ANIMATION_CATALOG as entry (entry.id)}
                <button type="button" class="pill-btn" aria-pressed={activeAnimationIds.includes(entry.id)} onclick={() => selectAnimation(entry)}>
                  {entry.label}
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
          <OralAnimationControls {oralState} onOralStateChange={handleOralStateChange} />
        {:else if activeTab === 'orifices'}
          <div class="workspace-intro">
            <h3>Orifice controllers</h3>
            <p>Focus one controller or compare all registered rigs with live measurements.</p>
          </div>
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
                <p>Animation clips are available in the Library alongside the built-in layers.</p>
                <button type="button" class="pill-btn" onclick={() => selectTab('library')}>Open animation library</button>
              </div>
            {/if}
          </div>
        {:else if activeTab === 'sequence'}
          <div class="panel-stack">
            <div class="workspace-intro">
              <h3>Scene animation sequence</h3>
              <p>Capture poses as steps, play them back, and exchange the sequence as JSON.</p>
            </div>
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
              <textarea rows="8" aria-label="Sequence JSON" bind:value={seqJsonDraft}></textarea>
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
        {:else if activeTab === 'debug'}
          <div class="panel-stack">
            <div class="workspace-intro">
              <h3>Debug &amp; reproduce</h3>
              <p>Inspect live anatomy, then capture the complete lab state to share or restore a visual issue.</p>
            </div>
            <AnatomyTelemetryPanel {telemetry} />
            <section class="snapshot-panel" aria-label="Animation state snapshot">
              <div class="snapshot-heading">
                <div>
                  <h3>State snapshot</h3>
                  <p>Character, animation, camera, orifices, playback, and sequence · version 1</p>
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
  </div>
</main>

<style>
  .animation-lab {
    width: min(1560px, 100%);
    min-height: 100dvh;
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
  .lab-badge,
  .eyebrow,
  .live-state {
    font-size: 0.65rem;
    font-weight: 750;
    letter-spacing: 0.07em;
    text-transform: uppercase;
  }
  .lab-badge {
    padding: 0.15rem 0.45rem;
    border: 1px solid color-mix(in srgb, var(--sodium) 40%, var(--line));
    border-radius: 999px;
    color: var(--sodium);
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
  .lab-layout {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(21rem, 0.9fr);
    gap: 1rem;
    align-items: start;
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
    position: sticky;
    top: 0.75rem;
  }
  .preview-heading,
  .snapshot-heading {
    justify-content: space-between;
    align-items: flex-start;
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
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-bottom: 0.15rem;
    scrollbar-width: thin;
  }
  .preview :global(.rig3d-viewport) {
    height: min(56dvh, 35rem);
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
  .tabs-bar {
    display: flex;
    flex-wrap: nowrap;
    gap: 0.3rem;
    overflow-x: auto;
    border-bottom: 1px solid var(--line);
    padding-bottom: 0.55rem;
    scrollbar-width: thin;
  }
  .tabs-bar button {
    flex: none;
    min-height: 2.1rem;
    padding: 0.36rem 0.65rem;
    font-size: 0.76rem;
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
  @media (max-width: 960px) {
    .lab-layout {
      grid-template-columns: 1fr;
    }
    .preview {
      position: static;
    }
    .preview :global(.rig3d-viewport) {
      height: clamp(12rem, 29dvh, 15rem);
    }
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
    .title-block p {
      display: none;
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
    .preview-heading strong {
      font-size: 0.74rem;
    }
    .snapshot-heading {
      display: grid;
    }
  }
  @media (max-width: 390px) {
    .lab-badge,
    .speed-control > span {
      display: none;
    }
  }
  .soft-tissue-lab .hint {
    margin: 0.35rem 0 0;
    font-size: 0.85em;
    opacity: 0.85;
  }
</style>
