import * as THREE from 'three';
import type { Game } from '@lifesim/engine';
import type { WorldStyle } from './world-style';
import type { HeavenlySky } from './heavens';
import type { MeshDetailLevel, GroundCoverDensity, ShadowQuality } from '../perf-presets';
import { ActorBillboards2D, type ActorBillboardEntry } from './actor-billboard-2d';
import { Animals3D } from './animals-3d';
import { Fields3D } from './fields-3d';
import { LooseThings3D } from './loose-things-3d';
import { createWorldMaterials, type WorldMaterials } from './prop-mesh';
import { buildArchitecturalRoom, type BuiltArchitecturalRoom } from './room-architect';
import { PicturePace, STANDSTILL_SIZE } from './picture-pace';
import { NightWash, type NightLamp } from './night-wash';
import { Forerunners, shadersReady } from './shaders-ready';
import { alongRide } from './teams';
import { StreetMovers3D, teamsWithLand, throwsShadow, withLand } from './street-movers-3d';
import { StreetScene } from './street-scene';
import { aimSun, colourSun, shadowDepth, sunlightAt, sunlightOver } from './sunlight';
import { Tackle3D } from './tackle-3d';
import { hangRoomLamp, noLamps } from './lamp-light';
import { roomLampOver, windowLightOver } from './window-light';
import { lookedInto } from './decks';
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
  shadowQuality: ShadowQuality;
  /** The shadows are drawn again no sooner than this. */
  shadowEveryMs: number;
  /** Time since the page last drew anything: the only place where a slow graphics card shows. */
  frameMs: number;
  /** The night over the finished picture, where the canvas on top of it doesn't paint that. */
  night?: { dark: number; lamps: readonly NightLamp[] };
}

/** Dots across the shadow map. */
const SHADOW_DOTS: Record<ShadowQuality, number> = { off: 0, low: 512, medium: 1024, high: 2048 };
const LAMP_TINT = new THREE.Color(1.15, 1, 0.78);
const MOONLIGHT = new THREE.Color('#8ea2ea');
/** What is left of a drawn figure's own colours at night. */
const NIGHT_TINT = new THREE.Color('#8b93c4');

/** Whether a picture takes so long (ms, evened out) that it is better off without shadows. */
export const tooSlowForShadows = (pace: number, quality: ShadowQuality): boolean => quality !== 'high' && pace > 70;

/** Changes when the shadows would look different: the light, the view, or somebody in it has moved. */
export function shadowMarks(
  sun: string,
  middle: { x: number; y: number; z: number },
  reach: number,
  moving: readonly { x: number; z: number; yawDeg?: number; bodyLoop?: string }[],
  ...rest: (string | number)[]
): string {
  const near = moving.filter((m) => Math.abs(m.x - middle.x) < reach * 1.5 && Math.abs(m.z - middle.z) < reach * 1.5);
  const at = near.map(
    (m) => `${Math.round(m.x * 12)},${Math.round(m.z * 12)},${m.yawDeg === undefined ? '' : Math.round(m.yawDeg / 10)},${m.bodyLoop ?? ''}`,
  );
  const centre = [middle.x, middle.y, middle.z].map((v) => Math.round(v * 4));
  return [sun, ...centre, reach, ...rest, ...at].join('|');
}

/** How far round the middle of the picture shadows are worth drawing, in metres. */
export function shadowReach(f: OrthoFrustum, kz: number): number {
  const deep = (f.top - f.bottom) / 2 / Math.max(0.4, kz / f.hNorm);
  return Math.max(8, Math.min(44, Math.ceil(Math.max((f.right - f.left) / 2, deep) + 2)));
}

/** Just inside each corner of a room. */
export const cornersOf = (r: { minX: number; maxX: number; minZ: number; maxZ: number }): { x: number; z: number }[] =>
  [r.minX + 0.3, r.maxX - 0.3].flatMap((x) => [r.minZ + 0.3, r.maxZ - 0.3].map((z) => ({ x, z })));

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
  private readonly lookDir = new THREE.Vector3();
  private readonly hasLand = (x: number, z: number): boolean => !this.streetScene?.group.visible || this.streetScene.hasLand(x, z);
  private readonly skyColor = new THREE.Color('#7ca8d4');

  private mats: WorldMaterials | null = null;
  private matsKey = '';
  private streetScene: StreetScene | null = null;
  private readonly movers = new StreetMovers3D();
  private readonly animals = new Animals3D();
  private readonly looseThings = new LooseThings3D();
  private readonly fields = new Fields3D();
  private readonly tackle = new Tackle3D();
  private readonly nightWash = new NightWash();
  private readonly billboards = new ActorBillboards2D();
  private readonly forerunners = new Forerunners();

  private builtRoom: BuiltArchitecturalRoom | null = null;
  private builtZoneId = '';
  private builtPlanRef: unknown = null;
  private builtStyleKey = '';
  private shadowsAt = -1e9;
  private shadowsOf = '';
  /** How long a picture takes lately, in ms. */
  private pace = 16;
  private spareShadows = false;
  private pictures: PicturePace | null = null;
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
      // Asking after every shader stops the page until the graphics card has answered.
      gl.debug.checkShaderErrors = false;
      gl.shadowMap.enabled = true;
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.type = THREE.PCFShadowMap;
    } catch {
      gl = null;
    }
    this.renderer = gl;
    this.available = !!gl;
    if (!gl) return;
    this.pictures = new PicturePace(gl.getContext() as WebGL2RenderingContext);
    this.movers.prepare = (what) => shadersReady(gl, what, this.cam, this.scene);

    this.key.castShadow = true;
    this.key.shadow.bias = -0.00025;
    this.key.shadow.normalBias = 0.04;
    this.fill.position.set(-24, 18, -18);
    this.scene.add(
      this.hemi,
      this.key,
      this.key.target,
      this.fill,
      this.movers.group,
      this.animals.group,
      this.looseThings.group,
      this.fields.group,
      this.tackle.group,
      this.billboards.group,
      this.forerunners.group,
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
    this.forerunners.warmWorld(next);
    this.mats = next;
    this.matsKey = styleKey;
    this.builtStyleKey = styleKey;
    return next;
  }

  /** Every frame, drawn or not: whether the graphics card can take another picture; one on top of those still waiting would hold up the whole page. */
  ready(nowMs: number): boolean {
    this.pictures?.look(nowMs);
    return this.pictures?.ready(nowMs) ?? true;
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
      shadowQuality,
      shadowEveryMs,
      frameMs,
    } = params;

    const safeDpr = Math.max(1, Math.min(2, dpr));
    const strain = shadowQuality === 'high' ? 0 : (this.pictures?.strain ?? 0);
    const sharp = strain > 1 ? STANDSTILL_SIZE : safeDpr;
    if (this.renderer.getPixelRatio() !== sharp) this.renderer.setPixelRatio(sharp);
    const size = this.renderer.getSize(new THREE.Vector2());
    if (Math.round(size.x) !== cw || Math.round(size.y) !== ch) {
      this.renderer.setSize(cw, ch, false);
    }

    const mats = this.ensureMaterials(styleKey, ink, style);
    const outside = zone.kind === 'exterior';
    mats.setLight(daylight01, !outside);
    mats.setWind(elapsed, windForce);

    // Bright and flat by day; the sun gives it its direction, and at night the moon its colour.
    const sun = outside ? sunlightOver(game.world) : sunlightAt(0, 0);
    const night = outside ? Math.max(0, 1 - (daylight01 - 0.18) / 0.5) : 0;
    const lit = Math.max(0, Math.min(1, daylight01));
    this.hemi.intensity = outside ? 0.24 + lit * 0.68 : 0.78;
    this.key.intensity = outside ? 0.3 + lit * 0.95 : 0.65;
    this.fill.intensity = outside ? 0.12 + lit * 0.2 : 0.28;
    this.hemi.color.set('#f5f7ff').lerp(MOONLIGHT, night * 0.7);
    this.key.color.set('#fff8eb').lerp(MOONLIGHT, night * 0.7);
    if (outside) colourSun(this.key, sun);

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

    const sideways = (frustum.left + frustum.right) / 2;
    const middle = { x: target.x + Math.cos(headingRad) * sideways, y: target.y, z: target.z + Math.sin(headingRad) * sideways };
    const { shadow } = this.key;
    this.pace += (Math.min(200, Math.max(frameMs, strain ? this.pictures!.took : 0)) - this.pace) * 0.1;
    // Without a real graphics card the shadows are the first to go, unless they were asked for.
    if (tooSlowForShadows(this.pace, shadowQuality)) this.spareShadows = true;
    else if (shadowQuality === 'high') this.spareShadows = false;
    const dots = outside && !this.spareShadows ? SHADOW_DOTS[shadowQuality] : 0;
    // Weaker than in 3D: a drawing keeps its colours in the shade.
    this.key.castShadow = dots > 0;
    shadow.intensity = dots ? 0.62 * shadowDepth(sky.clouds) : 0;
    if (dots && shadow.mapSize.x !== dots) {
      shadow.mapSize.setScalar(dots);
      shadow.map?.dispose();
      shadow.map = null;
      this.shadowsAt = -1e9;
    }
    aimSun(this.key, sun, middle, shadowReach(frustum, kz));
    const nowMs = performance.now();
    const movers = outside ? withLand(worldCtrl.getStreetMovers(), this.hasLand) : [];
    // The street is drawn a second time for its shadows, so only when something in it has moved, and seldom where that is slow.
    const wait = this.pace > 45 ? Math.max(shadowEveryMs, this.pace * 8) : shadowEveryMs;
    if (dots && nowMs - this.shadowsAt >= wait) {
      const now = shadowMarks(
        sun.key,
        this.key.target.position,
        this.key.shadow.camera.right,
        [...actors, ...movers.filter(throwsShadow)],
        styleKey,
        this.streetScene?.group.children.length ?? 0,
      );
      if (now !== this.shadowsOf || nowMs - this.shadowsAt > 3000) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowsAt = nowMs;
        this.shadowsOf = now;
      }
    }

    const player = worldCtrl.getPlayer();
    const open = worldCtrl.getOpenWorld();

    const steered = outside ? worldCtrl.getRide() : null;
    const driven = steered ? alongRide(steered) : [];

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
      this.streetScene.setDaylight(lit, windowLightOver(game.world));
      this.streetScene.update(open, player.x, player.z);
      this.camPosVec.set(pose.pos.x, pose.pos.y, pose.pos.z);
      this.camTargetVec.set(player.x, player.y + 1, player.z);
      // Indoors the whole room is what one looks at, so a house in front of any corner of it is in the way too.
      const inside = driven.length ? null : open.houseAt(player.x, player.z, player.y);
      this.streetScene.revealPlayer(this.camPosVec, this.camTargetVec, { cutaway: true, occlude: true, along: inside ? cornersOf(inside) : driven });
      this.streetScene.setDrawings(worldCtrl.getDrawings());
      this.streetScene.updateDoors([player, ...worldCtrl.getNpcsInRoom()], open.getOpenDoorKeys(), open.getClosedDoorKeys(), dt);
      const ride = worldCtrl.getRide();
      this.streetScene.setRide(ride, (rx, rz) => worldCtrl.groundAt(rx, rz), dt, ride && lookedInto(ride) ? { x: player.x, z: player.z } : null);
      this.streetScene.setOars(ride, elapsed);
      this.skyColor.set(sky.horizon || sky.top || '#7ca8d4');
      this.scene.background = this.skyColor;
      this.streetScene.setHorizon(game.world, player, this.skyColor, sky, this.cam, this.cam.getWorldDirection(this.lookDir));
      const submerged = !!worldCtrl.under && worldCtrl.under.metres > 0.5;
      this.streetScene.setWater(open, player, worldCtrl.diving, submerged, dt, elapsed, lit);

      this.movers.group.visible = true;
      const street = this.streetScene;
      this.movers.update(
        movers.filter((m) => !m.from || street.stands(m.from.x, m.from.z)),
        mats,
        dt,
        ride?.spec.deck ? 'ride' : null,
        ride && lookedInto(ride) ? { x: player.x, z: player.z } : null,
      );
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
        ...teamsWithLand(worldCtrl.getAnimals(), this.hasLand),
        ...worldCtrl.getCreatures().map((c) => ({ ...c, y: worldCtrl.groundAt(c.x, c.z) + c.up, w: 0.2, h: 0.3, d: 0.3, ridden: false })),
      ],
      mats,
      { x: player.x, z: player.z, sees: () => true },
    );
    this.looseThings.update(worldCtrl.getLooseThings(), mats, this.hasLand);
    const fishing = worldCtrl.getTackle();
    this.tackle.update(fishing ? fishing.tackle : null, fishing ? fishing.ground : 0);

    // Leaves open up in front of the player, and of the whole of what they drive.
    const [tail, nose] = [driven[0] ?? player, driven[driven.length - 1] ?? player];
    mats.seeThrough(
      this.cam,
      { x: (tail.x + nose.x) / 2, y: player.y + 1, z: (tail.z + nose.z) / 2 },
      outside ? Math.max(1.8, Math.hypot(nose.x - tail.x, nose.z - tail.z) / 2 + 0.6) : 0,
    );
    const roomHere = outside && open ? open.houseAt(player.x, player.z, player.y) : null;
    const lamp = roomHere && roomLampOver(game.world, roomHere, daylight01);
    const street = outside ? this.streetScene : null;
    if (street) street.shineLamps(this.cam, middle, this.key.shadow.camera.right + 8);
    else noLamps();
    hangRoomLamp(
      this.cam,
      roomHere && lamp && { ...lamp, x: (roomHere.minX + roomHere.maxX) / 2, y: roomHere.floorY + 2.3, z: (roomHere.minZ + roomHere.maxZ) / 2 },
    );
    this.billboards.sync(actors, headingRad, s, ky, safeDpr, tilted, {
      sunWay: dots ? Math.atan2(sun.x, sun.z) : null,
      tint: (x, z, into) =>
        into
          .set(0xffffff)
          .lerp(NIGHT_TINT, night)
          .lerp(LAMP_TINT, Math.max(street?.lampAt(x, z) ?? 0, roomHere && open?.houseAt(x, z, player.y) ? (lamp?.level ?? 0) : 0) * 0.85),
    });

    this.renderer.render(this.scene, this.cam);
    if (params.night && this.nightWash.place(cw, ch, params.night.dark, params.night.lamps)) this.nightWash.render(this.renderer);
    this.pictures?.drawn(performance.now());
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
    this.nightWash.dispose();
    this.billboards.dispose();
    this.forerunners.dispose();
    this.mats?.dispose();
    this.mats = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
  }
}
