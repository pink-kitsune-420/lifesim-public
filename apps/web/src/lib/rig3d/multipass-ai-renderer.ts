import * as THREE from 'three';
import type { CharacterVisualSpec, RigPalette } from '@lifesim/bundled';
import { createLinearDepthMaterial } from './anime-toon-material';
import { positionInspectionCamera } from './inspection';
import type { HumanoidJointKey, JointWorldMap, RenderPassMode, Rig3DCameraPreset, Rig3DInstance } from './rig3d-types';
import { createZipBlob, type ZipInputFile } from './zip-store';

export interface ScreenJoint2D {
  x: number;
  y: number;
  visible: boolean;
}

const COCO_CONNECTIONS: [HumanoidJointKey, HumanoidJointKey, string][] = [
  ['neck', 'rShoulder', '#ff5500'],
  ['neck', 'lShoulder', '#ffaa00'],
  ['rShoulder', 'rElbow', '#aaff00'],
  ['rElbow', 'rWrist', '#55ff00'],
  ['lShoulder', 'lElbow', '#00ff55'],
  ['lElbow', 'lWrist', '#00ffaa'],
  ['neck', 'rHip', '#00aaff'],
  ['rHip', 'rKnee', '#0055ff'],
  ['rKnee', 'rAnkle', '#0000ff'],
  ['neck', 'lHip', '#5500ff'],
  ['lHip', 'lKnee', '#aa00ff'],
  ['lKnee', 'lAnkle', '#ff00aa'],
  ['neck', 'nose', '#ff0055'],
  ['nose', 'rEye', '#ff00ff'],
  ['nose', 'lEye', '#aa00ff'],
  ['rEye', 'rEar', '#ff55ff'],
  ['lEye', 'lEar', '#aa55ff'],
];

const JOINT_COLORS: Partial<Record<HumanoidJointKey, string>> = {
  nose: '#ff0000',
  neck: '#ff5500',
  rShoulder: '#ffaa00',
  rElbow: '#ffff00',
  rWrist: '#aaff00',
  lShoulder: '#55ff00',
  lElbow: '#00ff00',
  lWrist: '#00ff55',
  rHip: '#00ffaa',
  rKnee: '#00ffff',
  rAnkle: '#00aaff',
  lHip: '#0055ff',
  lKnee: '#0000ff',
  lAnkle: '#5500ff',
  rEye: '#aa00ff',
  lEye: '#ff00ff',
  rEar: '#ff00aa',
  lEar: '#ff0055',
};

/** Project 3D world-space joint positions onto 2D image coordinates through the active camera. */
export function projectJointsToScreen2D(
  joints: JointWorldMap,
  camera: THREE.Camera,
  width: number,
  height: number,
): Partial<Record<HumanoidJointKey, ScreenJoint2D>> {
  camera.updateMatrixWorld();
  const out: Partial<Record<HumanoidJointKey, ScreenJoint2D>> = {};
  const v = new THREE.Vector3();

  for (const [k, worldPt] of Object.entries(joints) as [HumanoidJointKey, THREE.Vector3 | undefined][]) {
    if (!worldPt) continue;
    v.copy(worldPt).project(camera);
    const sx = (v.x * 0.5 + 0.5) * width;
    const sy = (-v.y * 0.5 + 0.5) * height;
    const visible = v.z >= -1 && v.z <= 1 && sx >= -20 && sx <= width + 20 && sy >= -20 && sy <= height + 20;
    out[k] = { x: sx, y: sy, visible };
  }
  return out;
}

/** Paint standard ControlNet OpenPose skeleton onto any 2D canvas from projected screen joints. */
export function drawOpenPose2D(
  ctx: CanvasRenderingContext2D,
  joints2D: Partial<Record<HumanoidJointKey, ScreenJoint2D>>,
  width: number,
  height: number,
  clearBlack = true,
): void {
  if (clearBlack) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
  }
  const scale = Math.max(1, Math.min(width, height) / 512);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2.5, 4.2 * scale);

  for (const [a, b, col] of COCO_CONNECTIONS) {
    const pa = joints2D[a];
    const pb = joints2D[b];
    if (!pa?.visible || !pb?.visible) continue;
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  for (const [k, pt] of Object.entries(joints2D) as [HumanoidJointKey, ScreenJoint2D | undefined][]) {
    if (!pt?.visible) continue;
    ctx.fillStyle = JOINT_COLORS[k] ?? '#ffffff';
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(2.8, 4.5 * scale), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Free-camera adjustments on top of a framing preset. */
export interface Rig3DCameraView {
  /** Apply a relative orbit in the moving inspection frame. */
  followOrbit?: boolean;
  sockets?: ReturnType<NonNullable<Rig3DInstance['getInteractionSockets']>>;
  /** Pan along the camera's right (metres). */
  panX?: number;
  /** Orbit around this world point instead of the preset's target (double-click focus). */
  focus?: THREE.Vector3 | null;
}

/** Position camera for one of the standard framing presets at a given azimuth/elevation orbit angle. */
export function positionCameraForRig(
  camera: THREE.PerspectiveCamera,
  rig: Rig3DInstance,
  preset: Rig3DCameraPreset,
  yawRad: number,
  pitchRad = 0.06,
  zoomFactor = 1,
  panY = 0,
  inspectionPortId = 'mouth',
  view: Rig3DCameraView = {},
): THREE.Vector3 {
  if (preset === 'port-front' || preset === 'port-oblique' || preset === 'port-macro') {
    const port = rig.getInspectionPort?.(inspectionPortId);
    if (port)
      return positionInspectionCamera(
        camera,
        port,
        preset,
        zoomFactor,
        view.followOrbit ? { yaw: yawRad, pitch: pitchRad, panX: view.panX ?? 0, panY } : undefined,
      );
  }
  function boundsCorners(root: THREE.Object3D) {
    root.updateWorldMatrix(true, true);
    const points: THREE.Vector3[] = [];
    root.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geo = o.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const { min, max } = geo.boundingBox;
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) {
            points.push(new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld));
          }
    });
    return points;
  }

  function fitDistance(points: THREE.Vector3[], center: THREE.Vector3, margin: number, minimum: number, yaw = yawRad) {
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitchRad), Math.sin(pitchRad), Math.cos(yaw) * Math.cos(pitchRad));
    const up = back.clone().cross(right);
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2);
    const tanH = tanV * camera.aspect;
    let required = minimum;
    const delta = new THREE.Vector3();
    for (const p of points) {
      delta.subVectors(p, center);
      const across = (Math.abs(delta.dot(right)) + margin) / tanH;
      const vertical = (Math.abs(delta.dot(up)) + margin) / tanV;
      required = Math.max(required, delta.dot(back) + Math.max(across, vertical));
    }
    return required;
  }

  const m = rig.getBoundingMetrics();
  // Give the studio a common full-body frame so stature changes are visible.
  const baseH = typeof rig.root.userData.baseHeight === 'number' ? rig.root.userData.baseHeight : m.height / rig.root.scale.y;
  const frameHeight = rig.kind === 'procedural' ? baseH : m.height;
  const joints = rig.getJointWorldPositions?.();
  const sockets = view.sockets ?? rig.getInteractionSockets?.();
  const hipsPos = sockets?.hipsRoot?.position;
  const pelvisPos = sockets?.pelvisAnterior?.position ?? hipsPos;
  const mouthPos = sockets?.mouthContact?.position;
  let targetX = 0;
  let targetY = m.minY + frameHeight * (rig.kind === 'procedural' ? 0.56 : 0.51);
  let targetZ = 0;
  let dist = (frameHeight * (rig.kind === 'procedural' ? 2.32 : 2.18)) / zoomFactor;
  let effectiveYaw = yawRad;

  if (preset === 'full') {
    const topology = rig.getTopologyMetrics?.();
    if (topology && topology.cameraRadiusScale > 1) {
      const [x, y, z] = topology.cameraTargetOffsetM;
      targetX += x;
      targetY += y;
      targetZ += z;
      dist *= topology.cameraRadiusScale;
    }
    // A horizontal torso at floor level puts the near foot much closer
    // to the lens. Blend from the standing frame, retaining orbit and zoom.
    if (!view.focus && joints?.head && hipsPos && sockets) {
      const up = Math.abs(joints.head.y - hipsPos.y) / Math.max(0.001, joints.head.distanceTo(hipsPos));
      const low = 1 - THREE.MathUtils.smoothstep(hipsPos.y - m.minY, 0.2 * frameHeight, 0.4 * frameHeight);
      const recline = low * (1 - THREE.MathUtils.smoothstep(up, 0.28, 0.78));
      if (recline > 0) {
        const points = [joints.head, hipsPos];
        for (const socket of [sockets.lFootSole, sockets.rFootSole, sockets.lHandGrip, sockets.rHandGrip])
          if (socket && socket.available !== false) points.push(socket.position);
        const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
        const radius = fitDistance(points, center, frameHeight * 0.135, frameHeight * 1.42);
        targetX = THREE.MathUtils.lerp(targetX, center.x, recline);
        targetY = THREE.MathUtils.lerp(targetY, center.y, recline);
        targetZ = THREE.MathUtils.lerp(targetZ, center.z, recline);
        dist = THREE.MathUtils.lerp(dist, radius / zoomFactor, recline);
      }
    }
  } else if (preset === 'mouth') {
    const headSpan = rig.kind === 'procedural' && typeof rig.root.userData.headH === 'number' ? rig.root.userData.headH : m.height * 0.138;
    if (mouthPos) {
      targetX = mouthPos.x;
      targetY = mouthPos.y;
      targetZ = mouthPos.z;
    } else {
      targetY = m.maxY - (rig.kind === 'procedural' ? headSpan * 0.88 : m.height * 0.165);
    }
    dist = (rig.kind === 'procedural' ? headSpan * 1.15 : m.height * 0.2) / zoomFactor;
  } else if (preset === 'face') {
    const headSpan = rig.kind === 'procedural' && typeof rig.root.userData.headH === 'number' ? rig.root.userData.headH : m.height * 0.138;
    const headPos = joints?.head;
    if (headPos) {
      targetX = headPos.x;
      targetY = headPos.y + headSpan * 0.12;
      targetZ = headPos.z + 0.04;
    } else {
      targetY = m.maxY - (rig.kind === 'procedural' ? headSpan * 0.72 : m.height * 0.135);
    }
    dist = (rig.kind === 'procedural' ? headSpan * 2.1 : m.height * 0.38) / zoomFactor;
    const morph = rig.getBodyPlan?.().headMorph;
    const accents = morph && morph !== 'human' ? rig.root.getObjectByName('species_head_' + morph) : null;
    if (accents) {
      const center = new THREE.Vector3(targetX, targetY, targetZ);
      const points = boundsCorners(accents);
      const top = Math.max(targetY, ...points.map((p) => p.y));
      targetY += Math.max(0, top - targetY - 0.46 * headSpan) * 0.5;
      center.y = targetY;
      points.push(center.clone().setY(targetY - 0.52 * headSpan));
      dist = fitDistance(points, center, 0.05 * headSpan, dist * zoomFactor) / zoomFactor;
    }
    // Fit the maximum volume throughout playback. A changing radius here
    // would visibly pump the camera while the character blows a bubble.
    const radius = rig.root.userData.bubbleRadius;
    if (radius && sockets?.mouthContact) {
      const { position, forward } = sockets.mouthContact;
      targetY -= 0.25 * radius;
      const center = new THREE.Vector3(targetX, targetY, targetZ);
      const at = position.clone().addScaledVector(forward, radius);
      const points: THREE.Vector3[] = [];
      for (const x of [-radius, radius])
        for (const y of [-radius, radius])
          for (const z of [-radius, radius]) {
            points.push(at.clone().add(new THREE.Vector3(x, y, z)));
          }
      dist = fitDistance(points, center, 0.009, dist * zoomFactor) / zoomFactor;
    }
  } else if (preset === 'bust') {
    const headSpan = rig.kind === 'procedural' && typeof rig.root.userData.headH === 'number' ? rig.root.userData.headH : m.height * 0.138;
    const headPos = joints?.head;
    const chestPos = sockets?.chestCenter?.position;
    if (headPos && chestPos) {
      targetX = headPos.x * 0.5 + chestPos.x * 0.5;
      targetY = headPos.y * 0.62 + chestPos.y * 0.38;
      targetZ = headPos.z * 0.5 + chestPos.z * 0.5;
    } else if (headPos) {
      targetX = headPos.x;
      targetY = headPos.y - headSpan * 0.32;
      targetZ = headPos.z;
    } else if (chestPos) {
      targetX = chestPos.x;
      targetY = chestPos.y + headSpan * 0.95;
      targetZ = chestPos.z;
    } else {
      targetY = m.maxY - (rig.kind === 'procedural' ? headSpan * 0.85 : m.height * 0.14);
    }
    const baseDist = rig.kind === 'procedural' ? headSpan * 4.35 : m.height * 0.68;
    const headTopY = headPos ? Math.max(m.maxY, headPos.y + headSpan * 0.72) : m.maxY;
    const chestBotY = chestPos ? chestPos.y - headSpan * 0.38 : targetY - headSpan * 1.15;
    const center = new THREE.Vector3(targetX, targetY, targetZ);
    const points = [new THREE.Vector3(targetX, headTopY, targetZ), new THREE.Vector3(targetX, chestBotY, targetZ)];
    dist = fitDistance(points, center, headSpan * 0.18, baseDist) / zoomFactor;
  } else if (preset === 'upper') {
    targetY = m.minY + m.height * 0.68;
    dist = (m.height * 1.18) / zoomFactor;
  } else if (preset === 'lower') {
    if (pelvisPos) {
      targetX = pelvisPos.x;
      targetY = pelvisPos.y - 0.015;
      targetZ = pelvisPos.z - 0.02;
    } else {
      targetY = m.minY + m.height * 0.45;
    }
    dist = (frameHeight * 0.4) / zoomFactor;
  } else if (preset === 'hands') {
    const points = [
      joints?.lWrist,
      joints?.rWrist,
      sockets?.lHandGrip?.available === false ? joints?.lElbow : sockets?.lHandGrip?.position,
      sockets?.rHandGrip?.available === false ? joints?.rElbow : sockets?.rHandGrip?.position,
      sockets?.lFingerTipIndex?.available === false ? undefined : sockets?.lFingerTipIndex?.position,
      sockets?.rFingerTipIndex?.available === false ? undefined : sockets?.rFingerTipIndex?.position,
    ].filter((p): p is THREE.Vector3 => !!p);
    if (points.length) {
      // Fit both hands in camera space. A wrist can be much nearer than its partner in profile.
      const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
      targetX = center.x;
      targetY = center.y;
      targetZ = center.z;
      // Index sockets end at the distal joint. Leave room for the other digits and thumb.
      const margin = m.height * (sockets?.lFingerTipIndex && sockets?.rFingerTipIndex ? 0.055 : 0.12);
      const required = fitDistance(points, center, margin, m.height * 0.36);
      dist = required / zoomFactor;
    } else {
      targetY = m.minY + m.height * 0.62;
      dist = (m.height * 0.72) / zoomFactor;
    }
  } else if (preset === 'profile') {
    const headSpan = rig.kind === 'procedural' && typeof rig.root.userData.headH === 'number' ? rig.root.userData.headH : m.height * 0.138;
    if (mouthPos) {
      targetX = mouthPos.x;
      targetY = mouthPos.y + 0.012;
      targetZ = mouthPos.z - 0.01;
    } else {
      targetY = m.maxY - (rig.kind === 'procedural' ? headSpan * 0.78 : m.height * 0.14);
    }
    dist = (rig.kind === 'procedural' ? headSpan * 1.55 : m.height * 0.34) / zoomFactor;
  } else if (preset === 'side-body') {
    targetY = m.minY + m.height * 0.5;
    dist = (m.height * 1.48) / zoomFactor;
    effectiveYaw = yawRad + Math.PI * 0.5;
  } else if (preset === 'feet') {
    targetY = m.minY + m.height * 0.09;
    dist = (frameHeight * 0.42) / zoomFactor;
  } else if (preset === 'perineal') {
    if (sockets?.seatContact?.position || hipsPos) {
      const targetPos = sockets?.seatContact?.position ?? hipsPos!;
      targetX = targetPos.x;
      targetY = targetPos.y + 0.015;
      targetZ = targetPos.z;
    } else {
      targetY = m.minY + m.height * 0.43;
    }
    dist = (frameHeight * 0.25) / zoomFactor;
  } else if (preset === 'rear') {
    if (hipsPos) {
      targetX = hipsPos.x;
      targetY = hipsPos.y - 0.06;
      targetZ = hipsPos.z - 0.04;
    } else {
      targetY = m.minY + m.height * 0.5;
    }
    dist = (frameHeight * 0.42) / zoomFactor;
    effectiveYaw = yawRad + Math.PI;
  }

  // A human orbit radius can place the camera inside a projecting rear
  // body. Fit its world bounds as it comes into view, retaining manual zoom.
  if (!view.focus && (preset === 'lower' || preset === 'rear')) {
    const lower = rig.getBodyPlan?.().lowerBody;
    const name = lower === 'arachnid' ? 'species_arachne_abdomen' : lower === 'quadruped' ? 'species_centaur_equine_barrel' : undefined;
    const trunk = name && rig.root.getObjectByName(name);
    if (trunk) {
      const center = new THREE.Vector3(targetX, targetY, targetZ);
      const points = boundsCorners(trunk);
      const aft = new THREE.Vector3(0, 0, -1).transformDirection(trunk.matrixWorld);
      const side = Math.sin(effectiveYaw) * aft.x + Math.cos(effectiveYaw) * aft.z;
      const fit = fitDistance(points, center, 0.018, dist * zoomFactor, effectiveYaw) / zoomFactor;
      dist = THREE.MathUtils.lerp(dist, fit, THREE.MathUtils.smoothstep(side, 0, 0.7));
    }
  }

  if (view.focus) {
    targetX = view.focus.x;
    targetY = view.focus.y;
    targetZ = view.focus.z;
  }
  // Camera-plane vertical pan (metres): follows camera-up so steep Below/Above views pan smoothly on screen,
  // while remaining purely vertical at level pitch (sin(0) = 0). Kept within reasonable bounds around the body.
  if (panY) {
    const sinP = Math.sin(pitchRad);
    const cosPUp = Math.cos(pitchRad);
    targetX -= Math.sin(effectiveYaw) * sinP * panY;
    targetZ -= Math.cos(effectiveYaw) * sinP * panY;
    targetY = Math.min(m.maxY + 0.14, Math.max(m.minY + 0.02, targetY + cosPUp * panY));
  }
  if (view.panX) {
    // Camera right for this orbit: perpendicular to the view direction in the ground plane.
    targetX += Math.cos(effectiveYaw) * view.panX;
    targetZ -= Math.sin(effectiveYaw) * view.panX;
  }
  const target = new THREE.Vector3(targetX, targetY, targetZ);
  const cosP = Math.cos(pitchRad);
  const camX = targetX + Math.sin(effectiveYaw) * cosP * dist;
  const camY = targetY + Math.sin(pitchRad) * dist;
  const camZ = targetZ + Math.cos(effectiveYaw) * cosP * dist;
  camera.position.set(camX, camY, camZ);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return target;
}

/** Render one requested AI pass (`color | depth | normal | openpose | lineart`) onto an offscreen canvas and return PNG bytes. */
export async function renderPassToPngBytes(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: Rig3DInstance;
  pass: RenderPassMode;
  width: number;
  height: number;
}): Promise<Uint8Array> {
  const { renderer, scene, camera, rig, pass, width, height } = opts;

  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevRatio = renderer.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevBg = scene.background;
  const prevOverride = scene.overrideMaterial;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d')!;

  if (pass === 'openpose') {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const joints = projectJointsToScreen2D(rig.getJointWorldPositions(), camera, width, height);
    drawOpenPose2D(outCtx, joints, width, height, true);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
    return canvasToPngBytes(outCanvas);
  }

  const hiddenHelpers: { obj: THREE.Object3D; vis: boolean }[] = [];
  const outlineRestores: { mat: THREE.ShaderMaterial; color: THREE.Color }[] = [];

  scene.traverse((obj) => {
    if (obj.userData.isStageHelper || obj.userData.isDebugOverlay) {
      hiddenHelpers.push({ obj, vis: obj.visible });
      obj.visible = false;
    } else if (obj.userData.isOutline) {
      if (pass === 'depth' || pass === 'normal') {
        hiddenHelpers.push({ obj, vis: obj.visible });
        obj.visible = false;
      } else if (
        pass === 'lineart' &&
        obj instanceof THREE.Mesh &&
        obj.material instanceof THREE.ShaderMaterial &&
        obj.material.uniforms.uOutlineColor
      ) {
        outlineRestores.push({ mat: obj.material, color: (obj.material.uniforms.uOutlineColor.value as THREE.Color).clone() });
        (obj.material.uniforms.uOutlineColor.value as THREE.Color).set('#111111');
      }
    }
  });

  let tempMat: THREE.Material | null = null;
  try {
    rig.updateVisibility?.(camera);
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    if (pass === 'depth') {
      const m = rig.getBoundingMetrics();
      const camDist = camera.position.distanceTo(new THREE.Vector3(0, m.centerY, 0));
      tempMat = createLinearDepthMaterial(Math.max(0.1, camDist - 0.55), camDist + 0.55);
      scene.background = new THREE.Color('#000000');
      scene.overrideMaterial = tempMat;
    } else if (pass === 'normal') {
      tempMat = new THREE.MeshNormalMaterial();
      scene.background = new THREE.Color('#8080ff');
      scene.overrideMaterial = tempMat;
    } else if (pass === 'lineart') {
      // Matte white interiors + black outlines
      tempMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      scene.background = new THREE.Color('#ffffff');
      // Only override non-outline meshes
      const meshMatSaves: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.isOutline && !obj.userData.isStageHelper) {
          meshMatSaves.push({ mesh: obj, mat: obj.material });
          obj.material = tempMat!;
        }
      });
      renderer.render(scene, camera);
      for (const s of meshMatSaves) s.mesh.material = s.mat;
      outCtx.drawImage(renderer.domElement, 0, 0, width, height);
      return await canvasToPngBytes(outCanvas);
    }

    renderer.render(scene, camera);
    outCtx.drawImage(renderer.domElement, 0, 0, width, height);
    return await canvasToPngBytes(outCanvas);
  } finally {
    tempMat?.dispose();
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    for (const h of hiddenHelpers) h.obj.visible = h.vis;
    for (const r of outlineRestores) (r.mat.uniforms.uOutlineColor!.value as THREE.Color).copy(r.color);
    renderer.setPixelRatio(prevRatio);
    renderer.setSize(prevSize.x, prevSize.y, false);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
  }
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to encode canvas PNG.');
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * 1-click LoRA / IP-Adapter AI Training Kit ZIP exporter:
 * Renders 8-angle turnaround (color + depth + openpose + lineart) + bust close-up + captions & visual-spec.json.
 */
export async function exportAiTrainingKitZip(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: Rig3DInstance;
  name: string;
  spec: Partial<CharacterVisualSpec>;
  pal: RigPalette;
  width?: number;
  height?: number;
}): Promise<Blob> {
  const { renderer, scene, camera, rig, name, spec, pal, width = 512, height = 768 } = opts;
  const files: ZipInputFile[] = [];
  const angles = [0, 45, 90, 135, 180, 225, 270, 315];
  const captionBase = `${name || 'character'}, semi-realistic 2d anime style, ${pal.hairStyle ?? 'short'} hair (${spec.hairColor ?? pal.hair}), eye color ${spec.eyeColor ?? pal.eyeColor ?? 'brown'}, ${spec.bodyPreset ?? 'balanced'} build, ${spec.topStyle ?? 'tee'}, ${spec.bottomStyle ?? 'jeans'}`;

  for (const deg of angles) {
    const yaw = (deg * Math.PI) / 180;
    positionCameraForRig(camera, rig, 'full', yaw, 0.08, 1);
    const label = String(deg).padStart(3, '0');
    const viewDesc = deg === 0 ? 'front view' : deg === 180 ? 'back view' : deg === 90 || deg === 270 ? 'side profile view' : 'three-quarter view';

    files.push({
      name: `turnaround/color_${label}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'color', width, height }),
    });
    files.push({
      name: `turnaround/depth_${label}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'depth', width, height }),
    });
    files.push({
      name: `turnaround/openpose_${label}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'openpose', width, height }),
    });
    files.push({
      name: `turnaround/lineart_${label}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'lineart', width, height }),
    });
    files.push({
      name: `turnaround/color_${label}.txt`,
      data: `${captionBase}, full body, ${viewDesc}, clean neutral studio backdrop`,
    });
  }

  // Bust close-ups (front & 3/4)
  for (const deg of [0, 35, 325]) {
    positionCameraForRig(camera, rig, 'bust', (deg * Math.PI) / 180, 0.05, 1);
    const tag = String(deg).padStart(3, '0');
    files.push({
      name: `bust/bust_${tag}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'color', width: 512, height: 512 }),
    });
    files.push({
      name: `bust/bust_${tag}.txt`,
      data: `${captionBase}, upper body portrait, close-up face, detailed eyes`,
    });
  }

  files.push({
    name: 'character-spec.json',
    data: JSON.stringify({ name, visualSpec: spec, physique: pal.physique ?? null, generatedAt: new Date().toISOString() }, null, 2),
  });

  return createZipBlob(files);
}

/**
 * 1-click AI Video Control Conditioning Sequence ZIP exporter (Wan 2.1/2.2 Depth / VACE / AnimateDiff):
 * Exports pixel-aligned Color + Z-Depth + OpenPose PNG frames across a smooth 24-frame turntable + motion loop.
 */
export async function exportAiVideoSequenceZip(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: Rig3DInstance;
  name: string;
  frames?: number;
  width?: number;
  height?: number;
}): Promise<Blob> {
  const { renderer, scene, camera, rig, name, frames = 24, width = 512, height = 768 } = opts;
  const files: ZipInputFile[] = [];

  for (let i = 0; i < frames; i++) {
    const t = i / frames;
    rig.update(1 / 24, t * 2.4);
    const yaw = t * Math.PI * 2;
    positionCameraForRig(camera, rig, 'full', yaw, 0.08, 1);
    const idx = String(i + 1).padStart(4, '0');
    files.push({
      name: `color/${idx}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'color', width, height }),
    });
    files.push({
      name: `depth/${idx}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'depth', width, height }),
    });
    files.push({
      name: `openpose/${idx}.png`,
      data: await renderPassToPngBytes({ renderer, scene, camera, rig, pass: 'openpose', width, height }),
    });
  }

  files.push({
    name: 'manifest.json',
    data: JSON.stringify(
      {
        name,
        fps: 24,
        frames,
        width,
        height,
        passes: ['color', 'depth', 'openpose'],
        compatibleWith: ['Wan2.1-VACE', 'Flux-Depth', 'ControlNet-Depth', 'ControlNet-OpenPose', 'AnimateDiff'],
      },
      null,
      2,
    ),
  });

  return createZipBlob(files);
}
