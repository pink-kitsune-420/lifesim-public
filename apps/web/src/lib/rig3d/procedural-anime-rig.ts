import { sculptedHand, sculptedHead } from './sculpted-anatomy';
import * as THREE from 'three';
import {
  buildCharacterRamps,
  resolveModularHair,
  resolvePhysique,
  rigFeatureFlags,
  type HairBackId,
  type HairBangsId,
  type HairTextureId,
  type RigPalette,
  type SkeletonPose,
} from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { createAnimeToonMaterial, createOutlineMesh } from './anime-toon-material';
import { createAnimeBodyTexture, createAnimeFaceTexture, createHairStrandTexture, createJacketTexture } from './face-texture-painter';
import type { JointWorldMap, Rig3DInstance } from './rig3d-types';

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  cx?: number;
  cz?: number;
  frontBoost?: number; // extra +Z bulge
  backBoost?: number; // extra -Z glute/scapula bulge
  squareness?: number;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Build a smooth closed-ring surface with wrapped cylindrical UV (u=0.5 front +Z, u=0/1 back -Z). */
function buildSculptedLoftGeometry(rings: LoftRing[], radialSegs = 28): THREE.BufferGeometry {
  const cols = radialSegs + 1;
  const rows = rings.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const ring = rings[r]!;
    const v = rows > 1 ? r / (rows - 1) : 0;
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    const sq = ring.squareness ?? 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const phi = -Math.PI + u * Math.PI * 2; // 0 = +Z front, +-PI = -Z back
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      let lx = sinP * ring.rx;
      let lz = cosP * ring.rz;
      if (sq > 0) {
        const boxFactor = 1 + sq * Math.pow(Math.abs(sinP * cosP), 1.4) * 0.45;
        lx *= boxFactor;
        lz *= boxFactor;
      }
      if (ring.frontBoost && cosP > 0) {
        lz += ring.frontBoost * Math.pow(cosP, 1.8);
      }
      if (ring.backBoost && cosP < 0) {
        lz -= ring.backBoost * Math.pow(-cosP, 1.8);
      }

      positions.push(cx + lx, ring.y, cz + lz);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = r * cols + j;
      const b = r * cols + j + 1;
      const c = (r + 1) * cols + j;
      const d = (r + 1) * cols + j + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Build a tapered curved 3D hair ribbon strip following a CatmullRom path. */
function buildHairRibbonGeometry(pts: THREE.Vector3[], baseW: number, tipW: number, thickness = 0.008): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts);
  const segs = Math.max(14, pts.length * 2);
  const radial = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const pos = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    const upGuess = Math.abs(tangent.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const axis1 = new THREE.Vector3().crossVectors(upGuess, tangent).normalize();
    const axis2 = new THREE.Vector3().crossVectors(tangent, axis1).normalize();

    const w = baseW * (1 - t) + tipW * t;
    const th = thickness * (1 - t * 0.72);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const vx = pos.x + axis1.x * Math.cos(a) * w + axis2.x * Math.sin(a) * th;
      const vy = pos.y + axis1.y * Math.cos(a) * w + axis2.y * Math.sin(a) * th;
      const vz = pos.z + axis1.z * Math.cos(a) * w + axis2.z * Math.sin(a) * th;
      positions.push(vx, vy, vz);
      uvs.push(j / radial, 1 - t);
    }
  }

  const cols = radial + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j;
      const b = i * cols + j + 1;
      const c = (i + 1) * cols + j;
      const d = (i + 1) * cols + j + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildProceduralAnimeRig(pal: RigPalette, render: ArtStyleRender): Rig3DInstance {
  const root = new THREE.Group();
  root.name = 'lifesim_procedural_anime_rig';

  const phys =
    pal.physique ??
    resolvePhysique({
      spec: {
        bodyFatPct: pal.bodyFatPct !== undefined ? String(pal.bodyFatPct) : undefined,
        muscleTonePct: pal.muscleTonePct !== undefined ? String(pal.muscleTonePct) : undefined,
      },
      age: pal.age ?? 26,
    });
  const palWithPhys: RigPalette = { ...pal, physique: phys };

  const ramps = buildCharacterRamps(
    {
      skin: pal.skin,
      hair: pal.hair,
      eyeColor: pal.eyeColor ?? '#4f3323',
      top: pal.top,
      topAccent: pal.topAccent,
      bottom: pal.bottom,
      shoes: pal.shoes,
    },
    pal.skinUndertone,
    render,
    phys.pumpFlush,
  );

  // Dimensions (~7.2-head Modern Manhwa / Visual-Novel proportions)
  const hScale = clamp(pal.heightScale ?? 1, 0.82, 1.18);
  root.scale.setScalar(hScale);
  const bScale = clamp(pal.buildScale ?? 1, 0.78, 1.28);
  const shScale = clamp(pal.shoulderScale ?? 1, 0.84, 1.24);
  const hpScale = clamp(pal.hipScale ?? 1, 0.84, 1.24);
  const wScale = clamp(pal.waistScale ?? 1, 0.8, 1.26);
  const chScale = clamp(pal.chestScale ?? 1, 0.82, 1.28);
  const aScale = clamp(pal.armScale ?? 1, 0.8, 1.3);
  const tScale = clamp(pal.thighScale ?? 1, 0.82, 1.3);
  const tLen = clamp(pal.torsoLenScale ?? 1, 0.86, 1.14);
  const lLen = clamp(pal.legLenScale ?? 1, 0.86, 1.14);
  const headScale = clamp(pal.headScale ?? 1, 0.86, 1.14);

  const soft = phys.softness;
  const reg = phys.regions;
  const isUnclothed = pal.dressState === 'uncensored';
  const isBasewear = pal.dressState === 'basewear';
  const topStyle = isUnclothed ? 'none' : isBasewear ? 'tank' : (pal.topStyle ?? 'tee');
  const bottomStyle = isUnclothed ? 'none' : isBasewear ? 'shorts' : (pal.bottomStyle ?? 'jeans');
  const shoeStyle = isUnclothed ? 'barefoot' : (pal.shoeStyle ?? 'sneakers');

  const totalHeight = 1.68;
  const hipY = totalHeight * 0.515 * lLen;
  const torsoH = totalHeight * 0.305 * tLen;
  const neckLen = totalHeight * 0.036;
  const headH = (totalHeight / 7.2) * headScale;
  const headR = headH * 0.415;

  const thighLen = hipY * 0.485;
  const shinLen = hipY * 0.465;
  const upperArmLen = torsoH * 0.52;
  const forearmLen = torsoH * 0.46;

  // Anatomical radii modulated by presets + 14-zone hypertrophy
  const shoulderHalf = (0.145 * shScale * bScale + reg.delts * 0.022) * (1 + reg.trapsLats * 0.06);
  const waistRx = (0.095 * wScale * bScale + soft * 0.018) * (1 - reg.waistTaper * 0.06);
  const waistRz = 0.072 * wScale * bScale + soft * 0.015;
  const hipRx = 0.132 * hpScale * bScale + soft * 0.02 + reg.glutes * 0.014;
  const hipRz = 0.088 * hpScale * bScale + soft * 0.016 + reg.glutes * 0.018;
  const armTopR = 0.038 * bScale * aScale * (1 + reg.biceps * 0.32 + reg.triceps * 0.24 + reg.delts * 0.16 + soft * 0.1);
  const elbowR = 0.028 * bScale * aScale * (1 + reg.forearms * 0.22);
  const wristR = 0.021 * bScale;
  const thighTopR = 0.066 * bScale * tScale * ((hpScale - 1) * 0.3 + 1) * (1 + reg.quads * 0.28 + reg.hamstrings * 0.16 + soft * 0.12);
  const kneeR = 0.043 * bScale * (0.75 + tScale * 0.25);
  const calfR = 0.046 * bScale * (0.75 + tScale * 0.25) * (1 + reg.calves * 0.3 + soft * 0.08);
  const ankleR = 0.028 * bScale;

  // Textures & Materials
  const faceTexOpen = createAnimeFaceTexture({ pal: palWithPhys, ramps, render, blinking: false });
  const faceTexBlink = createAnimeFaceTexture({ pal: palWithPhys, ramps, render, blinking: true });
  const bodyTex = createAnimeBodyTexture(palWithPhys, ramps, render);
  const hairTex = createHairStrandTexture(palWithPhys, render);

  const disposableTextures: THREE.Texture[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  for (const t of [faceTexOpen, faceTexBlink, bodyTex, hairTex]) {
    if (t) disposableTextures.push(t);
  }

  const outlineThick = 0.00065 + render.line * 0.001;
  const track = <T extends THREE.Mesh>(mesh: T, addOutline = true, lineColor = ramps.skin.line, thick = outlineThick): T => {
    disposableGeos.push(mesh.geometry);
    if (Array.isArray(mesh.material)) disposableMats.push(...mesh.material);
    else disposableMats.push(mesh.material);
    if (addOutline && render.line > 0.1) {
      const ol = createOutlineMesh(mesh, lineColor, thick);
      disposableMats.push(ol.material as THREE.Material);
      mesh.add(ol);
    }
    return mesh;
  };

  const skinHeadMat = createAnimeToonMaterial({
    baseColor: ramps.skin.base,
    highlightColor: ramps.skin.highlight,
    subsurfaceColor: ramps.skin.subsurface,
    shadowColor: ramps.skin.shadowCore,
    rimColor: ramps.skin.rim,
    map: faceTexOpen,
    render,
    faceNormalBlend: 0.17,
    headCenterLocal: new THREE.Vector3(0, headH * 0.42, 0),
  });

  const skinBodyMat = createAnimeToonMaterial({
    baseColor: ramps.skin.base,
    highlightColor: ramps.skin.highlight,
    subsurfaceColor: ramps.skin.subsurface,
    shadowColor: ramps.skin.shadowCore,
    rimColor: ramps.skin.rim,
    map: bodyTex,
    render,
  });

  const skinLimbMat = createAnimeToonMaterial({
    baseColor: ramps.skin.base,
    highlightColor: ramps.skin.highlight,
    subsurfaceColor: ramps.skin.subsurface,
    shadowColor: ramps.skin.shadowCore,
    rimColor: ramps.skin.rim,
    render,
  });

  const hairMat = createAnimeToonMaterial({
    baseColor: ramps.hair.base,
    highlightColor: ramps.hair.specular,
    subsurfaceColor: ramps.hair.midShade,
    shadowColor: ramps.hair.deepShade,
    rimColor: ramps.hair.sheen,
    map: hairTex,
    render,
    side: THREE.DoubleSide,
  });

  const topMat = createAnimeToonMaterial({
    baseColor: ramps.top.base,
    highlightColor: ramps.top.highlight,
    subsurfaceColor: ramps.top.shade,
    shadowColor: ramps.top.deepShade,
    rimColor: ramps.skin.rim,
    render,
    side: THREE.DoubleSide,
  });

  const topAccentMat = createAnimeToonMaterial({
    baseColor: ramps.topAccent.base,
    highlightColor: ramps.topAccent.highlight,
    subsurfaceColor: ramps.topAccent.shade,
    shadowColor: ramps.topAccent.deepShade,
    rimColor: ramps.skin.rim,
    render,
    side: THREE.DoubleSide,
  });

  const bottomMat = createAnimeToonMaterial({
    baseColor: ramps.bottom.base,
    highlightColor: ramps.bottom.highlight,
    subsurfaceColor: ramps.bottom.shade,
    shadowColor: ramps.bottom.deepShade,
    rimColor: ramps.skin.rim,
    render,
    side: THREE.DoubleSide,
  });

  const shoeMat = createAnimeToonMaterial({
    baseColor: ramps.shoes.base,
    highlightColor: ramps.shoes.highlight,
    subsurfaceColor: ramps.shoes.shade,
    shadowColor: ramps.shoes.deepShade,
    rimColor: ramps.skin.rim,
    render,
  });

  // Bone Hierarchy (mirrors VRM Humanoid Bone layout)
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, hipY, 0);
  root.add(hips);

  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.position.set(0, torsoH * 0.36, 0);
  hips.add(spine);

  const chest = new THREE.Group();
  chest.name = 'chest';
  chest.position.set(0, torsoH * 0.44, 0);
  spine.add(chest);

  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0, torsoH * 0.24, 0);
  chest.add(neck);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, neckLen, 0);
  neck.add(head);

  // Anatomical Torso Mesh anchored in hips space (smooth continuous hourglass/V-taper/bust)
  const chestBustFront =
    pal.chestStyle === 'developed' ? 0.044 * chScale : pal.chestStyle === 'subtle' ? 0.026 * chScale : 0.012 * (1 + reg.pecMass * 0.8);
  const chestLatW = shoulderHalf * 0.9 + reg.trapsLats * 0.025;
  const torsoMesh = new THREE.Mesh(
    buildSculptedLoftGeometry([
      { y: -0.055, rx: hipRx * 0.65, rz: hipRz * 0.72 },
      { y: -0.015, rx: hipRx * 0.96, rz: hipRz * 0.96, backBoost: 0.014 + reg.glutes * 0.02 },
      { y: torsoH * 0.14, rx: hipRx * 0.98, rz: hipRz * 0.95, backBoost: 0.01 + reg.glutes * 0.016 },
      { y: torsoH * 0.38, rx: waistRx, rz: waistRz, cz: 0.005 },
      { y: torsoH * 0.62, rx: chestLatW * 0.84, rz: 0.088 * bScale + soft * 0.012, frontBoost: chestBustFront * 0.65 },
      { y: torsoH * 0.78, rx: chestLatW * 0.98, rz: 0.092 * bScale, frontBoost: chestBustFront, backBoost: 0.012 + reg.trapsLats * 0.01 },
      { y: torsoH * 0.96, rx: shoulderHalf * 0.92, rz: 0.072 * bScale },
      { y: torsoH * 1.03, rx: 0.042 * bScale * (1 + reg.trapsLats * 0.16), rz: 0.042 * bScale },
    ]),
    skinBodyMat,
  );
  torsoMesh.name = 'torso_skin';
  hips.add(track(torsoMesh, true, ramps.skin.line));

  // Tapered Neck + Collarbone Shelf
  const neckR = 0.039 * bScale * (1 + reg.trapsLats * 0.18);
  // Sculpted Anime Head Mesh + Ears + Earrings + Glasses
  const headMesh = new THREE.Mesh(sculptedHead(palWithPhys, headH, headR, neckLen, neckR, soft, render.eyeScale), skinHeadMat);
  headMesh.name = 'head_skin';
  head.add(track(headMesh, false));

  const feat = rigFeatureFlags(pal);
  if (feat.earrings !== 'none') {
    const ringMat = createAnimeToonMaterial({ baseColor: '#ecc358', highlightColor: '#fff0a8', shadowColor: '#b38221', render });
    const gE = feat.earrings === 'hoops' ? new THREE.TorusGeometry(headR * 0.095, 0.0028, 8, 18) : new THREE.SphereGeometry(headR * 0.042, 8, 8);
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(gE.clone(), ringMat);
      m.position.set(side * headR * 0.96, headH * (feat.earrings === 'hoops' ? 0.23 : 0.28), -headR * 0.04);
      m.rotation.y = Math.PI * 0.5;
      head.add(track(m, false));
    }
    gE.dispose();
  }

  // Modular Glasses
  if (feat.glasses !== 'none') {
    const isSunglass = feat.glasses === 'sunglasses';
    const frameMat = createAnimeToonMaterial({
      side: THREE.DoubleSide,
      baseColor: feat.glasses === 'round' ? '#d4b872' : feat.glasses === 'cat-eye' ? '#d97706' : '#1b1f2a',
      highlightColor: '#e2e8f0',
      shadowColor: '#0f172a',
      render,
    });
    const lensMat = new THREE.MeshBasicMaterial({
      color: isSunglass ? '#111827' : '#dbeafe',
      transparent: true,
      opacity: isSunglass ? 0.82 : 0.09,
      depthWrite: false,
    });
    const lensW = headR * 0.31;
    const gY = headH * 0.418;
    const gZ = headR * 1.1;
    const curve = (pts: THREE.Vector3[], radius: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, radius, 8, false);
    for (const side of [-1, 1]) {
      const gx = side * headR * 0.38;
      const round = feat.glasses === 'round' || feat.glasses === 'cat-eye';
      const lensH = lensW * (round ? 0.94 : 0.72);
      const outline: THREE.Vector2[] = [];
      // Superellipses yield a rounded rectangle or oval with the same optical centre.
      for (let j = 0; j < 64; j++) {
        const a = (j / 64) * 2 * Math.PI;
        const extent = (v: number) => Math.sign(v) * Math.abs(v) ** (round ? 1 : 0.5);
        outline.push(new THREE.Vector2(lensW * extent(Math.cos(a)), lensH * extent(Math.sin(a))));
      }
      const rim = new THREE.Shape(outline);
      rim.holes.push(new THREE.Path(outline.map((p) => p.clone().multiplyScalar(0.91)).reverse()));
      const fm = new THREE.Mesh(new THREE.ShapeGeometry(rim), frameMat);
      const lm = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(outline)), lensMat);
      fm.position.set(gx, gY, gZ);
      fm.rotation.y = side * 0.28;
      lm.position.copy(fm.position);
      lm.position.z -= 0.00045;
      lm.rotation.copy(fm.rotation);
      head.add(track(fm, false), track(lm, false));
      const arm = new THREE.Mesh(
        curve(
          [
            new THREE.Vector3(gx + side * lensW * 0.96, gY, gZ - lensW * 0.27),
            new THREE.Vector3(side * headR * 0.93, gY + 0.001, headR * 0.55),
            new THREE.Vector3(side * headR, gY - 0.002, -headR * 0.06),
          ],
          0.0014,
        ),
        frameMat,
      );
      head.add(track(arm, false));
    }
    const bridge = new THREE.Mesh(
      curve(
        [
          new THREE.Vector3(-headR * 0.09, gY, gZ + 0.007),
          new THREE.Vector3(0, gY + 0.003, gZ + 0.009),
          new THREE.Vector3(headR * 0.09, gY, gZ + 0.007),
        ],
        0.0015,
      ),
      frameMat,
    );
    head.add(track(bridge, false));
  }

  // Modular 3D Anime Hair (hairBangs x hairBack x hairTexture) — covers crown + sides + back cleanly at 360°
  const modHair = resolveModularHair({
    hairStyle: pal.hairStyle,
    hairBangs: pal.hairBangs as HairBangsId | undefined,
    hairBack: pal.hairBack as HairBackId | undefined,
    hairTexture: pal.hairTexture as HairTextureId | undefined,
  });
  const buildHairSystem = (bangs: HairBangsId, back: HairBackId) => {
    const hairGroup = new THREE.Group();
    hairGroup.name = 'hair_group';
    const crownR = headR * 1.06;

    // Continuous section from the part over the crown to the tips. Each meridian
    // follows the skull before falling away at the temples and nape.
    const fall: Record<HairBackId, number> = {
      buzz: 0.02,
      cropped: 0.16,
      'chin-bob': 0.44,
      shoulder: 0.83,
      'mid-back': 1.5,
      'waist-long': 2.28,
      'half-up': 1.24,
      'top-bun': 0.12,
      'low-ponytail': 0.15,
      'twin-braids': 0.14,
    };
    const fringe: Record<HairBangsId, number> = {
      none: 0.69,
      'pushed-back': 0.72,
      parted: 0.55,
      curtain: 0.52,
      'side-swept': 0.53,
      wispy: 0.56,
      blunt: 0.54,
    };
    if (back === 'buzz') {
      const scalp = new THREE.Mesh(sculptedHead(palWithPhys, headH, headR, neckLen, neckR, soft, render.eyeScale, true), hairMat);
      scalp.name = 'hair_cap';
      hairGroup.add(track(scalp, true, ramps.hair.line, outlineThick * 0.55));
      head.add(hairGroup);
      return;
    }
    const rows = 32,
      sectors = 160;
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    const texture = modHair.hairTexture;
    const wave = { straight: 0.012, wavy: 0.048, curly: 0.1, coily: 0.15 }[texture];
    for (let r = 0; r <= rows; r++) {
      const t = r / rows; // crown to tip
      for (let j = 0; j <= sectors; j++) {
        const u = j / sectors,
          phi = (u - 0.5) * 2 * Math.PI;
        const angle = Math.abs(phi);
        const temple = THREE.MathUtils.smoothstep(angle, 0.7, 1.45);
        const part = bangs === 'side-swept' ? -0.56 : 0.1;
        const parted = ['parted', 'curtain', 'side-swept'].includes(bangs);
        const hairline = fringe[bangs] + (parted ? 0.16 * Math.exp(-((phi - part) ** 2) / 0.1) : 0);
        const strand = phi * 14 + 1.8 * Math.sin(3 * phi);
        const tips = 0.018 * Math.cos(strand) + 0.026 * Math.sin(6 * phi + 0.7) + 0.035 * Math.sin(3 * phi);
        const sideLift = 0.12 * Math.exp(-((angle - 1.5) ** 2) / 0.22);
        // A cropped cut follows the ear and leaves a short sideburn in front.
        const earArch = back === 'cropped' ? 0.245 * Math.exp(-((angle - 1.72) ** 2) / 0.13) : 0;
        const wisp = (0.5 + 0.5 * Math.cos(17 * phi + 2.5 * Math.sin(3 * phi))) ** 3;
        const sweptFringe = bangs === 'wispy' ? 0.047 * Math.sin(phi * 2.6 - 0.45) - 0.036 * wisp + 0.022 : 0;
        const hem =
          THREE.MathUtils.lerp(hairline + sweptFringe, 0.29 - fall[back] + sideLift + earArch, temple) + tips * (back === 'cropped' ? 0.55 : 1);
        const equator = 0.44,
          rise = 0.52;
        const arc = Math.acos(clamp((hem - equator) / rise, 0, 1));
        const drape = Math.max(0, equator - hem);
        const path = (arc + drape / rise) * t;
        const theta = Math.min(arc, path);
        const below = Math.max(0, path - arc) * rise;
        const dropT = drape > 0 ? below / drape : 0;
        const sweep = (bangs === 'blunt' ? 0.18 : 0.88) * Math.sin(theta) * (1 - t) + wave * Math.sin(phi * 3 + below * 7) * dropT;
        const comb = bangs === 'wispy' ? -0.18 * t ** 3 * (1 - temple) : 0;
        const a = phi + sweep + comb;
        const lock = Math.cos(strand + sweep * 7 + below * (texture === 'coily' ? 26 : 9));
        const corrugation = (0.022 + wave * 0.48) * lock;
        const radius = Math.sin(theta) * (1 + corrugation + 0.065 * Math.sin(dropT * Math.PI) - 0.12 * dropT ** 3);
        const fullness = 1.12 + wave * 0.42 - (back === 'cropped' ? 0.055 * temple * Math.sin(theta) : 0);
        const x = headR * (Math.sin(a) * radius * fullness + part * 0.2 * Math.cos(theta) ** 3);
        // The occiput curves back toward the neck below the equator.
        const napeTuck = back === 'cropped' ? THREE.MathUtils.smoothstep(-Math.cos(a), 0.02, 0.92) * (0.11 * Math.sin(theta) ** 2 + 1.36 * below) : 0;
        const z = headR * (Math.cos(a) * radius * (fullness + 0.07) - 0.055 - 0.72 * Math.min(below, 0.86) * temple + napeTuck);
        positions.push(x, headH * (equator + rise * Math.cos(theta) - below), z);
        uvs.push(u, 1 - t);
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let j = 0; j < sectors; j++) {
        const a = r * (sectors + 1) + j,
          b = a + sectors + 1;
        if (r > 0) indices.push(a, b, a + 1);
        indices.push(a + 1, b, b + 1);
      }
    }
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    capGeo.setIndex(indices);
    capGeo.computeVertexNormals();
    const scalp = new THREE.Mesh(capGeo, hairMat);
    scalp.name = 'hair_cap';
    hairGroup.add(track(scalp, true, ramps.hair.line, outlineThick * 0.65));

    // Back / Length Volume
    if (back === 'top-bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.42, 18, 14), hairMat);
      bun.position.set(0, headH * 0.96, -headR * 0.25);
      hairGroup.add(track(bun, true, ramps.hair.line, outlineThick * 0.85));
    } else if (back === 'low-ponytail') {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.16, 0.006, 8, 14), topAccentMat);
      tie.position.set(0, headH * 0.2, -crownR * 0.98);
      hairGroup.add(track(tie, false));
      const tail = new THREE.Mesh(
        buildHairRibbonGeometry(
          [
            new THREE.Vector3(0, headH * 0.2, -crownR * 0.98),
            new THREE.Vector3(0, headH * 0.02, -crownR * 1.38),
            new THREE.Vector3(0, -headH * 0.85, -crownR * 1.48),
            new THREE.Vector3(0, -headH * 1.55, -crownR * 1.25),
          ],
          headR * 0.44,
          headR * 0.14,
          0.024,
        ),
        hairMat,
      );
      hairGroup.add(track(tail, true, ramps.hair.line, outlineThick * 0.8));
    } else if (back === 'twin-braids') {
      for (const side of [-1, 1]) {
        for (let cord = 0; cord < 3; cord++) {
          const points = Array.from({ length: 37 }, (_, step) => {
            const t = step / 36;
            const angle = (cord * Math.PI * 2) / 3 + t * Math.PI * 7;
            const taper = 1 - t * 0.52;
            return new THREE.Vector3(
              headR * (side * (0.86 + 0.2 * Math.sin(t * Math.PI)) + 0.12 * taper * Math.cos(angle)),
              headH * (0.29 - 1.22 * t),
              headR * (-0.54 + 1.45 * t + 0.11 * taper * Math.sin(angle)),
            );
          });
          const braid = new THREE.Mesh(buildHairRibbonGeometry(points, headR * 0.12, headR * 0.058, headR * 0.11), hairMat);
          hairGroup.add(track(braid, false));
        }
      }
    }

    head.add(hairGroup);
  };
  buildHairSystem(modHair.hairBangs, modHair.hairBack);

  // Layered Silhouette-Breaking Torso Clothing
  if (topStyle !== 'none') {
    const ease = topStyle === 'hoodie' || topStyle === 'sweater' || topStyle === 'jacket' ? 0.013 : 0.0065;
    const isDress = topStyle === 'dress';
    const topRings: LoftRing[] = [
      ...(isDress
        ? [
            { y: -thighLen * 0.74, rx: hipRx * 1.65, rz: hipRz * 1.52 },
            { y: -thighLen * 0.35, rx: hipRx * 1.38, rz: hipRz * 1.32 },
          ]
        : []),
      { y: -0.028, rx: hipRx * 1.04 + ease, rz: hipRz * 1.02 + ease, backBoost: 0.01 + reg.glutes * 0.016 },
      { y: torsoH * 0.14, rx: hipRx * 1.02 + ease, rz: hipRz + ease, backBoost: 0.012 + reg.glutes * 0.016 },
      { y: torsoH * 0.38, rx: waistRx + ease * 0.85, rz: waistRz + ease * 0.85, cz: 0.005 },
      { y: torsoH * 0.62, rx: chestLatW * 0.85 + ease, rz: 0.092 * bScale + soft * 0.012 + ease, frontBoost: chestBustFront * 0.7 },
      {
        y: torsoH * 0.78,
        rx: chestLatW * 0.98 + ease,
        rz: 0.096 * bScale + ease,
        frontBoost: chestBustFront + 0.004,
        backBoost: 0.014 + reg.trapsLats * 0.01,
      },
      {
        y: torsoH * 0.94,
        rx: shoulderHalf * 0.94 + ease,
        rz: 0.074 * bScale + ease,
      },
    ];
    topRings.push(
      { y: torsoH * 0.967, rx: shoulderHalf * 0.94 + ease * 0.6, rz: 0.073 * bScale + ease },
      { y: torsoH * 1.025, rx: neckR * 1.55 + ease * 0.4, rz: neckR * 1.37 + ease },
      { y: torsoH * 1.04, rx: neckR * 1.23, rz: neckR * 1.22 },
    );
    const sectors = 48;
    const garment = buildSculptedLoftGeometry(topRings, sectors);
    if (topStyle === 'tank') {
      // Trim the upper shell down the side of the rib cage and scoop the
      // neckline at the front. Keep the straps on the shoulder slope.
      const pos = garment.getAttribute('position');
      const upperRow = topRings.findIndex((r) => r.y >= torsoH * 0.78);
      const profile = topRings.slice(upperRow);
      for (let col = 0; col <= sectors; col++) {
        const a = (col / sectors - 0.5) * Math.PI * 2;
        const shoulder = Math.abs(Math.sin(a));
        const top =
          torsoH * (0.944 + 0.085 * Math.exp(-(((shoulder - 0.75) / 0.17) ** 2)) - 0.12 * shoulder ** 12 - 0.045 * Math.max(0, Math.cos(a)) ** 8);
        for (let row = profile.length - 1; row > 0; row--) {
          const y = THREE.MathUtils.lerp(profile[0]!.y, top, row / (profile.length - 1));
          const hi = profile.findIndex((r) => r.y >= y);
          const lo = Math.max(0, hi - 1);
          const f = THREE.MathUtils.inverseLerp(profile[lo]!.y, profile[hi]!.y, y);
          const i = (upperRow + lo) * (sectors + 1) + col,
            j = (upperRow + hi) * (sectors + 1) + col;
          pos.setXYZ(
            (upperRow + row) * (sectors + 1) + col,
            THREE.MathUtils.lerp(pos.getX(i), pos.getX(j), f),
            y,
            THREE.MathUtils.lerp(pos.getZ(i), pos.getZ(j), f),
          );
        }
      }
      garment.computeVertexNormals();
    }
    let garmentMat = topMat;
    if (topStyle === 'jacket') {
      const map = createJacketTexture(ramps);
      if (map) {
        disposableTextures.push(map);
        garmentMat = topMat.clone();
        garmentMat.uniforms.uUseMap!.value = 1;
        garmentMat.uniforms.uMap!.value = map;
      }
    }
    const garmentMesh = new THREE.Mesh(garment, garmentMat);
    garmentMesh.name = 'torso_clothing';
    hips.add(track(garmentMesh, true, ramps.top.line, outlineThick * 0.95));

    if (topStyle === 'hoodie') {
      const hood = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.72, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), topAccentMat);
      hood.scale.set(1.02, 0.58, 0.88);
      hood.position.set(0, torsoH * 0.92, -0.068 * bScale);
      hood.rotation.x = -0.62;
      hips.add(track(hood, true, ramps.top.line, outlineThick * 0.75));
    }
  }

  // Pelvis / Skirt / Bottoms Overlay
  if (bottomStyle === 'skirt' && topStyle !== 'dress') {
    const sk = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -thighLen * 0.62, rx: hipRx * 1.52, rz: hipRz * 1.42 },
        { y: -thighLen * 0.25, rx: hipRx * 1.24, rz: hipRz * 1.2 },
        { y: 0.025, rx: hipRx * 1.06, rz: hipRz * 1.05 },
      ]),
      bottomMat,
    );
    sk.name = 'skirt_overlay';
    hips.add(track(sk, true, ramps.bottom.line, outlineThick * 0.95));
  } else if (!isUnclothed && topStyle !== 'dress') {
    const brief = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -0.068, rx: hipRx * 0.76, rz: hipRz * 0.84 },
        { y: -0.01, rx: hipRx * 1.03, rz: hipRz * 1.02 },
        { y: 0.032, rx: hipRx * 1.02, rz: hipRz * 1.01 },
      ]),
      bottomMat,
    );
    brief.name = 'pelvis_bottoms';
    hips.add(track(brief, true, ramps.bottom.line, outlineThick * 0.8));
  }

  // Sleeve Coverage
  const sleeveLenRatio =
    topStyle === 'none' || topStyle === 'tank'
      ? 0
      : topStyle === 'hoodie' || topStyle === 'jacket' || topStyle === 'sweater' || topStyle === 'button-up'
        ? 0.92
        : 0.45;
  const fullPants = ['jeans', 'joggers', 'chinos', 'trousers', 'leggings'].includes(bottomStyle);
  const shorts = bottomStyle === 'shorts';

  // Limbs Builder (Symmetric Left + Right Hierarchical Bones)
  const buildArm = (side: -1 | 1) => {
    const shName = side < 0 ? 'rShoulder' : 'lShoulder';
    const elName = side < 0 ? 'rElbow' : 'lElbow';
    const wrName = side < 0 ? 'rWrist' : 'lWrist';

    const upperArm = new THREE.Group();
    upperArm.name = shName;
    upperArm.position.set(side * (shoulderHalf * 0.92), torsoH * 0.12, 0);
    chest.add(upperArm);

    const shoulderCap = new THREE.Mesh(
      new THREE.SphereGeometry(sleeveLenRatio > 0 ? armTopR + 0.009 : armTopR * 0.95, 14, 12),
      sleeveLenRatio > 0 ? topMat : skinLimbMat,
    );
    shoulderCap.scale.set(1, 0.76, 1);
    shoulderCap.position.set(0, 0.002, 0);
    upperArm.add(track(shoulderCap, true, sleeveLenRatio > 0 ? ramps.top.line : ramps.skin.line, outlineThick * 0.72));

    const upperMesh = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -upperArmLen - 0.008, rx: elbowR, rz: elbowR },
        { y: -upperArmLen * 0.42, rx: armTopR * 0.96, rz: armTopR * 0.94 },
        { y: -0.015, rx: armTopR, rz: armTopR },
        { y: 0.015, rx: armTopR * 0.78, rz: armTopR * 0.78 },
      ]),
      skinLimbMat,
    );
    upperArm.add(track(upperMesh, true, ramps.skin.line, outlineThick * 0.85));

    const lowerArm = new THREE.Group();
    lowerArm.name = elName;
    lowerArm.position.set(0, -upperArmLen, 0);
    upperArm.add(lowerArm);

    const lowerMesh = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -forearmLen, rx: wristR, rz: wristR * 0.88 },
        { y: -forearmLen * 0.35, rx: elbowR * 1.04, rz: elbowR * 0.96 },
        { y: 0.012, rx: elbowR * 0.95, rz: elbowR * 0.95 },
      ]),
      skinLimbMat,
    );
    lowerArm.add(track(lowerMesh, true, ramps.skin.line, outlineThick * 0.82));

    if (sleeveLenRatio > 0) {
      const upDrop = upperArmLen * Math.min(1, sleeveLenRatio * 1.1);
      const slUpper = new THREE.Mesh(
        buildSculptedLoftGeometry([
          { y: -upDrop, rx: elbowR + 0.012, rz: elbowR + 0.012 },
          { y: -upDrop * 0.4, rx: armTopR + 0.011, rz: armTopR + 0.011 },
          { y: 0.016, rx: armTopR + 0.008, rz: armTopR + 0.008 },
        ]),
        topMat,
      );
      upperArm.add(track(slUpper, true, ramps.top.line, outlineThick * 0.85));

      if (sleeveLenRatio > 0.7) {
        const elbow = new THREE.Mesh(new THREE.SphereGeometry(elbowR + 0.011, 16, 12), topMat);
        lowerArm.add(track(elbow, false));
        const foreDrop = forearmLen * 0.82;
        const slLower = new THREE.Mesh(
          buildSculptedLoftGeometry([
            { y: -foreDrop, rx: wristR + 0.011, rz: wristR + 0.011 },
            { y: 0.012, rx: elbowR + 0.011, rz: elbowR + 0.011 },
          ]),
          topMat,
        );
        lowerArm.add(track(slLower, true, ramps.top.line, outlineThick * 0.85));
      }
    }

    const hand = new THREE.Group();
    hand.name = wrName;
    hand.position.set(0, -forearmLen, 0);
    lowerArm.add(hand);

    const handMesh = new THREE.Mesh(sculptedHand(bScale), skinLimbMat);
    handMesh.name = 'hand_skin';
    handMesh.scale.x = side;
    hand.add(track(handMesh, true, ramps.skin.line, outlineThick * 0.45));
    return { upperArm, lowerArm, hand };
  };

  const buildLeg = (side: -1 | 1) => {
    const hipName = side < 0 ? 'rHip' : 'lHip';
    const knName = side < 0 ? 'rKnee' : 'lKnee';
    const anName = side < 0 ? 'rAnkle' : 'lAnkle';

    const hipX = side * (hipRx * 0.56);
    const upperLeg = new THREE.Group();
    upperLeg.name = hipName;
    upperLeg.position.set(hipX, -0.02, 0);
    hips.add(upperLeg);

    const thighMat = fullPants ? bottomMat : skinLimbMat;
    const thighLine = fullPants ? ramps.bottom.line : ramps.skin.line;
    const thEase = fullPants ? 0.009 : 0;
    const thighMesh = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -thighLen - 0.01, rx: kneeR + thEase, rz: kneeR + thEase },
        { y: -thighLen * 0.42, rx: thighTopR * 0.92 + thEase, rz: thighTopR * 0.92 + thEase, frontBoost: 0.008 * reg.quads },
        { y: -0.02, rx: thighTopR + thEase, rz: thighTopR + thEase },
        { y: 0.018, rx: thighTopR * 0.85 + thEase, rz: thighTopR * 0.85 + thEase },
      ]),
      thighMat,
    );
    thighMesh.name = 'thigh';
    upperLeg.add(track(thighMesh, true, thighLine, outlineThick * 0.9));

    if (shorts) {
      const shLen = thighLen * 0.54;
      const shMesh = new THREE.Mesh(
        buildSculptedLoftGeometry([
          { y: -shLen, rx: kneeR + 0.016, rz: kneeR + 0.016 },
          { y: 0.02, rx: thighTopR + 0.012, rz: thighTopR + 0.012 },
        ]),
        bottomMat,
      );
      upperLeg.add(track(shMesh, true, ramps.bottom.line, outlineThick * 0.85));
    }

    const lowerLeg = new THREE.Group();
    lowerLeg.name = knName;
    lowerLeg.position.set(0, -thighLen, 0);
    upperLeg.add(lowerLeg);

    const shinMat = fullPants ? bottomMat : skinLimbMat;
    const shinLine = fullPants ? ramps.bottom.line : ramps.skin.line;
    const shinMesh = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -shinLen, rx: ankleR + thEase * 0.9, rz: ankleR + thEase * 0.9 },
        { y: -shinLen * 0.45, rx: calfR * 0.9 + thEase, rz: calfR + thEase, backBoost: 0.009 * (0.4 + reg.calves) },
        { y: -shinLen * 0.28, cx: side * 0.004, rx: calfR + thEase, rz: calfR + thEase, backBoost: 0.011 * (0.4 + reg.calves) },
        { y: 0.014, rx: kneeR + thEase, rz: kneeR + thEase },
      ]),
      shinMat,
    );
    shinMesh.name = 'shin';
    lowerLeg.add(track(shinMesh, true, shinLine, outlineThick * 0.9));

    if (bottomStyle === 'joggers') {
      const cuff = new THREE.Mesh(
        buildSculptedLoftGeometry([
          { y: -shinLen + 0.004, rx: ankleR + 0.011, rz: ankleR + 0.011 },
          { y: -shinLen + 0.038, rx: ankleR + 0.013, rz: ankleR + 0.013 },
        ]),
        bottomMat,
      );
      lowerLeg.add(track(cuff, true, ramps.bottom.seam, outlineThick * 0.45));
    }
    const foot = new THREE.Group();
    foot.name = anName;
    foot.position.set(0, -shinLen, 0);
    lowerLeg.add(foot);

    const fMat = shoeStyle === 'barefoot' ? skinLimbMat : shoeMat;
    const fLine = shoeStyle === 'barefoot' ? ramps.skin.line : ramps.shoes.line;
    const footMesh = new THREE.Mesh(
      buildSculptedLoftGeometry([
        { y: -0.042, rx: ankleR * 1.15, rz: ankleR * 1.35, frontBoost: 0.072 },
        { y: -0.018, rx: ankleR * 1.12, rz: ankleR * 1.3, frontBoost: 0.068 },
        { y: shoeStyle === 'boots' ? 0.11 : 0.012, rx: ankleR * 1.18, rz: ankleR * 1.18 },
      ]),
      fMat,
    );
    foot.add(track(footMesh, true, fLine, outlineThick * 0.85));
    if (shoeStyle === 'sneakers') {
      const sole = new THREE.Mesh(
        buildSculptedLoftGeometry([
          { y: -0.045, rx: ankleR * 1.18, rz: ankleR * 1.38, frontBoost: 0.074 },
          { y: -0.032, rx: ankleR * 1.18, rz: ankleR * 1.38, frontBoost: 0.074 },
        ]),
        createAnimeToonMaterial({ baseColor: '#f3efe8', render }),
      );
      foot.add(track(sole, false));
    }

    return { upperLeg, lowerLeg, foot };
  };

  const rArm = buildArm(-1);
  const lArm = buildArm(1);
  const rLeg = buildLeg(-1);
  const lLeg = buildLeg(1);

  const jointNodes: Record<string, THREE.Object3D> = {
    head,
    neck,
    rShoulder: rArm.upperArm,
    rElbow: rArm.lowerArm,
    rWrist: rArm.hand,
    lShoulder: lArm.upperArm,
    lElbow: lArm.lowerArm,
    lWrist: lArm.hand,
    rHip: rLeg.upperLeg,
    rKnee: rLeg.lowerLeg,
    rAnkle: rLeg.foot,
    lHip: lLeg.upperLeg,
    lKnee: lLeg.lowerLeg,
    lAnkle: lLeg.foot,
  };

  // Pose retargeting: derives natural 3D joint rotations from 2D SkeletonPose normalized coords + contrapposto poise
  let currentPose: SkeletonPose | null = null;
  const baseHipY = hipY;
  const applyPose = (pose: SkeletonPose) => {
    currentPose = pose;
    // Reset rotations before solving
    hips.rotation.set(0, 0, 0);
    spine.rotation.set(0, 0, 0);
    chest.rotation.set(0, 0, 0);
    neck.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);

    const avgHipY = (pose.rHip.y + pose.lHip.y) * 0.5;
    const isSquatOrSit = avgHipY > 0.58;
    const pitchFlex = clamp((avgHipY - 0.5) * 1.8, 0, 0.65);

    // Contrapposto stance for standing poses
    hips.position.y = baseHipY * (isSquatOrSit ? clamp(1 - pitchFlex * 0.28, 0.7, 1) : 1);
    hips.rotation.z = isSquatOrSit ? 0 : 0.035;
    hips.rotation.y = isSquatOrSit ? 0 : -0.05;
    spine.rotation.x = isSquatOrSit ? pitchFlex * 0.25 : 0.02;
    chest.rotation.z = isSquatOrSit ? 0 : -0.03;

    const armSolve = (
      side: -1 | 1,
      shPt: { x: number; y: number },
      elPt: { x: number; y: number },
      wrPt: { x: number; y: number },
      grp: typeof rArm,
    ) => {
      const dx1 = (elPt.x - shPt.x) * side;
      const dy1 = elPt.y - shPt.y; // +down in OpenPose 2D
      const targetOut = clamp(Math.atan2(dx1, Math.max(0.05, dy1)), -0.35, 1.85);
      const isRaise = dy1 < 0;
      grp.upperArm.rotation.set(isRaise ? -0.9 : 0.08, side * 0.06, side * Math.max(0.14, targetOut));
      const dx2 = (wrPt.x - elPt.x) * side;
      const dy2 = wrPt.y - elPt.y;
      const bend = clamp(Math.abs(Math.atan2(dx2, Math.max(0.04, dy2)) - targetOut) + 0.16, 0.12, 1.55);
      grp.lowerArm.rotation.set(-bend, 0, 0);
      grp.hand.rotation.set(0, 0, -side * 0.08);
    };

    armSolve(-1, pose.rShoulder, pose.rElbow, pose.rWrist, rArm);
    armSolve(1, pose.lShoulder, pose.lElbow, pose.lWrist, lArm);

    // Legs
    if (isSquatOrSit) {
      const hipBend = clamp(pitchFlex * 1.4, 0.35, 1.3);
      rLeg.upperLeg.rotation.set(-hipBend, 0, -0.08);
      lLeg.upperLeg.rotation.set(-hipBend, 0, 0.08);
      rLeg.lowerLeg.rotation.set(hipBend * 1.25, 0, 0);
      lLeg.lowerLeg.rotation.set(hipBend * 1.25, 0, 0);
    } else {
      const hipTiltZ = Math.abs(pose.rHip.x - pose.lHip.x);
      const legSpread = clamp((hipTiltZ - 0.06) * 1.1, 0.03, 0.22);
      rLeg.upperLeg.rotation.set(-0.04, 0, -legSpread);
      lLeg.upperLeg.rotation.set(0.03, 0, legSpread * 0.85);
      rLeg.lowerLeg.rotation.set(0.06, 0, 0);
      lLeg.lowerLeg.rotation.set(0.02, 0, 0);
    }
    head.rotation.x = phys.postureLift > 0.5 ? -0.03 : 0.01;
  };

  let lastBlinkState = false;
  const update = (_dt: number, elapsed: number) => {
    // Subtle organic breathing & weight settle
    const breath = Math.sin(elapsed * 1.7);
    chest.rotation.x = breath * 0.012;
    head.rotation.y = Math.sin(elapsed * 0.6) * 0.025;
    if (currentPose) {
      const armBreath = breath * 0.014;
      rArm.upperArm.position.y = torsoH * 0.12 + armBreath * 0.06;
      lArm.upperArm.position.y = torsoH * 0.12 + armBreath * 0.06;
    }

    // Natural eye blink every ~4.5s for 140ms (avoiding initial settle frame)
    if (faceTexOpen && faceTexBlink) {
      const cycle = elapsed > 5.0 ? elapsed % 4.5 : 0;
      const shouldBlink = cycle > 4.35;
      if (shouldBlink !== lastBlinkState) {
        lastBlinkState = shouldBlink;
        skinHeadMat.uniforms.uMap!.value = shouldBlink ? faceTexBlink : faceTexOpen;
      }
    }
  };

  const getJointWorldPositions = (): JointWorldMap => {
    root.updateWorldMatrix(true, true);
    const out: JointWorldMap = {};
    const wp = (name: string) => {
      const v = new THREE.Vector3();
      jointNodes[name]?.getWorldPosition(v);
      return v;
    };
    out.neck = wp('neck');
    out.rShoulder = wp('rShoulder');
    out.rElbow = wp('rElbow');
    out.rWrist = wp('rWrist');
    out.lShoulder = wp('lShoulder');
    out.lElbow = wp('lElbow');
    out.lWrist = wp('lWrist');
    out.rHip = wp('rHip');
    out.rKnee = wp('rKnee');
    out.rAnkle = wp('rAnkle');
    out.lHip = wp('lHip');
    out.lKnee = wp('lKnee');
    out.lAnkle = wp('lAnkle');

    const hv = new THREE.Vector3(
      0,
      headH * 0.27,
      headR * (pal.noseStyle === 'aquiline' ? 1.28 : pal.noseStyle === 'button' ? 1.15 : 1.2),
    ).applyMatrix4(head.matrixWorld);
    const rEv = new THREE.Vector3(-headR * 0.38, headH * 0.416, headR * 0.92).applyMatrix4(head.matrixWorld);
    const lEv = new THREE.Vector3(headR * 0.38, headH * 0.416, headR * 0.92).applyMatrix4(head.matrixWorld);
    const rEarV = new THREE.Vector3(-headR * 0.92, headH * 0.38, -headR * 0.05).applyMatrix4(head.matrixWorld);
    const lEarV = new THREE.Vector3(headR * 0.92, headH * 0.38, -headR * 0.05).applyMatrix4(head.matrixWorld);
    out.nose = hv;
    out.head = hv;
    out.rEye = rEv;
    out.lEye = lEv;
    out.rEar = rEarV;
    out.lEar = lEarV;
    return out;
  };

  const getBoundingMetrics = () => {
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    return {
      minY: box.min.y,
      maxY: box.max.y,
      centerY: (box.min.y + box.max.y) * 0.5,
      height: Math.max(0.5, box.max.y - box.min.y),
    };
  };

  const dispose = () => {
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
    for (const t of disposableTextures) t.dispose();
  };

  return {
    kind: 'procedural',
    root,
    applyPose,
    update,
    getJointWorldPositions,
    getBoundingMetrics,
    dispose,
  };
}
