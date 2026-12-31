import type { RigPalette } from '@lifesim/bundled';
import { footAngleForShin, headRollAngle, type Rig2DActorFrame, type Rig2DPoint } from './rig2d-skeleton';
import { mixHexColors } from './anime-style-helpers';
import type { ChibiRig } from './chibi-rig';

type Side = 'l' | 'r';
const clamp = (x: number) => Math.min(1, Math.max(0, x)),
  mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Draw in local bone space. A metre is 480 drawing units, so the same art fits the editor and either stage. */
export function chibiIllustrator(
  c: CanvasRenderingContext2D,
  frame: Rig2DActorFrame,
  pal: RigPalette,
  rig: ChibiRig,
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
  const { shape } = rig.look,
    k = shape.compact / 100,
    j = frame.joints,
    unit = frame.pxPerMetre / 480;
  const rad = frame.headYawRad ?? frame.viewYawRad,
    C = Math.cos(rad),
    S = Math.abs(Math.sin(rad)),
    side = Math.abs(C),
    back = C < -0.001;
  const mirror = (Math.sin(rad) < -0.0001 ? -1 : 1) * (frame.flipX ? -1 : 1);
  const ink = '#342039',
    hair = pal.hair,
    dark = mixHexColors(hair, ink, 0.57),
    skin = pal.skin,
    shade = mixHexColors(skin, ink, 0.14),
    shirt = pal.top,
    low = mixHexColors(shirt, ink, 0.25),
    pants = pal.bottom,
    fold = mixHexColors(pants, ink, 0.28),
    sole = '#fff6de',
    iris = pal.eyeColor ?? '#5981b1';
  const coatX = ((1 + k * 0.21) * (1 - 0.13 * S * S) * shape.width) / 100;
  const gown = pal.topStyle === 'dress',
    skirt = gown || pal.bottomStyle?.includes('skirt');
  const longSleeves = /hoodie|sweater|long-sleeve|jacket|blazer|coat|button/.test(pal.topStyle ?? '');
  const shortLegs = skirt || pal.bottomStyle?.includes('short');
  function start(pt: Rig2DPoint, angle = 0) {
    c.save();
    c.translate(pt.x, pt.y);
    c.rotate(angle);
    c.scale(unit, unit);
    c.lineJoin = 'round';
    c.lineCap = 'round';
  }
  function paint(p: Path2D, color: string, border: string | null, width: number) {
    c.fillStyle = color;
    c.fill(p);
    if (border) {
      c.strokeStyle = border;
      c.lineWidth = width;
      c.stroke(p);
    }
    return p;
  }
  const path = (d: string, f: string, b: string | null = null, l = 2.8) => paint(new Path2D(d), f, b, l);
  function line(d: string, b = ink, w = 2.4) {
    c.strokeStyle = b;
    c.lineWidth = w;
    c.stroke(new Path2D(d));
  }
  function oval(x: number, y: number, u: number, v: number, f: string, b: string | null = null, l = 2.6, r = 0) {
    let p = new Path2D();
    p.ellipse(x, y, u, v, r, 0, Math.PI * 2);
    return paint(p, f, b, l);
  }
  function clip(p: Path2D, fn: () => void) {
    c.save();
    c.clip(p);
    fn();
    c.restore();
  }

  function foot(sign: number, ankle: Rig2DPoint, knee: Rig2DPoint) {
    const trunkAngle = Math.atan2(j.neck.x - j.hips.x, j.hips.y - j.neck.y);
    start(ankle, footAngleForShin(knee, ankle, trunkAngle));
    c.scale(mirror, 1);
    c.translate(0, -4 - 12 * k);
    const sx = S * 1.02 + sign * C * 0.19;
    c.scale(((1 + 0.42 * k) * shape.feet) / 100, 1 + 0.34 * k);
    const d = 18 * sx;
    const wx = 25 + 19 * S * S;
    const left = d - wx,
      right = d + wx;
    const shoe = path(
      `M${left} 25 Q${left - 4} 13 ${-19} -7 Q-10 -19 13 -13 Q21 -12 ${21 + 10 * sx} -3 C${right - 3} 3 ${right + 4} 9 ${right} 26 Q${right - 2} 34 ${d} 33 Q${left} 33 ${left} 25Z`,
      pal.shoes,
      ink,
    );
    clip(shoe, () => {
      path(`M${left} 21 Q${d} 22 ${right + 3} 6 L80 51 H-60Z`, mixHexColors(pal.shoes, ink, 0.24));
    });
    path(`M${left} 26 Q${d} 29 ${right} 25 Q${right + 4} 28 ${right} 35 Q${d} 41 ${left} 36 Q${left - 5} 33 ${left} 26Z`, sole, ink, 2.5);
    if (!back) line(`M${14 * sx - 7} 0 l13 -1 M${17 * sx - 6} 6 l10 -1`, '#ffb783', 2.5);
    c.restore();
  }

  function legPart(s: Side, part: 'upper' | 'lower' | 'foot' | 'all') {
    const root = j[`${s}Hip`],
      knee = j[`${s}Knee`],
      ankle = j[`${s}Ankle`];
    if (part !== 'foot') {
      start(root);
      const x = (knee.x - root.x) / unit,
        y = (knee.y - root.y) / unit,
        u = (ankle.x - root.x) / unit,
        v = (ankle.y - root.y) / unit;
      const half = ((28 + 7 * k) * shape.width) / 100;
      const limb = part === 'upper' ? `M0 0 L${x} ${y}` : part === 'lower' ? `M${x} ${y} L${u} ${v}` : `M0 0 L${x} ${y} L${u} ${v}`;
      line(limb, ink, half * 2 + 4.5);
      line(limb, shortLegs ? skin : pants, half * 2);
      if (shortLegs) {
        if (part !== 'lower') {
          const length = Math.hypot(x, y);
          c.save();
          c.rotate(Math.atan2(-x, y));
          path(`M${-half - 1} -6 H${half + 1} V${length * 0.74} Q0 ${length * 0.74 + 4} ${-half - 1} ${length * 0.74}Z`, pants, ink, 2.2);
          c.restore();
        }
      } else if (part !== 'upper') {
        line(`M${x + half * 0.69} ${y} L${u + half * 0.69} ${v}`, fold, half * 0.48);
        c.translate(u, v - 9 - 10 * k);
        c.rotate(Math.atan2(x - u, v - y));
        path(`M${-half - 2} -11 Q0 -7 ${half + 2} -11 L${half + 3} 4 Q0 10 ${-half - 3} 4Z`, fold, ink, 2.3);
      }
      c.restore();
    }
    if (part === 'foot' || part === 'all') foot((s === 'l' ? 1 : -1) * mirror, ankle, knee);
  }
  const leg = (s: Side) => legPart(s, 'all');
  function armPart(s: Side, part: 'upper' | 'lower' | 'hand' | 'all') {
    const sh = j[`${s}Shoulder`],
      el = j[`${s}Elbow`],
      wr = j[`${s}Wrist`];
    const x = (el.x - sh.x) / unit,
      y = (el.y - sh.y) / unit,
      u = (wr.x - sh.x) / unit,
      v = (wr.y - sh.y) / unit;
    const width = 15 + 3 * k;
    start(sh);
    if (part !== 'hand') {
      const bend =
        part === 'upper'
          ? `M0 0 L${x} ${y}`
          : part === 'lower'
            ? `M${x} ${y} L${u} ${v}`
            : `M0 0 Q${x} ${y} ${x * 0.75 + u * 0.25} ${y * 0.75 + v * 0.25} L${u} ${v}`;
      line(bend, ink, 2 * width + 5);
      line(bend, longSleeves ? shirt : skin, 2 * width);
      if (longSleeves && part !== 'upper') {
        c.save();
        c.translate(u, v);
        c.rotate(Math.atan2(x - u, v - y));
        path(`M${-width - 3} -30 H${width + 3} v12 Q0 -12 ${-width - 3} -18Z`, low, ink, 2);
        c.restore();
      } else if (!longSleeves && part !== 'lower') {
        const len = Math.hypot(x, y) * 0.8;
        c.save();
        c.rotate(Math.atan2(-x, y));
        const r = 23 + 4 * k;
        const sleeve = path(`M${-r} 4 C${-r} -24 ${r} -24 ${r} 4 L${r + 1} ${len} Q0 ${len + 7} ${-r - 1} ${len}Z`, shirt, ink, 2.6);
        clip(sleeve, () => {
          path(`M-32 ${len - 4} Q14 ${len - 5} 25 ${len - 27} V${len + 18} H-32Z`, low);
          line(`M${-r} ${len - 6} Q0 ${len} ${r} ${len - 6}`, low, 2);
        });
        c.restore();
      }
    }
    if (part === 'hand' || part === 'all') {
      const hand = oval(u, v + 3, 16 + 5 * k, 19 + 5 * k, skin, ink, 2.5);
      clip(hand, () => path(`M${u - 25} ${v + 15} Q${u + 6} ${v + 17} ${u + 22} ${v - 7} v40 h-52Z`, shade));
      if (!back) oval(u - ((s === 'l' ? 1 : -1) * C - S * mirror) * 6, v + 4, 6.9 + k, 9.5 + k, skin, mixHexColors(skin, ink, 0.53), 1.9);
    }
    c.restore();
  }
  const arm = (s: Side) => armPart(s, 'all');
  function body() {
    start(j.hips, Math.atan2(j.neck.x - j.hips.x, j.hips.y - j.neck.y));
    c.scale(mirror, 1);
    const w = coatX;
    const hip = 0,
      hem = -(31 - 11 * k),
      collar = -Math.max(75, Math.hypot(j.hips.x - j.neck.x, j.hips.y - j.neck.y) / unit);
    c.save();
    c.scale(w, 1);
    c.translate(0, hem);
    const reach = hip - hem;
    const pr = path(`M-54 -5 Q-68 ${reach + 10} -52 ${reach + 18} Q0 ${reach + 53} 52 ${reach + 18} Q68 ${reach + 10} 54 -5Z`, pants);
    line(`M-54 -5 Q-62 ${reach * 0.45} -60 ${reach * 0.87} M54 -5 Q62 ${reach * 0.45} 60 ${reach * 0.87}`, ink, 2.4);
    clip(pr, () => path(`M-69 6 Q15 34 54 -2 L79 -14 V18 Q56 45 -72 26Z`, fold));
    c.restore();
    c.save();
    c.translate(0, collar);
    c.scale(w, (hem - collar) / 128);
    const a = 48 + k * 21,
      b = 57 + k * 9;
    const p = path(
      `M-26 -18 Q-62 9 -60 39 C-59 66 ${-a} 75 ${-a} 91 Q${-a} 105 ${-b} 121 Q${-b - 3} 130 ${-b + 4} 130 Q0 134 ${b - 4} 130 Q${b + 3} 130 ${b} 121 Q${a} 105 ${a} 91 C${a} 74 62 68 60 39 Q60 7 26 -18Z`,
      shirt,
      ink,
      2.6,
    );
    clip(p, () => {
      path('M-80 -6 Q-27 25 35 9 Q49 67 11 80 Q58 111 52 119 L85 137 V-23 H-80Z', mixHexColors(shirt, ink, 0.13));
      path('M-85 119 Q-19 125 80 118 V150 H-85Z', low);
      line('M-75 118 Q0 124 74 118', low, 1.8);
      if (!back) {
        c.save();
        c.translate(S * 56, 0);
        c.scale(Math.max(0.1, side), 1);
        if (pal.topStyle?.includes('hoodie')) {
          path('M-42 0 Q-12 9 0 17 Q18 3 42 0 Q40 22 0 30 Q-35 23 -42 0Z', low, ink, 2);
          path('M-36 103 L-23 80 H23 L36 103 V111 H-36Z', low);
          line('M-36 103 L-23 80 H23 L36 103', pal.topAccent, 2);
          line('M-14 23 l-2 30 M13 24 l2 22', sole, 3);
        } else line('M-27 -4 Q-2 32 26 -4', low, 6);
        line('M-23 -3 Q-2 24 22 -3', pal.topAccent, 3.8);
        c.restore();
      }
    });
    c.restore();

    if (skirt) {
      c.scale(w, 1);
      path(`M-53 ${hem} H53 L84 69 Q0 84 -84 69Z`, gown ? shirt : pants, ink);
    }
    c.restore();
  }
  function atHead() {
    start(j.head, headRollAngle(frame, 0.32, 0.35));
    const ratio = frame.headRadiusPx / (125 * unit);
    c.scale(mirror * ratio, ratio);
  }
  function backHair() {
    if (!['long', 'wavy', 'braids', 'curly'].includes(pal.hairStyle ?? '')) return;
    atHead();
    path('M-121 -9 C-159 60 -98 146 -137 202 Q0 231 134 202 Q91 131 124 4Z', dark, ink);
    c.restore();
  }
  function head() {
    atHead();
    const cropped = pal.hairStyle === 'short' || pal.hairStyle === 'buzz';
    const bob = cropped
      ? 'M-144 -1 C-144 -70 -86 -124 -5 -124 Q42 -128 83 -99 L103 -104 L98 -90 Q144 -56 143 6 Q143 44 121 68 L118 49 L105 83 Q44 123 -61 105 Q-108 90 -117 61 L-119 77 Q-148 49 -144 -1Z'
      : 'M-151 8 C-151 -75 -95 -124 -5 -124 C78 -127 143 -79 149 4 Q155 72 100 109 L82 116 L77 106 L58 119 L44 109 Q3 122 -50 111 L-68 120 L-81 109 L-95 116 Q-154 80 -151 8Z';

    onLayer('Hair_Back', () => {
      path(bob, hair, ink, 3.2);
    });

    if (!back) {
      const head = path(
        `M-117 5 C-117 -83 101 -111 ${123 + 13 * S} -5 C${133 + 12 * S} 48 ${101 + 19 * S} 101 ${27 + 5 * S} 124 Q-29 134 -78 91 Q-117 58 -117 5Z`,
        skin,
        '#613641',
        2.65,
      );
      clip(head, () => {
        path('M-145 0 Q-96 97 -9 109 Q72 105 137 49 L138 162 H-158Z', shade);
        path('M-149 -18 Q-48 85 118 -9 V-100 H-149Z', mixHexColors(skin, '#fff8d8', 0.16));
        function eye(x: number, s: number, ratio: number) {
          if (ratio < 0.06) return;
          onLayer(s * mirror > 0 ? 'Eyes_R' : 'Eyes_L', () => {
            c.save();
            c.translate(x, 34);
            c.scale((ratio * shape.eyes) / 100, shape.eyes / 100);
            c.rotate(-s * 0.05);
            if ((s > 0 ? frame.face.blinkR : frame.face.blinkL) > 0.65) {
              line('M-19 0 Q0 11 19 0', dark, 4);
              c.restore();
              return;
            }
            line('M-14 -40 Q1 -48 14 -42', dark, 4.8);
            const p = oval(0, 3, 24, 33, '#fffdf9', '#926465', 1.9);
            clip(p, () => {
              oval(S * 6, 3, 20, 31, mixHexColors(iris, ink, 0.52));
              oval(S * 6, 13, 18, 21, iris);
              oval(S * 6, 23, 16, 11, mixHexColors(iris, '#ffffff', 0.52));
              oval(S * 6, -2, 10.5, 18, dark);
              oval(-6, -8, 6.2, 9, '#fffefa');
              oval(8, 14, 3.6, 5, '#fffefa');
            });
            path('M-26 2 Q-22 -30 -2 -32 Q17 -34 25 -8 L29 -14 Q25 -4 25 3 C20 -27 -16 -38 -26 2Z', dark, dark, 1.8);
            c.restore();
          });
        }
        const nearX = -54 * side + 113 * S,
          farX = 54 * side + 104 * S;
        for (let [x, s] of [
          [nearX, -1],
          [farX, 1],
        ]) {
          if (s === 1 && S > 0.75) continue;
          oval(x + 10 * s, 67, 20, 6, '#ff9e8559');
          for (let i = -1; i <= 1; i++) line(`M${x + 10 * s + i * 6} 64 l-2 5`, '#e8997b', 1.8);
        }
        eye(nearX, -1, 1 - 0.59 * S ** 5);
        eye(farX, 1, clamp((0.89 - S) * 2.35) * Math.max(0.22, side));
        c.save();
        c.translate(S * 128, 75);
        c.scale(1 - 0.69 * S * S, 1);
        if (S < 0.94) oval(0, -14, 3, 2, '#e79a77');
        onLayer('Mouth', () => {
          if (frame.face.frown > frame.face.smile + 0.1) line('M-11 4 Q0 -5 11 4', ink, 2.5);
          else path('M-12 0 Q0 2 12 0 Q1 20 -12 0Z', '#d75858', '#bd5357', 2);
        });
        c.restore();
      });
    }
    // A short bob with the part rotating across the brow.

    onLayer('Hair_Front', () => {
      const shell = new Path2D(bob);
      clip(shell, () => {
        if (back) {
          path(bob, hair);
          for (const i of [-1, 1]) line(`M${52 * i} -105 Q${145 * i} -18 ${77 * i} 112`, dark, 2.1);
        } else {
          const part = 115 * S + (pal.hairStyle === 'side-part' ? 32 * side : 0),
            cut = -115 + 181 * S ** 1.62;
          const fringe = path(
            cropped
              ? `M-155 -4 Q-107 -165 4 -145 Q169 -154 160 25 L155 122 L${117 + 26 * S} 104 Q${121 + 24 * S} 49 ${109 + 28 * S} 19 Q${part + 28} -9 ${part + 19} -44 L${part + 10} -27 L${part - 6} -51 Q${part - 39} -7 ${cut + 7} 23 L${cut + 22} 6 Q${cut + 13} 34 ${cut + 5} 52 L${cut - 6} 30 Q${cut - 22} 68 ${cut - 35} 81 L${cut - 36} 69 L${cut - 73} 124 L-161 124Z`
              : `M-163 17 Q-111 -190 13 -164 Q168 -172 165 2 L155 128 L${102 + 40 * S} 125 Q${132 + 21 * S} 69 ${121 + 28 * S} 26 Q${part + 28} -25 ${part + 14} -43 Q${part + 9} -39 ${part - 1} -51 Q${mix(-55, 116, S)} -4 ${cut} 28 Q${cut + 5} 65 ${cut + 13} 117 L${cut - 7} 106 L${cut - 26} 119 L-160 144Z`,
            hair,
            ink,
            2.7,
          );
          clip(fringe, () => {
            path(`M${cut} 1 Q${cut - 13} 61 ${cut - 47} 110 L${cut + 25} 124Z`, dark);
            line(`M${part - 15} -119 Q${cut - 38} -62 ${cut - 11} 112`, dark, 2.1);
            line(`M${part + 19} -116 Q${part + 62} -90 143 11`, dark, 2.1);
          });
        }
        if (!back) {
          const part = 115 * S;
          line(`M${part - 12} -114 Q${part - 28} -69 ${part - 88} -28`, dark, 2.2);
          line(`M${part + 2} -110 Q${part + 5} -75 ${part + 40} -44`, dark, 2.4);
        }
        path(
          'M-116 -56 Q-78 -99 -24 -93 L-33 -87 Q-8 -90 12 -86 L-7 -79 L-2 -85 Q-67 -82 -104 -49 L-96 -63Z M38 -88 L78 -76 L67 -75 L84 -62 L52 -77 L60 -77Z',
          mixHexColors(hair, '#ffe0e9', 0.3),
        );
      });
      if (!cropped) line('M-95 116 Q-154 80 -151 8 C-151 -75 -95 -124 -5 -124 C78 -127 143 -79 149 4 Q155 72 100 109', ink, 3);

      if (pal.hairStyle === 'bun') oval(-84, -93, 48, 41, hair, ink);
    });
    if (!back && pal.glassesStyle && pal.glassesStyle !== 'none' && S < 0.65) {
      onLayer('Accessories', () => {
        for (const x of [-54 * side + 113 * S, 54 * side + 104 * S]) oval(x, 38, 29, 32, '#ffffff17', ink, 3);
        line(`M${-54 * side + 113 * S + 28} 32 Q${109 * S} 24 ${54 * side + 104 * S - 28} 32`, ink, 3);
      });
    }
    c.restore();
  }
  return { head, backHair, leg, arm, legPart, armPart, body };
}
