import type * as THREE from 'three';
import type { WallFinish } from './prop-parts';

// What walls, roofs and paving are made of, worked out on the graphics card from where a spot is in the world: courses of
// brick, blocks of stone, boards, tiles. It takes no triangles and no pictures to load, and thins out before the
// courses get too small to see, so that a street far off doesn't shimmer.

const ORDER: readonly WallFinish[] = [
  'brick',
  'ashlar',
  'rubble',
  'plaster',
  'boards',
  'tiles',
  'slate',
  'thatch',
  'setts',
  'flags',
  'asphalt',
  'seamed',
  'earth',
  'grain',
  'weave',
  'leather',
  'metal',
  'iron',
  'glaze',
  'marble',
];
const GRAIN = ORDER.indexOf('grain') + 1;
/** From here on they are what furniture is made of. */
export const FURNITURE_FINISH = GRAIN;
/** The same wood, running up, and running away. */
const GRAIN_UP = ORDER.length + 1;
const GRAIN_DEEP = ORDER.length + 2;

/** What the shader knows a finish by; 0 is plain colour. `of`: what it is on, as wood runs along the longest side of a board. */
export const finishNumber = (f: WallFinish | undefined, of?: { w: number; h: number; d: number }): number => {
  if (!f) return 0;
  if (f === 'grain' && of) return of.h > of.w && of.h > of.d ? GRAIN_UP : of.d > of.w ? GRAIN_DEEP : GRAIN;
  return ORDER.indexOf(f) + 1;
};

/** The other way round: what a number in a mesh stands for, and which way the wood of it runs. */
export const finishFrom = (n: number): { finish: WallFinish | null; runs: 'along' | 'up' | 'deep' } => {
  const k = Math.round(n);
  if (k === GRAIN_UP || k === GRAIN_DEEP) return { finish: 'grain', runs: k === GRAIN_UP ? 'up' : 'deep' };
  return { finish: ORDER[k - 1] ?? null, runs: 'along' };
};

const HEAD = /* glsl */ `
varying float vFinish;
float fnHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float fnNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fnHash(i), fnHash(i + vec2(1.0, 0.0)), f.x), mix(fnHash(i + vec2(0.0, 1.0)), fnHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Pieces laid in courses. x: how much of a joint is here. y: this piece's own tone, -0.5 to 0.5.
vec2 fnLaid(vec2 at, vec2 dot1, vec2 size, float joint, float shift, float uneven) {
  float row = floor(at.y / size.y);
  float along = at.x / size.x + shift * row + uneven * (fnHash(vec2(row, 7.0)) - 0.5);
  vec2 id = vec2(floor(along), row);
  vec2 f = vec2(fract(along), fract(at.y / size.y));
  vec2 off = min(f, 1.0 - f) * size;
  vec2 seen = clamp(size / (dot1 * 3.0) - 0.7, 0.0, 1.0);
  vec2 line = (1.0 - smoothstep(vec2(joint * 0.5), vec2(joint * 0.5) + dot1, off)) * seen;
  return vec2(max(line.x, line.y), (fnHash(id) - 0.5) * min(seen.x, seen.y));
}
`;

const COLOUR = /* glsl */ `
  // All of it in here: most of a picture is plain colour, and needn't wait for it. One triangle is of one finish, so its
  // neighbouring spots, which fwidth looks at, are too.
  if (vFinish > 0.5) {
    int fn = int(vFinish + 0.5);
    // Where this is in the world and which way it faces, from what the light needs anyway: whatever else the corners hand
    // on, every triangle of the street pays for.
    vec3 fnSpot = (-vViewPosition - viewMatrix[3].xyz) * mat3(viewMatrix);
    vec3 fnFace = normalize(vNormal) * mat3(viewMatrix);
    // Along the wall and up it; on a slope, down the slope; on the ground, from above.
    float fnSteep = sqrt(max(0.0, 1.0 - fnFace.y * fnFace.y));
    vec2 fnAt = fnSteep > 0.2
      ? vec2((fnSpot.x * fnFace.z - fnSpot.z * fnFace.x) / fnSteep, fnSpot.y / fnSteep)
      : fnSpot.xz;
    vec2 fnDot = fwidth(fnAt);
    vec3 c = diffuseColor.rgb;
    float patchy = fnNoise(fnAt * 0.7) - 0.5;
    if (fn == 1) {
      vec2 l = fnLaid(fnAt, fnDot, vec2(0.24, 0.08), 0.012, 0.5, 0.0);
      c *= 1.0 + l.y * 0.26 + patchy * 0.12;
      c = mix(c, c * 0.72 + vec3(0.055), l.x * 0.62);
    } else if (fn == 2) {
      vec2 l = fnLaid(fnAt, fnDot, vec2(0.74, 0.36), 0.016, 0.5, 0.0);
      c *= 1.0 + l.y * 0.1 + patchy * 0.07;
      c *= 1.0 - l.x * 0.26;
    } else if (fn == 3) {
      vec2 bend = vec2(fnNoise(fnAt * 3.1), fnNoise(fnAt * 3.1 + 9.0)) * 0.12;
      vec2 l = fnLaid(fnAt + bend, fnDot, vec2(0.42, 0.24), 0.03, 0.37, 0.8);
      c *= 1.0 + l.y * 0.24 + patchy * 0.1;
      c *= 1.0 - l.x * 0.3;
    } else if (fn == 4) {
      c *= 1.0 + patchy * 0.09 + (fnNoise(fnAt * vec2(2.4, 0.5) + 5.0) - 0.5) * 0.05;
    } else if (fn == 5) {
      vec2 l = fnLaid(fnAt, fnDot, vec2(3.2, 0.19), 0.014, 0.37, 0.4);
      c *= 1.0 + l.y * 0.12 + (fnNoise(fnAt * vec2(1.2, 26.0)) - 0.5) * 0.07;
      c *= 1.0 - l.x * 0.34;
    } else if (fn == 6 || fn == 7) {
      vec2 size = fn == 6 ? vec2(0.26, 0.3) : vec2(0.34, 0.26);
      vec2 l = fnLaid(fnAt, fnDot, size, 0.014, fn == 6 ? 0.0 : 0.5, 0.0);
      // Each course lies over the next one down and throws a little shade on it.
      float lap = fract(fnAt.y / size.y) * clamp(size.y / (fnDot.y * 3.0) - 0.7, 0.0, 1.0);
      c *= 1.0 + l.y * 0.2 + patchy * 0.12 - smoothstep(0.72, 1.0, lap) * 0.2;
      c *= 1.0 - l.x * 0.2;
    } else if (fn == 8) {
      c *= 1.0 + (fnNoise(fnAt * vec2(14.0, 1.6)) - 0.5) * 0.24 + patchy * 0.14;
    } else if (fn == 9) {
      vec2 l = fnLaid(fnAt, fnDot, vec2(0.24, 0.16), 0.024, 0.5, 0.35);
      c *= 1.0 + l.y * 0.24 + patchy * 0.16;
      c *= 1.0 - l.x * 0.3;
    } else if (fn == 10) {
      vec2 l = fnLaid(fnAt, fnDot, vec2(0.9, 0.6), 0.016, 0.5, 0.0);
      c *= 1.0 + l.y * 0.09 + patchy * 0.07;
      c *= 1.0 - l.x * 0.17;
    } else if (fn == 11) {
      float worn = fnNoise(fnAt * 0.35 + 3.0);
      c *= 1.0 + (worn - 0.5) * 0.14 + (fnNoise(fnAt * 9.0) - 0.5) * 0.05;
    } else if (fn == 12) {
      vec2 l = fnLaid(fnAt, fnDot, vec2(0.5, 40.0), 0.03, 0.0, 0.0);
      c *= 1.0 + patchy * 0.16;
      c *= 1.0 - l.x * 0.24;
    } else if (fn == 13) {
      c *= 1.0 + patchy * 0.16 + (fnNoise(fnAt * 3.0) - 0.5) * 0.1;
    } else if (fn == ${GRAIN} || fn >= ${GRAIN_UP}) {
      // Long streaks along the board, bent a little as growth rings are, over a slow change of tone.
      vec2 g = fn == ${GRAIN_UP} || (fn == ${GRAIN_DEEP} && fnSteep < 0.2) ? fnAt.yx : fnAt;
      float fine = clamp(0.02 / (max(fnDot.x, fnDot.y) * 2.0) - 0.3, 0.0, 1.0);
      float bend = fnNoise(g * vec2(1.3, 5.0)) * 0.05;
      float ring = fnNoise(vec2(g.x * 1.1, (g.y + bend) * 46.0));
      float pore = fnNoise(vec2(g.x * 5.0, g.y * 170.0));
      c *= 1.0 + patchy * 0.1 + (ring - 0.5) * 0.26 * fine + (pore - 0.5) * 0.12 * fine;
    } else if (fn == ${ORDER.indexOf('weave') + 1}) {
      float seen = clamp(0.012 / (max(fnDot.x, fnDot.y) * 2.5) - 0.4, 0.0, 1.0);
      vec2 t = fnAt / 0.012;
      float over = mod(floor(t.x) + floor(t.y), 2.0);
      vec2 f = abs(fract(t) - 0.5);
      c *= 1.0 + patchy * 0.08 + ((over - 0.5) * 0.09 - max(f.x, f.y) * 0.14 + 0.05) * seen;
    } else if (fn == ${ORDER.indexOf('leather') + 1}) {
      float seen = clamp(0.02 / (max(fnDot.x, fnDot.y) * 2.5) - 0.3, 0.0, 1.0);
      float crease = smoothstep(0.42, 0.5, fnNoise(fnAt * 42.0)) - smoothstep(0.5, 0.58, fnNoise(fnAt * 42.0));
      c *= 1.0 + patchy * 0.18 - crease * 0.16 * seen;
    } else if (fn == ${ORDER.indexOf('metal') + 1}) {
      c *= 1.0 + (fnNoise(fnAt * vec2(3.0, 190.0)) - 0.5) * 0.07;
    } else if (fn == ${ORDER.indexOf('iron') + 1}) {
      c *= 1.0 + (fnNoise(fnAt * 34.0) - 0.5) * 0.22 + patchy * 0.1;
    } else if (fn == ${ORDER.indexOf('marble') + 1}) {
      float vein = abs(fnNoise(fnAt * 3.2 + vec2(fnNoise(fnAt * 7.0)) * 1.4) - 0.5);
      c *= 1.0 + patchy * 0.08 - (1.0 - smoothstep(0.0, 0.05, vein)) * 0.16 + (fnNoise(fnAt * 60.0) - 0.5) * 0.04;
    }
    // Rain splashes the foot of a wall, and what runs down it leaves streaks.
    if (fn <= 5 && fnSteep > 0.9) {
      float foot = 1.0 - smoothstep(0.25, 0.75 + patchy * 0.7, fnSpot.y);
      float run = smoothstep(0.62, 0.9, fnNoise(vec2(fnAt.x * 2.2, fnAt.y * 0.22)));
      c *= 1.0 - foot * 0.13 - run * 0.05;
    }
    diffuseColor.rgb = c;
  }`;

// How smooth it is and how much of a metal. Full metal would be black here, with nothing round it to mirror.
const SHEEN = /* glsl */ `
  if (vFinish > ${FURNITURE_FINISH - 0.5}) {
    int fs = int(vFinish + 0.5);
    if (fs == ${ORDER.indexOf('metal') + 1}) { roughnessFactor = 0.3; metalnessFactor = 0.45; }
    else if (fs == ${ORDER.indexOf('iron') + 1}) { roughnessFactor = 0.58; metalnessFactor = 0.3; }
    else if (fs == ${ORDER.indexOf('glaze') + 1}) { roughnessFactor = 0.24; }
    else if (fs == ${ORDER.indexOf('marble') + 1}) { roughnessFactor = 0.34; }
    else if (fs == ${ORDER.indexOf('leather') + 1}) { roughnessFactor = 0.5; }
    else if (fs == ${ORDER.indexOf('weave') + 1}) { roughnessFactor = 1.0; }
    else { roughnessFactor = 0.62; }
  }`;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

export function finishShader(shader: Shader): void {
  shader.vertexShader = `attribute float aFinish;\nvarying float vFinish;\n${shader.vertexShader}`.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nvFinish = aFinish;',
  );
  shader.fragmentShader = `${HEAD}\n${shader.fragmentShader}`
    .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
    // Only where light is worked out from how smooth a thing is: a drawing in flat tones has no such line to replace.
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${SHEEN}`);
}

// The ground fills most of the picture, and only four of them lie on it. It has a shader of its own that knows no others:
// a slow graphics card works through everything a shader could do, for every spot.
const GROUND = /* glsl */ `
  if (vGround.z > 0.5) {
    vec2 at = vGround.xy;
    int fn = int(vGround.z + 0.5);
    float patchy = fnNoise(at * 0.5) - 0.5;
    bool flags = fn == ${finishNumber('flags')};
    bool setts = fn == ${finishNumber('setts')};
    if (flags || setts) {
      vec2 l = fnLaid(at, fwidth(at), flags ? vec2(0.9, 0.6) : vec2(0.24, 0.16), flags ? 0.016 : 0.024, 0.5, flags ? 0.0 : 0.35);
      diffuseColor.rgb *= (1.0 + l.y * (flags ? 0.09 : 0.24) + patchy * (flags ? 0.07 : 0.16)) * (1.0 - l.x * (flags ? 0.17 : 0.3));
    } else {
      bool road = fn == ${finishNumber('asphalt')};
      float fine = fnNoise(at * (road ? 9.0 : 3.0)) - 0.5;
      diffuseColor.rgb *= 1.0 + patchy * (road ? 0.14 : 0.16) + fine * (road ? 0.05 : 0.1);
    }
  }`;

export function groundShader(shader: Shader): void {
  shader.vertexShader = `attribute float aFinish;\nvarying vec3 vGround;\n${shader.vertexShader}`.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nvGround = vec3((modelMatrix * vec4(transformed, 1.0)).xz, aFinish);',
  );
  shader.fragmentShader = `${HEAD.replace(/^varying.*$/gm, '')}\nvarying vec3 vGround;\n${shader.fragmentShader}`.replace(
    '#include <color_fragment>',
    `#include <color_fragment>\n${GROUND}`,
  );
}
