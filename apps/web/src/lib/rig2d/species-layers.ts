import { surfaceLight } from './surface-light';
import { legLoad, type QuadrupedLoad } from '../rig3d/hindquarter-profile';
import type { Illustration } from './illustration';
import { croupProjection, tailCurve, projectedHip } from './quadruped-croup';
import { gradeHex, SPECIES_PIGMENTS, type RigPalette, type ArtStylePreset } from '@lifesim/bundled';
import { resolveBodyPlanDescriptor, computeTopologyMetrics } from '../rig3d/body-plan';
import { resolveSpeciesCapabilities } from '../rig3d/species-registry';
import type { Rig2DActorFrame } from './rig2d-skeleton';
import { deriveShadowColor, mixHexColors, animeOutlineWidth, rgbaOf } from './anime-style-helpers';
import { muzzleSpecFor } from './animal-face-2d';
import { paintRegionCoatMarkings2D, resolveCoatMarkings2D } from './species-surface-2d';

// Work in projected centimetres. Use the same resolved plan as the mesh rig,
// including explicit overrides, without requiring WebGL or a sprite atlas.
export function speciesLayers(
  ctx: CanvasRenderingContext2D,
  f: Rig2DActorFrame,
  p: RigPalette,
  style: ArtStylePreset,
  drawing?: Illustration,
  solved?: QuadrupedLoad,
  zoom = 1,
) {
  const plan = resolveBodyPlanDescriptor(p);
  const speciesCaps = resolveSpeciesCapabilities(p, plan);
  const surface = surfaceLight(ctx, style, drawing, plan.surfaceMedium, zoom);
  const { lowerBody, headMorph, tailChain, wingPairs, armPairs, speciesId } = plan;
  const { hideBipedalLegs } = computeTopologyMetrics(plan);
  const unit = f.scalePx / 168,
    h = f.joints.hips,
    chest = f.joints.chest;
  const pigment = SPECIES_PIGMENTS[speciesId as keyof typeof SPECIES_PIGMENTS] ?? SPECIES_PIGMENTS.human;
  const coat = gradeHex(
    p.speciesPigment?.base ?? (p.coatColor && p.coatColor !== 'species-palette' && p.coatColor !== 'species-markings' ? p.skin : pigment.base),
    style.render,
  );
  const accent = gradeHex(p.speciesPigment?.accent ?? pigment.accent, style.render);
  const coatMarking = resolveCoatMarkings2D(p, style);
  const shade = deriveShadowColor(coat, style, 0.32),
    ink = deriveShadowColor(coat, style, 0.64);
  const light = mixHexColors(coat, '#fff5df', 0.42);
  const line = surface.profile.line * (animeOutlineWidth(style, f.scalePx) / Math.max(0.1, unit));
  const time = f.elapsedSeconds,
    yaw = Math.sin(f.viewYawRad) * (f.flipX ? -1 : 1);
  const front = Math.abs(Math.cos(f.viewYawRad)),
    dir = f.facingSign;
  const gait = /walk|jog|run|trot|skitter/.test(f.bodyLoop);
  const wave = Math.sin(time * (gait ? 5 : 1.55));
  // A standalone sprite can run without an active mesh. Both paths use
  // the same bounded response to extension and knee flexion.
  const loads: QuadrupedLoad = {};
  if (lowerBody === 'quadruped')
    for (const tag of ['FL', 'FR', 'BL', 'BR'] as const) {
      const phase = (tag === 'BL' || tag === 'FR' ? 1 : -1) * wave;
      loads[tag] = solved?.[tag] ?? legLoad(gait ? 0.43 * phase : 0, gait ? 0.7 * Math.max(0, -phase) : 0);
    }
  const ground = Math.max(f.joints.lAnkle.y, f.joints.rAnkle.y) + 3 * unit;
  const height = Math.max(20, (ground - h.y) / unit);
  const width = Math.max(10, Math.min(17, (f.hipWidthPx / unit) * 0.62));
  const sides = [-1, 1];
  // Mounts use the same projected barrel and croup as the painted silhouette.
  // Keep the upright hip joints available for posing the upper body.
  const back = -Math.cos(f.viewYawRad);
  const depth = Math.min(103, Math.max(48, height));
  const croup = croupProjection(yaw, back, depth);
  const rearX = croup.center;
  const projected = (x: number, y: number) => ({ x: h.x + x * unit, y: h.y + y * unit });
  const mounts =
    lowerBody === 'quadruped'
      ? {
          plan: lowerBody,
          coat,
          shade,
          ventral: projected(rearX * 0.59, depth * 0.415),
          hind: projected(rearX * 0.78, depth * 0.393),
          posterior: projected(croup.posterior.x, croup.posterior.y),
          dock: projected(croup.dock.x, croup.dock.y),
          slope: croup.slope,
          width: croup.width,
          visibility: croup.visibility,
          clipCroup: () => {
            ctx.save();
            ctx.translate(h.x, h.y);
            ctx.scale(unit, unit);
            traceCroup();
            ctx.restore();
            ctx.clip();
          },
        }
      : undefined;
  function paint(fill: string, outline = ink, mul = 1) {
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline && line) {
      ctx.lineWidth = line * (outline === ink ? 0.92 : 0.56) * mul;
      ctx.strokeStyle = outline;
      ctx.stroke();
    }
  }
  function oval(x: number, y: number, w: number, r: number, color: string, angle = 0, border = ink) {
    ctx.beginPath();
    ctx.ellipse(x, y, w, r, angle, 0, Math.PI * 2);
    paint(color, border);
    if (border && Math.min(w, r) > 1.75) surface.volume(x, y, w, r, 0.67);
  }
  function poly(color: string, ...pts: number[]) {
    ctx.beginPath();
    ctx.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
    paint(color);
  }
  function limb(x: number, y: number, r: number, u: number, v: number, end: number, color: string) {
    const angle = Math.atan2(v - y, u - x);
    const a = Math.sin(angle),
      b = -Math.cos(angle);
    ctx.beginPath();
    ctx.moveTo(x + r * a, y + r * b);
    ctx.lineTo(u + end * a, v + end * b);
    ctx.arc(u, v, end, angle - Math.PI / 2, angle + Math.PI / 2);
    ctx.lineTo(x - r * a, y - r * b);
    ctx.arc(x, y, r, angle + Math.PI / 2, angle + Math.PI * 1.5);
    ctx.closePath();
    if (line) {
      ctx.lineWidth = line * 1.84;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.fill();
    if (r > 1.2) surface.tube(x, y, u, v, (r + end) * 0.5, 0.91);
  }
  function wings() {
    if (!wingPairs || plan.wingMount === 'wing-arm') return;
    const flutter = Math.sin(time * (f.bodyLoop === 'avian-wing-flap' ? 5 : 1.8)) * (f.bodyLoop === 'avian-wing-flap' ? 0.36 : 0.055);
    const membrane = /bat|dragon|demon|cubus|draconic/.test(headMorph);
    for (let row = wingPairs - 1; row >= 0; row--)
      for (const s of sides) {
        ctx.save();
        const joint = chest;
        ctx.translate((joint.x - h.x) / unit - 5 * yaw, (joint.y - h.y) / unit + row * 5);
        ctx.scale(s * (0.5 + 0.5 * front) * (row ? 0.72 : 1), row ? 0.72 : 1);
        ctx.rotate(flutter + (row ? 1.05 : 0));
        if (wingPairs === 2) {
          oval(27, -17, 29, 11, coat, -0.66);
          oval(35, -22, 13, 5, accent, -0.66, '');
          oval(43, -22, 4, 4, light);
        } else if (membrane) {
          ctx.beginPath();
          ctx.moveTo(1, 10);
          ctx.lineTo(20, -19);
          ctx.lineTo(50, -31);
          ctx.quadraticCurveTo(37, -11, 44, 1);
          ctx.quadraticCurveTo(30, -4, 26, 11);
          ctx.quadraticCurveTo(16, 5, 5, 21);
          paint(coat);
          limb(3, 10, 2.4, 20, -19, 1.4, shade);
          limb(20, -19, 1.5, 50, -31, 0.3, shade);
          limb(20, -19, 1.1, 26, 10, 0.22, accent);
        } else {
          for (let j = 5; j >= 0; j--) {
            const reach = 50 - 4 * j;
            ctx.beginPath();
            ctx.moveTo(1, 6);
            ctx.quadraticCurveTo(18, -14 + 4 * j, reach, -32 + 9 * j);
            ctx.quadraticCurveTo(reach - 5, -11 + 8 * j, 3, 14);
            paint(j % 2 ? coat : light);
          }
          oval(14, -4, 17, 6, coat, -0.69);
        }
        ctx.restore();
      }
  }
  function wingArm(side: 'l' | 'r') {
    const upper = f.bones[`${side}UpperArm`];
    const fore = f.bones[`${side}ForeArm`];
    if (!upper || !fore) return;
    const s = side === 'l' ? -1 : 1;
    const flutter = Math.sin(time * (f.bodyLoop === 'avian-wing-flap' ? 5 : 1.8)) * (f.bodyLoop === 'avian-wing-flap' ? 0.16 : 0.03);
    const dx = fore.end.x - upper.start.x;
    const dy = fore.end.y - upper.start.y;
    const span = Math.max(38 * unit, Math.hypot(dx, dy) * 1.46);
    // Fan feathered flight blades outward and behind the articulated arm (which draws cleanly on top).
    const armSide = Math.sign(upper.start.x - f.joints.chest.x) || s;
    const restAngle = Math.atan2(dy, dx);
    const spreadOut = -armSide * 0.42;
    const angle = restAngle + spreadOut + armSide * flutter;
    ctx.save();
    ctx.translate(upper.start.x, upper.start.y);
    ctx.rotate(angle);
    const fanDir = -armSide;
    for (let j = 6; j >= 0; j--) {
      const t = j / 6;
      const rootX = span * (0.04 + t * 0.56);
      const tipX = span * (0.28 + t * 0.88);
      const featherLen = (24 + t * 24 - Math.abs(t - 0.55) * 9) * unit * fanDir;
      ctx.beginPath();
      ctx.moveTo(rootX, 0);
      ctx.quadraticCurveTo(rootX + (tipX - rootX) * 0.34, featherLen * 0.88, tipX, featherLen);
      ctx.quadraticCurveTo(rootX + (tipX - rootX) * 0.68, featherLen * 0.34, rootX + 12 * unit, 0);
      ctx.closePath();
      ctx.fillStyle = j % 2 ? coat : light;
      ctx.fill();
      if (line) {
        ctx.lineWidth = line * 0.78 * unit;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
    }
    // Soft covert feather band hugging the trailing shoulder edge (leaves arm silhouette clear)
    ctx.beginPath();
    ctx.moveTo(2 * unit, 0);
    ctx.quadraticCurveTo(span * 0.38, 12 * unit * fanDir, span * 0.78, 8 * unit * fanDir);
    ctx.quadraticCurveTo(span * 0.36, 4 * unit * fanDir, 2 * unit, 0);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();
    if (line) {
      ctx.lineWidth = line * 0.65 * unit;
      ctx.strokeStyle = ink;
      ctx.stroke();
    }
    ctx.restore();
  }
  function tail(x: number, y: number) {
    if (tailChain === 'none' || tailChain === 'serpentine-trunk') return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-dir, 1);
    const thin = ['rat', 'mouse'].includes(headMorph);
    const bushy = /wolf|canine|fox|raccoon|equine|dog/.test(headMorph);
    const r = thin ? 1.2 : tailChain === 'reptilian-thick' || tailChain === 'aquatic-shark' ? 7 : bushy ? 4.8 : 2.5;
    const tip = tailChain === 'barbed' ? 1 : bushy ? 5 : r * 0.46;
    const dx = 30 + 5 * wave,
      dy = 23 + 4 * Math.cos(time * 1.3);
    const cottonTail = p.tailStyle === 'lagomorph-fluffy' || ((!p.tailStyle || p.tailStyle === 'auto') && speciesCaps.cottonTail);
    if (cottonTail) oval(13, 0, 6, 6, light);
    else {
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.bezierCurveTo(26, -r, 17, dy + 3, dx, dy - tip);
      ctx.quadraticCurveTo(dx + 10, dy - 8, dx + 12, dy - 17);
      ctx.bezierCurveTo(dx + 14, dy + tip * 2, 18, dy + tip * 4, 13, 14);
      ctx.lineTo(0, r);
      paint(coat);
      if (coatMarking && (tailChain === 'reptilian-thick' || tailChain === 'mammalian' || tailChain === 'draconic')) {
        ctx.save();
        ctx.clip();
        paintRegionCoatMarkings2D(ctx, coatMarking, { x: 0, y: -r * 1.4, w: dx + 14, h: Math.max(r * 3, Math.abs(dy) + r * 2.5), yaw });
        ctx.restore();
      }
      surface.tube(0, 0, dx, dy, r * 1.4, 0.77);
      if (tailChain === 'barbed') poly(accent, dx + 8, dy - 14, dx + 12, dy - 24, dx + 17, dy - 11);
      else if (tailChain === 'aquatic-shark') {
        // Forked heterocercal shark caudal fin matching the 3D shark-fin tail.
        ctx.beginPath();
        ctx.moveTo(dx + 2, dy - 6);
        ctx.quadraticCurveTo(dx + 10, dy - 18, dx + 14, dy - 30);
        ctx.quadraticCurveTo(dx + 14, dy - 14, dx + 9, dy - 7);
        ctx.quadraticCurveTo(dx + 16, dy - 4, dx + 19, dy + 6);
        ctx.quadraticCurveTo(dx + 10, dy + 2, dx + 3, dy - 2);
        ctx.closePath();
        paint(coat);
      }
      if (bushy) {
        ctx.beginPath();
        ctx.moveTo(dx + 4, dy - tip);
        ctx.quadraticCurveTo(dx + 10, dy - 8, dx + 12, dy - 17);
        ctx.quadraticCurveTo(dx + 13, dy - 4, dx + 7, dy + 1);
        paint(accent, '');
      }
    }
    ctx.restore();
  }
  function horseTail(aside: boolean) {
    if (tailChain === 'none' || tailChain === 'serpentine-trunk') return;
    const { dock } = croup;
    const curve = tailCurve(yaw, back, depth, time, aside);
    ctx.save();
    ctx.translate(dock.x, dock.y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const root = mixHexColors(coat, ink, 0.62);
    const hair = mixHexColors(root, '#271b21', 0.52);
    const sheen = mixHexColors(hair, coat, 0.36);
    const n = 32;
    const spine = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const { x, y } = curve(t);
      const a = curve(Math.max(0, t - 0.01)),
        b = curve(Math.min(1, t + 0.01));
      const size = Math.max(0.01, Math.hypot(b.x - a.x, b.y - a.y));
      const w = (2.4 + 3.2 * Math.sin(t * Math.PI * 0.92)) * (1 - t ** 5);
      return { x, y, nx: (b.y - a.y) / size, ny: (a.x - b.x) / size, w };
    });
    const ribbon = (offset: number, width: number, end: number, fill: string, border = '') => {
      ctx.beginPath();
      for (const sign of [-1, 1]) {
        for (let j = 0; j <= end; j++) {
          const i = sign < 0 ? j : end - j;
          const p = spine[i]!;
          const t = i / end;
          const r = p.w * (offset + sign * width * (1 - t ** 6)) + t ** 3 * offset * 2;
          ctx.lineTo(p.x + p.nx * r, p.y + p.ny * r);
        }
      }
      // Blend the hair into the root along its tangent, without a separate cap.
      const d = spine[0]!;
      const r = d.w * width;
      const x = d.nx * d.w * offset,
        y = d.ny * d.w * offset;
      ctx.quadraticCurveTo(x + d.ny * r * 1.36, y - d.nx * r * 1.36, x - d.nx * r, y - d.ny * r);
      paint(fill, border, border ? 0.85 : 1);
    };
    ribbon(0, 1, n, hair, ink);
    ribbon(0.63, 0.37, n - 2, root);
    ribbon(-0.45, 0.31, n - 3, mixHexColors(hair, root, 0.44));
    ribbon(0.21, 0.12, n - 5, sheen);
    ribbon(-0.72, 0.065, n - 7, sheen);
    ribbon(-0.13, 0.07, n - 1, mixHexColors(hair, ink, 0.6));
    ctx.restore();
  }
  function tailForeground(aside: boolean) {
    if (!mounts || back <= 0) return;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    tailShadow(aside);
    horseTail(aside);
    ctx.restore();
  }

  // Continuous silhouette shared by the base pass, the near-side overlap
  // and the tail's moving shadow. Keep it in hip space at every zoom.
  const smoothstep = (a: number, b: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const seatBlend = smoothstep(0.0, 0.55, back);
  const sculpt = smoothstep(0.0, 0.55, back);
  const rearSilhouette = 1 - smoothstep(0.02, 0.24, Math.abs(yaw));
  const top = depth * 0.041,
    base = depth * 0.414;
  const hips = mounts ? sides.map((s) => projectedHip(croup, s, yaw, back, !!f.flipX, loads)) : [];
  function traceBarrel() {
    const span = Math.abs(rearX);
    const topLine = depth * 0.045,
      belly = depth * 0.43;
    const oblique = Math.min(1, span / 24);
    const fore = 16 + (width - 15) * oblique;
    const bend = depth * 0.22;
    const topBar = topLine - oblique * (topLine + 1);
    ctx.beginPath();
    ctx.moveTo(-fore, bend);
    ctx.bezierCurveTo(-fore, topBar + 4, -fore * 0.69, topBar - 1, 0, topBar);
    ctx.bezierCurveTo(span * 0.39, topBar + oblique * 4, span * 0.7, topLine + oblique, span, topLine);
    ctx.bezierCurveTo(span + 11, topLine - 1, span + 16, topLine + 4, span + 16, bend);
    ctx.bezierCurveTo(span + 16, belly - 5, span + 11, belly - 1, span, belly - 1);
    ctx.bezierCurveTo(span * 0.65, belly - 1, span * 0.34, belly - 1 + oblique * 2, 0, belly - 1);
    ctx.bezierCurveTo(-fore * 0.69, belly - 1, -fore, belly - 5, -fore, bend);
    ctx.closePath();
    return { span, belly, fore, bend };
  }
  function shadeBarrelPass(intensity = 1) {
    if (intensity <= 0.001) return;
    ctx.save();
    ctx.scale(yaw < 0 ? 1 : -1, 1);
    const { span, belly, fore, bend } = traceBarrel();
    const topLine = depth * 0.045;
    const oblique = Math.min(1, span / 24);
    surface.volume(span * 0.49, bend, (fore + span + 16) * 0.72, depth * 0.254, 0.72 * intensity, 0, yaw > 0);
    ctx.clip();
    if (coatMarking) {
      paintRegionCoatMarkings2D(ctx, coatMarking, { x: -fore, y: topLine, w: fore + span + 16, h: belly - topLine, yaw });
    }
    // Sculpted haunch sheen, flank tuck, and gaskin contour across all views
    surface.wash(span + 1.2 * oblique, topLine + depth * 0.115, 11.5, depth * 0.095, light, 0.34 * intensity, -0.24 * oblique);
    if (oblique > 0.04) {
      surface.contact(span - 11.5 * oblique, belly - depth * 0.095, 7.5 * oblique + 2.5, depth * 0.095, 0.23 * oblique * intensity, 0.34);
      surface.contact(span + 3.5 * oblique, belly - depth * 0.06, 11.5, depth * 0.085, 0.24 * oblique * intensity, -0.22);
      surface.wash(-fore * 0.16, topLine + depth * 0.13, 9.5, depth * 0.085, light, 0.25 * oblique * intensity, 0.26);
      surface.contact(fore * 0.36, bend + depth * 0.065, 8.5, depth * 0.11, 0.18 * oblique * intensity, -0.32);
    }
    surface.wash(span * 0.56, topLine + depth * 0.095, span * 0.46 + 6.5, depth * 0.085, light, 0.28 * intensity);
    if (surface.profile.grain && oblique > 0.08) {
      for (let j = 0; j < 8; j++) {
        const t = j / 7;
        const gx = span + 9 - t * (span * 0.62 + 12);
        const gy = topLine + depth * (0.095 + 0.04 * Math.sin(t * Math.PI)) + 0.7 * Math.sin(j * 3.7);
        const gSize = (1.1 + 0.45 * Math.cos(j * 2.1)) * (1.2 + 0.5 * oblique);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx - gSize, gy + 0.4, gx - gSize * 1.32, gy + gSize);
        ctx.quadraticCurveTo(gx - gSize * 0.72, gy + 0.45, gx, gy + 0.28);
        paint(rgbaOf(light, 0.22 * oblique * intensity), '');
      }
    }
    surface.contact(span, belly - 1, 15, 5, 0.64 * intensity);
    surface.contact(0, belly - 1, 11, 4, 0.44 * intensity);
    ctx.beginPath();
    ctx.moveTo(-fore, bend);
    ctx.bezierCurveTo(-fore * 0.68, belly, span + 10, belly, span + 16, bend);
    ctx.lineTo(span + 19, belly + 5);
    ctx.lineTo(-fore, belly + 5);
    paint(rgbaOf(shade, 0.36 * intensity), '');
    ctx.restore();
  }
  function traceCroup() {
    const {
      center,
      radius,
      midline,
      posterior: { y },
    } = croup;
    const topLine = depth * 0.045,
      bend = depth * 0.22,
      belly = depth * 0.43;
    const topY = topLine * (1 - seatBlend) + (top + 0.55) * seatBlend;
    const sideY = bend * (1 - seatBlend) + y * seatBlend;
    const baseY = (belly - 1) * (1 - seatBlend) + base * seatBlend;
    const lowY = (belly - 5) * (1 - seatBlend) + (base - 1) * seatBlend;
    const topSideY = (topLine + 4) * (1 - seatBlend) + (top + 3) * seatBlend;
    const topCtrlOffset = 11 * (1 - seatBlend) + 9 * seatBlend;
    const seatCtrlY = (belly - 1) * (1 - seatBlend) + (base + 0.6) * seatBlend;
    ctx.beginPath();
    ctx.moveTo(center, topY);
    for (const side of [1, -1]) {
      const x = center + side * radius;
      const hip = hips[side === 1 ? 1 : 0]!;
      const high = (topLine - 1) * (1 - seatBlend) + (top - 0.8 - hip.lift) * seatBlend;
      const end = baseY - hip.tuck * 0.48 * seatBlend;
      const endX = center * (1 - seatBlend) + midline(end) * seatBlend;
      const seatCtrlX = (center + side * 11) * (1 - seatBlend) + hip.peak * seatBlend;
      if (side === 1) {
        ctx.bezierCurveTo(center + topCtrlOffset, high, x, topSideY, x, sideY);
        ctx.bezierCurveTo(x, lowY, seatCtrlX, seatCtrlY, endX, end);
      } else {
        ctx.bezierCurveTo(seatCtrlX, seatCtrlY, x, lowY, x, sideY);
        ctx.bezierCurveTo(x, topSideY, center - topCtrlOffset, high, center, topY);
      }
    }
    ctx.closePath();
  }
  function paintHip(hip: (typeof hips)[number], hipSculpt = 1, fillBase = false) {
    const { side, span, peak, edge, lift, overlap, tuck, strength } = hip;
    const {
      midline,
      posterior: { y },
    } = croup;
    const w = Math.abs(span),
      high = top - lift;
    const cleft = midline(y) + side * (3.45 * front - overlap);
    const bellyBase = depth * 0.43 - 1;
    const end = bellyBase * (1 - seatBlend) + (base - 0.46 * tuck) * seatBlend;
    const press = hip.load.flex;
    const floor = base - 1.15 * press;
    const floorCtrlY = bellyBase * (1 - seatBlend) + (floor + 0.6) * seatBlend;
    const traceHipPath = () => {
      ctx.beginPath();
      ctx.moveTo(midline(high), high + 1);
      ctx.bezierCurveTo(peak, high - 3, edge + side, high + 4, edge, y);
      ctx.bezierCurveTo(edge, floor - 4, peak + span * 0.22, floorCtrlY, midline(end), end);
      ctx.bezierCurveTo(midline(end) + span * 0.08, end - 1, cleft + side * 0.65, y + 4, cleft, y);
      ctx.bezierCurveTo(cleft - side * 0.42, y - 4, midline(high) + span * 0.1, high + 6, midline(high), high + 1);
      ctx.closePath();
    };
    const paintSculpt = () => {
      traceHipPath();
      const anterior = side * yaw > 0;
      const edgeWeight = anterior ? rearSilhouette : 1;
      const vx = anterior ? peak - yaw * 6 : peak;
      const vrx = w * (anterior ? 0.72 + 0.85 * Math.abs(yaw) : 0.72);
      if (edgeWeight > 0.001) {
        surface.volume(vx, y - lift, vrx, (base - high) * 0.59, strength * 0.28 * hipSculpt * edgeWeight, yaw * 0.72);
      }
      surface.contact(midline(y), y + 4, 1.6 * front + 0.4, depth * 0.13, 0.24 * hipSculpt, -croup.slope);
      const washX = anterior ? midline(y) + span * (0.32 + 0.14 * rearSilhouette) : peak - span * 0.07;
      const washRx = w * (anterior ? 0.26 + 0.16 * rearSilhouette : 0.42);
      surface.wash(
        washX,
        high + depth * 0.086,
        washRx,
        depth * 0.088,
        light,
        0.3 * strength * hipSculpt * (anterior ? 0.5 + 0.5 * rearSilhouette : 1),
        side * 0.31,
      );
      // Hamstring turning into the thigh, tapering toward the center.
      if (edgeWeight > 0.01) {
        ctx.beginPath();
        ctx.moveTo(midline(end), end);
        ctx.bezierCurveTo(peak + span * 0.09, end - 1, edge - side * 1.4, floor - 3, edge, floor - 4.5);
        ctx.lineTo(edge + side * 2, base + 2);
        ctx.lineTo(midline(end), base + 2);
        paint(rgbaOf(ink, 0.11 * strength * hipSculpt * edgeWeight), '');
      }
      // Sparse tapered tufts follow the surface instead of screen noise.
      const tuftWeight = anterior ? rearSilhouette : 1;
      if (surface.profile.grain && w > 6 && hipSculpt * tuftWeight > 0.1) {
        for (let j = 0; j < 9; j++) {
          const t = j / 9,
            x = peak + span * (t - 0.5) * 0.71;
          const y0 = high + depth * (0.084 + 0.047 * t * t) + 0.66 * Math.sin(j * 4);
          const size = (0.9 + 0.48 * Math.cos(j * 2)) * w * 0.086;
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.quadraticCurveTo(x + side * size, y0 + 0.38, x + side * size * 1.31, y0 + size);
          ctx.quadraticCurveTo(x + side * size * 0.71, y0 + 0.43, x, y0 + 0.27);
          paint(rgbaOf(light, 0.28 * strength * hipSculpt * tuftWeight), '');
        }
      }
    };
    if (fillBase) {
      traceHipPath();
      ctx.fillStyle = coat;
      ctx.fill();
      ctx.save();
      ctx.clip();
      shadeBarrelPass(1);
      if (hipSculpt > 0.001) {
        surface.contact(croup.posterior.x, depth * 0.24, 2.4 * front + 0.6, depth * 0.145, 0.42 * hipSculpt, -croup.slope);
        paintSculpt();
      }
      ctx.restore();
      return;
    }
    if (hipSculpt <= 0.001) return;
    traceHipPath();
    ctx.save();
    ctx.clip();
    paintSculpt();
    ctx.restore();
  }
  function haunches() {
    if (back <= 0) return;
    ctx.save();
    traceCroup();
    paint(coat, '');
    ctx.clip();
    shadeBarrelPass(1);
    if (sculpt > 0.001) {
      surface.contact(croup.posterior.x, depth * 0.24, 2.4 * front + 0.6, depth * 0.145, 0.42 * sculpt, -croup.slope);
    }
    for (const hip of hips) paintHip(hip, sculpt, false);
    ctx.restore();
  }
  function nearContour() {
    const near = hips.find((hip) => hip.overlap > 0.001);
    if (!near || back <= 0) return;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    traceCroup();
    ctx.clip();
    paintHip(near, sculpt, true);
    ctx.restore();
  }
  function tailShadow(aside: boolean) {
    if (back <= 0 || tailChain === 'none' || tailChain === 'serpentine-trunk') return;
    const shadowAlpha = smoothstep(0.12, 0.44, back);
    if (shadowAlpha <= 0) return;
    ctx.save();
    traceCroup();
    ctx.clip();
    const { dock } = croup;
    ctx.translate(dock.x, dock.y);
    const path = tailCurve(yaw, back, depth, time, aside);
    const limit = aside ? 5 : 14;
    if (surface.profile.pixel) {
      ctx.beginPath();
      ctx.moveTo(0.35, 0.76);
      for (let j = 1; j < limit; j++) {
        const a = path(j / 23);
        ctx.lineTo(a.x + 0.68, a.y + 1.35);
      }
      ctx.lineWidth = aside ? 5.7 : 8.45;
      ctx.strokeStyle = rgbaOf(surface.profile.ink, 0.28 * shadowAlpha);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
      return;
    }
    surface.contact(0.45, 0.96, 4.6, 3.9, 0.86 * shadowAlpha);
    for (let j = 1; j < limit; j++) {
      const t = j / 23,
        a = path(t),
        b = path(t + 0.01);
      const radius = 3.25 + 3.2 * Math.sin(t * Math.PI);
      surface.contact(
        a.x + 0.6 + t * 2,
        a.y + 1.2,
        radius,
        radius * 1.25,
        (aside ? 0.31 : 0.41) * (1 - t) * shadowAlpha,
        Math.atan2(b.y - a.y, b.x - a.x),
      );
    }
    ctx.restore();
  }
  // 3D-projected, yaw-rotating arachnid body split cleanly into behind-torso & in-front-of-torso passes.
  function drawArachnidLayer(pass: 'back' | 'front') {
    const bottom = height;
    const cosY = Math.cos(f.viewYawRad);
    const sinY = yaw; // sin(viewYawRad) * (flipX ? -1 : 1)
    // Exact right-handed Y-rotation matching quadruped-croup.ts (-55 * yaw for posterior points).
    const proj = (lx: number, ly: number, lz: number) => ({
      x: lx * cosY + lz * sinY,
      y: ly,
      z: -lx * sinY + lz * cosY,
    });
    const parts: Array<{ z: number; draw: () => void }> = [];

    // 8 articulated 3-segment spider legs fanning bilaterally along Z (+8 front to -25 rear)
    for (const s of sides) {
      for (let i = 0; i < 4; i++) {
        const phase = Math.sin(time * 5 + (i * Math.PI) / 2) * s;
        const lift = gait ? Math.max(0, phase * 5) : 0;
        const hipZ = 8 - i * 11;
        const midZ = 18 - i * 14;
        const footZ = 24 - i * 17;
        const reach = 25 + (i === 1 || i === 2 ? 9 : 3);
        const coxa = proj(s * 9, bottom * 0.21, hipZ);
        const knee = proj(s * reach, bottom * (0.09 + 0.045 * i) + (gait ? phase * 3.5 : 0), midZ);
        const ankle = proj(s * (reach + 10), bottom * 0.56 + (gait ? phase * 2 : 0), footZ * 1.06);
        const foot = proj(s * (reach + 15), bottom - lift, footZ * 1.12);
        const avgZ = (coxa.z + knee.z + ankle.z + foot.z) * 0.25;
        const legShade = avgZ >= 0 ? coat : shade;
        parts.push({
          z: avgZ,
          draw: () => {
            limb(coxa.x, coxa.y, 4.1, knee.x, knee.y, 2.7, legShade);
            limb(knee.x, knee.y, 2.8, ankle.x, ankle.y, 2.0, shade);
            limb(ankle.x, ankle.y, 2.1, foot.x, foot.y, 0.55, ink);
            oval(knee.x, knee.y, 2.6, 2.6, accent);
          },
        });
      }
    }

    // Posterior bulbous abdomen (rotates behind in front view, swings laterally in 3/4 & side, dominates in back view)
    const abCenter = proj(0, bottom * 0.21, -34);
    const abRx = 20 + Math.abs(sinY) * 8;
    const abRy = bottom * 0.2;
    parts.push({
      z: abCenter.z,
      draw: () => {
        oval(abCenter.x, abCenter.y, abRx, abRy, shade);
        const bandShift = sinY * 5;
        for (const t of [-0.32, 0.0, 0.34]) {
          oval(abCenter.x + bandShift * (1 - Math.abs(t)), abCenter.y + abRy * t, abRx * (0.72 - Math.abs(t) * 0.35), 2.8, accent, 0, '');
        }
        surface.volume(abCenter.x, abCenter.y, abRx, abRy, 0.45);
      },
    });

    // Cephalothorax carapace bridge seated directly under the human hips
    const cara = proj(0, bottom * 0.16, -6);
    const caraRx = width + 2 + Math.abs(sinY) * 6;
    parts.push({
      z: cara.z + 1,
      draw: () => {
        oval(cara.x, cara.y, caraRx, bottom * 0.16, coat);
        surface.volume(cara.x, cara.y, caraRx, bottom * 0.16, 0.32);
      },
    });

    parts.sort((a, b) => a.z - b.z);
    for (const part of parts) {
      const inFront = part.z > 2;
      if ((pass === 'front' && inFront) || (pass === 'back' && !inFront)) {
        part.draw();
      }
    }
  }
  function lower(aside: boolean) {
    if (!hideBipedalLegs) {
      if (!f.isBackView) tail(0, -2);
      return;
    }
    const bottom = height;
    if (lowerBody === 'quadruped') {
      if (back <= 0) horseTail(aside);
      const rear = rearX;
      const forward = Math.cos(f.viewYawRad);
      const mirror = f.flipX ? -1 : 1;
      const near = yaw * mirror < 0 ? 1 : -1;
      function leg(s: number, end: number) {
        // Side is anatomical. Project first, then sort by depth so a
        // loaded leg never changes identity on a turn.
        const x = end * rear + s * forward * mirror * (end ? 8.4 : 7.6);
        const left = s > 0;
        const load = loads[end ? (left ? 'BL' : 'BR') : left ? 'FL' : 'FR']!;
        const reach = -load.extension * 8;
        const knee = x + (end ? -1 : 1) * yaw * (end ? 6 : 2) + yaw * (reach * 0.55 + load.flex * 4);
        const foot = x + yaw * reach + s * mirror * (forward * 1.2 + yaw * 3.7),
          base = bottom - load.flex * 6;
        const distance = front * (forward > 0 ? end : 1 - end) + Math.abs(yaw) * (s === near ? 0 : 1);
        const color = mixHexColors(coat, shade, Math.min(1, distance));
        const top = depth * 0.25,
          bend = top + (base - top) * 0.52;
        const rTop = end ? 7.5 - 1.5 * front + load.lateral * (1 - 0.5 * front) : 6 - 0.5 * front;
        const rKnee = 3.45;
        const rBot = 2.3;
        const uDx = knee - x,
          uDy = bend - top;
        const uLen = Math.max(0.01, Math.hypot(uDx, uDy));
        const unx = -uDy / uLen,
          uny = uDx / uLen;
        const uAng = Math.atan2(uDy, uDx);
        const lDx = foot - knee,
          lDy = base - 4 - bend;
        const lLen = Math.max(0.01, Math.hypot(lDx, lDy));
        const lnx = -lDy / lLen,
          lny = lDx / lLen;
        const lAng = Math.atan2(lDy, lDx);
        const mx = unx + lnx,
          my = uny + lny;
        const mLen = Math.max(0.25, Math.hypot(mx, my));
        const jnx = mx / mLen,
          jny = my / mLen;
        const miter = Math.min(1.28, Math.max(1, 1 / Math.max(0.6, unx * jnx + uny * jny)));
        const uArrivePos = { x: x + uDx * 0.85 + unx * (rTop * 0.15 + rKnee * 0.85), y: top + uDy * 0.85 + uny * (rTop * 0.15 + rKnee * 0.85) };
        const uArriveNeg = { x: x + uDx * 0.85 - unx * (rTop * 0.15 + rKnee * 0.85), y: top + uDy * 0.85 - uny * (rTop * 0.15 + rKnee * 0.85) };
        const lLeavePos = { x: knee + lDx * 0.15 + lnx * (rKnee * 0.85 + rBot * 0.15), y: bend + lDy * 0.15 + lny * (rKnee * 0.85 + rBot * 0.15) };
        const lLeaveNeg = { x: knee + lDx * 0.15 - lnx * (rKnee * 0.85 + rBot * 0.15), y: bend + lDy * 0.15 - lny * (rKnee * 0.85 + rBot * 0.15) };
        ctx.beginPath();
        ctx.moveTo(x + unx * rTop, top + uny * rTop);
        ctx.lineTo(uArrivePos.x, uArrivePos.y);
        ctx.quadraticCurveTo(knee + jnx * rKnee * miter, bend + jny * rKnee * miter, lLeavePos.x, lLeavePos.y);
        ctx.lineTo(foot + lnx * rBot, base - 4 + lny * rBot);
        ctx.arc(foot, base - 4, rBot, lAng + Math.PI / 2, lAng - Math.PI / 2, true);
        ctx.lineTo(lLeaveNeg.x, lLeaveNeg.y);
        ctx.quadraticCurveTo(knee - jnx * rKnee * miter, bend - jny * rKnee * miter, uArriveNeg.x, uArriveNeg.y);
        ctx.lineTo(x - unx * rTop, top - uny * rTop);
        ctx.arc(x, top, rTop, uAng - Math.PI / 2, uAng + Math.PI / 2, true);
        ctx.closePath();
        if (line) {
          ctx.lineWidth = line * 1.84;
          ctx.strokeStyle = ink;
          ctx.stroke();
        }
        ctx.fillStyle = color;
        ctx.fill();
        ctx.save();
        ctx.clip();
        surface.tube(x, top, knee, bend, (rTop + rKnee) * 0.5, 0.85);
        surface.tube(knee, bend, foot, base - 4, (rKnee + rBot) * 0.5, 0.85);
        surface.contact(x + (knee - x) * 0.32, depth * 0.412, 8.3, 6.2, 0.5);
        surface.wash(knee, bend, 2.6, 2.8, light, 0.22);
        ctx.restore();

        poly(ink, foot - 2.6, base - 5, foot + 2.6, base - 5, foot + 3.3, base, foot - 3.3, base);
      }
      for (const end of forward < 0 ? [0, 1] : [1, 0]) for (const side of [-near, near]) leg(side, end);
      ctx.save();
      ctx.scale(yaw < 0 ? 1 : -1, 1);
      traceBarrel();
      if (line) {
        ctx.lineWidth = line * 1.84;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      ctx.fillStyle = coat;
      ctx.fill();
      ctx.restore();
      shadeBarrelPass(1);
    } else if (lowerBody === 'arachnid') {
      drawArachnidLayer('back');
    } else if (lowerBody === 'cecaelia-tentacles') {
      for (const s of sides)
        for (let i = 2; i >= 0; i--) {
          const x = s * (11 + i * 14),
            sway = (f.bodyLoop.startsWith('tentacle') ? 10 : 3) * Math.sin(time * 2 + i + s);
          ctx.beginPath();
          ctx.moveTo(-s * 5, 0);
          ctx.bezierCurveTo(0, bottom * 0.6, x + sway, bottom * 1.23, x + s * 9, bottom * 0.78);
          ctx.bezierCurveTo(x + sway, bottom * 0.98, s * (13 + i * 7), bottom * 0.23, s * width, 0);
          paint(i === 1 ? shade : coat);
          surface.tube(s * width * 0.5, 0, x + s * 9, bottom * 0.78, 6, 0.72);
          for (let j = 0; j < 4; j++)
            oval(x * (0.42 + j * 0.12) + sway * 0.22, bottom * (0.54 + 0.092 * j), 1.5 - 0.17 * j, 1.9 - 0.24 * j, accent, 0, '');
        }
      oval(0, 8, width, 13, coat);
    } else {
      const fin = lowerBody === 'aquatic-fin';
      const bend = dir * (fin ? 9 : 21) + wave * 4;
      if (fin)
        for (const s of sides) {
          ctx.beginPath();
          ctx.moveTo(bend, bottom * 0.71);
          ctx.quadraticCurveTo(bend + 22 * s, bottom * 0.75, bend + 25 * s, bottom);
          ctx.quadraticCurveTo(bend + 6 * s, bottom * 0.95, bend, bottom * 0.8);
          paint(accent);
        }
      const x = fin ? bend : bend + dir * 24;
      ctx.beginPath();
      ctx.moveTo(-width, -3);
      ctx.bezierCurveTo(-width - 6, bottom * 0.48, bend - 23, bottom * 0.91, x, bottom * (fin ? 0.82 : 1));
      if (!fin) ctx.quadraticCurveTo(x + dir * 9, bottom * 0.96, x + dir * 11, bottom * 0.85);
      ctx.bezierCurveTo(bend - 1, bottom * 0.96, width + 9, bottom * 0.52, width, -3);
      paint(coat);
      if (coatMarking) {
        ctx.save();
        ctx.clip();
        paintRegionCoatMarkings2D(ctx, coatMarking, { x: -width - 10, y: -3, w: width * 2 + Math.abs(bend) + 32, h: bottom, yaw });
        ctx.restore();
      }
      surface.tube(0, 0, bend, bottom * 0.76, width, 0.82);
      ctx.beginPath();
      ctx.moveTo(-width * 0.5, 4);
      ctx.quadraticCurveTo(-5, bottom * 0.52, bend, bottom * 0.76);
      ctx.quadraticCurveTo(width * 0.5, bottom * 0.53, width * 0.32, 4);
      paint(light, '');
    }
  }
  function groundShadow() {
    const half = mounts ? rearX * 0.5 : 0;
    const radius = lowerBody === 'arachnid' ? 43 : lowerBody === 'cecaelia-tentacles' ? 38 : 21;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    surface.wash(half, height, Math.abs(half) + radius * 1.35, 3.4, '#080b16', 0.39);
    if (mounts) {
      for (const x of [0, rearX]) surface.wash(x, height, 16, 2.25, '#080b16', 0.25);
    }
    ctx.restore();
  }

  function behind(customLower?: () => void, aside = false) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    ctx.lineJoin = 'round';
    // Seen from behind, wings and a biped's tail grow toward the camera: backForeground draws them over the body.
    if (!f.isBackView) wings();
    if (hideBipedalLegs && customLower) customLower();
    else lower(aside);
    for (let pair = 1; pair < armPairs; pair++)
      for (const s of sides) {
        const y = (chest.y - h.y) / unit + pair * 6;
        const w = s * (20 + pair * 5 + wave * 2),
          e = y + 12 - 6 * pair;
        const u = s * (35 + pair * 6),
          v = e + 11 + wave * 5;
        limb(s * 8, y, 4, w, e, 3, shade);
        limb(w, e, 3, u, v, 2, coat);
        oval(u + s * 1.5, v + 2, 2.5, 4, coat, -s * 0.45);
      }
    ctx.restore();
  }

  function waistCollar() {
    if (!mounts) return;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    const w = width * 0.94;
    ctx.beginPath();
    ctx.moveTo(-w, 3);
    ctx.quadraticCurveTo(-w * 0.96, -1.6, -w * 0.52, -1);
    ctx.bezierCurveTo(-3, 1.2, 4, 1.4, w * 0.54, -1);
    ctx.quadraticCurveTo(w * 0.96, -1.6, w, 3);
    ctx.bezierCurveTo(w * 0.96, depth * 0.16, w * 0.62, depth * 0.24, 0, depth * 0.25);
    ctx.bezierCurveTo(-w * 0.62, depth * 0.24, -w * 0.96, depth * 0.16, -w, 3);
    ctx.closePath();
    ctx.fillStyle = coat;
    ctx.fill();
    ctx.save();
    ctx.clip();
    shadeBarrelPass(1);
    surface.contact(0, 0, w * 1.08, depth * 0.075, 0.42);
    ctx.restore();
    ctx.restore();
  }
  function rearForeground() {
    if (lowerBody === 'arachnid') {
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.scale(unit, unit);
      drawArachnidLayer('front');
      ctx.restore();
      return;
    }
    if (!mounts) return;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    haunches();
    ctx.restore();
  }
  /** From behind: the wings over the back and a biped's tail over the seat, drawn after the clothes, under the hair. */
  function backForeground() {
    if (!f.isBackView) return;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.scale(unit, unit);
    ctx.lineJoin = 'round';
    wings();
    if (!hideBipedalLegs) tail(0, -2);
    ctx.restore();
  }
  function lowerForeground() {
    waistCollar();
    rearForeground();
  }
  function crown() {
    const r = f.headRadiusPx / unit;
    ctx.save();
    ctx.translate(f.joints.head.x, f.joints.head.y);
    ctx.scale(unit, unit);
    ctx.rotate(Math.max(-0.35, Math.min(0.35, f.anchors.head.angleRad * 0.38)));
    const type = headMorph;
    const round = /mouse|rat|raccoon/.test(type);
    const long = headMorph === 'muzzle-lagomorph';
    const animal = /cat|dog|fox|wolf|muzzle|kemonomimi|bat|deer|bovine/.test(type);
    const horn = /snout-|demon|cubus|kobold|bovine|satyr/.test(type);
    const pointed = /elf|goblin|gnome|sylph|pixie|orc/.test(type);
    if (type === 'angel') oval(0, -1.48 * r, r * 0.82, 2, '#ffef8d', 0, '#eebc50');
    if (type === 'mushroom') {
      // Prominent domed toadstool cap with pale pleated gills and cream spots.
      ctx.beginPath();
      ctx.moveTo(-r * 1.68, -r * 0.56);
      ctx.bezierCurveTo(-r * 1.48, -r * 2.18, r * 1.48, -r * 2.18, r * 1.68, -r * 0.56);
      ctx.quadraticCurveTo(0, -r * 0.22, -r * 1.68, -r * 0.56);
      paint('#bf5545');
      // Pale gill underside crescent
      ctx.beginPath();
      ctx.moveTo(-r * 1.56, -r * 0.58);
      ctx.quadraticCurveTo(0, -r * 0.28, r * 1.56, -r * 0.58);
      ctx.quadraticCurveTo(0, -r * 0.72, -r * 1.56, -r * 0.58);
      paint('#f4e2c2', ink, 0.45);
      for (const [sx, sy, sr] of [
        [-0.86, -1.04, 0.2],
        [-0.3, -1.52, 0.24],
        [0.44, -1.46, 0.19],
        [0.92, -0.98, 0.22],
        [0.05, -0.94, 0.17],
      ] as const) {
        oval(r * sx, r * sy, r * sr, r * sr * 0.84, '#fff1cd', 0, '');
      }
    }
    for (const s of sides) {
      ctx.save();
      ctx.scale(s, 1);
      const x = r * (0.66 * front + 0.28) + yaw * s * r * 0.23;
      if (type === 'bubblegum' || type === 'jelly') {
        if (type === 'jelly') {
          limb(x, -r * 0.64, 1.5, x + 2, r * 0.35, 1, coat);
          oval(x + 2, r * 0.35, 1.3, 1.8, accent);
        }
        oval(x, -r * 0.62, 3.6, 4, coat);
        oval(x - 0.75, -r * 0.72, 0.9, 1.2, '#fff4da', 0.6, '');
      }
      if (type === 'slime-smooth') {
        oval(x, -r * 0.65, 3, 4.6, coat, 0.42);
        oval(x, -r * 0.73, 1, 1.6, '#d9ffff', 0.48, '');
      }
      if (type === 'vampire' && !f.isBackView) poly('#fff6e9', s * yaw * 4 + 1.5, 5, s * yaw * 4 + 3.3, 5, s * yaw * 4 + 2.4, 7.2);
      if (type === 'ghoul' && !f.isBackView) oval(x * 0.49, 2.5, 2.7, 0.68, accent, -0.16, '');
      if (type === 'zombie' && !f.isBackView && s === 1) {
        limb(3, 2, 0.25, 7, 4, 0.24, '#743b40');
        for (let i = 0; i < 3; i++) limb(4 + i, 2 + i * 0.5, 0.1, 3.6 + i, 3.3 + i * 0.5, 0.1, '#462d38');
      }
      if (pointed) {
        const length = type === 'goblin' ? 1.78 : 1.52;
        poly(p.skin, x * 0.8, 0, x * length + 2, -0.42 * r, x, 0.34 * r);
      }
      if (round) {
        oval(x, -0.8 * r, 6, 6, coat);
        oval(x, -0.8 * r, 4, 4, '#db9a95', 0, '');
      }
      if (animal) {
        const reach = long ? r * 2.25 : type === 'bat' ? r * 1.66 : r * 1.31;
        ctx.beginPath();
        ctx.moveTo(x - 7, -r * 0.78);
        ctx.quadraticCurveTo(x - 4, -reach, x + 2, -reach);
        ctx.quadraticCurveTo(x + 5, -reach, x + 1, -r * 0.43);
        paint(coat);
        poly(mixHexColors(coat, '#ec9899', 0.55), x - 4, -r * 0.76, x + 1, 2 - reach, x, -r * 0.64);
      }
      if (horn) {
        ctx.beginPath();
        ctx.moveTo(x - 6, -r * 0.88);
        ctx.quadraticCurveTo(x, -r, x + 2, -r * 1.56);
        ctx.quadraticCurveTo(x + 4, -r * 0.9, x - 2, -r * 0.69);
        paint(type === 'bovine' ? '#f3ddb9' : accent);
      }
      if (type === 'deer') {
        limb(x - 5, -r, x * 0.14, x, -1.67 * r, 0.7, shade);
        limb(x - 2, -1.4 * r, 1, x + 5, -1.65 * r, 0.55, shade);
      }
      if (type === 'plantfolk' || type === 'dryad') {
        oval(x - 4, -r * 1.17, 3, 7, coat, 0.65);
        oval(x, -r * 0.86, 2.5, 5, accent, 1);
      }
      if (type === 'moth-fae' || type === 'insectoid-mandible') {
        limb(x - 5, -r * 0.89, 0.75, x + 2, -r * 1.52, 0.4, shade);
        oval(x + 2, -r * 1.52, 1.4, 1.4, light);
      }
      if (type === 'frog') oval(x, -r * 0.82, 4, 4, coat);
      if (!f.isBackView && type === 'orc') poly('#fff4dc', s * yaw * 3 + 2, 6, s * yaw * 3 + 4, 3, s * yaw * 3 + 4, 6);
      if (plan.surfaceMedium === 'synth-metal') oval(x, 0.1 * r, 2.5, 4, accent);
      ctx.restore();
    }
    // Attach muzzle and nose to the visible cheek, following head yaw.
    // Keep the original eye line and vary the reach with the head morph.
    // The illustrated vector head draws its own lofted muzzle / beak (animal-face-2d); paper and classic heads use this one.
    const portraitMuzzle = !!drawing && drawing !== 'paper' && (!!muzzleSpecFor(type) || type === 'beak-avian');
    if (!f.isBackView && !portraitMuzzle && /muzzle|snout|fox|wolf|cat|dog|bovine|kobold|raccoon|deer|mouse|rat/.test(type)) {
      const horse = /equine|bovine/.test(type);
      const feline = /cat|feline/.test(type);
      const reptile = /snout|kobold/.test(type);
      const protrusion = horse ? 0.63 : feline ? 0.13 : reptile ? 0.48 : 0.32;
      const x = yaw * r * (0.81 + protrusion);
      const y = r * (horse ? 0.68 : 0.49);
      const span = r * (horse ? 0.42 : 0.28);
      const base = mixHexColors(coat, light, feline ? 0.86 : 0.49);
      const lip = x - yaw * r * 0.14;
      const dark = mixHexColors(ink, style.render.lineColor, 0.68);
      ctx.beginPath();
      ctx.moveTo(yaw * r * 0.57, r * 0.26);
      ctx.quadraticCurveTo(x, y - r * 0.12, x, y);
      ctx.quadraticCurveTo(x + yaw * span * 0.54, y + span * 0.83, lip, y + span);
      ctx.quadraticCurveTo(yaw * r * 0.52, y + span * 1.33, yaw * r * 0.32, y + span * 0.55);
      if (Math.abs(yaw) > 0.6) paint(base);
      else oval(x, y + span * 0.47, span * 1.22, span * 0.86, base, 0, '');
      oval(x, y, span * (horse ? 0.64 : 0.43), span * 0.34, feline ? '#af6566' : dark, 0, '');
      limb(lip - span * 0.37, y + span * 0.6, 0.18, lip + span * 0.37, y + span * 0.59, 0.17, dark);
    }
    if (type === 'beak-avian' && !f.isBackView && (!drawing || drawing === 'paper')) {
      const x = yaw * r * 0.85;
      poly('#f4b65e', x - 3, 2, x + 3, 2, x + yaw * 6, 6);
    }
    if (type === 'muzzle-equine' || lowerBody === 'quadruped') {
      // Forelock mane accent matching the 3D equine mane & forelock.
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, -r * 0.96);
      ctx.quadraticCurveTo(yaw * r * 0.12, -r * 1.18, r * 0.22, -r * 0.82);
      ctx.quadraticCurveTo(0, -r * 0.62, -r * 0.18, -r * 0.96);
      paint(gradeHex(p.hair || '#3a2a30', style.render), ink, 0.65);
    }
    if (type === 'snout-draconic' || type === 'snout-reptilian') {
      // Dorsal head-crest ridge matching 3D draconic/reptilian crest.
      poly(accent, -r * 0.16, -r * 0.88, -yaw * r * 0.1, -r * 1.24, r * 0.16, -r * 0.88);
    }
    ctx.restore();
  }
  return {
    groundShadow,
    surface,
    nearContour,
    behind,
    backForeground,
    crown,
    hideBipedalLegs,
    armPairs,
    wingMount: plan.wingMount,
    wingArm,
    spectral: speciesCaps.spectral,
    skeletal: speciesCaps.skeletal,
    mounts,
    waistCollar,
    rearForeground,
    lowerForeground,
    tailForeground,
  };
}
