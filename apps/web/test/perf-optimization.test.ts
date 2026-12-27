import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Game, loadMods } from '@lifesim/engine';
import { blueprintFor, BUNDLED_MODS, DEFAULT_MODS, modsForSetting, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { SpatialGrid } from '../src/lib/world/spatial-grid';
import { WorldController } from '../src/lib/world/world-controller';
import { interactablesNear } from '../src/lib/world/interactables';
import { StreetScene } from '../src/lib/world/street-scene';
import { createWorldMaterials } from '../src/lib/world/prop-mesh';
import { GroundCover3D } from '../src/lib/world/ground-cover-3d';
import { DistantFigure, FarPuppet3D } from '../src/lib/world/distant-figure';
import { buildFarHull, buildMidFacade, buildModernFacadeParts, buildNearModularShell } from '../src/lib/world/modular-building';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { orderFrom, orderParts } from '../src/components/world/paint-spin-2d';
import { inHaze, paintOrder } from '../src/components/world/prop-paint-2d';
import { perfProfiler } from '../src/lib/perf-profiler';
import { resolvePerfProfile, shadowIntervalMs } from '../src/lib/perf-presets';
import { isWorldClothedFastPath } from '../src/components/world/world-stage-state';
import { ANATOMY_DETAIL_PRESETS } from '../src/lib/rig3d/anatomy-detail';
import { Traffic } from '@lifesim/bundled';
import type { WorldAABB } from '../src/lib/world/world-interfaces';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeCity() {
  const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
  const { content } = loadMods(BUNDLED_MODS, mods);
  const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'city')!;
  const game = Game.create(content, sc.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });
  const ctrl = new WorldController(game);
  return { content, game, ctrl, open: ctrl.getOpenWorld() };
}

describe('perf optimization parity & profiler', () => {
  it('SpatialGrid matches brute-force AABB scans including negative coords, multi-cell boxes & short-circuit', () => {
    const rnd = makeRng(42);
    const items: (WorldAABB & { id: number })[] = [];
    for (let i = 0; i < 200; i++) {
      const cx = (rnd() - 0.5) * 320;
      const cz = (rnd() - 0.5) * 320;
      const hw = i % 10 === 0 ? 18 + rnd() * 20 : 0.25 + rnd() * 6;
      const hd = i % 10 === 0 ? 18 + rnd() * 20 : 0.25 + rnd() * 6;
      items.push({ id: i, minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd });
    }
    // Include exact boundary-touching items on cell edges (16 m)
    items.push({ id: 200, minX: -16, maxX: 0, minZ: 16, maxZ: 32 });
    items.push({ id: 201, minX: 0, maxX: 16, minZ: 32, maxZ: 48 });

    const grid = new SpatialGrid(items, 16);
    for (let q = 0; q < 300; q++) {
      const qx = q === 0 ? 0 : (rnd() - 0.5) * 340;
      const qz = q === 0 ? 32 : (rnd() - 0.5) * 340;
      const rx = q === 0 ? 0 : rnd() * 20;
      const rz = q === 0 ? 0 : rnd() * 20;
      const minX = qx - rx;
      const maxX = qx + rx;
      const minZ = qz - rz;
      const maxZ = qz + rz;

      const expected = items
        .filter((b) => b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ)
        .map((b) => b.id)
        .sort((a, b) => a - b);

      const seen = new Set<number>();
      grid.queryAABB(minX, maxX, minZ, maxZ, (b) => {
        expect(seen.has(b.id)).toBe(false);
        seen.add(b.id);
      });
      expect([...seen].sort((a, b) => a - b)).toEqual(expected);
    }

    // Verify short-circuit visitor stops immediately on returning true
    let visited = 0;
    const hit = grid.queryAABB(-200, 200, -200, 200, () => {
      visited++;
      return true;
    });
    expect(hit).toBe(true);
    expect(visited).toBe(1);
  });

  it('OpenWorld spatial-index queries match brute-force chunk & modular-interior scans on Linden City', () => {
    const { open, ctrl } = makeCity();
    const p = ctrl.getPlayer();
    const rnd = makeRng(1337);
    const STEP_UP = 0.42;
    const HEADROOM = 1.72;

    const topOf = (b: WorldAABB, x: number, z: number, ground: number) => {
      const base = b.baseM ?? ground;
      const cx = Math.max(b.minX, Math.min(b.maxX, x));
      const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
      if (b.ramp) {
        const t =
          b.ramp.to === 'n'
            ? (b.maxZ - cz) / (b.maxZ - b.minZ || 1)
            : b.ramp.to === 's'
              ? (cz - b.minZ) / (b.maxZ - b.minZ || 1)
              : b.ramp.to === 'e'
                ? (cx - b.minX) / (b.maxX - b.minX || 1)
                : (b.maxX - cx) / (b.maxX - b.minX || 1);
        return base + b.ramp.low + (b.ramp.high - b.ramp.low) * Math.max(0, Math.min(1, t));
      }
      if (!b.roof) return base + (b.heightM ?? 1.7);
      const [at, lo, hi] = b.roof.across ? [cx, b.minX, b.maxX] : [cz, b.minZ, b.maxZ];
      const out = Math.min(1, Math.abs(at - (lo + hi) / 2) / ((hi - lo) / 2 || 1));
      return base + b.roof.from + b.roof.rise * (1 - out);
    };
    const bottomOf = (b: WorldAABB, x: number, z: number, ground: number) => {
      const base = b.baseM ?? ground;
      if (!b.ramp) return base;
      return Math.max(base, topOf(b, x, z, ground) - 0.35);
    };

    const nearObjs = open.near(p.x, p.z, 90).flatMap((c) => c.objects);
    const modBldg = nearObjs.find((o) => o.kind === 'building' && !o.solid && o.blueprint && o.lod?.interiorBuilder);

    const samples: Array<{ x: number; z: number; y: number }> = [];
    for (let i = 0; i < 100; i++) {
      samples.push({ x: p.x + (rnd() - 0.5) * 140, z: p.z + (rnd() - 0.5) * 140, y: p.y + (i % 5 === 0 ? 3.2 : 0) });
    }
    if (modBldg) {
      for (let i = 0; i < 20; i++) {
        samples.push({
          x: modBldg.x + (rnd() - 0.5) * modBldg.w,
          z: modBldg.z + (rnd() - 0.5) * modBldg.d,
          y: modBldg.y + (i % 2 === 0 ? 0.1 : 3.2),
        });
      }
    }

    for (const s of samples) {
      const ground = open.groundAt(s.x, s.z);
      const chunks = open.near(s.x, s.z, 0.44);
      const allSolids: WorldAABB[] = [];
      for (const c of chunks) {
        allSolids.push(...c.solids);
        for (const o of c.objects) {
          if (o.kind !== 'building' || o.solid || !o.lod?.interiorBuilder) continue;
          if (Math.abs(s.x - o.x) > o.w / 2 + 0.44 || Math.abs(s.z - o.z) > o.d / 2 + 0.44) continue;
          allSolids.push(...o.lod.interiorBuilder().solids);
        }
      }
      const r = 0.34;
      const hitSolid = allSolids.some((b) => {
        if (s.x <= b.minX - r || s.x >= b.maxX + r || s.z <= b.minZ - r || s.z >= b.maxZ + r) return false;
        return topOf(b, s.x, s.z, ground) > s.y + STEP_UP && bottomOf(b, s.x, s.z, ground) < s.y + HEADROOM;
      });
      if (hitSolid) {
        expect(open.blocked(s.x, s.z, r, s.y, 'foot')).toBe(true);
      }

      let bestFloor = ground - open.sinkAt(s.x, s.z);
      for (const b of allSolids) {
        if (s.x < b.minX - 0.1 || s.x > b.maxX + 0.1 || s.z < b.minZ - 0.1 || s.z > b.maxZ + 0.1) continue;
        const top = topOf(b, s.x, s.z, ground);
        if (top > bestFloor && top <= s.y + STEP_UP) bestFloor = top;
      }
      expect(open.floorAt(s.x, s.z, s.y)).toBeCloseTo(bestFloor, 5);

      let bestTop = ground;
      for (const b of allSolids) {
        if (s.x < b.minX - r || s.x > b.maxX + r || s.z < b.minZ - r || s.z > b.maxZ + r) continue;
        bestTop = Math.max(bestTop, topOf(b, Math.max(b.minX, Math.min(b.maxX, s.x)), Math.max(b.minZ, Math.min(b.maxZ, s.z)), ground));
      }
      expect(open.topOver(s.x, s.z, r)).toBeCloseTo(bestTop, 5);

      // Brute-force buildingAt parity
      let bruteRoomId: string | null = null;
      for (const c of open.near(s.x, s.z, 24)) {
        const hRooms = c.houseRooms ?? [];
        const hr = hRooms.find((rm) => s.x >= rm.minX && s.x <= rm.maxX && s.z >= rm.minZ && s.z <= rm.maxZ && Math.abs(s.y - rm.floorY) < 1.8);
        if (hr) {
          bruteRoomId = hr.roomId;
          break;
        }
        for (const o of c.objects) {
          if (o.kind !== 'building' || !o.blueprint || !o.lod?.interiorBuilder) continue;
          if (Math.abs(s.x - o.x) > o.w / 2 || Math.abs(s.z - o.z) > o.d / 2) continue;
          const mr = o.lod
            .interiorBuilder()
            .rooms.find((rm) => s.x >= rm.minX && s.x <= rm.maxX && s.z >= rm.minZ && s.z <= rm.maxZ && Math.abs(s.y - (o.y + rm.floorY)) < 2.1);
          if (mr) {
            bruteRoomId = mr.roomId;
            break;
          }
        }
        if (bruteRoomId) break;
      }
      expect(open.houseAt(s.x, s.z, s.y)?.roomId ?? null).toBe(bruteRoomId);
    }
  });

  it('orderFrom preserves topological order and warm haze-cache orderParts achieves >= 98% hit rate', () => {
    const { open, ctrl } = makeCity();
    const p = ctrl.getPlayer();
    const bldgs = open
      .near(p.x, p.z, 78)
      .flatMap((c) => c.objects)
      .filter((o) => o.kind === 'building')
      .slice(0, 20);
    expect(bldgs.length).toBeGreaterThan(5);

    // Check deterministic topological ordering on overlapping items
    const boxA = { x: 0, y: 0, z: -1, w: 1, h: 1, d: 1 };
    const boxB = { x: 0, y: 0, z: 1, w: 1, h: 1, d: 1 };
    const boxC = { x: 0, y: 1.5, z: 0, w: 2, h: 0.5, d: 2 };
    expect(orderFrom([boxC, boxB, boxA], 1, 1).indexOf(boxA)).toBeLessThan(orderFrom([boxC, boxB, boxA], 1, 1).indexOf(boxB));

    // Verify warm haze-clone hit rate >= 98%
    perfProfiler.setEnabled(false);
    perfProfiler.reset();
    try {
      for (const b of bldgs) orderParts(b.parts, 0.7, 0.7);
      perfProfiler.setEnabled(true);
      perfProfiler.beginFrame('2d');
      for (let i = 0; i < 20; i++) {
        const hazeAmt = 0.2 + (i % 5) * 0.05;
        for (const b of bldgs) {
          const hazed = inHaze(b.parts, [180, 196, 214], hazeAmt);
          orderParts(hazed, 0.7, 0.7);
        }
      }
      perfProfiler.endFrame(16.6, 12);
      const snap = perfProfiler.snapshot();
      const hits = snap.counters.orderCacheHits;
      const misses = snap.counters.orderCacheMisses;
      expect(hits + misses).toBe(bldgs.length * 20);
      expect(hits / (hits + misses)).toBeGreaterThanOrEqual(0.98);
    } finally {
      perfProfiler.setEnabled(false);
      perfProfiler.reset();
    }
  });

  it('perfProfiler computes percentiles/hitches accurately, no-ops when disabled, and perfPresets resolves profiles', () => {
    perfProfiler.setEnabled(false);
    perfProfiler.reset();
    perfProfiler.beginFrame('3d');
    const t0 = perfProfiler.begin('3d.render');
    perfProfiler.end('3d.render', t0);
    perfProfiler.endFrame(16.6, 42);
    expect(perfProfiler.snapshot().enabled).toBe(false);
    expect(perfProfiler.snapshot().sampleCount).toBe(0);

    try {
      perfProfiler.setEnabled(true);
      for (let i = 0; i < 100; i++) {
        const ms = 10 + (i / 99) * 30;
        perfProfiler.beginFrame('2d');
        perfProfiler.endFrame(ms, ms);
      }
      const snap = perfProfiler.snapshot();
      expect(snap.sampleCount).toBe(100);
      expect(snap.p50Ms).toBeGreaterThan(20);
      expect(snap.p95Ms).toBeGreaterThan(35);
      expect(snap.p99Ms).toBeGreaterThan(38);
      expect(snap.low1PctFps).toBeGreaterThan(0);
      expect(snap.hitches16).toBeGreaterThan(50);
      expect(snap.hitches33).toBeGreaterThan(15);

      const parsed = JSON.parse(perfProfiler.exportReportJson());
      expect(parsed.p95Ms).toBeCloseTo(snap.p95Ms, 3);
      expect(parsed.mode).toBe('2d');
    } finally {
      perfProfiler.setEnabled(false);
      perfProfiler.reset();
    }

    expect(resolvePerfProfile('high').lodNearM).toBe(22);
    expect(resolvePerfProfile('balanced').lodNearM).toBe(14);
    expect(resolvePerfProfile('low').lodNearM).toBe(10);
    expect(resolvePerfProfile('auto').lodNearM).toBe(14);

    // Individual overrides merge cleanly and sync shadowSize with shadowQuality
    const custom = resolvePerfProfile('balanced', {
      maxDpr: 1,
      drawRangeM: 48,
      lodNearM: 30,
      meshDetail: 'low',
      shadowQuality: 'off',
      groundCover: 'off',
      surfaceTextures2D: 'off',
      cache2DBuildings: false,
      weatherScale: 0,
      maxPeople: 4,
    });
    expect(custom.maxDpr).toBe(1);
    expect(custom.drawRangeM).toBe(48);
    expect(custom.lodNearM).toBe(30);
    expect(custom.meshDetail).toBe('low');
    expect(custom.shadowQuality).toBe('off');
    expect(custom.shadowSize).toBe(0);
    expect(custom.groundCover).toBe('off');
    expect(custom.surfaceTextures2D).toBe('off');
    expect(custom.cache2DBuildings).toBe(false);
    expect(custom.weatherScale).toBe(0);
    expect(custom.maxPeople).toBe(4);
    expect(resolvePerfProfile('low', { shadowQuality: 'high' }).shadowSize).toBe(2048);
  });

  it('square-on paintOrder preserves topological order and achieves >= 98% warm haze-cache hit rate', () => {
    const { open, ctrl } = makeCity();
    const p = ctrl.getPlayer();
    const bldgs = open
      .near(p.x, p.z, 78)
      .flatMap((c) => c.objects)
      .filter((o) => o.kind === 'building')
      .slice(0, 20);
    expect(bldgs.length).toBeGreaterThan(5);

    const back = { x: 0, y: 0, z: -1, w: 1, h: 1, d: 1, c: '#888888', s: 'box' as const };
    const front = { x: 0, y: 0, z: 1, w: 1, h: 1, d: 1, c: '#999999', s: 'box' as const };
    const ordered = paintOrder([front, back]);
    expect(ordered.indexOf(back)).toBeLessThan(ordered.indexOf(front));

    perfProfiler.setEnabled(false);
    perfProfiler.reset();
    try {
      for (const b of bldgs) paintOrder(b.parts);
      perfProfiler.setEnabled(true);
      perfProfiler.beginFrame('2d');
      for (let i = 0; i < 20; i++) {
        const hazeAmt = 0.2 + (i % 5) * 0.05;
        for (const b of bldgs) {
          const hazed = inHaze(b.parts, [180, 196, 214], hazeAmt);
          paintOrder(hazed);
        }
      }
      perfProfiler.endFrame(16.6, 10);
      const snap = perfProfiler.snapshot();
      const hits = snap.counters.orderCacheHits;
      const misses = snap.counters.orderCacheMisses;
      expect(hits + misses).toBe(bldgs.length * 20);
      expect(hits / (hits + misses)).toBeGreaterThanOrEqual(0.98);
    } finally {
      perfProfiler.setEnabled(false);
      perfProfiler.reset();
    }
  });

  it('StreetScene spatial sub-bucketing & meshDetail LOD reduce 3D triangles monotonically and GroundCover3D respects off', () => {
    const { open, ctrl } = makeCity();
    const p = ctrl.getPlayer();
    const mats = createWorldMaterials({ cel: false, ink: '#24242c' });

    const measure = (detail: 'low' | 'balanced' | 'high') => {
      const street = new StreetScene(mats);
      street.setRenderProfile({ meshDetail: detail, drawRangeM: 78, groundCover: 'off' });
      street.update(open, p.x, p.z);
      street.update(open, p.x, p.z);
      street.update(open, p.x, p.z);
      let meshes = 0;
      let tris = 0;
      street.group.traverse((n) => {
        if (!n.visible || !(n as THREE.Mesh).isMesh) return;
        const m = n as THREE.Mesh;
        if (!m.geometry) return;
        const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
        tris += (m.geometry.index ? m.geometry.index.count / 3 : (m.geometry.attributes.position?.count ?? 0) / 3) * inst;
        meshes++;
      });
      street.dispose();
      return { meshes, tris: Math.round(tris) };
    };

    const low = measure('low');
    const bal = measure('balanced');
    const high = measure('high');
    expect(bal.meshes).toBeGreaterThan(10);
    expect(bal.tris).toBeLessThan(360_000);
    expect(low.tris).toBeLessThan(bal.tris);
    expect(bal.tris).toBeLessThan(high.tris);

    const cover = new GroundCover3D(mats);
    cover.setDensity('off');
    expect(cover.group.visible).toBe(false);
    cover.dispose();
    mats.dispose();
  });

  it('preserves deterministic Game.replay parity with profiling and spatial queries active', () => {
    const { content, game, ctrl, open } = makeCity();
    perfProfiler.setEnabled(true);
    try {
      for (let i = 0; i < 20; i++) {
        ctrl.step(1 / 60, { moveX: 0.4, moveZ: 0.2, sprint: false });
        const p = ctrl.getPlayer();
        open.blocked(p.x, p.z, 0.34, p.y, 'foot');
        open.floorAt(p.x, p.z, p.y);
        open.buildingAt(p.x, p.z, p.y);
        interactablesNear(game, ctrl, false);
      }
      const replayed = Game.replay(content, game.log);
      expect(replayed.world).toEqual(game.world);
    } finally {
      perfProfiler.setEnabled(false);
      perfProfiler.reset();
    }
  });

  it('unifies far/mid/near building LOD heights, window tones & era exterior trim with zero pop', () => {
    const maxTop = (parts: readonly { y: number; h: number }[]) => Math.max(...parts.map((p) => p.y + p.h));
    for (const storeys of [1, 2, 3]) {
      const bp = blueprintFor({
        id: `mod-lod-${storeys}`,
        category: 'home',
        placeKind: 'home',
        kit: 'modern',
        w: 10,
        d: 8,
        storeys,
        front: 'south',
      });
      const far = buildFarHull(bp);
      const mid = buildModernFacadeParts(bp, true);
      const near = buildNearModularShell(bp, { placeId: 'home', label: 'Your flat' });
      expect(far.length).toBeLessThanOrEqual(10);
      expect(Math.abs(maxTop(far) - maxTop(near))).toBeLessThanOrEqual(0.15);
      expect(Math.abs(maxTop(mid) - maxTop(near))).toBeLessThanOrEqual(0.15);
      // Zero jarring neon-yellow windows on modern mid facades
      expect(mid.some((p) => p.c === '#ffd98f')).toBe(false);
      // Mid facade window & door openings must match blueprint openings on south face
      const southWins = bp.windows.filter((w) => w.side === 's');
      for (const sw of southWins) {
        expect(mid.some((p) => Math.abs(p.x - sw.offset) < 0.05 && p.z > bp.footprint.d / 2 && Math.abs(p.w - sw.w) < 0.05)).toBe(true);
      }
    }

    for (const kit of ['modern', 'medieval', 'industrial', 'steampunk', 'solarpunk', 'arcane'] as const) {
      const bp = blueprintFor({
        id: `era-lod-${kit}`,
        category: 'home',
        placeKind: 'home',
        kit,
        w: 10,
        d: 8,
        storeys: 2,
        front: 'south',
      });
      const mid = buildMidFacade(bp, { named: true });
      const near = buildNearModularShell(bp, { placeId: `p-${kit}`, label: kit });
      expect(mid.length).toBeGreaterThan(2);
      expect(near.some((p) => p.houseLayer?.facadeOnly)).toBe(true);
    }
  });

  it('supports 3-tier NPC LOD with outline stripping, FarPuppet3D proxies & npcLod preset overrides', () => {
    expect(resolvePerfProfile('low').npcLod).toBe('aggressive');
    expect(resolvePerfProfile('balanced').npcLod).toBe('balanced');
    expect(resolvePerfProfile('balanced', { npcLod: 'off' }).npcLod).toBe('off');

    const rig = buildProceduralAnimeRig(
      rigPaletteFromVisualSpec(
        { topStyle: 'hoodie', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
        { actorId: 'lod3', age: 28, dressState: 'clothed' },
      ),
    );
    const visStats = () => {
      let meshes = 0;
      let tris = 0;
      rig.root.traverseVisible((o) => {
        if (!(o instanceof THREE.Mesh) || !o.layers.isEnabled(0)) return;
        meshes++;
        tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
      });
      return { meshes, tris };
    };
    const full = visStats();
    const df = new DistantFigure(rig.root);
    expect(df.look(80, { stripOutlines: true })).toBe(true);
    const stripped = visStats();
    expect(stripped.tris).toBeLessThan(full.tris * 0.25);
    expect(stripped.meshes).toBeLessThan(full.meshes);
    expect(df.look(260)).toBe(true);
    const restored = visStats();
    expect(restored.meshes).toBe(full.meshes);
    expect(restored.tris).toBe(full.tris);
    rig.dispose();

    const puppet = new FarPuppet3D({ skin: '#e5bfa6', hair: '#4a3326', top: '#4f6d8a', bottom: '#3b4252', shoes: '#2c2f36' }, 3);
    let puppetTris = 0;
    puppet.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      expect(o.castShadow).toBe(false);
      puppetTris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    });
    expect(puppetTris).toBeLessThan(600);
    puppet.update(2, 0, 4, 0.5, 1.4, 1.2, 'walk');
    expect(puppet.root.position.x).toBeCloseTo(2, 5);
    puppet.update(2, 0, 4, 0.5, 0, 1.2, 'sit');
    puppet.dispose();
  });

  it('enforces isWorldClothedFastPath strictly and skips organs/morphs on worldClothed rigs', () => {
    const base = rigPaletteFromVisualSpec(
      { topStyle: 'hoodie', bottomStyle: 'jeans', shoeStyle: 'sneakers' },
      { actorId: 'wc-1', age: 27, dressState: 'clothed' },
    );
    expect(isWorldClothedFastPath(base, false)).toBe(true);
    expect(isWorldClothedFastPath({ ...base, dressState: 'basewear' }, false)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, dressState: 'uncensored' }, true)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, topStyle: 'none' }, false)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, topStyle: 'lingerie-lace' }, true)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, bottomStyle: 'bikini' }, false)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, bottomStyle: 'underwear' }, false)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, topStyle: 'topless' }, true)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, bottomStyle: 'bottomless' }, true)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, surfaceMedium: 'translucent-gel' }, false)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, ...({ inspectOrgans: true } as object) }, false)).toBe(false);
    expect(isWorldClothedFastPath({ ...base, ...({ skeletal: true } as object) }, false)).toBe(false);

    const rig = buildProceduralAnimeRig(base, undefined, { detailPreset: ANATOMY_DETAIL_PRESETS.low, worldClothed: true });
    let organs = 0;
    rig.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && /^organ_/i.test(o.name)) organs++;
    });
    expect(organs).toBe(0);
    const stats = rig.getAnatomyFrameStats?.();
    expect(stats?.morphTargets ?? 0).toBe(0);
    expect(stats?.morphBytes ?? 0).toBe(0);
    for (let i = 0; i < 6; i++) rig.update?.(0.016, i * 0.016);
    rig.dispose();
  });

  it('resolves shadowCadence preset defaults, intervals, and overrides cleanly', () => {
    expect(resolvePerfProfile('high').shadowCadence).toBe('60');
    expect(resolvePerfProfile('balanced').shadowCadence).toBe('30');
    expect(resolvePerfProfile('low').shadowCadence).toBe('15');
    expect(resolvePerfProfile('balanced', { shadowCadence: 'idle' }).shadowCadence).toBe('idle');
    expect(shadowIntervalMs('60', 'balanced')).toBe(0);
    expect(shadowIntervalMs('30', 'balanced')).toBe(33);
    expect(shadowIntervalMs('15', 'balanced')).toBe(66);
    expect(shadowIntervalMs('idle', 'balanced')).toBe(100);
    expect(shadowIntervalMs('auto', 'high')).toBe(0);
    expect(shadowIntervalMs('auto', 'balanced')).toBe(33);
    expect(shadowIntervalMs('auto', 'low')).toBe(66);
  });

  it('keeps Traffic.step deterministic with corridor culling and zero game.rng drift', () => {
    const { game: g1 } = makeCity();
    const { game: g2 } = makeCity();
    const t1 = new Traffic(g1.world, 42);
    const t2 = new Traffic(g2.world, 42);
    for (let i = 0; i < 40; i++) {
      t1.step(0.05, { x: 0, z: 0 }, [{ x: 2, z: 2, r: 0.4 }], 9);
      t2.step(0.05, { x: 0, z: 0 }, [{ x: 2, z: 2, r: 0.4 }], 9);
    }
    expect(t1.cars.length).toBeGreaterThan(5);
    expect(t1.cars.map((c) => [c.id, +c.x.toFixed(4), +c.z.toFixed(4), +c.speed.toFixed(4)])).toEqual(
      t2.cars.map((c) => [c.id, +c.x.toFixed(4), +c.z.toFixed(4), +c.speed.toFixed(4)]),
    );
    expect(g1.world.seed).toBe(g2.world.seed);
  });

  it('runs cold orderFrom across 40 Linden City buildings in under 45 ms', () => {
    const { open, ctrl } = makeCity();
    const p = ctrl.getPlayer();
    const bldgs = open
      .near(p.x, p.z, 78)
      .flatMap((c) => c.objects)
      .filter((o) => o.kind === 'building')
      .slice(0, 40);
    expect(bldgs.length).toBeGreaterThanOrEqual(20);
    const t0 = performance.now();
    for (const b of bldgs) orderFrom(b.parts, 1, 1);
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(45);
  });

  it('pools StreetScene building sign materials/geometry and cleans up on dispose', () => {
    const { open, ctrl } = makeCity();
    const p = ctrl.getPlayer();
    const mats = createWorldMaterials({ cel: false, ink: '#24242c' });
    const street = new StreetScene(mats);
    const stats0 = street.getSignPoolStats();
    expect(stats0.uniqueMaterials).toBe(0);
    expect(stats0.activeSigns).toBe(0);
    street.update(open, p.x, p.z);
    street.dispose();
    const statsAfter = street.getSignPoolStats();
    expect(statsAfter.uniqueMaterials).toBe(0);
    expect(statsAfter.activeSigns).toBe(0);
    mats.dispose();
  });
});
