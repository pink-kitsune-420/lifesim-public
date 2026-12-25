import { castsShadow } from '../../lib/world/distant-figure';
import * as THREE from 'three';
import { figureKeyOf, type ArtStylePreset, type MakeupConfig, type RigPalette, type SkeletonPose } from '@lifesim/bundled';
import {
  alignRigToFurniture,
  buildProceduralAnimeRig,
  createInspectionController,
  createInteriorCameraController,
  createRebuildScheduler,
  getActiveAnatomyDetail,
  inkHullPx,
  INNER_LINE_RATIO,
  lineArtAmount,
  loadVrmOrGlbFromBuffer,
  resolveRenderStyleFromRender,
  resolveStyleProfile,
  resolveStudioLighting,
  type AnatomyDetailPreset,
  type FlatAnimeLineartPass,
  type FullAnimationInput,
  type FurnitureId,
  type InteriorCameraController,
  type OralAnimationInput,
  type Rig3DBuildOptions,
  type Rig3DInspectionController,
  type Rig3DInstance,
  type RigDebugOverlayOptions,
  type RigPlaybackOptions,
} from '../../lib/rig3d';
import { characterExposure } from '../../lib/rig3d/tone-mapping';
import { createStageShadow } from '../../lib/rig3d/stage-shadow';
import { measure, timed } from '../../lib/studio/profile';

export const STAGE_SETTLE_MS = 250;

export function draftDetailPreset(): AnatomyDetailPreset {
  return { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false };
}

export function buildFloorStage(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  g.userData.isStageHelper = true;
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 40),
    new THREE.MeshBasicMaterial({ color: '#090b12', transparent: true, opacity: 0.55 }),
  );
  disc.rotation.x = -Math.PI * 0.5;
  disc.position.y = 0.002;
  disc.userData.isStageHelper = true;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.51, 0.535, 48),
    new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.42 }),
  );
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.004;
  ring.userData.isStageHelper = true;
  g.add(disc, ring);
  return g;
}

/** Subtle vertical height ruler (0.5 m / 1.0 m / 1.5 m / 1.7 m ref / 2.0 m ticks) shown for extreme statures. */
export function buildScaleRuler(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'stage_scale_ruler';
  g.userData.isStageHelper = true;
  g.position.set(-0.56, 0, -0.18);
  const lineMat = new THREE.MeshBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.56 });
  const tickMat = new THREE.MeshBasicMaterial({ color: '#cbd5e1', transparent: true, opacity: 0.85 });
  const refMat = new THREE.MeshBasicMaterial({ color: '#f5b942', transparent: true, opacity: 0.92 });
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.008, 2.05, 0.008), lineMat);
  post.position.set(0, 1.025, 0);
  post.userData.isStageHelper = true;
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.008, 0.04), tickMat);
  foot.position.set(0.045, 0.004, 0);
  foot.userData.isStageHelper = true;
  g.add(post, foot);
  for (const h of [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.7, 2.0]) {
    const isRef = h === 1.7;
    const isMajor = h === 0.5 || h === 1.0 || h === 1.5 || h === 2.0;
    const w = isRef ? 0.11 : isMajor ? 0.075 : 0.036;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(w, isRef ? 0.008 : 0.005, 0.006), isRef ? refMat : isMajor ? tickMat : lineMat);
    tick.position.set(w * 0.5, h, 0);
    tick.userData.isStageHelper = true;
    g.add(tick);
  }
  g.visible = false;
  return g;
}

/** Translucent ghost prop meshes for solo Animation Lab furniture previews so poses never float in empty space. */
export function buildFurnitureGhostGroup(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'stage_furniture_ghosts';
  root.userData.isStageHelper = true;
  const ghostMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.75,
    metalness: 0.05,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const addBox = (parent: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ghostMat);
    m.position.set(x, y, z);
    m.userData.isStageHelper = true;
    parent.add(m);
  };
  const makePreset = (name: string) => {
    const grp = new THREE.Group();
    grp.name = `ghost_${name}`;
    grp.userData.isStageHelper = true;
    grp.visible = false;
    root.add(grp);
    return grp;
  };
  const chair = makePreset('chair');
  addBox(chair, 0.46, 0.05, 0.44, 0, 0.425, -0.04);
  addBox(chair, 0.46, 0.44, 0.05, 0, 0.67, -0.24);
  addBox(chair, 0.04, 0.41, 0.04, -0.2, 0.205, 0.14);
  addBox(chair, 0.04, 0.41, 0.04, 0.2, 0.205, 0.14);
  addBox(chair, 0.04, 0.41, 0.04, -0.2, 0.205, -0.22);
  addBox(chair, 0.04, 0.41, 0.04, 0.2, 0.205, -0.22);

  const couch = makePreset('couch');
  addBox(couch, 1.4, 0.16, 0.68, 0, 0.34, -0.1);
  addBox(couch, 1.4, 0.48, 0.16, 0, 0.66, -0.36);
  addBox(couch, 0.14, 0.34, 0.68, -0.63, 0.5, -0.1);
  addBox(couch, 0.14, 0.34, 0.68, 0.63, 0.5, -0.1);
  addBox(couch, 1.32, 0.26, 0.6, 0, 0.13, -0.1);

  const deskChair = makePreset('desk-chair');
  addBox(deskChair, 0.46, 0.05, 0.44, 0, 0.435, -0.02);
  addBox(deskChair, 0.46, 0.42, 0.05, 0, 0.67, -0.22);
  addBox(deskChair, 0.9, 0.04, 0.48, 0, 0.72, 0.52);
  addBox(deskChair, 0.04, 0.7, 0.04, -0.4, 0.35, 0.72);
  addBox(deskChair, 0.04, 0.7, 0.04, 0.4, 0.35, 0.72);

  const bed = makePreset('bed');
  addBox(bed, 1.1, 0.22, 1.95, 0, 0.41, 0);
  addBox(bed, 1.16, 0.3, 2.02, 0, 0.15, 0);
  addBox(bed, 1.16, 0.62, 0.08, 0, 0.61, -0.97);

  const counter = makePreset('counter');
  addBox(counter, 1.0, 0.96, 0.48, 0, 0.48, 0.42);

  const wallLean = makePreset('wall-lean');
  addBox(wallLean, 1.3, 2.0, 0.08, 0, 1.0, -0.24);

  return root;
}

function disposeHelperGroup(scene: THREE.Scene | null, grp: THREE.Group | null): void {
  if (!grp) return;
  scene?.remove(grp);
  const mats = new Set<THREE.Material>();
  grp.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m));
      else mats.add(o.material);
    }
  });
  mats.forEach((m) => m.dispose());
}

export function disposeFloorStage(
  scene: THREE.Scene | null,
  floorGroup: THREE.Group | null,
  shadow: ReturnType<typeof createStageShadow> | undefined,
): void {
  shadow?.dispose();
  if (!floorGroup) return;
  scene?.remove(floorGroup);
  floorGroup.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material.dispose();
    }
  });
}

/** Half the width of the lit square around a character, in metres: small, so a nose still has a shadow. */
const SHADOW_REACH = 1.2;
const SHADOW_CENTRE = 0.95;

/** Points the key light's shadow at one standing character, without changing where the light comes from. */
function aimSelfShadows(renderer: THREE.WebGLRenderer, key: THREE.DirectionalLight, on: boolean) {
  renderer.shadowMap.enabled = on;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  key.castShadow = on;
  key.target.position.set(0, on ? SHADOW_CENTRE : 0, 0);
  key.target.updateMatrixWorld();
  if (!on) return;
  key.position.y += SHADOW_CENTRE;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.004;
  key.shadow.radius = 3;
  const cam = key.shadow.camera;
  cam.left = cam.bottom = -SHADOW_REACH;
  cam.right = cam.top = SHADOW_REACH;
  cam.near = 0.5;
  cam.far = 7;
  cam.updateProjectionMatrix();
}

/** Everything solid on a character blocks the key light and shows what others block. Only seen with `selfShadows`. */
export function shadeCharacter(root: THREE.Object3D) {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = castsShadow(o);
  });
}

export function applyStudioLightingPreset(
  targets: {
    renderer: THREE.WebGLRenderer | null;
    scene: THREE.Scene | null;
    hemiLight: THREE.HemisphereLight | null;
    keyLight: THREE.DirectionalLight | null;
    rimLight: THREE.DirectionalLight | null;
    fillLight: THREE.DirectionalLight | null;
  },
  render: ArtStylePreset['render'],
): void {
  if (!targets.renderer || !targets.scene) return;
  const preset = resolveStudioLighting(render);
  targets.renderer.toneMappingExposure = characterExposure(preset.exposure);
  // A material's own envMapIntensity does nothing to the scene's environment, so the style's share is set here.
  targets.scene.environmentIntensity = preset.selfShadows ? preset.envIntensity : 1;
  if (targets.hemiLight) {
    targets.hemiLight.color.set(preset.hemiSky);
    targets.hemiLight.groundColor.set(preset.hemiGround);
    targets.hemiLight.intensity = preset.hemiIntensity;
  }
  if (targets.keyLight) {
    targets.keyLight.color.set(preset.keyColor);
    targets.keyLight.intensity = preset.keyIntensity;
    targets.keyLight.position.set(...preset.keyPos);
    aimSelfShadows(targets.renderer, targets.keyLight, preset.selfShadows);
  }
  if (targets.rimLight) {
    targets.rimLight.color.set(preset.rimColor);
    targets.rimLight.intensity = preset.rimIntensity;
    targets.rimLight.position.set(...preset.rimPos);
  }
  if (targets.fillLight) {
    targets.fillLight.color.set(preset.fillColor);
    targets.fillLight.intensity = preset.fillIntensity;
    targets.fillLight.position.set(...preset.fillPos);
  }
}

export function renderLineArtOverlay3D(params: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  render: ArtStylePreset['render'];
  lineartPass: FlatAnimeLineartPass;
  inkColorScratch: THREE.Color;
  inkColor?: THREE.Color;
  idCacheVersion?: number;
}): void {
  const profile = resolveStyleProfile(params.render);
  const lineArt = lineArtAmount(profile);
  if (lineArt <= 0) return;
  const rs = resolveRenderStyleFromRender(params.render);
  const innerPx = inkHullPx(profile) * (profile.innerLineRatio ?? INNER_LINE_RATIO);
  params.lineartPass.overlay(params.renderer, params.scene, params.camera, {
    inkColor: params.inkColor ?? params.inkColorScratch.set(rs.lineArt.inkColor || params.render.lineColor || '#231928'),
    inkGain: 1,
    lineArt,
    innerPx,
    enableCreaseLines: rs.lineArt.enableCreases,
    idCacheVersion: params.idCacheVersion,
  });
}

export function computeCustomSignature(
  pal: RigPalette,
  getRegistryMeta?: (id: string) => { private?: boolean; affects?: readonly string[] } | undefined,
): string {
  const entries = Object.entries(pal.customAnatomy ?? {});
  const skipAdult = pal.dressState !== 'uncensored';
  return JSON.stringify(
    entries.filter(([id]) => {
      if (skipAdult && (id.startsWith('adult.') || getRegistryMeta?.(id)?.private)) return false;
      if (!getRegistryMeta) return true;
      const systems = getRegistryMeta(id)?.affects;
      return !systems?.length || systems.some((system) => system !== 'ui');
    }),
  );
}

export function computePaletteSignature(pal: RigPalette): string {
  return JSON.stringify({
    ...pal,
    customAnatomy: undefined,
    customBodyLayers: undefined,
    fingernails: undefined,
    toenails: undefined,
    expression: undefined,
    exertionPct: undefined,
    makeupConfig: undefined,
    oralState: undefined,
  });
}

export function computeHandleSignature(pal: RigPalette): string {
  return computePaletteSignature({
    ...pal,
    garmentAdjustments: undefined,
    stowedJacket: undefined,
    topStyle: pal.stowedJacket?.style ?? pal.topStyle,
    topLayer: pal.stowedJacket ? undefined : pal.topLayer,
    top: pal.stowedJacket?.color ?? pal.top,
    topAccent: pal.stowedJacket?.accent ?? pal.topAccent,
  });
}

export function computeFitSignature(pal: RigPalette): string {
  return computePaletteSignature({ ...pal, garmentEasePct: undefined, garmentDrapePct: undefined });
}

export function computeHairGeometrySignature(pal: RigPalette): string {
  return computePaletteSignature({ ...pal, hairStyle: undefined, hairBangs: undefined, hairBack: undefined, hairTexture: undefined });
}

export function computeGarmentColorSignature(pal: RigPalette): string {
  return computePaletteSignature({ ...pal, top: '', bottom: '', topAccent: '' });
}

export function computePreviewSignature(pal: RigPalette): string {
  return JSON.stringify({
    ...pal,
    customAnatomy: undefined,
    customBodyLayers: undefined,
    fingernails: undefined,
    toenails: undefined,
    expression: undefined,
    exertionPct: undefined,
    makeupConfig: undefined,
    oralState: undefined,
    chestScale: undefined,
    chestContourPct: undefined,
    pectoralPct: undefined,
    bellySoftnessPct: undefined,
    abdominalPct: undefined,
    ribDepthPct: undefined,
    ribWidthPct: undefined,
  });
}

export interface StageRigControllerDeps {
  getScene: () => THREE.Scene | null;
  getCamera: () => THREE.PerspectiveCamera | null;
  getPalette: () => RigPalette;
  getArt: () => ArtStylePreset;
  getImportedBuffer: () => ArrayBuffer | null;
  clearImported: () => void;
  getPose: () => SkeletonPose;
  getExpressionOverride: () => string | undefined;
  getOralState: () => OralAnimationInput | undefined;
  getFurnitureId: () => FurnitureId | undefined;
  getAnimationState: () => Partial<FullAnimationInput> | undefined;
  getMakeupConfig: () => MakeupConfig | undefined;
  getPlayback: () => RigPlaybackOptions | undefined;
  getDebugOverlay: () => RigDebugOverlayOptions | undefined;
  getReviewMode: () => 'creator' | 'lab' | undefined;
  isPaired: () => boolean;
  isFallback2D: () => boolean;
  isDisposed: () => boolean;
  isDraggingSlider: () => boolean;
  cancelWardrobe: () => void;
  applyLighting: (render: ArtStylePreset['render']) => void;
  onLiveUpdate?: () => void;
  getRegistryMeta?: (id: string) => { private?: boolean; affects?: readonly string[] } | undefined;
}

export function createStageRigController(deps: StageRigControllerDeps) {
  let rig: Rig3DInstance | null = null;
  let inspectionController: Rig3DInspectionController | null = null;
  let interiorController: InteriorCameraController | null = null;
  let inspectionSignature = '';
  let interiorSignature = '';
  let floorGroup: THREE.Group | null = null;
  let scaleRuler: THREE.Group | null = null;
  let furnitureGhosts: THREE.Group | null = null;
  let shadow: ReturnType<typeof createStageShadow> | undefined;
  const retiredRigs: Rig3DInstance[] = [];
  const fitScope = {};

  let hooksChanged = false;
  let builtSignature = '';
  let builtHandleSignature = '';
  let builtFitSignature = '';
  let builtHairGeomSignature = '';
  let builtGarmentColorSignature = '';
  let builtPreviewSignature = '';
  let builtCustomSignature = '';
  let builtArtKey = '';
  let builtImport: ArrayBuffer | null = null;
  let previewed = false;
  let exchangeOwner: string | undefined;

  const artKeyOf = (art: ArtStylePreset) => `${art.id}:${art.renderStyleId ?? ''}:${figureKeyOf(art.render)}`;

  const disposeRetiredRigs = () => {
    for (const r of retiredRigs.splice(0)) {
      const finish = measure('retired rig disposal');
      r.dispose();
      finish();
    }
  };

  const customSig = (pal: RigPalette) => computeCustomSignature(pal, deps.getRegistryMeta);

  const sameRigInputs = () =>
    !!rig &&
    !hooksChanged &&
    artKeyOf(deps.getArt()) === builtArtKey &&
    deps.getImportedBuffer() === builtImport &&
    computePaletteSignature(deps.getPalette()) === builtSignature;

  const enterLiveDraft = () => {
    if (rig?.getDetailState && !rig.getDetailState().override) rig.setDetailPreset?.(getActiveAnatomyDetail());
  };

  const scheduler = createRebuildScheduler({
    dragging: deps.isDraggingSlider,
    settleMs: STAGE_SETTLE_MS,
    unchanged: () => !previewed && sameRigInputs() && customSig(deps.getPalette()) === builtCustomSignature,
    applyLive: () => {
      const pal = deps.getPalette();
      if (!rig || hooksChanged || artKeyOf(deps.getArt()) !== builtArtKey || deps.getImportedBuffer() !== builtImport) return false;
      const syncAllSigs = () => {
        builtHandleSignature = computeHandleSignature(pal);
        builtSignature = computePaletteSignature(pal);
        builtFitSignature = computeFitSignature(pal);
        builtHairGeomSignature = computeHairGeometrySignature(pal);
        builtGarmentColorSignature = computeGarmentColorSignature(pal);
        builtPreviewSignature = computePreviewSignature(pal);
      };
      if (!previewed && computePaletteSignature(pal) === builtSignature) {
        if (!rig.setCustomAnatomy?.(pal.customAnatomy)) return false;
        builtCustomSignature = customSig(pal);
        enterLiveDraft();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        (rig.dressing || rig.adjustments) &&
        computeHandleSignature(pal) === builtHandleSignature &&
        customSig(pal) === builtCustomSignature
      ) {
        const values = pal.stowedJacket?.handles ?? pal.garmentAdjustments ?? {};
        if (rig.dressing && (pal.stowedJacket || rig.dressing.stowed)) {
          if (!timed('jacket layer', () => rig?.syncJacket?.(!!pal.stowedJacket, values))) return false;
        } else if (!timed('garment adjustment', () => rig?.adjustments?.set(values))) return false;
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        computeFitSignature(pal) === builtFitSignature &&
        customSig(pal) === builtCustomSignature &&
        rig.refitGarments?.(pal.garmentEasePct ?? 0, pal.garmentDrapePct ?? 0)
      ) {
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        computeHairGeometrySignature(pal) === builtHairGeomSignature &&
        customSig(pal) === builtCustomSignature &&
        timed('hair live rebuild', () => !!rig?.updateHairLive?.(pal))
      ) {
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (
        !previewed &&
        computeGarmentColorSignature(pal) === builtGarmentColorSignature &&
        customSig(pal) === builtCustomSignature &&
        timed('garment color update', () => !!rig?.updateGarmentColorsLive?.(pal))
      ) {
        syncAllSigs();
        deps.onLiveUpdate?.();
        return true;
      }
      if (computePreviewSignature(pal) !== builtPreviewSignature || !rig.previewPalette?.(pal)) return false;
      builtCustomSignature = customSig(pal);
      previewed = true;
      enterLiveDraft();
      deps.onLiveUpdate?.();
      return true;
    },
    build: (draft) => rebuildRig(draft && !deps.getImportedBuffer()),
    settle: () => {
      if (previewed) {
        if (computePaletteSignature(deps.getPalette()) !== builtSignature) return true;
        previewed = false;
      }
      if (rig?.getDetailState?.()?.override) rig.setDetailPreset?.(null);
    },
  });

  async function rebuildRig(draft = false) {
    const scene = deps.getScene();
    const camera = deps.getCamera();
    if (!scene || !camera || deps.isFallback2D() || deps.isDisposed()) return;
    const currentArt = deps.getArt();
    deps.applyLighting(currentArt.render);
    const pal = deps.getPalette();
    const endBuild = measure(draft ? 'draft build' : 'full build');
    const oldRig = rig;
    const oldDetail = oldRig?.getDetailState?.();
    const owner = JSON.stringify([pal.actorId, pal.speciesModel, pal.age, pal.lungType, pal.pumpType, pal.internalOrganOverride, pal.biology]);
    const options: Rig3DBuildOptions = {
      previousCirculation: pal.exchangeModel === 'dynamic' && owner === exchangeOwner ? oldRig?.getAnatomyTelemetry?.()?.circulatory : undefined,
      fitScope,
      ...(oldDetail && typeof oldDetail.viewDistanceM === 'number'
        ? { distanceLod: { viewDistanceM: oldDetail.viewDistanceM, far: oldDetail.far } }
        : {}),
      ...(draft ? { detailPreset: draftDetailPreset() } : {}),
    };

    let nextRig: Rig3DInstance;
    const buffer = deps.getImportedBuffer();
    if (buffer) {
      try {
        nextRig = await loadVrmOrGlbFromBuffer(buffer.slice(0));
      } catch {
        if (deps.isDisposed() || buffer !== deps.getImportedBuffer()) return;
        deps.clearImported();
        nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
      }
    } else {
      nextRig = buildProceduralAnimeRig(pal, currentArt.render, options);
    }

    const activeScene = deps.getScene();
    if (
      deps.isDisposed() ||
      !activeScene ||
      (buffer &&
        deps.getImportedBuffer() &&
        (buffer !== deps.getImportedBuffer() || pal !== deps.getPalette() || artKeyOf(currentArt) !== artKeyOf(deps.getArt()))) ||
      (buffer && !deps.getImportedBuffer() && nextRig.kind !== 'procedural')
    ) {
      nextRig.dispose();
      return;
    }

    interiorController?.dispose();
    interiorController = null;
    inspectionController?.dispose();
    inspectionController = null;
    inspectionSignature = '';
    interiorSignature = '';
    deps.cancelWardrobe();
    exchangeOwner = owner;
    rig = nextRig;
    if (deps.isPaired()) rig.root.visible = false;
    hooksChanged = false;
    builtHandleSignature = computeHandleSignature(pal);
    builtSignature = computePaletteSignature(pal);
    builtFitSignature = computeFitSignature(pal);
    builtHairGeomSignature = computeHairGeometrySignature(pal);
    builtGarmentColorSignature = computeGarmentColorSignature(pal);
    builtPreviewSignature = computePreviewSignature(pal);
    previewed = false;
    builtCustomSignature = customSig(pal);
    builtArtKey = artKeyOf(currentArt);
    builtImport = deps.getImportedBuffer();
    shadeCharacter(nextRig.root);
    activeScene.add(nextRig.root);
    if (oldRig) {
      activeScene.remove(oldRig.root);
      retiredRigs.push(oldRig);
    }
    inspectionController = createInspectionController(nextRig.root);
    interiorController = createInteriorCameraController({
      camera,
      scene: activeScene,
      getPort: (id) => nextRig.getInspectionPort?.(id),
    });
    nextRig.applyPose(deps.getPose());
    endBuild();
    const expr = deps.getExpressionOverride();
    if (expr) nextRig.setExpression?.(expr);
    const oral = deps.getOralState();
    if (oral) nextRig.setOralState?.(oral);
    const furniture = deps.getFurnitureId();
    if (furniture) alignRigToFurniture(nextRig, furniture);
    const anim = deps.getAnimationState();
    if (anim) nextRig.setAnimationState?.(anim);
    nextRig.setNailFinishes?.(deps.getPalette());
    const makeup = deps.getMakeupConfig();
    if (makeup) nextRig.setMakeup?.(makeup);
    const playback = deps.getPlayback();
    if (playback) nextRig.setPlayback?.(playback);
    const debugOverlay = deps.getDebugOverlay();
    if (debugOverlay) nextRig.setDebugOverlay?.(debugOverlay);

    if (!floorGroup) {
      floorGroup = buildFloorStage('#f5b942');
      activeScene.add(floorGroup);
      scaleRuler = buildScaleRuler();
      activeScene.add(scaleRuler);
      furnitureGhosts = buildFurnitureGhostGroup();
      activeScene.add(furnitureGhosts);
      if (deps.getReviewMode() === 'lab') {
        shadow = createStageShadow();
        activeScene.add(shadow.mesh);
      }
    }
    if (computePaletteSignature(deps.getPalette()) !== builtSignature || artKeyOf(deps.getArt()) !== builtArtKey) scheduler.request();
  }

  return {
    scheduler,
    sameRigInputs,
    disposeRetiredRigs,
    markHooksChanged() {
      rig?.dressing?.cancel();
      rig?.adjustments?.cancel();
      hooksChanged = true;
    },
    get rig() {
      return rig;
    },
    get inspectionController() {
      return inspectionController;
    },
    get interiorController() {
      return interiorController;
    },
    get inspectionSignature() {
      return inspectionSignature;
    },
    set inspectionSignature(v: string) {
      inspectionSignature = v;
    },
    get interiorSignature() {
      return interiorSignature;
    },
    set interiorSignature(v: string) {
      interiorSignature = v;
    },
    get floorGroup() {
      return floorGroup;
    },
    get scaleRuler() {
      return scaleRuler;
    },
    get furnitureGhosts() {
      return furnitureGhosts;
    },
    get shadow() {
      return shadow;
    },
    get hasRetiredRigs() {
      return retiredRigs.length > 0;
    },
    dispose() {
      scheduler.dispose();
      disposeRetiredRigs();
      disposeFloorStage(deps.getScene(), floorGroup, shadow);
      floorGroup = null;
      disposeHelperGroup(deps.getScene(), scaleRuler);
      scaleRuler = null;
      disposeHelperGroup(deps.getScene(), furnitureGhosts);
      furnitureGhosts = null;
      shadow = undefined;
      interiorController?.dispose();
      interiorController = null;
      inspectionController?.dispose();
      inspectionController = null;
      if (rig) {
        rig.dispose();
        rig = null;
      }
    },
  };
}

export type StageRigController = ReturnType<typeof createStageRigController>;
