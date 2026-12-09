import * as THREE from 'three';
import { mixHex, type CharacterRamps, type RigPalette } from '@lifesim/bundled';
import type { ArtStyleRender } from '@lifesim/images';
import { createAnimeToonMaterial } from './anime-toon-material';
import { applyHeadExpressionMorph, type HeadExpressionMorphs, type HeadFeatureAnchors } from './sculpted-anatomy';
import type { RigStyleProfile } from './style-profile';

export interface FacialRigController {
  group: THREE.Group;
  setExpression: (expr: string) => void;
  update: (dtSeconds: number, elapsedSeconds: number) => void;
  dispose: () => void;
}

const EYE_VERTEX_SHADER = /* glsl */ `
varying vec3 vLocalDir;
varying vec3 vViewDirLocal;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

void main() {
  vLocalDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec3 camLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  vViewDirLocal = normalize(camLocal - position);
  gl_Position = projectionMatrix * mv;
}
`;

const EYE_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vLocalDir;
varying vec3 vViewDirLocal;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;

uniform vec3 uSclera;
uniform vec3 uScleraShadow;
uniform vec3 uTearTint;
uniform vec3 uIrisLimbal;
uniform vec3 uIrisTop;
uniform vec3 uIrisMid;
uniform vec3 uIrisBottom;
uniform vec3 uPupil;
uniform float uIrisRadius;
uniform float uPupilRatio;
uniform float uStylization;
uniform float uCatchlights;
uniform float uCatchlightStrength;
uniform float uLimbalStrength;
uniform float uLidClose;
uniform float uSide; // -1 right eye (-X), +1 left eye (+X)
uniform vec3 uKeyLightDir;

void main() {
  vec3 dir = normalize(vLocalDir);

  // Parallax cornea refraction for 3D iris depth in 3/4 view + gentle upper-lid tuck
  vec2 irisCoord = dir.xy - vec2(0.0, 0.042 * uStylization);
  if (dir.z > 0.05) {
    irisCoord -= vViewDirLocal.xy * (0.042 * (1.0 - 0.35 * uStylization));
  }

  float irisOval = mix(1.0, 1.13, uStylization);
  vec2 scaledCoord = vec2(irisCoord.x, irisCoord.y / irisOval);
  float r = length(scaledCoord) / max(0.12, uIrisRadius);

  // Sclera base with subtle corner warmth and ambient lid shadow
  float cornerWarm = smoothstep(0.45, 0.92, abs(dir.x)) * (dir.x * uSide < 0.0 ? 0.45 : 0.22);
  vec3 scleraCol = mix(uSclera, uTearTint, cornerWarm * 0.5);

  float ndl = dot(normalize(vWorldNormal), normalize(uKeyLightDir));
  float sclShade = smoothstep(-0.35, 0.55, ndl);
  scleraCol = mix(mix(scleraCol, uScleraShadow, 0.52), scleraCol, 0.42 + 0.58 * sclShade);

  // Iris color & vertical gradient
  float irisY = clamp((scaledCoord.y / max(0.12, uIrisRadius)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 irisCol = irisY > 0.5
    ? mix(uIrisMid, uIrisTop, smoothstep(0.5, 0.92, irisY))
    : mix(uIrisBottom, uIrisMid, smoothstep(0.08, 0.5, irisY));

  // Subtle radial iris fibers
  float ang = atan(scaledCoord.y, scaledCoord.x);
  float fibers = 0.5 + 0.5 * sin(ang * 24.0 + sin(ang * 5.0) * 1.4);
  irisCol = mix(irisCol, uIrisTop, fibers * 0.14 * smoothstep(0.35, 0.88, r));

  // Limbal ring at outer edge of iris
  float limbalBand = smoothstep(0.76, 0.94, r);
  irisCol = mix(irisCol, uIrisLimbal, limbalBand * uLimbalStrength);

  // Pupil with soft edge
  float pupilMask = 1.0 - smoothstep(uPupilRatio - 0.045, uPupilRatio + 0.035, r);
  irisCol = mix(irisCol, uPupil, pupilMask * 0.95);

  // Upper eyelid cast shadow across sclera & top of iris
  float shadowEdge = mix(0.28, -0.18, clamp(uLidClose, 0.0, 1.0));
  float upperCast = smoothstep(shadowEdge - 0.22, shadowEdge + 0.26, dir.y);
  scleraCol = mix(scleraCol, uScleraShadow, upperCast * 0.68);
  irisCol = mix(irisCol, uIrisLimbal * 0.72, upperCast * mix(0.55, 0.35, uStylization));

  // Blend iris onto sclera cleanly (zero muddy halo)
  float irisMask = (1.0 - smoothstep(0.95, 1.04, r)) * smoothstep(0.05, 0.25, dir.z);
  vec3 col = mix(scleraCol, irisCol, irisMask);

  // Luminous un-darkened specular catchlights
  vec2 c1 = scaledCoord / max(0.12, uIrisRadius) - vec2(-0.34, 0.32);
  float h1 = 1.0 - smoothstep(0.14, 0.22, length(c1));
  col = mix(col, vec3(1.0), h1 * 0.95 * uCatchlightStrength * smoothstep(0.05, 0.25, dir.z));

  if (uCatchlights > 1.5) {
    vec2 c2 = scaledCoord / max(0.12, uIrisRadius) - vec2(0.34, -0.34);
    float h2 = 1.0 - smoothstep(0.08, 0.14, length(c2));
    col = mix(col, vec3(1.0), h2 * 0.65 * uCatchlightStrength * smoothstep(0.05, 0.25, dir.z));
  }

  // Subtle wet cornea sheen on realistic/illustrated styles
  vec3 vDirW = normalize(cameraPosition - vWorldPos);
  vec3 halfV = normalize(normalize(uKeyLightDir) + vDirW);
  float cornea = pow(max(0.0, dot(normalize(vWorldNormal), halfV)), 42.0) * (1.0 - uStylization * 0.65);
  col += vec3(0.32) * cornea;

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export function createUniversalEyeMaterial(
  ramps: CharacterRamps,
  profile: RigStyleProfile,
  render: ArtStyleRender,
  side: -1 | 1,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: EYE_VERTEX_SHADER,
    fragmentShader: EYE_FRAGMENT_SHADER,
    uniforms: {
      uSclera: { value: new THREE.Color(ramps.skin.sclera) },
      uScleraShadow: { value: new THREE.Color(ramps.skin.scleraShadow) },
      uTearTint: { value: new THREE.Color(mixHex(ramps.skin.sclera, ramps.skin.blush, 0.45)) },
      uIrisLimbal: { value: new THREE.Color(ramps.iris.limbal) },
      uIrisTop: { value: new THREE.Color(ramps.iris.darkTop) },
      uIrisMid: { value: new THREE.Color(ramps.iris.mid) },
      uIrisBottom: { value: new THREE.Color(ramps.iris.bounceBottom) },
      uPupil: { value: new THREE.Color(ramps.iris.pupil) },
      uIrisRadius: { value: profile.irisRadiusRatio },
      uPupilRatio: { value: 0.41 - profile.stylization * 0.04 },
      uStylization: { value: profile.stylization },
      uCatchlights: { value: render.catchlights },
      uCatchlightStrength: { value: profile.catchlightStrength },
      uLimbalStrength: { value: profile.limbalStrength },
      uLidClose: { value: 0 },
      uSide: { value: side },
      uKeyLightDir: { value: new THREE.Vector3(-0.58, 0.44, 0.68).normalize() },
    },
  });
}

function eyelidEdgeAngle(u: number, isUpper: boolean, aperture: number, tilt: number, eyeShape: string): number {
  const arch = 1 - u * u * (eyeShape === 'wide' ? 0.76 : 0.86);
  const cornerSkew = tilt * u * 0.16;
  if (isUpper) {
    const base = (eyeShape === 'hooded' ? 0.22 : 0.29) * aperture;
    return -0.01 + base * arch + cornerSkew;
  }
  const lowerDepth = (eyeShape === 'wide' ? 0.24 : 0.185) * (0.75 + 0.25 * aperture);
  return -0.01 - lowerDepth * (1 - u * u * 0.85) + cornerSkew * 0.65;
}

function buildEyelidShellGeometry(
  rx: number,
  ry: number,
  rz: number,
  isUpper: boolean,
  side: -1 | 1,
  aperture: number,
  tilt: number,
  eyeShape: string,
): THREE.BufferGeometry {
  const cols = 20;
  const rows = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const t = r / rows; // 0 = lid margin, 1 = orbital rim
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1;
      const phi = side * u * 1.06;
      const edgeTheta = eyelidEdgeAngle(u, isUpper, aperture, tilt, eyeShape);
      const rimTheta = isUpper ? 1.32 : -1.26;
      const theta = THREE.MathUtils.lerp(edgeTheta, rimTheta, t);

      const rBoost = 1.065 - Math.pow(t, 1.35) * 0.14;
      const cosT = Math.cos(theta);
      const px = Math.sin(phi) * cosT * rx * rBoost;
      const py = Math.sin(theta) * ry * rBoost;
      const pz = Math.cos(phi) * cosT * rz * rBoost;

      positions.push(px, py, pz);
      uvs.push(c / cols, isUpper ? t : 1 - t);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      const flip = side < 0 !== isUpper;
      if (flip) {
        indices.push(a, d, b, b, d, e);
      } else {
        indices.push(a, b, d, b, e, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildLashRibbonGeometry(
  rx: number,
  ry: number,
  rz: number,
  isUpper: boolean,
  side: -1 | 1,
  aperture: number,
  tilt: number,
  eyeShape: string,
  thickness: number,
  wingExtra: number,
): THREE.BufferGeometry {
  const segs = 22;
  const pts: THREE.Vector3[] = [];
  const uMax = isUpper ? 1.0 + wingExtra * 0.14 : 0.92;
  const uMin = isUpper ? -0.96 : -0.82;

  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const u = THREE.MathUtils.lerp(uMin, uMax, f);
    const clampedU = Math.max(-1, Math.min(1, u));
    const phi = side * u * 0.94;
    const theta = eyelidEdgeAngle(clampedU, isUpper, aperture, tilt, eyeShape) + (u > 1 ? (u - 1) * (0.45 + Math.max(0, tilt)) : 0);
    const rMult = 1.072 + (u > 1 ? (u - 1) * 0.25 : 0);
    const cosT = Math.cos(theta);
    pts.push(new THREE.Vector3(Math.sin(phi) * cosT * rx * rMult, Math.sin(theta) * ry * rMult, Math.cos(phi) * cosT * rz * rMult));
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const steps = 24;
  const radial = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pos = curve.getPoint(t);
    const tang = curve.getTangent(t).normalize();
    const nrm = new THREE.Vector3(pos.x, pos.y, pos.z).normalize();
    const bitang = new THREE.Vector3().crossVectors(tang, nrm).normalize();

    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const rad = thickness * (0.28 + 0.92 * envelope);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const vx = pos.x + bitang.x * Math.cos(a) * rad + nrm.x * Math.sin(a) * rad * 0.65;
      const vy = pos.y + bitang.y * Math.cos(a) * rad + nrm.y * Math.sin(a) * rad * 0.65;
      const vz = pos.z + bitang.z * Math.cos(a) * rad + nrm.z * Math.sin(a) * rad * 0.65;
      positions.push(vx, vy, vz);
      uvs.push(t, j / radial);
    }
  }

  const cols = radial + 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j;
      const b = a + cols;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBrowRibbonGeometry(headR: number, headH: number, side: -1 | 1, browShape: string, scaleThickness: number): THREE.BufferGeometry {
  const innerX = side * headR * 0.145;
  const outerX = side * headR * 0.56;
  const archH = (browShape === 'high-arch' ? 0.022 : browShape === 'straight' ? 0.004 : browShape === 'angled' ? 0.016 : 0.011) * headH;
  const innerDy = (browShape === 'angled' ? -0.006 : 0) * headH;
  const outerDy = (browShape === 'straight' ? -0.002 : -0.008) * headH;
  const thickBase = (browShape === 'thick' ? 0.0145 : 0.0105) * headH * scaleThickness;

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = THREE.MathUtils.lerp(innerX, outerX, t);
    const archCurve = browShape === 'angled' ? (t < 0.65 ? t / 0.65 : 1 - (t - 0.65) / 0.35) : Math.sin(t * Math.PI);
    const y = THREE.MathUtils.lerp(innerDy, outerDy, t) + archH * archCurve;
    const dx = Math.abs(x) - headR * 0.18;
    const z = headR * 0.002 - 0.56 * ((dx * dx) / Math.max(0.01, headR));
    pts.push(new THREE.Vector3(x - side * headR * 0.35, y, z));
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const steps = 16;
  const radial = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pos = curve.getPoint(t);
    const tang = curve.getTangent(t).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const fwd = new THREE.Vector3().crossVectors(up, tang).normalize();
    const realUp = new THREE.Vector3().crossVectors(tang, fwd).normalize();

    const width = thickBase * (1.05 - 0.72 * t * t) * (t < 0.12 ? 0.75 + 2.1 * t : 1);
    const depth = thickBase * 0.48;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      positions.push(
        pos.x + realUp.x * Math.sin(a) * width + fwd.x * Math.cos(a) * depth,
        pos.y + realUp.y * Math.sin(a) * width + fwd.y * Math.cos(a) * depth,
        pos.z + realUp.z * Math.sin(a) * width + fwd.z * Math.cos(a) * depth,
      );
      uvs.push(t, j / radial);
    }
  }

  const cols = radial + 1;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j;
      const b = a + cols;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildFacialRig(opts: {
  pal: RigPalette;
  ramps: CharacterRamps;
  render: ArtStyleRender;
  profile: RigStyleProfile;
  anchors: HeadFeatureAnchors;
  headGeometry: THREE.BufferGeometry;
  headMorphs: HeadExpressionMorphs;
}): FacialRigController {
  const { pal, ramps, render, profile, anchors, headGeometry, headMorphs } = opts;
  const group = new THREE.Group();
  group.name = 'facial_rig';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const eyeShape = pal.eyeShape ?? 'almond';
  const browShape = pal.browShape ?? 'soft-arch';
  const makeup = pal.makeupStyle ?? 'natural';
  const linerBoost = makeup === 'liner' || makeup === 'soft-glam' ? 1 : 0;
  const headCenterLocalHead = new THREE.Vector3(0, anchors.headH * 0.42, 0);

  const lashColor = mixHex(render.lineColor, ramps.skin.lipLine, 0.18);
  const lashMat = createAnimeToonMaterial({
    baseColor: lashColor,
    highlightColor: lashColor,
    shadowColor: lashColor,
    render: { ...render, shading: 0.15, rimLight: 0 },
  });
  const lowerLashMat = createAnimeToonMaterial({
    baseColor: mixHex(lashColor, ramps.skin.lipLine, 0.45),
    shadowColor: lashColor,
    render,
  });
  const browColor = mixHex(ramps.hair.deepShade, ramps.skin.base, 0.14);
  const browMat = createAnimeToonMaterial({
    baseColor: browColor,
    highlightColor: ramps.hair.midShade,
    shadowColor: ramps.hair.deepShade,
    render,
  });
  mats.push(lashMat, lowerLashMat, browMat);

  interface EyeUnit {
    side: -1 | 1;
    ballPivot: THREE.Group;
    upperLidPivot: THREE.Group;
    lowerLidPivot: THREE.Group;
    browPivot: THREE.Group;
    eyeMat: THREE.ShaderMaterial;
  }

  const eyeGeo = new THREE.SphereGeometry(anchors.eyeRadius, 28, 22);
  geos.push(eyeGeo);

  const eyeUnits: EyeUnit[] = [];
  const sides: (-1 | 1)[] = [-1, 1];

  for (const side of sides) {
    const center = side < 0 ? anchors.rightEyeCenter : anchors.leftEyeCenter;

    const ballPivot = new THREE.Group();
    ballPivot.name = side < 0 ? 'rEyeBall' : 'lEyeBall';
    ballPivot.position.copy(center);

    const eyeMat = createUniversalEyeMaterial(ramps, profile, render, side);
    mats.push(eyeMat);

    const ballMesh = new THREE.Mesh(eyeGeo, eyeMat);
    ballMesh.scale.set(1.0, 1.03, 0.9);
    ballMesh.name = side < 0 ? 'rEyeMesh' : 'lEyeMesh';
    ballPivot.add(ballMesh);
    group.add(ballPivot);

    const lidSkinMat = createAnimeToonMaterial({
      baseColor: mixHex(ramps.skin.base, ramps.skin.blush, makeup === 'soft-glam' ? 0.14 : 0.05),
      highlightColor: ramps.skin.highlight,
      subsurfaceColor: ramps.skin.subsurface,
      shadowColor: ramps.skin.shadowCore,
      rimColor: ramps.skin.rim,
      render,
      faceNormalBlend: profile.faceNormalBlend,
      headCenterLocal: headCenterLocalHead.clone().sub(center),
      side: THREE.DoubleSide,
    });
    const lowerLidSkinMat = createAnimeToonMaterial({
      baseColor: mixHex(ramps.skin.base, ramps.skin.midShade, 0.14),
      highlightColor: ramps.skin.base,
      subsurfaceColor: ramps.skin.subsurface,
      shadowColor: ramps.skin.shadowCore,
      rimColor: ramps.skin.base,
      render: { ...render, rimLight: 0 },
      faceNormalBlend: profile.faceNormalBlend,
      headCenterLocal: headCenterLocalHead.clone().sub(center),
      side: THREE.DoubleSide,
    });
    mats.push(lidSkinMat, lowerLidSkinMat);

    const upperLidPivot = new THREE.Group();
    upperLidPivot.name = side < 0 ? 'rUpperLid' : 'lUpperLid';
    upperLidPivot.position.copy(center);

    const upperGeo = buildEyelidShellGeometry(
      anchors.eyeRadius,
      anchors.eyeRadius * 1.03,
      anchors.eyeRadius * 0.9,
      true,
      side,
      anchors.eyeSocketSpec.apertureScale,
      anchors.eyeSocketSpec.cornerTilt,
      eyeShape,
    );
    geos.push(upperGeo);
    const upperMesh = new THREE.Mesh(upperGeo, lidSkinMat);
    upperLidPivot.add(upperMesh);

    const upperLashGeo = buildLashRibbonGeometry(
      anchors.eyeRadius,
      anchors.eyeRadius * 1.03,
      anchors.eyeRadius * 0.9,
      true,
      side,
      anchors.eyeSocketSpec.apertureScale,
      anchors.eyeSocketSpec.cornerTilt,
      eyeShape,
      anchors.headR * 0.0155 * profile.lashWeight * (1 + linerBoost * 0.35),
      0.38 + linerBoost * 0.78,
    );
    geos.push(upperLashGeo);
    upperLidPivot.add(new THREE.Mesh(upperLashGeo, lashMat));
    group.add(upperLidPivot);

    const lowerLidPivot = new THREE.Group();
    lowerLidPivot.name = side < 0 ? 'rLowerLid' : 'lLowerLid';
    lowerLidPivot.position.copy(center);

    const lowerGeo = buildEyelidShellGeometry(
      anchors.eyeRadius,
      anchors.eyeRadius * 1.03,
      anchors.eyeRadius * 0.9,
      false,
      side,
      anchors.eyeSocketSpec.apertureScale,
      anchors.eyeSocketSpec.cornerTilt,
      eyeShape,
    );
    geos.push(lowerGeo);
    lowerLidPivot.add(new THREE.Mesh(lowerGeo, lowerLidSkinMat));

    const lowerLashGeo = buildLashRibbonGeometry(
      anchors.eyeRadius,
      anchors.eyeRadius * 1.03,
      anchors.eyeRadius * 0.9,
      false,
      side,
      anchors.eyeSocketSpec.apertureScale,
      anchors.eyeSocketSpec.cornerTilt,
      eyeShape,
      anchors.headR * 0.0042 * profile.lashWeight,
      0,
    );
    geos.push(lowerLashGeo);
    lowerLidPivot.add(new THREE.Mesh(lowerLashGeo, lowerLashMat));
    group.add(lowerLidPivot);

    const browPivot = new THREE.Group();
    browPivot.name = side < 0 ? 'rBrow' : 'lBrow';
    browPivot.position.set(side * anchors.headR * 0.35, anchors.browY, anchors.browZ);
    const browGeo = buildBrowRibbonGeometry(anchors.headR, anchors.headH, side, browShape, profile.browThicknessScale);
    geos.push(browGeo);
    browPivot.add(new THREE.Mesh(browGeo, browMat));
    group.add(browPivot);

    eyeUnits.push({ side, ballPivot, upperLidPivot, lowerLidPivot, browPivot, eyeMat });
  }

  let activeExpr: string = pal.expression ?? 'calm';
  let lastAppliedExpr = '';

  const applyExpressionToGeometry = (expr: string) => {
    if (expr === lastAppliedExpr) return;
    lastAppliedExpr = expr;
    const smile = expr === 'happy' || expr === 'warm' || expr === 'blush' ? 1 : 0;
    const smirk = expr === 'smirk' ? 1 : 0;
    const frown = expr === 'tired' || expr === 'strained' ? 1 : 0;
    const open = expr === 'strained' ? 0.14 : 0;
    applyHeadExpressionMorph(headGeometry, headMorphs, { smile, smirk, frown, open });
  };

  applyExpressionToGeometry(activeExpr);

  const setExpression = (expr: string) => {
    activeExpr = expr || 'calm';
    applyExpressionToGeometry(activeExpr);
  };

  const update = (_dt: number, elapsed: number) => {
    const cycle = elapsed > 4.2 ? elapsed % 4.6 : 0;
    const blinkPhase = cycle > 4.42 ? Math.sin(((cycle - 4.42) / 0.18) * Math.PI) : 0;
    const isTired = activeExpr === 'tired';
    const isFocused = activeExpr === 'focused' || activeExpr === 'strained';
    const isHappy = activeExpr === 'happy' || activeExpr === 'warm' || activeExpr === 'blush';
    const isSmirk = activeExpr === 'smirk';

    const baseDroop = isTired ? 0.28 : isFocused ? 0.12 : isHappy ? -0.04 : 0;
    const lidClose = THREE.MathUtils.clamp(baseDroop + blinkPhase * (1 - baseDroop), -0.08, 1);

    const gazeYaw = Math.sin(elapsed * 0.45) * 0.035;
    const gazePitch = Math.sin(elapsed * 0.68) * 0.018;

    for (const unit of eyeUnits) {
      unit.ballPivot.rotation.set(gazePitch, gazeYaw, 0);
      unit.upperLidPivot.rotation.x = lidClose * 0.72;
      unit.lowerLidPivot.rotation.x = -Math.max(0, lidClose) * 0.1 - (isHappy ? 0.04 : 0);
      unit.eyeMat.uniforms.uLidClose!.value = Math.max(0, lidClose);

      const browLift = isHappy ? 0.0022 : isTired ? -0.0012 : isFocused ? -0.002 : isSmirk && unit.side > 0 ? 0.0026 : 0;
      const browRoll = isFocused ? unit.side * -0.11 : isHappy ? unit.side * 0.06 : isTired ? unit.side * 0.08 : isSmirk ? unit.side * 0.08 : 0;
      unit.browPivot.position.y = anchors.browY + browLift;
      unit.browPivot.rotation.z = browRoll;
    }
  };

  update(0, 0);

  const dispose = () => {
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  };

  return { group, setExpression, update, dispose };
}
