import { CHUNK_METRES } from '@lifesim/bundled';
import * as THREE from 'three';
import { outlineOf } from './ground-outline';
import { depthOf, offShore } from './in-water';
import { buildLandMesh } from './land-mesh';
import { groundPartOf, LAKE_LIGHT, type OpenWorld, type OutdoorChunk } from './open-world';
import { buildPartsMesh, disposeParts, type WorldMaterials } from './prop-mesh';
import { bedColour, SWAYS, waterTint } from './sea-floor';

const RANGE = 46;
/** Metres between points of the bottom; the hills are drawn on a grid this divides. */
const STEP = 2;

/** The bottom of one tile, meeting the land at the shore. Dry ground keeps the colour of the grass. */
function bedMesh(c: OutdoorChunk, open: OpenWorld, material: THREE.Material, hue: (hex: string) => string): THREE.Mesh {
  const n = CHUNK_METRES / STEP;
  const [ox, oz] = [c.cx * CHUNK_METRES, c.cy * CHUNK_METRES];
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const [colour, grass] = [new THREE.Color(), new THREE.Color(hue(c.ground[0]!.c))];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const [x, z] = [ox + i * STEP, oz + j * STEP];
      const deep = depthOf(c.water, x, z);
      const ground = open.groundAt(Math.min(x, ox + CHUNK_METRES - 1e-3), Math.min(z, oz + CHUNK_METRES - 1e-3));
      pos.push(x, deep > 0 ? ground - deep : ground - 0.02, z);
      if (deep > 0) colour.set(hue(bedColour(offShore(c.water, x, z).of !== 'sea', deep, Math.sin(x * 1.7 + z * 0.6) + Math.sin(z * 2.3))));
      else colour.copy(grass);
      col.push(colour.r, colour.g, colour.b);
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      const [b, d, e] = [a + 1, a + n + 1, a + n + 2];
      index.push(a, d, e, a, e, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** The surface of the water, to be looked through from either side. */
function surfaceMesh(c: OutdoorChunk, open: OpenWorld, material: THREE.Material): THREE.Mesh {
  const pos: number[] = [];
  const uv: number[] = [];
  // The widest outline of each stretch of water; lighter patches on it would only double up.
  for (const p of c.ground.filter((q) => groundPartOf(q) === 'water' && q.c !== LAKE_LIGHT)) {
    const edge = outlineOf(p);
    for (const t of THREE.ShapeUtils.triangulateShape(
      edge.map(([a, b]) => new THREE.Vector2(a, b)),
      [],
    ))
      // prettier-ignore
      for (const k of t) {
        const [x, z] = edge[k]!;
        pos.push(x, Math.max(-0.01, open.groundAt(x, z)) + 0.01, z);
        uv.push(x / 7, z / 7);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(g, material);
  mesh.renderOrder = 2;
  return mesh;
}

/** The net of light that ripples throw. Tiles in both directions. */
function rippleTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const data = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const [u, v] = [(x / 128) * Math.PI * 2, (y / 128) * Math.PI * 2];
      const a = Math.sin(u * 2 + Math.sin(v * 3) * 1.3) + Math.sin(v * 2 + Math.sin(u * 3 + 1) * 1.4);
      const light = Math.pow(1 - Math.min(1, Math.abs(a) * 0.8), 3);
      const i = (y * 128 + x) * 4;
      const c = 190 + light * 65;
      data.data.set([c, c, c, 255], i);
    }
  ctx.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** What there is below the surface around the player, built when they go under and let go a while after they come up. */
export class UnderWater {
  readonly group = new THREE.Group();
  private readonly tiles = new Map<string, THREE.Group>();
  private readonly time = { value: 0 };
  private readonly sun = { value: 1 };
  private readonly tint = { value: new THREE.Color() };
  private readonly wet: THREE.Material;
  private readonly top: THREE.MeshBasicMaterial;
  private readonly ripples = rippleTexture();
  private version = -1;
  private since = Infinity;
  /** 0 above the water, 1 once they are properly under it. */
  private under = 0;

  constructor(private readonly mats: WorldMaterials) {
    this.group.name = 'under_water';
    this.group.visible = false;
    this.wet = mats.lift(mats.solid.clone(), true);
    const lifted = this.wet.onBeforeCompile;
    this.wet.onBeforeCompile = (shader, renderer) => {
      lifted.call(this.wet, shader, renderer);
      shader.uniforms.uTime = this.time;
      shader.uniforms.uSun = this.sun;
      shader.uniforms.uTint = this.tint;
      shader.vertexShader = `attribute float sway;\nuniform float uTime;\nvarying vec3 vWet;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.x += sin(uTime * 0.9 + position.x * 0.4 + sway * 0.55) * min(sway * 0.09, 0.5);
        transformed.z += cos(uTime * 0.7 + position.z * 0.5 + sway * 0.5) * min(sway * 0.06, 0.35);
        vWet = transformed;`,
      );
      shader.fragmentShader = `uniform float uTime;\nuniform float uSun;\nuniform vec3 uTint;\nvarying vec3 vWet;\n${shader.fragmentShader}`.replace(
        '#include <opaque_fragment>',
        `vec2 q = vWet.xz * 1.15;
        float net = sin(q.x + sin(q.y * 1.4 + uTime * 0.8) * 1.2) + sin(q.y * 1.1 + sin(q.x * 1.3 - uTime * 0.6) * 1.3);
        float caustic = pow(1.0 - min(1.0, abs(net) * 0.75), 4.0);
        outgoingLight += diffuseColor.rgb * caustic * uSun * 0.5 * exp(vWet.y * 0.12);
        // The water takes the red first, and then the rest.
        float gone = 1.0 - exp(min(0.0, vWet.y) * 0.085);
        outgoingLight = mix(outgoingLight * mix(vec3(1.0), vec3(0.5, 0.86, 1.0), min(1.0, gone * 1.8)), uTint, gone * 0.62);
        #include <opaque_fragment>`,
      );
    };
    this.wet.customProgramCacheKey = () => `world-under-water:${mats.style?.finish ?? 'flat'}`;
    this.top = new THREE.MeshBasicMaterial({ transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, map: this.ripples });
  }

  private build(open: OpenWorld, c: OutdoorChunk): THREE.Group {
    const group = new THREE.Group();
    const { objects } = open.under(c);
    group.add(bedMesh(c, open, this.wet, this.mats.hue));
    const wet: WorldMaterials = { ...this.mats, solid: this.wet };
    group.add(buildPartsMesh(objects.filter((o) => !SWAYS.has(o.kind)), wet)); // prettier-ignore
    const plants = buildPartsMesh(objects.filter((o) => SWAYS.has(o.kind)), wet, { ink: false, shadows: false }); // prettier-ignore
    plants.traverse((n) => {
      const g = (n as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      const at = g?.getAttribute('position');
      if (!g || !at) return;
      g.setAttribute(
        'sway',
        new THREE.Float32BufferAttribute(
          Array.from({ length: at.count }, (_, i) => Math.max(0, at.getY(i) + depthOf(c.water, at.getX(i), at.getZ(i)))),
          1,
        ),
      );
    });
    group.add(plants);
    const dry = c.ground.slice(1).filter((p) => groundPartOf(p) === 'land');
    if (dry.length)
      group.add(
        c.land
          ? buildLandMesh({ patch: c.land.patch, ground: dry }, this.mats.solid, this.mats.hue)
          : buildPartsMesh([{ parts: dry, x: 0, y: 0, z: 0 }], this.mats, { shadows: false, ink: false }),
      );
    group.add(surfaceMesh(c, open, this.top));
    group.traverse((n) => {
      n.userData.skipFlat2D = true;
      n.matrixAutoUpdate = false;
      n.updateMatrix();
    });
    return group;
  }

  /**
   * Once a frame. `diving` is whether the player is under. Returns the tiles whose own ground is to be hidden, because
   * their water is now something you look into.
   */
  update(
    open: OpenWorld,
    at: { x: number; z: number },
    diving: boolean,
    submerged: boolean,
    dt: number,
    seconds: number,
    daylight: number,
  ): ReadonlyMap<string, unknown> | null {
    this.since = diving ? 0 : this.since + dt;
    this.under += ((diving ? 1 : 0) - this.under) * (1 - Math.exp(-dt * 5));
    this.group.visible = this.under > 0.02;
    if (open.version !== this.version || this.since > 20) this.clear();
    this.version = open.version;
    if (!this.group.visible) return null;
    this.time.value = seconds;
    this.sun.value = daylight;
    const [r, g, b] = waterTint(0.35 + daylight * 0.65);
    this.tint.value.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    // From below it is a bright ceiling; from above you look down through it.
    this.top.color.copy(this.tint.value).lerp(new THREE.Color('#bfeaff'), submerged ? 0.2 + daylight * 0.5 : 0.1 + daylight * 0.1);
    this.top.opacity = 1 - this.under * (submerged ? 0.35 : 0.66);
    this.ripples?.offset.set(seconds * 0.013, seconds * 0.009);
    if (diving)
      for (const c of open.near(at.x, at.z, RANGE)) {
        const wet = c.water.all || c.water.sea || c.water.river || c.water.lakes.length;
        if (!wet || this.tiles.has(c.key)) continue;
        const tile = this.build(open, c);
        this.tiles.set(c.key, tile);
        this.group.add(tile);
        // One a frame, so that going under doesn't make the picture stop.
        break;
      }
    return this.tiles;
  }

  private clear(): void {
    for (const t of this.tiles.values()) {
      this.group.remove(t);
      disposeParts(t);
    }
    this.tiles.clear();
  }

  dispose(): void {
    this.clear();
    this.wet.dispose();
    this.top.dispose();
    this.ripples?.dispose();
  }
}
