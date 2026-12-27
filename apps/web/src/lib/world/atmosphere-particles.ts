// Lightweight pooled THREE.Points ambient atmosphere driven by WorldProfile.eraFamily.
// Zero external textures, zero per-frame allocations, clean disposal.
import * as THREE from 'three';
import type { WorldEraFamily } from '@lifesim/bundled';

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
