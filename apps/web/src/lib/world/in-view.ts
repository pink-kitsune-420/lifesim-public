import * as THREE from 'three';

// A stretch of street is one mesh, to be drawn in one go, and most of it lies outside the picture. It is written block by
// block, neighbours after each other, so that whoever draws it can leave out what comes before the first block in view and
// after the last.

/** How large a block is, in metres. */
const BLOCK_M = 12;

/** Where a spot comes in the order blocks are written in: near to each other on the ground is near to each other here. */
export function blockOf(x: number, z: number): number {
  let [a, b] = [Math.floor(x / BLOCK_M) & 0xff, Math.floor(z / BLOCK_M) & 0xff];
  let at = 0;
  for (let bit = 0; bit < 8; bit++) {
    at |= ((a & 1) << (2 * bit)) | ((b & 1) << (2 * bit + 1));
    a >>= 1;
    b >>= 1;
  }
  return at;
}

/** Where one block ends in the numbers of a mesh, and the room it takes. */
export interface Stretch {
  end: number;
  box: THREE.Box3;
}

/** The first corner to draw and how many, for whatever `sees` lets through. */
export function rangeInView(stretches: readonly Stretch[], sees: (box: THREE.Box3) => boolean): { start: number; count: number } {
  let from = 0;
  let to = stretches.length - 1;
  while (from <= to && !sees(stretches[from]!.box)) from++;
  if (from > to) return { start: 0, count: 0 };
  while (!sees(stretches[to]!.box)) to--;
  const start = from ? stretches[from - 1]!.end : 0;
  return { start, count: stretches[to]!.end - start };
}

const frustum = new THREE.Frustum();
const eye = new THREE.Matrix4();
const local = new THREE.Matrix4();
const sees = (box: THREE.Box3) => frustum.intersectsBox(box);

/** Notes where the blocks of a mesh end while it is written. */
export class Stretches {
  private readonly list: Stretch[] = [];
  private block: number | null = null;
  private done = 0;

  /** Everything up to `pos.length` that isn't noted yet belongs to `block`. */
  note(block: number, pos: readonly number[]): void {
    const end = pos.length / 3;
    if (end === this.done) return;
    let last = this.list[this.list.length - 1];
    if (!last || this.block !== block) this.list.push((last = { end, box: new THREE.Box3() }));
    this.block = block;
    const { min, max } = last.box;
    for (let i = this.done * 3; i < pos.length; i += 3) {
      const [x, y, z] = [pos[i]!, pos[i + 1]!, pos[i + 2]!];
      if (x < min.x) min.x = x;
      if (y < min.y) min.y = y;
      if (z < min.z) min.z = z;
      if (x > max.x) max.x = x;
      if (y > max.y) max.y = y;
      if (z > max.z) max.z = z;
    }
    last.end = this.done = end;
  }

  /** Has `mesh` draw only what can be seen, in the picture and from the sun for its shadows. */
  watch(mesh: THREE.Mesh | THREE.LineSegments): void {
    const { list } = this;
    if (list.length < 2) return;
    const aim = (camera: THREE.Camera) => {
      local.multiplyMatrices(eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), mesh.matrixWorld);
      frustum.setFromProjectionMatrix(local);
      const { start, count } = rangeInView(list, sees);
      mesh.geometry.setDrawRange(start, count);
    };
    mesh.onBeforeRender = (_r, _s, camera) => aim(camera);
    mesh.onBeforeShadow = (_r, _o, _c, shadowCamera) => aim(shadowCamera);
  }
}
