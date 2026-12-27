import * as THREE from 'three';
import type { Game } from '@lifesim/engine';
import type { WorldStyle } from './world-style';
import type { HeavenlySky } from './heavens';
import type { MeshDetailLevel, GroundCoverDensity } from '../perf-presets';
import { ActorBillboards2D, type ActorBillboardEntry } from './actor-billboard-2d';
import { Animals3D } from './animals-3d';
import { Fields3D } from './fields-3d';
import { LooseThings3D } from './loose-things-3d';
import { createWorldMaterials, type WorldMaterials } from './prop-mesh';
import { buildArchitecturalRoom, type BuiltArchitecturalRoom } from './room-architect';
import { StreetMovers3D } from './street-movers-3d';
import { StreetScene } from './street-scene';
import { Tackle3D } from './tackle-3d';
import type { WorldController, InteriorZone } from './world-controller';

export interface OrthoFrustum {
  left: number;
  right: number;
  top: number;
  bottom: number;
  hNorm: number;
}

/**
 * Exact orthographic frustum matching `WorldStage2D`'s `px`/`py` projection:
 *   screenX = oxT + vx * s
 *   screenY = oyT + vz * s * kz - vy * s * ky
 * where `(oxT, oyT)` is the screen pixel corresponding to the camera target.
 */
export function computeOrthoFrustum(cw: number, ch: number, oxT: number, oyT: number, s: number, ky: number, kz: number): OrthoFrustum {
  const safeS = Math.max(1e-3, s);
  const hNorm = Math.hypot(ky, kz) || 1;
  return {
    left: -oxT / safeS,
    right: (cw - oxT) / safeS,
    top: oyT / (safeS * hNorm),
    bottom: -(ch - oyT) / (safeS * hNorm),
    hNorm,
  };
}

export interface OrthoCameraPose {
  pos: { x: number; y: number; z: number };
  dir: { x: number; y: number; z: number };
  el: number;
}

/**
 * Compute orthographic camera position and direction looking at `target` from heading `headingRad`
 * and vertical/depth ratio `(ky, kz)`.
 */
export function orthoCameraPose(
  target: { x: number; y: number; z: number },
  headingRad: number,
  ky: number,
  kz: number,
  dist = 260,
): OrthoCameraPose {
  const el = Math.atan2(kz, Math.max(0.01, ky));
  const cosEl = Math.cos(el);
  const dir = {
    x: -Math.sin(headingRad) * cosEl,
    y: Math.sin(el),
    z: Math.cos(headingRad) * cosEl,
  };
  return {
    pos: {
      x: target.x + dir.x * dist,
      y: target.y + dir.y * dist,
      z: target.z + dir.z * dist,
    },
    dir,
    el,
  };
}

export interface Illustrated2DFrameParams {
  game: Game;
  worldCtrl: WorldController;
  zone: InteriorZone;
  cw: number;
  ch: number;
  dpr: number;
  /** World-space anchor point matching screen pixel `(oxT, oyT)`. */
  target: { x: number; y: number; z: number };
  oxT: number;
  oyT: number;
  s: number;
  ky: number;
  kz: number;
  headingRad: number;
  daylight01: number;
  sky: HeavenlySky;
  ink: string | null;
  style?: WorldStyle;
  styleKey: string;
  actors: readonly ActorBillboardEntry[];
  tilted: number;
  dt: number;
  elapsed: number;
  windForce: number;
  adultAllowed: boolean;
  actorAge: number;
  allowAdultProps: boolean;
  meshDetail: MeshDetailLevel;
  groundCover: GroundCoverDensity;
  lodNearM: number;
  drawRangeM: number;
}

/**
 * Offscreen orthographic WebGL renderer for `2D Side`, `Angled 2D`, and `Top-Down` views.
 * Draws the shared 3D world geometry with flat cel/ink illustrated shading and a true GPU Z-buffer,
 * compositing native 2D drawn puppet billboards (`ActorBillboards2D`) at exact depth-sorted world feet.
 */
export class Illustrated2DRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly available: boolean;
  private readonly renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 900);
  private readonly hemi = new THREE.HemisphereLight('#f5f7ff', '#8f887d', 0.92);
  private readonly key = new THREE.DirectionalLight('#fff8eb', 0.95);
  private readonly fill = new THREE.DirectionalLight('#cfe2ff', 0.32);
  private readonly camTargetVec = new THREE.Vector3();
  private readonly camPosVec = new THREE.Vector3();
  private readonly skyColor = new THREE.Color('#7ca8d4');

  private mats: WorldMaterials | null = null;
  private matsKey = '';
  private streetScene: StreetScene | null = null;
  private readonly movers = new StreetMovers3D();
  private readonly animals = new Animals3D();
  private readonly looseThings = new LooseThings3D();
  private readonly fields = new Fields3D();
  private readonly tackle = new Tackle3D();
  private readonly billboards = new ActorBillboards2D();

  private builtRoom: BuiltArchitecturalRoom | null = null;
  private builtZoneId = '';
  private builtPlanRef: unknown = null;
  private builtStyleKey = '';
  private disposed = false;

  constructor() {
    this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : ({} as HTMLCanvasElement);
    if (typeof document === 'undefined' || typeof WebGLRenderingContext === 'undefined') {
      this.available = false;
      return;
    }
    let gl: THREE.WebGLRenderer | null = null;
    try {
      gl = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      gl.outputColorSpace = THREE.SRGBColorSpace;
      gl.toneMapping = THREE.NoToneMapping;
      gl.shadowMap.enabled = false;
    } catch {
      gl = null;
    }
    this.renderer = gl;
    this.available = !!gl;
    if (!gl) return;

    this.key.position.set(22, 42, 28);
    this.fill.position.set(-24, 18, -18);
    this.scene.add(
      this.hemi,
      this.key,
      this.fill,
      this.movers.group,
      this.animals.group,
      this.looseThings.group,
      this.fields.group,
      this.tackle.group,
      this.billboards.group,
    );
  }

  private ensureMaterials(styleKey: string, ink: string | null, style?: WorldStyle): WorldMaterials {
    if (this.mats && this.matsKey === styleKey) return this.mats;
    const oldStreet = this.streetScene;
    const oldRoom = this.builtRoom;
    const oldMats = this.mats;
    if (oldStreet) {
      this.scene.remove(oldStreet.group);
      oldStreet.dispose();
      this.streetScene = null;
    }
    if (oldRoom) {
      this.scene.remove(oldRoom.group);
      oldRoom.dispose();
      this.builtRoom = null;
      this.builtZoneId = '';
      this.builtPlanRef = null;
    }
    this.movers.clear();
    this.animals.clear();
    this.looseThings.clear();
    this.fields.clear();
    oldMats?.dispose();

    const next = createWorldMaterials({ cel: true, ink, ...(style ? { style } : {}) });
    this.mats = next;
    this.matsKey = styleKey;
    this.builtStyleKey = styleKey;
    return next;
  }

  renderFrame(params: Illustrated2DFrameParams): HTMLCanvasElement | null {
    if (!this.available || !this.renderer || this.disposed) return null;
    const {
      game,
      worldCtrl,
      zone,
      cw,
      ch,
      dpr,
      target,
      oxT,
      oyT,
      s,
      ky,
      kz,
      headingRad,
      daylight01,
      sky,
      ink,
      style,
      styleKey,
      actors,
      tilted,
      dt,
      elapsed,
      windForce,
      actorAge,
      allowAdultProps,
      meshDetail,
      groundCover,
      lodNearM,
      drawRangeM,
    } = params;

    const safeDpr = Math.max(1, Math.min(2, dpr));
    if (this.renderer.getPixelRatio() !== safeDpr) this.renderer.setPixelRatio(safeDpr);
    const size = this.renderer.getSize(new THREE.Vector2());
    if (Math.round(size.x) !== cw || Math.round(size.y) !== ch) {
      this.renderer.setSize(cw, ch, false);
    }

    const mats = this.ensureMaterials(styleKey, ink, style);
    const outside = zone.kind === 'exterior';
    mats.setLight(daylight01, !outside);
    mats.setWind(elapsed, windForce);

    // Flat illustrated daylight/night lighting (bright & crisp, zero muddy shadows).
    const lit = Math.max(0, Math.min(1, daylight01));
    this.hemi.intensity = outside ? 0.58 + lit * 0.42 : 0.78;
    this.key.intensity = outside ? 0.35 + lit * 0.75 : 0.65;
    this.fill.intensity = outside ? 0.18 + lit * 0.2 : 0.28;

    const frustum = computeOrthoFrustum(cw, ch, oxT, oyT, s, ky, kz);
    const pose = orthoCameraPose(target, headingRad, ky, kz, 260);
    this.cam.left = frustum.left;
    this.cam.right = frustum.right;
    this.cam.top = frustum.top;
    this.cam.bottom = frustum.bottom;
    this.cam.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
    this.cam.lookAt(target.x, target.y, target.z);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();

    const player = worldCtrl.getPlayer();
    const open = worldCtrl.getOpenWorld();

    if (outside && open) {
      if (this.builtRoom) {
        this.scene.remove(this.builtRoom.group);
        this.builtRoom.dispose();
        this.builtRoom = null;
        this.builtZoneId = '';
        this.builtPlanRef = null;
      }
      if (!this.streetScene) {
        this.streetScene = new StreetScene(mats);
        this.scene.add(this.streetScene.group);
      }
      this.streetScene.group.visible = true;
      this.streetScene.setRenderProfile({ lodNearM, drawRangeM, meshDetail, groundCover });
      this.streetScene.setDaylight(lit);
      this.streetScene.update(open, player.x, player.z);
      this.camPosVec.set(pose.pos.x, pose.pos.y, pose.pos.z);
      this.camTargetVec.set(player.x, player.y + 1, player.z);
      this.streetScene.revealPlayer(this.camPosVec, this.camTargetVec, { cutaway: true, occlude: true });
      this.streetScene.updateDoors([player, ...worldCtrl.getNpcsInRoom()], open.getOpenDoorKeys(), open.getClosedDoorKeys(), dt);
      const ride = worldCtrl.getRide();
      this.streetScene.setRide(ride, (rx, rz) => worldCtrl.groundAt(rx, rz), dt, ride?.aboard ? { x: player.x, z: player.z } : null);
      this.streetScene.setOars(ride, elapsed);
      this.skyColor.set(sky.horizon || sky.top || '#7ca8d4');
      this.scene.background = this.skyColor;
      this.streetScene.setHorizon(game.world, player, this.skyColor, sky, this.cam);
      const submerged = !!worldCtrl.under && worldCtrl.under.metres > 0.5;
      this.streetScene.setWater(open, player, worldCtrl.diving, submerged, dt, elapsed, lit);

      this.movers.group.visible = true;
      this.movers.update(worldCtrl.getStreetMovers(), mats, dt, ride?.spec.deck ? 'ride' : null, ride?.aboard ? { x: player.x, z: player.z } : null);
      this.fields.group.visible = true;
      this.fields.update(game, open, player.x, player.z, mats);
    } else if (zone.plan) {
      if (this.streetScene) this.streetScene.group.visible = false;
      this.movers.group.visible = false;
      this.fields.group.visible = false;
      this.scene.background = this.skyColor.set('#1b1a24');

      const place = game.world.places[game.player.location] ?? Object.values(game.world.places)[0];
      if (place && (this.builtZoneId !== zone.zoneId || this.builtPlanRef !== zone.plan || this.builtStyleKey !== styleKey || !this.builtRoom)) {
        if (this.builtRoom) {
          this.scene.remove(this.builtRoom.group);
          this.builtRoom.dispose();
        }
        this.builtRoom = buildArchitecturalRoom({
          game,
          place,
          zone,
          cameraMode: 'isometric-25d',
          actorAge,
          allowAdultProps,
          minute: game.world.time % 1440,
          mats,
        });
        this.scene.add(this.builtRoom.group);
        this.builtZoneId = zone.zoneId;
        this.builtPlanRef = zone.plan;
        this.builtStyleKey = styleKey;
      }
      if (this.builtRoom) {
        this.builtRoom.group.visible = true;
        this.builtRoom.updateCutaway(pose.pos, false, { x: pose.dir.x, z: pose.dir.z });
        this.builtRoom.updateTimeOfDay(game.world.time % 1440);
        this.builtRoom.updateProps(dt, elapsed, [player, ...worldCtrl.getNpcsInRoom()]);
        this.builtRoom.showSky(sky);
      }
    }

    this.animals.update(
      [
        ...worldCtrl.getAnimals(),
        ...worldCtrl.getCreatures().map((c) => ({ ...c, y: worldCtrl.groundAt(c.x, c.z) + c.up, w: 0.2, h: 0.3, d: 0.3, ridden: false })),
      ],
      mats,
    );
    this.looseThings.update(worldCtrl.getLooseThings(), mats);
    const fishing = worldCtrl.getTackle();
    this.tackle.update(fishing ? fishing.tackle : null, fishing ? fishing.ground : 0);

    mats.seeThrough(this.cam, { x: player.x, y: player.y + 1, z: player.z }, outside ? 1.8 : 0);
    this.billboards.sync(actors, headingRad, s, ky, safeDpr, tilted);

    this.renderer.render(this.scene, this.cam);
    return this.canvas;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.streetScene) {
      this.scene.remove(this.streetScene.group);
      this.streetScene.dispose();
      this.streetScene = null;
    }
    if (this.builtRoom) {
      this.scene.remove(this.builtRoom.group);
      this.builtRoom.dispose();
      this.builtRoom = null;
    }
    this.movers.clear();
    this.animals.clear();
    this.looseThings.clear();
    this.fields.clear();
    this.tackle.dispose();
    this.billboards.dispose();
    this.mats?.dispose();
    this.mats = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
  }
}
