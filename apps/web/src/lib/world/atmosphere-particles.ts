// Lightweight pooled THREE.Points ambient atmosphere driven by WorldProfile.eraFamily.
// Zero external textures, zero per-frame allocations, clean disposal.
import * as THREE from 'three';
import type { LiveVfxCue, WorldEraFamily } from '@lifesim/bundled';

export interface EraParticlesHandle {
  points: THREE.Points;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

const ERA_CONFIG: Readonly<Record<WorldEraFamily, { color: string; size: number; speedY: number; opacity: number; count: number }>> = {
  medieval: { color: '#fbbf24', size: 0.065, speedY: 0.28, opacity: 0.68, count: 36 }, // hearth embers
  industrial: { color: '#d6d3d1', size: 0.095, speedY: 0.22, opacity: 0.36, count: 40 }, // steam wisps
  modern: { color: '#f8fafc', size: 0.04, speedY: 0.04, opacity: 0.24, count: 24 }, // gentle dust motes
  arcane: { color: '#c084fc', size: 0.07, speedY: 0.14, opacity: 0.72, count: 44 }, // ley-line motes
  scifi: { color: '#22d3ee', size: 0.055, speedY: 0.08, opacity: 0.6, count: 42 }, // holo-dust
};

export function createEraAtmosphereParticles(
  era: WorldEraFamily,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): EraParticlesHandle {
  const cfg = ERA_CONFIG[era] ?? ERA_CONFIG.modern;
  const spanX = Math.max(2, bounds.maxX - bounds.minX);
  const spanZ = Math.max(2, bounds.maxZ - bounds.minZ);
  const midX = (bounds.minX + bounds.maxX) / 2;
  const midZ = (bounds.minZ + bounds.maxZ) / 2;
  const positions = new Float32Array(cfg.count * 3);
  const phases = new Float32Array(cfg.count);

  for (let i = 0; i < cfg.count; i++) {
    const s = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const r1 = s - Math.floor(s);
    const s2 = Math.sin(i * 78.233 + 4.56) * 43758.5453;
    const r2 = s2 - Math.floor(s2);
    const s3 = Math.sin(i * 39.425 + 7.89) * 43758.5453;
    const r3 = s3 - Math.floor(s3);
    positions[i * 3] = midX + (r1 - 0.5) * spanX * 0.88;
    positions[i * 3 + 1] = 0.25 + r2 * 2.1;
    positions[i * 3 + 2] = midZ + (r3 - 0.5) * spanZ * 0.88;
    phases[i] = r1 * Math.PI * 2;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: cfg.color,
    size: cfg.size,
    transparent: true,
    opacity: cfg.opacity,
    depthWrite: false,
  });
  const points = new THREE.Points(geom, mat);
  points.name = `world_era_particles_${era}`;
  points.userData.isNonStructural = true;

  const update = (dt: number, elapsed: number) => {
    const attr = geom.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < cfg.count; i++) {
      let y = arr[i * 3 + 1]! + cfg.speedY * dt;
      if (y > 2.45) y = 0.22;
      arr[i * 3 + 1] = y;
      arr[i * 3] = arr[i * 3]! + Math.sin(elapsed * 0.8 + phases[i]!) * 0.004;
    }
    attr.needsUpdate = true;
  };

  return {
    points,
    update,
    dispose: () => {
      geom.dispose();
      mat.dispose();
      points.removeFromParent();
    },
  };
}

const VFX_PALETTE: Readonly<Record<LiveVfxCue, { color: string; size: number; speedY: number; count: number; opacity: number } | null>> = {
  none: null,
  'fridge-light': { color: '#fef9c3', size: 0.09, speedY: 0.05, count: 8, opacity: 0.55 },
  steam: { color: '#e2e8f0', size: 0.085, speedY: 0.45, count: 14, opacity: 0.45 },
  sizzle: { color: '#fdba74', size: 0.05, speedY: 0.55, count: 12, opacity: 0.72 },
  suds: { color: '#e0f2fe', size: 0.065, speedY: 0.22, count: 12, opacity: 0.68 },
  droplets: { color: '#7dd3fc', size: 0.045, speedY: -0.35, count: 10, opacity: 0.72 },
  sparks: { color: '#fbbf24', size: 0.04, speedY: 0.75, count: 14, opacity: 0.85 },
  shimmer: { color: '#a7f3d0', size: 0.06, speedY: 0.3, count: 10, opacity: 0.75 },
};

/** Lightweight pooled burst handle for station VFX (steam, sizzle, suds, droplets, sparks). */
export function createStationVfxBurst(
  cue: LiveVfxCue,
  origin: { x: number; y: number; z: number },
  reducedMotion = false,
): EraParticlesHandle | null {
  const cfg = VFX_PALETTE[cue];
  if (!cfg || reducedMotion) return null;
  const positions = new Float32Array(cfg.count * 3);
  for (let i = 0; i < cfg.count; i++) {
    const a = (i / cfg.count) * Math.PI * 2;
    const r = 0.08 + ((i * 7) % 5) * 0.03;
    positions[i * 3] = origin.x + Math.cos(a) * r;
    positions[i * 3 + 1] = origin.y + 0.08 + (i % 3) * 0.05;
    positions[i * 3 + 2] = origin.z + Math.sin(a) * r;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: cfg.color,
    size: cfg.size,
    transparent: true,
    opacity: cfg.opacity,
    depthWrite: false,
  });
  const points = new THREE.Points(geom, mat);
  points.name = `live_vfx_${cue}`;
  points.userData.isNonStructural = true;
  return {
    points,
    update: (dt: number) => {
      const attr = geom.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < cfg.count; i++) {
        let y = arr[i * 3 + 1]! + cfg.speedY * dt;
        if (cfg.speedY >= 0 && y > origin.y + 0.75) y = origin.y + 0.06;
        if (cfg.speedY < 0 && y < origin.y - 0.15) y = origin.y + 0.28;
        arr[i * 3 + 1] = y;
      }
      attr.needsUpdate = true;
    },
    dispose: () => {
      geom.dispose();
      mat.dispose();
      points.removeFromParent();
    },
  };
}
