import * as THREE from 'three';
import { createStyleFluidMaterial } from './fluid-shader';
import type { RigStyleProfile } from './style-profile';

export interface FluidStrandSpec {
  id: string;
  anchorA: THREE.Vector3;
  anchorB: THREE.Vector3;
  colorHex?: string;
  opacity?: number;
  viscosity?: number;
  radiusMm?: number;
  maxLengthMm?: number;
  emissiveHex?: string;
  emissiveStrength?: number;
}

interface ActiveStrand {
  id: string;
  anchorA: THREE.Vector3;
  anchorB: THREE.Vector3;
  mid: THREE.Vector3;
  vel: THREE.Vector3;
  radiusMm: number;
  maxLengthMm: number;
  viscosity: number;
  opacity: number;
  colorHex: string;
  emissiveHex: string;
  emissiveStrength: number;
  life: number;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export interface FluidDropletSpec {
  firstStepSeconds?: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  radiusMm?: number;
  colorHex?: string;
  opacity?: number;
  viscosity?: number;
  emissiveHex?: string;
  emissiveStrength?: number;
  maxLifeSec?: number;
  onLand?: (worldPos: THREE.Vector3, radiusMm: number, colorHex: string, opacity: number, viscosity: number) => void;
}

interface ActiveDroplet {
  firstStepSeconds?: number;
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radiusMm: number;
  colorHex: string;
  opacity: number;
  viscosity: number;
  emissiveHex: string;
  emissiveStrength: number;
  age: number;
  maxLifeSec: number;
  onLand?: FluidDropletSpec['onLand'];
}

const MM = 0.001;
const MAX_STRANDS = 8;
const MAX_DROPLETS = 48;
const STRAND_SEGMENTS = 10;
const STRAND_RADIAL = 8;

function buildStrandTubeGeometry(): THREE.BufferGeometry {
  const cols = STRAND_RADIAL + 1;
  const rows = STRAND_SEGMENTS + 1;
  const positions = new Float32Array(rows * cols * 3);
  const normals = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      uvs[idx * 2] = c / STRAND_RADIAL;
      uvs[idx * 2 + 1] = r / STRAND_SEGMENTS;
      if (r < STRAND_SEGMENTS && c < STRAND_RADIAL) {
        const next = idx + cols;
        indices.push(idx, next, idx + 1, next, next + 1, idx + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

export interface FluidMeshPool {
  readonly group: THREE.Group;
  upsertStrand(spec: FluidStrandSpec): void;
  removeStrand(id: string): void;
  emitDroplet(spec: FluidDropletSpec): void;
  step(dtSeconds: number, hitTest?: (pos: THREE.Vector3) => boolean): void;
  activeStrandCount(): number;
  activeDropletCount(): number;
  clear(): void;
  dispose(): void;
}

export function createFluidMeshPool(profile?: RigStyleProfile): FluidMeshPool {
  const group = new THREE.Group();
  group.name = 'fluid_dynamic_meshes';
  group.userData.isNonStructural = true;

  const strands = new Map<string, ActiveStrand>();
  const dropletGeo = new THREE.SphereGeometry(0.0022, 10, 8);
  const dropletMat = createStyleFluidMaterial({
    colorHex: '#f4f7fc',
    opacity: 0.42,
    viscosity: 0.5,
    profile,
  });
  const dropletMesh = new THREE.InstancedMesh(dropletGeo, dropletMat, MAX_DROPLETS);
  dropletMesh.name = 'fluid_droplet_pool';
  dropletMesh.frustumCulled = false;
  dropletMesh.count = 0;
  dropletMesh.userData.isNonStructural = true;
  const inverseDrops = new THREE.Matrix4();
  const tmpDropColor = new THREE.Color('#f4f7fc');
  for (let i = 0; i < MAX_DROPLETS; i++) dropletMesh.setColorAt(i, tmpDropColor);
  if (dropletMesh.instanceColor) dropletMesh.instanceColor.needsUpdate = true;
  group.add(dropletMesh);

  const droplets: ActiveDroplet[] = Array.from({ length: MAX_DROPLETS }, () => ({
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    radiusMm: 2,
    colorHex: '#f4f7fc',
    opacity: 0.45,
    viscosity: 0.5,
    emissiveHex: '#38e8ff',
    emissiveStrength: 0,
    age: 0,
    maxLifeSec: 2.2,
  }));
  let nextDropIdx = 0;

  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const tanVec = new THREE.Vector3();
  const b1 = new THREE.Vector3();
  const b2 = new THREE.Vector3();
  const pt = new THREE.Vector3();

  const updateStrandGeometry = (s: ActiveStrand) => {
    const geo = s.mesh.geometry;
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrmAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const nrm = nrmAttr.array as Float32Array;
    const distMm = s.anchorA.distanceTo(s.anchorB) / MM;
    const stretch = Math.min(1, distMm / Math.max(12, s.maxLengthMm));
    // Viscous necking: mid-span thins cleanly as anchors separate before snapping.
    const baseR = s.radiusMm * MM;

    for (let r = 0; r <= STRAND_SEGMENTS; r++) {
      const t = r / STRAND_SEGMENTS;
      const omt = 1 - t;
      pt.set(
        omt * omt * s.anchorA.x + 2 * omt * t * s.mid.x + t * t * s.anchorB.x,
        omt * omt * s.anchorA.y + 2 * omt * t * s.mid.y + t * t * s.anchorB.y,
        omt * omt * s.anchorA.z + 2 * omt * t * s.mid.z + t * t * s.anchorB.z,
      );
      tanVec.set(
        2 * omt * (s.mid.x - s.anchorA.x) + 2 * t * (s.anchorB.x - s.mid.x),
        2 * omt * (s.mid.y - s.anchorA.y) + 2 * t * (s.anchorB.y - s.mid.y),
        2 * omt * (s.mid.z - s.anchorA.z) + 2 * t * (s.anchorB.z - s.mid.z),
      );
      if (tanVec.lengthSq() < 1e-10) tanVec.set(0, -1, 0);
      else tanVec.normalize();
      if (Math.abs(tanVec.y) < 0.9) b1.set(0, 1, 0).cross(tanVec).normalize();
      else b1.set(1, 0, 0).cross(tanVec).normalize();
      b2.crossVectors(tanVec, b1).normalize();

      const waist = Math.sin(t * Math.PI);
      const neck = 1 - waist * (0.35 + 0.55 * stretch);
      const flare = 1 + (1 - waist) * 0.45;
      const rad = Math.max(0.00018, baseR * neck * flare);
      for (let c = 0; c <= STRAND_RADIAL; c++) {
        const phi = (c / STRAND_RADIAL) * Math.PI * 2;
        const cp = Math.cos(phi);
        const sp = Math.sin(phi);
        const nx = b1.x * cp + b2.x * sp;
        const ny = b1.y * cp + b2.y * sp;
        const nz = b1.z * cp + b2.z * sp;
        const idx = (r * (STRAND_RADIAL + 1) + c) * 3;
        pos[idx] = pt.x + nx * rad;
        pos[idx + 1] = pt.y + ny * rad;
        pos[idx + 2] = pt.z + nz * rad;
        nrm[idx] = nx;
        nrm[idx + 1] = ny;
        nrm[idx + 2] = nz;
      }
    }
    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
  };

  return {
    group,
    upsertStrand(spec) {
      let existing = strands.get(spec.id);
      if (!existing) {
        if (strands.size >= MAX_STRANDS) {
          const oldest = strands.keys().next().value;
          if (oldest) {
            const old = strands.get(oldest)!;
            old.mesh.removeFromParent();
            old.mesh.geometry.dispose();
            old.material.dispose();
            strands.delete(oldest);
          }
        }
        const geo = buildStrandTubeGeometry();
        const mat = createStyleFluidMaterial({
          colorHex: spec.colorHex,
          opacity: spec.opacity,
          viscosity: spec.viscosity,
          emissiveHex: spec.emissiveHex,
          emissiveStrength: spec.emissiveStrength,
          profile,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `fluid_strand_${spec.id}`;
        mesh.frustumCulled = false;
        mesh.userData.isNonStructural = true;
        group.add(mesh);
        const mid = spec.anchorA.clone().lerp(spec.anchorB, 0.5);
        existing = {
          id: spec.id,
          anchorA: spec.anchorA.clone(),
          anchorB: spec.anchorB.clone(),
          mid,
          vel: new THREE.Vector3(),
          radiusMm: spec.radiusMm ?? 1.4,
          maxLengthMm: spec.maxLengthMm ?? 95,
          viscosity: spec.viscosity ?? 0.55,
          opacity: spec.opacity ?? 0.45,
          colorHex: spec.colorHex ?? '#f4f7fc',
          emissiveHex: spec.emissiveHex ?? '#38e8ff',
          emissiveStrength: spec.emissiveStrength ?? 0,
          life: 0.25,
          mesh,
          material: mat,
        };
        strands.set(spec.id, existing);
      } else {
        existing.anchorA.copy(spec.anchorA);
        existing.anchorB.copy(spec.anchorB);
        existing.radiusMm = spec.radiusMm ?? existing.radiusMm;
        existing.maxLengthMm = spec.maxLengthMm ?? existing.maxLengthMm;
        existing.viscosity = spec.viscosity ?? existing.viscosity;
        existing.opacity = spec.opacity ?? existing.opacity;
        existing.life = 0.25;
        if (spec.colorHex) existing.material.uniforms.uColor!.value.set(spec.colorHex);
        if (spec.opacity !== undefined) existing.material.uniforms.uOpacity!.value = spec.opacity;
        if (spec.emissiveHex) existing.material.uniforms.uEmissiveColor!.value.set(spec.emissiveHex);
        if (spec.emissiveStrength !== undefined) existing.material.uniforms.uEmissiveStrength!.value = spec.emissiveStrength;
      }
    },
    removeStrand(id) {
      const s = strands.get(id);
      if (!s) return;
      s.mesh.removeFromParent();
      s.mesh.geometry.dispose();
      s.material.dispose();
      strands.delete(id);
    },
    emitDroplet(spec) {
      const slot = droplets[nextDropIdx % MAX_DROPLETS]!;
      nextDropIdx++;
      slot.active = true;
      slot.pos.copy(spec.position);
      slot.vel.copy(spec.velocity);
      slot.radiusMm = spec.radiusMm ?? 2.2;
      slot.colorHex = spec.colorHex ?? '#f4f7fc';
      slot.opacity = spec.opacity ?? 0.45;
      slot.viscosity = spec.viscosity ?? 0.4;
      slot.emissiveHex = spec.emissiveHex ?? '#38e8ff';
      slot.emissiveStrength = spec.emissiveStrength ?? 0;
      slot.firstStepSeconds = spec.firstStepSeconds;
      slot.age = 0;
      slot.maxLifeSec = spec.maxLifeSec ?? 2.2;
      slot.onLand = spec.onLand;
      dropletMat.uniforms.uColor!.value.set(slot.colorHex);
      dropletMat.uniforms.uOpacity!.value = slot.opacity;
      dropletMat.uniforms.uEmissiveColor!.value.set(slot.emissiveHex);
      dropletMat.uniforms.uEmissiveStrength!.value = slot.emissiveStrength;
    },
    step(dtSeconds, hitTest) {
      const dt = Math.min(0.05, Math.max(0, dtSeconds));
      // 1. Update Verlet strands + snap check
      for (const [id, s] of strands) {
        s.life -= dt;
        const distMm = s.anchorA.distanceTo(s.anchorB) / MM;
        if (s.life <= 0 || distMm > s.maxLengthMm || distMm < 0.8) {
          s.mesh.removeFromParent();
          s.mesh.geometry.dispose();
          s.material.dispose();
          strands.delete(id);
          continue;
        }
        const targetMid = pt.copy(s.anchorA).lerp(s.anchorB, 0.5);
        const sagM = (0.002 + 0.012 * (1 - s.viscosity * 0.45)) * Math.min(1, distMm / 40);
        targetMid.y -= sagM;
        if (dt > 0) {
          const k = 18;
          s.vel.x += ((targetMid.x - s.mid.x) * k - s.vel.x * 7) * dt;
          s.vel.y += ((targetMid.y - s.mid.y) * k - s.vel.y * 7) * dt;
          s.vel.z += ((targetMid.z - s.anchorA.z + (s.anchorA.z - s.mid.z)) * 0 + (targetMid.z - s.mid.z) * k - s.vel.z * 7) * dt;
          s.mid.addScaledVector(s.vel, dt);
        } else {
          s.mid.copy(targetMid);
        }
        const fade = Math.min(1, s.life * 5) * Math.max(0.15, 1 - (distMm / s.maxLengthMm) * 0.65);
        s.material.uniforms.uOpacity!.value = s.opacity * fade;
        updateStrandGeometry(s);
      }

      // 2. Step ballistic / gravity droplets
      let visibleCount = 0;
      for (const d of droplets) {
        if (!d.active) continue;
        // Droplets are simulated in world space and rendered under the
        // actor. Undo the live parent transform once per active batch.
        if (!visibleCount) {
          dropletMesh.updateWorldMatrix(true, false);
          inverseDrops.copy(dropletMesh.matrixWorld).invert();
        }
        const flight = d.firstStepSeconds === undefined || !Number.isFinite(d.firstStepSeconds)
          ? dt : Math.max(0, Math.min(dt, d.firstStepSeconds));
        d.firstStepSeconds = undefined;
        d.age += flight;
        if (d.age >= d.maxLifeSec || d.pos.y < -0.25) {
          d.active = false;
          continue;
        }
        if (flight > 0) {
          d.pos.addScaledVector(d.vel, flight);
          d.pos.y -= 0.5 * 9.81 * flight * flight;
          d.vel.y -= 9.81 * flight;
          if (d.age > 0.04 && hitTest?.(d.pos)) {
            d.onLand?.(d.pos.clone(), d.radiusMm, d.colorHex, d.opacity, d.viscosity);
            d.active = false;
            continue;
          }
        }
        const speed = d.vel.length();
        const stretch = Math.min(3.2, 1 + speed * 0.65);
        if (speed > 0.05) dirVec.copy(d.vel).divideScalar(speed);
        else dirVec.set(0, 1, 0);
        tmpQuat.setFromUnitVectors(upVec, dirVec);
        const sBase = (d.radiusMm / 2.2) * (1 - 0.35 * (d.age / d.maxLifeSec));
        tmpScale.set(sBase, sBase * stretch, sBase);
        tmpMat.compose(d.pos, tmpQuat, tmpScale).premultiply(inverseDrops);
        tmpDropColor.set(d.colorHex);
        dropletMesh.setColorAt(visibleCount, tmpDropColor);
        dropletMesh.setMatrixAt(visibleCount++, tmpMat);
      }
      dropletMesh.count = visibleCount;
      dropletMesh.instanceMatrix.needsUpdate = true;
      if (dropletMesh.instanceColor) dropletMesh.instanceColor.needsUpdate = true;
    },
    activeStrandCount: () => strands.size,
    activeDropletCount: () => dropletMesh.count,
    clear() {
      for (const s of strands.values()) {
        s.mesh.removeFromParent();
        s.mesh.geometry.dispose();
        s.material.dispose();
      }
      strands.clear();
      for (const d of droplets) d.active = false;
      dropletMesh.count = 0;
      dropletMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      this.clear();
      dropletGeo.dispose();
      dropletMat.dispose();
      dropletMesh.removeFromParent();
    },
  };
}
