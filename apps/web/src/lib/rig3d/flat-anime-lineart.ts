import * as THREE from 'three';

export interface FlatAnimeLineartOptions {
  inkColor: THREE.Color;
  inkGain: number;
  enableCreaseLines?: boolean;
}

const POST_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const POST_FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;

uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tNormal;
uniform vec2 uTexel;
uniform vec3 uInkColor;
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

  gl_FragColor = baseCol;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function isTranslucentOverlay(obj: THREE.Object3D): boolean {
  const mat = (obj as THREE.Mesh).material;
  if (!mat) return false;
  const list = Array.isArray(mat) ? mat : [mat];
  return list.every((m) => !!m && m.transparent && m.opacity < 0.45 && !((m as THREE.Material & { alphaTest?: number }).alphaTest && m.alphaTest > 0.1));
}

/**
 * Two-pass orthographic WebGL composite adding depth-step overlap lines and
 * concave anatomical crease ink on top of the inverted-hull silhouette pass.
 */
export class FlatAnimeLineartPass {
  private colorRT: THREE.WebGLRenderTarget | null = null;
  private depthTex: THREE.DepthTexture | null = null;
  private normalRT: THREE.WebGLRenderTarget | null = null;
  private normalOverrideMat: THREE.MeshNormalMaterial | null = null;
  private postScene: THREE.Scene | null = null;
  private postCam: THREE.OrthographicCamera | null = null;
  private postMat: THREE.ShaderMaterial | null = null;
  private postMesh: THREE.Mesh | null = null;
  private width = 0;
  private height = 0;
  private disabled = false;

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

      this.colorRT = colorRT;
      this.depthTex = depthTex;
      this.normalRT = normalRT;
      this.width = w;
      this.height = h;
      return true;
    } catch {
      this.disabled = true;
      return false;
    }
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    orthoCam: THREE.OrthographicCamera,
    opts: FlatAnimeLineartOptions,
  ): void {
    const drawingSize = new THREE.Vector2();
    if (typeof renderer.getDrawingBufferSize === 'function') {
      renderer.getDrawingBufferSize(drawingSize);
    }
    const w = Math.max(0, Math.round(drawingSize.x));
    const h = Math.max(0, Math.round(drawingSize.y));

    if (w < 2 || h < 2 || !this.ensureTargets(renderer, w, h) || !this.colorRT || !this.normalRT || !this.postScene || !this.postCam || !this.postMat) {
      renderer.render(scene, orthoCam);
      return;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevClearColor = new THREE.Color();
    const prevClearAlpha = typeof renderer.getClearAlpha === 'function' ? renderer.getClearAlpha() : 1;
    if (typeof renderer.getClearColor === 'function') {
      renderer.getClearColor(prevClearColor);
    }

    const hiddenForNormal: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
    try {
      // 1. Color + inverted-hull silhouette pass (also captures linear depth texture).
      renderer.setRenderTarget(this.colorRT);
      renderer.clear(true, true, true);
      renderer.render(scene, orthoCam);

      // 2. View-space normal pass for concave anatomical crease lines.
      if (opts.enableCreaseLines !== false && opts.inkGain > 0.02) {
        scene.traverse((obj) => {
          if (obj.visible && (obj.userData.isOutline || obj.userData.isStageHelper || isTranslucentOverlay(obj))) {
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
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.setRenderTarget(prevTarget);
    }

    // 3. Composite linear color + depth/normal crease ink to screen with renderer tone mapping & sRGB output.
    (this.postMat.uniforms.uInkColor!.value as THREE.Color).copy(opts.inkColor);
    this.postMat.uniforms.uInkGain!.value = opts.inkGain;
    this.postMat.uniforms.uDepthSpan!.value = Math.max(0.01, orthoCam.far - orthoCam.near);
    this.postMat.uniforms.uWorldHeight!.value = Math.max(0.02, orthoCam.top - orthoCam.bottom);
    this.postMat.uniforms.uCreaseGain!.value = opts.enableCreaseLines === false ? 0.0 : 1.0;

    renderer.setRenderTarget(prevTarget);
    renderer.render(this.postScene, this.postCam);
  }

  dispose(): void {
    this.colorRT?.dispose();
    this.depthTex?.dispose();
    this.normalRT?.dispose();
    this.normalOverrideMat?.dispose();
    this.postMesh?.geometry.dispose();
    this.postMat?.dispose();
    this.colorRT = null;
    this.depthTex = null;
    this.normalRT = null;
    this.normalOverrideMat = null;
    this.postMesh = null;
    this.postMat = null;
    this.postScene = null;
    this.postCam = null;
  }
}
