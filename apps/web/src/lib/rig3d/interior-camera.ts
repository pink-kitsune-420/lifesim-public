import * as THREE from 'three';
import type { Rig3DInspectionPort } from './inspection';

const MM = 0.001;
const LUMEN_MARGIN_MM = 1.5;
export const SCOPE_RADIUS_MM = 3.2;
const SCOPE_CHANNEL = 'inspection:interior-camera';
const SCOPE_CONTACT_ID = '__interior_camera_scope__';

export interface InteriorCameraState {
  portId: string;
  depthMm: number;
  lookYaw: number;
  lookPitch: number;
  fovDeg: number;
  lightLumens: number;
  followContact?: string;
  /** Optional lateral travel in the live ring frame (mm), clamped against the lumen wall. */
  offsetMm?: { u: number; v: number };
}

export interface InteriorCameraPose {
  portId: string;
  depthMm: number;
  maxDepthMm: number;
  position: THREE.Vector3;
  target: THREE.Vector3;
  up: THREE.Vector3;
  clearanceMm: number;
  following?: string;
}

export interface InteriorCameraController {
  readonly active: boolean;
  readonly state: InteriorCameraState | null;
  enter: (state: InteriorCameraState) => void;
  update: (dtSeconds: number) => boolean;
  exit: () => void;
  dispose: () => void;
}

const clamp = THREE.MathUtils.clamp;
const radians = THREE.MathUtils.degToRad;

export function normalizeInteriorCameraState(state: InteriorCameraState): InteriorCameraState {
  return {
    portId: state.portId,
    depthMm: clamp(Number.isFinite(state.depthMm) ? state.depthMm : 0, 0, 10000),
    lookYaw: clamp(Number.isFinite(state.lookYaw) ? state.lookYaw : 0, -Math.PI, Math.PI),
    lookPitch: clamp(Number.isFinite(state.lookPitch) ? state.lookPitch : 0, -Math.PI * 0.49, Math.PI * 0.49),
    fovDeg: clamp(Number.isFinite(state.fovDeg) ? state.fovDeg : 75, 60, 110),
    lightLumens: clamp(Number.isFinite(state.lightLumens) ? state.lightLumens : 12, 0, 100),
    ...(state.followContact ? { followContact: state.followContact } : {}),
    ...(state.offsetMm
      ? {
          offsetMm: {
            u: clamp(Number.isFinite(state.offsetMm.u) ? state.offsetMm.u : 0, -1000, 1000),
            v: clamp(Number.isFinite(state.offsetMm.v) ? state.offsetMm.v : 0, -1000, 1000),
          },
        }
      : {}),
  };
}

export function resolveInteriorCameraPose(port: Rig3DInspectionPort, rawState: InteriorCameraState): InteriorCameraPose {
  const state = normalizeInteriorCameraState(rawState);
  const lengthMm = Math.max(1, port.canalLengthMm());
  const maxDepthMm = Math.max(0, lengthMm - LUMEN_MARGIN_MM);
  const followed = state.followContact ? port.getMetrics().contacts.find((contact) => contact.id === state.followContact) : undefined;
  const depthMm = clamp(followed ? Math.max(0, followed.depthMm - 4) : state.depthMm, 0, maxDepthMm);
  const s = clamp(depthMm / lengthMm, 0, 1);
  const frame = port.frameAt(s);
  const requestedU = state.offsetMm?.u ?? 0;
  const requestedV = state.offsetMm?.v ?? 0;
  const requestedLength = Math.hypot(requestedU, requestedV);
  const requestedAngle = Math.atan2(requestedV, requestedU);
  const wallMm = port.radiusAtMm(s, requestedAngle);
  const availableMm = Math.max(0, wallMm - LUMEN_MARGIN_MM);
  const scale = requestedLength > availableMm && requestedLength > 0 ? availableMm / requestedLength : 1;
  const u = requestedU * scale;
  const v = requestedV * scale;
  const position = frame.position
    .clone()
    .addScaledVector(frame.right, u * MM)
    .addScaledVector(frame.up, v * MM);
  const direction = frame.axis.clone().negate().applyAxisAngle(frame.up, state.lookYaw);
  const pitchAxis = frame.right.clone().applyAxisAngle(frame.up, state.lookYaw).normalize();
  direction.applyAxisAngle(pitchAxis, state.lookPitch).normalize();
  return {
    portId: port.id,
    depthMm,
    maxDepthMm,
    position,
    target: position.clone().addScaledVector(direction, 10 * MM),
    up: frame.up,
    clearanceMm: Math.max(0, wallMm - LUMEN_MARGIN_MM - Math.hypot(u, v)),
    ...(followed ? { following: followed.id } : {}),
  };
}

interface InteriorMaterialSave {
  material: THREE.Material;
  role: 'canal' | 'object';
  side: THREE.Side;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
}

interface ScopeShaderData {
  uniform: { value: number };
}

function materialRole(object: THREE.Object3D, material: THREE.Material): 'canal' | 'object' | null {
  if (material.userData.inspectionRole === 'canal' || material.userData.inspectionRole === 'object') return material.userData.inspectionRole;
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.userData.inspectionRole === 'canal' || current.userData.inspectionRole === 'object') return current.userData.inspectionRole;
    if (current.name === 'oral_anatomy') return 'canal';
    if (current.name === 'universal_orifice_prop') return 'object';
    current = current.parent;
  }
  return null;
}

function enableScopeShader(material: THREE.Material): ScopeShaderData | null {
  if (!(material instanceof THREE.MeshStandardMaterial)) return null;
  const existing = material.userData.scopeShader as ScopeShaderData | undefined;
  if (existing) return existing;
  const data: ScopeShaderData = { uniform: { value: 0 } };
  const oralLining = !!material.userData.oralLining;
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    previousCompile.call(this, shader, renderer);
    shader.uniforms.uInteriorScope = data.uniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInteriorRest; varying vec2 vInteriorUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInteriorRest = position; vInteriorUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uInteriorScope;
        varying vec3 vInteriorRest; varying vec2 vInteriorUv;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uInteriorScope > 0.001) {
          ${
            oralLining
              ? `
          // Exterior vertex colors and the palate atlas both bake depth
          // shadow. Restore the local tissue response under the scope lamp.
          float fold = vInteriorUv.x * 37.699 + 0.55 * sin(vInteriorUv.y * 42.0) + 0.17 * sin(vInteriorUv.y * 84.0);
          float ridge = smoothstep(0.0, 0.04, vInteriorUv.y) * (0.065 * sin(fold) + 0.035 * cos(2.0 * fold));
          float variation = 0.94 + 0.05 * sin(vInteriorRest.y * 137.0 + sin(fold)) + ridge;
          diffuseColor.rgb = (vec3(0.285, 0.046, 0.065) + 0.25 * diffuseColor.rgb) * variation;
          `
              : ''
          }
          vec3 mp = vInteriorRest * 1000.0;
          float vesselField = abs(sin(mp.y * 0.51 + sin(mp.z * 0.29) * 2.1) * cos(mp.x * 0.37 + mp.z * 0.13));
          float vessels = smoothstep(0.965, 0.995, vesselField) * uInteriorScope;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.42, 0.48), vessels * 0.32);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= 1.0 - 0.08 * uInteriorScope;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uInteriorScope > 0.001) {
          vec3 rp = vInteriorRest * 1000.0;
          float ruga = sin(rp.y * 1.35 + sin(rp.x * 0.24) * 1.8) * 0.000055 * uInteriorScope;
          vec3 q0 = dFdx(-vViewPosition);
          vec3 q1 = dFdy(-vViewPosition);
          vec3 s0 = cross(q1, normal);
          vec3 s1 = cross(normal, q0);
          float det = dot(q0, s0);
          vec3 grad = sign(det) * (dFdx(ruga) * s0 + dFdy(ruga) * s1);
          normal = normalize(abs(det) * normal - grad);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Tone-map linear radiance before conversion to the display space.
        // Power is specified in lumens, but the wall may be millimetres away.
        if (uInteriorScope > 0.001) {
          // A close, nearly head-on reflection can erase the pigment of
          // the terminal surface. Roll off just the specular contribution
          // inside the light's near field, preserving the diffuse relief.
          float closeView = 1.0 - smoothstep(0.002, 0.009, length(vViewPosition));
          float glare = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
          outgoingLight -= totalSpecular * (closeView * glare / (0.12 + glare));
          float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
          outgoingLight /= 1.0 + peak * 0.78;
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}-interior-scope-v5-${oralLining}`;
  material.userData.scopeShader = data;
  material.needsUpdate = true;
  return data;
}

export function createInteriorCameraController(opts: {
  camera: THREE.PerspectiveCamera;
  scene: THREE.Object3D;
  getPort: (id: string) => Rig3DInspectionPort | null | undefined;
}): InteriorCameraController {
  const { camera, scene } = opts;
  const spot = new THREE.SpotLight('#fff3ee', 0, 0.45, Math.PI * 0.34, 0.85, 0.32);
  spot.name = 'interior_scope_spot';
  spot.position.set(0, 0, 0);
  spot.target.position.set(0, 0, -0.02);
  const fill = new THREE.PointLight('#ffded8', 0, 0.28, 0.32);
  fill.name = 'interior_scope_fill';
  camera.add(spot, spot.target, fill);
  spot.visible = fill.visible = false;

  const scratchCamera = new THREE.PerspectiveCamera();
  const materials = new Map<THREE.Material, InteriorMaterialSave>();
  const faded = new Set<THREE.Material>();
  let state: InteriorCameraState | null = null;
  let currentPort: Rig3DInspectionPort | null = null;
  let transitionSeconds = 0;
  const transitionDuration = 0.35;
  const outside = {
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    up: new THREE.Vector3(),
    near: 0.04,
    far: 10,
    fov: 45,
  };

  const saveMaterial = (object: THREE.Object3D, material: THREE.Material) => {
    const role = materialRole(object, material);
    if (materials.has(material) || !role) return;
    materials.set(material, {
      material,
      role,
      side: material.side,
      transparent: material.transparent,
      opacity: material.opacity,
      depthWrite: material.depthWrite,
    });
  };

  const syncMaterials = () => {
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) saveMaterial(object, material);
    });
  };

  const setFaded = (material: THREE.Material, fade: boolean) => {
    const save = materials.get(material);
    if (!save) return;
    if (fade) {
      material.transparent = true;
      material.opacity = Math.min(save.opacity, 0.18);
      material.depthWrite = false;
      faded.add(material);
    } else if (faded.delete(material)) {
      material.transparent = save.transparent;
      material.opacity = save.opacity;
      material.depthWrite = save.depthWrite;
    }
  };

  const updateObjects = () => {
    const objectRoots: THREE.Object3D[] = [];
    scene.traverse((object) => {
      if (materialRole(object, { userData: {} } as THREE.Material) === 'object') objectRoots.push(object);
    });
    const activeObjects = new Set<THREE.Material>();
    for (const root of objectRoots) {
      const box = new THREE.Box3().setFromObject(root);
      const intersects = !box.isEmpty() && box.distanceToPoint(camera.position) <= 2 * MM;
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          saveMaterial(object, material);
          setFaded(material, intersects);
          if (intersects) activeObjects.add(material);
        }
      });
    }
    for (const material of [...faded]) if (!activeObjects.has(material)) setFaded(material, false);
  };

  const restoreMaterials = () => {
    for (const save of materials.values()) {
      const sideChanged = save.material.side !== save.side;
      save.material.side = save.side;
      save.material.transparent = save.transparent;
      save.material.opacity = save.opacity;
      save.material.depthWrite = save.depthWrite;
      const shader = save.material.userData.scopeShader as ScopeShaderData | undefined;
      if (shader) shader.uniform.value = 0;
      if (sideChanged) save.material.needsUpdate = true;
    }
    faded.clear();
  };

  const clearScope = () => {
    if (!currentPort) return;
    if (!currentPort.passive && currentPort.id !== 'mouth') {
      currentPort.setContacts([], SCOPE_CHANNEL);
      currentPort.solve(0);
    }
    currentPort = null;
  };

  const exit = () => {
    if (!state) return;
    clearScope();
    state = null;
    camera.position.copy(outside.position);
    camera.quaternion.copy(outside.quaternion);
    camera.up.copy(outside.up);
    camera.near = outside.near;
    camera.far = outside.far;
    camera.fov = outside.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    spot.visible = fill.visible = false;
    restoreMaterials();
  };

  return {
    get active() {
      return state !== null;
    },
    get state() {
      return state ? { ...state, offsetMm: state.offsetMm ? { ...state.offsetMm } : undefined } : null;
    },
    enter(rawState) {
      const next = normalizeInteriorCameraState(rawState);
      if (!state) {
        outside.position.copy(camera.position);
        outside.quaternion.copy(camera.quaternion);
        outside.up.copy(camera.up);
        outside.near = camera.near;
        outside.far = camera.far;
        outside.fov = camera.fov;
        transitionSeconds = 0;
      } else if (state.portId !== next.portId) {
        clearScope();
        transitionSeconds = 0;
      }
      state = next;
      spot.visible = fill.visible = true;
      syncMaterials();
      for (const save of materials.values()) {
        if (save.role !== 'canal') continue;
        if (save.material.side !== THREE.DoubleSide) {
          save.material.side = THREE.DoubleSide;
          save.material.needsUpdate = true;
        }
        const shader = enableScopeShader(save.material);
        if (shader) shader.uniform.value = 1;
      }
    },
    update(dtSeconds) {
      if (!state) return false;
      const port = opts.getPort(state.portId);
      if (!port) {
        exit();
        return false;
      }
      currentPort = port;
      syncMaterials();
      for (const save of materials.values()) {
        if (save.role !== 'canal') continue;
        if (save.material.side !== THREE.DoubleSide) {
          save.material.side = THREE.DoubleSide;
          save.material.needsUpdate = true;
        }
        const shader = enableScopeShader(save.material);
        if (shader) shader.uniform.value = 1;
      }
      // The mouth has a separate, open inspection lumen. A contact
      // here would move the jaw and tongue during a passive preview.
      if (!port.passive && port.id !== 'mouth') {
        const lengthMm = Math.max(1, port.canalLengthMm());
        const preliminary = resolveInteriorCameraPose(port, state);
        port.setContacts(
          [
            {
              id: SCOPE_CONTACT_ID,
              kind: 'finger',
              depthMm: Math.min(lengthMm, preliminary.depthMm + 4),
              angle: 0,
              radiusMm: SCOPE_RADIUS_MM,
              radialOnly: true,
              adultOnly: port.adultOnly,
            },
          ],
          SCOPE_CHANNEL,
        );
        port.solve(0);
      }
      const pose = resolveInteriorCameraPose(port, state);
      transitionSeconds = Math.min(transitionDuration, transitionSeconds + Math.max(0, dtSeconds));
      const linear = clamp(transitionSeconds / transitionDuration, 0, 1);
      const blend = linear * linear * (3 - 2 * linear);
      if (blend >= 1) {
        scratchCamera.position.copy(pose.position);
        scratchCamera.up.copy(pose.up);
        scratchCamera.lookAt(pose.target);
        camera.position.copy(pose.position);
        camera.quaternion.copy(scratchCamera.quaternion);
        camera.up.copy(pose.up);
      } else {
        // Anchor entry at the port aperture (-4 mm along -frame.axis) and ease along the live curved centerline.
        const curDepthMm = THREE.MathUtils.lerp(-4, pose.depthMm, blend);
        if (curDepthMm <= 0) {
          const apertureFrame = port.frameAt(0);
          const pos = apertureFrame.position.clone().addScaledVector(apertureFrame.axis, -curDepthMm * MM);
          const dir = apertureFrame.axis.clone().negate();
          scratchCamera.position.copy(pos);
          scratchCamera.up.copy(apertureFrame.up);
          scratchCamera.lookAt(pos.clone().addScaledVector(dir, 10 * MM));
          camera.position.copy(pos);
          camera.quaternion.copy(scratchCamera.quaternion);
          camera.up.copy(apertureFrame.up);
        } else {
          const curPose = resolveInteriorCameraPose(port, {
            ...state,
            depthMm: curDepthMm,
            lookYaw: state.lookYaw * blend,
            lookPitch: state.lookPitch * blend,
            offsetMm: state.offsetMm ? { u: state.offsetMm.u * blend, v: state.offsetMm.v * blend } : undefined,
            followContact: undefined,
          });
          scratchCamera.position.copy(curPose.position);
          scratchCamera.up.copy(curPose.up);
          scratchCamera.lookAt(curPose.target);
          camera.position.copy(curPose.position);
          camera.quaternion.copy(scratchCamera.quaternion);
          camera.up.copy(curPose.up);
        }
      }
      camera.near = 0.5 * MM;
      camera.far = 0.5;
      camera.fov = state.fovDeg;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      spot.power = state.lightLumens;
      spot.angle = clamp(radians(state.fovDeg * 0.55), 0.1, Math.PI * 0.48);
      fill.power = state.lightLumens * 0.16;
      updateObjects();
      return true;
    },
    exit,
    dispose() {
      exit();
      spot.removeFromParent();
      spot.target.removeFromParent();
      fill.removeFromParent();
    },
  };
}
