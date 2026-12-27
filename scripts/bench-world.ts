// Headless world/render-math benchmark: measures Linden City chunk build, WorldController.step(),
// OpenWorld collision/building queries, interactablesNear(), and 2D orderFrom() sorting.
//   npm run bench:world [-- --strict]
import * as THREE from 'three';
import { Game, loadMods } from '@lifesim/engine';
import { BUNDLED_MODS, DEFAULT_MODS, modsForSetting } from '@lifesim/bundled';
import { WorldController } from '../apps/web/src/lib/world/world-controller';
import { interactablesNear } from '../apps/web/src/lib/world/interactables';
import { StreetScene } from '../apps/web/src/lib/world/street-scene';
import { createWorldMaterials } from '../apps/web/src/lib/world/prop-mesh';
import { orderFrom, orderParts } from '../apps/web/src/components/world/paint-spin-2d';
import { inHaze, paintOrder } from '../apps/web/src/components/world/prop-paint-2d';

const strict = process.argv.includes('--strict');
const pct = (xs: readonly number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))]!;
};

const mods = modsForSetting(BUNDLED_MODS, 'city', DEFAULT_MODS, DEFAULT_MODS);
const { content } = loadMods(BUNDLED_MODS, mods);
const sc = content.scenarios.all().find((s) => content.scenarios.ownerOf(s.id) === 'city')!;
const g = Game.create(content, sc.id, { seed: 3, player: { name: 'Wren', pronouns: 'she', age: 27 } });

const tInit0 = performance.now();
const ctrl = new WorldController(g);
const initMs = performance.now() - tInit0;
const open = ctrl.getOpenWorld();
const p = ctrl.getPlayer();

// Warm 1st frame, then measure 60 steady frames of step() + interactablesNear()
ctrl.step(1 / 60, { moveX: 0.4, moveZ: 0.2, sprint: false });
interactablesNear(g, ctrl, false);

const stepTimes: number[] = [];
const interactTimes: number[] = [];
for (let i = 0; i < 60; i++) {
  const s0 = performance.now();
  ctrl.step(1 / 60, { moveX: 0.4, moveZ: 0.2, sprint: false });
  stepTimes.push(performance.now() - s0);
  const i0 = performance.now();
  interactablesNear(g, ctrl, false);
  interactTimes.push(performance.now() - i0);
}

// 500 collision / floor / houseAt queries
const blockedTimes: number[] = [];
const floorTimes: number[] = [];
const houseTimes: number[] = [];
for (let i = 0; i < 500; i++) {
  const qx = p.x + ((i % 25) - 12) * 1.8;
  const qz = p.z + ((Math.floor(i / 25) % 20) - 10) * 1.8;
  const b0 = performance.now();
  open.blocked(qx, qz, 0.34, p.y, 'foot');
  blockedTimes.push(performance.now() - b0);
  const f0 = performance.now();
  open.floorAt(qx, qz, p.y);
  floorTimes.push(performance.now() - f0);
  const h0 = performance.now();
  open.houseAt(qx, qz, p.y);
  houseTimes.push(performance.now() - h0);
}

// Fresh chunk build
const tCh0 = performance.now();
const freshChunk = open.chunk(Math.floor(p.x / 256) + 2, Math.floor(p.z / 256) + 2);
const chunkMs = performance.now() - tCh0;

// Modular interior build
const modB = freshChunk.objects.find((o) => o.kind === 'building' && o.lod?.interiorBuilder);
const tInt0 = performance.now();
if (modB) modB.lod!.interiorBuilder!();
const modIntMs = performance.now() - tInt0;

// orderFrom on 250 outdoor objects
const nearObjs = open.near(p.x, p.z, 78).flatMap((c) => c.objects);
const sample250 = nearObjs.slice(0, 250).map((o) => ({ x: o.x, y: o.y, z: o.z, w: o.w, h: o.h, d: o.d }));
const tOrd0 = performance.now();
for (let i = 0; i < 10; i++) orderFrom(sample250, 1, 1);
const order250Ms = (performance.now() - tOrd0) / 10;

// 40 buildings' parts (cold vs hazed repeat)
const bldgs = nearObjs.filter((o) => o.kind === 'building').slice(0, 40);
const tB0 = performance.now();
for (const b of bldgs) orderFrom(b.parts, 1, 1);
const order40ColdMs = performance.now() - tB0;

const tB1 = performance.now();
for (const b of bldgs) {
  const hazed = inHaze(b.parts, [180, 196, 214], 0.25);
  orderFrom(hazed, 1, 1);
}
const order40HazeMs = performance.now() - tB1;

// Warm canonical orderParts cache, then measure haze-clone fast path
for (const b of bldgs) orderParts(b.parts, 0.7, 0.7);
const tB2 = performance.now();
for (const b of bldgs) {
  const hazed = inHaze(b.parts, [180, 196, 214], 0.25);
  orderParts(hazed, 0.7, 0.7);
}
const order40HazeWarmMs = performance.now() - tB2;

// Warm canonical paintOrder cache, then measure square-on haze-clone fast path
for (const b of bldgs) paintOrder(b.parts);
const tB3 = performance.now();
for (const b of bldgs) {
  const hazed = inHaze(b.parts, [180, 196, 214], 0.25);
  paintOrder(hazed);
}
const paintOrder40HazeWarmMs = performance.now() - tB3;

// Measure 3D StreetScene visible triangles across meshDetail tiers
const benchMats = createWorldMaterials({ cel: false, ink: '#24242c' });
const countStreetTris = (detail: 'low' | 'balanced' | 'high') => {
  const st = new StreetScene(benchMats);
  st.setRenderProfile({ meshDetail: detail, drawRangeM: 78, groundCover: 'off' });
  st.update(open, p.x, p.z);
  st.update(open, p.x, p.z);
  st.update(open, p.x, p.z);
  let tris = 0;
  st.group.traverse((n) => {
    if (!n.visible || !(n as THREE.Mesh).isMesh) return;
    const m = n as THREE.Mesh;
    if (!m.geometry) return;
    const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
    tris += (m.geometry.index ? m.geometry.index.count / 3 : (m.geometry.attributes.position?.count ?? 0) / 3) * inst;
  });
  st.dispose();
  return Math.round(tris);
};
const trisHigh = countStreetTris('high');
const trisBalanced = countStreetTris('balanced');
const trisLow = countStreetTris('low');
benchMats.dispose();

const rows: [string, number, number][] = [
  ['world init ms (cold)', initMs, 800],
  ['fresh chunk build ms', chunkMs, 40],
  ['modular interior build ms', modIntMs, 20],
  ['step() p95 ms (60 frames)', pct(stepTimes, 0.95), 4],
  ['interactablesNear() p95 ms', pct(interactTimes, 0.95), 2.5],
  ['blocked() p95 ms (500q)', pct(blockedTimes, 0.95), 0.15],
  ['floorAt() p95 ms (500q)', pct(floorTimes, 0.95), 0.15],
  ['houseAt() p95 ms (500q)', pct(houseTimes, 0.95), 0.05],
  ['orderFrom(250 objs) avg ms', order250Ms, 4],
  ['orderFrom(40 bldgs cold) ms', order40ColdMs, 120],
  ['orderFrom(40 bldgs + haze) ms', order40HazeMs, 120],
  ['orderParts(40 bldgs+haze warm)', order40HazeWarmMs, 15],
  ['paintOrder(40 bldgs+haze warm)', paintOrder40HazeWarmMs, 15],
];

console.log(`World Benchmark — Linden City (objs=${nearObjs.length}, bldgs=${bldgs.length})`);
let failed = false;
for (const [name, value, budget] of rows) {
  const ok = value <= budget;
  if (!ok) failed = true;
  console.log(`${ok ? 'ok  ' : 'OVER'} ${name.padEnd(32)} ${value.toFixed(3).padStart(9)} ms  (budget ${budget})`);
}
const trisOk = trisBalanced <= 360_000;
if (!trisOk) failed = true;
console.log(
  `${trisOk ? 'ok  ' : 'OVER'} StreetScene 3D tris (2 chunks)   high=${trisHigh.toLocaleString()}  balanced=${trisBalanced.toLocaleString()}  low=${trisLow.toLocaleString()}  (budget <= 360,000)`,
);
if (strict && failed) process.exit(1);
