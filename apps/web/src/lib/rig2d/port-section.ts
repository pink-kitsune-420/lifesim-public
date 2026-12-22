import type { Rig3DInspectionPort } from '../rig3d/inspection';
import type { Rig3DInstance } from '../rig3d/rig3d-types';

type SamplePort = Pick<Rig3DInspectionPort, 'radiusAtMm' | 'canalLengthMm'>;
type PathPort = SamplePort & Partial<Pick<Rig3DInspectionPort, 'frameAt' | 'centerAt'>>;
/**
 * One section along the canal, in the entrance frame (millimetres): `x` along the entrance's
 * right, `y` along its up, `depthMm` inward along its axis. `radii` use the same 48 angles as
 * `radii` on the rim, measured from right toward up.
 */
export type PortStation = { s: number; depthMm: number; x: number; y: number; radii: number[] };
export type PortRim = {
  radii: number[];
  inner?: number[];
  insetMm?: number;
  wetness: number;
  objects: Outline[];
  exposed: Outline[];
  lengthMm?: number;
  /** Sections from the entrance to the end; computed on first read. Absent without a centreline. */
  readonly path?: PortStation[];
};
export type ReadRim = (id: string) => PortRim | undefined;
const tau = 2 * Math.PI;
const finite = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
export function sampleRing(port: SamplePort, t: number) {
  const s = Math.min(1, finite(t));
  return Array.from({ length: 48 }, (_, k) => finite(port.radiusAtMm(s, (tau * k) / 48)));
}
// Share only measurements with Canvas hooks. The 3D stage owns the solver
// and advances it once, even when several cameras are watching it.
export function readRims(rig: Rig3DInstance): ReadRim {
  return (id) => {
    const port = rig.getInspectionPort?.(id);
    if (!port || (port.adultOnly && !rig.adultContactsAllowed)) return;
    const wetness = rig.getOrificeMetrics?.(id)[id]?.wetness01 ?? 0;
    // The second contour is a real section from the same solved frame.
    // Bound the setback for short channels and skip zero-length ports.
    const length = finite(port.canalLengthMm());
    const insetMm = Math.min(length * 0.16, 8);
    const inner = insetMm > 0 ? sampleRing(port, insetMm / length) : undefined;
    let path: PortStation[] | undefined | null = null;
    return {
      radii: sampleRing(port, 0),
      inner,
      insetMm,
      wetness,
      objects: contactOutlines(port, 0),
      exposed: outsideProfiles(port),
      lengthMm: length,
      get path() {
        if (path === null) path = samplePath(port, length);
        return path;
      },
    };
  };
}

const STATIONS = [0, 0.04, 0.09, 0.15, 0.22, 0.3, 0.39, 0.49, 0.6, 0.72, 0.85, 1];
const WORLD_TO_MM = 1000;
/** Canal sections along the live centreline, expressed in the entrance frame. */
export function samplePath(port: PathPort, length = finite(port.canalLengthMm())): PortStation[] | undefined {
  if (!port.frameAt || !port.centerAt || !(length > 0)) return;
  const f0 = port.frameAt(0);
  const p0 = f0.position;
  return STATIONS.map((s) => {
    const c = port.centerAt!(s);
    const dx = c.x - p0.x,
      dy = c.y - p0.y,
      dz = c.z - p0.z;
    const dot = (v: { x: number; y: number; z: number }) => (dx * v.x + dy * v.y + dz * v.z) * WORLD_TO_MM;
    // The frame axis points out of the canal, so depth is the offset against it.
    return { s, depthMm: Math.max(0, -dot(f0.axis)), x: dot(f0.right), y: dot(f0.up), radii: sampleRing(port, s) };
  });
}

export function sampleSection(port: SamplePort, depth: number, angle: number) {
  const length = finite(port.canalLengthMm());
  const at = Math.min(1, finite(depth));
  const ring = sampleRing(port, at);
  const rows = Array.from({ length: 65 }, (_, j) => {
    const s = j / 64;
    return { s, top: finite(port.radiusAtMm(s, angle)), bottom: finite(port.radiusAtMm(s, angle + Math.PI)) };
  });
  return { length, at, ring, rows };
}

type Outline = { color: string; points: { x: number; y: number }[] };
function resolvedContacts(port: Rig3DInspectionPort) {
  const solved = port.getMetrics().contacts;
  return port.getContacts().flatMap((c) => {
    const m = solved.find((v) => v.id === c.id && v.kind === c.kind);
    return !m || m.blocked || c.radialOnly || c.depthMm < 0 ? [] : [{ c, m }];
  });
}
// Contact outlines use the live profile, including animated sections. The
// solved depth is authoritative even if the requested travel is longer.
function outline({ c, m }: ReturnType<typeof resolvedContacts>[number], d: number, length: number, steps = 36): Outline | undefined {
  const s = m.depthMm - d;
  if (s < 0) return;
  const p = c.profile;
  try {
    const finger = c.kind === 'finger';
    if (!finger && (!p || s > p.lengthMm)) return;
    const rf = Math.max(2, c.radiusMm ?? 8);
    const r = Math.sqrt(Math.max(0, rf * rf - Math.max(0, rf - s) ** 2));
    const sec = finger ? { a: r, b: r } : p!.section(s);
    if (!(sec.a > 0 && sec.b > 0)) return;
    const roll = ((c.rollDeg ?? 0) * Math.PI) / 180 + (p?.rollAt?.(s) ?? 0);
    const bend = p?.centerOffset?.(s);
    const pull = Math.max(0, c.pullMm ?? 0) * (c.hook ? 1.35 - (0.7 * Math.max(0, d)) / Math.max(1, m.depthMm) : 1);
    const tilt = (deg = 0) => Math.tan((deg * Math.PI) / 180) * d * 0.25 * Math.min(1, Math.max(0, d) / Math.max(1, length));
    const x = finger ? pull * Math.cos(c.angle ?? 0) : (m.offsetMm ?? 0) + (bend?.x ?? 0) + tilt(c.axisOffset?.yawDeg);
    const y = finger ? pull * Math.sin(c.angle ?? 0) : (m.offsetYMm ?? 0) + (bend?.y ?? 0) + tilt(c.axisOffset?.pitchDeg);
    const points = Array.from({ length: steps }, (_, i) => {
      const a = (tau * i) / steps;
      const rad = p?.polarRadiusAt?.(s, a) ?? 1 / Math.hypot(Math.cos(a) / sec.a, Math.sin(a) / sec.b);
      return { x: x + rad * Math.cos(a + roll), y: y + rad * Math.sin(a + roll) };
    });
    if (!points.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y))) return;
    return { color: p?.colorHex || (finger ? '#e89970' : '#73afda'), points };
  } catch {
    return;
  }
}
export function contactOutlines(port: Rig3DInspectionPort, d: number) {
  return resolvedContacts(port).flatMap((item) => outline(item, d, port.canalLengthMm()) ?? []);
}
// The part outside the rim runs from the solved entrance to the base.
// Store axial distance in x and transverse extent in y, in millimetres.
export function outsideProfiles(port: Rig3DInspectionPort): Outline[] {
  return resolvedContacts(port).flatMap((item) => {
    const length = item.c.profile?.lengthMm ?? 78;
    const exposed = length - item.m.depthMm;
    if (exposed <= 0) return [];
    const top = [],
      bottom = [];
    let color = '';
    for (let i = 0; i <= 32; i++) {
      const x = (exposed * i) / 32;
      const shape = outline(item, -x, length, 16);
      if (!shape) continue;
      color = shape.color;
      const values = shape.points.map((p) => p.y);
      top.push({ x, y: Math.max(...values) });
      bottom.push({ x, y: Math.min(...values) });
    }
    return top.length ? [{ color, points: [...top, ...bottom.reverse()] }] : [];
  });
}

// True polar slice beside a straightened longitudinal section. Each pane
// has a separate scale. The cursor and the two axes share the same depth.
export function drawSection(canvas: HTMLCanvasElement, port: Rig3DInspectionPort, depth: number, degrees: number) {
  const ctx = canvas.getContext('2d')!;
  const angle = (degrees * Math.PI) / 180;
  const { length, at, ring, rows } = sampleSection(port, depth, angle);
  const m = port.getMetrics();
  ctx.save();
  ctx.setTransform(canvas.width / 1000, 0, 0, canvas.height / 400, 0, 0);
  ctx.fillStyle = '#17202d';
  ctx.fillRect(0, 0, 1000, 400);
  ctx.lineJoin = 'round';
  function stroke(x: number, y: number, u: number, v: number, color: string, width = 2) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  const y = 198,
    x = 188;
  const radius = Math.max(2, ...ring);
  const scale = 128 / radius;
  const points = [...ring, ...ring.slice(0, 1)];
  function contour(k: number, color: string, weight: number) {
    ctx.beginPath();
    points.forEach((r, i) => {
      const a = (tau * i) / ring.length;
      const size = r * scale + k;
      ctx.lineTo(x + Math.cos(a) * size, y - Math.sin(a) * size);
    });
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = weight;
    ctx.stroke();
    if (k === 0) {
      ctx.fillStyle = '#160f21';
      ctx.fill();
    }
  }
  contour(16, '#603447', 23);
  contour(9, '#b96172', 16);
  contour(0, '#ffb9a2', 5);
  function paint(color: string) {
    ctx.closePath();
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.strokeStyle = '#fff2cd';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }
  for (const shape of contactOutlines(port, length * at)) {
    ctx.beginPath();
    for (const pt of shape.points) ctx.lineTo(x + pt.x * scale, y - pt.y * scale);
    paint(shape.color);
  }
  stroke(x - 144 * Math.cos(angle), y + 144 * Math.sin(angle), x + 144 * Math.cos(angle), y - 144 * Math.sin(angle), '#94f2d7');
  const longitudinal = Math.min(555 / Math.max(1, length), 122 / Math.max(1, ...rows.flatMap((v) => [v.top, v.bottom])));
  const start = 392 + (555 - longitudinal * length) / 2;
  const width = length * longitudinal;
  ctx.beginPath();
  for (const row of rows) ctx.lineTo(start + width * row.s, y - longitudinal * row.top);
  for (const row of [...rows].reverse()) ctx.lineTo(start + width * row.s, y + longitudinal * row.bottom);
  ctx.closePath();
  for (const [color, line] of [
    ['#603447', 39],
    ['#b96172', 23],
    ['#ffb9a2', 6],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.stroke();
  }
  ctx.fillStyle = '#160f21';
  ctx.fill();
  for (const item of resolvedContacts(port)) {
    const near = [],
      far = [];
    let color = '';
    for (let i = 0; i <= 64; i++) {
      const d = (Math.min(length, item.m.depthMm) * i) / 64;
      const shape = outline(item, d, length, 24);
      if (!shape) continue;
      const h = shape.points.map((pt) => pt.x * Math.cos(angle) + pt.y * Math.sin(angle));
      near.push({ x: start + d * longitudinal, y: y - Math.max(...h) * longitudinal });
      far.push({ x: start + d * longitudinal, y: y - Math.min(...h) * longitudinal });
      color = shape.color;
    }
    if (near.length) {
      ctx.beginPath();
      for (const pt of [...near, ...far.reverse()]) ctx.lineTo(pt.x, pt.y);
      paint(color);
    }
  }
  if (m.depthMm > 0) {
    const tip = start + Math.min(length, m.depthMm) * longitudinal;
    stroke(start, y, tip, y, '#ffcf7d', 5);
    stroke(tip, y - 13, tip, y + 13, '#ffcf7d', 4);
  }
  const cursor = start + width * at;
  stroke(cursor, 46, cursor, 347, '#94f2d7', 3);
  ctx.font = 'bold 21px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d9e5f0';
  ctx.fillText('Cross section', x, 32);
  ctx.fillText('Long section · ' + degrees + '°', 676, 32);
  ctx.font = '20px system-ui';
  ctx.fillStyle = '#94f2d7';
  const diam = (i: number) => ((ring[i] ?? 0) + (ring[i + 24] ?? 0)).toFixed(1);
  ctx.fillText(diam(0) + ' × ' + diam(12) + ' mm', x, 379);
  ctx.fillText((at * length).toFixed(1) + ' / ' + length.toFixed(1) + ' mm', 548, 379);
  ctx.fillStyle = '#ffcf7d';
  ctx.fillText((m.contacts.some((c) => c.stopped) ? 'Stopped ' : 'Contact ') + m.depthMm.toFixed(1) + ' mm', 822, 379);
  ctx.restore();
  return m;
}
