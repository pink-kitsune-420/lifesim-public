import { toeBend } from './toe-support';
import { BufferAttribute, BufferGeometry, Color, MathUtils, Vector3 } from 'three';
import type { EvaluatedUniversalHuman } from './universal-human-data';

// A shoe follows the fitted foot envelope. Offsetting the skin itself
// copies the toe clefts and turns the offset surface inside out there.
const { smoothstep, lerp } = MathUtils;

// Intersect the actual calf with the collar plane. An oriented edge
// contributes once, including at a vertex on the plane. This is done
// during fitting, never in the animation loop.
function upperFit(ev: EvaluatedUniversalHuman, side: number, ankle: Vector3, y: number) {
  const { bodyPos: p, asset } = ev;
  const tris = asset.allTris;
  let inner = Infinity,
    outer = -Infinity,
    back = Infinity,
    front = -Infinity;
  for (let j = 0; j < tris.length; j += 3) {
    const i = tris[j]! * 3;
    if (p[i]! * side <= 0) continue;
    const above = p[i + 1]! > y;
    if (p[tris[j + 1]! * 3 + 1]! > y === above && p[tris[j + 2]! * 3 + 1]! > y === above) continue;
    for (let r = 0; r < 3; r++) {
      const a = tris[j + r]! * 3,
        b = tris[j + ((r + 1) % 3)]! * 3;
      if (p[a + 1]! > y || p[b + 1]! <= y) continue;
      const t = (y - p[a + 1]!) / (p[b + 1]! - p[a + 1]!);
      const x = side * (lerp(p[a]!, p[b]!, t) - ankle.x);
      const z = lerp(p[a + 2]!, p[b + 2]!, t) - ankle.z;
      inner = Math.min(x, inner);
      outer = Math.max(x, outer);
      back = Math.min(z, back);
      front = Math.max(z, front);
    }
  }
  if (!Number.isFinite(inner)) return null;
  return { x: (inner + outer) * 0.5, z: (back + front) * 0.5, rx: (outer - inner) * 0.5, rz: (front - back) * 0.5 };
}
function footFit(ev: EvaluatedUniversalHuman, side: number, collectSurface: boolean) {
  const { bodyPos: p, asset, joints } = ev;
  const prefix = side > 0 ? 'l' : 'r';
  const foot = asset.meta.boneNames.indexOf(prefix + 'Foot');
  const toes = asset.meta.boneNames.indexOf(prefix + 'Toe');
  const shinBone = asset.meta.boneNames.indexOf(prefix + 'Shin');
  const ankle = new Vector3().fromArray(joints, foot * 3);
  const toe = new Vector3().fromArray(joints, toes * 3);
  const reach = toe.z - ankle.z;
  let rear = Infinity,
    front = -Infinity,
    inner = Infinity,
    outer = -Infinity;
  const surface: Vector3[] = [];
  const belongs = (bone: number) => bone === foot || bone === toes;
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1]!;
    if (y > ankle.y + 0.055 * ev.scaleY || side * p[i]! <= 0) continue;
    const j = (i / 3) * 4;

    let weight = 0;
    for (let k = 0; k < 4; k++) if (belongs(asset.bodySkinIdx[j + k]!)) weight += asset.bodySkinW[j + k]!;
    if (weight < 24) continue;
    const x = side * (p[i]! - ankle.x),
      z = p[i + 2]! - ankle.z;
    if (collectSurface) surface.push(new Vector3(x, y, z));
    rear = Math.min(rear, z);
    front = Math.max(front, z);
    if (z > 0.35 * reach) {
      inner = Math.min(inner, x);
      outer = Math.max(outer, x);
    }
  }
  const ease = 0.008 * ev.scaleXZ;
  return {
    foot,
    toes,
    shinBone,
    ankle,
    reach,
    rear: rear - ease * (collectSurface ? 1 : 1.84),
    front: front + ease * (collectSurface ? 1.65 : 2.02),
    width: (outer - inner) * 0.5 + ease * (collectSurface ? 1 : 1.26),
    center: (outer + inner) * 0.5,
    surface,
  };
}

/** A shared outsole with a fitted upper or open straps. All the panels
 * in a pair share one skinned buffer and the garment's existing material. */
export function buildFootwear(ev: EvaluatedUniversalHuman, style: string | undefined, shade: string): BufferGeometry {
  const boot = style === 'boots',
    sandal = style === 'sandals',
    loafer = style === 'loafers';
  const trainer = !boot && !sandal && !loafer;
  const samples = sandal ? 64 : 48;
  const leather = new Color(shade);
  const tread = leather.clone().lerp(new Color('#101420'), 0.6);
  const lining = leather.clone().multiplyScalar(0.52);
  const accent = leather.clone().lerp(new Color('#bac2d1'), trainer ? 0.13 : 0.055);
  const welt = trainer ? new Color('#e6e3d9') : leather.clone().lerp(new Color('#815536'), 0.42);
  const laces = trainer ? new Color('#a9afb6') : accent;
  const pos: number[] = [],
    tex: number[] = [],
    colors: number[] = [],
    bones: number[] = [],
    weights: number[] = [],
    faces: number[] = [];
  for (const side of [1, -1]) {
    const { foot, toes, shinBone, ankle, reach, rear, front, width, center, surface } = footFit(ev, side, sandal);
    const sy = ev.scaleY,
      unit = ev.scaleXZ;
    const collar = ankle.y + (boot ? 0.126 : loafer ? 0.027 : 0.046) * sy;
    const flat = sandal ? -0.012 : -0.006;
    const low = sandal ? 0.001 : (boot ? 0.022 : loafer ? 0.011 : 0.015) * sy;
    const point = new Vector3();
    function vertex(x: number, y: number, z: number, color: Color) {
      const i = pos.length / 3;
      pos.push(ankle.x + side * x, y, ankle.z + z);
      tex.push(0.5 + x / (2.4 * width), (z - rear) / (front - rear));
      colors.push(color.r, color.g, color.b);
      const toe = toeBend(z, reach);
      // Increase the blend distance in front of the ankle. A tight
      // vertical falloff buckles the tongue when the shin tilts forward.
      const forward = Math.max(z, 0);
      const atQuarter = ankle.y * 1.6 + 0.042 * sy + forward * 0.49;
      const atShaft = ankle.y + 0.15 * sy + forward * 0.35;
      const shin = sandal ? 0 : smoothstep(y, ankle.y * 0.49 + forward * 0.1, lerp(atQuarter, atShaft, boot ? 0.62 : 0.14));
      bones.push(foot, toes, shinBone, 0);
      weights.push((1 - toe) * (1 - shin), toe, (1 - toe) * shin, 0);
      return i;
    }
    function tri(a: number, b: number, c: number) {
      if (side === 1) faces.push(a, b, c);
      else faces.push(a, c, b);
    }
    function quad(a: number, b: number, c: number, d: number) {
      tri(a, b, c);
      tri(a, c, d);
    }
    // Sample a rounded toe and a narrower heel. Gently shift the front
    // toward the inside so the cap follows the longer toes.
    function outline(a: number) {
      const t = 0.5 - 0.5 * Math.cos(a);
      const mid = center * (0.55 + 0.45 * Math.sin(t * Math.PI)) - 0.18 * width * smoothstep(t, 0.72, 1);
      const extra = sandal ? 0 : 0.16 * (1 - smoothstep(t, 0.07, 0.35)) + 0.044 * smoothstep(t, 0.62, 0.78);
      const x = mid + width * Math.sin(a) * (0.8 + extra + 0.37 * t + 0.6 * (t - 0.45) ** 2);
      return point.set(x, t, lerp(rear, front, t));
    }
    const angle = (i: number) => (i * Math.PI * 2) / samples;
    const next = (i: number) => (i + 1) % samples;
    let previous = -1;
    function ring(emit: (a: number) => void) {
      const start = pos.length / 3;
      for (let i = 0; i < samples; i++) emit(angle(i));
      if (previous >= 0) for (let i = 0; i < samples; i++) quad(previous + i, start + i, start + next(i), previous + next(i));
      previous = start;
    }
    function cap(up: boolean, y: number) {
      const c = vertex(center, y, lerp(rear, front, 0.47), up ? leather : tread);
      for (let i = 0; i < samples; i++) {
        if (!up) tri(c, previous + i, previous + next(i));
        else tri(c, previous + next(i), previous + i);
      }
    }
    const rise = (t: number) =>
      sandal ? 0 : ((trainer ? 0.0048 : 0.0044) * smoothstep(t, 0.74, 1) + 0.002 * Math.exp(-(((t - 0.36) / 0.11) ** 2))) * sy;
    const sole = (inset: number, h: number, color: Color) => {
      ring((a) => {
        const { x, y: t, z } = outline(a);
        vertex(lerp(center, x, inset), h + rise(t) * inset, lerp(lerp(rear, front, 0.47), z, inset), color);
      });
    };
    sole(0.56, flat, tread);
    cap(false, flat);
    sole(0.925, flat, tread);
    sole(0.976, flat + 0.001, tread);
    sole(1, flat + 0.004, tread);
    sole(1, flat + 0.006, tread);
    sole(1, flat + 0.0075, welt);
    sole(1.004, low - 0.002, welt);
    sole(0.982, low, welt);
    if (sandal) {
      sole(0.945, low, leather);
      const rim = previous;
      sole(0.84, -0.001, leather);
      sole(0.55, -0.001, leather);
      cap(true, -0.001);
      // The strap edges land on the same rim samples, including their
      // toe weights. Interpolating new endpoints on a thin footbed can
      // send them through it during a toe roll.
      for (const mid of [0.69, 0.96]) {
        const across = 26;
        const first = Math.round((Math.acos(1 - (2 * (reach * mid - rear)) / (front - rear)) * samples) / (2 * Math.PI) - 1);
        for (let j = 0; j < 3; j++) {
          const l = rim + samples - (first + j),
            r = rim + first + j;
          const left = side * (pos[3 * l]! - ankle.x),
            right = side * (pos[3 * r]! - ankle.x);
          const z = pos[3 * r + 2]! - ankle.z;
          let upper = 0;
          for (const v of surface) {
            const gap = Math.abs(v.z - z);
            if (gap < reach * 0.135) upper = Math.max(upper, v.y - (gap * 1.12 * ankle.y) / reach);
          }
          const h = Math.max(upper + 0.009 * unit, ankle.y * (mid < 0.7 ? 0.76 : 0.65));
          for (let i = 0; i <= across; i++) {
            const theta = (i * Math.PI) / across;
            const x = lerp(left, right, 0.5 - 0.5 * Math.cos(theta));
            const y = low + h * Math.max(0, Math.sin(theta)) ** 0.48;
            const k = vertex(x, y, z, j === 0 || j === 2 ? accent : leather);
            if (i && j) quad(k - across - 2, k - 1, k, k - across - 1);
          }
        }
      }
      continue;
    }
    // Leave space for a fitted hem. A high boot opens around the calf
    // and still has enough room at the heel in dorsiflexion.
    const edge = upperFit(ev, side, ankle, collar) ?? { x: 0, z: 0, rx: width * 0.6, rz: reach * 0.31 };
    const snug = edge.rx + 0.015 * unit + 0.17 * Math.max(0, width - 0.059 * unit);
    const heelZ = edge.rz + 0.017 * unit;
    const back = Math.max(0, 0.251 * reach + 0.037 * unit - heelZ + edge.z);
    function upper(a: number, q: number, extra = 0, inset = 1) {
      const { x, y: t, z } = outline(a);
      const blend = smoothstep(q, 0, 1);
      const high = boot ? Math.max(0, q - 0.7) / 0.3 : 0;

      const cuffX = snug * Math.sin(a) + lerp(0.003 * unit, edge.x, boot ? high : 1);
      const cuffZ =
        -heelZ * Math.cos(a) +
        edge.z +
        0.006 * unit * smoothstep(-Math.cos(a), -0.2, 0.7) -
        back * smoothstep(Math.cos(a), -0.2, 0.85) -
        0.0065 * unit * high * smoothstep(Math.cos(a), 0.15, 0.75);
      const horizontal = lerp(lerp(center, x, 0.95), cuffX, blend);
      const vertical =
        lerp(low + 0.00065 + rise(t), collar, q) +
        Math.sin(q * Math.PI) * (0.012 - 0.025 * t) * sy +
        blend * (0.008 * Math.cos(2 * a) - 0.005 * Math.cos(a)) * sy;
      const forward = lerp(lerp(lerp(rear, front, 0.47), z, 0.954), cuffZ, smoothstep(q, boot ? 0 : 0.05, boot ? 0.76 : 1));
      return point.set(inset * horizontal, vertical + extra, inset * forward);
    }
    const baseRing = pos.length / 3,
      levels: number[] = [];
    const panel = (q: number, color: Color, inset = 1, dy = 0) => {
      levels.push(q);
      ring((a) => {
        const { x, y, z } = upper(a, q, dy, inset);
        const outer = Math.sin(a) > 0.7;
        const sidePanel = trainer && outer && q > 0.32 && q < 0.59;
        vertex(x, y, z, sidePanel ? accent : color);
      });
    };
    panel(0, lining);
    panel(0.034, leather);
    panel(0.12, leather);
    panel(0.24, leather);
    panel(0.34, leather);
    panel(0.44, leather);
    // Support the first crossing when the boot tongue bends.
    if (boot) panel(0.495, leather);
    panel(0.55, leather);
    panel(0.63, leather);
    panel(0.72, leather);
    panel(0.81, leather);
    panel(0.89, leather);
    panel(0.945, accent, 1.02);
    panel(0.99, accent, 1.025);
    panel(1, leather, 1.005);
    panel(1, lining, 0.966, -0.0008);
    panel(0.984, lining, 0.945, -0.002);
    panel(0.941, lining, 0.955, -0.004);
    if (!loafer) {
      // Evaluate the actual triangulated upper under a lace. Copy its
      // three bone weights as well as the point so the rows bend with the tongue.
      const p = new Vector3(),
        u = new Vector3(),
        v = new Vector3(),
        normal = new Vector3();
      function sew(step: number, q: number, depth: number, c: Color) {
        // Split each cell along the same diagonal used by ring().
        const section = levels.findIndex((row) => row > q) - 1;
        if (section < 0) throw new RangeError('Lace outside the shoe upper');
        const t = (q - levels[section]!) / (levels[section + 1]! - levels[section]!);
        const k = Math.floor(step),
          s = step - k;
        const i = baseRing + section * samples + k;
        const m = s > t ? i + 1 : i + samples;
        const end = i + samples + 1;
        p.fromArray(pos, i * 3);
        u.fromArray(pos, m * 3).sub(p);
        v.fromArray(pos, end * 3).sub(p);
        const b = Math.abs(s - t),
          a = Math.min(s, t);
        p.addScaledVector(u, b).addScaledVector(v, a);
        normal
          .set(side * Math.sin((step * Math.PI * 2) / samples) * 0.66, boot ? 0.69 * (1 - smoothstep(q, 0.43, 0.78)) : 0.97, boot ? 1 : 0.56)
          .normalize();
        p.addScaledVector(normal, depth * unit);
        const index = vertex((p.x - ankle.x) * side, p.y, p.z - ankle.z, c);
        for (let j = 0; j < 3; j++) weights[index * 4 + j] = (1 - b - a) * weights[4 * i + j]! + b * weights[4 * m + j]! + a * weights[4 * end + j]!;
        return index;
      }
      lacePattern(boot, leather, laces, samples * 0.5, sew, tri, quad);
      continue;
    }
    // One broad raised strap across the loafer instep.
    const n = 14;
    for (let j = 0; j <= 3; j++)
      for (let i = 0; i <= n; i++) {
        const a = Math.PI + ((i * 2) / n - 1) * 0.97;
        const q = 0.6 + 0.072 * (j / 1.5 - 1);
        const h = j === 0 || j === 3 ? 0.0007 : 0.002;
        const { x, y, z } = upper(a, q, h, 1 + h / 0.115);
        const k = vertex(x, y, z + 0.0013, accent);
        if (i && j) quad(k - n - 2, k - 1, k, k - n - 1);
      }
  }
  const g = new BufferGeometry();
  g.setIndex(faces);
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3));
  g.setAttribute('color', new BufferAttribute(Float32Array.from(colors), 3));
  g.setAttribute('uv', new BufferAttribute(Float32Array.from(tex), 2));
  g.setAttribute('skinIndex', new BufferAttribute(Uint8Array.from(bones), 4));
  g.setAttribute('skinWeight', new BufferAttribute(Float32Array.from(weights), 4));
  g.computeVertexNormals();
  return g;
}

// Emit detail directly into the existing footwear buffers. Columns follow
// the angular samples and rows are fractions of the way up the upper.
function lacePattern(
  boot: boolean,
  leather: Color,
  laces: Color,
  middle: number,
  sew: (step: number, q: number, depth: number, c: Color) => number,
  tri: (a: number, b: number, c: number) => void,
  quad: (a: number, b: number, c: number, d: number) => void,
) {
  const rows = boot ? [0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.86] : [0.46, 0.55, 0.64, 0.73, 0.82];
  // Columns crowd toward each strand's narrowed ends, so the cells there stay close to square when
  // the instep folds in a deep squat; the strand's shape is unchanged.
  const n = 24;
  const accentLace = boot ? leather.clone().lerp(new Color('#997e65'), 0.33) : laces;
  const eye = leather.clone().lerp(new Color('#b4bed4'), 0.16);
  const hardware = boot ? new Color('#9a8675') : new Color('#aab7c5');
  const seat = leather.clone().multiplyScalar(0.35);
  const spokes = 8;
  // Shallow concentric rings share the same support as the lace ends.
  for (const row of rows)
    for (const direction of [-1, 1]) {
      const center = middle + 4 * direction;
      const axis = boot ? 0.02 : 0.028;
      const start = sew(center, row, 0.0014, seat);
      for (let ring = 0; ring < 3; ring++) {
        const radius = ring === 0 ? 0.55 : ring === 1 ? 0.78 : 1;
        const c = ring === 0 ? seat : ring === 1 ? hardware : eye;
        const height = ring === 0 ? 0.00143 : ring === 1 ? 0.00171 : 0.00139;
        const first = start + 1 + ring * spokes;
        for (let k = 0; k < spokes; k++) {
          const a = (k * 2 * Math.PI) / spokes;
          sew(center + radius * 0.56 * Math.sin(a), row + axis * radius * Math.cos(a), height, c);
          const cur = first + k,
            next = first + ((k + 1) % spokes);
          if (ring === 0) tri(start, cur, next);
          else quad(cur - spokes, cur, next, next - spokes);
        }
      }
    }
  // The outer strand lifts only at the crossing. Narrow each end
  // before it reaches the eyelet so adjacent strands stay separate.
  for (let row = 1; row < rows.length; row++)
    for (const direction of [-1, 1]) {
      const start = rows[row - 1]! + 0.015,
        end = rows[row]! - 0.015;
      const mid = (start + end) * 0.5;
      for (let j = 0; j <= 3; j++)
        for (let i = 0; i <= n; i++) {
          const u = (2 * i) / n - 1;
          const x = 0.5 * (u + Math.sin(u * Math.PI * 0.5));
          const tip = smoothstep(Math.abs(x), 0.77, 1);
          const step = middle + 4 * x;
          const q = mid + direction * x * ((end - start) * 0.5 + tip * 0.0075) + (j / 1.5 - 1) * (boot ? 0.0105 : 0.012) * (1 - 0.55 * tip);
          const over = direction === 1 ? 0.0024 * (1 - smoothstep(Math.abs(x), 0.42, 0.87)) : 0;
          const h = (j === 0 || j === 3 ? 0.0017 : 0.0022) + over + tip * 0.00066;
          const k = sew(step, q, h, i === 0 || i === n ? eye : accentLace);
          if (i && j) quad(k - n - 2, k - 1, k, k - n - 1);
        }
    }
}
