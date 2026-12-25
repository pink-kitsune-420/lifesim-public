import * as THREE from 'three';
import { FLAT_ANIME_UNIFORMS } from './flat-anime-uniforms';
import {
  createInkIdMaterial,
  INK_PART_CAVITY,
  INK_PART_EAR,
  INK_PART_HEAD,
  INK_PART_QUIET,
  INK_PART_QUIET_MOUTH,
  isTextureCutOverlay,
} from './ink-lines';

export interface FlatAnimeLineartOptions {
  inkColor: THREE.Color;
  inkGain: number;
  enableCreaseLines?: boolean;
  /**
   * Phase 3 line set, 0..1 (ink-lines.ts lineArtAmount): part-ID lines, one-sided occlusion lines and tuned creases.
   * 0 runs the old program unchanged. Defaults to the value beginFlatAnimeScenePass set for the style.
   */
  lineArt?: number;
  /** Inner line width in CSS pixels (defaults to the uniform beginFlatAnimeScenePass set). */
  innerPx?: number;
  /** View depth of the character's centre (keeps the ID target's depth precise); defaults to the world origin's. */
  depthRef?: number;
  /** Optional monotonic scene/pose/rig version allowing exact part-ID target reuse on held stepped frames. */
  idCacheVersion?: number;
}

/** How far (m) one part of the head has to stand in front of the next for a line between them. */
const HEAD_STEP = '0.03';
/** The same for the ear, which lies close to the head. */
const EAR_STEP = '0.004';

const POST_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Part-ID lines (Phase 3). The ID target holds (view normal xy, part ID, view depth − reference); id 0 = background.
 * A pixel takes ink when a nearer surface within the line width belongs to another class (garment, hair, skin), to
 * another part that covers it (an occlusion contour, not a joint seam), or to the same part with a fold-sized gap.
 * The line sits on the far side of the near part's contour, where the hull would draw it, so a line never doubles.
 */
const PART_LINES_GLSL = /* glsl */ `
uniform sampler2D tId;
uniform float uLineArt;
uniform float uInnerPx;
uniform float uGapEps;
uniform float uGapFold;
uniform float uWorldPerPx;
uniform float uMouthLowerInk;
/** Share of the line that came from an open mouth's lip line (it takes the lip ink colour). */
float gMouthInk = 0.0;

vec4 sampleId(vec2 uv) {
  return texture2D(tId, clamp(uv, vec2(0.0), vec2(1.0)));
}
vec3 idNormal(vec4 s) {
  return vec3(s.xy, sqrt(max(0.0, 1.0 - dot(s.xy, s.xy))));
}
vec3 sampleIdNormal(vec2 uv) {
  return idNormal(sampleId(uv));
}
bool idIsBg(vec4 s) {
  return s.z < 0.5;
}
// Depth step a continuous surface with normal n makes over dpx pixels.
float slopeGap(vec3 n, float dpx) {
  return dpx * uWorldPerPx * min(length(n.xy) / max(n.z, 0.06), 8.0);
}
bool idIsCavity(vec4 s) {
  return mod(floor(s.z + 0.5), 64.0) == ${INK_PART_CAVITY}.0;
}
float occluderInk(vec4 C, vec4 Q, float dpx) {
  if (idIsBg(Q) || idIsCavity(Q)) return 0.0;
  float idC = floor(C.z + 0.5);
  float idQ = floor(Q.z + 0.5);
  float gap = C.w - Q.w;
  vec3 nC = idNormal(C);
  vec3 nQ = idNormal(Q);
  float clsC = floor(idC / 64.0);
  float clsQ = floor(idQ / 64.0);
  if (clsQ != clsC) {
    // Class boundaries (garment, hair, skin) always carry one line, on the farther side; a flush tie goes to the
    // larger ID so exactly one side inks.
    return (gap > uGapEps || (abs(gap) <= uGapEps && idC > idQ)) ? 1.0 : 0.0;
  }
  float cont = 1.5 * slopeGap(nC, dpx);
  // Grazing contact: Q's surface turns away at its contour while C faces the camera (a thigh resting on the belly).
  bool contact = abs(gap) <= uGapEps + cont && nQ.z < 0.35 && nC.z > nQ.z + 0.25;
  if (idQ == idC) return gap > uGapFold + cont ? 1.0 : 0.0;
  // Same class, another part: an occlusion contour, not a joint seam (seams are continuous in depth and normal).
  bool occl = gap > uGapFold * 0.5 + cont && length(nQ - nC) > 0.35;
  return (contact || occl || gap > uGapFold + cont) ? 1.0 : 0.0;
}
// Concave folds inside one part (creases), not polygon facets: stricter than the old pass.
float creaseInk(vec2 uv, vec4 C) {
  vec2 ex = vec2(uTexel.x, 0.0);
  vec2 ey = vec2(0.0, uTexel.y);
  vec4 L = sampleId(uv - ex);
  vec4 R = sampleId(uv + ex);
  vec4 T = sampleId(uv + ey);
  vec4 B = sampleId(uv - ey);
  float id = floor(C.z + 0.5);
  if (floor(L.z + 0.5) != id || floor(R.z + 0.5) != id || floor(T.z + 0.5) != id || floor(B.z + 0.5) != id) return 0.0;
  vec3 nC = idNormal(C);
  float steps = max(max(abs(L.w - C.w), abs(R.w - C.w)), max(abs(T.w - C.w), abs(B.w - C.w)));
  if (steps > uGapFold * 0.5 + 1.5 * slopeGap(nC, 1.0)) return 0.0;
  vec3 nL = idNormal(L);
  vec3 nR = idNormal(R);
  vec3 nT = idNormal(T);
  vec3 nB = idNormal(B);
  float conc = max(0.0, (nL.x - nR.x) + (nB.y - nT.y));
  float nd = length(nL - nR) + length(nT - nB);
  return smoothstep(0.26, 0.6, conc) * smoothstep(0.5, 1.0, nd);
}
float partLineInk(vec2 uv) {
  vec4 C = sampleId(uv);
  gMouthInk = 0.0;
  if (idIsBg(C) || idIsCavity(C)) return 0.0;
  // The hull is masked inside the face. At profile keep its silhouette, but never trace a painted feature.
  float partC = mod(floor(C.z + 0.5), 64.0);
  bool mouth = partC == ${INK_PART_QUIET_MOUTH}.0;
  bool quiet = mouth || partC == ${INK_PART_QUIET}.0;
  // The outer ear: its outline only, with no folds or creases.
  bool ear = partC == ${INK_PART_EAR}.0;
  float ink = 0.0;
  float mouthInk = 0.0;
  for (int r = 1; r <= 3; r++) {
    float fr = float(r);
    float ring = clamp(uInnerPx - fr + 1.0, 0.0, 1.0);
    if (ring <= 0.0) break;
    for (int k = 0; k < 8; k++) {
      vec2 dir = k == 0 ? vec2(1.0, 0.0)
        : k == 1 ? vec2(0.70710678, 0.70710678)
        : k == 2 ? vec2(0.0, 1.0)
        : k == 3 ? vec2(-0.70710678, 0.70710678)
        : k == 4 ? vec2(-1.0, 0.0)
        : k == 5 ? vec2(-0.70710678, -0.70710678)
        : k == 6 ? vec2(0.0, -1.0)
        : vec2(0.70710678, -0.70710678);
      vec4 Q = sampleId(uv + dir * fr * uTexel);
      float line = quiet ? (idIsBg(Q) ? 1.0 : 0.0) : occluderInk(C, Q, fr);
      float partQ = mod(floor(Q.z + 0.5), 64.0);
      if (ear) {
        // The ear has no hull: its outline against the background is drawn here. Its folds are left to the shading; as
        // lines they break up into dashes.
        if (idIsBg(Q)) line = 1.0;
        else if (floor(Q.z / 64.0) == floor(C.z / 64.0)) line = 0.0;
      }
      // The face and the side of the head are one skin under two labels: a line between them only where one really
      // stands in front of the other. A smaller step is just the skin curving away, and breaks up into dashes.
      if (partC == ${INK_PART_HEAD}.0 && (partQ == ${INK_PART_QUIET}.0 || partQ == ${INK_PART_EAR}.0) &&
          floor(Q.z / 64.0) == floor(C.z / 64.0) && C.w - Q.w < (partQ == ${INK_PART_EAR}.0 ? ${EAR_STEP} : ${HEAD_STEP})) line = 0.0;
      if (mouth && idIsCavity(Q)) {
        // An open mouth: the upper lip (the opening below it) takes the full line, the lower lip a light one.
        float lip = mix(uMouthLowerInk, 1.0, clamp(0.5 - dir.y * 0.75, 0.0, 1.0)) * ring;
        mouthInk = max(mouthInk, lip);
        line = 0.0;
      }
      ink = max(ink, line * ring);
    }
    if (ink >= 1.0) break;
  }
  if (!quiet && !ear && uCreaseGain > 0.01) ink = max(ink, creaseInk(uv, C) * 0.8 * uCreaseGain);
  gMouthInk = mouthInk > ink ? 1.0 : 0.0;
  return max(ink, mouthInk);
}
`;

const POST_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;

uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tNormal;
uniform vec2 uTexel;
uniform vec3 uInkColor;
uniform vec3 uMouthInkColor;
uniform float uInkGain;
uniform float uDepthSpan;
uniform float uWorldHeight;
uniform float uCreaseGain;

float sampleDepth(vec2 uv) {
  return texture2D(tDepth, clamp(uv, vec2(0.0), vec2(1.0))).r;
}

vec3 sampleNormal(vec2 uv) {
  return normalize(texture2D(tNormal, clamp(uv, vec2(0.0), vec2(1.0))).xyz * 2.0 - 1.0);
}
#ifdef PART_LINES
${PART_LINES_GLSL}
#endif

#ifdef INK_OVERLAY
// 3D: ink only, blended over the frame that was already drawn.
void main() {
  float a = clamp(partLineInk(vUv) * uLineArt * min(uInkGain, 1.0), 0.0, 1.0);
  if (a <= 0.004) discard;
  gl_FragColor = vec4(mix(uInkColor, uMouthInkColor, gMouthInk), a);
  #include <colorspace_fragment>
}
#else
void main() {
  vec4 baseCol = texture2D(tColor, vUv);
  if (uInkGain <= 0.02) {
    gl_FragColor = baseCol;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }

  float dC = sampleDepth(vUv);
  if (dC >= 0.9995) {
    gl_FragColor = baseCol;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }

  vec2 dx = vec2(uTexel.x, 0.0);
  vec2 dy = vec2(0.0, uTexel.y);
#ifdef PART_LINES
  float partInk = partLineInk(vUv);
  // Styles between none and the full line set (uLineArt < 1) blend the old depth/crease edges with the new lines.
  float legacyEdge = 0.0;
  vec3 legacyInk = baseCol.rgb;
  if (uLineArt < 0.999) {
    float lL = sampleDepth(vUv - dx);
    float lR = sampleDepth(vUv + dx);
    float lT = sampleDepth(vUv + dy);
    float lB = sampleDepth(vUv - dy);
    float lMax = max(max(abs(dC - lL), abs(dC - lR)), max(abs(dC - lT), abs(dC - lB))) * uDepthSpan;
    float lThresh = clamp(uWorldHeight * 0.011, 0.0035, 0.022);
    float lDepth = smoothstep(lThresh, lThresh * 2.2, lMax);
    float lCrease = 0.0;
    if (uCreaseGain > 0.01 && lMax < lThresh * 1.15) {
      vec3 nL = sampleIdNormal(vUv - dx);
      vec3 nR = sampleIdNormal(vUv + dx);
      vec3 nT = sampleIdNormal(vUv + dy);
      vec3 nB = sampleIdNormal(vUv - dy);
      float conc = max(0.0, (nL.x - nR.x) + (nB.y - nT.y));
      float nd = length(nL - nR) + length(nT - nB);
      lCrease = smoothstep(0.14, 0.44, conc) * smoothstep(0.26, 0.78, nd) * uCreaseGain;
    }
    legacyEdge = clamp(max(lDepth * 0.92, lCrease * 0.74) * uInkGain, 0.0, 0.92);
    legacyInk = mix(baseCol.rgb * 0.45, uInkColor, 0.62);
  }
  vec3 legacyCol = mix(baseCol.rgb, legacyInk, legacyEdge);
  vec3 partCol = mix(baseCol.rgb, mix(uInkColor, uMouthInkColor, gMouthInk), clamp(partInk * min(uInkGain, 1.0), 0.0, 1.0));
  baseCol.rgb = mix(legacyCol, partCol, uLineArt);
#else

  float dL = sampleDepth(vUv - dx);
  float dR = sampleDepth(vUv + dx);
  float dT = sampleDepth(vUv + dy);
  float dB = sampleDepth(vUv - dy);

  float dMax = max(max(abs(dC - dL), abs(dC - dR)), max(abs(dC - dT), abs(dC - dB))) * uDepthSpan;
  float dThresh = clamp(uWorldHeight * 0.011, 0.0035, 0.022);
  float depthEdge = smoothstep(dThresh, dThresh * 2.2, dMax);

  float creaseEdge = 0.0;
  if (uCreaseGain > 0.01 && dMax < dThresh * 1.15) {
    vec3 nL = sampleNormal(vUv - dx);
    vec3 nR = sampleNormal(vUv + dx);
    vec3 nT = sampleNormal(vUv + dy);
    vec3 nB = sampleNormal(vUv - dy);
    // Positive when opposing surface normals fold inward into a valley/crease.
    float conc = max(0.0, (nL.x - nR.x) + (nB.y - nT.y));
    float nd = length(nL - nR) + length(nT - nB);
    creaseEdge = smoothstep(0.14, 0.44, conc) * smoothstep(0.26, 0.78, nd) * uCreaseGain;
  }

  vec3 coloredInk = mix(baseCol.rgb * 0.45, uInkColor, 0.62);
  float edge = clamp(max(depthEdge * 0.92, creaseEdge * 0.74) * uInkGain, 0.0, 0.92);
  baseCol.rgb = mix(baseCol.rgb, coloredInk, edge);
#endif

  gl_FragColor = baseCol;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#endif
`;

/**
 * An open painted mouth (a painted face's mouth window against the mouth interior) is inked like a drawn anime
 * mouth: a warm lip-dark line along the upper lip and only a light one along the lower lip, instead of an even black
 * ring that makes the opening read as a cut-out. The lips' silhouette against the background keeps the normal ink.
 */
const MOUTH_LOWER_INK = 0.3;
const MOUTH_INK = new THREE.Color('#6b2632');

function isTranslucentOverlay(obj: THREE.Object3D): boolean {
  const mesh = obj as THREE.Mesh;
  const mat = mesh.material;
  if (!mat) return false;
  if (mesh.isMesh && isTextureCutOverlay(mesh)) return true;
  const list = Array.isArray(mat) ? mat : [mat];
  return list.every((m) => {
    if (!m) return true;
    if (m.userData?.isFluidMaterial || m.userData?.isNonStructural) return true;
    if (!m.transparent) return false;
    // Non-depth-writing translucent shells/lenses/FX (eyewear glass, bubble membrane, safe-sex films, overlays)
    // and very faint transparent meshes stay out of the part-ID/normal passes so they never draw rectangular or black ink rings.
    if (m.depthWrite === false && m.opacity < 0.9) return true;
    return m.opacity < 0.45 && !((m as THREE.Material & { alphaTest?: number }).alphaTest && m.alphaTest > 0.1);
  });
}

/** Objects the ID target leaves out: hulls, drawn marks, helpers, effects, alpha-cutout overlays and see-through overlays. */
export function hiddenFromIds(obj: THREE.Object3D, asCavity = false): boolean {
  const u = obj.userData;
  return !!(
    u.isOutline ||
    u.isInkMark ||
    (u.skipInteriorInk && !asCavity) ||
    u.isStageHelper ||
    u.isNonStructural ||
    u.isInspectionHelper ||
    u.isDebugOverlay ||
    isTranslucentOverlay(obj)
  );
}

const _ref = new THREE.Vector3();

/**
 * Two-pass orthographic WebGL composite adding depth-step overlap lines and
 * concave anatomical crease ink on top of the inverted-hull silhouette pass.
 *
 * With a line-art amount (Phase 3), the second pass renders part IDs instead of plain normals and the composite inks
 * part boundaries (ink-lines.ts); `overlay()` draws the same lines over a 3D frame that was already rendered.
 */
export class FlatAnimeLineartPass {
  private colorRT: THREE.WebGLRenderTarget | null = null;
  private depthTex: THREE.DepthTexture | null = null;
  private normalRT: THREE.WebGLRenderTarget | null = null;
  private normalOverrideMat: THREE.MeshNormalMaterial | null = null;
  private idMat: THREE.ShaderMaterial | null = null;
  private postScene: THREE.Scene | null = null;
  private postCam: THREE.OrthographicCamera | null = null;
  private postMat: THREE.ShaderMaterial | null = null;
  private partMat: THREE.ShaderMaterial | null = null;
  private overlayMat: THREE.ShaderMaterial | null = null;
  private postMesh: THREE.Mesh | null = null;
  private width = 0;
  private height = 0;
  private disabled = false;
  private idCacheValid = false;
  private idCacheVersion = -1;
  private idCacheW = 0;
  private idCacheH = 0;
  private idCacheDepthRef = 0;
  private readonly idCacheWorldInv = new THREE.Matrix4();
  private readonly idCacheProj = new THREE.Matrix4();
  private readonly tmpSize = new THREE.Vector2();
  private readonly tmpColor = new THREE.Color();
  private readonly hiddenScratch: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
  private readonly cavityScratch: THREE.Object3D[] = [];
  public idPassCount = 0;

  private matricesClose(a: THREE.Matrix4, b: THREE.Matrix4): boolean {
    const ae = a.elements;
    const be = b.elements;
    for (let i = 0; i < 16; i++) {
      if (Math.abs(ae[i]! - be[i]!) > 1e-6) return false;
    }
    return true;
  }

  private canReuseIds(camera: THREE.Camera, w: number, h: number, depthRef: number, version: number | undefined): boolean {
    if (version === undefined || !this.idCacheValid || !this.normalRT) return false;
    if (this.idCacheVersion !== version || this.idCacheW !== w || this.idCacheH !== h) return false;
    if (Math.abs(this.idCacheDepthRef - depthRef) > 1e-5) return false;
    camera.updateMatrixWorld();
    return this.matricesClose(camera.matrixWorldInverse, this.idCacheWorldInv) && this.matricesClose(camera.projectionMatrix, this.idCacheProj);
  }

  public invalidateIdCache(): void {
    this.idCacheValid = false;
  }

  private ensureTargets(renderer: THREE.WebGLRenderer, w: number, h: number): boolean {
    if (this.disabled) return false;
    const isWebGL2 = !!(renderer as THREE.WebGLRenderer & { capabilities?: { isWebGL2?: boolean } }).capabilities?.isWebGL2;
    if (!isWebGL2) {
      this.disabled = true;
      return false;
    }

    if (this.colorRT && this.normalRT && this.width === w && this.height === h) {
      return true;
    }

    this.colorRT?.dispose();
    this.depthTex?.dispose();
    this.normalRT?.dispose();

    try {
      const depthTex = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      depthTex.generateMipmaps = false;

      const colorRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        depthTexture: depthTex,
      });

      const normalRT = new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        type: THREE.HalfFloatType,
        depthBuffer: true,
      });

      if (!this.normalOverrideMat) {
        this.normalOverrideMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
      }
      if (!this.postScene) {
        this.postScene = new THREE.Scene();
        this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.postMat = new THREE.ShaderMaterial({
          vertexShader: POST_VERTEX_SHADER,
          fragmentShader: POST_FRAGMENT_SHADER,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            tColor: { value: colorRT.texture },
            tDepth: { value: depthTex },
            tNormal: { value: normalRT.texture },
            uTexel: { value: new THREE.Vector2(1 / w, 1 / h) },
            uInkColor: { value: new THREE.Color('#2c1b2e') },
            uMouthInkColor: { value: MOUTH_INK.clone() },
            uInkGain: { value: 1.0 },
            uDepthSpan: { value: 20.0 },
            uWorldHeight: { value: 2.0 },
            uCreaseGain: { value: 1.0 },
          },
        });
        this.postMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat);
        this.postMesh.frustumCulled = false;
        this.postScene.add(this.postMesh);
      } else if (this.postMat) {
        this.postMat.uniforms.tColor!.value = colorRT.texture;
        this.postMat.uniforms.tDepth!.value = depthTex;
        this.postMat.uniforms.tNormal!.value = normalRT.texture;
        (this.postMat.uniforms.uTexel!.value as THREE.Vector2).set(1 / w, 1 / h);
      }
      for (const m of [this.partMat, this.overlayMat]) {
        if (!m) continue;
        m.uniforms.tColor!.value = colorRT.texture;
        m.uniforms.tDepth!.value = depthTex;
        m.uniforms.tNormal!.value = normalRT.texture;
        m.uniforms.tId!.value = normalRT.texture;
      }

      this.colorRT = colorRT;
      this.depthTex = depthTex;
      this.normalRT = normalRT;
      this.width = w;
      this.height = h;
      this.idCacheValid = false;
      return true;
    } catch {
      this.disabled = true;
      return false;
    }
  }

  /** The part-line program (composite or 3D overlay); shares the legacy material's uniforms. */
  private partMaterial(overlay: boolean): THREE.ShaderMaterial {
    const have = overlay ? this.overlayMat : this.partMat;
    if (have) return have;
    const legacy = this.postMat!;
    const uniforms = {
      ...legacy.uniforms,
      tId: { value: this.normalRT!.texture },
      uLineArt: { value: 1 },
      uInnerPx: { value: 1.3 },
      uGapEps: { value: 0.002 },
      uGapFold: { value: 0.02 },
      uWorldPerPx: { value: 0.005 },
      uMouthLowerInk: { value: MOUTH_LOWER_INK },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: POST_FRAGMENT_SHADER,
      defines: overlay ? { PART_LINES: 1, INK_OVERLAY: 1 } : { PART_LINES: 1 },
      depthTest: false,
      depthWrite: false,
      transparent: overlay,
      uniforms,
    });
    if (overlay) this.overlayMat = mat;
    else this.partMat = mat;
    return mat;
  }

  /** Renders the part-ID target (normals, IDs, depth) for the scene through `camera`. */
  private renderIds(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    depthRef: number,
    w: number,
    h: number,
    version: number | undefined,
  ) {
    if (this.canReuseIds(camera, w, h, depthRef, version)) return;
    const hidden = this.hiddenScratch;
    const cavity = this.cavityScratch;
    hidden.length = 0;
    cavity.length = 0;
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    try {
      scene.traverse((obj) => {
        // A painted face's mouth interior goes into the IDs as the cavity, so the lip line can tell the opening from
        // the background.
        if (obj.visible && obj.userData.skipInteriorInk && !obj.userData.inkCavity) {
          obj.traverse((c) => {
            c.userData.inkCavity = true;
            cavity.push(c);
          });
        }
        if (obj.visible && hiddenFromIds(obj, !!obj.userData.inkCavity)) {
          hidden.push({ obj, vis: obj.visible });
          obj.visible = false;
        }
      });
      this.idMat ??= createInkIdMaterial();
      this.idMat.uniforms.uInkDepthRef!.value = depthRef;
      scene.background = null;
      scene.overrideMaterial = this.idMat;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.normalRT);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      this.idPassCount++;
      if (version !== undefined) {
        camera.updateMatrixWorld();
        this.idCacheValid = true;
        this.idCacheVersion = version;
        this.idCacheW = w;
        this.idCacheH = h;
        this.idCacheDepthRef = depthRef;
        this.idCacheWorldInv.copy(camera.matrixWorldInverse);
        this.idCacheProj.copy(camera.projectionMatrix);
      } else {
        this.idCacheValid = false;
      }
    } finally {
      for (const hObj of hidden) hObj.obj.visible = hObj.vis;
      for (const c of cavity) delete c.userData.inkCavity;
      hidden.length = 0;
      cavity.length = 0;
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
    }
  }

  /** Sets the part-line uniforms for a frame (widths in device pixels, thresholds in metres). */
  private setPartUniforms(
    mat: THREE.ShaderMaterial,
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    opts: FlatAnimeLineartOptions,
    lineArt: number,
    depthRef: number,
    h: number,
  ) {
    const u = mat.uniforms;
    const ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera;
    const oc = camera as THREE.OrthographicCamera;
    const pc = camera as THREE.PerspectiveCamera;
    const worldHeight = ortho
      ? Math.max(0.02, (oc.top - oc.bottom) / Math.max(1e-6, oc.zoom))
      : Math.max(0.02, (2 * Math.max(0.05, depthRef) * Math.tan(THREE.MathUtils.degToRad(pc.fov / 2))) / Math.max(1e-6, pc.zoom));
    const worldPerPx = worldHeight / Math.max(1, h);
    const dpr = typeof renderer.getPixelRatio === 'function' ? renderer.getPixelRatio() : 1;
    (u.uInkColor!.value as THREE.Color).copy(opts.inkColor);
    u.uMouthLowerInk!.value = MOUTH_LOWER_INK;
    (u.uMouthInkColor!.value as THREE.Color).copy(MOUTH_INK);
    u.uInkGain!.value = opts.inkGain;
    u.uLineArt!.value = lineArt;
    u.uInnerPx!.value = (opts.innerPx ?? FLAT_ANIME_UNIFORMS.uFlatInnerPx.value) * dpr;
    u.uWorldPerPx!.value = worldPerPx;
    u.uGapEps!.value = Math.max(0.002, worldPerPx * 0.6);
    u.uGapFold!.value = Math.min(0.022, Math.max(0.0035, worldHeight * 0.011));
    u.uWorldHeight!.value = worldHeight;
    u.uCreaseGain!.value = opts.enableCreaseLines === false ? 0.0 : 1.0;
  }

  private depthRefOf(camera: THREE.Camera, opts: FlatAnimeLineartOptions): number {
    if (opts.depthRef !== undefined) return opts.depthRef;
    camera.updateMatrixWorld();
    _ref.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
    return -_ref.z;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, orthoCam: THREE.OrthographicCamera, opts: FlatAnimeLineartOptions): void {
    const drawingSize = this.tmpSize;
    if (typeof renderer.getDrawingBufferSize === 'function') {
      renderer.getDrawingBufferSize(drawingSize);
    } else {
      drawingSize.set(0, 0);
    }
    const w = Math.max(0, Math.round(drawingSize.x));
    const h = Math.max(0, Math.round(drawingSize.y));

    if (
      w < 2 ||
      h < 2 ||
      !this.ensureTargets(renderer, w, h) ||
      !this.colorRT ||
      !this.normalRT ||
      !this.postScene ||
      !this.postCam ||
      !this.postMat
    ) {
      renderer.render(scene, orthoCam);
      return;
    }

    const lineArt = Math.max(0, Math.min(1, opts.lineArt ?? FLAT_ANIME_UNIFORMS.uFlatLineArt.value));
    const parts = lineArt > 0 && opts.inkGain > 0.02;
    const depthRef = parts ? this.depthRefOf(orthoCam, opts) : 0;

    const prevTarget = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevClearColor = this.tmpColor;
    const prevClearAlpha = typeof renderer.getClearAlpha === 'function' ? renderer.getClearAlpha() : 1;
    if (typeof renderer.getClearColor === 'function') {
      renderer.getClearColor(prevClearColor);
    }

    const hiddenForNormal = this.hiddenScratch;
    hiddenForNormal.length = 0;
    try {
      // 1. Color + inverted-hull silhouette pass (also captures linear depth texture).
      renderer.setRenderTarget(this.colorRT);
      renderer.clear(true, true, true);
      renderer.render(scene, orthoCam);

      // 2. Part-ID target (line art) or view-space normal pass for concave anatomical crease lines.
      if (parts) {
        this.renderIds(renderer, scene, orthoCam, depthRef, w, h, opts.idCacheVersion);
      } else if (opts.enableCreaseLines !== false && opts.inkGain > 0.02) {
        this.idCacheValid = false;
        scene.traverse((obj) => {
          if (obj.visible && hiddenFromIds(obj)) {
            hiddenForNormal.push({ obj, vis: obj.visible });
            obj.visible = false;
          }
        });
        scene.background = null;
        scene.overrideMaterial = this.normalOverrideMat;
        renderer.setClearColor('#8080ff', 1);
        renderer.setRenderTarget(this.normalRT);
        renderer.clear(true, true, true);
        renderer.render(scene, orthoCam);
      }
    } finally {
      for (const hObj of hiddenForNormal) hObj.obj.visible = hObj.vis;
      hiddenForNormal.length = 0;
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.setRenderTarget(prevTarget);
    }

    // 3. Composite linear color + depth/normal crease ink to screen with renderer tone mapping & sRGB output.
    const mat = parts ? this.partMaterial(false) : this.postMat;
    if (parts) this.setPartUniforms(mat, renderer, orthoCam, opts, lineArt, depthRef, h);
    (this.postMat.uniforms.uInkColor!.value as THREE.Color).copy(opts.inkColor);
    this.postMat.uniforms.uInkGain!.value = opts.inkGain;
    this.postMat.uniforms.uDepthSpan!.value = Math.max(0.01, orthoCam.far - orthoCam.near);
    this.postMat.uniforms.uWorldHeight!.value = Math.max(0.02, orthoCam.top - orthoCam.bottom);
    this.postMat.uniforms.uCreaseGain!.value = opts.enableCreaseLines === false ? 0.0 : 1.0;
    if (parts) mat.uniforms.uWorldHeight!.value = Math.max(0.02, orthoCam.top - orthoCam.bottom);
    this.postMesh!.material = mat;

    renderer.setRenderTarget(prevTarget);
    renderer.render(this.postScene, this.postCam);
  }

  /**
   * 3D line art: after the frame is drawn (to `renderer`'s current target), renders the part-ID target through
   * `camera` and blends the inner lines over the frame. The colour frame keeps its antialiasing; the hull still draws
   * the outer outline. Does nothing for a line-art amount of 0.
   */
  overlay(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, opts: FlatAnimeLineartOptions): void {
    const lineArt = Math.max(0, Math.min(1, opts.lineArt ?? 0));
    if (lineArt <= 0 || opts.inkGain <= 0.02) return;
    const target = renderer.getRenderTarget();
    let w: number, h: number;
    if (target) {
      w = target.width;
      h = target.height;
    } else {
      const size = this.tmpSize;
      renderer.getDrawingBufferSize(size);
      w = Math.round(size.x);
      h = Math.round(size.y);
    }
    if (w < 2 || h < 2 || !this.ensureTargets(renderer, w, h) || !this.normalRT || !this.postScene || !this.postCam || !this.postMat) return;
    const depthRef = this.depthRefOf(camera, opts);
    const prevClearColor = this.tmpColor;
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    try {
      this.renderIds(renderer, scene, camera, depthRef, w, h, opts.idCacheVersion);
    } finally {
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.setRenderTarget(target);
    }
    const mat = this.partMaterial(true);
    this.setPartUniforms(mat, renderer, camera, opts, lineArt, depthRef, h);
    this.postMesh!.material = mat;
    renderer.autoClear = false;
    try {
      renderer.render(this.postScene, this.postCam);
    } finally {
      renderer.autoClear = prevAutoClear;
    }
  }

  dispose(): void {
    this.colorRT?.dispose();
    this.depthTex?.dispose();
    this.normalRT?.dispose();
    this.normalOverrideMat?.dispose();
    this.idMat?.dispose();
    this.partMat?.dispose();
    this.overlayMat?.dispose();
    this.postMesh?.geometry.dispose();
    this.postMat?.dispose();
    this.colorRT = null;
    this.depthTex = null;
    this.normalRT = null;
    this.normalOverrideMat = null;
    this.idMat = null;
    this.partMat = null;
    this.overlayMat = null;
    this.postMesh = null;
    this.postMat = null;
    this.postScene = null;
    this.postCam = null;
    this.idCacheValid = false;
  }
}
