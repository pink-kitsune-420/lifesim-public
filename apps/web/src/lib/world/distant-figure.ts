import * as THREE from 'three';

/** Shorter than this on the screen, in pixels, and the fine work can't be made out. */
const SMALL = 150;
/** Whoever is right on the line shouldn't flicker between the two. */
const SLACK = 1.15;
/** Metres. A face keeps more than a coat does. */
const CELL = { head: 0.016, shoes: 0.018, rest: 0.022 };
/** Inside a mouth, where nobody sees it from over there. */
const HIDDEN = /teeth|gums|tongue|(^|_)oral|throat|lash|tear|saliva|organ|lung|heart/i;

const isInk = (m: THREE.Mesh) => [m.material].flat().every((a) => a.side === THREE.BackSide);
const within = (o: THREE.Object3D, name: RegExp) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (name.test(p.name)) return true;
  return false;
};
/** What someone's shadow is made of: not the ink drawn round them, nor their teeth. */
export const castsShadow = (m: THREE.Mesh): boolean => !isInk(m) && !within(m, HIDDEN);

export interface Thinned {
  index: THREE.BufferAttribute;
  groups: { start: number; count: number; materialIndex?: number }[];
}

/**
 * The same surface with far fewer triangles, out of the points it already has: every point in a small cell gives way to one
 * of them. Points keep their bones, colour and place on the picture, so it still moves and is still painted.
 */
export function thin(g: THREE.BufferGeometry, cell: number, sideOf: (bone: number) => number = () => 0): Thinned | null {
  const { position: pos, normal, uv, color, skinIndex, skinWeight } = g.attributes as Record<string, THREE.BufferAttribute | undefined>;
  const from = g.index;
  if (!pos || !from) return null;
  const cells = new Map<number, number[]>();
  const stands = new Int32Array(pos.count).fill(-1);
  const near = (a: THREE.BufferAttribute | undefined, i: number, k: number, most: number) =>
    !a || Math.hypot(a.getX(i) - a.getX(k), a.getY(i) - a.getY(k), a.itemSize > 2 ? a.getZ(i) - a.getZ(k) : 0) < most;
  const same = (i: number, k: number) =>
    near(uv, i, k, 0.09) &&
    near(color, i, k, 0.12) &&
    (!normal || normal.getX(i) * normal.getX(k) + normal.getY(i) * normal.getY(k) + normal.getZ(i) * normal.getZ(k) > 0.1);
  const standIn = (i: number): number => {
    if (stands[i]! >= 0) return stands[i]!;
    let side = 0;
    if (skinIndex && skinWeight) {
      let most = -1;
      for (let c = 0; c < 4; c++) {
        const w = skinWeight.getComponent(i, c);
        if (w > most) [most, side] = [w, sideOf(skinIndex.getComponent(i, c))];
      }
    }
    // Two legs side by side are still two legs.
    const at = (v: number) => Math.floor(v / cell) + 1024;
    const key = ((at(pos.getX(i)) * 2048 + at(pos.getY(i))) * 2048 + at(pos.getZ(i))) * 4 + side;
    let here = cells.get(key);
    if (!here) cells.set(key, (here = []));
    let found = here.find((k) => same(i, k));
    if (found === undefined) here.push((found = i));
    return (stands[i] = found);
  };
  const out: number[] = [];
  const range = [g.drawRange.start, Math.min(from.count, g.drawRange.start + g.drawRange.count)] as const;
  const groups: Thinned['groups'] = [];
  for (const part of g.groups.length ? g.groups : [{ start: 0, count: from.count }]) {
    const start = out.length;
    const seen = new Set<number>();
    const end = Math.min(range[1], part.start + part.count);
    for (let t = Math.max(range[0], part.start); t + 2 < end; t += 3) {
      const [a, b, c] = [standIn(from.getX(t)), standIn(from.getX(t + 1)), standIn(from.getX(t + 2))];
      if (a === b || b === c || a === c) continue;
      const low = Math.min(a, b, c);
      const [next, last] = a === low ? [b, c] : b === low ? [c, a] : [a, b];
      const key = (low * pos.count + next) * pos.count + last;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a, b, c);
    }
    groups.push({ ...part, start, count: out.length - start });
  }
  if (!out.length) return null;
  const index = new THREE.BufferAttribute(pos.count > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1);
  return { index, groups: g.groups.length ? groups : [] };
}

interface Swap extends Thinned {
  was: { index: THREE.BufferAttribute; groups: THREE.BufferGeometry['groups']; start: number; count: number };
}

/** Someone's body as it is seen from far off, and back again when they come near. */
export class DistantFigure {
  private readonly thinned = new Map<THREE.BufferGeometry, Swap | null>();
  private hidden: THREE.Object3D[] = [];
  far = false;

  constructor(private readonly root: THREE.Object3D) {}

  /** How tall they are on the screen decides. True when that changed. */
  look(pixels: number): boolean {
    const far = pixels < (this.far ? SMALL * SLACK : SMALL);
    if (far === this.far) return false;
    this.far = far;
    if (far) this.recede();
    else this.approach();
    return true;
  }

  private recede(): void {
    const sides = new WeakMap<THREE.Skeleton, number[]>();
    const side = (name: string) => (/^l[A-Z]/.test(name) ? 1 : /^r[A-Z]/.test(name) ? 2 : 0);
    this.root.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (within(o, HIDDEN)) {
        o.layers.disable(0);
        this.hidden.push(o);
        return;
      }
      const g = o.geometry as THREE.BufferGeometry;
      if (!g.index || g.index.count < 600) return;
      let swap = this.thinned.get(g);
      // Dressed differently since the last time.
      if (swap === undefined || (swap && swap.was.index !== g.index && swap.index !== g.index)) {
        const bones = o instanceof THREE.SkinnedMesh ? o.skeleton : null;
        if (bones && !sides.has(bones))
          sides.set(
            bones,
            bones.bones.map((b) => side(b.name)),
          );
        const of = bones && sides.get(bones)!;
        const small = thin(
          g,
          within(o, /head|face|hair/i) ? CELL.head : within(o, /shoe|boot|sandal/i) ? CELL.shoes : CELL.rest,
          of ? (i) => of[i] ?? 0 : undefined,
        );
        swap = small && { ...small, was: { index: g.index, groups: g.groups, start: g.drawRange.start, count: g.drawRange.count } };
        this.thinned.set(g, swap);
      }
      if (!swap || swap.index === g.index) return;
      swap.was = { index: g.index, groups: g.groups, start: g.drawRange.start, count: g.drawRange.count };
      g.setIndex(swap.index);
      g.groups = swap.groups;
      g.setDrawRange(0, Infinity);
    });
  }

  private approach(): void {
    for (const o of this.hidden) o.layers.enable(0);
    this.hidden = [];
    for (const [g, swap] of this.thinned) {
      // Whatever was put on in the meantime stays on.
      if (!swap || g.index !== swap.index) continue;
      g.setIndex(swap.was.index);
      g.groups = swap.was.groups;
      g.setDrawRange(swap.was.start, swap.was.count);
    }
  }
}
