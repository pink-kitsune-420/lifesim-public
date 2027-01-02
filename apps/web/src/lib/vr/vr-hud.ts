// Minimal diegetic wrist / floating world-space HUD for experimental WebXR VR.
// Only repaints its offscreen CanvasTexture when state changes (zero per-frame canvas churn).

import * as THREE from 'three';
import type { VRSettings } from './vr-settings';
import { VR_EXPERIMENTAL_NOTICE, type VRControllerState, type VRHeadPose, type VRHudSnapshot, type VRVec3 } from './xr-types';

export type VRHudButtonId = 'locomotion' | 'turn' | 'vignette' | 'playStyle' | 'exit';

export interface VRHudButtonRegion {
  id: VRHudButtonId;
  /** Normalized UV rectangle [0..1] in canvas space (u0 left, v0 top). */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export const VR_HUD_BUTTONS: readonly VRHudButtonRegion[] = [
  { id: 'locomotion', u0: 0.05, v0: 0.44, u1: 0.48, v1: 0.61 },
  { id: 'turn', u0: 0.52, v0: 0.44, u1: 0.95, v1: 0.61 },
  { id: 'vignette', u0: 0.05, v0: 0.64, u1: 0.48, v1: 0.81 },
  { id: 'playStyle', u0: 0.52, v0: 0.64, u1: 0.95, v1: 0.81 },
  { id: 'exit', u0: 0.25, v0: 0.84, u1: 0.75, v1: 0.96 },
];

export const VR_HUD_WIDTH_M = 0.34;
export const VR_HUD_HEIGHT_M = 0.21;

/** Pure UV hit-test against the HUD button layout (safe in Node unit tests). */
export function hitTestVRHudUv(u: number, vTop: number): VRHudButtonId | null {
  if (u < 0 || u > 1 || vTop < 0 || vTop > 1) return null;
  for (const b of VR_HUD_BUTTONS) {
    if (u >= b.u0 && u <= b.u1 && vTop >= b.v0 && vTop <= b.v1) return b.id;
  }
  return null;
}

export function formatVRHudSnapshot(
  settings: VRSettings,
  info: { location: string; heldLabel: string | null; bagCount: number; hoveredButton?: VRHudButtonId | null },
): VRHudSnapshot {
  return {
    notice: VR_EXPERIMENTAL_NOTICE,
    location: info.location,
    heldLabel: info.heldLabel,
    bagCount: info.bagCount,
    locomotion: settings.locomotion === 'both' ? 'Both' : settings.locomotion === 'teleport' ? 'Teleport' : 'Smooth',
    turnLabel: settings.turnMode === 'snap' ? `Snap ${settings.snapAngleDeg}°` : 'Smooth',
    vignette: settings.vignette === 'light' ? 'Light' : settings.vignette === 'strong' ? 'Strong' : 'Off',
    playStyle: settings.playStyle === 'seated' ? 'Seated' : 'Standing',
    hoveredButton: info.hoveredButton ?? null,
  };
}

export class VRHud3D {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture | null;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly geometry: THREE.PlaneGeometry;
  private lastSig = '';
  private lastSnapshot: VRHudSnapshot | null = null;
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpRaycaster = new THREE.Raycaster();

  constructor() {
    this.geometry = new THREE.PlaneGeometry(VR_HUD_WIDTH_M, VR_HUD_HEIGHT_M);
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 512;
      this.canvas.height = 320;
      this.ctx = this.canvas.getContext('2d');
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
    } else {
      this.canvas = null;
      this.ctx = null;
      this.texture = null;
    }
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture ?? undefined,
      color: this.texture ? 0xffffff : 0x101828,
      transparent: true,
      opacity: 0.94,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'vr-wrist-hud';
    this.mesh.renderOrder = 950;
    this.mesh.visible = false;
  }

  get snapshot(): VRHudSnapshot | null {
    return this.lastSnapshot;
  }

  updateContent(snap: VRHudSnapshot): void {
    this.lastSnapshot = snap;
    const sig = `${snap.location}|${snap.heldLabel ?? ''}|${snap.bagCount}|${snap.locomotion}|${snap.turnLabel}|${snap.vignette}|${snap.playStyle}|${snap.hoveredButton ?? ''}`;
    if (sig === this.lastSig || !this.ctx || !this.canvas || !this.texture) return;
    this.lastSig = sig;

    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Panel backdrop
    ctx.fillStyle = 'rgba(13, 20, 34, 0.94)';
    ctx.beginPath();
    ctx.roundRect(6, 6, W - 12, H - 12, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(86, 227, 255, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Header + mandatory experimental notice
    ctx.fillStyle = '#e8f5ff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('LifeSim VR', 26, 40);
    ctx.fillStyle = '#ffc973';
    ctx.font = '13px sans-serif';
    ctx.fillText(snap.notice, 26, 62);

    // Status row
    ctx.fillStyle = '#b4d6e8';
    ctx.font = '16px sans-serif';
    ctx.fillText(`Place: ${snap.location.slice(0, 34)}`, 26, 94);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`Held: ${snap.heldLabel ?? 'Empty hands'}   ·   Bag: ${snap.bagCount}`, 26, 120);

    // Interactive comfort buttons
    const drawBtn = (b: VRHudButtonRegion, label: string, danger = false) => {
      const x = b.u0 * W;
      const y = b.v0 * H;
      const w = (b.u1 - b.u0) * W;
      const h = (b.v1 - b.v0) * H;
      const hovered = snap.hoveredButton === b.id;
      ctx.fillStyle = danger
        ? hovered
          ? 'rgba(210, 68, 78, 0.95)'
          : 'rgba(138, 38, 48, 0.85)'
        : hovered
          ? 'rgba(60, 140, 185, 0.95)'
          : 'rgba(31, 48, 74, 0.9)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 12);
      ctx.fill();
      ctx.strokeStyle = hovered ? '#a9f0ff' : danger ? '#ff8b95' : 'rgba(120, 190, 230, 0.45)';
      ctx.lineWidth = hovered ? 3 : 2;
      ctx.stroke();

      ctx.fillStyle = '#f3f9ff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + w * 0.5, y + h * 0.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    };

    drawBtn(VR_HUD_BUTTONS[0]!, `Move: ${snap.locomotion}`);
    drawBtn(VR_HUD_BUTTONS[1]!, `Turn: ${snap.turnLabel}`);
    drawBtn(VR_HUD_BUTTONS[2]!, `Vignette: ${snap.vignette}`);
    drawBtn(VR_HUD_BUTTONS[3]!, `Mode: ${snap.playStyle}`);
    drawBtn(VR_HUD_BUTTONS[4]!, 'Exit VR', true);

    this.texture.needsUpdate = true;
  }

  updateTransform(head: VRHeadPose | null, left: VRControllerState, right: VRControllerState, settings: VRSettings): void {
    this.mesh.visible = true;
    const hand = settings.hudHand === 'left' ? left : settings.hudHand === 'right' ? right : null;
    if (hand && hand.connected) {
      this.mesh.position.set(
        hand.pose.position.x + hand.pose.up.x * 0.14,
        hand.pose.position.y + hand.pose.up.y * 0.14 + 0.04,
        hand.pose.position.z + hand.pose.up.z * 0.14,
      );
      if (head) {
        this.mesh.lookAt(head.position.x, head.position.y, head.position.z);
      } else {
        this.mesh.quaternion.set(hand.pose.quaternion.x, hand.pose.quaternion.y, hand.pose.quaternion.z, hand.pose.quaternion.w);
      }
      return;
    }

    if (head) {
      // Floating chest-level panel ahead of head
      const dist = 0.68;
      this.mesh.position.set(head.position.x + head.forward.x * dist, head.position.y - 0.18, head.position.z + head.forward.z * dist);
      this.mesh.lookAt(head.position.x, head.position.y - 0.1, head.position.z);
    }
  }

  hitTest(rayOrigin: VRVec3, rayDir: VRVec3): VRHudButtonId | null {
    if (!this.mesh.visible) return null;
    this.tmpVec.set(rayOrigin.x, rayOrigin.y, rayOrigin.z);
    this.tmpDir.set(rayDir.x, rayDir.y, rayDir.z).normalize();
    this.tmpRaycaster.set(this.tmpVec, this.tmpDir);
    this.tmpRaycaster.far = 2.0;
    const hits = this.tmpRaycaster.intersectObject(this.mesh, false);
    const uv = hits[0]?.uv;
    if (!uv) return null;
    return hitTestVRHudUv(uv.x, 1 - uv.y);
  }

  hide(): void {
    this.mesh.visible = false;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.texture?.dispose();
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
  }
}
