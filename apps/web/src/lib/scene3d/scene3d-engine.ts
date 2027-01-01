import * as THREE from 'three';
import {
  designStamp,
  districtKitOf,
  floorplanOfPlace,
  type RoomTemplate,
  furnitureBookOf,
  resolveWorldProfile,
  roomFurniture,
  roomsOfPlace,
  worldKitOf,
  type ArtStylePreset,
  type FurnitureBook,
  type FurnitureDesign,
  type WorldKitId,
} from '@lifesim/bundled';
import { ADULT_AGE, type Game, type Place } from '@lifesim/engine';
import { buildProceduralAnimeRig } from '../rig3d/procedural-anime-rig';
import { getActiveAnatomyDetail } from '../rig3d/anatomy-detail';
import { beginFlatAnimeScenePass, isPixelShaderStyle, type Flat2DRenderStyle } from '../rig3d/flat-anime-uniforms';
import { resolveStyleProfile } from '../rig3d/style-profile';
import type { BodyAnimationId, Rig3DInstance } from '../rig3d/rig3d-types';
import { loadVrmOrGlbFromBuffer } from '../rig3d/vrm-loader';
import { rig3DAnimationHooksOf } from '../rig3d/mod-hooks';
import { createZipBlob, type ZipInputFile } from '../rig3d/zip-store';
import { renderPixelGrid } from '../rig2d/pixel-art-pass';
import { buildInteriorZone, type InteriorZone } from '../world/world-controller';
import { buildArchitecturalRoom, type BuiltArchitecturalRoom } from '../world/room-architect';
import { buildRoomActivityStations } from '../world/activity-stations';
import { StreetScene } from '../world/street-scene';
import { OpenWorld } from '../world/open-world';
import { createWorldMaterials, disposeParts, type WorldMaterials } from '../world/prop-mesh';
import { seatLift } from '../world/chibi-figure';
import { belongingsOf } from '../world/arranged-room';
import { designGroup } from '../world/furniture-mesh';
import { setBelongings } from '../world/room-template-use';
import { propEraForKit } from '../world/era-props';
import { skyAt } from '../sky';
import { aimSun, colourSun, sunlightAt } from '../world/sunlight';
import { CREATOR_ASSET_CATALOG, buildCatalogAssetMesh } from '../export/asset-catalog-exporter';
import { canRenderCustomMeshOverrides, customAssetOverrides, disposeImportedGroup, validateAndNormalizeGlb } from '../export/asset-importer';
import { exportScene, type SceneExportFormat, type SceneExportOptions, type SceneExportResult } from '../export/scene-exporter';
import { canUseWearMode } from './scene3d-bridge';
import {
  sampleActorTrack,
  sampleCameraTrack,
  type FurnitureHotspot,
  type Scene3DActor,
  type Scene3DAtmosphere,
  type Scene3DLocation,
  type Scene3DProject,
  type Scene3DProp,
} from './scene3d-types';

const skyDaylight = (sky: { night: boolean; clouds?: number }): number =>
  Math.max(0.18, Math.min(1, (sky.night ? 0.24 : 0.92) * (1 - (sky.clouds ?? 0) * 0.28)));

type Selection = { kind: 'actor' | 'prop'; id: string } | null;

interface MountedActor {
  id: string;
  sig: string;
  rig: Rig3DInstance | null;
  customRig: Rig3DInstance | null;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  name: string;
  lastClip: string;
  lastSeat?: number;
  lastExpr: string;
}

interface MountedProp {
  id: string;
  sig: string;
  group: THREE.Group;
  dispose: () => void;
}

type Piece = { id: string; slot: string; name: string; design?: FurnitureDesign };

export class Scene3DEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private readonly sunLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
  private readonly fillLight = new THREE.DirectionalLight(0x9fb8ff, 0.75);
  private readonly rimLight = new THREE.DirectionalLight(0xffd2a1, 1.3);
  private readonly hemiLight = new THREE.HemisphereLight(0xdce8ff, 0x454354, 1.0);

  private readonly locationGroup = new THREE.Group();
  private readonly actorsGroup = new THREE.Group();
  private readonly propsGroup = new THREE.Group();
  private readonly helpersGroup = new THREE.Group();

  private readonly selectionRing: THREE.Mesh;
  private readonly hotspotMeshes = new Map<string, { mesh: THREE.Mesh; spot: FurnitureHotspot }>();
  private weatherPoints: THREE.Points | null = null;
  private weatherKind: string = 'clear';
  private weatherBounds = 18;

  private mats: WorldMaterials | null = null;
  private builtRoom: BuiltArchitecturalRoom | null = null;
  private streetScene: StreetScene | null = null;
  private openWorld: OpenWorld | null = null;
  private loadedGame: Game | null = null;
  private exteriorOrigin = { x: 0, y: 0, z: 0 };
  private loadedLocKey = '';
  private currentEra: ReturnType<typeof propEraForKit> = 'modern';
  private currentRoom: InteriorZone | null = null;
  private currentKit: WorldKitId | null = null;
  private book?: FurnitureBook;
  hotspots: FurnitureHotspot[] = [];

  private mountedActors = new Map<string, MountedActor>();
  private mountedProps = new Map<string, MountedProp>();
  private activeAtmo: Scene3DAtmosphere | null = null;
  private activeStyle: ArtStylePreset | null = null;

  // Interactive camera orbit state (driven when user drags/flies, overridden by timeline playback)
  private orbitTarget = new THREE.Vector3(0, 1.0, 0);
  private orbitYaw = 0.65;
  private orbitPitch = 0.24;
  private orbitDist = 4.6;
  private userControllingCam = false;

  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private dragging: { kind: 'actor' | 'prop'; id: string; offset: THREE.Vector3; baseY: number } | null = null;
  private orbiting = false;
  private panning = false;
  private lastPtr = { x: 0, y: 0 };
  private keysHeld = new Set<string>();
  private selected: Selection = null;
  private pixelOverlayCanvas: HTMLCanvasElement | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.camera = new THREE.PerspectiveCamera(42, Math.max(0.5, (canvas.clientWidth || 1280) / Math.max(1, canvas.clientHeight || 720)), 0.08, 220);
    this.resize(canvas.clientWidth || 960, canvas.clientHeight || 540);

    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.setScalar(1024);
    this.sunLight.position.set(5, 8, 6);
    this.fillLight.position.set(-6, 4, 4);
    this.rimLight.position.set(-4, 5, -6);

    this.scene.add(this.sunLight, this.fillLight, this.rimLight, this.hemiLight);
    this.scene.add(this.locationGroup, this.actorsGroup, this.propsGroup, this.helpersGroup);

    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb64d, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.visible = false;
    this.selectionRing.position.y = 0.025;
    this.selectionRing.userData.isStageHelper = true;
    this.helpersGroup.add(this.selectionRing);
    this.helpersGroup.userData.isStageHelper = true;

    this.mats = createWorldMaterials({ cel: false, ink: null });
    this.syncCameraFromOrbit();
  }

  resize(width: number, height: number): void {
    const w = Math.max(200, Math.round(width));
    const h = Math.max(160, Math.round(height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private disposeLocation(): void {
    if (this.builtRoom) {
      this.locationGroup.remove(this.builtRoom.group);
      this.builtRoom.dispose();
      this.builtRoom = null;
    }
    if (this.streetScene) {
      this.locationGroup.remove(this.streetScene.group);
      this.streetScene.dispose();
      this.streetScene = null;
    }
    this.openWorld = null;
    this.loadedGame = null;
    this.exteriorOrigin = { x: 0, y: 0, z: 0 };
    this.currentRoom = null;
    for (const { mesh } of this.hotspotMeshes.values()) {
      this.helpersGroup.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.hotspotMeshes.clear();
    this.hotspots = [];
  }

  loadLocation(
    loc: Scene3DLocation,
    game: Game | null,
    opts: { minute?: number; mpConnected?: boolean; set?: RoomTemplate } = {},
  ): FurnitureHotspot[] {
    if (!game) return [];
    const locKey = `${loc.packId}:${loc.placeId}:${loc.mode}:${loc.roomId ?? ''}:${Math.round(loc.worldX)}:${Math.round(loc.worldZ)}:${opts.set && loc.mode === 'interior' ? JSON.stringify(opts.set) : ''}`;
    if (locKey === this.loadedLocKey) return this.hotspots;
    this.disposeLocation();
    this.loadedLocKey = locKey;
    this.loadedGame = game;
    if (!this.mats) this.mats = createWorldMaterials({ cel: false, ink: null });

    const place = (game.world.places[loc.placeId] ?? Object.values(game.world.places)[0]) as Place | undefined;
    const wp = resolveWorldProfile(game, place?.district);
    const kit = (place?.district ? districtKitOf(game.world, place.district) : worldKitOf(game.world))?.id ?? null;
    this.currentEra = propEraForKit(wp.eraFamily);
    this.currentKit = kit;
    this.book = furnitureBookOf(game.content);

    if (loc.mode === 'interior' && place) {
      const rooms = roomsOfPlace(place);
      const room = (loc.roomId ? rooms.find((r) => r.id === loc.roomId) : rooms[0]) ?? rooms[0];
      if (room) {
        const fp = floorplanOfPlace(place);
        // What somebody made themselves stands where they put it in their life, unless the scene has a set of its own.
        const designs = opts.set ? [] : roomFurniture<Piece>(game, place.id).filter((f) => f.roomId === room.id && f.def.design);
        const belongs = opts.set ? setBelongings(opts.set, this.book, kit) : belongingsOf(game, place.id, kit);
        const fpRoom = fp?.rooms.find((r) => r.room.id === room.id);
        const zone = buildInteriorZone(place, room, fpRoom, designs, kit, [], undefined, undefined, undefined, this.book, belongs);
        this.currentRoom = zone;
        const allowOverrides = canRenderCustomMeshOverrides(!!opts.mpConnected);
        const built = buildArchitecturalRoom({
          game,
          place,
          zone,
          cameraMode: 'free-orbit',
          actorAge: ADULT_AGE,
          allowAdultProps: false,
          enabledPropIds: [],
          minute: opts.minute ?? 1050,
          screenStyle: wp.capabilities.screens,
          screenGlowHex: wp.atmosphere.screenGlowHex,
          ambientTintHex: wp.atmosphere.ambientTintHex,
          eraFamily: wp.eraFamily,
          roomPalette: {
            floorHex: wp.atmosphere.floorHex,
            wallHex: wp.atmosphere.wallHex,
            trimHex: wp.atmosphere.trimHex,
            ceilingHex: wp.atmosphere.ceilingHex,
            rugHex: wp.atmosphere.rugHex,
            wallFinish: wp.atmosphere.wallFinish,
            floorKind: wp.atmosphere.floorKind,
          },
          mats: this.mats,
          customPropOverrides: allowOverrides ? customAssetOverrides.getPropBufferMap() : undefined,
        });
        this.builtRoom = built;
        this.locationGroup.add(built.group);

        const stations = buildRoomActivityStations(place, room, zone, kit);
        const spots: FurnitureHotspot[] = [];
        const markerGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.025, 20);
        for (const st of stations.slice(0, 18)) {
          const clip =
            st.posture === 'lie'
              ? 'lying'
              : st.posture === 'sit'
                ? 'seated'
                : st.kind === 'wash' || st.kind === 'toilet' || st.kind === 'grooming'
                  ? 'idle'
                  : 'talking';
          const seatM = st.posture === 'lie' ? (st.seatHeightM ?? 0.5) : st.posture === 'sit' ? (st.seatHeightM ?? 0.45) : undefined;
          const spot: FurnitureHotspot = {
            id: st.id,
            label: st.label,
            kind: st.furnitureType ?? st.kind,
            x: Math.round(st.x * 100) / 100,
            y: 0,
            z: Math.round(st.z * 100) / 100,
            yawDeg: Math.round((((st.yaw ?? Math.atan2(-st.x, -st.z)) * 180) / Math.PI + 360) % 360),
            suggestedClip: clip,
            ...(seatM === undefined ? {} : { seatM }),
          };
          spots.push(spot);
          const markerMat = new THREE.MeshBasicMaterial({
            color: st.posture === 'sit' || st.posture === 'lie' ? 0x38bdf8 : 0x6ee7b7,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(markerGeo.clone(), markerMat);
          mesh.position.set(spot.x, 0.02, spot.z);
          mesh.userData = { isStageHelper: true, hotspotId: spot.id };
          this.helpersGroup.add(mesh);
          this.hotspotMeshes.set(spot.id, { mesh, spot });
        }
        this.hotspots = spots;
        return spots;
      }
    }

    // Exterior real 3D street / plaza / park chunks
    const ow = new OpenWorld(game.world);
    this.openWorld = ow;
    const door = ow.doorOf(place?.id ?? loc.placeId);
    const cx = loc.worldX || door?.x || 0;
    const cz = loc.worldZ || (door ? door.z + 3.0 : 0);
    const cy = ow.groundAt(cx, cz);
    this.exteriorOrigin = { x: cx, y: cy, z: cz };

    const allowOverrides = canRenderCustomMeshOverrides(!!opts.mpConnected);
    const street = new StreetScene(
      this.mats,
      (id) => (allowOverrides ? customAssetOverrides.getBuffer(`building:${id}`) : null),
      () => {},
    );
    // StreetScene.update builds one chunk per call; pump it so the street surrounds the cast immediately.
    for (let i = 0; i < 16; i++) {
      if (!street.update(ow, cx, cz)) break;
    }
    street.group.position.set(-cx, -cy, -cz);
    const sky = skyAt(opts.minute ?? 1050, this.activeAtmo?.weather);
    street.setDaylight(Math.max(0.08, Math.min(1, skyDaylight(sky) * 0.9)));
    street.setHorizon(game.world, { x: cx, y: cy + 1.6, z: cz }, new THREE.Color(sky.horizon || '#c4e0f2'), sky);
    this.streetScene = street;
    this.locationGroup.add(street.group);
    return [];
  }

  getRoomBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
    if (!this.currentRoom) return null;
    const b = this.currentRoom.bounds;
    return { minX: b.minX + 0.35, maxX: b.maxX - 0.35, minZ: b.minZ + 0.35, maxZ: b.maxZ - 0.35 };
  }

  syncActors(actors: readonly Scene3DActor[], style: ArtStylePreset, mpConnected = false): void {
    this.activeStyle = style;
    const liveIds = new Set(actors.map((a) => a.id));
    for (const [id, m] of this.mountedActors.entries()) {
      if (!liveIds.has(id)) {
        m.rig?.dispose();
        m.customRig?.dispose();
        this.actorsGroup.remove(m.root);
        m.hitMesh.geometry.dispose();
        (m.hitMesh.material as THREE.Material).dispose();
        this.mountedActors.delete(id);
      }
    }

    const allowOverrides = canRenderCustomMeshOverrides(mpConnected);
    for (const actor of actors) {
      const wear = canUseWearMode(actor.palette, actor.wear) ? actor.wear : 'clothed';
      const customSlot = allowOverrides ? actor.customSlotKey : null;
      const sig = `${actor.species}|${wear}|${actor.palette.hair}|${actor.palette.top}|${actor.palette.bottom}|${actor.palette.skin}|${customSlot ?? ''}|${style.id}`;
      let mounted = this.mountedActors.get(actor.id);
      if (!mounted || mounted.sig !== sig) {
        if (mounted) {
          mounted.rig?.dispose();
          mounted.customRig?.dispose();
          this.actorsGroup.remove(mounted.root);
          mounted.hitMesh.geometry.dispose();
          (mounted.hitMesh.material as THREE.Material).dispose();
        }
        const root = new THREE.Group();
        root.name = `actor_${actor.id}`;
        const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.72, 10), new THREE.MeshBasicMaterial({ visible: false }));
        hitMesh.position.y = 0.86;
        hitMesh.userData = { isStageHelper: true, selectKind: 'actor', selectId: actor.id };
        root.add(hitMesh);

        const pal = { ...actor.palette, dressState: wear };
        let rig: Rig3DInstance | null = null;
        try {
          rig = buildProceduralAnimeRig(pal, style.render, {
            detailPreset: { ...getActiveAnatomyDetail(), regionSubdivision: 0, adaptiveNearCamera: false },
          });
          rig.setDetailViewDistance?.(1.6);
          root.add(rig.root);
        } catch {
          // Graceful fallback capsule if rig build throws
          const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.1, 4, 8), new THREE.MeshStandardMaterial({ color: pal.top }));
          cap.position.y = 0.85;
          root.add(cap);
        }
        mounted = { id: actor.id, sig, rig, customRig: null, root, hitMesh, name: actor.name, lastClip: '', lastExpr: '' };
        this.actorsGroup.add(root);
        this.mountedActors.set(actor.id, mounted);

        if (customSlot) {
          const buf = customAssetOverrides.getBuffer(customSlot);
          if (buf) {
            const target = mounted;
            void loadVrmOrGlbFromBuffer(buf)
              .then((loaded) => {
                if (this.mountedActors.get(actor.id) !== target || !loaded) {
                  loaded?.dispose();
                  return;
                }
                if (target.rig) target.rig.root.visible = false;
                target.customRig = loaded;
                target.root.add(loaded.root);
              })
              .catch(() => {});
          }
        }
      }
      mounted.name = actor.name;
    }
  }

  syncProps(props: readonly Scene3DProp[], mpConnected = false): void {
    const liveIds = new Set(props.map((p) => p.id));
    for (const [id, m] of this.mountedProps.entries()) {
      if (!liveIds.has(id)) {
        this.propsGroup.remove(m.group);
        m.dispose();
        this.mountedProps.delete(id);
      }
    }
    const allowOverrides = canRenderCustomMeshOverrides(mpConnected);
    for (const prop of props) {
      const sig = `${prop.design ? `${designStamp(prop.design)}:${this.currentKit}` : (prop.catalogId ?? '')}|${allowOverrides ? (prop.customSlotKey ?? '') : ''}|${this.currentEra}`;
      let mounted = this.mountedProps.get(prop.id);
      if (!mounted || mounted.sig !== sig) {
        if (mounted) {
          this.propsGroup.remove(mounted.group);
          mounted.dispose();
        }
        const wrapper = new THREE.Group();
        wrapper.name = `prop_${prop.id}`;
        wrapper.userData = { selectKind: 'prop', selectId: prop.id };
        let disposeFn = () => {};
        const entry = prop.catalogId ? CREATOR_ASSET_CATALOG.find((e) => e.id === prop.catalogId) : undefined;
        if (prop.design && this.mats) {
          const group = designGroup(prop.design, this.mats, { book: this.book, kit: this.currentKit });
          group.traverse((o) => Object.assign(o.userData, { selectKind: 'prop', selectId: prop.id }));
          wrapper.add(group);
          disposeFn = () => disposeParts(group);
        } else if (entry && this.mats) {
          const built = buildCatalogAssetMesh(entry, { era: this.currentEra, mats: this.mats });
          built.group.traverse((o) => {
            o.userData.selectKind = 'prop';
            o.userData.selectId = prop.id;
          });
          wrapper.add(built.group);
          disposeFn = built.dispose;
        } else {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
          box.position.y = 0.3;
          box.userData = { selectKind: 'prop', selectId: prop.id };
          wrapper.add(box);
          disposeFn = () => {
            box.geometry.dispose();
            (box.material as THREE.Material).dispose();
          };
        }
        mounted = { id: prop.id, sig, group: wrapper, dispose: disposeFn };
        this.propsGroup.add(wrapper);
        this.mountedProps.set(prop.id, mounted);

        if (allowOverrides && prop.customSlotKey) {
          const buf = customAssetOverrides.getBuffer(prop.customSlotKey);
          if (buf) {
            const target = mounted;
            void validateAndNormalizeGlb(buf, { filename: prop.label })
              .then((res) => {
                if (!res.ok || this.mountedProps.get(prop.id) !== target) return;
                target.group.clear();
                res.group.traverse((o: THREE.Object3D) => {
                  o.userData.selectKind = 'prop';
                  o.userData.selectId = prop.id;
                });
                target.group.add(res.group);
                target.dispose = () => disposeImportedGroup(res.group);
              })
              .catch(() => {});
          }
        }
      }
      mounted.group.position.set(prop.x, prop.y, prop.z);
      mounted.group.rotation.y = (prop.yawDeg * Math.PI) / 180;
      mounted.group.scale.setScalar(prop.scale);
    }
  }

  private ensureWeather(kind: Scene3DAtmosphere['weather']): void {
    if (kind === this.weatherKind) return;
    if (this.weatherPoints) {
      this.scene.remove(this.weatherPoints);
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
      this.weatherPoints = null;
    }
    this.weatherKind = kind;
    if (kind !== 'rain' && kind !== 'snow') return;
    const count = kind === 'rain' ? 420 : 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * this.weatherBounds;
      positions[i * 3 + 1] = Math.random() * 9;
      positions[i * 3 + 2] = (Math.random() - 0.5) * this.weatherBounds;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: kind === 'rain' ? 0xbdd8ff : 0xffffff,
      size: kind === 'rain' ? 0.09 : 0.14,
      transparent: true,
      opacity: kind === 'rain' ? 0.65 : 0.85,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.weatherPoints.userData.isStageHelper = true;
    this.scene.add(this.weatherPoints);
  }

  applyAtmosphere(atmo: Scene3DAtmosphere): void {
    this.activeAtmo = atmo;
    const sky = skyAt(atmo.timeMinutes, atmo.weather);
    const sun = sunlightAt(atmo.timeMinutes);
    colourSun(this.sunLight, sun);
    aimSun(this.sunLight, sun, new THREE.Vector3(0, 0, 0), 18);

    // Warmth shift (-1 cool .. +1 warm)
    const warm = new THREE.Color(atmo.warmth >= 0 ? 0xffc88c : 0x99c8ff);
    this.sunLight.color.lerp(warm, Math.abs(atmo.warmth) * 0.45);
    this.sunLight.intensity *= atmo.keyIntensity;
    this.fillLight.intensity = 0.85 * atmo.fillIntensity;
    this.rimLight.intensity = 1.45 * atmo.rimIntensity;
    this.hemiLight.intensity = Math.max(0.28, skyDaylight(sky) * 1.15 * atmo.fillIntensity);

    const bgHex = sky.horizon || '#2a3346';
    this.scene.background = new THREE.Color(bgHex);
    const fogNear = atmo.weather === 'fog' ? 4 : this.streetScene ? 18 : 26;
    const fogFar = atmo.weather === 'fog' ? 20 : this.streetScene ? 64 : 60;
    this.scene.fog = new THREE.Fog(bgHex, fogNear, fogFar);
    if (this.streetScene) {
      this.streetScene.setDaylight(Math.max(0.08, Math.min(1, skyDaylight(sky) * 0.9)));
      if (this.loadedGame) {
        this.streetScene.setHorizon(
          this.loadedGame.world,
          { x: this.exteriorOrigin.x, y: this.exteriorOrigin.y + 1.6, z: this.exteriorOrigin.z },
          new THREE.Color(bgHex),
          sky,
        );
      }
    }
    this.ensureWeather(atmo.weather);
  }

  private updateWeatherParticles(dt: number): void {
    if (!this.weatherPoints) return;
    const attr = this.weatherPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    const speed = this.weatherKind === 'rain' ? 11 : 1.4;
    const drift = this.weatherKind === 'rain' ? -1.1 : 0.45;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) - speed * dt;
      let x = attr.getX(i) + drift * dt;
      if (y < 0) y = 9;
      if (x < -this.weatherBounds / 2) x += this.weatherBounds;
      if (x > this.weatherBounds / 2) x -= this.weatherBounds;
      attr.setXY(i, x, y);
    }
    attr.needsUpdate = true;
  }

  setSelection(sel: Selection): void {
    this.selected = sel;
    this.selectionRing.visible = !!sel;
  }

  setCameraView(pos: [number, number, number], target: [number, number, number], fov = 42): void {
    this.userControllingCam = true;
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.orbitTarget.set(target[0], target[1], target[2]);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.orbitTarget);
    const d = this.camera.position.clone().sub(this.orbitTarget);
    this.orbitDist = Math.max(0.8, d.length());
    this.orbitYaw = Math.atan2(d.x, d.z);
    this.orbitPitch = Math.asin(Math.max(-0.95, Math.min(0.95, d.y / this.orbitDist)));
  }

  releaseCameraToTrack(): void {
    this.userControllingCam = false;
  }

  getCameraSnapshot(): { pos: [number, number, number]; target: [number, number, number]; fov: number } {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      pos: [r2(this.camera.position.x), r2(this.camera.position.y), r2(this.camera.position.z)],
      target: [r2(this.orbitTarget.x), r2(this.orbitTarget.y), r2(this.orbitTarget.z)],
      fov: Math.round(this.camera.fov),
    };
  }

  private syncCameraFromOrbit(): void {
    const cx = Math.cos(this.orbitPitch) * Math.sin(this.orbitYaw) * this.orbitDist;
    const cy = Math.sin(this.orbitPitch) * this.orbitDist;
    const cz = Math.cos(this.orbitPitch) * Math.cos(this.orbitYaw) * this.orbitDist;
    this.camera.position.set(this.orbitTarget.x + cx, Math.max(0.15, this.orbitTarget.y + cy), this.orbitTarget.z + cz);
    this.camera.lookAt(this.orbitTarget);
  }

  updateFrame(project: Scene3DProject, frame: number, dt: number, forceTrackCamera = false): void {
    if (this.keysHeld.size && !forceTrackCamera) {
      const speed = 3.2 * dt;
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd);
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) fwd.normalize();
      const right = new THREE.Vector3().crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
      if (this.keysHeld.has('KeyW')) this.orbitTarget.addScaledVector(fwd, speed);
      if (this.keysHeld.has('KeyS')) this.orbitTarget.addScaledVector(fwd, -speed);
      if (this.keysHeld.has('KeyD')) this.orbitTarget.addScaledVector(right, speed);
      if (this.keysHeld.has('KeyA')) this.orbitTarget.addScaledVector(right, -speed);
      if (this.keysHeld.has('KeyE')) this.orbitTarget.y += speed * 0.6;
      if (this.keysHeld.has('KeyQ')) this.orbitTarget.y = Math.max(0.2, this.orbitTarget.y - speed * 0.6);
      this.userControllingCam = true;
      this.syncCameraFromOrbit();
    }

    if (forceTrackCamera || !this.userControllingCam) {
      const camState = sampleCameraTrack(project.cameraKeys, frame);
      this.camera.position.set(camState.pos[0], camState.pos[1], camState.pos[2]);
      this.orbitTarget.set(camState.target[0], camState.target[1], camState.target[2]);
      this.camera.fov = camState.fov;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.orbitTarget);
    }

    const tSec = frame / Math.max(1, project.fps);
    for (const actor of project.actors) {
      const mounted = this.mountedActors.get(actor.id);
      if (!mounted) continue;
      const st = sampleActorTrack(actor, frame);
      mounted.root.position.set(st.x, st.y, st.z);
      mounted.root.rotation.y = (st.yawDeg * Math.PI) / 180;
      if (mounted.rig) {
        const modHooks = rig3DAnimationHooksOf({
          actorAge: actor.palette.age ?? 0,
          includeAdult: canUseWearMode(actor.palette, actor.wear) && actor.wear === 'uncensored',
        });
        const mod = modHooks.find((h) => `mod:${h.id}` === st.clip);
        const loop = (mod ? mod.bodyLoop : st.clip) as BodyAnimationId;
        const on = st.seatM !== undefined && (loop === 'seated' || loop === 'lying') ? st.seatM : undefined;
        if (mounted.lastSeat !== on || mounted.lastClip !== st.clip) {
          mounted.rig.setFurnitureSupport?.(on === undefined ? undefined : { bodyLoop: loop, seatHeightM: on });
          mounted.lastSeat = on;
        }
        if (mounted.lastClip !== st.clip || mounted.lastExpr !== st.expression) {
          mounted.rig.setAnimationState?.({ bodyLoop: loop, activeModAnimationId: mod?.id ?? null, localFloor: true });
          mounted.rig.setExpression?.(st.expression);
          mounted.lastClip = st.clip;
          mounted.lastExpr = st.expression;
        }
        mounted.rig.update(Math.max(0.016, dt), tSec, undefined, false);
        // A body that can't be fitted to a seat rests on it at the height of its hips.
        if (on !== undefined && !mounted.rig.setFurnitureSupport) {
          mounted.root.updateMatrixWorld(true);
          const { lHip, rHip } = mounted.rig.getJointWorldPositions();
          if (lHip && rHip) mounted.root.position.y += seatLift(loop, (lHip.y + rHip.y) / 2 - st.y, on);
        }
      }
      if (this.selected?.kind === 'actor' && this.selected.id === actor.id) {
        this.selectionRing.position.set(st.x, st.y + 0.025, st.z);
      }
    }

    if (this.selected?.kind === 'prop') {
      const p = project.props.find((x) => x.id === this.selected!.id);
      if (p) this.selectionRing.position.set(p.x, p.y + 0.025, p.z);
    }

    this.updateWeatherParticles(dt);
    this.renderOnce();
  }

  renderOnce(hideHelpers = false): void {
    const prevHelpers = this.helpersGroup.visible;
    if (hideHelpers) this.helpersGroup.visible = false;

    let restoreShader: (() => void) | undefined;
    try {
      const shader = this.activeAtmo?.shader ?? 'standard';
      if (shader !== 'standard' && this.activeStyle) {
        restoreShader = beginFlatAnimeScenePass(
          this.scene,
          { renderer: this.renderer, keyLight: this.sunLight, rimLight: this.rimLight, hemiLight: this.hemiLight },
          this.activeStyle.render,
          resolveStyleProfile(this.activeStyle.render),
          { transparentBackdrop: false, renderStyle: shader as Flat2DRenderStyle },
        );
      }
      this.renderer.render(this.scene, this.camera);
      if (shader !== 'standard' && isPixelShaderStyle(shader as Flat2DRenderStyle)) {
        const w = this.canvas.width;
        const h = this.canvas.height;
        const grid = renderPixelGrid(this.canvas, { preset: 'modern', targetHeight: Math.max(120, Math.round(h / 3)), transparent: false });
        if (grid) {
          const ctx = (this.pixelOverlayCanvas ??= document.createElement('canvas')).getContext('2d');
          if (ctx) {
            this.pixelOverlayCanvas!.width = w;
            this.pixelOverlayCanvas!.height = h;
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(grid, 0, 0, w, h);
          }
        }
      }
    } finally {
      restoreShader?.();
      this.helpersGroup.visible = prevHelpers;
    }
  }

  private pointerNdc(e: PointerEvent): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  onPointerDown(
    e: PointerEvent,
    callbacks: {
      onSelect: (sel: Selection) => void;
      onSnapHotspot: (spot: FurnitureHotspot) => void;
    },
  ): void {
    this.lastPtr = { x: e.clientX, y: e.clientY };
    const ndc = this.pointerNdc(e);
    this.raycaster.setFromCamera(ndc, this.camera);

    if (e.button === 2 || e.shiftKey) {
      this.panning = true;
      return;
    }

    // Check furniture hotspots first when an actor is selected
    if (this.selected?.kind === 'actor' && this.hotspotMeshes.size) {
      const markers = [...this.hotspotMeshes.values()].map((h) => h.mesh);
      const hits = this.raycaster.intersectObjects(markers, false);
      if (hits.length) {
        const hid = hits[0]!.object.userData?.hotspotId as string | undefined;
        const found = hid ? this.hotspotMeshes.get(hid)?.spot : undefined;
        if (found) {
          callbacks.onSnapHotspot(found);
          return;
        }
      }
    }

    // Check actors & props for select + drag
    const pickTargets: THREE.Object3D[] = [];
    for (const m of this.mountedActors.values()) pickTargets.push(m.hitMesh);
    for (const p of this.mountedProps.values()) pickTargets.push(p.group);
    const hits = this.raycaster.intersectObjects(pickTargets, true);
    if (hits.length) {
      let node: THREE.Object3D | null = hits[0]!.object;
      while (node && !node.userData?.selectKind) node = node.parent;
      if (node?.userData?.selectKind) {
        const kind = node.userData.selectKind as 'actor' | 'prop';
        const id = String(node.userData.selectId);
        this.setSelection({ kind, id });
        callbacks.onSelect({ kind, id });
        const objPos =
          kind === 'actor'
            ? (this.mountedActors.get(id)?.root.position ?? new THREE.Vector3())
            : (this.mountedProps.get(id)?.group.position ?? new THREE.Vector3());
        this.floorPlane.constant = -objPos.y;
        const hitPt = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(this.floorPlane, hitPt)) {
          this.dragging = { kind, id, offset: objPos.clone().sub(hitPt), baseY: objPos.y };
        }
        return;
      }
    }

    this.orbiting = true;
    this.userControllingCam = true;
  }

  onPointerMove(e: PointerEvent, onMoveEntity: (kind: 'actor' | 'prop', id: string, x: number, y: number, z: number) => void): void {
    const dx = e.clientX - this.lastPtr.x;
    const dy = e.clientY - this.lastPtr.y;
    this.lastPtr = { x: e.clientX, y: e.clientY };

    if (this.dragging) {
      const ndc = this.pointerNdc(e);
      this.raycaster.setFromCamera(ndc, this.camera);
      const hitPt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.floorPlane, hitPt)) {
        const next = hitPt.add(this.dragging.offset);
        const bounds = this.getRoomBounds();
        const x = bounds ? Math.max(bounds.minX, Math.min(bounds.maxX, next.x)) : next.x;
        const z = bounds ? Math.max(bounds.minZ, Math.min(bounds.maxZ, next.z)) : next.z;
        onMoveEntity(this.dragging.kind, this.dragging.id, Math.round(x * 100) / 100, this.dragging.baseY, Math.round(z * 100) / 100);
      }
      return;
    }
    if (this.orbiting) {
      this.orbitYaw -= dx * 0.0065;
      this.orbitPitch = Math.max(-0.2, Math.min(1.38, this.orbitPitch + dy * 0.006));
      this.syncCameraFromOrbit();
      return;
    }
    if (this.panning) {
      const scale = this.orbitDist * 0.0018;
      const right = new THREE.Vector3();
      const up = new THREE.Vector3();
      this.camera.matrix.extractBasis(right, up, new THREE.Vector3());
      this.orbitTarget.addScaledVector(right, -dx * scale);
      this.orbitTarget.addScaledVector(up, dy * scale);
      this.syncCameraFromOrbit();
    }
  }

  onPointerUp(): void {
    this.dragging = null;
    this.orbiting = false;
    this.panning = false;
  }

  onWheel(e: WheelEvent, onRotateSelected?: (kind: 'actor' | 'prop', id: string, deltaDeg: number) => void): void {
    e.preventDefault();
    if (e.altKey && this.selected && onRotateSelected) {
      onRotateSelected(this.selected.kind, this.selected.id, e.deltaY > 0 ? 15 : -15);
      return;
    }
    this.userControllingCam = true;
    this.orbitDist = Math.max(0.8, Math.min(36, this.orbitDist * (1 + Math.sign(e.deltaY) * 0.09)));
    this.syncCameraFromOrbit();
  }

  setKeyHeld(code: string, down: boolean): void {
    if (down) this.keysHeld.add(code);
    else this.keysHeld.delete(code);
  }

  capturePngDataUrl(hideHelpers = true, hideActors = false): string {
    const prevActorsVis = this.actorsGroup.visible;
    if (hideActors) this.actorsGroup.visible = false;
    try {
      this.renderOnce(hideHelpers);
      return this.canvas.toDataURL('image/png');
    } finally {
      this.actorsGroup.visible = prevActorsVis;
    }
  }

  async capturePngBlob(hideHelpers = true): Promise<Blob> {
    this.renderOnce(hideHelpers);
    return new Promise<Blob>((resolve, reject) => {
      this.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG capture failed.'))), 'image/png');
    });
  }

  async exportFramesZip(project: Scene3DProject, signal: AbortSignal, progress: (done: number) => void): Promise<Blob> {
    const files: ZipInputFile[] = [];
    const framesMeta = [];
    const prevCam = this.userControllingCam;
    this.userControllingCam = false;
    try {
      for (let i = 0; i < project.frames; i++) {
        signal.throwIfAborted();
        this.updateFrame(project, i, 1 / project.fps, true);
        this.renderOnce(true);
        const blob = await this.capturePngBlob(true);
        const file = `frame-${String(i + 1).padStart(4, '0')}.png`;
        files.push({ name: file, data: new Uint8Array(await blob.arrayBuffer()) });
        framesMeta.push({ file, time: Math.round((i / project.fps) * 1000) / 1000 });
        progress(i + 1);
        if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      files.push({
        name: 'manifest.json',
        data: JSON.stringify({ fps: project.fps, frames: framesMeta, location: project.location.label }, null, 2),
      });
      return createZipBlob(files);
    } finally {
      this.userControllingCam = prevCam;
    }
  }

  async recordWebm(project: Scene3DProject, signal: AbortSignal, progress: (done: number) => void): Promise<Blob> {
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType) throw new Error('This browser cannot record WebM.');
    const manual = typeof CanvasCaptureMediaStreamTrack !== 'undefined' && 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype;
    const stream = this.canvas.captureStream(manual ? 0 : project.fps);
    const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    const prevCam = this.userControllingCam;
    this.userControllingCam = false;
    try {
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      const done = new Promise<Blob>((resolve, reject) => {
        recorder.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        recorder.onstop = () => (chunks.length ? resolve(new Blob(chunks, { type: 'video/webm' })) : reject(new Error('No video frames captured.')));
        recorder.onerror = () => reject(new Error('WebM recording failed.'));
      });
      recorder.start(250);
      const start = performance.now();
      const count = Math.min(project.frames, 180);
      try {
        for (let i = 0; i < count; i++) {
          if (signal.aborted || recorder.state === 'inactive') break;
          this.updateFrame(project, i, 1 / project.fps, true);
          this.renderOnce(true);
          if (manual) track.requestFrame();
          progress(i + 1);
          await new Promise((r) => setTimeout(r, Math.max(0, start + ((i + 1) * 1000) / project.fps - performance.now())));
        }
      } finally {
        if (recorder.state !== 'inactive') recorder.stop();
      }
      const out = await done;
      signal.throwIfAborted();
      return out;
    } finally {
      this.userControllingCam = prevCam;
      stream.getTracks().forEach((t) => t.stop());
    }
  }

  async export3DBundle(project: Scene3DProject, format: SceneExportFormat, opts: Partial<SceneExportOptions> = {}): Promise<SceneExportResult> {
    const characters = [...this.mountedActors.values()].map((m) => ({
      id: m.id,
      name: m.name,
      root: m.root,
    }));
    const archRoots: THREE.Object3D[] = [];
    if (this.builtRoom) archRoots.push(this.builtRoom.group);
    if (this.streetScene) archRoots.push(this.streetScene.group);
    const propRoots = [...this.mountedProps.values()].map((p) => p.group);

    return exportScene(
      {
        characters,
        architecture: archRoots,
        furnitureAndProps: propRoots,
        camera: this.camera,
        lights: [this.sunLight, this.fillLight, this.rimLight, this.hemiLight],
      },
      {
        name: project.name || project.location.label,
        format,
        rigMode: 'rigged',
        poseMode: 'current-pose',
        animationClips: ['idle', 'walk'],
        useToonShading: project.atmosphere.shader !== 'standard',
        ...opts,
        placeName: project.location.label,
        sceneTimeline: {
          fps: project.fps,
          frames: project.frames,
          cameraKeys: project.cameraKeys.map((k) => ({
            frame: k.frame,
            pos: [...k.pos] as [number, number, number],
            target: [...k.target] as [number, number, number],
            fov: k.fov,
            transition: k.transition,
          })),
          actorTracks: project.actors.map((a) => ({
            name: `actor_${a.id}`,
            keys: a.keys.map((k) => ({
              frame: k.frame,
              x: k.x,
              y: k.y,
              z: k.z,
              yawDeg: k.yawDeg,
              easing: k.easing,
            })),
          })),
        },
      },
    );
  }

  dispose(): void {
    this.disposeLocation();
    for (const m of this.mountedActors.values()) {
      m.rig?.dispose();
      m.customRig?.dispose();
      m.hitMesh.geometry.dispose();
      (m.hitMesh.material as THREE.Material).dispose();
    }
    this.mountedActors.clear();
    for (const p of this.mountedProps.values()) p.dispose();
    this.mountedProps.clear();
    if (this.weatherPoints) {
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
      this.weatherPoints = null;
    }
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.mats?.dispose();
    this.mats = null;
    this.renderer.dispose();
  }
}
