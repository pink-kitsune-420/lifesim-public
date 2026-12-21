// Inclusive 3D Base Body Hair & Stubble Builder.
// Renders Base anatomical zones (`face`, `underarms`, `arms`, `chest`, `abdomen`, `back`, `legs`)
// using Anatomy Detail's `bodyHairTier` ('tint' | 'shells3' | 'cards-near' | 'cards+shells'):
// - Stubble (0.4-2 mm): shader pore/follicle dot micro-relief + coarse shade (+ brief irritation flush).
// - Short & Natural (2-18 mm): torso surface tint/pores + lightweight bone-anchored layered shells & strand cards.
// Zero adult intimate zones; never mutates shared skinMat.

import * as THREE from 'three';
import { BASE_HAIR_ZONE_META, effectiveHairDensity, hairVisualStage, type BodyHairProfile, type HairZoneState } from '@lifesim/bundled';
import type { BodyHairTier } from './anatomy-detail';
import type { Rig3DSurfaceAnchorName, Rig3DSurfaceRegionHandle, Rig3DSurfaceRegionSpec } from './surface-regions';

export interface BodyHairController {
  update(opts: {
    bodyHair?: BodyHairProfile;
    hairHex: string;
    dressState?: string;
    topStyle?: string;
    bottomStyle?: string;
    tier: BodyHairTier;
  }): void;
  dispose(): void;
}

function createStrandCardTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const dt = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    return dt;
  }
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 110; i++) {
      const x = 16 + ((i * 53) % 224);
      const y = 8 + ((i * 37) % 140);
      const tilt = ((i % 7) - 3) * 4.5;
      const len = 42 + (i % 5) * 12;
      const alpha = 0.28 + (i % 4) * 0.16;
      ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.6 + (i % 3) * 0.65;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + tilt, y + len * 0.52, x + tilt * 1.4, Math.min(248, y + len));
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCurvedPatchGeo(widthM: number, heightM: number, curveR: number, segsX = 4, segsY = 4): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(widthM, heightM, segsX, segsY);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const zBend = curveR > 0 ? -(x * x) / (2 * curveR) : 0;
    pos.setZ(i, pos.getZ(i) + zBend);
  }
  geo.computeVertexNormals();
  return geo;
}

interface StrandZoneCluster {
  zoneId: string;
  group: THREE.Group;
  cards: THREE.Mesh[];
  shells: THREE.Mesh[];
  baseScales: THREE.Vector3[];
}

export function createBaseBodyHairController(opts: {
  bonesByName: Record<string, THREE.Bone>;
  registerSurfaceRegion?: (spec: Rig3DSurfaceRegionSpec) => Rig3DSurfaceRegionHandle | null;
}): BodyHairController {
  const { bonesByName, registerSurfaceRegion } = opts;
  const geometries: THREE.BufferGeometry[] = [];
  const regions = new Map<string, Rig3DSurfaceRegionHandle>();
  const cardTex = createStrandCardTexture();

  const cardMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3d2820'),
    map: cardTex,
    alphaMap: cardTex,
    transparent: true,
    alphaTest: 0.14,
    opacity: 0.78,
    roughness: 0.86,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shellMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3d2820'),
    map: cardTex,
    alphaMap: cardTex,
    transparent: true,
    alphaTest: 0.08,
    opacity: 0.36,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const clusters: StrandZoneCluster[] = [];
  const makeCluster = (
    zoneId: string,
    boneName: string,
    patches: { pos: [number, number, number]; rot: [number, number, number]; w: number; h: number; curve: number }[],
  ) => {
    const bone = bonesByName[boneName];
    if (!bone) return;
    const g = new THREE.Group();
    g.name = `base_body_hair_${zoneId}`;
    g.visible = false;
    bone.add(g);
    const cards: THREE.Mesh[] = [];
    const shells: THREE.Mesh[] = [];
    const baseScales: THREE.Vector3[] = [];
    for (const p of patches) {
      const geo = buildCurvedPatchGeo(p.w, p.h, p.curve, 3, 3);
      geometries.push(geo);
      const card = new THREE.Mesh(geo, cardMat);
      card.userData.isNonStructural = false;
      card.position.set(...p.pos);
      card.rotation.set(...p.rot);
      card.renderOrder = 2;
      g.add(card);
      cards.push(card);
      baseScales.push(new THREE.Vector3(1, 1, 1));

      // Lightweight raised fur-shell fin for shells3 / cards+shells tiers
      const sGeo = buildCurvedPatchGeo(p.w * 0.95, p.h * 0.92, p.curve, 2, 2);
      geometries.push(sGeo);
      const shell = new THREE.Mesh(sGeo, shellMat);
      shell.userData.isNonStructural = false;
      shell.position.set(p.pos[0], p.pos[1], p.pos[2] + (p.pos[2] >= 0 ? 0.0025 : -0.0025));
      shell.rotation.set(...p.rot);
      shell.renderOrder = 2;
      g.add(shell);
      shells.push(shell);
    }
    clusters.push({ zoneId, group: g, cards, shells, baseScales });
  };

  makeCluster('underarms', 'upperChest', [
    { pos: [-0.115, 0.02, 0.008], rot: [0.1, -1.2, 0.2], w: 0.045, h: 0.055, curve: 0.06 },
    { pos: [0.115, 0.02, 0.008], rot: [0.1, 1.2, -0.2], w: 0.045, h: 0.055, curve: 0.06 },
  ]);
  makeCluster('chest', 'upperChest', [{ pos: [0, 0.03, 0.088], rot: [-0.08, 0, 0], w: 0.14, h: 0.12, curve: 0.14 }]);
  makeCluster('abdomen', 'spine', [{ pos: [0, 0.02, 0.085], rot: [0.05, 0, 0], w: 0.055, h: 0.13, curve: 0.1 }]);
  makeCluster('back', 'upperChest', [{ pos: [0, 0.03, -0.095], rot: [0.08, Math.PI, 0], w: 0.16, h: 0.14, curve: 0.16 }]);
  makeCluster('arms', 'forearmL', [{ pos: [0, -0.08, 0.032], rot: [0, 0.35, 0], w: 0.055, h: 0.15, curve: 0.05 }]);
  makeCluster('arms', 'forearmR', [{ pos: [0, -0.08, 0.032], rot: [0, -0.35, 0], w: 0.055, h: 0.15, curve: 0.05 }]);
  makeCluster('legs', 'shinL', [{ pos: [0, -0.14, 0.048], rot: [0, 0, 0], w: 0.085, h: 0.24, curve: 0.065 }]);
  makeCluster('legs', 'shinR', [{ pos: [0, -0.14, 0.048], rot: [0, 0, 0], w: 0.085, h: 0.24, curve: 0.065 }]);

  let lastSurfaceKey = '';

  const zoneExposed = (zoneId: string, dressState?: string, topStyle?: string, bottomStyle?: string): boolean => {
    if (dressState === 'uncensored' || dressState === 'basewear') return true;
    if (zoneId === 'face') return true;
    if (zoneId === 'arms') return topStyle === 'tank' || topStyle === 'tee' || !topStyle;
    if (zoneId === 'legs') return bottomStyle === 'shorts' || bottomStyle === 'skirt';
    return false;
  };

  const syncSurfaceRegions = (bodyHair: BodyHairProfile, hairHex: string, exposedTrunk: boolean) => {
    if (!registerSurfaceRegion) return;
    const regionZones: { zoneId: string; id: string; anchor: Rig3DSurfaceAnchorName; uOff: number; vOff: number; ru: number; rv: number }[] = [
      { zoneId: 'chest', id: 'base.hair.chestL', anchor: 'chestL', uOff: 18, vOff: -12, ru: 65, rv: 68 },
      { zoneId: 'chest', id: 'base.hair.chestR', anchor: 'chestR', uOff: -18, vOff: -12, ru: 65, rv: 68 },
      { zoneId: 'abdomen', id: 'base.hair.abdomen', anchor: 'pelvisAnterior', uOff: 0, vOff: 78, ru: 44, rv: 78 },
    ];
    for (const spec of regionZones) {
      const z: HairZoneState | undefined = bodyHair.zones[spec.zoneId];
      const stage = hairVisualStage(z);
      const eff = effectiveHairDensity(z);
      const active = bodyHair.enabled && exposedTrunk && eff > 0.03 && stage !== 'smooth';
      if (!active && !(z && z.irritation > 0.06 && exposedTrunk)) {
        const existing = regions.get(spec.id);
        if (existing) {
          existing.dispose();
          regions.delete(spec.id);
        }
        continue;
      }
      const weightStrength = active ? Math.min(0.65, eff * (stage === 'stubble' ? 0.34 : stage === 'short' ? 0.48 : 0.62)) : 0;
      const irrit = Math.min(0.35, (z?.irritation ?? 0) * 0.4);
      const handle = regions.get(spec.id);
      if (handle) handle.dispose();
      const next = registerSurfaceRegion({
        id: spec.id,
        anchor: spec.anchor,
        centerOffsetMm: { u: spec.uOff, v: spec.vOff },
        radiusMm: { u: spec.ru, v: spec.rv, depth: 55 },
        refineLevels: 0,
        tint: [
          ...(weightStrength > 0
            ? [
                {
                  colorHex: hairHex,
                  weight: (u: number, v: number) => {
                    const radial = Math.exp(-((u / (spec.ru * 0.72)) ** 2) - (v / (spec.rv * 0.72)) ** 2);
                    const grain = 0.78 + 0.22 * Math.sin(u * 0.75 + v * 0.55) * Math.cos(u * 0.41 - v * 0.63);
                    return weightStrength * radial * grain;
                  },
                },
              ]
            : []),
          ...(irrit > 0.02
            ? [
                {
                  colorHex: '#d85c68',
                  weight: (u: number, v: number) => irrit * Math.exp(-((u / (spec.ru * 0.75)) ** 2) - (v / (spec.rv * 0.75)) ** 2),
                },
              ]
            : []),
        ],
        detail: active
          ? [
              {
                pattern: 'pores',
                scaleMm: stage === 'stubble' ? 1.4 : 2.1,
                strengthMm: (u: number, v: number) =>
                  eff * (stage === 'stubble' ? 0.95 : 0.45) * Math.exp(-((u / (spec.ru * 0.75)) ** 2) - (v / (spec.rv * 0.75)) ** 2),
              },
            ]
          : undefined,
      });
      if (next) regions.set(spec.id, next);
      else regions.delete(spec.id);
    }
  };

  const update: BodyHairController['update'] = ({ bodyHair, hairHex, dressState, topStyle, bottomStyle, tier }) => {
    cardMat.color.set(hairHex);
    shellMat.color.set(hairHex);

    if (!bodyHair || !bodyHair.enabled) {
      for (const c of clusters) c.group.visible = false;
      for (const r of regions.values()) r.dispose();
      regions.clear();
      lastSurfaceKey = '';
      return;
    }

    const useCards = tier === 'cards-near' || tier === 'cards+shells';
    const useShells = tier === 'shells3' || tier === 'cards+shells';

    for (const cl of clusters) {
      const z = bodyHair.zones[cl.zoneId];
      const stage = hairVisualStage(z);
      const eff = effectiveHairDensity(z);
      const exposed = zoneExposed(cl.zoneId, dressState, topStyle, bottomStyle);
      const showVolumetric = exposed && eff > 0.05 && (stage === 'short' || stage === 'natural') && (useCards || useShells);
      cl.group.visible = showVolumetric;
      if (!showVolumetric || !z) continue;
      const meta = BASE_HAIR_ZONE_META[cl.zoneId as keyof typeof BASE_HAIR_ZONE_META];
      const lenRatio = Math.max(0.25, Math.min(1.1, z.lengthMm / Math.max(1, meta?.maxLengthMm ?? 14)));
      const densityScale = 0.45 + 0.55 * eff;
      cl.group.scale.set(1, 0.6 + 0.4 * lenRatio, 1);
      for (let i = 0; i < cl.cards.length; i++) {
        cl.cards[i]!.visible = useCards;
        cl.shells[i]!.visible = useShells;
        cl.cards[i]!.scale.setScalar(densityScale);
        cl.shells[i]!.scale.setScalar(densityScale);
      }
    }

    const chest = bodyHair.zones.chest;
    const abd = bodyHair.zones.abdomen;
    const exposedTrunk = zoneExposed('chest', dressState, topStyle, bottomStyle);
    const sKey = [
      hairHex,
      exposedTrunk,
      chest ? `${chest.lengthMm.toFixed(1)}:${effectiveHairDensity(chest).toFixed(2)}:${chest.irritation.toFixed(1)}` : '0',
      abd ? `${abd.lengthMm.toFixed(1)}:${effectiveHairDensity(abd).toFixed(2)}:${abd.irritation.toFixed(1)}` : '0',
    ].join('|');
    if (sKey !== lastSurfaceKey) {
      lastSurfaceKey = sKey;
      syncSurfaceRegions(bodyHair, hairHex, exposedTrunk);
    }
  };

  const dispose = () => {
    for (const c of clusters) c.group.removeFromParent();
    clusters.length = 0;
    for (const r of regions.values()) r.dispose();
    regions.clear();
    for (const g of geometries) g.dispose();
    geometries.length = 0;
    cardMat.dispose();
    shellMat.dispose();
    cardTex.dispose();
  };

  return { update, dispose };
}
