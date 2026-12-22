import * as THREE from 'three';
import { projectile, traceFilm, type FilmFragment } from './surface-burst';

export interface BubbleTarget {
  /** Recheck authorization even while a mark is attached. */
  allowed(): boolean;
  surface(): THREE.Mesh | undefined;
  center(): THREE.Vector3 | undefined;
}

// Integral of a raised-cosine flow pulse. Starting and ending at zero
// flow gives a rounded start, a pause at full volume and a smooth return.
export function bubbleBreath(seconds: number, large: boolean, drawBack: boolean) {
  const fill = large ? 3.45 : 1.75;
  const drain = large ? 1.86 : 1.24;
  const hold = 0.16 + fill;
  const release = hold + (drawBack ? 0.42 : 0.21);
  const finish = release + (drawBack ? drain : 0);
  const cycle = finish + (drawBack ? 0.84 : 2.88);
  const pulling = drawBack && seconds >= release;
  const duration = pulling ? drain : fill;
  const t = THREE.MathUtils.clamp((seconds - (pulling ? release : 0.16)) / duration, 0, 1);
  const fraction = t - Math.sin(2 * Math.PI * t) / (2 * Math.PI);
  const volume = THREE.MathUtils.clamp(pulling ? 1 - fraction : fraction, 0, 1);
  const flow = ((1 - Math.cos(2 * Math.PI * t)) * (pulling ? -1 : 1)) / duration;
  const phase =
    seconds < 0.16 ? 'ready' : seconds < hold ? 'inflating' : seconds < release ? 'holding' : seconds < finish ? 'drawing back' : 'recovery';
  return { volume, flow, cycle, phase, finish, release, pulling };
}

const smooth = THREE.MathUtils.smoothstep;
const up = new THREE.Vector3(0, 0, 1);

// A hit stores a triangle, never a fixed world point. Re-sample all three
// vertices so that a stuck patch follows expressions, joints and clothing.
function readFace(drop: NonNullable<FilmFragment['impact']>, tri: THREE.Triangle) {
  const { surface, face, geometry, index } = drop;
  if (!surface.visible || geometry !== surface.geometry || index !== geometry.index) return false;
  const count = geometry.getAttribute('position')?.count ?? 0;
  if (face.some((i) => i >= count)) return false;
  surface.getVertexPosition(face[0], tri.a).applyMatrix4(surface.matrixWorld);
  surface.getVertexPosition(face[1], tri.b).applyMatrix4(surface.matrixWorld);
  surface.getVertexPosition(face[2], tri.c).applyMatrix4(surface.matrixWorld);
  return tri.getArea() > 1e-12;
}

/** A reusable mouth-mounted elastic film. Distances in metres, time in seconds. */
export function createBubbleFilm(opts: {
  root: THREE.Group;
  head: THREE.Bone;
  face: THREE.Mesh;
  chest: () => THREE.Mesh | undefined;
  lip: () => THREE.Vector3;
  radius: number;
  color: string;
  drawBack?: boolean;
  preparation?: number;
  large?: boolean;
  style?: 'authored' | 'natural' | 'exaggerated';
}) {
  const bold = opts.style === 'exaggerated';
  const natural = opts.style === 'natural';
  const maximum = opts.radius * (bold ? 1.17 : natural ? 0.9 : 1);
  opts.root.userData.bubbleRadius = maximum;
  const breath = (time: number) => bubbleBreath(time, !!opts.large, !!opts.drawBack);
  const preparation = opts.preparation ?? 0;
  const period = breath(0).cycle;
  const layer = new THREE.Group();
  layer.name = 'bubble_film';
  opts.root.add(layer);
  const material = new THREE.MeshPhysicalMaterial({
    color: opts.color,
    transparent: true,
    opacity: 0.84,
    roughness: 0.24,
    clearcoat: 0.86,
    clearcoatRoughness: 0.14,
    depthWrite: false,
  });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28).rotateX(Math.PI / 2), material);
  shell.name = 'bubble_membrane';
  shell.renderOrder = 5;
  layer.add(shell);
  const glints = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 14, 10),
    new THREE.MeshBasicMaterial({ color: '#fff5ff', transparent: true, opacity: 0.73, depthWrite: false }),
    3,
  );
  glints.userData.isNonStructural = true;
  glints.renderOrder = 6;
  glints.frustumCulled = false;
  shell.add(glints);
  const tmp = new THREE.Object3D();
  for (const [i, x, y, w, h] of [
    [0, -0.38, 0.54, 0.21, 0.067],
    [1, -0.64, 0.27, 0.054, 0.075],
    [2, 0.6, -0.36, 0.06, 0.029],
  ] as const) {
    tmp.position.set(x, y, Math.sqrt(1 - x * x - y * y)).multiplyScalar(1.004);
    tmp.quaternion.setFromUnitVectors(up, tmp.position.clone().normalize());
    tmp.rotateZ(0.56);
    tmp.scale.set(w, h, 0.024);
    tmp.updateMatrix();
    glints.setMatrixAt(i, tmp.matrix);
  }
  const capacity = 36;
  // Continuous splash edge with short fingers and a gravity-biased tail.
  // The back stays rounded to nest across the tangent of a curved cheek.
  const patch = new THREE.SphereGeometry(1, 36, 12).rotateX(Math.PI / 2);
  const p = patch.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    const a = Math.atan2(y, x);
    const reach = 0.84 + 0.13 * Math.sin(3 * a) + 0.1 * Math.cos(5 * a + 0.5) + (0.24 + 0.14 * Math.sin(4 * a)) * Math.max(0, Math.sin(7 * a)) ** 3;
    const tail = Math.max(0, -y) ** 8;
    p.setXYZ(i, x * reach, y * reach - tail * 0.41, p.getZ(i));
  }
  patch.computeVertexNormals();
  const stains = new THREE.InstancedMesh(patch, new THREE.MeshPhysicalMaterial({ color: opts.color, roughness: 0.28, clearcoat: 0.92 }), capacity);
  stains.name = 'bubble_splatter';
  stains.frustumCulled = false;
  stains.count = 0;
  layer.add(stains);
  const threads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.6, 1, 1, 7), stains.material, capacity);
  threads.name = 'bubble_threads';
  threads.count = 0;
  threads.frustumCulled = false;
  layer.add(threads);
  const threadAxis = new THREE.Vector3(0, 1, 0);
  const end = new THREE.Vector3(),
    along = new THREE.Vector3();
  const drops: FilmFragment[] = [];
  const inv = new THREE.Matrix4(),
    rotation = new THREE.Matrix4();
  const tri = new THREE.Triangle();
  const normal = new THREE.Vector3(),
    point = new THREE.Vector3();
  const origin = new THREE.Vector3(),
    axis = new THREE.Vector3();
  let clock = 0,
    burst = -1,
    early = false,
    disposed = false;
  let peer: BubbleTarget | undefined;
  const stats = layer.userData;
  const reset = () => {
    burst = -1;
    clock = -preparation;
    early = false;
    drops.length = stains.count = threads.count = 0;
    shell.visible = false;
    Object.assign(stats, {
      phase: preparation ? 'chewing' : 'ready',
      seconds: 0,
      radiusMm: 0,
      stuck: 0,
      transferred: 0,
      contact: false,
      volumeMl: 0,
      flowMlPerSec: 0,
      launched: 0,
      threads: 0,
      style: opts.style ?? 'authored',
    });
  };
  reset();

  // Fragments start at different points on the collapsing membrane. A
  // deterministic recoil fan makes comparisons at different frame rates possible.
  function rupture(radius: number, partner?: THREE.Mesh) {
    const right = new THREE.Vector3(1, 0, 0).transformDirection(opts.head.matrixWorld);
    const vertical = new THREE.Vector3().crossVectors(axis, right);
    const count = bold ? 36 : natural ? 20 : 28;
    let seed = 913;
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + rand() * 0.54;
      const f = partner && i % 2 === 0 ? 1 : -1;
      const lower = f < 0 && i % 3 === 1;
      const speed = (0.48 + rand() * 0.95) * (bold ? 1.26 : 1);
      const x = Math.cos(a),
        y = Math.sin(a);
      const start = origin
        .clone()
        .addScaledVector(right, radius * 0.61 * x)
        .addScaledVector(vertical, radius * 0.6 * y)
        .addScaledVector(axis, radius * (lower ? 0 : f * 0.46));
      const velocity = axis
        .clone()
        .multiplyScalar(f * speed * (lower ? 0.3 : 1))
        .addScaledVector(right, x * speed * (0.21 + rand() * 0.42))
        .addScaledVector(vertical, lower ? -speed : speed * (y * 0.41 - 0.07));
      drops.push({ start, velocity, radius: (0.003 + rand() * 0.0045) * (bold ? 1.28 : natural ? 0.81 : 1) });
    }
    traceFilm(drops, [
      { mesh: opts.face, partner: false },
      { mesh: opts.chest(), partner: false },
      { mesh: partner, partner: true },
    ]);
  }
  // Latitude rings run from the outward pole toward the lip. The tear
  // propagates across them before the remaining film recoils.
  const faces = shell.geometry.index!.count;
  const rest = shell.geometry.getAttribute('position').clone();
  const skin = shell.geometry.getAttribute('position');
  function reshape(draw: number, fill: number, size: number) {
    const squash = (1 - fill) * 0.21 + draw * (bold ? 0.24 : 0.12);
    const wave = (bold ? 0.085 : 0.019) * Math.sin(15 * clock) * Math.sin(fill * Math.PI);
    const stretch = 1 + wave - squash;
    const width = 1 / Math.sqrt(stretch);
    // The rear pole remains at the mouth. Sag and folds increase away
    // from the lip attachment and intensify as pressure falls.
    for (let i = 0; i < rest.count; i++) {
      const x = rest.getX(i),
        y = rest.getY(i),
        z = rest.getZ(i);
      const rim = (1 - z) * 0.5;
      const fold = draw * (bold ? 0.14 : 0.07) * (0.4 + rim) * (Math.sin(3.6 * x + 2.3 * y + z) + 0.38 * Math.sin(9 * y - 2 * x)) * (1 - z * z);
      const k = (1 + fold) * (1 - rim ** 6 * 0.26);
      const crease = draw * (0.22 + 0.28 * (1 - fill));
      skin.setXYZ(i, x * k * (1 + 0.12 * draw), y * k * (1 - crease) - (1 + z) * 0.043 * fill, z - crease * (1 - z * z) * Math.exp(-18 * y * y));
    }
    skin.needsUpdate = true;
    shell.geometry.computeVertexNormals();
    shell.scale.set(size * width, size * width, size * stretch);
    return stretch;
  }
  function update(dt: number) {
    if (disposed) return;
    if (peer && !peer.allowed()) {
      peer = undefined;
      reset();
    }
    clock += dt > 0 && Number.isFinite(dt) ? dt : 0;
    if (clock + 1e-9 >= period) {
      const next = Math.max(0, clock - period) % (period + preparation);
      reset();
      clock += next;
    }
    if (clock < -1e-9) {
      stats.seconds = clock + preparation;
      return;
    }
    const lip = point.copy(opts.lip()).applyMatrix4(opts.head.matrixWorld);
    inv.copy(opts.root.matrixWorld).invert();
    axis.set(0, 0, 1).transformDirection(opts.head.matrixWorld);
    const cycle = breath(clock);
    const progress = Math.cbrt(cycle.volume);
    const radius = maximum * progress;
    const draw = cycle.pulling ? Math.sin((1 - progress) * Math.PI) : 0;
    const wad = cycle.pulling ? smooth(1 - progress, 0.68, 0.98) : 0;
    const size = Math.max(radius, 0.0045 * wad);
    const stretch = burst < 0 && size > 0.0005 ? reshape(draw, progress, size) : 1;
    origin.copy(lip).addScaledVector(axis, size * stretch * 0.96 - 0.018 * wad);
    if (wad) shell.scale.y *= 1 - 0.62 * wad;
    if (burst < 0 && radius > 0.004) {
      const at = peer?.center();
      const hit = at && at.distanceTo(origin) <= radius && axis.dot(at.clone().sub(lip)) > 0;
      if (early || (!opts.drawBack && (hit || clock >= cycle.release))) {
        burst = hit || early ? clock : cycle.release;
        stats.contact = !!hit;
        rupture(radius, hit ? peer?.surface() : undefined);
      }
    }
    const elapsed = clock - burst;
    const tearing = burst >= 0 && elapsed < (bold ? 0.078 : 0.052);
    shell.visible = (size > 0.001 && burst < 0 && wad < 0.99) || tearing;
    if (tearing) {
      const t = elapsed / (bold ? 0.078 : 0.052);
      const lost = Math.min(faces, Math.max(0, Math.floor(t * 28) * 2 - 1) * 40 * 3);
      shell.geometry.setDrawRange(lost, faces - lost);
      shell.scale.setScalar(radius * (1 - 0.68 * t * t));
      origin.copy(lip).addScaledVector(axis, shell.scale.z * 0.96);
    } else shell.geometry.setDrawRange(0, faces);
    glints.visible = !tearing && draw < 0.48 && wad < 0.08;
    if (shell.visible) {
      shell.position.copy(origin).applyMatrix4(inv);
      rotation.multiplyMatrices(inv, opts.head.matrixWorld);
      shell.quaternion.setFromRotationMatrix(rotation.extractRotation(rotation));

      material.opacity = 0.96 - 0.17 * progress + 0.055 * draw;
    }
    let stuck = 0,
      transferred = 0,
      visible = 0;
    threads.count = 0;
    for (const d of drops) {
      const impact = d.impact;
      if (impact && !readFace(impact, tri)) continue;
      const flight = impact?.flight ?? Infinity;
      const spread = smooth(elapsed - flight, 0, 0.044);
      const fade = impact ? 1 - smooth(clock, period - 0.72, period - 0.02) : 1 - smooth(elapsed, 0.22, 0.36);
      if (fade <= 0) continue;
      const scale = d.radius * fade;
      if (impact && elapsed >= flight) {
        tri.getNormal(normal);
        const w = impact.weights;
        tmp.position.copy(tri.a).multiplyScalar(w.x).addScaledVector(tri.b, w.y).addScaledVector(tri.c, w.z).addScaledVector(normal, 0.00055);
        stuck++;
        if (impact.partner) transferred++;
      } else {
        projectile(d, elapsed, tmp.position);
        normal.copy(d.velocity);
        normal.y -= 9.81 * elapsed;
        normal.normalize();
      }
      tmp.quaternion.setFromUnitVectors(up, normal);
      tmp.rotateZ(0.5 * Math.sin(visible * 7.7));
      // A thinning filament trails each fragment until elastic rupture.
      const neck = smooth(elapsed, 0.02, (bold ? 0.17 : 0.095) + 0.023 * (visible % 3));
      if (neck < 1) {
        end.copy(tmp.position);
        tmp.position.lerpVectors(d.start, end, neck);
        along.subVectors(end, tmp.position);
        const length = along.length();
        if (length > 0.001) {
          const width = scale * 0.26 * (1 - neck);
          tmp.position.lerp(end, 0.5);
          tmp.scale.set(width, length, width);
          tmp.quaternion.setFromUnitVectors(threadAxis, along.normalize());
          tmp.updateMatrix();
          threads.setMatrixAt(threads.count++, tmp.matrix.premultiply(inv));
        }
        tmp.position.copy(end);
        tmp.quaternion.setFromUnitVectors(up, normal);
        tmp.rotateZ(0.5 * Math.sin(visible * 7.7));
      }
      tmp.scale.set(scale * (0.57 + spread * 0.94), scale * (0.64 + spread * 1.12), scale * (1.15 - spread * 0.89));
      tmp.updateMatrix();
      stains.setMatrixAt(visible++, tmp.matrix.premultiply(inv));
    }
    if (threads.count) threads.instanceMatrix.needsUpdate = true;
    stains.count = visible;
    if (visible) stains.instanceMatrix.needsUpdate = true;
    Object.assign(stats, {
      seconds: clock,
      phase: burst < 0 ? cycle.phase : elapsed < 0.36 ? 'burst' : 'residue',
      volumeMl: shell.visible && !tearing ? (4 * Math.PI * radius ** 3 * 1e6) / 3 : 0,
      flowMlPerSec: shell.visible && !tearing ? (4 * Math.PI * maximum ** 3 * 1e6 * cycle.flow) / 3 : 0,
      launched: drops.length,
      threads: threads.count,
      style: opts.style ?? 'authored',
      radiusMm: shell.visible ? 1000 * (tearing ? shell.scale.z : size) : 0,
      stuck,
      transferred,
    });
  }
  return {
    update,
    reset,
    stats,
    preparationTime(dt: number) {
      if (!preparation) return;
      const next = clock + Math.max(0, dt);
      if (next >= period) return (next - period) % (period + preparation) < preparation ? (next - period) % (period + preparation) : undefined;
      return next < 0 ? next + preparation : undefined;
    },
    expression() {
      const b = breath(clock);
      const purse = burst < 0 ? smooth(clock, 0, 0.22) * (1 - smooth(clock, b.finish, b.finish + 0.18)) : 1 - smooth(clock - burst, 0, 0.15);
      const intake = b.pulling && burst < 0 ? Math.max(0, -b.flow) : 0;
      return {
        purse,
        cheek: burst < 0 ? Math.min(1, b.flow * (opts.large ? 1.5 : 0.8)) * (bold ? 0.65 : 0.37) : 0,
        open: 0.09 * purse + 0.09 * intake,
      };
    },
    connect(target: BubbleTarget) {
      if (disposed || peer || !target.allowed()) return;
      reset();
      peer = target;
      return {
        pop() {
          if (peer === target && target.allowed() && burst < 0) early = true;
        },
        dispose() {
          if (peer === target) {
            peer = undefined;
            reset();
          }
        },
      };
    },
    dispose() {
      disposed = true;
      peer = undefined;
      reset();
      delete opts.root.userData.bubbleRadius;
      threads.geometry.dispose();
      threads.dispose();
      layer.removeFromParent();
      for (const mesh of [shell, glints, stains]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      }
    },
  };
}

export type BubbleFilm = ReturnType<typeof createBubbleFilm>;
