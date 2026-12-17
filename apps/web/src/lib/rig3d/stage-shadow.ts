import { createContactReader } from './contact-reader';
import * as THREE from 'three';
import type { Rig3DInstance } from './rig3d-types';

// One support can span several meshes (paw and digits), or a region of
// one skinned surface (a fluke or a section of a coil). Only referenced
// vertices participate. Hidden biped leg data stays in the torso buffer.
export function stageSupport(meshes: THREE.Mesh[], include?: (index: number) => boolean) {
  const point = new THREE.Vector3();
  const sample = createContactReader();
  const result = new THREE.Vector3();
  const samples = meshes.map((mesh) => {
    const g = mesh.geometry;
    const ids = [...new Set<number>(g.index?.array ?? Array.from({ length: g.getAttribute('position').count }, (_, i) => i))];
    const indices = include ? ids.filter(include) : ids;
    return { mesh, indices, world: new Float32Array(indices.length * 3) };
  });
  // Grounding only needs the lowest point. Use the same referenced
  // vertices as the shadow and avoid computing a second centroid.
  const transform = new THREE.Matrix4();
  function lowestY(toFloor: THREE.Matrix4) {
    let low = Infinity;
    for (const { mesh, indices } of samples) {
      const m = transform.multiplyMatrices(toFloor, mesh.matrixWorld).elements;
      const read = sample(mesh);
      for (const i of indices) {
        read(i, point);
        low = Math.min(low, m[1]! * point.x + m[5]! * point.y + m[9]! * point.z + m[13]!);
      }
    }
    return low;
  }
  function footprint() {
    let low = Infinity;
    for (const { mesh, indices, world } of samples) {
      // Share skin matrices within this sample only. A solved contact
      // can move a chain after grounding but before the shadow pass.
      const read = sample(mesh);
      for (let i = 0; i < indices.length; i++) {
        read(indices[i]!, point);
        point.applyMatrix4(mesh.matrixWorld);
        low = Math.min(low, point.y);
        point.toArray(world, 3 * i);
      }
    }
    // The darkest spot follows the footprint centroid. Picking one vertex
    // on a flat sole would make it jump from edge to edge during a stride.
    let x = 0,
      z = 0,
      total = 0;
    for (const { world } of samples) {
      for (let i = 0; i < world.length; i += 3) {
        const w = Math.max(0, 1 - (world[i + 1]! - low) / 0.012);
        x += w * world[i]!;
        z += w * world[i + 2]!;
        total += w;
      }
    }
    return result.set(x / total, low, z / total);
  }
  return Object.assign(footprint, { lowestY });
}

// A visual cue for poses without a simulated floor. Use the rig's own contacts
// so a change of scale or posture never requires moving the actor or camera.
type Contacts = ReturnType<NonNullable<Rig3DInstance['getInteractionSockets']>>;
export function placeShadow(points: THREE.Vector3[], sockets: Contacts, pose: boolean, soleY?: number) {
  const ends = [sockets.lFootSole, sockets.rFootSole, sockets.lHandGrip, sockets.rHandGrip];
  let floor = Infinity;
  let count = 0;
  for (let i = 0; i < 4; i++) {
    if (ends[i]!.available === false) continue;
    const p = points[count++]!.copy(ends[i]!.position);
    if (i < 2) {
      // Include a downward-pointing toe when the ankle is flexed.
      const toe = new THREE.Vector3(0, -0.022, 0.12).applyQuaternion(ends[i]!.quaternion);
      if (toe.y < -0.04) p.add(toe).add(new THREE.Vector3(0, 0.04, -0.03));
    } else p.y -= 0.04;
    floor = Math.min(floor, p.y);
  }
  // Keep the translucent plane underneath pitched feet. Preserve the
  // existing socket approximation on rigs without a posed sole sample.
  if (pose && soleY !== undefined && Number.isFinite(soleY)) floor = Math.min(floor, soleY);
  if (!pose || !count) floor = Math.min(0, floor);
  for (let i = 0; i < count; i++) {
    const p = points[i]!;
    p.set(p.x, p.z, Math.max(0, p.y - floor));
  }
  return floor - 0.012;
}

export function createStageShadow() {
  // Eight radial limbs plus two palms. This is uniform data, not
  // additional vertex attributes. Pair and biped paths use the first four.
  const points = Array.from({ length: 10 }, () => new THREE.Vector3());
  const contactCount = { value: 4 };
  const material = new THREE.ShaderMaterial({
    uniforms: { contacts: { value: points }, contactCount },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 groundXZ;
      void main(){
        vec4 p = modelMatrix * vec4(position,1.);
        groundXZ=p.xz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      uniform vec3 contacts[10];
      uniform int contactCount;
      varying vec2 groundXZ;
      void main(){
        float alpha=0.;
        for(int i=0;i<10;i++){
          if(i>=contactCount) break;
          float h=contacts[i].z;
          vec2 d=(groundXZ-contacts[i].xy)/vec2(0.112+h,0.18+h);
          float r=dot(d,d);
          alpha+=exp(-9.*h)*(0.64*exp(-1.7*r)+0.24*exp(-0.23*r));
        }
        gl_FragColor=vec4(0.003,0.002,0.008,min(0.92,alpha));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.userData.isStageHelper = true;
  return {
    mesh,
    // Pair samples already contain the four ankle locations in stage
    // space. Reuse them without requesting another set of rig sockets.
    feet(ankles: (THREE.Vector3 | undefined)[], floor: number) {
      contactCount.value = 0;
      for (const p of ankles) {
        if (p && contactCount.value < 4) points[contactCount.value++]!.set(p.x, p.z, Math.max(0, p.y - floor - 0.07));
      }
      mesh.visible = contactCount.value > 0 && Number.isFinite(floor);
      if (mesh.visible) mesh.position.y = floor - 0.012;
    },
    update(sockets: Contacts | undefined, pose: boolean, soleY?: number, supports?: readonly THREE.Vector3[]) {
      mesh.visible = !!sockets;
      if (!sockets) return;
      if (!supports?.length) {
        contactCount.value =
          Number(sockets.lFootSole.available !== false) +
          Number(sockets.rFootSole.available !== false) +
          Number(sockets.lHandGrip.available !== false) +
          Number(sockets.rHandGrip.available !== false);
        mesh.visible = contactCount.value > 0;
        mesh.position.y = placeShadow(points, sockets, pose, soleY);
        return;
      }
      let floor = pose ? Infinity : 0;
      const count = supports.length;
      for (let i = 0; i < count; i++) points[i]!.copy(supports[i]!);
      contactCount.value = count;
      if (sockets.lHandGrip.available !== false) points[contactCount.value++]!.copy(sockets.lHandGrip.position).y -= 0.04;
      if (sockets.rHandGrip.available !== false) points[contactCount.value++]!.copy(sockets.rHandGrip.position).y -= 0.04;
      for (let i = 0; i < contactCount.value; i++) floor = Math.min(floor, points[i]!.y);
      mesh.position.y = floor - 0.012;
      for (let i = 0; i < contactCount.value; i++) {
        const p = points[i]!;
        p.set(p.x, p.z, Math.max(0, p.y - floor));
      }
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
