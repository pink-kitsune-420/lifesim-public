// Shared fixtures for the T-2519 port suites: a neutral example port (no anatomy), the 18+ edition the adult paths
// need, and welded edge statistics.
import * as THREE from 'three';
import { afterAll, beforeAll } from 'vitest';
import {
  registerEditionAddon,
  resolveArtStyle,
  rigPaletteFromVisualSpec,
  setEditionAddonEnabled,
  unregisterEditionAddon,
  type RigPalette,
} from '@lifesim/bundled';
import {
  buildProceduralAnimeRig,
  registerRig3DAttachmentHook,
  unregisterRig3DAttachmentHook,
  type Rig3DAttachmentContext,
  type Rig3DPortHandle,
  type Rig3DPortSpec,
  type Rig3DSurfaceRegionSpec,
} from '../src/lib/rig3d';

export const render = resolveArtStyle('semi-realistic-anime').render;

export function adultPalette(age = 28): RigPalette {
  return { ...rigPaletteFromVisualSpec({}, { actorId: `ports-${age}`, age }), dressState: 'uncensored' };
}

export const EXAMPLE_REGION: Rig3DSurfaceRegionSpec = {
  id: 'example.region',
  anchor: 'perinealBridge',
  radiusMm: { u: 30, v: 30, depth: 25 },
  refineLevels: 2,
};

/** A neutral example port: an elliptical opening with a straight 50 mm canal. */
export function examplePortSpec(over: Partial<Rig3DPortSpec> = {}): Rig3DPortSpec {
  return {
    id: 'example.port',
    regionId: EXAMPLE_REGION.id,
    rim: { restWidthMm: 10, restHeightMm: 6, shape: 'ellipse' },
    canal: {
      lengthMm: 50,
      maxLengthMm: 65,
      restRadiusMm: () => ({ a: 4, b: 3 }),
      maxRadiusMm: () => 22,
    },
    tissue: { elasticity: 0.8, restingTone: 0.5, damping: 0.3, recoverySec: 1.5, friction: 0.5 },
    materials: { canalHex: '#c98a8a', deepHex: '#a86a6a', wetness: 0.5 },
    ...over,
  };
}

/** Run the 18+ paths exactly as in the game: an enabled edition with an 18 age gate. */
export function useAdultEdition(id = 'test.ports.adult'): void {
  beforeAll(() => {
    registerEditionAddon({
      id,
      label: 'Test Adult',
      description: 'Test',
      ageGate: 18,
      anatomyFieldLabel: 'Profile',
      anatomyOptions: [{ id: 'none', label: 'None' }],
      extraWearModes: [{ id: 'uncensored', label: 'Figure', dressState: 'uncensored' }],
    });
    setEditionAddonEnabled(id, true);
  });
  afterAll(() => {
    setEditionAddonEnabled(id, false);
    unregisterEditionAddon(id);
  });
}

/** Build a rig whose attachment hook registers the example region and port(s). */
export function withPortRig<T>(
  pal: RigPalette,
  ports: Rig3DPortSpec[],
  fn: (ctx: Rig3DAttachmentContext, rig: ReturnType<typeof buildProceduralAnimeRig>, handles: Array<Rig3DPortHandle | null>) => T,
  region: Rig3DSurfaceRegionSpec = EXAMPLE_REGION,
): T {
  const id = `test.ports.${Math.random().toString(36).slice(2)}`;
  let captured: Rig3DAttachmentContext | null = null;
  const handles: Array<Rig3DPortHandle | null> = [];
  registerRig3DAttachmentHook({
    id,
    mount: (ctx) => {
      captured = ctx;
      ctx.registerSurfaceRegion?.(region);
      for (const p of ports) handles.push(ctx.registerPort?.(p) ?? null);
    },
  });
  const rig = buildProceduralAnimeRig(pal, render);
  try {
    return fn(captured!, rig, handles);
  } finally {
    rig.dispose();
    unregisterRig3DAttachmentHook(id);
  }
}

/** Edge topology on welded positions, so UV-seam duplicates count as one vertex. */
export function edgeStats(geo: THREE.BufferGeometry) {
  const pos = geo.getAttribute('position');
  const keyOf = new Map<string, number>();
  const weld: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
    if (!keyOf.has(k)) keyOf.set(k, i);
    weld.push(keyOf.get(k)!);
  }
  const idx = geo.index!.array;
  const edges = new Map<string, number>();
  for (let t = 0; t < idx.length; t += 3) {
    const v = [weld[idx[t]!]!, weld[idx[t + 1]!]!, weld[idx[t + 2]!]!];
    if (v[0] === v[1] || v[1] === v[2] || v[2] === v[0]) continue;
    for (let e = 0; e < 3; e++) {
      const a = v[e]!;
      const b = v[(e + 1) % 3]!;
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  const boundaryEdges: Array<[number, number]> = [];
  let nonManifold = 0;
  for (const [k, n] of edges) {
    if (n === 1) {
      const [a, b] = k.split(':').map(Number) as [number, number];
      boundaryEdges.push([a, b]);
    } else if (n > 2) nonManifold++;
  }
  return { boundary: boundaryEdges.length, boundaryEdges, nonManifold, weld };
}
