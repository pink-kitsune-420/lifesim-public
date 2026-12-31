import { eyeProjection } from './eye-projection';
import { fringePath, type VectorParts } from './vector-parts';
import { gradeHex, type ArtStylePreset, type RigPalette } from '@lifesim/bundled';
import type { ModelShape } from '@lifesim/images';
import { drawingTilt, headRollAngle, type Rig2DActorFrame } from './rig2d-skeleton';
import { resolveBodyPlanDescriptor } from '../rig3d/body-plan';
import { faceDifference } from '../rig3d/universal-human-data';
import { animalJawMap, cheekTufts, drawBeak2D, drawMuzzle, hidesHumanEars, muzzleFacing, muzzleSpecOf } from './animal-face-2d';
import { faceCountershade, paintFaceCoatMarkings2D, resolveCoatMarkings2D } from './species-surface-2d';
import { animeOutlineWidth, dampedZoomScale, mixHexColors as mix, rgbaOf as alpha, clamp } from './anime-style-helpers';

type Color = string | CanvasGradient;
export function portrait(
  c: CanvasRenderingContext2D,
  f: Rig2DActorFrame,
  p: RigPalette,
  style: ArtStylePreset,
  shape: ModelShape,
  medium: 'ink' | 'paint' | 'cel' | 'pixel',
  parts: VectorParts,
  zoom = 1,
  split?: (name: string) => CanvasRenderingContext2D,
) {
  function onLayer(name: string | null, fn: () => void) {
    if (!split || !name) {
      fn();
      return;
    }
    const prev = c;
    const next = split(name);
    next.save();
    if (typeof prev.getTransform === 'function' && typeof next.setTransform === 'function') {
      next.setTransform(prev.getTransform());
    }
    next.lineCap = prev.lineCap;
    next.lineJoin = prev.lineJoin;
    c = next;
    try {
      fn();
    } finally {
      next.restore();
      c = prev;
    }
  }
  const r = style.render,
    face = f.face,
    paint = medium === 'paint',
    pixel = medium === 'pixel',
    cel = pixel || medium === 'cel' || (r.cel && !paint);
  const grade = (v: string) => gradeHex(v, r);
  const hair = grade(p.hair),
    skin = grade(p.skin),
    ink = r.lineColor,
    rim = r.rimColor;
  const kind = faceDifference(r.face);
  const zScale = dampedZoomScale(zoom);
  const headMorph = resolveBodyPlanDescriptor(p).headMorph;
  const muzzle = muzzleSpecOf(p, headMorph),
    beaked = headMorph === 'beak-avian',
    animalEars = hidesHumanEars(headMorph),
    countershade = faceCountershade(p);
  const u = Math.max(0.1, (f.headRadiusPx * shape.head) / 100);
  const weight = r.line <= 0.04 ? 0 : (animeOutlineWidth(style, f.scalePx) * (medium === 'ink' ? 0.9 : paint ? 0.42 : 0.72) * zScale) / u;
  const dark = mix(ink, '#130f22', 0.48),
    warm = mix(skin, '#b33847', 0.44);
  const edge = mix(warm, ink, 0.68),
    strand = mix(hair, dark, 0.68);
  const shade = mix(skin, mix('#bc4c57', ink, 0.48), 0.47 * r.shading);
  const yaw = Math.sin(f.headYawRad ?? f.viewYawRad) * (f.flipX ? -1 : 1),
    dir = yaw < 0 ? -1 : 1,
    t = Math.abs(yaw);
  // Tilt about the ear in profile. Facing the camera, project the features
  // on the front of the skull, leaving the crown and ear on the cranium.
  const tilt = drawingTilt(f.viewPitchRad);
  const front = tilt * Math.max(0, Math.cos(f.headYawRad ?? f.viewYawRad));
  const faceHeight = Math.sqrt(1 - front ** 2);
  const back = f.isBackView && !f.lookBackActive;
  const q =
      parts.jaw === 'Classic' ? shape.roundness : shape.roundness * 0.35 + (parts.jaw === 'Soft oval' ? 0.65 : parts.jaw === 'Heart' ? 0.29 : 0.02),
    hs = p.hairStyle;
  const rawHs = String(hs ?? 'short');
  const short =
      rawHs === 'short' ||
      rawHs === 'buzz' ||
      rawHs === 'cropped' ||
      rawHs === 'messy' ||
      rawHs === 'spiky' ||
      rawHs === 'pixie' ||
      rawHs === 'undercut' ||
      rawHs === 'fade' ||
      rawHs === 'pompadour' ||
      rawHs === 'quiff' ||
      rawHs === 'crew' ||
      rawHs === 'slick' ||
      rawHs === 'afro-short',
    bob = hs === 'bob',
    bun = hs === 'bun',
    braid = hs === 'braids',
    wave = hs === 'wavy',
    curl = hs === 'curly';
  const length = short || bun ? 74 : bob ? 137 : wave ? 217 : hs === 'side-part' ? 122 : 273;
  const h = 74 + (length - 74) * (f.hairReach ?? 1);
  const swing = clamp(Math.sin(f.elapsedSeconds * 2.1) * 5 - f.dynamics.pelvisVelocityX * 10, -21, 21) * dir;
  function start() {
    const u = (f.headRadiusPx * shape.head) / 100;
    const { head } = f.joints;
    c.save();
    c.translate(head.x, head.y);
    c.rotate(headRollAngle(f, 0.25, 0.28));
    c.scale(dir * u * (0.95 + q * 0.14), u * (1.02 - q * 0.065));
    c.lineCap = 'round';
    c.lineJoin = 'round';
  }
  function fill(d: string, color: Color, width = 0, border = dark) {
    const path = new Path2D(d);
    c.fillStyle = color;
    c.fill(path);
    if (width > 0) {
      c.strokeStyle = border;
      c.lineWidth = width;
      c.stroke(path);
    }
    return path;
  }
  function line(d: string, color: Color, width: number) {
    if (width <= 0) return;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(d));
  }
  function ellipse(x: number, y: number, w: number, h: number, color: Color, a = 0) {
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
  }
  function ramp(x: number, y: number, u: number, v: number, ...colors: string[]) {
    // Limit the ramps inside small features to one base color. The drawn
    // shadow and shine shapes carry the volume at sprite scale.
    if (pixel) return colors[1]!;
    const g = c.createLinearGradient(x, y, u, v);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  const sheen = mix(hair, rim, 0.67);
  const lightHair = mix(hair, rim, r.hairSheen * 0.24);
  function backHair() {
    if (hs === 'buzz') return;
    start();
    c.translate(-t * 16, 0);
    c.scale(0.82 + 0.18 * shape.volume, 1);
    c.transform(1, 0, (swing - t * 13) / h, 1, 0, 0);
    if (bun) {
      ellipse(-42 * t, -88, 59, 55, strand);
      ellipse(-42 * t, -91, 56, 49, ramp(-72, -140, -38, -60, lightHair, hair, strand));
      line(`M${-42 * t - 44} -89 q-6 -36 31 -44`, alpha(sheen, r.hairSheen * 0.6), 5);
    }
    const bend = wave || curl ? 32 : 0;
    const fall = `M-94 -36 Q-68 -117 28 -95 Q102 -89 98 -6 C${101 + bend} 61 ${84 - bend} ${h * 0.66} 117 ${h - 19} Q106 ${h - 19} 93 ${h - 37} Q93 ${h - 13} 104 ${h} Q66 ${h - 3} 46 ${h - 34} L53 ${h - 9} Q15 ${h} -24 ${h - 29} L-11 ${h - 4} Q-54 ${h - 7} -76 ${h - 42} Q-78 ${h - 16} -64 ${h} Q-127 ${h - 16} -113 ${h * 0.63} C${-96 + bend} ${h * 0.32} ${-121 - bend} 27 -94 -36Z`;
    const base = fill(fall, ramp(-114, 0, 94, h * 0.4, lightHair, hair, strand, hair), weight, strand);
    c.save();
    c.clip(base);
    fill(`M-99 -2 Q-37 57 59 -21 L77 ${h} Q50 ${h * 0.75} 40 ${h * 0.46} L21 ${h} L-32 ${h} Q-81 ${h * 0.44} -99 -2`, alpha(dark, 0.56 * r.shading));
    for (let i = 0; !pixel && i < r.hairStrands; i++) {
      const x = -104 + i * 36;
      line(`M${x} -4 C${x - 11 - bend} 47 ${x + 19 + bend} ${h * 0.56} ${x + 5} ${h - 27}`, alpha(sheen, 0.25 * r.hairSheen), 1.5 * zScale);
    }
    if (back) line('M-98 -42 Q-20 -97 93 -54', alpha(sheen, 0.29 * r.hairSheen), 13);
    c.restore();
    if (braid || curl)
      for (const s of [-1, 1]) {
        for (let n = 0; n < 9; n++) {
          const x = s * (89 + Math.sin(n * 2.8) * 7),
            y = 7 + (n * (h - 16)) / 9;
          ellipse(x, y, braid ? 16 : 29, 24, strand, s * 0.49);
          ellipse(x - 3, y - 2, braid ? 13 : 26, 23, ramp(x - 12, y - 20, x + 12, y + 20, lightHair, hair, strand), s * 0.49);
        }
        if (braid) ellipse(s * 89, h - 2, 15, 7, rim);
      }
    c.restore();
  }
  function eye(x: number, side: number, visibility: number) {
    if (visibility < 0.08) return;
    onLayer(dir * side > 0 ? 'Eyes_L' : 'Eyes_R', () => {
      c.save();
      c.translate(x, 6 - 3 * q);
      const size = clamp((pixel ? 0.96 : 0.84) * r.eyeScale, 0.65, 1.19) * (kind ? 1 + 0.4 * kind.eyesSize : 1);
      c.scale(side * visibility * size, 1);
      if (kind) c.rotate(-0.22 * kind.eyesTilt);
      const up = face.browsUp * 12,
        inner = face.browsFurrow * 13 - up,
        outer = -up * 0.5;
      fill(
        `M-21 ${-21 + inner} Q3 ${-36 + outer} 24 ${-22 + outer} Q6 ${-30 + outer} -15 ${-18 + inner} Q-20 ${-16 + inner} -21 ${-21 + inner}Z`,
        strand,
      );
      const blink = dir * side > 0 ? face.blinkL : face.blinkR;
      const open = clamp((1 - blink) * (1 + face.wideEyes * 0.42 - face.eyeSquint * 0.41), 0, 1.3);
      if (open < 0.09) {
        fill('M-21 2 Q1 12 27 -3 Q4 18 -21 2', dark);
        c.restore();
        return;
      }
      const round = parts.eyes === 'Round',
        wing = parts.eyes === 'Winged',
        narrow = parts.eyes === 'Narrow';
      const tall =
        (pixel ? 1.16 : 1) *
        shape.eyes *
        (0.8 + 0.2 * size) *
        (round ? 1.24 : narrow ? 0.7 : wing ? 0.95 : 1) *
        (kind ? 1 + 0.4 * kind.eyesHeight : 1);
      c.scale(1, tall);
      const y = 10 * (1 - open);
      const top = round
        ? `M-21 ${y + 2} C-20 ${y - 18 * open} 14 ${y - 21 * open} 20 ${y + open}`
        : wing
          ? `M-22 ${y + 3} Q-8 ${y - 8 * open} 7 ${y - 10 * open} L23 ${y - 11 * open}`
          : narrow
            ? `M-22 ${y + 1} Q-3 ${y - 9 * open} 22 ${y - 8 * open}`
            : `M-22 ${y + 2} C-17 ${y - 12 * open} 7 ${y - 19 * open} 21 ${y - 5 * open}`;
      const lid =
        top +
        (round
          ? `C17 ${y + 16 * open} -17 ${y + 17 * open} -21 ${y + 2}Z`
          : wing
            ? `Q8 ${y + 15 * open} -22 ${y + 3}Z`
            : ` Q15 ${y + 11 * open} -4 ${y + 9 * open} Q-16 ${y + 8 * open} -22 ${y + 2}Z`);
      c.save();
      c.clip(fill(lid, ramp(0, -10, 0, 9, '#c6b7c4', '#fff9f4', '#fffdfa')));
      const { offset: ix, width, light } = eyeProjection(yaw, side, face.gazeX);
      const iy = face.gazeY * 4 - 1;
      c.translate(ix, 0);
      c.scale(width, 1);
      const iris = grade(p.eyeColor ?? '#3e7294');
      const base = mix(iris, '#48a2b4', 0.23);
      const glow = mix(base, '#fff0ae', 0.51);
      ellipse(0, iy, 12.8, 14.7, dark);
      ellipse(0, iy, 11.1, 13.4, r.irisGradient ? ramp(0, -11, 0, 12, dark, base, glow) : iris);
      ellipse(0, iy - 2, round ? 8 : wing ? 4.6 : 6.3, round ? 10 : 9, dark);
      fill(`M-9 2 q8 9 18 0 q-9 13 -18 0`, alpha(glow, 0.92));
      fill(`M-64 -22 H64 V0 Q5 -7 -64 3Z`, alpha(dark, r.shading * 0.49));
      ellipse(-light * 5, iy - 4, pixel ? 4.7 : 4.1, pixel ? 4.6 : 3.8, '#fffefa');
      if (!pixel && r.catchlights === 2) ellipse(light * 6, iy + 4, 2.15, 2, '#fffde4');
      c.restore();
      if (wing) fill(top + ` L32 ${y - 17 * open} Q27 ${y - 5 * open} 14 ${y - 4 * open} Q-4 ${y - 5 * open} -22 ${y + 3}Z`, dark);
      else if (!round && !narrow)
        fill(top + ` L28 ${y - 9 * open} Q22 ${y - 3 * open} 17 ${y} C14 ${y - 13 * open} -12 ${y - 15 * open} -22 ${y + 2}`, dark);
      line(top, dark, (pixel ? 4.2 : 1.0 + 1.85 * r.lashes) * zScale);
      if (open > 0.45 && round) {
        line('M11 -10 L15 -15 M15 -7 L20 -12 M18 -4 L24 -6', alpha(dark, r.lashes), 1.7 * zScale);
        line('M-11 9 Q6 16 16 6', alpha(edge, 0.68), 1.25 * zScale);
      } else if (open > 0.45 && !narrow) {
        fill('M12 -11 L23 -13 17 -8 26 -11 18 -5Z', alpha(dark, r.lashes * open));
        line('M-14 -13 Q1 -22 15 -15', alpha(edge, 0.48 * open), 1.05 * zScale);
        line('M7 8 Q15 7 19 1', alpha(edge, 0.91 * open), 1.45 * zScale);
      }
      c.restore();
    });
  }
  function fringe() {
    c.save();
    // The fringe pivots at the crown, closer to the viewer than the ears.
    c.translate(0, 72 * front);
    c.scale(1, 1 + 0.68 * front);
    c.scale(0.88 + shape.volume * 0.12, 0.73 + shape.volume * 0.27);
    const part = hs === 'side-part' ? 46 : wave ? 19 : 6;
    const fall = ((short ? 39 : bob ? 112 : bun ? 73 : wave ? 120 : 146) - 40 * front) / (1 + 0.68 * front);
    const fore =
      hs === 'buzz'
        ? 'M-92 22 Q-124 -107 0 -105 Q83 -106 94 -28 Q56 -58 6 -58 Q-59 -66 -76 25Z'
        : `M-95 58 C-119 6 -117 -78 -54 -96 Q-32 -109 3 -106 Q45 -117 78 -78 Q100 -54 99 -11 Q90 -23 82 -26 Q95 -8 96 3 Q64 -7 ${part + 14} -55 Q${part + 18} -29 ${part + 39} -13 Q${part + 12} -22 ${part} -58 C${part - 5} -41 -20 -19 -46 -15 Q-22 -28 -17 -47 Q-50 -28 -65 -8 Q${-62 + 18 * t} 33 ${-56 + 8 * t + swing} ${fall} C-79 ${fall * 0.75} -90 38 -85 12 Q-98 39 -95 58Z`;
    const cap = fill(fringePath(parts.fringe, t, fall, swing, fore), ramp(-43, -110, 1, 46, lightHair, hair, mix(hair, strand, 0.7)), weight, strand);
    c.save();
    c.clip(cap);
    fill('M-115 -37 Q-49 -89 16 -83 Q67 -85 104 -34 Q89 -38 84 -42 Q31 -86 -86 -32 L-73 -43 -108 -16Z', alpha(sheen, 0.24 * r.hairSheen));
    fill(
      'M-100 -40 Q-71 -69 -18 -71 L-32 -61 -15 -65 -26 -56 Q-64 -53 -88 -33 L-85 -41Z M20 -72 Q53 -77 79 -49 L65 -54 69 -49 Q45 -60 29 -58 L33 -65Z',
      alpha(sheen, r.hairSheen * (paint ? 0.27 : 0.48)),
    );
    if (hs !== 'buzz' || parts.fringe !== 'Classic') {
      for (let n = 0; !pixel && n < r.hairStrands; n++) {
        const x = -100 + n * 12;
        line(`M${part - 8} -94 Q${x - 15} ${-90 + n * 9} ${x + swing * 0.25} ${fall}`, alpha(sheen, 0.28 * r.hairSheen), 1.2 * zScale);
      }
      fill(
        `M${part} -88 Q${part - 25} -51 -79 -31 Q-45 -31 ${part - 8} -66 Q${part - 5} -75 ${part} -88Z M-90 -1 Q-92 58 -67 117 Q-75 66 -73 17Z M${part + 6} -91 Q54 -66 89 -12 Q53 -43 ${part + 6} -91Z`,
        alpha(dark, 0.6 * r.shading),
      );
      line(`M${part + 3} -99 Q63 -106 86 -33 M-104 -10 Q-107 -71 -48 -93`, alpha(rim, 0.55 * r.rimLight), 2.4 * zScale);
    }
    c.restore();
    if (parts.fringe === 'Straight') {
      for (const x of [-73, -48, -15, 7, 36, 63]) line(`M${x * 0.48} -94 Q${x} -72 ${x} -25`, alpha(strand, 0.55), 1.35 * zScale);
      line('M-83 -20 L-62 -30 M-84 -14 L-63 -24', '#e5b769', 3.4 * zScale);
    } else if (parts.fringe === 'Swept') {
      fill('M70 -64 Q8 -25 -39 -17 Q30 -37 61 -80Z', lightHair);
      line('M63 -66 Q20 -21 -63 -7 M46 -81 Q-5 -28 -74 -25', alpha(strand, 0.77), 1.75 * zScale);
      fill('M-74 -35 l4 10 12 4 -12 3 -4 11 -3 -11 -11 -3 11 -4Z', '#ffda83', 1.5 * zScale, strand);
    } else if (parts.fringe === 'Tousled') {
      fill('M-65 -40 Q-36 -42 -10 -87 L-25 -43 -12 -56 Q-33 -29 -65 -19Z', lightHair);
      line('M-80 -17 Q-38 -38 -30 -58 M26 -85 L46 -50 M0 -54 Q-15 -31 -33 -21', strand, 1.45 * zScale);
    } else if (hs !== 'buzz') {
      fill(`M-72 -27 Q-45 2 -47 ${fall * 0.68} Q-47 7 -72 -9Z`, hair, weight * 0.52, strand);
      line(`M-64 -10 Q-43 18 -39 ${fall * 0.7} M-77 -63 Q-123 -33 -110 38 M${part} -87 Q${part + 14} -26 62 -13`, strand, weight * 0.55);
      if (wave || short)
        fill('M-57 -94 Q-66 -114 -92 -108 Q-48 -128 -34 -103 M-62 -91 Q-85 -105 -105 -83 Q-87 -112 -49 -97', hair, weight * 0.6, strand);
    }
    c.restore();
  }
  function head() {
    start();
    if (back) {
      ellipse(0, -6, 100, 104, ramp(-75, -77, 68, 68, lightHair, hair, strand));
      c.restore();
      return;
    }
    c.rotate(tilt * t * 0.78);
    // The jaw, ear, bridge and both eyes turn at different rates. The far
    // eye narrows into the temple while the near eye remains expressive.
    const nose = clamp((t - 0.56) / 0.44, 0, 1),
      chin = t * 54,
      cheek = q * 22;
    // A muzzled head seen from the front loses the human chin and cheeks: the map pulls them in to the kind's.
    // A face type widens or narrows the lower face about its own middle, the chin most.
    const human = (x: number, y: number): [number, number] => {
      const low = clamp((y - 16) / 60, 0, 1),
        tip = clamp((y - 76) / 24, 0, 1);
      if (!kind || low <= 0) return [x, y];
      const middle = chin * low;
      const wide = 1 + 0.24 * kind.jawWidth * low + 0.7 * Math.max(-0.6, kind.chinWidth) * tip;
      return [middle + (x - middle) * wide, y + 9 * kind.chinHeight * low];
    };
    const jawMap = muzzle ? animalJawMap(muzzle, t) : human,
      facing = muzzle ? muzzleFacing(t) : 0;
    const P = (x: number, y: number) => {
      const [u, v] = jawMap(x, y);
      return `${u} ${v}`;
    };
    const jaw = `M${P(-87, -24)} C${P(-82, -119)} ${P(82, -116)} ${P(87, -34)} Q${P(89, -13)} ${P(87 - 7 * nose, 0)} L${P(87 + 11 * nose, 24 + 5 * nose)} Q${P(88 + 12 * nose, 33)} ${P(84 - 2 * nose, 35)} Q${P(81 + q * 4, 44)} ${P(79 + q * 4, 48)} ${
      parts.jaw === 'Heart'
        ? `Q${P(75, 70)} ${P(chin + 3, 101)} Q${P(chin, 104)} ${P(chin - 6, 100)} Q${P(-67 + 30 * t, 72)} ${P(-80, 32)}`
        : parts.jaw === 'Soft oval'
          ? `C${P(79 + q * 6, 77)} ${P(chin + 24 * (1 - t), 98)} ${P(chin - 3, 98)} Q${P(-71 + t * 27, 98)} ${P(-80, 32)}`
          : parts.jaw === 'Angular'
            ? `L${P(73 + 5 * t, 69)} L${P(chin + 13, 96)} L${P(chin - 15, 96)} L${P(-70 + 38 * t, 64)} L${P(-80, 32)}`
            : `Q${P(80 + 2 * nose, 56)} ${P(74 + q * 5, 61)} C${P(64 + cheek, 81)} ${P(chin + 14, 99)} ${P(chin + 3, 100)} Q${P(chin - 4, 101)} ${P(chin - 10, 98)} C${P(chin - 24 - q * 9, 94)} ${P(-72 + 36 * t - cheek * 0.53, 63 + cheek * 0.69)} ${P(-80, 32)}`
    } Q${P(-91, 5)} ${P(-87, -24)}Z`;
    // The chin projects less than the nose. Shorten the lower contour
    // looking up, and carry it over the neck looking down.
    c.save();
    c.translate(0, 18 * front);
    c.scale(1, 1 + 0.19 * front);
    const base = fill(jaw, cel ? skin : ramp(-80, 30, 66, -20, shade, skin, mix(skin, rim, 0.15)), weight, edge);
    // Furred muzzled heads have a ruff along the cheeks, inked where it leaves the face.
    for (const tuft of cheekTufts(muzzle, t, [jawMap(-80, 40), jawMap(-76, 54), jawMap(79 + q * 4, 48), jawMap(70 + q * 5, 62)])) {
      const path = new Path2D(`M${tuft.map((p) => p.join(' ')).join(' L')}Z`);
      c.fillStyle = cel ? skin : shade;
      c.fill(path);
      if (weight > 0) {
        c.save();
        const outside = new Path2D();
        outside.rect(-400, -400, 800, 800);
        outside.addPath(base);
        c.clip(outside, 'evenodd');
        c.strokeStyle = edge;
        c.lineWidth = weight * 0.8;
        c.stroke(path);
        c.restore();
      }
    }
    c.save();
    c.clip(base);
    if (countershade) {
      // Shark, frog and kobold faces: the species colour over the brow and cheeks, a pale underside from the nose down.
      const g = c.createLinearGradient(0, 12, 0, 44);
      g.addColorStop(0, alpha(grade(countershade.top), 0.7));
      g.addColorStop(1, alpha(grade(countershade.under), 0.7));
      c.fillStyle = g;
      c.fillRect(-110, -120, 220, 240);
    }
    const coatMarking = resolveCoatMarkings2D(p, style);
    if (coatMarking) paintFaceCoatMarkings2D(c, coatMarking, { yaw, scale: 1, isMuzzled: !!muzzle, isBackView: back });
    fill(
      `M-99 -48 L-20 -86 84 -51 89 -6 Q52 -8 24 -39 L34 -18 5 -42 Q-37 0 -67 -7 Q${P(-56, 61)} ${P(-9 + chin, 100)} H-102Z`,
      alpha(shade, paint ? 0.59 : 0.91),
    );
    if (parts.jaw === 'Classic') line(`M${P(chin - 4, 98)} Q${P(79, 77)} ${P(83, 36)}`, alpha(rim, r.rimLight * 0.82), 2.6 * zScale);
    if (front < 0) {
      const underside = 100 + front * 75;
      fill(
        `M${P(-86, 31)} Q${P(chin - 16, underside + 18)} ${P(chin, underside)} Q${P(chin + 22, underside)} ${P(85, 32)} V112 H-86Z`,
        alpha(shade, -front * 2),
      );
    }
    // Undo the jaw projection inside the clip before placing the features.
    c.scale(1, faceHeight / (1 + 0.19 * front));
    c.translate(0, (66 * front) / faceHeight);
    if (parts.jaw === 'Soft oval')
      for (const [x, y] of [
        [-45, 28],
        [-35, 33],
        [-23, 29],
        [26, 30],
        [36, 34],
        [44, 26],
      ] as const)
        ellipse(x + t * 49, y, 1.5, 1.6, alpha(edge, 0.59));
    const near = -37 + 81 * Math.pow(t, 1.34);
    const far = 37 + 54 * t,
      visible = clamp((0.72 - t) / 0.29, 0, 1);
    // A muzzle covers the human cheeks the blush sits on: only a trace of it stays.
    const blush = 1 - 0.8 * facing;
    for (const x of [near, far]) {
      if (pixel) {
        ellipse(x, 29, 17, 6, alpha(warm, (0.12 + 0.5 * (r.blush + face.blush)) * blush));
        continue;
      }
      const g = c.createRadialGradient(x, 29, 0, x, 29, 28);
      g.addColorStop(0, alpha('#ef6060', (0.06 + 0.51 * (r.blush + face.blush)) * blush));
      g.addColorStop(1, alpha('#ed5454', 0));
      ellipse(x, 29, 28, 18, g);
      if (r.blush > 0.18) line(`M${x - 9} 25 l-3 6 M${x - 2} 25 l-3 6 M${x + 5} 25 l-3 6`, alpha(warm, r.blush * 0.82 * blush), 1.2 * zScale);
    }
    eye(far, 1, visible);
    eye(near, -1, 1 - t * 0.12);
    if ((p.glasses || (p.glassesStyle && p.glassesStyle !== 'none')) && !back && t < 0.78) {
      onLayer('Accessories', () => {
        const gStyle = p.glassesStyle ?? 'round';
        const isSun = gStyle === 'sunglasses';
        const isRect = gStyle === 'rectangular' || gStyle === 'square';
        const frameCol = gStyle === 'wire' ? '#cbd5e1' : '#252936';
        const gStroke = Math.max(1.8 * zScale, weight * (gStyle === 'wire' ? 0.52 : 0.92));
        const lensFill = isSun ? 'rgba(18, 22, 34, 0.86)' : 'rgba(220, 238, 255, 0.16)';
        const drawLens = (lx: number, vis: number) => {
          if (vis < 0.08) return;
          const lw = 22 * vis;
          const lh = isRect ? 15 : 19;
          c.save();
          c.translate(lx, 6 - 3 * q);
          c.fillStyle = lensFill;
          c.strokeStyle = frameCol;
          c.lineWidth = gStroke;
          c.beginPath();
          if (isRect) c.roundRect(-lw, -lh, lw * 2, lh * 2, 5);
          else c.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.restore();
        };
        drawLens(far, visible);
        drawLens(near, 1 - t * 0.12);
        if (visible > 0.2) {
          const bx1 = near + 21 * (1 - t * 0.12);
          const bx2 = far - 21 * visible;
          const by = 4 - 3 * q;
          c.strokeStyle = frameCol;
          c.lineWidth = gStroke * 0.9;
          c.beginPath();
          c.moveTo(Math.min(bx1, bx2), by);
          c.quadraticCurveTo((bx1 + bx2) * 0.5, by - 4, Math.max(bx1, bx2), by);
          c.stroke();
        }
        // Near temple arm toward the ear
        c.strokeStyle = frameCol;
        c.lineWidth = gStroke * 0.82;
        c.beginPath();
        c.moveTo(near - 21 * (1 - t * 0.12), 2 - 3 * q);
        c.lineTo(-78 + 60 * t, (10 - 14 * front) / (1 + 0.19 * front));
        c.stroke();
      });
    }
    const noseScale = clamp(1 - nose, 0, 1);
    if (noseScale > 0.12 && !muzzle && !beaked) {
      c.save();
      c.translate(t * 82, 29);
      c.scale(noseScale, 1);
      if (r.nose === 'dot') ellipse(0, 0, 2.7, 2.1, edge);
      else {
        fill('M0 -18 L7 0 Q3 4 -4 1Z', alpha(warm, 0.47));
        line('M-4 0 Q-1 3 4 1', edge, 1.5 * zScale);
        if (r.nose === 'bridge') line('M0 -22 Q0 -7 7 -1', alpha(edge, 0.65), 1.4 * zScale);
        ellipse(2, -3, 1.8, 2.4, rim);
      }
      c.restore();
    }
    const smile = face.smile - face.frown,
      open = clamp(face.jawOpen + face.lipPart * 0.55, 0, 1);
    if (muzzle || beaked) {
      // The muzzle/beak reaches past the face outline, so it is drawn outside the face clip with its own nose/nares and mouth.
      c.restore();
      const inkOpts = { skin, edge, dark, weight, zScale, smile, open, face: base, lift: front, frame: [18 * front, 1 + 0.19 * front] as const };
      if (muzzle) drawMuzzle(c, muzzle, t, inkOpts);
      else drawBeak2D(c, t, inkOpts);
      if (!animalEars) drawEar();
      c.restore();
      onLayer('Hair_Front', fringe);
      c.restore();
      return;
    }
    onLayer('Mouth', () => {
      c.save();
      c.translate(t * 63, 53);
      c.scale(1 - t * 0.34, 1);
      const y = -smile * 9,
        mid = 4 + smile * 9;
      const lip = `M-20 ${y} Q0 ${mid} 20 ${y}`;
      if (open > 0.08) {
        c.save();
        c.clip(fill(lip + ` Q0 ${mid + open * 46} -20 ${y}`, '#612339', 1.6 * zScale, edge));
        line(lip, '#fffbec', open * 10);
        ellipse(0, mid * 0.5 + open * 22, 15, open * 9, '#ed7881');
        c.restore();
      }
      line(lip, mix(edge, '#992b42', 0.4), (pixel ? 4.4 : 2.3) * zScale);
      line(`M-5 ${10 + open * 21} q5 1 9 -1`, alpha(warm, 0.71), 2.1 * zScale);
      c.restore();
    });
    c.restore();
    if (!animalEars) drawEar();
    c.restore();
    onLayer('Hair_Front', fringe);
    c.restore();
  }
  function drawEar() {
    c.save();
    c.translate(-81 + 64 * t, (21 - 18 * front) / (1 + 0.19 * front));
    fill('M4 -12 C-8 -32 -22 -18 -15 1 Q-8 22 3 17 Q10 14 9 8', skin, weight * 0.76, edge);
    fill('M-11 -5 Q-4 -16 3 -3 L-2 2 Q7 6 2 11 Q-6 7 -4 1Z', shade);
    line('M-11 -4 Q-5 -14 1 -4', edge, 1.35 * zScale);
    ellipse(0, 18, 4.7, 5.2, edge);
    ellipse(-0.5, 17, 3.9, 4.3, '#efb95a');
    ellipse(-2, 16, 1.7, 1.9, '#fff4c6');
    c.restore();
  }
  return { head, backHair };
}
