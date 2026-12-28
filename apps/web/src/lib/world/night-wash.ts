import * as THREE from 'three';

/** A light in the picture, in pixels. `lies`: it falls on the ground, this much flatter than it is wide. */
export interface NightLamp {
  x: number;
  y: number;
  r: number;
  /** Red, green and blue out of 255, separated by commas. */
  c?: string;
  lies?: number;
}

const GLOW = '255, 196, 110';
const colourOf = (c: string) => new THREE.Vector3(...(c.split(',').map((v) => Number(v) / 255) as [number, number, number]));

/**
 * The blue of the night over a finished picture, and the warm rings of its lamps: `paintNight`, but on the graphics card, so
 * that the picture needn't be fetched back from there first.
 */
export class NightWash {
  private readonly scene = new THREE.Scene();
  /** In pixels, from the top left corner down. */
  private readonly cam = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1);
  private readonly square = new THREE.PlaneGeometry(2, 2);
  private readonly blue = this.sheet(false);
  private readonly rings: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];

  constructor() {
    this.scene.add(this.blue);
  }

  private sheet(ring: boolean): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const mesh = new THREE.Mesh(
      this.square,
      new THREE.ShaderMaterial({
        uniforms: { uColour: { value: colourOf(ring ? GLOW : '22, 24, 58') }, uAlpha: { value: 0 } },
        vertexShader: 'varying vec2 vAt;\nvoid main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // Straight onto the screen's own colours, as a canvas does it.
        fragmentShader: `varying vec2 vAt;\nuniform vec3 uColour;\nuniform float uAlpha;\nvoid main() { gl_FragColor = vec4(uColour, uAlpha${ring ? ' * max(0.0, 1.0 - length(vAt))' : ''}); }`,
        blending: ring ? THREE.AdditiveBlending : THREE.NormalBlending,
        side: THREE.DoubleSide,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = ring ? 1 : 0;
    return mesh;
  }

  /** Sets it up for a picture this big; false when it isn't dark enough to see. */
  place(width: number, height: number, dark: number, lamps: readonly NightLamp[]): boolean {
    if (dark < 0.03) return false;
    this.cam.right = width;
    this.cam.bottom = height;
    this.cam.updateProjectionMatrix();
    this.blue.position.set(width / 2, height / 2, 0);
    this.blue.scale.set(width / 2, height / 2, 1);
    this.blue.material.uniforms.uAlpha!.value = dark;
    while (this.rings.length < lamps.length) {
      const ring = this.sheet(true);
      this.rings.push(ring);
      this.scene.add(ring);
    }
    this.rings.forEach((ring, i) => {
      const l = lamps[i];
      ring.visible = !!l;
      if (!l) return;
      ring.position.set(l.x, l.y, 0);
      ring.scale.set(l.r, l.r * (l.lies ?? 1), 1);
      ring.material.uniforms.uColour!.value = colourOf(l.c ?? GLOW);
      ring.material.uniforms.uAlpha!.value = dark * 0.55;
    });
    return true;
  }

  render(renderer: THREE.WebGLRenderer): void {
    const was = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, this.cam);
    renderer.autoClear = was;
  }

  dispose(): void {
    this.square.dispose();
    for (const m of [this.blue, ...this.rings]) m.material.dispose();
  }
}
