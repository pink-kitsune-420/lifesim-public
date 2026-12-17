import * as T from 'three';

// Fit new sockets against the actor's evaluated face, in head-local units.
// Eyeballs rotate inside the sockets. The housing never rotates with gaze.
export function auxiliaryEyes(layout: string | undefined, head: T.BufferGeometry, joint: T.Vector3, left: T.Mesh, right: T.Mesh) {
  const group = new T.Group();
  group.name = 'additional_optics';
  const central = layout === 'central';
  const owned = new Set<T.BufferGeometry | T.Material>();
  const frame = new T.MeshStandardMaterial({ color: 0x202d42, metalness: 0.42, roughness: 0.38 });
  const edge = new T.MeshStandardMaterial({ color: 0x72b7be, metalness: 0.58, roughness: 0.26 });
  owned.add(frame);
  owned.add(edge);
  const mid = left.position.clone().lerp(right.position, 0.5);
  const spacing = left.position.distanceTo(right.position);
  const front = (x: number, y: number) => {
    const ray = new T.Ray(new T.Vector3(x, y, 0.5).add(joint), new T.Vector3(0, 0, -1));
    const p = head.getAttribute('position'),
      indices = head.getIndex();
    const a = new T.Vector3(),
      b = a.clone(),
      c = a.clone(),
      hit = a.clone();
    let z = mid.z;
    const at = (v: T.Vector3, i: number) => v.fromBufferAttribute(p, indices?.getX(i) ?? i);
    for (let j = 0; j < (indices?.count ?? p.count); j += 3)
      if (ray.intersectTriangle(at(a, j), at(b, j + 1), at(c, j + 2), false, hit)) z = Math.max(z, hit.z - joint.z);
    return z;
  };
  const housing = (parent: T.Group, x: number, y: number, z: number, w: number, h: number, d: number, mat: T.Material) => {
    const geo = new T.SphereGeometry(1, 36, 20);
    owned.add(geo);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
  };
  const moving: { mount: T.Group; eye: T.Mesh; source: T.Mesh }[] = [];
  if (central) {
    housing(group, mid.x, mid.y, mid.z, spacing * 1.1, spacing * 0.36, spacing * 0.41, frame);
  }
  let shieldFront: number | undefined;
  const socket = (source: T.Mesh, side: number) => {
    const x = mid.x + spacing * side,
      y = mid.y + (central ? 0 : spacing * 0.58);
    const z = central ? Math.max(front(x, y), mid.z + spacing * 0.41) : front(x, y);
    const mount = new T.Group();
    mount.position.set(x, y, z);
    mount.rotation.y = side * 0.32;
    const r = spacing * (central ? 0.33 : side ? 0.176 : 0.2);
    // Include the aperture offset and the full forward radius of its eye.
    if (central) shieldFront = z + r * (0.12 + 0.54);
    housing(mount, 0, 0, 0, r * 1.15, r * 0.83, r * 0.43, frame);
    housing(mount, 0, 0, r * 0.07, r * 1.055, r * 0.74, r * 0.44, edge);
    const aperture = new T.Group();
    aperture.scale.set(1, 0.69, 0.54);
    aperture.position.z = r * 0.12;
    const eye = new T.Mesh(source.geometry, source.material);
    eye.name = side > 0 ? 'left_aux_eye' : side < 0 ? 'right_aux_eye' : 'central_eye';
    source.geometry.computeBoundingSphere();
    eye.scale.setScalar(r / source.geometry.boundingSphere!.radius);
    aperture.add(eye);
    mount.add(aperture);
    group.add(mount);
    moving.push({ mount: aperture, eye, source });
  };
  if (layout === 'four') {
    socket(left, 0.32);
    socket(right, -0.32);
  } else socket(left, 0);
  return {
    group,
    central,
    shieldFront,
    sync(blinkL: number, blinkR: number) {
      for (const { source, eye, mount } of moving) {
        eye.quaternion.copy(source.quaternion);
        const blink = source === left ? blinkL : blinkR;
        mount.scale.y = 0.69 * (1 - 0.97 * T.MathUtils.clamp(blink, 0, 1));
      }
    },
    dispose() {
      group.removeFromParent();
      for (const item of owned) item.dispose();
    },
  };
}
