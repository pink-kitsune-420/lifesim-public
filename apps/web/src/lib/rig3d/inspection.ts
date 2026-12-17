import * as THREE from 'three';
import type { Rig3DPortFrame } from './body-ports';
import type { Rig3DPortContact, Rig3DPortMetrics, Rig3DPortRingState } from './contact-solver';

const MM = 0.001;

export type Rig3DPortCameraPreset = 'port-front' | 'port-oblique' | 'port-macro';

export function samplePortLumenRadius(rings: readonly Rig3DPortRingState[], s: number, angle: number): number {
  if (!rings.length) return 0.4;
  const x = THREE.MathUtils.clamp(Number.isFinite(s) ? s : 0, 0, 1) * (rings.length - 1);
  const k = Math.min(rings.length - 2, Math.floor(x));
  const t = x - k;
  const sample = (ring: Rig3DPortRingState) => {
    const n = ring.radius.length;
    const a = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const j = (a / (Math.PI * 2)) * n;
    const i = Math.floor(j) % n;
    const f = j - Math.floor(j);
    return ring.radius[i]! * (1 - f) + ring.radius[(i + 1) % n]! * f;
  };
  return sample(rings[k]!) * (1 - t) + sample(rings[k + 1]!) * t;
}

export interface Rig3DInspectionPort {
  readonly passive?: boolean;
  readonly id: string;
  readonly adultOnly: boolean;
  /** A live world-space frame; axis points out of the canal. */
  frameAt: (s: number) => Rig3DPortFrame;
  centerAt: (s: number, out?: THREE.Vector3) => THREE.Vector3;
  /** Polar lumen radius at normalised depth and angle, in world millimetres. */
  radiusAtMm: (s: number, angle: number) => number;
  canalLengthMm: () => number;
  getMetrics: () => Rig3DPortMetrics;
  getContacts: () => Rig3DPortContact[];
  setContacts: (contacts: readonly Rig3DPortContact[], channel?: string) => void;
  solve: (dtSeconds: number) => Rig3DPortMetrics;
}

export interface Rig3DInspectionSettings {
  cutaway?: boolean;
  /** World-space sagittal rotation around +Y; 0 is the X=0 plane. */
  cutawayAngleDeg?: number;
  cutawayConstant?: number;
  xray?: boolean;
  xrayOpacity?: number;
  measurementOverlay?: boolean;
  probeLight?: boolean;
}

export interface Rig3DInspectionController {
  readonly group: THREE.Group;
  readonly clippingPlane: THREE.Plane;
  setSettings: (settings: Rig3DInspectionSettings) => void;
  getSettings: () => Required<Rig3DInspectionSettings>;
  update: (port?: Rig3DInspectionPort | null) => void;
  dispose: () => void;
}

export function positionInspectionCamera(
  camera: THREE.PerspectiveCamera,
  port: Rig3DInspectionPort,
  preset: Rig3DPortCameraPreset,
  zoomFactor = 1,
  orbit?: { yaw: number; pitch: number; panX: number; panY: number },
): THREE.Vector3 {
  const frame = port.frameAt(0);
  const target = frame.position.clone().addScaledVector(frame.axis, -2 * MM);
  const zoom = THREE.MathUtils.clamp(Number.isFinite(zoomFactor) ? zoomFactor : 1, 0.25, 8);
  const distance = ((preset === 'port-macro' ? 48 : preset === 'port-oblique' ? 145 : 210) * MM) / zoom;
  camera.position.copy(target).addScaledVector(frame.axis, distance);
  if (preset === 'port-oblique') {
    camera.position.addScaledVector(frame.right, distance * 0.22).addScaledVector(frame.up, distance * 0.11);
  } else if (preset === 'port-front') {
    camera.position.addScaledVector(frame.up, distance * 0.04);
  }
  // A vertical axis has no stable horizon with the default world-up vector.
  // Follow the moving frame and keep the caller's up vector for the next shot.
  const up = camera.up.clone();
  if (orbit) {
    const offset = camera.position.sub(target);
    offset.applyAxisAngle(frame.right, -orbit.pitch).applyAxisAngle(frame.up, orbit.yaw);
    target.addScaledVector(frame.right, orbit.panX).addScaledVector(frame.up, orbit.panY);
    camera.position.add(target);
  }
  camera.up.copy(frame.up);
  camera.lookAt(target);
  camera.up.copy(up);
  camera.updateMatrixWorld();
  return target;
}

interface MaterialSave {
  material: THREE.Material;
  role: 'skin' | 'canal' | 'object' | 'organ';
  clippingPlanes: THREE.Plane[] | null;
  clipShadows: boolean;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
  side: THREE.Side;
}

function inspectionRole(object: THREE.Object3D, material: THREE.Material): MaterialSave['role'] {
  if (material.userData.inspectionRole === 'canal' || material.userData.inspectionRole === 'object' || material.userData.inspectionRole === 'organ') {
    return material.userData.inspectionRole;
  }
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData.inspectionRole === 'canal' || current.userData.inspectionRole === 'object' || current.userData.inspectionRole === 'organ') {
      return current.userData.inspectionRole;
    }
    if (current.name === 'oral_anatomy') return 'canal';
    if (current.name === 'universal_orifice_prop') return 'object';
    current = current.parent;
  }
  return 'skin';
}

function isInspectionHelper(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData.isInspectionHelper) return true;
    current = current.parent;
  }
  return false;
}

export function createInspectionController(root: THREE.Object3D): Rig3DInspectionController {
  const group = new THREE.Group();
  group.name = 'inspection_tools';
  group.userData.isInspectionHelper = true;
  root.add(group);
  const capGroup = new THREE.Group();
  capGroup.name = 'inspection_section_caps';
  capGroup.userData.isInspectionHelper = true;
  group.add(capGroup);
  const overlay = new THREE.Group();
  overlay.name = 'inspection_measurements';
  overlay.userData.isInspectionHelper = true;
  overlay.visible = false;
  group.add(overlay);

  const aperture = new THREE.LineLoop(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: '#67e8f9', depthTest: false, transparent: true, opacity: 0.95 }),
  );
  aperture.name = 'inspection_aperture';
  aperture.renderOrder = 1001;
  const ruler = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: '#f8fafc', depthTest: false, transparent: true, opacity: 0.8 }),
  );
  ruler.name = 'inspection_depth_ruler';
  ruler.renderOrder = 1001;
  const tension = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#fb7185', depthTest: false }));
  tension.name = 'inspection_tension';
  tension.renderOrder = 1001;
  overlay.add(aperture, ruler, tension);
  const markerGeometry = new THREE.SphereGeometry(1.8 * MM, 10, 8);
  const markerMaterial = new THREE.MeshBasicMaterial({ color: '#facc15', depthTest: false });
  const markers: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const marker = new THREE.Mesh(markerGeometry, markerMaterial);
    marker.name = `inspection_contact_${i}`;
    marker.renderOrder = 1002;
    marker.visible = false;
    markers.push(marker);
    overlay.add(marker);
  }

  const clippingPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
  let settings: Required<Rig3DInspectionSettings> = {
    cutaway: false,
    cutawayAngleDeg: 0,
    cutawayConstant: 0,
    xray: false,
    xrayOpacity: 0.16,
    measurementOverlay: false,
    probeLight: false,
  };
  const saved = new Map<THREE.Material, MaterialSave>();
  const savedRenderOrders = new Map<THREE.Mesh, number>();
  const trackedGeometry = new WeakMap<THREE.Mesh, THREE.BufferGeometry>();
  const meshes: THREE.Mesh[] = [];
  let capPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  const stencilClones: THREE.Mesh[] = [];
  let disposed = false;

  const isMeshCanal = (object: THREE.Mesh): boolean => {
    const mats = Array.isArray(object.material) ? object.material : [object.material];
    for (const mat of mats) {
      const state = saved.get(mat);
      if (state?.role === 'canal') return true;
    }
    return inspectionRole(object, mats[0]!) === 'canal';
  };

  const sync = (): boolean => {
    let changed = false;
    root.updateMatrixWorld(true);
    for (let i = meshes.length - 1; i >= 0; i--) {
      const m = meshes[i]!;
      let cur: THREE.Object3D | null = m;
      let attached = false;
      while (cur) {
        if (cur === root) {
          attached = true;
          break;
        }
        cur = cur.parent;
      }
      if (!attached) {
        const origOrder = savedRenderOrders.get(m);
        if (origOrder !== undefined) {
          m.renderOrder = origOrder;
          savedRenderOrders.delete(m);
        }
        meshes.splice(i, 1);
        changed = true;
      }
    }
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || isInspectionHelper(object)) return;
      if (!meshes.includes(object)) {
        meshes.push(object);
        savedRenderOrders.set(object, object.renderOrder);
        trackedGeometry.set(object, object.geometry);
        changed = true;
      } else if (trackedGeometry.get(object) !== object.geometry) {
        trackedGeometry.set(object, object.geometry);
        changed = true;
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (saved.has(material)) continue;
        changed = true;
        saved.set(material, {
          material,
          role: inspectionRole(object, material),
          clippingPlanes: material.clippingPlanes,
          clipShadows: material.clipShadows,
          transparent: material.transparent,
          opacity: material.opacity,
          depthWrite: material.depthWrite,
          side: material.side,
        });
      }
    });
    return changed;
  };

  const applyMaterials = () => {
    for (const state of saved.values()) {
      const { material } = state;
      const nextClipping = settings.cutaway ? [clippingPlane] : state.clippingPlanes;
      const nextTransparent = settings.xray && state.role === 'skin' ? true : state.transparent;
      const nextSide = (settings.cutaway || settings.xray) && state.role === 'canal' ? THREE.DoubleSide : state.side;
      if (
        (material.clippingPlanes?.length ?? 0) !== (nextClipping?.length ?? 0) ||
        material.transparent !== nextTransparent ||
        material.side !== nextSide
      ) {
        material.needsUpdate = true;
      }
      material.clippingPlanes = nextClipping;
      material.clipShadows = settings.cutaway || state.clipShadows;
      material.transparent = nextTransparent;
      material.opacity = settings.xray && state.role === 'skin' ? settings.xrayOpacity : state.opacity;
      // Custom outline shaders do not read the standard opacity uniform.
      if (material instanceof THREE.ShaderMaterial && material.uniforms.uOutlineOpacity) {
        material.uniforms.uOutlineOpacity.value = material.opacity;
      }
      material.depthWrite = settings.xray && state.role === 'skin' ? false : state.depthWrite;
      material.side = nextSide;
    }
    for (const mesh of meshes) {
      if (!savedRenderOrders.has(mesh)) savedRenderOrders.set(mesh, mesh.renderOrder);
      const origOrder = savedRenderOrders.get(mesh) ?? 0;
      if (isMeshCanal(mesh)) {
        mesh.renderOrder = settings.cutaway || settings.xray ? 120 : origOrder;
      } else {
        mesh.renderOrder = origOrder;
      }
    }
    if (capPlane) {
      const capMat = capPlane.material;
      const nextCapTrans = settings.xray;
      const nextCapOpacity = settings.xray ? Math.max(0.28, settings.xrayOpacity + 0.14) : 1;
      if (capMat.transparent !== nextCapTrans) {
        capMat.transparent = nextCapTrans;
        capMat.needsUpdate = true;
      }
      capMat.opacity = nextCapOpacity;
    }
  };

  const removeCaps = () => {
    for (const clone of stencilClones) {
      clone.removeFromParent();
      (clone.material as THREE.Material).dispose();
    }
    stencilClones.length = 0;
    if (capPlane) {
      capPlane.removeFromParent();
      capPlane.geometry.dispose();
      capPlane.material.dispose();
    }
    capPlane = null;
  };

  const cloneForStencil = (mesh: THREE.Mesh, material: THREE.Material): THREE.Mesh => {
    let clone: THREE.Mesh;
    if (mesh instanceof THREE.SkinnedMesh) {
      const skinned = new THREE.SkinnedMesh(mesh.geometry, material);
      skinned.bind(mesh.skeleton, mesh.bindMatrix);
      skinned.bindMode = mesh.bindMode;
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        Object.defineProperty(skinned, 'morphTargetInfluences', {
          configurable: true,
          get: () => mesh.morphTargetInfluences,
          set: () => {},
        });
        Object.defineProperty(skinned, 'morphTargetDictionary', {
          configurable: true,
          get: () => mesh.morphTargetDictionary,
          set: () => {},
        });
      }
      clone = skinned;
    } else {
      clone = new THREE.Mesh(mesh.geometry, material);
    }
    clone.position.copy(mesh.position);
    clone.quaternion.copy(mesh.quaternion);
    clone.scale.copy(mesh.scale);
    clone.renderOrder = mesh.renderOrder + 1;
    clone.frustumCulled = false;
    clone.userData.isInspectionHelper = true;
    return clone;
  };

  const rebuildCaps = () => {
    removeCaps();
    if (!settings.cutaway) return;
    const seen = new Set<THREE.BufferGeometry>();
    for (const mesh of meshes) {
      if (seen.has(mesh.geometry) || isInspectionHelper(mesh)) continue;
      seen.add(mesh.geometry);
      const state = saved.get(Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material);
      if (
        state?.role === 'object' ||
        state?.role === 'canal' ||
        state?.role === 'organ' ||
        mesh.userData?.inspectionRole === 'canal' ||
        mesh.userData?.inspectionRole === 'organ'
      )
        continue;
      for (const side of [THREE.BackSide, THREE.FrontSide] as const) {
        const operation = side === THREE.BackSide ? THREE.IncrementWrapStencilOp : THREE.DecrementWrapStencilOp;
        const material = new THREE.MeshBasicMaterial({
          color: '#000000',
          side,
          clippingPlanes: [clippingPlane],
          depthWrite: false,
          colorWrite: false,
          stencilWrite: true,
          stencilFunc: THREE.AlwaysStencilFunc,
          stencilZFail: operation,
          stencilZPass: operation,
        });
        const clone = cloneForStencil(mesh, material);
        clone.renderOrder = side === THREE.BackSide ? 40 : 41;
        mesh.parent?.add(clone);
        stencilClones.push(clone);
      }
    }
    const material = new THREE.MeshBasicMaterial({
      color: '#9c525c',
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: settings.xray,
      opacity: settings.xray ? Math.max(0.28, settings.xrayOpacity + 0.14) : 1,
      stencilWrite: true,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilRef: 0,
      stencilFail: THREE.ReplaceStencilOp,
      stencilZFail: THREE.ReplaceStencilOp,
      stencilZPass: THREE.ReplaceStencilOp,
    });
    capPlane = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), material);
    capPlane.name = 'inspection_section_cap';
    capPlane.renderOrder = 50;
    capPlane.userData.isInspectionHelper = true;
    capGroup.add(capPlane);
  };

  const updateCapPlane = () => {
    if (!capPlane) return;
    const parent = capGroup.parent;
    parent?.updateWorldMatrix(true, false);
    capPlane.position.copy(clippingPlane.normal).multiplyScalar(-clippingPlane.constant);
    if (parent) parent.worldToLocal(capPlane.position);
    const worldRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), clippingPlane.normal);
    if (parent) {
      const inverseParent = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      capPlane.quaternion.copy(inverseParent.multiply(worldRotation));
    } else {
      capPlane.quaternion.copy(worldRotation);
    }
  };

  const overlayLocal = (point: THREE.Vector3) => {
    const parent = overlay.parent;
    parent?.updateWorldMatrix(true, false);
    return parent ? parent.worldToLocal(point) : point;
  };

  const replaceGeometry = (object: THREE.Line, points: THREE.Vector3[]) => {
    object.geometry.dispose();
    object.geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => overlayLocal(point)));
  };

  const updateOverlay = (port: Rig3DInspectionPort | null | undefined) => {
    overlay.visible = settings.measurementOverlay && !!port;
    if (!port || !overlay.visible) return;
    const frame = port.frameAt(0);
    const aperturePoints: THREE.Vector3[] = [];
    for (let i = 0; i < 64; i++) {
      const angle = (i / 64) * Math.PI * 2;
      const radius = port.radiusAtMm(0, angle) * MM;
      aperturePoints.push(
        frame.position
          .clone()
          .addScaledVector(frame.right, Math.cos(angle) * radius)
          .addScaledVector(frame.up, Math.sin(angle) * radius),
      );
    }
    replaceGeometry(aperture, aperturePoints);
    const rulerPoints: THREE.Vector3[] = [];
    for (let i = 0; i < 24; i++) rulerPoints.push(port.centerAt(i / 23), port.centerAt((i + 0.45) / 23));
    const lengthMm = port.canalLengthMm();
    for (let depth = 0; depth <= lengthMm; depth += 10) {
      const at = port.frameAt(depth / Math.max(1, lengthMm));
      rulerPoints.push(at.position.clone().addScaledVector(at.right, -2 * MM), at.position.clone().addScaledVector(at.right, 2 * MM));
    }
    replaceGeometry(ruler, rulerPoints);
    const metrics = port.getMetrics();
    const barStart = frame.position.clone().addScaledVector(frame.up, 12 * MM);
    replaceGeometry(tension, [barStart, barStart.clone().addScaledVector(frame.right, (30 * MM * metrics.tensionPct) / 100)]);
    for (let i = 0; i < markers.length; i++) {
      const contact = metrics.contacts[i];
      const marker = markers[i]!;
      marker.visible = !!contact;
      if (!contact) continue;
      const at = port.frameAt(contact.depthMm / Math.max(1, lengthMm));
      marker.position.copy(at.position);
      if (contact.angle !== undefined) {
        const radius = port.radiusAtMm(contact.depthMm / Math.max(1, lengthMm), contact.angle) * MM;
        marker.position.addScaledVector(at.right, Math.cos(contact.angle) * radius).addScaledVector(at.up, Math.sin(contact.angle) * radius);
      }
      overlayLocal(marker.position);
    }
    overlay.userData.measurements = {
      apertureMm: { ...metrics.apertureMm },
      depthMm: metrics.depthMm,
      lengthMm,
      tensionPct: metrics.tensionPct,
      contacts: metrics.contacts.map((contact) => ({ ...contact })),
    };
  };

  sync();
  return {
    group,
    clippingPlane,
    setSettings(patch) {
      if (disposed) return;
      const oldCutaway = settings.cutaway;
      settings = {
        ...settings,
        ...patch,
        xrayOpacity: THREE.MathUtils.clamp(patch.xrayOpacity ?? settings.xrayOpacity, 0.02, 1),
      };
      const angle = THREE.MathUtils.degToRad(settings.cutawayAngleDeg);
      clippingPlane.normal.set(Math.cos(angle), 0, Math.sin(angle)).normalize();
      clippingPlane.constant = settings.cutawayConstant;
      const changed = sync();
      if (settings.cutaway && (!oldCutaway || changed || !capPlane)) rebuildCaps();
      else if (!settings.cutaway && oldCutaway) removeCaps();
      applyMaterials();
      updateCapPlane();
      overlay.visible = settings.measurementOverlay;
    },
    getSettings: () => ({ ...settings }),
    update(port) {
      if (disposed) return;
      if (settings.cutaway || settings.xray) {
        const added = sync();
        if (added) {
          applyMaterials();
          if (settings.cutaway) rebuildCaps();
        }
        if (settings.cutaway) updateCapPlane();
      }
      updateOverlay(port);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      removeCaps();
      for (const [mesh, origOrder] of savedRenderOrders.entries()) {
        mesh.renderOrder = origOrder;
      }
      savedRenderOrders.clear();
      for (const state of saved.values()) {
        state.material.clippingPlanes = state.clippingPlanes;
        state.material.clipShadows = state.clipShadows;
        state.material.transparent = state.transparent;
        state.material.opacity = state.opacity;
        if (state.material instanceof THREE.ShaderMaterial && state.material.uniforms.uOutlineOpacity) {
          state.material.uniforms.uOutlineOpacity.value = state.opacity;
        }
        state.material.depthWrite = state.depthWrite;
        state.material.side = state.side;
        state.material.needsUpdate = true;
      }
      aperture.geometry.dispose();
      aperture.material.dispose();
      ruler.geometry.dispose();
      ruler.material.dispose();
      tension.geometry.dispose();
      tension.material.dispose();
      markerGeometry.dispose();
      markerMaterial.dispose();
      group.removeFromParent();
    },
  };
}
