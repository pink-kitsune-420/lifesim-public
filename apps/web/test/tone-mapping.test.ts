import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { applyCharacterToneMapping, CHARACTER_TONE_MAPPING, characterExposure, flatExposure } from '../src/lib/rig3d/tone-mapping';

// Khronos PBR Neutral, as three.js applies it after exposure.
function neutral(c: [number, number, number]): [number, number, number] {
  const start = 0.8 - 0.04;
  const desat = 0.15;
  const x = Math.min(...c);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  const v = c.map((n) => n - offset) as [number, number, number];
  const peak = Math.max(...v);
  if (peak < start) return v;
  const d = 1 - start;
  const newPeak = 1 - (d * d) / (peak + d - start);
  const s = v.map((n) => (n * newPeak) / peak);
  const g = 1 - 1 / (desat * (peak - newPeak) + 1);
  return s.map((n) => n * (1 - g) + newPeak * g) as [number, number, number];
}

const toLinear = (hex: string) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b] as [number, number, number];
};

describe('character tone mapping', () => {
  it('uses a colour-true curve in both looks', () => {
    const renderer = { toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1 } as unknown as THREE.WebGLRenderer;
    applyCharacterToneMapping(renderer, 0.8);
    expect(renderer.toneMapping).toBe(CHARACTER_TONE_MAPPING);
    expect(renderer.toneMappingExposure).toBeCloseTo(characterExposure(0.8), 6);
    applyCharacterToneMapping(renderer, 0.96, 'flat');
    expect(renderer.toneMappingExposure).toBeCloseTo(flatExposure(0.96), 6);
  });

  it('keeps a silver coat blue-grey and pale skin warm under the key light', () => {
    // The studio's lit side receives about twice a surface's colour.
    const lit = (hex: string) => neutral(toLinear(hex).map((n) => n * 2 * characterExposure(0.82)) as [number, number, number]);
    const [r, g, b] = lit('#8d97a6');
    expect(b - r).toBeGreaterThan(0.03);
    expect(Math.max(r, g, b)).toBeLessThan(0.9);
    const [sr, , sb] = lit('#efc0a1');
    expect(sr - sb).toBeGreaterThan(0.2);
  });
});
