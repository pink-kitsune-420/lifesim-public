import * as THREE from 'three';

// Resolve clothing, skin and hair together before blending. Blending each
// mesh separately would reveal the skull and hidden clothing layers.
function createSilhouette() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture: new THREE.DepthTexture(1, 1),
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      portrait: { value: target.texture },
      depthMap: { value: target.depthTexture },
      texel: { value: new THREE.Vector2() },
      density: { value: 0 },
      // Screen positions of the hips and the feet; fade 0 keeps the legs.
      hipUv: { value: new THREE.Vector2() },
      footUv: { value: new THREE.Vector2() },
      fade: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D portrait, depthMap;
      uniform vec2 texel;
      uniform float density;
      uniform vec2 hipUv, footUv;
      uniform float fade;
      void main() {
        vec4 c = texture2D(portrait, vUv);
        if(c.a < 0.002) discard;
        // Fade out below the waist along the hips-to-feet line, whatever the
        // pose or camera. A foreshortened line keeps the body whole.
        vec2 legs = footUv - hipUv;
        float reach = dot(legs, legs);
        float down = reach > 1e-5 ? dot(vUv - hipUv, legs) / reach : 0.;
        float below = fade * smoothstep(0.08, 0.85, down) * smoothstep(0.0004, 0.004, reach);
        gl_FragDepth = texture2D(depthMap,vUv).x;
        float edge = 1. - 0.25 * (
          texture2D(portrait,vUv + vec2(texel.x,0.)).a +
          texture2D(portrait,vUv - vec2(texel.x,0.)).a +
          texture2D(portrait,vUv + vec2(0.,texel.y)).a +
          texture2D(portrait,vUv - vec2(0.,texel.y)).a);
        vec3 base = c.rgb / max(c.a,0.01);
        float light = dot(base,vec3(0.2126,0.7152,0.0722));
        vec3 spirit = mix(base, vec3(0.43,1.04,1.32)*light,0.60)
                    + vec3(0.0,0.72,0.86)*max(0.,base.g-base.r)
                    + vec3(0.012,0.073,0.125) + vec3(0.3,1.1,1.3)*edge;
        gl_FragColor = vec4(spirit, c.a * min(1.,density + edge*0.45) * (1. - below));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.name = 'ghost_silhouette';
  quad.frustumCulled = false;
  quad.renderOrder = 10000;
  return { quad, target };
}

const world = new THREE.Vector3();
function screenUv(at: THREE.Vector3, camera: THREE.Camera, out: THREE.Vector2) {
  world.copy(at).project(camera);
  out.set(world.x * 0.5 + 0.5, world.y * 0.5 + 0.5);
}
const hipsAt = new THREE.Vector3();
const feetAt = new THREE.Vector3();
const footAt = new THREE.Vector3();
function ghostLegs(ghost: THREE.Object3D) {
  const bones = (ghost.userData.ghostLegBones ??= ['hips', 'lFoot', 'rFoot'].map(
    (name) => ghost.getObjectByName(name) ?? null,
  )) as (THREE.Object3D | null)[];
  const [hips, left, right] = bones;
  if (!hips || !left || !right) return undefined;
  hips.getWorldPosition(hipsAt);
  left.getWorldPosition(feetAt);
  feetAt.add(right.getWorldPosition(footAt)).multiplyScalar(0.5);
  return { hips: hipsAt, feet: feetAt };
}

export function createGhostStage() {
  const layers: ReturnType<typeof createSilhouette>[] = [];
  const size = new THREE.Vector2();
  function trim(count: number) {
    while (layers.length > count) {
      const { quad, target } = layers.pop()!;
      quad.geometry.dispose();
      quad.material.dispose();
      target.dispose();
    }
  }
  function draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, actors: THREE.Object3D[]) {
    const ghosts = actors.filter((a) => a.visible && a.userData.ghostTouch);
    trim(ghosts.length);
    if (!ghosts.length) return renderer.render(scene, camera);
    camera.updateMatrixWorld();
    ghosts.sort(
      (a, b) =>
        b.getWorldPosition(new THREE.Vector3()).distanceToSquared(camera.position) -
        a.getWorldPosition(new THREE.Vector3()).distanceToSquared(camera.position),
    );
    renderer.getDrawingBufferSize(size);
    // Keep frame statistics inclusive of the offscreen passes.
    const autoReset = renderer.info.autoReset;
    if (autoReset) renderer.info.reset();
    renderer.info.autoReset = false;
    const destination = renderer.getRenderTarget();
    const bg = scene.background,
      clear = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha();
    try {
      for (const [index, ghost] of ghosts.entries()) {
        const { quad, target } = (layers[index] ??= createSilhouette());
        target.setSize(size.x, size.y);
        quad.material.uniforms.texel!.value.set(2 / size.x, 2 / size.y);
        const solid = ghost.userData.ghostTouch === 'solid' || !!ghost.userData.materialized;
        quad.material.uniforms.density!.value = solid ? 1 : 0.64;
        // A ghost trails away below the waist until it materializes.
        const legs = ghostLegs(ghost);
        quad.material.uniforms.fade!.value = legs && !solid ? 1 : 0;
        if (legs) {
          screenUv(legs.hips, camera, quad.material.uniforms.hipUv!.value);
          screenUv(legs.feet, camera, quad.material.uniforms.footUv!.value);
        }
        quad.renderOrder = 10000 + index;
        const hidden: THREE.Object3D[] = [];
        try {
          // Preserve the parent's transform and the stage lights.
          for (let branch: THREE.Object3D = ghost; branch.parent; branch = branch.parent) {
            for (const obj of branch.parent.children) {
              if (obj === branch || !obj.visible || obj instanceof THREE.Light) continue;
              hidden.push(obj);
              obj.visible = false;
            }
          }
          scene.background = null;
          renderer.setClearColor(0, 0);
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
        } finally {
          renderer.setRenderTarget(destination);
          scene.background = bg;
          renderer.setClearColor(clear, alpha);
          for (const obj of hidden) obj.visible = true;
        }
      }
      for (const ghost of ghosts) ghost.visible = false;
      for (const layer of layers) scene.add(layer.quad);
      renderer.render(scene, camera);
    } finally {
      renderer.info.autoReset = autoReset;
      for (const ghost of ghosts) ghost.visible = true;
      for (const layer of layers) layer.quad.removeFromParent();
    }
  }
  return { draw, dispose: () => trim(0) };
}
