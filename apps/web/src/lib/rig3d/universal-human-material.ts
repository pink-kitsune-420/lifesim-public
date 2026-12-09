import * as THREE from 'three';
import { hexToRgb, mixHex, type CharacterRamps } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile } from './style-profile';

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function makeProceduralTexture(
  w: number,
  h: number,
  fallbackHex: string,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = 1,
): THREE.Texture {
  if (typeof document === 'undefined') {
    const rgb = hexToRgb(fallbackHex);
    const dt = new THREE.DataTexture(new Uint8Array([rgb.r, rgb.g, rgb.b, 255]), 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a PBR-first style-adaptive skin material (MeshStandardMaterial + custom subsurface/rim/cel hook).
 * Native MeshStandardMaterial ensures clean ACESFilmic IBL lighting and direct baseColorTexture GLB export.
 */
export function createUniversalSkinMaterial(
  skinMap: THREE.Texture,
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
): THREE.MeshStandardMaterial {
  const roughness = clamp(lerp(0.58, 0.42, profile.stylization), 0.34, 0.72);
  const mat = new THREE.MeshStandardMaterial({
    map: skinMap,
    roughness,
    metalness: 0.0,
    envMapIntensity: lerp(0.28, 0.16, profile.celMix),
    side: THREE.FrontSide,
  });

  const subColor = new THREE.Color(ramps.skin.subsurface);
  const shadowColor = new THREE.Color(ramps.skin.shadowCore);
  const rimColor = new THREE.Color(render.rimColor || '#fff2e4');
  const sssStrength = lerp(0.28, 0.14, profile.celMix);
  const celMix = render.cel ? 0.58 : profile.celMix * 0.36;
  const rimStrength = clamp(render.rimLight * 0.22, 0.04, 0.28);

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSubsurfaceColor = { value: subColor };
    shader.uniforms.uShadowColor = { value: shadowColor };
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.uniforms.uCelMix = { value: celMix };
    shader.uniforms.uRimStrength = { value: rimStrength };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSubsurfaceColor;
        uniform vec3 uShadowColor;
        uniform vec3 uRimColor;
        uniform float uSssStrength;
        uniform float uCelMix;
        uniform float uRimStrength;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 nView = normalize(vNormal);
        vec3 vDir = normalize(vViewPosition);
        float ndv = clamp(dot(nView, vDir), 0.0, 1.0);
        // Subtle warm subsurface bounce along grazing terminator
        float wrapRim = pow(1.0 - ndv, 2.2);
        gl_FragColor.rgb += uSubsurfaceColor * (wrapRim * uSssStrength * 0.32);
        // Distinct art-style shadow response (crisp cel step for anime cel vs smooth sculptural gradient for realism)
        if (uCelMix > 0.01) {
          float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          float celBand = smoothstep(0.26, 0.34, lum);
          vec3 cooled = mix(gl_FragColor.rgb * 0.84, uShadowColor * 1.15, 0.22);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(cooled, gl_FragColor.rgb * 1.05, celBand), uCelMix);
        }
        // Soft directional rim accent
        float rimBand = smoothstep(0.58, 0.94, 1.0 - ndv);
        gl_FragColor.rgb += uRimColor * (rimBand * uRimStrength);
        #include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `universal-skin-v2-${celMix.toFixed(2)}`;
  return mat;
}

/** Paint a 512x512 realistic layered eyeball texture centered at (0.5, 0.5). */
export function paintUniversalEyeCanvas(
  canvas: HTMLCanvasElement,
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
): HTMLCanvasElement {
  const S = 512;
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const cx = S * 0.5;
  const cy = S * 0.5;
  const maxR = S * 0.5;

  // 1. Creamy off-white sclera (never sterile pure #ffffff) + subtle outer warmth
  const scleraGrad = ctx.createRadialGradient(cx, cy, maxR * 0.25, cx, cy, maxR);
  scleraGrad.addColorStop(0, '#f4efea');
  scleraGrad.addColorStop(0.68, '#ebe3dc');
  scleraGrad.addColorStop(1, '#d3bab4');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, S, S);

  // Subtle sclera micro-capillary warmth around periphery
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.strokeStyle = '#c88080';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + 0.18;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * maxR * 0.96, cy + Math.sin(ang) * maxR * 0.96);
    ctx.quadraticCurveTo(
      cx + Math.cos(ang + 0.08) * maxR * 0.78,
      cy + Math.sin(ang + 0.08) * maxR * 0.78,
      cx + Math.cos(ang - 0.05) * maxR * 0.62,
      cy + Math.sin(ang - 0.05) * maxR * 0.62,
    );
    ctx.stroke();
  }
  ctx.restore();

  const irisR = maxR * clamp(profile.irisRadiusRatio, 0.34, 0.62);
  const pupilR = irisR * lerp(0.36, 0.42, profile.stylization);

  // 2. Soft limbal ring + layered iris fill
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.03, 0, Math.PI * 2);
  ctx.clip();

  const irisGrad = ctx.createRadialGradient(cx, cy + irisR * 0.14, pupilR * 0.85, cx, cy, irisR);
  irisGrad.addColorStop(0, mixHex(ramps.iris.mid, '#a8844c', 0.22)); // warm collarette ring
  irisGrad.addColorStop(0.38, ramps.iris.mid);
  irisGrad.addColorStop(0.76, ramps.iris.bounceBottom);
  irisGrad.addColorStop(0.92, mixHex(ramps.iris.darkTop, ramps.iris.limbal, profile.limbalStrength * 0.55));
  irisGrad.addColorStop(1, ramps.iris.limbal);
  ctx.fillStyle = irisGrad;
  ctx.fillRect(cx - irisR * 1.05, cy - irisR * 1.05, irisR * 2.1, irisR * 2.1);

  // Radial iris crypt fibers
  const strandCount = 64;
  for (let i = 0; i < strandCount; i++) {
    const a = (i / strandCount) * Math.PI * 2;
    const jitter = ((i * 73) % 19) / 19;
    ctx.strokeStyle = i % 2 === 0 ? ramps.iris.bounceBottom : ramps.iris.darkTop;
    ctx.globalAlpha = 0.14 + jitter * 0.22;
    ctx.lineWidth = 1.2 + jitter * 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (pupilR * 1.05), cy + Math.sin(a) * (pupilR * 1.05));
    ctx.lineTo(cx + Math.cos(a + 0.02) * (irisR * 0.92), cy + Math.sin(a + 0.02) * (irisR * 0.92));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Crisp limbal ring soften
  const limbal = ctx.createRadialGradient(cx, cy, irisR * 0.84, cx, cy, irisR * 1.02);
  limbal.addColorStop(0, 'rgba(10, 12, 20, 0)');
  limbal.addColorStop(0.65, `rgba(12, 14, 22, ${0.42 * profile.limbalStrength})`);
  limbal.addColorStop(1, 'rgba(12, 14, 22, 0.72)');
  ctx.fillStyle = limbal;
  ctx.fillRect(cx - irisR * 1.05, cy - irisR * 1.05, irisR * 2.1, irisR * 2.1);

  // 3. Deep pupil
  const pupilGrad = ctx.createRadialGradient(cx, cy, pupilR * 0.65, cx, cy, pupilR);
  pupilGrad.addColorStop(0, ramps.iris.pupil);
  pupilGrad.addColorStop(0.85, '#0c0e16');
  pupilGrad.addColorStop(1, 'rgba(12,14,22,0)');
  ctx.fillStyle = pupilGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, pupilR * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Soft lower-iris caustic glow (luminous depth without flat sticker look)
  const lowerBounce = ctx.createRadialGradient(cx, cy + irisR * 0.36, 0, cx, cy + irisR * 0.36, irisR * 0.56);
  lowerBounce.addColorStop(0, ramps.iris.bounceBottom);
  lowerBounce.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = lerp(0.18, 0.42, profile.stylization);
  ctx.fillStyle = lowerBounce;
  ctx.beginPath();
  ctx.arc(cx, cy + irisR * 0.32, irisR * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();

  // 4. Subtle upper-eyelid ambient occlusion across upper eyeball
  const lidAO = ctx.createLinearGradient(0, cy - maxR * 0.55, 0, cy + maxR * 0.12);
  lidAO.addColorStop(0, 'rgba(22, 15, 20, 0.42)');
  lidAO.addColorStop(0.45, 'rgba(26, 18, 22, 0.16)');
  lidAO.addColorStop(1, 'rgba(26, 18, 22, 0)');
  ctx.fillStyle = lidAO;
  ctx.fillRect(0, 0, S, S);

  // 5. Crisp studio catchlight accent (complements live 3D PBR corneal clearcoat highlight)
  const catchAlpha = clamp(render.catchlights * 0.55 * profile.catchlightStrength, 0.16, 0.72);
  ctx.fillStyle = `rgba(255, 252, 248, ${catchAlpha})`;
  ctx.beginPath();
  ctx.ellipse(cx - irisR * 0.34, cy - irisR * 0.34, irisR * 0.15, irisR * 0.11, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 252, 248, ${catchAlpha * 0.55})`;
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.28, cy + irisR * 0.26, irisR * 0.055, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

export function createPbrEyeMaterial(
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const map = makeProceduralTexture(512, 512, ramps.iris.mid, (ctx, w) => {
    const tmp = ctx.canvas;
    paintUniversalEyeCanvas(tmp, ramps, render, profile);
    void w;
  });
  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.06,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 0.9,
    envMapIntensity: 1.05,
  });
  return { material, map };
}

/** Procedural tapered-strand alpha eyelash material (v=0 root -> v=1 feathery tips). */
export function createEyelashMaterial(lashHex: string, render: ArtStyleRender): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const map = makeProceduralTexture(256, 128, lashHex, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    const rootCol = mixHex(lashHex, '#140f12', 0.65);
    const band = ctx.createLinearGradient(0, H, 0, H * 0.65);
    band.addColorStop(0, rootCol);
    band.addColorStop(1, 'rgba(20, 15, 18, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, H * 0.65, W, H * 0.35);

    const wisps = 44;
    for (let i = 0; i < wisps; i++) {
      const t = i / (wisps - 1);
      const x0 = 6 + t * (W - 12);
      const hFrac = 0.45 + 0.42 * Math.sin(t * Math.PI) + (t > 0.55 ? 0.12 : 0);
      const yTip = H * (1 - clamp(hFrac * (0.68 + render.lashes * 0.36), 0.25, 0.95));
      const curveX = x0 + (t - 0.35) * 14;
      const g = ctx.createLinearGradient(x0, H, curveX, yTip);
      g.addColorStop(0, rootCol);
      g.addColorStop(0.7, rootCol);
      g.addColorStop(1, 'rgba(20, 15, 18, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = lerp(2.6, 1.4, render.lashes < 0.4 ? 0.5 : 0);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, H);
      ctx.quadraticCurveTo(x0 + (t - 0.4) * 5, (H + yTip) * 0.55, curveX, yTip);
      ctx.stroke();
    }
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    alphaTest: 0.14,
    roughness: 0.64,
    metalness: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  return { material, map };
}

/** Procedural anisotropic fiber hair material (MeshStandardMaterial + vertical strand canvas map + specular sheen). */
export function createUniversalHairMaterial(
  ramps: CharacterRamps,
  render: ArtStyleRender,
  profile: RigStyleProfile,
): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const map = makeProceduralTexture(512, 512, ramps.hair.base, (ctx, S) => {
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, ramps.hair.deepShade);
    g.addColorStop(0.22, ramps.hair.midShade);
    g.addColorStop(0.55, ramps.hair.base);
    g.addColorStop(0.84, ramps.hair.sheen);
    g.addColorStop(1, ramps.hair.midShade);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    const strandAlpha = clamp(0.16 + render.hairStrands * 0.24, 0.1, 0.45);
    for (let i = 0; i < 420; i++) {
      const x = (i / 420) * S;
      const hash = ((i * 197 + 31) % 37) / 37;
      ctx.strokeStyle = i % 3 === 0 ? ramps.hair.specular : ramps.hair.deepShade;
      ctx.globalAlpha = strandAlpha * (0.4 + hash * 0.6);
      ctx.lineWidth = 1.0 + hash * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (hash - 0.5) * 8, S * 0.33, x - (hash - 0.5) * 8, S * 0.66, x, S);
      ctx.stroke();
    }

    if (render.hairSheen > 0.25) {
      const sg = ctx.createLinearGradient(0, S * 0.28, 0, S * 0.46);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, ramps.hair.specular);
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = clamp(render.hairSheen * 0.22, 0.05, 0.25);
      ctx.fillStyle = sg;
      ctx.fillRect(0, S * 0.28, S, S * 0.18);
    }
    ctx.globalAlpha = 1;
  });
  const material = new THREE.MeshStandardMaterial({
    map,
    roughness: clamp(lerp(0.46, 0.28, render.hairSheen) + (1 - profile.stylization) * 0.05, 0.22, 0.62),
    metalness: 0.04,
    envMapIntensity: 0.72,
    side: THREE.DoubleSide,
  });
  return { material, map };
}

export type ClothingFabricKind = 'cotton' | 'fleece' | 'knit' | 'denim' | 'leather' | 'silk';

/** Procedural woven/knit fabric material with native CanvasTexture map for realistic cloth response & GLB export. */
export function createClothingMaterial(
  hex: string,
  fabricKind: ClothingFabricKind,
  render: ArtStyleRender,
): { material: THREE.MeshStandardMaterial; map: THREE.Texture } {
  const repeat = fabricKind === 'leather' ? 1 : 3;
  const map = makeProceduralTexture(
    256,
    256,
    hex,
    (ctx, S) => {
      ctx.fillStyle = hex;
      ctx.fillRect(0, 0, S, S);
      const dark = mixHex(hex, '#0c1018', 0.22);
      const light = mixHex(hex, '#ffffff', 0.14);

      if (fabricKind === 'denim' || fabricKind === 'cotton' || fabricKind === 'knit') {
        const step = fabricKind === 'knit' ? 6 : 4;
        ctx.globalAlpha = fabricKind === 'denim' ? 0.14 : 0.08;
        for (let y = 0; y < S; y += step) {
          ctx.fillStyle = (y / step) % 2 === 0 ? dark : light;
          ctx.fillRect(0, y, S, 1);
        }
        for (let x = 0; x < S; x += step) {
          ctx.fillStyle = (x / step) % 2 === 0 ? light : dark;
          ctx.fillRect(x, 0, 1, S);
        }
        if (fabricKind === 'denim') {
          ctx.strokeStyle = dark;
          ctx.globalAlpha = 0.09;
          for (let d = -S; d < S * 2; d += 8) {
            ctx.beginPath();
            ctx.moveTo(d, 0);
            ctx.lineTo(d + S, S);
            ctx.stroke();
          }
        }
      } else if (fabricKind === 'fleece') {
        for (let i = 0; i < 650; i++) {
          const px = (i * 97) % S;
          const py = (i * 53) % S;
          ctx.fillStyle = i % 2 === 0 ? light : dark;
          ctx.globalAlpha = 0.07;
          ctx.fillRect(px, py, 2, 2);
        }
      } else if (fabricKind === 'leather') {
        ctx.globalAlpha = 0.1;
        for (let i = 0; i < 420; i++) {
          const px = (i * 61) % S;
          const py = (i * 89) % S;
          ctx.fillStyle = i % 3 === 0 ? light : dark;
          ctx.fillRect(px, py, 3, 2);
        }
      }
      ctx.globalAlpha = 1;
    },
    repeat,
  );
  const roughness = fabricKind === 'leather' ? 0.42 : fabricKind === 'silk' ? 0.36 : fabricKind === 'denim' ? 0.86 : 0.82 - (render.cel ? 0.08 : 0);

  const material = new THREE.MeshStandardMaterial({
    map,
    roughness,
    metalness: fabricKind === 'leather' ? 0.05 : 0.0,
    envMapIntensity: fabricKind === 'leather' ? 0.68 : 0.36,
    side: THREE.DoubleSide,
  });
  return { material, map };
}

export function createTeethMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ebe4d6'),
    roughness: 0.28,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
}
