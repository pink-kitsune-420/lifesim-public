import * as THREE from 'three';
import {
  hexToRgb,
  mixHex,
  resolveDentalChart,
  VISIBLE_LOWER_TEETH,
  VISIBLE_UPPER_TEETH,
  type CharacterRamps,
  type ResolvedDentalChart,
  type ResolvedTooth,
  type RigPalette,
} from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import type { RigStyleProfile } from './style-profile';
import type { EvaluatedUniversalHuman } from './universal-human-data';

export type OralAnimationMode = 'auto' | 'rest' | 'speaking' | 'yawn' | 'wide-open' | 'swallow';

export type OralAnimationInput = NonNullable<RigPalette['oralState']>;

export interface OralUpdateContext {
  skinnedLiningVisible?: boolean;
  baseJawOpen: number;
  expression: string;
  exertionPct: number;
  hydrationPct: number;
  speaking: boolean;
}

export interface OralFrameResult {
  effectiveJawOpen: number;
  lipOpen: number;
  lipPurse: number;
  strawDiameterMm: number;
  popsicleMode: 'none' | 'lick' | 'suck';
  throatExpansion: number;
  hyoidLift: number;
  nostrilFlare: number;
  neckStrain: number;
}

export interface OralDebugMetrics {
  jawOpen: number;
  throatExpansion: number;
  throatRadiusMm: number;
  uvulaZ: number;
  tongueMidZ: number;
  visibleTeethCount: number;
}

export interface OralAnatomyRig {
  group: THREE.Group;
  update: (dtSeconds: number, elapsedSeconds: number, ctx: OralUpdateContext) => OralFrameResult;
  setOralState: (next: Partial<OralAnimationInput>) => void;
  getDebugMetrics: () => OralDebugMetrics;
  dispose: () => void;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function makeOralTexture(
  w: number,
  h: number,
  fallbackHex: string,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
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
  tex.needsUpdate = true;
  return tex;
}

function createPalateMucosalMaterial(profile: RigStyleProfile, hydrationPct: number): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const dry = 1 - clamp(hydrationPct / 100, 0, 1);
  const map = makeOralTexture(512, 512, '#a84f5c', (ctx, W, H) => {
    // v=1 (top canvas y=0) anterior hard palate -> v=0 (bottom canvas y=H) deep posterior pharynx
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#b56b71');
    g.addColorStop(0.28, '#a2525b');
    g.addColorStop(0.55, '#82313f');
    g.addColorStop(0.8, '#4e1220');
    g.addColorStop(1, '#260710');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle transverse palatine rugae ridges anteriorly
    ctx.save();
    for (let r = 0; r < 6; r++) {
      const y = H * (0.07 + r * 0.036);
      ctx.strokeStyle = r % 2 === 0 ? 'rgba(232, 166, 170, 0.24)' : 'rgba(110, 34, 46, 0.18)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(W * 0.2, y);
      ctx.quadraticCurveTo(W * 0.5, y - 10, W * 0.8, y);
      ctx.stroke();
    }
    // Midline palatine raphe
    ctx.strokeStyle = 'rgba(230, 174, 178, 0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.04);
    ctx.lineTo(W * 0.5, H * 0.52);
    ctx.stroke();

    // Subtle capillary mottling on soft palate & fauces
    for (let i = 0; i < 42; i++) {
      const vx = (((i * 197 + 13) % 460) / 460) * W * 0.84 + W * 0.08;
      const vy = H * (0.28 + (((i * 311 + 29) % 100) / 100) * 0.44);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 28, 46, 0.14)' : 'rgba(218, 128, 134, 0.1)';
      ctx.beginPath();
      ctx.ellipse(vx, vy, 12 + (i % 5) * 3, 5 + (i % 3) * 2, (i % 7) * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  const material = new THREE.MeshPhysicalMaterial({
    map,
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color('#280810'),
    emissiveIntensity: profile.celMix > 0.5 ? 0.34 : 0.2,
    roughness: 0.22 + dry * 0.18,
    metalness: 0.0,
    clearcoat: 0.62 - dry * 0.28,
    clearcoatRoughness: 0.16 + dry * 0.2,
    envMapIntensity: 0.24,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  return { material, map };
}

function createDetailedTongueMaterial(profile: RigStyleProfile, hydrationPct: number): { material: THREE.MeshPhysicalMaterial; map: THREE.Texture } {
  const dry = 1 - clamp(hydrationPct / 100, 0, 1);
  const map = makeOralTexture(512, 512, '#bc6b74', (ctx, W, H) => {
    // v=0 (y=H) posterior base -> v=1 (y=0) anterior tip
    const g = ctx.createLinearGradient(0, H, 0, 0);
    g.addColorStop(0, '#6a232d');
    g.addColorStop(0.35, '#9d4651');
    g.addColorStop(0.75, '#c46c75');
    g.addColorStop(1, '#d3848b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Subtle darker lateral edges
    const edgeG = ctx.createLinearGradient(0, 0, W, 0);
    edgeG.addColorStop(0, 'rgba(92, 26, 36, 0.38)');
    edgeG.addColorStop(0.18, 'rgba(92, 26, 36, 0)');
    edgeG.addColorStop(0.82, 'rgba(92, 26, 36, 0)');
    edgeG.addColorStop(1, 'rgba(92, 26, 36, 0.38)');
    ctx.fillStyle = edgeG;
    ctx.fillRect(0, 0, W, H);

    // Median lingual sulcus groove
    const sulcus = ctx.createLinearGradient(0, H * 0.85, 0, H * 0.12);
    sulcus.addColorStop(0, 'rgba(72, 20, 28, 0.45)');
    sulcus.addColorStop(1, 'rgba(130, 50, 58, 0.18)');
    ctx.strokeStyle = sulcus;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.86);
    ctx.lineTo(W * 0.5, H * 0.14);
    ctx.stroke();

    // Fine dorsal papillae micro-texture (subtle, organic, non-noisy)
    if (profile.celMix < 0.75) {
      for (let i = 0; i < 650; i++) {
        const px = (((i * 223 + 17) % 509) / 509) * (W * 0.76) + W * 0.12;
        const py = (((i * 389 + 41) % 503) / 503) * (H * 0.78) + H * 0.1;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(240, 178, 182, 0.14)' : 'rgba(116, 38, 48, 0.13)';
        ctx.beginPath();
        ctx.arc(px, py, 1.3 + (i % 3) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  const material = new THREE.MeshPhysicalMaterial({
    map,
    roughness: 0.24 + dry * 0.22,
    metalness: 0.0,
    clearcoat: 0.68 - dry * 0.32,
    clearcoatRoughness: 0.16 + dry * 0.22,
    envMapIntensity: 0.32,
    vertexColors: true,
    side: THREE.FrontSide,
  });
  return { material, map };
}

function createSculptedEnamelMaterial(chart: ResolvedDentalChart, profile: RigStyleProfile): THREE.MeshPhysicalMaterial {
  const dry = 0.0;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'),
    roughness: clamp(0.18 + (1 - chart.enamelBrightness) * 0.18 + (profile.celMix > 0.6 ? 0.08 : 0), 0.14, 0.42),
    metalness: 0.0,
    clearcoat: 0.78 - dry,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.42,
    vertexColors: true,
  });
}

function createGumMaterial(chart: ResolvedDentalChart, ramps: CharacterRamps): THREE.MeshPhysicalMaterial {
  const baseGum = mixHex('#b8686e', ramps.skin.subsurface, 0.34);
  const vitGum = mixHex('#a55c63', baseGum, chart.gumVitality);
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(vitGum),
    roughness: 0.28 + (1 - chart.gumVitality) * 0.16,
    metalness: 0.0,
    clearcoat: 0.58 * chart.gumVitality,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.26,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
}

interface ArchMetrics {
  halfWidth: number;
  frontZ: number;
  backZ: number;
  gumY: number;
  biteY: number;
}

function measureArchMetrics(ev: EvaluatedUniversalHuman, headJoint: THREE.Vector3, isLower: boolean): ArchMetrics {
  const { teethPos, asset } = ev;
  const isLoArr = asset.teeth.isLower;
  let maxAbsX = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < isLoArr.length; i++) {
    if ((isLoArr[i]! === 1) !== isLower) continue;
    const x = teethPos[i * 3]! - headJoint.x;
    const y = teethPos[i * 3 + 1]! - headJoint.y;
    const z = teethPos[i * 3 + 2]! - headJoint.z;
    maxAbsX = Math.max(maxAbsX, Math.abs(x));
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }

  // Tuck arches strictly behind inner lips so wide-open jaws and smiles never clip through lower or upper lips
  const halfWidth = Math.max(0.021, (Number.isFinite(maxAbsX) ? maxAbsX : 0.032) * (isLower ? 0.74 : 0.84));
  const frontZ = (Number.isFinite(maxZ) ? maxZ : 0.092) - (isLower ? 0.0085 : 0.0042);
  const backZ = (Number.isFinite(minZ) ? minZ : 0.047) + 0.001;
  const biteY = isLower ? maxY - 0.0046 : minY - 0.0048;
  const rawSpan = Math.abs(biteY - (isLower ? minY : maxY));
  const crownSpan = clamp(rawSpan * 0.56, 0.0072, 0.009);
  const gumY = biteY + (isLower ? -crownSpan : crownSpan);
  return { halfWidth, frontZ, backZ, gumY, biteY };
}

function sampleArchPoint(s: number, m: ArchMetrics): { x: number; z: number; yaw: number } {
  const k = 1.18;
  const sinK = Math.sin(k);
  const depth = Math.max(0.028, m.frontZ - m.backZ);
  const x = (m.halfWidth * Math.sin(s * k)) / sinK;
  const cosDen = 1 - Math.cos(1.24);
  const z = m.frontZ - (depth * (1 - Math.cos(s * 1.24))) / cosDen;
  const dx = (m.halfWidth * k * Math.cos(s * k)) / sinK;
  const dz = (-depth * 1.24 * Math.sin(s * 1.24)) / cosDen;
  const yaw = Math.atan2(-dz, dx);
  return { x, z, yaw };
}

const SLOT_WIDTH_WEIGHTS = [0.9, 0.94, 0.72, 0.72, 0.78, 0.72, 0.94, 0.94, 0.72, 0.78, 0.72, 0.72, 0.94, 0.9];

function buildDentalArchMeshes(
  chart: ResolvedDentalChart,
  metrics: ArchMetrics,
  isLower: boolean,
  enamelMat: THREE.Material,
  gumMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): THREE.Group {
  const archGroup = new THREE.Group();
  archGroup.name = isLower ? 'dental_arch_lower' : 'dental_arch_upper';

  const numbers = isLower ? VISIBLE_LOWER_TEETH : VISIBLE_UPPER_TEETH;
  const toothMap = new Map<number, ResolvedTooth>();
  for (const t of chart.teeth) toothMap.set(t.number, t);

  const totalW = SLOT_WIDTH_WEIGHTS.reduce((a, b) => a + b, 0);
  const spanS = 1.74; // -0.87 .. +0.87
  let cursor = -spanS * 0.5;

  const enamelPos: number[] = [];
  const enamelCol: number[] = [];
  const enamelIdx: number[] = [];

  const goldPos: number[] = [];
  const goldIdx: number[] = [];

  const cBase = new THREE.Color();
  const cCervix = new THREE.Color();
  const cTip = new THREE.Color();
  const cTmp = new THREE.Color();

  const warmTint = new THREE.Color('#dfd0b0');
  const brightBase = new THREE.Color('#f4efe5');

  const bracketAnchors: THREE.Vector3[] = [];
  const bracketYaws: number[] = [];
  const dirSign = isLower ? 1 : -1; // upper grows down (-Y), lower grows up (+Y)
  const crownBaseH = Math.max(0.0072, Math.abs(metrics.biteY - metrics.gumY));

  for (let slot = 0; slot < numbers.length; slot++) {
    const num = numbers[slot]!;
    const tooth = toothMap.get(num)!;
    const wNorm = SLOT_WIDTH_WEIGHTS[slot]!;
    const sWidth = (wNorm / totalW) * spanS;
    const sCenter = cursor + sWidth * 0.5 + (tooth.gapMm / 1000) * 14;
    cursor += sWidth;

    const pt = sampleArchPoint(sCenter, metrics);
    if (tooth.condition === 'missing') continue;

    const ptL = sampleArchPoint(sCenter - sWidth * 0.48, metrics);
    const ptR = sampleArchPoint(sCenter + sWidth * 0.48, metrics);
    const slotHalfChord = Math.hypot(ptR.x - ptL.x, ptR.z - ptL.z) * 0.5;

    const isCanine = tooth.kind === 'canine';
    const isCentral = tooth.kind === 'incisor-central';
    const isLateral = tooth.kind === 'incisor-lateral';
    const isMolar = tooth.kind === 'molar';

    const prominence =
      isCanine && chart.profile.alignment === 'prominent-canines' ? 1.14 : isCentral ? 1.04 : isLateral ? 0.92 : isMolar ? 0.82 : 0.92;
    const crownH = crownBaseH * prominence;
    const gapScale = chart.profile.alignment === 'slight-gap' && isCentral ? 0.86 : 1.04;
    const halfW = Math.max(0.0018, slotHalfChord * gapScale);
    const halfD = isMolar ? halfW * 0.96 : tooth.kind === 'premolar' ? halfW * 0.82 : halfW * 0.54;

    const isGold = tooth.condition === 'gold-crown';
    const dstPos = isGold ? goldPos : enamelPos;
    const dstIdx = isGold ? goldIdx : enamelIdx;
    const baseVert = dstPos.length / 3;

    // Color setup per tooth
    const shadeFactor = clamp(chart.enamelWarmth + tooth.shade * 0.45, 0, 0.9);
    const posteriorAO = 1 - Math.abs(sCenter) * 0.22;
    cBase.copy(brightBase).lerp(warmTint, shadeFactor);
    if (tooth.condition === 'crowned' || tooth.condition === 'implant') {
      cBase.lerp(new THREE.Color('#fbf9f4'), 0.65);
    } else if (tooth.condition === 'filled') {
      cBase.lerp(new THREE.Color('#bcb6ac'), 0.25);
    }
    cBase.multiplyScalar(chart.enamelBrightness * 0.26 + 0.74).multiplyScalar(posteriorAO);
    cCervix.copy(cBase).lerp(new THREE.Color('#d29a93'), 0.22);
    cTip.copy(cBase).lerp(new THREE.Color('#eef2f6'), 0.22);

    const rotYaw = pt.yaw + THREE.MathUtils.degToRad(tooth.rotDeg);
    const cosY = Math.cos(rotYaw);
    const sinY = Math.sin(rotYaw);

    const radialSegs = 10;
    const vRings = 4; // 0=gum cervix, 1=mid-body, 2=near-edge, 3=biting edge
    const isChipped = tooth.condition === 'chipped' || tooth.condition === 'cracked';

    for (let r = 0; r <= vRings; r++) {
      const vt = r / vRings;
      const y = metrics.gumY + dirSign * crownH * vt;
      // Labiolingual chisel taper for incisors/canines vs broad occlusal table for molars
      const depthScale = isMolar || tooth.kind === 'premolar' ? 0.94 - vt * 0.14 : 1.0 - Math.pow(vt, 1.5) * 0.68;
      const widthScale = r === 0 ? 0.88 : r === vRings ? 0.9 : r === vRings - 1 ? 1.02 : 1.05;

      for (let a = 0; a < radialSegs; a++) {
        const ang = (a / radialSegs) * Math.PI * 2;
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        // Rounded squircle tooth cross-section
        const sq = (val: number) => Math.sign(val) * Math.pow(Math.abs(val), 0.82);
        let lx = sq(cs) * halfW * widthScale;
        let lz = sq(sn) * halfD * depthScale;
        let ly = y;

        // Canine pointed cusp & subtle incisor corner rounding
        if (vt > 0.7 && isCanine) {
          const centerFactor = Math.max(0, 1 - Math.abs(cs) * 1.15);
          ly += (dirSign * crownH * (chart.profile.alignment === 'prominent-canines' ? 0.2 : 0.11) * centerFactor * (vt - 0.7)) / 0.3;
        }
        // Chipped mesial/distal corner bevel
        let chippedCorner = false;
        if (isChipped && vt > 0.72 && cs > 0.22) {
          ly -= dirSign * crownH * 0.28 * ((vt - 0.72) / 0.28) * Math.min(1, (cs - 0.22) / 0.55);
          lz *= 0.85;
          chippedCorner = true;
        }

        const wx = pt.x + lx * cosY + lz * sinY;
        const wz = pt.z - lx * sinY + lz * cosY;
        dstPos.push(wx, ly, wz);

        if (!isGold) {
          if (vt < 0.35) cTmp.copy(cCervix).lerp(cBase, vt / 0.35);
          else cTmp.copy(cBase).lerp(cTip, (vt - 0.35) / 0.65);
          if (chippedCorner) cTmp.multiplyScalar(0.84);
          enamelCol.push(Math.round(cTmp.r * 255), Math.round(cTmp.g * 255), Math.round(cTmp.b * 255));
        }
      }
    }

    // Side quads
    for (let r = 0; r < vRings; r++) {
      for (let a = 0; a < radialSegs; a++) {
        const next = (a + 1) % radialSegs;
        const i0 = baseVert + r * radialSegs + a;
        const i1 = baseVert + r * radialSegs + next;
        const i2 = baseVert + (r + 1) * radialSegs + a;
        const i3 = baseVert + (r + 1) * radialSegs + next;
        if (isLower) dstIdx.push(i0, i2, i1, i1, i2, i3);
        else dstIdx.push(i0, i1, i2, i1, i3, i2);
      }
    }
    // Closed cervical root cap (r = 0) so each crown is a closed watertight solid
    const rootCapIdx = dstPos.length / 3;
    dstPos.push(pt.x, metrics.gumY, pt.z);
    if (!isGold) {
      enamelCol.push(Math.round(cCervix.r * 255), Math.round(cCervix.g * 255), Math.round(cCervix.b * 255));
    }
    for (let a = 0; a < radialSegs; a++) {
      const next = (a + 1) % radialSegs;
      if (isLower) dstIdx.push(rootCapIdx, baseVert + a, baseVert + next);
      else dstIdx.push(rootCapIdx, baseVert + next, baseVert + a);
    }

    // Occlusal / biting cap
    const capCenterIdx = dstPos.length / 3;
    const capY = metrics.gumY + dirSign * crownH * (isCanine ? 1.08 : 0.98);
    dstPos.push(pt.x, capY, pt.z);
    if (!isGold) {
      enamelCol.push(Math.round(cTip.r * 255), Math.round(cTip.g * 255), Math.round(cTip.b * 255));
    }
    const topRing = baseVert + vRings * radialSegs;
    for (let a = 0; a < radialSegs; a++) {
      const next = (a + 1) % radialSegs;
      if (isLower) dstIdx.push(capCenterIdx, topRing + next, topRing + a);
      else dstIdx.push(capCenterIdx, topRing + a, topRing + next);
    }

    if (slot >= 2 && slot <= 11) {
      const labialOffset = halfD * 0.88;
      bracketAnchors.push(
        new THREE.Vector3(pt.x + Math.sin(rotYaw) * labialOffset, metrics.gumY + dirSign * crownH * 0.48, pt.z + Math.cos(rotYaw) * labialOffset),
      );
      bracketYaws.push(rotYaw);
    }
  }

  if (enamelPos.length > 0) {
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(enamelPos, 3));
    tGeo.setAttribute('color', new THREE.Uint8BufferAttribute(enamelCol, 3, true));
    tGeo.setIndex(enamelIdx);
    tGeo.computeVertexNormals();
    geometries.push(tGeo);
    const tMesh = new THREE.Mesh(tGeo, enamelMat);
    tMesh.name = isLower ? 'teeth_lower' : 'teeth_upper';
    archGroup.add(tMesh);
  }

  if (goldPos.length > 0) {
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(goldPos, 3));
    gGeo.setIndex(goldIdx);
    gGeo.computeVertexNormals();
    geometries.push(gGeo);
    const goldMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e6b94c'),
      metalness: 0.88,
      roughness: 0.2,
      envMapIntensity: 0.8,
    });
    materials.push(goldMat);
    const gMesh = new THREE.Mesh(gGeo, goldMat);
    gMesh.name = isLower ? 'gold_teeth_lower' : 'gold_teeth_upper';
    archGroup.add(gMesh);
  }

  // Scalloped alveolar gingiva (gums_upper / gums_lower)
  const gumSegs = 42;
  const gumRings = 4; // outer deep sulcus -> outer cervical scallop -> inner cervical scallop -> inner palatal/lingual sulcus
  const gPos: number[] = [];
  const gCol: number[] = [];
  const gIdx: number[] = [];
  const gDeep = new THREE.Color('#7b343e');
  const gRim = new THREE.Color('#cf888f');
  const gC = new THREE.Color();

  for (let i = 0; i <= gumSegs; i++) {
    const u = i / gumSegs;
    const sRaw = u * 2 - 1;
    const s = sRaw * 0.89;
    const pt = sampleArchPoint(s, metrics);
    const nx = -Math.sin(pt.yaw);
    const nz = -Math.cos(pt.yaw);
    const scallop = Math.abs(Math.sin(u * Math.PI * 14)) * 0.0016;
    const deepY = metrics.gumY - dirSign * (isLower ? 0.0042 : 0.0054);
    const rimY = metrics.gumY + dirSign * scallop;
    const endTaper = Math.abs(sRaw) > 0.88 ? THREE.MathUtils.lerp(1, 0.25, (Math.abs(sRaw) - 0.88) / 0.12) : 1;
    const thick = (isLower ? 0.0026 : 0.0032) * endTaper;

    const ringPts: [number, number, number, THREE.Color][] = [
      [pt.x - nx * thick * 1.15, deepY, pt.z - nz * thick * 1.15, gDeep],
      [pt.x - nx * thick * 0.72, rimY, pt.z - nz * thick * 0.72, gRim],
      [pt.x + nx * thick * 0.72, rimY, pt.z + nz * thick * 0.72, gRim],
      [pt.x + nx * thick * 1.15, deepY, pt.z + nz * thick * 1.15, gDeep],
    ];
    for (const [vx, vy, vz, col] of ringPts) {
      gPos.push(vx, vy, vz);
      gC.copy(col).multiplyScalar(1 - Math.abs(s) * 0.18);
      gCol.push(Math.round(gC.r * 255), Math.round(gC.g * 255), Math.round(gC.b * 255));
    }
  }
  for (let i = 0; i < gumSegs; i++) {
    for (let r = 0; r < gumRings - 1; r++) {
      const a = i * gumRings + r;
      const b = a + gumRings;
      if (isLower) gIdx.push(a, b, a + 1, a + 1, b, b + 1);
      else gIdx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const gumGeo = new THREE.BufferGeometry();
  gumGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  gumGeo.setAttribute('color', new THREE.Uint8BufferAttribute(gCol, 3, true));
  gumGeo.setIndex(gIdx);
  gumGeo.computeVertexNormals();
  geometries.push(gumGeo);
  const gumMesh = new THREE.Mesh(gumGeo, gumMat);
  gumMesh.name = isLower ? 'gums_lower' : 'gums_upper';
  archGroup.add(gumMesh);

  // Orthodontics (metal-braces, ceramic-braces, clear-aligner)
  const ortho = chart.profile.orthodontics;
  if (ortho !== 'none' && bracketAnchors.length >= 2) {
    if (ortho === 'clear-aligner') {
      const alignerCurvePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const s = ((i / 16) * 2 - 1) * 0.9;
        const p = sampleArchPoint(s, metrics);
        alignerCurvePts.push(new THREE.Vector3(p.x, metrics.gumY + dirSign * crownBaseH * 0.56, p.z + 0.0006));
      }
      const alignerGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(alignerCurvePts), 28, 0.002, 8, false);
      geometries.push(alignerGeo);
      const alignerMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#eef7ff'),
        transparent: true,
        opacity: 0.22,
        roughness: 0.06,
        clearcoat: 1.0,
        depthWrite: false,
      });
      materials.push(alignerMat);
      const alignerMesh = new THREE.Mesh(alignerGeo, alignerMat);
      alignerMesh.name = isLower ? 'braces_lower' : 'braces_upper';
      archGroup.add(alignerMesh);
    } else {
      const isCeramic = ortho === 'ceramic-braces';
      const braceMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(isCeramic ? '#ebe8e1' : '#b8c2cc'),
        metalness: isCeramic ? 0.12 : 0.85,
        roughness: isCeramic ? 0.26 : 0.22,
      });
      const wireMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#cfd6de'),
        metalness: 0.9,
        roughness: 0.18,
      });
      materials.push(braceMat, wireMat);

      const bracesGroup = new THREE.Group();
      bracesGroup.name = isLower ? 'braces_lower' : 'braces_upper';
      const bGeo = new THREE.BoxGeometry(0.0021, 0.0017, 0.0012);
      geometries.push(bGeo);
      for (let i = 0; i < bracketAnchors.length; i++) {
        const bm = new THREE.Mesh(bGeo, braceMat);
        bm.position.copy(bracketAnchors[i]!);
        bm.rotation.y = bracketYaws[i]!;
        bracesGroup.add(bm);
      }
      const wirePts = bracketAnchors.map((v, idx) => {
        const yaw = bracketYaws[idx]!;
        return new THREE.Vector3(v.x + Math.sin(yaw) * 0.0005, v.y, v.z + Math.cos(yaw) * 0.0005);
      });
      const wireGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePts), 28, 0.00038, 6, false);
      geometries.push(wireGeo);
      bracesGroup.add(new THREE.Mesh(wireGeo, wireMat));
      archGroup.add(bracesGroup);
    }
  }

  return archGroup;
}

/** Build the complete, anatomically aligned & animated oral + pharyngeal + 28-crown dental rig. */
export function createOralAnatomyRig(opts: {
  ev: EvaluatedUniversalHuman;
  headJoint: THREE.Vector3;
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  profile: RigStyleProfile;
}): OralAnatomyRig {
  const { ev, headJoint, pal, ramps, profile } = opts;
  const hydrationPct = pal.hydrationPct ?? 78;
  const chart =
    pal.dental ??
    resolveDentalChart({}, { actorId: pal.actorId ? String(pal.actorId) : undefined, age: pal.age, hygienePct: pal.hygienePct, hydrationPct });

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const group = new THREE.Group();
  group.name = 'oral_anatomy';

  const palatePack = createPalateMucosalMaterial(profile, hydrationPct);
  const tonguePack = createDetailedTongueMaterial(profile, hydrationPct);
  const enamelMat = createSculptedEnamelMaterial(chart, profile);
  const gumMat = createGumMaterial(chart, ramps);
  materials.push(palatePack.material, tonguePack.material, enamelMat, gumMat);
  textures.push(palatePack.map, tonguePack.map);

  const upMetrics = measureArchMetrics(ev, headJoint, false);
  const loMetrics = measureArchMetrics(ev, headJoint, true);

  // Measure evaluated tongue bounds in head-local space
  let tgMinX = Infinity,
    tgMaxX = -Infinity,
    tgMinY = Infinity,
    tgMaxY = -Infinity,
    tgMinZ = Infinity,
    tgMaxZ = -Infinity;
  for (let i = 0; i < ev.tonguePos.length; i += 3) {
    const x = ev.tonguePos[i]! - headJoint.x;
    const y = ev.tonguePos[i + 1]! - headJoint.y;
    const z = ev.tonguePos[i + 2]! - headJoint.z;
    tgMinX = Math.min(tgMinX, x);
    tgMaxX = Math.max(tgMaxX, x);
    tgMinY = Math.min(tgMinY, y);
    tgMaxY = Math.max(tgMaxY, y);
    tgMinZ = Math.min(tgMinZ, z);
    tgMaxZ = Math.max(tgMaxZ, z);
  }
  const tgHalfW = Math.min(loMetrics.halfWidth * 0.72, Math.max(0.014, (tgMaxX - tgMinX) * 0.44));
  const tgFrontZ = Math.min(loMetrics.frontZ - 0.005, tgMaxZ - 0.003);
  const tgBackZ = tgMinZ;

  // Landmarks in head-local coordinates
  const ol = ev.oralLandmarks;
  const tmjLocal = ol.tmjPivot.clone().sub(headJoint);
  const rearLocal = ol.oralRearCenter.clone().sub(headJoint);
  const palateApexLocal = ol.palateApex.clone().sub(headJoint);
  const neckTopY = ol.neckLumen.yTop - headJoint.y;
  const neckBotY = ol.neckLumen.yBot - headJoint.y;
  const neckCenterZ = ol.neckLumen.zCenter - headJoint.z;
  const safeRx = Math.max(0.018, ol.neckLumen.maxSafeRx - 0.005);
  const safeRz = Math.max(0.016, ol.neckLumen.maxSafeRz - 0.005);

  // -------------------------------------------------------------------------
  // 1. Hard Palate, Soft Palate (Velum) & Faucial Arches (`palate_and_fauces`)
  // -------------------------------------------------------------------------
  const palCols = 18;
  const palRows = 14;
  const palPos: number[] = [];
  const palUv: number[] = [];
  const palCol: number[] = [];
  const palIdx: number[] = [];
  const palBasePos: number[] = [];
  const palLiftWeights: number[] = [];
  const palFaucialWeights: number[] = [];

  const palFrontZ = upMetrics.frontZ - 0.004;
  const palBackZ = rearLocal.z + 0.01;
  // Cap hard palate dome at true oral roof (~8.5mm above upper gumline) rather than upper nasopharynx apex
  const palRoofY = clamp(palateApexLocal.y - 0.011, upMetrics.gumY + 0.006, upMetrics.gumY + 0.0095);
  const palSideY = upMetrics.gumY - 0.0015;
  const palC1 = new THREE.Color('#b86d73');
  const palC2 = new THREE.Color('#8e3946');
  const palC3 = new THREE.Color('#5a1726');
  const tmpC = new THREE.Color();

  for (let r = 0; r <= palRows; r++) {
    const rt = r / palRows; // 0 = anterior behind incisors -> 1 = posterior soft palate + faucial border
    const zBase = THREE.MathUtils.lerp(palFrontZ, palBackZ, rt);
    const archHalfW = THREE.MathUtils.lerp(upMetrics.halfWidth * 0.78, Math.max(0.017, ol.oralRearRx * 0.96), Math.pow(rt, 0.75));
    const softVelumT = THREE.MathUtils.smoothstep(rt, 0.55, 1.0);

    for (let c = 0; c <= palCols; c++) {
      const ct = (c / palCols) * 2 - 1; // -1 .. +1
      const dome = Math.cos(ct * Math.PI * 0.5);
      // Faucial pillars curve downward along lateral margins in posterior third
      const pillarDrop = softVelumT * Math.pow(Math.abs(ct), 1.7) * 0.016;
      const x = ct * archHalfW;
      const y = THREE.MathUtils.lerp(palSideY, palRoofY, Math.pow(dome, 0.68)) - softVelumT * 0.0045 - pillarDrop;
      const z = zBase - (1 - Math.abs(ct)) * 0.003 * rt;

      palPos.push(x, y, z);
      palBasePos.push(x, y, z);
      palUv.push(c / palCols, 1 - rt);
      palLiftWeights.push(softVelumT * (1 - Math.pow(Math.abs(ct), 2.2) * 0.55));
      palFaucialWeights.push(softVelumT * Math.sign(ct) * Math.abs(ct));

      if (rt < 0.55) tmpC.copy(palC1).lerp(palC2, rt / 0.55);
      else tmpC.copy(palC2).lerp(palC3, (rt - 0.55) / 0.45);
      tmpC.multiplyScalar(0.84 + 0.16 * (1 - Math.abs(ct)));
      palCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  // Wind (a, b, a+1) so surface normals point downward (-Y) directly into the mouth cavity
  for (let r = 0; r < palRows; r++) {
    for (let c = 0; c < palCols; c++) {
      const a = r * (palCols + 1) + c;
      const b = a + palCols + 1;
      palIdx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const palateGeo = new THREE.BufferGeometry();
  palateGeo.setAttribute('position', new THREE.Float32BufferAttribute(palPos, 3));
  palateGeo.setAttribute('uv', new THREE.Float32BufferAttribute(palUv, 2));
  palateGeo.setAttribute('color', new THREE.Uint8BufferAttribute(palCol, 3, true));
  palateGeo.setIndex(palIdx);
  palateGeo.computeVertexNormals();
  geometries.push(palateGeo);
  const palateMesh = new THREE.Mesh(palateGeo, palatePack.material);
  palateMesh.name = 'palate_and_fauces';
  group.add(palateMesh);

  // -------------------------------------------------------------------------
  // 2. Sculpted Watertight Animated Uvula (`uvula`)
  // -------------------------------------------------------------------------
  const uvSegR = 16;
  const uvSegH = 12;
  const uvPos: number[] = [];
  const uvUv: number[] = [];
  const uvCol: number[] = [];
  const uvIdx: number[] = [];
  const uvulaLen = 0.0152;
  const uvulaBaseY = palRoofY - 0.0042;
  const uvulaBaseZ = palBackZ + 0.0068;

  for (let h = 0; h < uvSegH; h++) {
    const t = h / uvSegH; // 0 = root ring .. <1 = rounded distal ring
    const profileR =
      t < 0.08
        ? 0.0028
        : t < 0.3
          ? THREE.MathUtils.lerp(0.0028, 0.002, (t - 0.08) / 0.22)
          : Math.sin(Math.pow((t - 0.18) / 0.82, 0.82) * Math.PI * 0.96) * 0.0033;
    const rad = Math.max(0.0007, profileR);
    const yLocal = -t * uvulaLen;
    const zCurve = Math.sin(t * Math.PI * 0.5) * 0.0012;

    for (let s = 0; s < uvSegR; s++) {
      const ang = (s / uvSegR) * Math.PI * 2;
      uvPos.push(Math.cos(ang) * rad, yLocal, Math.sin(ang) * rad * 0.85 + zCurve);
      uvUv.push(s / uvSegR, 1 - t);
      tmpC.copy(palC2).lerp(new THREE.Color('#c9707a'), t * 0.55);
      uvCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let h = 0; h < uvSegH - 1; h++) {
    for (let s = 0; s < uvSegR; s++) {
      const next = (s + 1) % uvSegR;
      const a = h * uvSegR + s;
      const aNext = h * uvSegR + next;
      const b = (h + 1) * uvSegR + s;
      const bNext = (h + 1) * uvSegR + next;
      uvIdx.push(a, aNext, b, aNext, bNext, b);
    }
  }
  // Closed dorsal root cap & closed rounded tip apex (0 boundary edges)
  const uvRootCenter = uvPos.length / 3;
  uvPos.push(0, 0, 0);
  uvUv.push(0.5, 1);
  uvCol.push(Math.round(palC2.r * 255), Math.round(palC2.g * 255), Math.round(palC2.b * 255));
  for (let s = 0; s < uvSegR; s++) {
    const next = (s + 1) % uvSegR;
    uvIdx.push(uvRootCenter, next, s);
  }
  const uvTipCenter = uvPos.length / 3;
  uvPos.push(0, -uvulaLen, 0.0012);
  uvUv.push(0.5, 0);
  tmpC.copy(palC2).lerp(new THREE.Color('#c9707a'), 0.55);
  uvCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
  const uvLastRing = (uvSegH - 1) * uvSegR;
  for (let s = 0; s < uvSegR; s++) {
    const next = (s + 1) % uvSegR;
    uvIdx.push(uvTipCenter, uvLastRing + s, uvLastRing + next);
  }

  const uvulaGeo = new THREE.BufferGeometry();
  uvulaGeo.setAttribute('position', new THREE.Float32BufferAttribute(uvPos, 3));
  uvulaGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvUv, 2));
  uvulaGeo.setAttribute('color', new THREE.Uint8BufferAttribute(uvCol, 3, true));
  uvulaGeo.setIndex(uvIdx);
  uvulaGeo.computeVertexNormals();
  geometries.push(uvulaGeo);
  const uvulaMesh = new THREE.Mesh(uvulaGeo, palatePack.material);
  uvulaMesh.name = 'uvula';
  uvulaMesh.position.set(0, uvulaBaseY, uvulaBaseZ);
  group.add(uvulaMesh);

  // -------------------------------------------------------------------------
  // 3. Expandable Animated Pharyngeal Throat (`pharynx_throat`, 28 x 10 inward lumen)
  //    Using continuous orthonormal frame (N1=+X, N2=TxN1) so 100% of normals point inward!
  // -------------------------------------------------------------------------
  const thRadial = 28;
  const thRings = 12;
  const thPos: number[] = [];
  const thUv: number[] = [];
  const thCol: number[] = [];
  const thIdx: number[] = [];
  const thBaseCenters: [number, number, number][] = [];
  const thBaseRadii: [number, number][] = [];

  const thTopY = palRoofY + 0.009;
  const thBotY = Math.max(neckBotY + 0.01, thTopY - 0.068);
  const thTopZ = palBackZ - 0.001;
  const thBackZ = Math.max(neckCenterZ - safeRz * 0.28, rearLocal.z + 0.016);
  const minSafeThroatZ = rearLocal.z + 0.0045;

  const thC0 = new THREE.Color('#581925');
  const thC1 = new THREE.Color('#2c0811');
  const thC2 = new THREE.Color('#120207');

  for (let r = 0; r < thRings; r++) {
    const t = r / (thRings - 1);
    const y = THREE.MathUtils.lerp(thTopY, thBotY, Math.pow(t, 1.08));
    const z = THREE.MathUtils.lerp(thTopZ, Math.max(thBackZ, neckCenterZ - 0.002), Math.sin(t * Math.PI * 0.5));
    const rx = THREE.MathUtils.lerp(Math.min(safeRx * 0.9, Math.max(0.019, ol.oralRearRx * 0.96)), 0.0115, Math.pow(t, 0.85));
    const ry = THREE.MathUtils.lerp(Math.min(safeRz * 0.72, clamp(ol.oralRearRy * 0.42, 0.0115, 0.0145)), 0.0102, Math.pow(t, 0.85));
    thBaseCenters.push([0, y, z]);
    thBaseRadii.push([rx, ry]);
  }

  const thFrameT: THREE.Vector3[] = [];
  const thFrameN2: THREE.Vector3[] = [];
  for (let r = 0; r < thRings; r++) {
    const prev = thBaseCenters[Math.max(0, r - 1)]!;
    const next = thBaseCenters[Math.min(thRings - 1, r + 1)]!;
    const T = new THREE.Vector3(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    const N1 = new THREE.Vector3(1, 0, 0);
    const N2 = new THREE.Vector3().crossVectors(T, N1).normalize();
    thFrameT.push(T);
    thFrameN2.push(N2);

    const t = r / (thRings - 1);
    const [cx, cy, cz] = thBaseCenters[r]!;
    const [rx, ry] = thBaseRadii[r]!;
    for (let s = 0; s < thRadial; s++) {
      const ang = (s / thRadial) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      const vx = cx + cs * rx;
      const vy = cy + N2.y * sn * ry;
      const vz = cz + N2.z * sn * ry;
      thPos.push(vx, vy, vz);
      thUv.push(s / thRadial, 0.45 * (1 - t));
      if (t < 0.45) tmpC.copy(thC0).lerp(thC1, t / 0.45);
      else tmpC.copy(thC1).lerp(thC2, (t - 0.45) / 0.55);
      thCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let r = 0; r < thRings - 1; r++) {
    for (let s = 0; s < thRadial; s++) {
      const next = (s + 1) % thRadial;
      const a = r * thRadial + s;
      const b = r * thRadial + next;
      const c = (r + 1) * thRadial + s;
      const d = (r + 1) * thRadial + next;
      // (+T) x (+N2) = -N1 (strictly inward into throat lumen)
      thIdx.push(a, c, b, b, c, d);
    }
  }
  // Closed top nasopharyngeal dome cap (r=0) pointing down into lumen (-Y)
  const thTopCapIdx = thPos.length / 3;
  thPos.push(0, thTopY + 0.004, thTopZ);
  thUv.push(0.5, 0.45);
  thCol.push(Math.round(thC0.r * 255), Math.round(thC0.g * 255), Math.round(thC0.b * 255));
  for (let s = 0; s < thRadial; s++) {
    thIdx.push(thTopCapIdx, s, (s + 1) % thRadial);
  }

  // Closed deep bottom lumen shadow cap pointing up into throat (-T)
  const thCapIdx = thPos.length / 3;
  thPos.push(0, thBotY - 0.004, neckCenterZ - 0.004);
  thUv.push(0.5, 0);
  thCol.push(14, 3, 7);
  const lastRingStart = (thRings - 1) * thRadial;
  for (let s = 0; s < thRadial; s++) {
    thIdx.push(thCapIdx, lastRingStart + ((s + 1) % thRadial), lastRingStart + s);
  }

  const throatGeo = new THREE.BufferGeometry();
  throatGeo.setAttribute('position', new THREE.Float32BufferAttribute(thPos, 3));
  throatGeo.setAttribute('uv', new THREE.Float32BufferAttribute(thUv, 2));
  throatGeo.setAttribute('color', new THREE.Uint8BufferAttribute(thCol, 3, true));
  throatGeo.setIndex(thIdx);
  throatGeo.computeVertexNormals();
  geometries.push(throatGeo);
  const throatMat = palatePack.material.clone();
  throatMat.clearcoat = 0;
  throatMat.roughness = 0.72;
  throatMat.specularIntensity = 0.035;
  throatMat.emissiveIntensity = 0.14;
  materials.push(throatMat);
  const throatMesh = new THREE.Mesh(throatGeo, throatMat);
  throatMesh.name = 'pharynx_throat';
  group.add(throatMesh);

  // -------------------------------------------------------------------------
  // 3b. Continuous Watertight Inner-Cheek Buccal & Floor Chamber (`buccal_chamber`)
  //     Clamped strictly inside evaluated head_skin exterior Z across |x| so zero cheek protrusion occurs
  // -------------------------------------------------------------------------
  const CH_BINS = 30;
  const CH_BIN_W = 0.002;
  const skinMaxZByBin = new Float32Array(CH_BINS).fill(-Infinity);
  const yCheekLo = loMetrics.gumY - 0.032;
  const yCheekHi = upMetrics.gumY + 0.022;
  for (let i = 0; i < ev.asset.headSrc.length; i++) {
    const vi = ev.asset.headSrc[i]! * 3;
    const x = ev.bodyPos[vi]! - headJoint.x;
    const y = ev.bodyPos[vi + 1]! - headJoint.y;
    const z = ev.bodyPos[vi + 2]! - headJoint.z;
    if (z > 0.025 && y >= yCheekLo && y <= yCheekHi) {
      const bin = Math.min(CH_BINS - 1, Math.floor(Math.abs(x) / CH_BIN_W));
      if (z > skinMaxZByBin[bin]!) skinMaxZByBin[bin] = z;
    }
  }
  for (let b = 0; b < CH_BINS; b++) {
    if (Number.isFinite(skinMaxZByBin[b]!)) continue;
    let lVal = -Infinity;
    let rVal = -Infinity;
    for (let l = b - 1; l >= 0; l--)
      if (Number.isFinite(skinMaxZByBin[l]!)) {
        lVal = skinMaxZByBin[l]!;
        break;
      }
    for (let r = b + 1; r < CH_BINS; r++)
      if (Number.isFinite(skinMaxZByBin[r]!)) {
        rVal = skinMaxZByBin[r]!;
        break;
      }
    skinMaxZByBin[b] =
      Number.isFinite(lVal) && Number.isFinite(rVal)
        ? (lVal + rVal) * 0.5
        : Number.isFinite(lVal)
          ? lVal
          : Number.isFinite(rVal)
            ? rVal
            : upMetrics.frontZ;
  }
  const safeCheekZ = (absX: number): number => {
    const f = clamp(absX / CH_BIN_W, 0, CH_BINS - 1.001);
    const b0 = Math.floor(f);
    const zSurf = THREE.MathUtils.lerp(skinMaxZByBin[b0]!, skinMaxZByBin[Math.min(CH_BINS - 1, b0 + 1)]!, f - b0);
    return zSurf - 0.0062;
  };

  const bcRadial = 32;
  const bcRings = 12;
  const bcPos: number[] = [];
  const bcUv: number[] = [];
  const bcCol: number[] = [];
  const bcIdx: number[] = [];

  const bcFrontZ = upMetrics.frontZ + 0.0005;
  const bcBackZ = palBackZ - 0.003;
  const bcTopY = palRoofY + 0.001;
  const bcRestBotY = loMetrics.gumY - 0.0035;
  const bcCFront = new THREE.Color('#a3515c');
  const bcCMid = new THREE.Color('#7f2e3c');
  const bcCBack = new THREE.Color('#531522');

  for (let r = 0; r < bcRings; r++) {
    const t = r / (bcRings - 1);
    const zBase = THREE.MathUtils.lerp(bcFrontZ, bcBackZ, t);
    const rx = THREE.MathUtils.lerp(
      upMetrics.halfWidth * 0.96 + Math.sin(t * Math.PI) * 0.0042,
      Math.min(safeRx * 0.94, Math.max(0.0195, ol.oralRearRx + 0.002)),
      Math.pow(t, 0.9),
    );
    const topY = THREE.MathUtils.lerp(bcTopY, palRoofY + 0.001, Math.pow(t, 1.2));
    for (let s = 0; s < bcRadial; s++) {
      const ang = (s / bcRadial) * Math.PI * 2;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang); // -1 = palate roof, +1 = floor of mouth (using T=(0,0,-1), N2=(0,-1,0))
      const vx = cs * rx;
      const vy = sn < 0 ? THREE.MathUtils.lerp(upMetrics.biteY, topY, -sn) : THREE.MathUtils.lerp(upMetrics.biteY, bcRestBotY, sn);
      const cornerCurve = cs * cs * (1 - t) * 0.015;
      const vz = Math.min(zBase - cornerCurve, safeCheekZ(Math.abs(vx)));
      bcPos.push(vx, vy, vz);
      bcUv.push(s / bcRadial, 1 - t * 0.65);
      if (t < 0.55) tmpC.copy(bcCFront).lerp(bcCMid, t / 0.55);
      else tmpC.copy(bcCMid).lerp(bcCBack, (t - 0.55) / 0.45);
      bcCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let r = 0; r < bcRings - 1; r++) {
    for (let s = 0; s < bcRadial; s++) {
      const next = (s + 1) % bcRadial;
      const a = r * bcRadial + s;
      const b = r * bcRadial + next;
      const c = (r + 1) * bcRadial + s;
      const d = (r + 1) * bcRadial + next;
      bcIdx.push(a, c, b, b, c, d);
    }
  }
  const buccalGeo = new THREE.BufferGeometry();
  buccalGeo.setAttribute('position', new THREE.Float32BufferAttribute(bcPos, 3));
  buccalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bcUv, 2));
  buccalGeo.setAttribute('color', new THREE.Uint8BufferAttribute(bcCol, 3, true));
  buccalGeo.setIndex(bcIdx);
  buccalGeo.computeVertexNormals();
  geometries.push(buccalGeo);
  const buccalMesh = new THREE.Mesh(buccalGeo, palatePack.material);
  buccalMesh.name = 'buccal_chamber';
  group.add(buccalMesh);

  // -------------------------------------------------------------------------
  // 4. Lower Jaw Pivot (`lowerOralPivot` around evaluated TMJ hinge) + Teeth & Closed-Loft Tongue
  // -------------------------------------------------------------------------
  const upperArchGroup = buildDentalArchMeshes(chart, upMetrics, false, enamelMat, gumMat, geometries, materials);
  group.add(upperArchGroup);

  const lowerOralPivot = new THREE.Group();
  lowerOralPivot.name = 'lower_oral_pivot';
  lowerOralPivot.position.copy(tmjLocal);
  group.add(lowerOralPivot);

  const lowerArchGroup = buildDentalArchMeshes(chart, loMetrics, true, enamelMat, gumMat, geometries, materials);
  lowerArchGroup.position.copy(tmjLocal).negate();
  lowerOralPivot.add(lowerArchGroup);

  // Watertight Closed Radial-Loft Tongue Mesh (24 radial x 16 rings + closed base & tip poles -> 0 boundary edges)
  const tgRadial = 24;
  const tgRings = 16;
  const tgPos: number[] = [];
  const tgBase: number[] = [];
  const tgUv: number[] = [];
  const tgCol: number[] = [];
  const tgIdx: number[] = [];
  const tgVt: number[] = [];
  const tgAng: number[] = [];

  const tgBaseY = loMetrics.gumY + 0.0022;
  const tgHeight = Math.max(0.0076, Math.abs(loMetrics.biteY - loMetrics.gumY) * 0.92);
  const tgSafeHalfW = loMetrics.halfWidth * 0.6;
  const tgTopCol = new THREE.Color('#df999f');
  const tgSideCol = new THREE.Color('#b8606a');
  const tgUnderCol = new THREE.Color('#8e3d49');

  const evalTongueRingVertex = (vt: number, ang: number): [number, number, number] => {
    const z = THREE.MathUtils.lerp(tgBackZ + 0.002, tgFrontZ, vt);
    const wEnv = vt > 0.45 ? Math.sqrt(Math.max(0, 1 - Math.pow((vt - 0.45) / 0.55, 2))) : 0.88 + (vt / 0.45) * 0.12;
    const hEnv = Math.max(vt < 0.5 ? 0.42 : 0, Math.sin(Math.pow(clamp(vt, 0.01, 0.999), 0.72) * Math.PI));
    const cs = Math.cos(ang);
    const sn = Math.sin(ang); // +1 = dorsal surface, -1 = ventral underside
    const x = cs * tgSafeHalfW * wEnv;
    const archCrown = Math.sin(vt * Math.PI * 0.85) * 0.0036;
    const sulcus = sn > 0 ? Math.exp(-(cs * cs) / 0.24) * 0.0011 * Math.sin(vt * Math.PI) * sn : 0;
    const frenulum =
      sn < 0
        ? THREE.MathUtils.smoothstep(vt, 0.32, 0.52) * (1 - THREE.MathUtils.smoothstep(vt, 0.68, 0.88)) * Math.exp(-(cs * cs) / 0.06) * 0.0014 * -sn
        : 0;
    const midY = tgBaseY + (1 - vt) * -0.0015 + (vt > 0.75 ? -0.001 * ((vt - 0.75) / 0.25) : 0);
    const y =
      midY +
      (sn >= 0 ? sn * (tgHeight * 0.58 * Math.max(0.18, hEnv) + archCrown) - sulcus : sn * (tgHeight * 0.32 * Math.max(0.18, hEnv)) - frenulum);
    return [x - tmjLocal.x, y - tmjLocal.y, z - tmjLocal.z];
  };

  for (let r = 0; r < tgRings; r++) {
    const vt = 0.04 + (r / (tgRings - 1)) * 0.93; // 0.04 .. 0.97 interior rings
    for (let s = 0; s < tgRadial; s++) {
      const ang = (s / tgRadial) * Math.PI * 2;
      const [lx, ly, lz] = evalTongueRingVertex(vt, ang);
      const sn = Math.sin(ang);
      tgPos.push(lx, ly, lz);
      tgBase.push(lx, ly, lz);
      tgUv.push(Math.cos(ang) * 0.5 + 0.5, vt);
      tgVt.push(vt);
      tgAng.push(ang);

      if (sn >= 0) {
        tmpC
          .copy(tgSideCol)
          .lerp(tgTopCol, sn * 0.85)
          .multiplyScalar(0.75 + 0.25 * vt);
      } else {
        tmpC
          .copy(tgSideCol)
          .lerp(tgUnderCol, -sn * 0.88)
          .multiplyScalar(0.78 + 0.22 * vt);
      }
      tgCol.push(Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255));
    }
  }
  for (let r = 0; r < tgRings - 1; r++) {
    for (let s = 0; s < tgRadial; s++) {
      const next = (s + 1) % tgRadial;
      const a = r * tgRadial + s;
      const b = r * tgRadial + next;
      const c = (r + 1) * tgRadial + s;
      const d = (r + 1) * tgRadial + next;
      // Frame N1=+X, N2=+Y, T=+Z => (+N2) x (+T) = +N1 (outward!)
      tgIdx.push(a, b, c, b, d, c);
    }
  }
  // Posterior base pole (vt=0) and anterior rounded tip apex pole (vt=1)
  const tgBasePole = tgPos.length / 3;
  const [, by, bz] = evalTongueRingVertex(0.0, 0);
  const bx = -tmjLocal.x;
  tgPos.push(bx, by, bz);
  tgBase.push(bx, by, bz);
  tgUv.push(0.5, 0);
  tgVt.push(0);
  tgAng.push(0);
  tgCol.push(Math.round(tgUnderCol.r * 210), Math.round(tgUnderCol.g * 210), Math.round(tgUnderCol.b * 210));
  for (let s = 0; s < tgRadial; s++) {
    tgIdx.push(tgBasePole, (s + 1) % tgRadial, s);
  }

  const tgTipPole = tgPos.length / 3;
  const [, ty, tz] = evalTongueRingVertex(1.0, 0);
  const tx = -tmjLocal.x;
  tgPos.push(tx, ty, tz);
  tgBase.push(tx, ty, tz);
  tgUv.push(0.5, 1);
  tgVt.push(1);
  tgAng.push(Math.PI * 0.5);
  tgCol.push(Math.round(tgTopCol.r * 245), Math.round(tgTopCol.g * 245), Math.round(tgTopCol.b * 245));
  const tgLastRing = (tgRings - 1) * tgRadial;
  for (let s = 0; s < tgRadial; s++) {
    tgIdx.push(tgTipPole, tgLastRing + s, tgLastRing + ((s + 1) % tgRadial));
  }

  const tongueGeo = new THREE.BufferGeometry();
  tongueGeo.setAttribute('position', new THREE.Float32BufferAttribute(tgPos, 3));
  tongueGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tgUv, 2));
  tongueGeo.setAttribute('color', new THREE.Uint8BufferAttribute(tgCol, 3, true));
  tongueGeo.setIndex(tgIdx);
  tongueGeo.computeVertexNormals();
  geometries.push(tongueGeo);

  const tongueMesh = new THREE.Mesh(tongueGeo, tonguePack.material);
  tongueMesh.name = 'tongue';
  lowerOralPivot.add(tongueMesh);

  // -------------------------------------------------------------------------
  // 5. Animation State & Live Deformation Controller
  // -------------------------------------------------------------------------
  const state: Required<OralAnimationInput> = {
    mode: pal.oralState?.mode ?? (pal.speaking ? 'speaking' : 'auto'),
    jawOpen: pal.oralState?.jawOpen ?? -1, // < 0 means driven automatically
    lipOpen: pal.oralState?.lipOpen ?? -1,
    lipPurse: pal.oralState?.lipPurse ?? 0,
    strawDiameterMm: pal.oralState?.strawDiameterMm ?? 0,
    popsicleMode: pal.oralState?.popsicleMode ?? 'none',
    throatExpansion: pal.oralState?.throatExpansion ?? -1,
    tongueOut: pal.oralState?.tongueOut ?? -1,
    tongueLift: pal.oralState?.tongueLift ?? 0,
    swallowTrigger: pal.oralState?.swallowTrigger ?? 0,
  };

  let curJaw = 0;
  let curThroatExp = 0;
  let curTongueOut = 0;
  let curTongueLift = 0;
  let lastSwallowTrigger = state.swallowTrigger;
  let swallowTimer = -1; // >= 0 during 1.15s swallow wave
  let nextIdleSwallowAt = 11.5;
  let curThroatRadiusMm = thBaseRadii[3]![0] * 1000;
  let curUvulaZ = uvulaBaseZ;
  let curTongueMidZ = (tgBackZ + tgFrontZ) * 0.5;

  const setOralState = (next: Partial<OralAnimationInput>) => {
    if (next.mode !== undefined) state.mode = next.mode;
    if (next.jawOpen !== undefined) state.jawOpen = next.jawOpen;
    if (next.lipOpen !== undefined) state.lipOpen = next.lipOpen;
    if (next.lipPurse !== undefined) state.lipPurse = next.lipPurse;
    if (next.strawDiameterMm !== undefined) state.strawDiameterMm = next.strawDiameterMm;
    if (next.popsicleMode !== undefined) state.popsicleMode = next.popsicleMode;
    if (next.throatExpansion !== undefined) state.throatExpansion = next.throatExpansion;
    if (next.tongueOut !== undefined) state.tongueOut = next.tongueOut;
    if (next.tongueLift !== undefined) state.tongueLift = next.tongueLift;
    if (next.swallowTrigger !== undefined && next.swallowTrigger !== lastSwallowTrigger) {
      lastSwallowTrigger = next.swallowTrigger;
      swallowTimer = 0;
    }
    if (next.mode === 'swallow') swallowTimer = 0;
  };

  const update = (dtSeconds: number, elapsedSeconds: number, ctx: OralUpdateContext): OralFrameResult => {
    const dt = clamp(dtSeconds, 0, 0.1);
    const mode = state.mode === 'auto' && ctx.speaking ? 'speaking' : state.mode;

    // Periodic idle swallow every ~14s when not explicitly locked open
    if (mode === 'auto' && swallowTimer < 0 && elapsedSeconds >= nextIdleSwallowAt && ctx.baseJawOpen < 0.25) {
      swallowTimer = 0;
      nextIdleSwallowAt = elapsedSeconds + 13.5;
    }

    let swallowPhase = -1;
    if (swallowTimer >= 0) {
      swallowTimer += dt;
      if (swallowTimer <= 1.15) swallowPhase = swallowTimer / 1.15;
      else {
        swallowTimer = -1;
        if (state.mode === 'swallow') state.mode = 'auto';
      }
    }

    // Target jaw, throat expansion, tongue posture from mode / manual sliders / character context
    const speechWave = mode === 'speaking' ? 0.24 + 0.16 * Math.abs(Math.sin(elapsedSeconds * 6.8) * Math.cos(elapsedSeconds * 2.9 + 0.5)) : 0;
    const yawnCurve = mode === 'yawn' ? 0.5 + 0.5 * Math.sin(elapsedSeconds * 1.4 - Math.PI * 0.5) : 0;

    let targetJaw = ctx.baseJawOpen;
    if (mode === 'wide-open') targetJaw = Math.max(targetJaw, 0.88);
    else if (mode === 'yawn') targetJaw = Math.max(targetJaw, 0.18 + yawnCurve * 0.78);
    else if (mode === 'speaking') targetJaw = Math.max(targetJaw, speechWave);
    else if (mode === 'rest') targetJaw = 0;
    if (state.jawOpen >= 0) targetJaw = clamp(state.jawOpen, 0, 1);

    let targetThroat =
      mode === 'wide-open'
        ? 0.65
        : mode === 'yawn'
          ? 0.2 + yawnCurve * 0.72
          : mode === 'speaking'
            ? 0.22 + speechWave * 0.4
            : clamp(ctx.baseJawOpen * 0.55, 0, 0.5);
    if (state.throatExpansion >= 0) targetThroat = clamp(state.throatExpansion, 0, 1);

    let targetTongueOut = state.tongueOut >= 0 ? clamp(state.tongueOut, 0, 1) : 0;
    let targetTongueLift = clamp(state.tongueLift, -1, 1);
    if (state.popsicleMode === 'lick') {
      const lickWave = 0.5 + 0.5 * Math.sin(elapsedSeconds * 4.2);
      targetTongueOut = 0.58 + lickWave * 0.42;
      targetTongueLift = 0.05 + lickWave * 0.85;
    } else if (state.popsicleMode === 'suck') {
      targetTongueOut = Math.min(targetTongueOut, 0.18);
      targetTongueLift = Math.min(targetTongueLift, 0.08);
    }

    if (swallowPhase >= 0) {
      targetJaw = Math.min(targetJaw, 0.08);
      targetTongueOut = 0;
    }

    const lerpRate = dt > 0 ? clamp(dt * 10.5, 0.15, 1) : 1;
    curJaw = THREE.MathUtils.lerp(curJaw, targetJaw, lerpRate);
    curThroatExp = THREE.MathUtils.lerp(curThroatExp, targetThroat, lerpRate);
    curTongueOut = THREE.MathUtils.lerp(curTongueOut, targetTongueOut, lerpRate);
    curTongueLift = THREE.MathUtils.lerp(curTongueLift, targetTongueLift, lerpRate);

    // Visibility & progressive occlusion culling: skip hidden oral sub-meshes & CPU deformation when closed/shallow
    const strawDiameterMm = clamp(state.strawDiameterMm, 0, 12);
    const relaxed = ctx.expression === 'neutral' || ctx.expression === 'calm' || mode === 'rest';
    const atRest = curJaw < 0.001 && curTongueOut < 0.001 && relaxed;
    const lipOpen = strawDiameterMm > 0 ? 0 : state.lipOpen < 0 ? (atRest ? 0 : -1) : clamp(state.lipOpen, 0, 1);
    const aperture = lipOpen < 0 ? curJaw : lipOpen;
    const isVisible = lipOpen < 0 || aperture > 0;
    group.visible = isVisible;

    const hyoidLift = swallowPhase >= 0 ? Math.sin(swallowPhase * Math.PI) * 0.85 : curThroatExp * 0.25;
    const nostrilFlare = clamp(curThroatExp * 0.55 + yawnCurve * 0.4 + clamp(ctx.exertionPct / 100, 0, 1) * 0.35, 0, 0.85);
    const neckStrain = clamp(hyoidLift * 0.55 + curThroatExp * 0.28, 0, 0.75);
    const frame = {
      effectiveJawOpen: curJaw,
      lipOpen,
      lipPurse: clamp(state.lipPurse, 0, 1),
      strawDiameterMm,
      popsicleMode: state.popsicleMode,
      throatExpansion: curThroatExp,
      hyoidLift,
      nostrilFlare,
      neckStrain,
    };
    if (!isVisible) return frame;

    const showDeepThroat = aperture > 0.22;
    const showPalate = aperture > 0.14;
    // The head already supplies a continuous, animated cheek wall. Only
    // render the procedural chamber in an isolated anatomy view.
    const showBuccal = !ctx.skinnedLiningVisible && aperture > 0.08;
    throatMesh.visible = showDeepThroat;
    uvulaMesh.visible = showDeepThroat;
    palateMesh.visible = showPalate;
    buccalMesh.visible = showBuccal;

    // 1. TMJ Jaw rotation on lower teeth + gums + tongue (calibrated against MakeHuman open inner lower lip)
    const jawAngle = curJaw * 0.44;
    lowerOralPivot.rotation.x = jawAngle;
    lowerOralPivot.position.set(tmjLocal.x, tmjLocal.y - curJaw * 0.0048, tmjLocal.z - curJaw * 0.0072);

    // 2. Soft palate lift & faucial pillar dilation
    const breathPhase = Math.sin(elapsedSeconds * 1.75);
    const exertionScale = 0.04 + clamp(ctx.exertionPct / 100, 0, 1) * 0.07;
    const swallowVelumLift = swallowPhase >= 0 ? Math.sin(Math.min(1, swallowPhase * 2) * Math.PI) * 0.65 : 0;
    const palateLift = clamp(curThroatExp * 0.72 + yawnCurve * 0.35 + swallowVelumLift, 0, 1.15);

    if (showPalate) {
      const pAttr = palateGeo.getAttribute('position') as THREE.BufferAttribute;
      const pArr = pAttr.array as Float32Array;
      for (let i = 0; i < palLiftWeights.length; i++) {
        const lw = palLiftWeights[i]!;
        const fw = palFaucialWeights[i]!;
        pArr[i * 3] = palBasePos[i * 3]! + fw * curThroatExp * 0.0046;
        pArr[i * 3 + 1] = palBasePos[i * 3 + 1]! + lw * (palateLift * 0.0045 + breathPhase * 0.0004);
        pArr[i * 3 + 2] = palBasePos[i * 3 + 2]! - lw * swallowVelumLift * 0.0018;
      }
      pAttr.needsUpdate = true;
      palateGeo.computeVertexNormals();
      palateGeo.computeBoundingBox();
    }

    const dilationAmt = clamp(curThroatExp * 0.48 + breathPhase * exertionScale, -0.05, 0.56);
    const [th0BaseRx] = thBaseRadii[0]!;
    const th0Mul = Math.max(0.45, 1 + dilationAmt * 0.35);
    const th0Rx = Math.min(safeRx, th0BaseRx * th0Mul);

    if (showDeepThroat) {
      // 3. Uvula animation (tracks soft palate lift + gentle breathing flutter + vocal shimmer)
      const uvulaY = uvulaBaseY + palateLift * 0.002 + swallowVelumLift * 0.002;
      const uvulaZ = uvulaBaseZ - swallowVelumLift * 0.0018;
      uvulaMesh.position.set(0, uvulaY, uvulaZ);
      const speakJitter = mode === 'speaking' ? Math.sin(elapsedSeconds * 24) * 0.08 : 0;
      uvulaMesh.rotation.x = 0.14 + breathPhase * 0.07 + curThroatExp * 0.18 + speakJitter;
      uvulaMesh.rotation.z = Math.sin(elapsedSeconds * 1.35) * 0.045;
      curUvulaZ = uvulaZ;

      // 4. Expandable Animated Pharyngeal Throat (clamped strictly inside neckLumen)
      const tAttr = throatGeo.getAttribute('position') as THREE.BufferAttribute;
      const tArr = tAttr.array as Float32Array;
      const wavePos = swallowPhase >= 0 ? swallowPhase * (thRings - 0.5) : -10;

      for (let r = 0; r < thRings; r++) {
        const t = r / (thRings - 1);
        const [cx, cy, cz] = thBaseCenters[r]!;
        const [baseRx, baseRy] = thBaseRadii[r]!;
        const bell = r === 0 ? 0.35 : Math.sin(((r - 0.3) / (thRings - 1)) * Math.PI);
        const swallowConstrict = swallowPhase >= 0 ? Math.exp(-Math.pow(r - wavePos, 2) / 1.7) * 0.44 : 0;
        const mul = Math.max(0.45, 1 + dilationAmt * bell - swallowConstrict);

        const rx = Math.min(safeRx, baseRx * mul);
        const ry = Math.min(safeRz, baseRy * (1 + (mul - 1) * 0.9));
        if (r === 3) curThroatRadiusMm = rx * 1000;

        const N2 = thFrameN2[r]!;
        for (let s = 0; s < thRadial; s++) {
          const idx = r * thRadial + s;
          const ang = (s / thRadial) * Math.PI * 2;
          const cs = Math.cos(ang);
          const sn = Math.sin(ang);
          const vx = clamp(cx + cs * rx, -safeRx, safeRx);
          const vy = cy + N2.y * sn * ry + palateLift * (1 - t) * 0.0022;
          const vz = Math.max(minSafeThroatZ, clamp(cz + N2.z * sn * ry, neckCenterZ - safeRz, neckCenterZ + safeRz));
          tArr[idx * 3] = vx;
          tArr[idx * 3 + 1] = vy;
          tArr[idx * 3 + 2] = vz;
        }
      }
      tAttr.needsUpdate = true;
      throatGeo.computeVertexNormals();
      throatGeo.computeBoundingBox();
    }

    if (showBuccal) {
      // 4b. Dynamic Buccal Cheek & Floor-of-Mouth Tracking (tracks jaw opening & throat expansion seamlessly)
      const bAttr = buccalGeo.getAttribute('position') as THREE.BufferAttribute;
      const bArr = bAttr.array as Float32Array;
      for (let r = 0; r < bcRings; r++) {
        const t = r / (bcRings - 1);
        const zBase = THREE.MathUtils.lerp(bcFrontZ, bcBackZ, t);
        const rx = THREE.MathUtils.lerp(
          upMetrics.halfWidth * 0.96 + Math.sin(t * Math.PI) * 0.0042,
          Math.min(safeRx * 0.94, Math.max(th0Rx + 0.001, ol.oralRearRx + 0.002)),
          Math.pow(t, 0.9),
        );
        const topY = THREE.MathUtils.lerp(bcTopY + palateLift * 0.002 * THREE.MathUtils.smoothstep(t, 0.5, 1), palRoofY + 0.001, Math.pow(t, 1.2));
        const botY = THREE.MathUtils.lerp(bcRestBotY - curJaw * 0.024, loMetrics.gumY - 0.004 - curJaw * 0.018, Math.pow(t, 1.15));
        const midY = (topY + botY) * 0.5;
        for (let s = 0; s < bcRadial; s++) {
          const idx = r * bcRadial + s;
          const ang = (s / bcRadial) * Math.PI * 2;
          const cs = Math.cos(ang);
          const sn = Math.sin(ang);
          const vx = cs * rx;
          const vy = sn < 0 ? THREE.MathUtils.lerp(midY, topY, -sn) : THREE.MathUtils.lerp(midY, botY, sn);
          const zPull = sn > 0 ? (1 - t) * curJaw * 0.011 * sn : 0;
          const cornerCurve = cs * cs * (1 - t) * 0.015;
          const vz = Math.min(zBase - cornerCurve - zPull, safeCheekZ(Math.abs(vx)));
          bArr[idx * 3] = vx;
          bArr[idx * 3 + 1] = vy;
          bArr[idx * 3 + 2] = vz;
        }
      }
      bAttr.needsUpdate = true;
      buccalGeo.computeVertexNormals();
      buccalGeo.computeBoundingBox();
    }

    // 5. Articulated Watertight Tongue Deformation (posterior depression, protrusion over incisors, curl, swallow)
    const tgAttr = tongueGeo.getAttribute('position') as THREE.BufferAttribute;
    const tgArr = tgAttr.array as Float32Array;
    const postDepress = curThroatExp * 0.0082 + curJaw * 0.003 + yawnCurve * 0.0024;
    const speakRipple = mode === 'speaking' ? Math.sin(elapsedSeconds * 8.2) * 0.002 : 0;
    const swallowPress = swallowPhase >= 0 ? Math.sin(Math.min(1, swallowPhase * 1.4) * Math.PI) * 0.0042 : 0;
    let midZSum = 0;
    let midZCount = 0;

    for (let i = 0; i < tgVt.length; i++) {
      const vt = tgVt[i]!;
      const ang = tgAng[i]!;
      const isTopW = 0.5 + 0.5 * Math.sin(ang);
      let lx = tgBase[i * 3]!;
      let ly = tgBase[i * 3 + 1]!;
      let lz = tgBase[i * 3 + 2]!;

      // Posterior root depression clears view of uvula & expanded throat without inverting cross-section
      const postW = THREE.MathUtils.smoothstep(vt, 0.02, 0.16) * (1 - THREE.MathUtils.smoothstep(vt, 0.28, 0.8));
      const rootSink = (1 - THREE.MathUtils.smoothstep(vt, 0.02, 0.8)) * postDepress * 0.78;
      ly -= rootSink + postDepress * 0.22 * postW * isTopW;

      // Protrusion forward along Z with clean upward clearance arc over lower incisors
      const protW = THREE.MathUtils.smoothstep(vt, 0.15, 0.98);
      const liftOverIncisors = curTongueOut * Math.sin(Math.min(1, Math.max(0, (vt - 0.15) / 0.85)) * Math.PI * 0.85) * 0.0105;
      lz += curTongueOut * 0.019 * protW;
      ly += liftOverIncisors;
      lx *= 1 - curTongueOut * 0.14 * protW;

      // Tip lift/curl + speaking ripple + swallow bolus wave
      const tipW = THREE.MathUtils.smoothstep(vt, 0.48, 1.0);
      ly += curTongueLift * 0.0062 * tipW;
      lz -= Math.max(0, curTongueLift) * 0.003 * tipW;
      ly += speakRipple * Math.sin(vt * Math.PI * 1.4);

      if (swallowPress > 0) {
        const bolus = Math.exp(-Math.pow(vt - (1 - swallowPhase), 2) / 0.14);
        ly += swallowPress * (0.5 + 0.5 * bolus) * (1 - Math.abs(Math.cos(ang)) * 0.3);
      }

      tgArr[i * 3] = lx;
      tgArr[i * 3 + 1] = ly;
      tgArr[i * 3 + 2] = lz;

      if (Math.sin(ang) > 0.35 && vt >= 0.42 && vt <= 0.58) {
        midZSum += lz + lowerOralPivot.position.z;
        midZCount++;
      }
    }
    if (midZCount > 0) curTongueMidZ = midZSum / midZCount;
    tgAttr.needsUpdate = true;
    tongueGeo.computeVertexNormals();
    tongueGeo.computeBoundingBox();

    return frame;
  };

  const getDebugMetrics = (): OralDebugMetrics => ({
    jawOpen: curJaw,
    throatExpansion: curThroatExp,
    throatRadiusMm: Math.round(curThroatRadiusMm * 100) / 100,
    uvulaZ: curUvulaZ,
    tongueMidZ: curTongueMidZ,
    visibleTeethCount: chart.teeth.filter((t) => t.slotIndex >= 0 && t.condition !== 'missing').length,
  });

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, update, setOralState, getDebugMetrics, dispose };
}
