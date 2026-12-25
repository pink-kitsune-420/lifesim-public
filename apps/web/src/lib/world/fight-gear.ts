import * as THREE from 'three';
import type { JointWorldMap } from '../rig3d/rig3d-types';
import type { Blob } from './fight-fx';
import {
  AXE_HAFT,
  fist,
  outOf,
  SHIELD_COLORS,
  SHIELD_R,
  STAFF_BEHIND,
  STAFF_COLOR,
  swordColors,
  type FightBody,
  type Stance,
  type V3,
} from './fight-body';
import { launcherRods, shootsWith, type Rod } from './fight-shoot';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import type { PropPart } from './prop-parts';

/** Standing on its pommel, the hand at the origin. */
function swordParts({ weapon, hold }: Stance): PropPart[] {
  if (weapon.look === 'none' || shootsWith(hold)) return [];
  if (hold === 'staff') return [{ s: 'cyl', x: 0, y: -STAFF_BEHIND, z: 0, w: 0.034, h: STAFF_BEHIND + weapon.reach, d: 0.034, c: STAFF_COLOR }];
  const c = swordColors(weapon.look);
  const r = weapon.reach;
  const box = (y: number, w: number, h: number, d: number, col: string): PropPart => ({ s: 'box', x: 0, y, z: 0, w, h, d, c: col });
  // The edge leads the swing.
  if (weapon.head === 'axe')
    return [
      { s: 'cyl', x: 0, y: -0.24, z: 0, w: 0.034, h: 0.24 + r, d: 0.034, c: AXE_HAFT },
      box(r - 0.12, 0.05, 0.09, 0.05, c.blade),
      { ...box(r - 0.125, 0.1, 0.1, 0.03, c.blade), x: 0.06 },
      { ...box(r - 0.15, 0.05, 0.15, 0.016, c.blade), x: 0.12 },
    ];
  // Room for both hands.
  const back = hold === 'two' ? 0.14 : 0;
  const wide = weapon.look === 'wood' ? 0.05 : 0.046;
  return [
    box(-0.07 - back, 0.03, 0.14 + back, 0.03, c.grip),
    { s: 'ball', x: 0, y: -0.12 - back, z: 0, w: 0.055, h: 0.055, d: 0.055, c: c.pommel },
    box(0.07, 0.2, 0.028, 0.035, c.guard),
    box(0.095, wide, weapon.reach - 0.2, 0.018, c.blade),
    box(weapon.reach - 0.105, wide * 0.6, 0.08, 0.016, c.blade),
  ];
}
/** Lying on its back, the hand under the boss. */
const SHIELD_PARTS: PropPart[] = [
  // Boards all round, so its back is there as well.
  { s: 'ball', x: 0, y: 0.015, z: 0, w: SHIELD_R * 1.98, h: 0.05, d: SHIELD_R * 1.98, c: SHIELD_COLORS.rim },
  { s: 'cyl', x: 0, y: 0.03, z: 0, w: SHIELD_R * 2, h: 0.022, d: SHIELD_R * 2, c: SHIELD_COLORS.rim },
  { s: 'cyl', x: 0, y: 0.05, z: 0, w: SHIELD_R * 1.86, h: 0.012, d: SHIELD_R * 1.86, c: SHIELD_COLORS.face, taper: 0.97 },
  { s: 'box', x: 0, y: 0.06, z: 0, w: 0.07, h: 0.008, d: SHIELD_R * 1.8, c: SHIELD_COLORS.band },
  { s: 'ball', x: 0, y: 0.025, z: 0, w: 0.15, h: 0.12, d: 0.15, c: SHIELD_COLORS.boss },
];

export interface Armed {
  id: string;
  at: { x: number; y: number; z: number; yawRad: number };
  stance: Stance;
  body: FightBody;
  joints: JointWorldMap;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Where the left wrist belongs on something held in both hands, in world metres: a hilt, a staff or under a barrel. The
 * arms are posed by angles, and on a real body those end a little off. Null when it holds nothing with the right one.
 */
export function secondHand({ stance, body, joints, at }: Omit<Armed, 'id'>): V3 | null {
  const { rWrist, lWrist } = joints;
  const { phase, hold, k } = stance;
  if (!rWrist || !lWrist || phase === 'down' || phase === 'fall' || phase === 'reel' || phase === 'cast') return null;
  const from = (v: V3, by: number): V3 => {
    const p = outOf(v, { x: 0, y: 0, z: 0, yawRad: at.yawRad });
    return { x: rWrist.x + p.x * by, y: rWrist.y + p.y * by, z: rWrist.z + p.z * by };
  };
  if (hold === 'two') return from(body.blade, -0.15);
  if (hold === 'staff') return from(body.blade, 0.42);
  if (hold !== 'rifle' || !body.shooter) return null;
  // Reloading, it leaves the barrel and comes back to it.
  const busy = phase === 'load' && !stance.weapon.shoots?.heats;
  const on = busy ? Math.max(0, 1 - k / 0.12, (k - 0.85) / 0.15) : 1;
  if (!on) return null;
  const to = from({ x: body.strap.x - body.grip.x, y: body.strap.y - body.grip.y, z: body.strap.z - body.grip.z }, 1);
  return { x: lWrist.x + (to.x - lWrist.x) * on, y: lWrist.y + (to.y - lWrist.y) * on, z: lWrist.z + (to.z - lWrist.z) * on };
}

/** The bow in somebody's hands, in world metres. */
function held({ stance, body, joints, at }: Armed): Rod[] {
  const turned = (p: V3) => outOf(p, { x: 0, y: 0, z: 0, yawRad: at.yawRad });
  const left = fist(joints.lElbow!, joints.lWrist!);
  const right = fist(joints.rElbow!, joints.rWrist!);
  const { shooter } = body;
  // Knocked about, or hitting out with it: it goes where the left hand does.
  const how = shooter ?? { dir: { x: 0.5, y: 0.1, z: 0.85 }, up: { x: -0.4, y: 0.9, z: 0.1 }, held: false, arrow: false, cocked: !!stance.loaded };
  return launcherRods({ ...how, dir: turned(how.dir), up: turned(how.up), left, right }, stance.weapon, stance.hold, stance.heat);
}

/** Rods that change place and length all the time: a bow's limbs and string, and arrows on their way. */
export class Rods3D {
  private readonly pool = new Map<string, { used: number; all: THREE.Group[] }>();
  private readonly dir = new THREE.Vector3();
  constructor(
    private readonly group: THREE.Group,
    private readonly mats: WorldMaterials,
  ) {}
  show(rods: readonly Rod[]): void {
    for (const p of this.pool.values()) p.used = 0;
    for (const { a, b, r, c, glow } of rods) {
      const key = glow ? `${c}*` : c;
      let p = this.pool.get(key);
      if (!p) this.pool.set(key, (p = { used: 0, all: [] }));
      const m = (p.all[p.used] ??= this.make(c, glow));
      p.used++;
      this.dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const long = this.dir.length() || 0.001;
      m.visible = true;
      m.position.set(a.x, a.y, a.z);
      m.scale.set(r * 2, long, r * 2);
      m.quaternion.setFromUnitVectors(UP, this.dir.divideScalar(long));
    }
    for (const p of this.pool.values()) for (const m of p.all.slice(p.used)) m.visible = false;
  }
  private make(c: string, glow?: boolean): THREE.Group {
    const m = buildPartsMesh(
      [{ parts: [{ s: 'cyl', x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, c, ...(glow ? { glow } : {}) }], x: 0, y: 0, z: 0 }],
      this.mats,
      { ink: false },
    );
    m.traverse((n) => (n.userData.skipFlat2D = true));
    this.group.add(m);
    return m;
  }
  dispose(): void {
    for (const { all } of this.pool.values())
      for (const m of all) {
        disposeParts(m);
        this.group.remove(m);
      }
    this.pool.clear();
  }
}

/** Axes and saws, in 3D. */
export class HandTools3D {
  readonly group = new THREE.Group();
  private rods: Rods3D | null = null;
  private mats: WorldMaterials | null = null;
  constructor() {
    this.group.name = 'hand_tools';
  }
  update(rods: readonly Rod[], mats: WorldMaterials): void {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    if (rods.length || this.rods) (this.rods ??= new Rods3D(this.group, mats)).show(rods);
  }
  clear(): void {
    this.rods?.dispose();
    this.rods = null;
  }
}

/** Swords and shields in people's hands, in 3D. */
export class FightGear3D {
  readonly group = new THREE.Group();
  private readonly held = new Map<string, { key: string; sword: THREE.Group; shield: THREE.Group; rods: Rods3D | null }>();
  private mats: WorldMaterials | null = null;
  private readonly dir = new THREE.Vector3();

  constructor() {
    this.group.name = 'fight_gear';
  }

  update(armed: readonly Armed[], mats: WorldMaterials): void {
    if (mats !== this.mats) this.clear();
    this.mats = mats;
    for (const id of [...this.held.keys()]) if (!armed.some((a) => a.id === id)) this.drop(id);
    for (const a of armed) {
      const { rElbow, rWrist, lElbow, lWrist } = a.joints;
      if (!rElbow || !rWrist || !lElbow || !lWrist) continue;
      const key = `${a.stance.weapon.look}|${a.stance.weapon.head}|${a.stance.weapon.reach}|${a.stance.hold}`;
      let g = this.held.get(a.id);
      if (g && g.key !== key) {
        this.drop(a.id);
        g = undefined;
      }
      if (!g) {
        const shoots = shootsWith(a.stance.hold);
        g = {
          key,
          sword: this.make(swordParts(a.stance)),
          shield: this.make(SHIELD_PARTS),
          rods: shoots ? new Rods3D(this.group, this.mats!) : null,
        };
        this.held.set(a.id, g);
      }
      this.put(g.sword, fist(rElbow, rWrist), a.body.blade, a.at.yawRad);
      this.put(g.shield, fist(lElbow, lWrist, 0.05), a.body.face, a.at.yawRad);
      g.shield.visible = a.stance.shield;
      g.sword.visible = a.stance.phase !== 'down' && a.stance.phase !== 'fall';
      g.rods?.show(g.sword.visible ? held(a) : []);
    }
  }

  private make(parts: PropPart[]): THREE.Group {
    const mesh = buildPartsMesh([{ parts, x: 0, y: 0, z: 0 }], this.mats!);
    mesh.traverse((n) => (n.userData.skipFlat2D = true));
    this.group.add(mesh);
    return mesh;
  }

  private put(g: THREE.Group, at: V3, along: V3, yawRad: number): void {
    g.position.set(at.x, at.y, at.z);
    const d = outOf(along, { x: 0, y: 0, z: 0, yawRad });
    g.quaternion.setFromUnitVectors(UP, this.dir.set(d.x, d.y, d.z).normalize());
  }

  private drop(id: string): void {
    const g = this.held.get(id);
    if (!g) return;
    for (const n of [g.sword, g.shield]) {
      disposeParts(n);
      this.group.remove(n);
    }
    g.rods?.dispose();
    this.held.delete(id);
  }

  clear(): void {
    for (const id of [...this.held.keys()]) this.drop(id);
  }
}

const MOST = 160;
/** The same sparks, spells and stains, in 3D: soft round sprites, and flat spots for what lies on the ground. */
export class FightFx3D {
  readonly group = new THREE.Group();
  private readonly spot: THREE.Texture;
  private readonly pool: THREE.Sprite[] = [];
  private readonly flats: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private rods: Rods3D | null = null;
  private mats: WorldMaterials | null = null;
  private readonly disc = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);

  constructor() {
    this.group.name = 'fight_fx';
    const n = 32;
    const px = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const d = Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5;
      px.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - d) ** 1.4)], i * 4);
    }
    this.spot = new THREE.DataTexture(px, n, n);
    this.spot.needsUpdate = true;
  }

  /** `groundAt`: the height of the ground there, which their own heights are above. */
  update(blobs: readonly Blob[], groundAt: (x: number, z: number) => number): void {
    let [s, f] = [0, 0];
    for (const b of blobs.slice(-MOST)) {
      const y = groundAt(b.x, b.z) + b.y;
      if (b.flat) {
        const m = (this.flats[f++] ??= this.flat());
        m.visible = true;
        m.position.set(b.x, y, b.z);
        m.scale.setScalar(b.r);
        m.material.color.set(b.c);
        m.material.opacity = b.a;
        continue;
      }
      const m = (this.pool[s++] ??= this.sprite());
      m.visible = true;
      m.position.set(b.x, y, b.z);
      m.scale.setScalar(b.r * (b.glow ? 5 : 2.6));
      m.material.color.set(b.c);
      m.material.opacity = Math.max(0, Math.min(1, b.a));
      const blending = b.glow ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (m.material.blending !== blending) {
        m.material.blending = blending;
        m.material.needsUpdate = true;
      }
    }
    for (const m of this.pool.slice(s)) m.visible = false;
    for (const m of this.flats.slice(f)) m.visible = false;
  }

  /** Arrows, on their way or standing where they landed. */
  arrows(rods: readonly Rod[], groundAt: (x: number, z: number) => number, mats: WorldMaterials): void {
    if (mats !== this.mats) {
      this.rods?.dispose();
      this.rods = null;
    }
    this.mats = mats;
    if (!rods.length && !this.rods) return;
    const up = (p: V3): V3 => ({ ...p, y: p.y + groundAt(p.x, p.z) });
    (this.rods ??= new Rods3D(this.group, mats)).show(rods.map((r) => ({ ...r, a: up(r.a), b: up(r.b), r: r.r * 1.6 })));
  }

  private sprite(): THREE.Sprite {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.spot, transparent: true, depthWrite: false }));
    m.userData.skipFlat2D = true;
    this.group.add(m);
    return m;
  }
  private flat() {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(this.disc, mat);
    m.userData.skipFlat2D = true;
    this.group.add(m);
    return m;
  }

  dispose(): void {
    for (const m of [...this.pool, ...this.flats]) m.material.dispose();
    this.rods?.dispose();
    this.rods = null;
    this.disc.dispose();
    this.spot.dispose();
    this.group.clear();
    this.pool.length = this.flats.length = 0;
  }
}
