import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createFluidSystem, type FluidProfileSpec } from '../src/lib/rig3d/fluid-system';

const OPAQUE_PROFILE: FluidProfileSpec = {
  id: 'opaque-viscous',
  colorHex: '#f6f2e8',
  opacity: 0.85,
  viscosity: 0.72,
  paletteSlot: 1,
};

function makeQuadTorso() {
  // Simple 1m x 1m vertical plane mapped across UV [0..1] facing +Z.
  const geo = new THREE.PlaneGeometry(0.4, 0.8, 4, 8);
  geo.translate(0, 0.9, 0.05);
  return geo;
}

describe('Anatomy-neutral fluid simulation system', () => {
  it('deposits surface fluid, advects downhill in standing pose, licks clear, and wipes clean', () => {
    const root = new THREE.Group();
    const sys = createFluidSystem({ root, resolution: 256 });
    const geo = makeQuadTorso();
    sys.rebuildMeshLUT(geo);

    const pTop = new THREE.Vector3(0, 1.0, 0.05);
    const pLower = new THREE.Vector3(0, 0.94, 0.05);
    const count = sys.depositSurfaceFluid({ point: pTop, space: 'world', radiusMm: 18, wetness: 0.9, thickness: 0.85, profile: OPAQUE_PROFILE });
    expect(count).toBeGreaterThan(10);
    expect(sys.sampleSurfaceFluid(pTop).thickness).toBeGreaterThan(0.5);

    // Step 1.8s -> fluid advects downward along -Y in standing pose
    for (let i = 0; i < 36; i++) sys.step(0.05);
    expect(sys.sampleSurfaceFluid(pLower).wetness).toBeGreaterThan(0);

    // Lick removes thick opaque fluid while leaving thin glossy clear saliva glaze
    const lickRes = sys.lickSurface({ point: pTop, space: 'world', radiusMm: 22, strength: 0.9 });
    expect(lickRes.salivaDeposited).toBe(true);
    expect(lickRes.removedThickness).toBeGreaterThan(1);
    const afterLick = sys.sampleSurfaceFluid(pTop);
    expect(afterLick.thickness).toBeLessThan(0.2);
    expect(afterLick.wetness).toBeGreaterThan(0.4);

    // Wipe removes remaining wetness & thickness, cleanAll zeroes everything
    const wipeRes = sys.wipeSurface({ point: pTop, space: 'world', radiusMm: 28, strength: 0.95 });
    expect(wipeRes.removedWetness).toBeGreaterThan(1);
    sys.cleanAll();
    expect(sys.activeTexelCount()).toBe(0);
    geo.dispose();
    sys.dispose();
  });

  it('retains internal port fluid when closed and leaks monotonically faster when gaped & gravity-aligned', () => {
    const root = new THREE.Group();
    const sys = createFluidSystem({ root, resolution: 256 });
    const geo = makeQuadTorso();
    sys.rebuildMeshLUT(geo);

    sys.depositPortFluid('portA', 12, OPAQUE_PROFILE, 24);
    const closedTel = [
      {
        id: 'portA',
        openAreaMm2: 4,
        diameterMm: 2.2,
        gapeResidualMm: 0,
        contractionPulse01: 0,
        rimWorld: new THREE.Vector3(0, 0.9, 0.05),
        axisWorld: new THREE.Vector3(0, -1, 0),
        gravityLowestRimWorld: new THREE.Vector3(0, 0.9, 0.05),
      },
    ];
    sys.step(0.05, closedTel);
    const closedRate = sys.getPortReservoir('portA')!.leakRateMlPerSec;
    expect(closedRate).toBe(0);

    const gapedTel = [
      {
        ...closedTel[0]!,
        openAreaMm2: 180,
        diameterMm: 15,
        gapeResidualMm: 4.5,
      },
    ];
    for (let i = 0; i < 12; i++) sys.step(0.05, gapedTel);
    const gapedState = sys.getPortReservoir('portA')!;
    expect(gapedState.leakRateMlPerSec).toBeGreaterThan(0.1);
    expect(gapedState.volumeMl).toBeLessThan(12);
    expect(sys.activeTexelCount()).toBeGreaterThan(0);

    // Quality mode 'off' zeroes enabled uniform & skips stepping
    sys.setQualityMode('off');
    expect(sys.enabledUniform.value).toBe(0);
    geo.dispose();
    sys.dispose();
  });

  it('transfers surface fluid inward into a port reservoir and emits ballistic droplets that splash on hit', () => {
    const root = new THREE.Group();
    const sys = createFluidSystem({ root, resolution: 256 });
    const geo = makeQuadTorso();
    sys.rebuildMeshLUT(geo);

    const site = new THREE.Vector3(0, 0.95, 0.05);
    sys.depositSurfaceFluid({ point: site, radiusMm: 20, wetness: 0.85, thickness: 0.8, profile: OPAQUE_PROFILE });
    const moved = sys.transferOnContact({ fromPoint: site, toPortId: 'portB', amount01: 0.6, profile: OPAQUE_PROFILE });
    expect(moved).toBeGreaterThan(0.1);
    expect(sys.getPortReservoir('portB')?.volumeMl ?? 0).toBeGreaterThan(0.2);

    const beforeSplashTexels = sys.activeTexelCount();
    sys.emitBallisticStream({
      originWorld: new THREE.Vector3(0, 1.05, 0.16),
      velocityWorld: new THREE.Vector3(0, 0.15, -0.7),
      count: 3,
      profile: OPAQUE_PROFILE,
    });
    for (let i = 0; i < 15; i++) sys.step(0.04, undefined, (p) => p.z <= 0.06);
    expect(sys.activeTexelCount()).toBeGreaterThan(beforeSplashTexels);
    expect(sys.sampleSurfaceFluid(new THREE.Vector3(0, 0.96, 0.05)).wetness).toBeGreaterThan(0);
    geo.dispose();
    sys.dispose();
  });
});
