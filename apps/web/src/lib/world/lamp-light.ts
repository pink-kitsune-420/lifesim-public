import * as THREE from 'three';

/** How far the light of a street lamp reaches over the ground, in metres. The drawn views use the same. */
export const LAMP_REACH = 4.2;
/** Pools of light are drawn by the patch this wide (m). */
const PATCH_M = 32;
const RINGS = 6;
/** How many lamps can light walls and people at once: the nearest ones. */
const LAMPS = 4;
/** How far off (m) a lamp still lights a wall, and how far from the viewer it is worth working out. */
const SHINE = 8;
const IN_SIGHT = 48;
/** The flame is about this high on its post, where a lamp doesn't say how tall it is. */
const HEAD = 3.4;

/**
 * The nearest lamps as the camera sees them. One world is drawn at a time, so everything that stands in the light of a
 * street shares these: walls, trees and people, without a real light for each lamp.
 */
export const lampUniforms = {
  uLampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },
  uLampCount: { value: 0 },
  uLampHue: { value: new THREE.Color(0, 0, 0) },
  /** The lamp of the room you are in, where it isn't a light of its own; how strong it is comes last. */
  uRoomAt: { value: new THREE.Vector4() },
  uRoomHue: { value: new THREE.Color(0, 0, 0) },
};
export const LAMP_FRAGMENT = `uniform vec4 uLampAt[${LAMPS}];\nuniform int uLampCount;\nuniform vec3 uLampHue;\nuniform vec4 uRoomAt;\nuniform vec3 uRoomHue;`;
/** The lamp of the room, for what no street lamp lights. */
export const ROOM_SHINE = /* glsl */ `
  if ( uRoomAt.w > 0.0 ) {
    vec3 toRoom = uRoomAt.xyz + vViewPosition;
    float roomFar = length( toRoom );
    float roomNear = max( 0.0, 1.0 - roomFar / 9.0 );
    outgoingLight += diffuseColor.rgb * uRoomHue * ( uRoomAt.w * roomNear * max( 0.0, dot( normal, toRoom / roomFar ) * 0.8 + 0.2 ) );
  }`;
/** Goes before `opaque_fragment`. The ground is left out: the pools below light that. */
export const LAMP_SHINE = /* glsl */ `
  if ( uLampCount > 0 ) {
    float lampSum = 0.0;
    for ( int i = 0; i < ${LAMPS}; i ++ ) {
      if ( i >= uLampCount ) break;
      vec3 toLamp = uLampAt[ i ].xyz + vViewPosition;
      float lampFar = dot( toLamp, toLamp );
      if ( lampFar > ${(SHINE * SHINE).toFixed(1)} ) continue;
      lampFar = sqrt( lampFar );
      float lampNear = max( 0.0, 1.0 - lampFar / ${SHINE.toFixed(1)} );
      lampSum += uLampAt[ i ].w * lampNear * lampNear * (0.42 + 0.58 * max( 0.0, dot( normal, toLamp / lampFar ) ));
    }
    lampSum *= 1.0 - smoothstep( 0.8, 0.97, dot( normal, viewMatrix[ 1 ].xyz ) );
    outgoingLight += diffuseColor.rgb * uLampHue * lampSum;
  }
${ROOM_SHINE}`;

/** Lets somebody who isn't made of the world's own materials stand in the light of the lamps. */
export function standInLampLight(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of [o.material].flat()) {
      if (!(m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshToonMaterial) || m.userData.lampLit) continue;
      m.userData.lampLit = true;
      const { onBeforeCompile: base, customProgramCacheKey: key } = m;
      m.onBeforeCompile = (shader: Parameters<typeof base>[0], renderer: THREE.WebGLRenderer) => {
        base.call(m, shader, renderer);
        Object.assign(shader.uniforms, lampUniforms);
        shader.fragmentShader = `${LAMP_FRAGMENT}\n${shader.fragmentShader}`.replace(
          '#include <opaque_fragment>',
          `${LAMP_SHINE}\n#include <opaque_fragment>`,
        );
      };
      m.customProgramCacheKey = () => `${key.call(m)}-lamps`;
      m.needsUpdate = true;
    }
  });
}
/** Hangs the lamp of the room you are in, or takes it away. */
export function hangRoomLamp(camera: THREE.Camera, lamp: { x: number; y: number; z: number; level: number; colour: string } | null): void {
  const { uRoomAt, uRoomHue } = lampUniforms;
  if (!lamp) return void (uRoomAt.value.w = 0);
  uRoomAt.value.set(lamp.x, lamp.y, lamp.z, 1).applyMatrix4(camera.matrixWorldInverse).setW(lamp.level);
  uRoomHue.value.set(lamp.colour);
}
export const noLamps = (): void => {
  lampUniforms.uLampCount.value = 0;
  lampUniforms.uRoomAt.value.w = 0;
};

/**
 * The pool of light under each street lamp after dark. Real lamps would cost every surface a light of its own, and a
 * street has dozens, so this is light laid on the ground: one flat shape, drawn as often as there are lamps.
 */
export class LampLight {
  private readonly shape: THREE.BufferGeometry;
  private readonly look = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    // Haze would be added on top of what is already hazy.
    fog: false,
    toneMapped: false,
  });
  private readonly pools = new Map<THREE.InstancedMesh, readonly { x: number; y: number; z: number; head: number }[]>();
  /** 0 by day to 1 in the dark. */
  private on = 0;

  constructor() {
    this.shape = new THREE.RingGeometry(0.001, LAMP_REACH, 20, RINGS).rotateX(-Math.PI / 2);
    const at = this.shape.getAttribute('position');
    const warm = new THREE.Color('#ffc987');
    const colours = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const out = Math.min(1, Math.hypot(at.getX(i), at.getZ(i)) / LAMP_REACH);
      const bright = (1 - out) ** 2 * (1 + 2 * out);
      colours.set([warm.r * bright, warm.g * bright, warm.b * bright], i * 3);
    }
    this.shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.setDaylight(1);
  }

  /** The pools under all the lamps of a piece of street, a patch at a time: whatever is out of the picture isn't drawn. */
  over(lamps: readonly { x: number; y: number; z: number; h?: number }[]): THREE.InstancedMesh[] {
    const patches = new Map<string, (typeof lamps)[number][]>();
    for (const l of lamps) {
      const at = `${Math.floor(l.x / PATCH_M)}:${Math.floor(l.z / PATCH_M)}`;
      const patch = patches.get(at);
      if (patch) patch.push(l);
      else patches.set(at, [l]);
    }
    return [...patches.values()].map((patch) => this.pool(patch));
  }

  private pool(lamps: readonly { x: number; y: number; z: number; h?: number }[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.shape, this.look, lamps.length);
    // Just clear of the pavement, which stands a little above the ground.
    lamps.forEach((l, i) => mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(l.x, l.y + 0.05, l.z)));
    mesh.renderOrder = 1;
    mesh.name = 'lamp-light';
    mesh.userData.isStageHelper = true;
    mesh.visible = this.look.opacity > 0;
    this.pools.set(
      mesh,
      lamps.map(({ x, y, z, h }) => ({ x, y, z, head: h ? h * 0.94 : HEAD })),
    );
    return mesh;
  }

  setDaylight(daylight01: number): void {
    // They come on at dusk, and by day there is nothing to draw.
    this.on = Math.max(0, 1 - daylight01 / 0.55);
    this.look.opacity = this.on * 0.42;
    for (const p of this.pools.keys()) p.visible = this.look.opacity > 0;
  }

  /** Turns the nearest lamps on what stands round `at`. Call it once the camera is in place. */
  shine(camera: THREE.Camera, at: { x: number; z: number }, sight = IN_SIGHT): void {
    const { uLampAt, uLampCount, uLampHue } = lampUniforms;
    if (!this.on) return noLamps();
    const near: { x: number; y: number; z: number; head: number; far: number }[] = [];
    for (const list of this.pools.values())
      for (const l of list) {
        const far = Math.hypot(l.x - at.x, l.z - at.z);
        if (far < sight) near.push({ ...l, far });
      }
    near.sort((a, b) => a.far - b.far);
    // The first one left out is where the others have faded to nothing, so none of them blinks as you walk.
    const edge = near[LAMPS]?.far ?? sight;
    uLampCount.value = Math.min(LAMPS, near.length);
    camera.updateMatrixWorld();
    near.slice(0, LAMPS).forEach((l, i) => {
      uLampAt.value[i]!.set(l.x, l.y + l.head, l.z, 1)
        .applyMatrix4(camera.matrixWorldInverse)
        .setW(Math.min(1, (edge - l.far) / 5));
    });
    uLampHue.value.set('#ffc987').multiplyScalar(2.4 * this.on);
  }

  /** How brightly the lamps light somebody at a spot, 0 to 1: for a drawn figure, which has no sides. */
  brightAt(x: number, z: number): number {
    if (!this.on) return 0;
    let best = 0;
    for (const list of this.pools.values()) for (const l of list) best = Math.max(best, 1 - Math.hypot(l.x - x, l.z - z) / (LAMP_REACH + 1));
    return best * this.on;
  }

  drop(mesh: THREE.InstancedMesh): void {
    this.pools.delete(mesh);
    mesh.dispose();
  }

  dispose(): void {
    for (const p of this.pools.keys()) p.dispose();
    noLamps();
    this.pools.clear();
    this.shape.dispose();
    this.look.dispose();
  }
}
