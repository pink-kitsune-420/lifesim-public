import * as THREE from 'three';
import type { Rig3DInstance } from './rig3d-types';

// A visual cue for poses without a simulated floor. Use the rig's own contacts
// so a change of scale or posture never requires moving the actor or camera.
type Contacts = ReturnType<NonNullable<Rig3DInstance['getInteractionSockets']>>;
export function placeShadow(points: THREE.Vector3[], sockets: Contacts, pose: boolean, soleY?: number) {
  const ends = [sockets.lFootSole, sockets.rFootSole, sockets.lHandGrip, sockets.rHandGrip];
  let floor = Infinity;
  for (let i = 0; i < 4; i++) {
    const p = points[i]!.copy(ends[i]!.position);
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
  if (!pose) floor = Math.min(0, floor);
  for (const p of points) p.set(p.x, p.z, Math.max(0, p.y - floor));
  return floor - 0.012;
}

export function createStageShadow() {
  const points = Array.from({ length: 4 }, () => new THREE.Vector3());
  const material = new THREE.ShaderMaterial({
    uniforms: { contacts: { value: points } },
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
      uniform vec3 contacts[4];
      varying vec2 groundXZ;
      void main(){
        float alpha=0.;
        for(int i=0;i<4;i++){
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
      mesh.visible = ankles.length === 4 && ankles.every(Boolean);
      if (!mesh.visible) return;
      mesh.position.y = floor - 0.012;
      for (let i = 0; i < 4; i++) {
        const p = ankles[i]!;
        points[i]!.set(p.x, p.z, Math.max(0, p.y - floor - 0.07));
      }
    },
    update(sockets: Contacts | undefined, pose: boolean, soleY?: number) {
      mesh.visible = !!sockets;
      if (sockets) mesh.position.y = placeShadow(points, sockets, pose, soleY);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
