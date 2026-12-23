import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { projectAnatomyLandmarksToViewport } from '../src/components/stage/stage-render-loop';

describe('projectAnatomyLandmarksToViewport', () => {
  it('deduplicates landmark entries with repeated ids while keeping first occurrence', () => {
    const cam = new THREE.PerspectiveCamera(45, 1, 0.05, 20);
    cam.position.set(0, 0.8, 1.2);
    cam.lookAt(0, 0.8, 0);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();

    const pos = new THREE.Vector3(0, 0.8, 0.05);
    const nrm = new THREE.Vector3(0, 0, 1);

    const projected = projectAnatomyLandmarksToViewport({
      rawLms: [
        { id: 'mons', label: 'Mons pubis', summary: 'First mons', worldPos: pos, worldNormal: nrm, region: 'lower' },
        { id: 'mons', label: 'Mons pubis dup', summary: 'Duplicate mons', worldPos: pos, worldNormal: nrm, region: 'lower' },
        { id: 'glans', label: 'Glans clitoridis', summary: 'First glans', worldPos: pos, worldNormal: nrm, region: 'lower' },
        { id: 'glans', label: 'Corona & glans penis', summary: 'Duplicate glans', worldPos: pos, worldNormal: nrm, region: 'lower' },
        { id: 'phallus-glans', label: 'Corona & glans penis', summary: 'Disambiguated glans', worldPos: pos, worldNormal: nrm, region: 'lower' },
        { id: 'urethral', label: 'Urethral meatus', summary: 'First meatus', worldPos: pos, worldNormal: nrm, region: 'lower' },
        { id: 'urethral', label: 'Urethral meatus dup', summary: 'Duplicate meatus', worldPos: pos, worldNormal: nrm, region: 'lower' },
      ],
      activeCam: cam,
      cameraMode: 'lower',
      inspectionPortId: 'vaginal',
      liveZoom: 2,
      cw: 640,
      ch: 480,
      anatomyLabelMode: 'all',
    });

    const ids = projected.map((lm) => lm.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['mons', 'glans', 'phallus-glans', 'urethral']);
    expect(projected.find((lm) => lm.id === 'mons')?.summary).toBe('First mons');
    expect(projected.find((lm) => lm.id === 'glans')?.label).toBe('Glans clitoridis');
  });
});
