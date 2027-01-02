// Three.js scene helpers for experimental WebXR VR:
// teleport parabolic arc + ground target ring, dynamic comfort vignette, and left/right hand pointers.
// Pre-allocated buffers; completely hidden and zero per-frame cost when VR is inactive.

import * as THREE from 'three';
import type { VRLocomotionStepResult } from './vr-locomotion';
import type { VRControllerState, VRHandedness } from './xr-types';

const MAX_ARC_VERTS = 24;
const VALID_COLOR = 0x56e3ff;
const BLOCKED_COLOR = 0xff7b54;
const RAY_LEN_M = 1.6;

export class VRComfortVisuals {
  readonly group = new THREE.Group();
  readonly vignetteMesh: THREE.Mesh;

  private readonly arcPositions = new Float32Array(MAX_ARC_VERTS * 3);
  private readonly arcGeom = new THREE.BufferGeometry();
  private readonly arcMat = new THREE.LineBasicMaterial({ color: VALID_COLOR, transparent: true, opacity: 0.9, depthTest: false });
  private readonly arcLine: THREE.Line;

  private readonly targetGroup = new THREE.Group();
  private readonly ringMat = new THREE.MeshBasicMaterial({
    color: VALID_COLOR,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
  });
  private readonly ringMesh: THREE.Mesh;
  private readonly dotMesh: THREE.Mesh;

  private readonly handGroups: Record<VRHandedness, THREE.Group>;
  private readonly handMats: Record<VRHandedness, THREE.MeshStandardMaterial>;
  private readonly rayPositions: Record<VRHandedness, Float32Array>;
  private readonly rayGeoms: Record<VRHandedness, THREE.BufferGeometry>;
  private readonly rayMat = new THREE.LineBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.55 });

  private readonly vignetteMat: THREE.ShaderMaterial;

  constructor() {
    this.group.name = 'vr-comfort-visuals';
    this.group.visible = false;

    this.arcGeom.setAttribute('position', new THREE.BufferAttribute(this.arcPositions, 3));
    this.arcGeom.setDrawRange(0, 0);
    this.arcLine = new THREE.Line(this.arcGeom, this.arcMat);
    this.arcLine.frustumCulled = false;
    this.arcLine.renderOrder = 920;
    this.arcLine.visible = false;
    this.group.add(this.arcLine);

    const ringGeom = new THREE.RingGeometry(0.18, 0.27, 28);
    ringGeom.rotateX(-Math.PI / 2);
    this.ringMesh = new THREE.Mesh(ringGeom, this.ringMat);
    const dotGeom = new THREE.CircleGeometry(0.055, 16);
    dotGeom.rotateX(-Math.PI / 2);
    this.dotMesh = new THREE.Mesh(dotGeom, this.ringMat);
    this.targetGroup.add(this.ringMesh, this.dotMesh);
    this.targetGroup.renderOrder = 921;
    this.targetGroup.visible = false;
    this.group.add(this.targetGroup);

    const handGeom = new THREE.SphereGeometry(0.045, 10, 8);
    const makeHand = (side: VRHandedness) => {
      const g = new THREE.Group();
      g.name = `vr-hand-${side}`;
      const mat = new THREE.MeshStandardMaterial({
        color: side === 'left' ? 0x6dd6ff : 0xffb36d,
        roughness: 0.45,
        metalness: 0.1,
      });
      const palm = new THREE.Mesh(handGeom, mat);
      palm.scale.set(0.85, 0.7, 1.35);
      g.add(palm);

      const pos = new Float32Array(6);
      const rGeom = new THREE.BufferGeometry();
      rGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const ray = new THREE.Line(rGeom, this.rayMat);
      ray.frustumCulled = false;
      this.group.add(g, ray);
      return { g, mat, pos, rGeom };
    };
    const l = makeHand('left');
    const r = makeHand('right');
    this.handGroups = { left: l.g, right: r.g };
    this.handMats = { left: l.mat, right: r.mat };
    this.rayPositions = { left: l.pos, right: r.pos };
    this.rayGeoms = { left: l.rGeom, right: r.rGeom };

    this.vignetteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uAlpha: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float dist = length((vUv - vec2(0.5)) * 2.0);
          float edge = smoothstep(0.48, 1.12, dist);
          gl_FragColor = vec4(0.02, 0.03, 0.06, edge * uAlpha);
        }
      `,
    });
    this.vignetteMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), this.vignetteMat);
    this.vignetteMesh.name = 'vr-comfort-vignette';
    this.vignetteMesh.renderOrder = 999;
    this.vignetteMesh.position.set(0, 0, -0.22);
    this.vignetteMesh.visible = false;
  }

  update(locomotion: VRLocomotionStepResult, controllers: Record<VRHandedness, VRControllerState>): void {
    this.group.visible = true;

    // Teleport arc & ground target
    if (locomotion.teleportAiming && locomotion.teleportArc.length >= 2) {
      const n = Math.min(MAX_ARC_VERTS, locomotion.teleportArc.length);
      for (let i = 0; i < n; i++) {
        const p = locomotion.teleportArc[i]!;
        this.arcPositions[i * 3] = p.x;
        this.arcPositions[i * 3 + 1] = p.y;
        this.arcPositions[i * 3 + 2] = p.z;
      }
      this.arcGeom.setDrawRange(0, n);
      (this.arcGeom.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      const col = locomotion.teleportValid ? VALID_COLOR : BLOCKED_COLOR;
      this.arcMat.color.setHex(col);
      this.ringMat.color.setHex(col);
      this.arcLine.visible = true;
      if (locomotion.teleportTarget) {
        this.targetGroup.position.set(locomotion.teleportTarget.x, locomotion.teleportTarget.y + 0.02, locomotion.teleportTarget.z);
        this.targetGroup.visible = true;
      } else {
        this.targetGroup.visible = false;
      }
    } else {
      this.arcLine.visible = false;
      this.targetGroup.visible = false;
    }

    // Controller hands & rays
    for (const side of ['left', 'right'] as const) {
      const c = controllers[side];
      const hg = this.handGroups[side];
      hg.visible = c.connected;
      if (!c.connected) continue;
      hg.position.set(c.pose.position.x, c.pose.position.y, c.pose.position.z);
      hg.quaternion.set(c.pose.quaternion.x, c.pose.quaternion.y, c.pose.quaternion.z, c.pose.quaternion.w);
      this.handMats[side].emissive.setHex(c.grip > 0.6 ? 0x224466 : c.trigger > 0.6 ? 0x443311 : 0x000000);

      const rp = this.rayPositions[side];
      rp[0] = c.pose.position.x;
      rp[1] = c.pose.position.y;
      rp[2] = c.pose.position.z;
      rp[3] = c.pose.position.x + c.pose.forward.x * RAY_LEN_M;
      rp[4] = c.pose.position.y + c.pose.forward.y * RAY_LEN_M;
      rp[5] = c.pose.position.z + c.pose.forward.z * RAY_LEN_M;
      (this.rayGeoms[side].getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    // Dynamic comfort vignette
    this.vignetteMat.uniforms.uAlpha!.value = locomotion.vignetteAlpha;
    this.vignetteMesh.visible = locomotion.vignetteAlpha > 0.005;
  }

  hide(): void {
    this.group.visible = false;
    this.arcLine.visible = false;
    this.targetGroup.visible = false;
    this.vignetteMesh.visible = false;
    this.vignetteMat.uniforms.uAlpha!.value = 0;
  }

  dispose(): void {
    this.arcGeom.dispose();
    this.arcMat.dispose();
    this.ringMesh.geometry.dispose();
    this.dotMesh.geometry.dispose();
    this.ringMat.dispose();
    this.rayMat.dispose();
    this.vignetteMesh.geometry.dispose();
    this.vignetteMat.dispose();
    for (const side of ['left', 'right'] as const) {
      this.rayGeoms[side].dispose();
      this.handMats[side].dispose();
      this.handGroups[side].traverse((n) => {
        if ((n as THREE.Mesh).isMesh) (n as THREE.Mesh).geometry.dispose();
      });
    }
  }
}
