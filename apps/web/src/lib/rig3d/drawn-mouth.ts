import * as THREE from 'three';

/**
 * The open mouth as anime draws it, over the anatomical 3D mouth (oral-anatomy.ts).
 *
 * A painted face (an anime style) keeps the real teeth, tongue, gums and throat, with the same geometry and the same
 * motion. Only how they are drawn changes: flat unlit colours (no texture, sheen or lining detail), the interior and
 * gums in one dark tone with a darker throat, a flat tongue, and the teeth as one white band per arch. The band is a
 * ribbon along the arch just behind the tooth fronts, so the gaps between teeth read white too. A gold crown colours
 * its stretch of the band, a missing tooth leaves a gap, and braces are drawn flat in front of it. Mouth inspection
 * turns all of this off and shows the anatomy.
 */
/**
 * How the teeth are drawn (the owner picks from phase4-face/mouth/mouth-options.png):
 * - `band`: one upper band; the lower teeth are not drawn.
 * - `band-lower`: the upper band, and a lower band that rises into view as the mouth opens wide.
 * - `flat`: the real teeth in flat white, gaps between them kept; no bands.
 */
export type DrawnTeeth = 'band' | 'band-lower' | 'flat';

/** The chosen look: an upper tooth band, and a lower band that rises into view only as the mouth opens wide. */
export const DRAWN_TEETH_DEFAULT: DrawnTeeth = 'band-lower';

export const DRAWN_MOUTH_COLORS = {
  interior: '#6a2331',
  throat: '#3e0f19',
  tongue: '#d06c79',
  teeth: '#fbf8f2',
  gold: '#e2b54c',
} as const;

/** Mouth opening (the oral rig's aperture) over which the lower band rises to its full height. */
export const LOWER_BAND_OPEN: readonly [number, number] = [0.45, 0.85];

function flat(hex: string, vertexColors = false): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), vertexColors, side: THREE.DoubleSide, toneMapped: false });
  m.userData.drawnMouth = true;
  return m;
}

/** The head's skinned mouth lining in the interior tone (a painted face draws it flat like the rest of the mouth). */
export function createDrawnMouthLiningMaterial(guardCheeks = false): THREE.MeshBasicMaterial {
  const lining = flat(DRAWN_MOUTH_COLORS.interior);
  if (guardCheeks) {
    // On nearly edge-on triangles a partially covered pixel can extrapolate the lining through
    // the cheek. Reject only extreme depth slopes. Reciprocal gl_FragCoord.w gives view depth in metres
    // for a perspective camera and stays constant in orthographic views.
    lining.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (fwidth(1.0 / gl_FragCoord.w) > 0.025) discard;',
      );
    };
  }
  return lining;
}

/** One stretch of the arch a tooth occupies, in the arch's s coordinate (-0.87 .. 0.87). */
export interface ToothBandSlot {
  s0: number;
  s1: number;
  gold: boolean;
}

/**
 * The tooth band of one arch: a ribbon along the arch from just inside the gum (`rootY`) to the biting edge
 * (`edgeY`), coloured per slot (white, or gold for a gold crown). Missing teeth have no slot and leave a gap.
 */
export function buildToothBandGeometry(
  slots: readonly ToothBandSlot[],
  sample: (s: number) => { x: number; z: number },
  rootY: number,
  edgeY: number,
  segments = 4,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const white = new THREE.Color(DRAWN_MOUTH_COLORS.teeth);
  const gold = new THREE.Color(DRAWN_MOUTH_COLORS.gold);
  for (const slot of slots) {
    const c = slot.gold ? gold : white;
    const base = pos.length / 3;
    for (let i = 0; i <= segments; i++) {
      const p = sample(THREE.MathUtils.lerp(slot.s0, slot.s1, i / segments));
      pos.push(p.x, rootY, p.z, p.x, edgeY, p.z);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let i = 0; i < segments; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export interface DrawnMouthParts {
  /** Everything of the oral rig that is drawn (the anatomy plus the two bands). */
  group: THREE.Object3D;
  upperBand: THREE.Mesh;
  lowerBand: THREE.Mesh;
  /** The lower arch's gum line in its own coordinates: the lower band grows up from it. */
  lowerGumY: number;
  variant?: DrawnTeeth;
}

export interface DrawnMouth {
  readonly variant: DrawnTeeth;
  /** Align the drawing with the painted seam, without moving anatomy or contact points. */
  alignToLips(head: THREE.Object3D, offset: THREE.Vector3, shadeTeeth?: boolean): void;
  readonly materials: THREE.Material[];
  /** Draw the mouth (`on`) or show the anatomy, for the mouth opening (0..1; the last one when left out). */
  update(on: boolean, aperture?: number): void;
}

const INTERIOR = new Set(['palate_and_fauces', 'uvula', 'buccal_chamber', 'gums_upper', 'gums_lower']);

/** Swaps the oral rig's materials between the anatomical ones and their drawn counterparts. */
export function createDrawnMouth(parts: DrawnMouthParts): DrawnMouth {
  const variant = parts.variant ?? DRAWN_TEETH_DEFAULT;
  const C = DRAWN_MOUTH_COLORS;
  const mats = {
    interior: flat(C.interior),
    throat: flat(C.throat),
    tongue: flat(C.tongue),
    teeth: flat(C.teeth),
    gold: flat(C.gold),
    band: flat('#ffffff', true),
  };
  parts.upperBand.material = mats.band;
  parts.lowerBand.material = mats.band;
  const lowerTeeth = variant === 'flat';
  // Braces keep their own colour (metal grey, near-white ceramic), a little darker so they read on the white band.
  const braces = new Map<THREE.Material, THREE.MeshBasicMaterial>();
  const flatBrace = (real: THREE.Material) => {
    let m = braces.get(real);
    if (!m) {
      m = flat('#' + ((real as THREE.MeshStandardMaterial).color ?? new THREE.Color('#b8c2cc')).clone().multiplyScalar(0.78).getHexString());
      braces.set(real, m);
    }
    return m;
  };
  const swaps: Array<{ mesh: THREE.Mesh; real: THREE.Material | THREE.Material[]; drawn: THREE.Material }> = [];
  // The lower teeth (and what sits on them) that the band variants draw only as the lower band.
  const lower: THREE.Object3D[] = [];
  parts.group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh === parts.upperBand || mesh === parts.lowerBand) return;
    if (!lowerTeeth && (o.name === 'teeth_lower' || o.name === 'gold_teeth_lower' || o.name === 'braces_lower')) lower.push(o);
    if (!mesh.isMesh) return;
    const real = mesh.material as THREE.Material;
    let drawn: THREE.Material | undefined;
    if (INTERIOR.has(o.name)) drawn = mats.interior;
    else if (o.name === 'pharynx_throat') drawn = mats.throat;
    else if (o.name === 'tongue') drawn = mats.tongue;
    else if (o.name.startsWith('teeth_')) drawn = mats.teeth;
    else if (o.name.startsWith('gold_teeth_')) drawn = mats.gold;
    else if (o.parent?.name.startsWith('braces_') && !real.transparent) drawn = flatBrace(real);
    if (drawn) swaps.push({ mesh, real, drawn });
  });
  let on = false;
  let lastAperture = 0;
  const lowerBandScale = (aperture: number) =>
    variant === 'band-lower' ? THREE.MathUtils.smoothstep(aperture, LOWER_BAND_OPEN[0], LOWER_BAND_OPEN[1]) : 0;
  return {
    variant,
    materials: [...Object.values(mats), ...braces.values()],
    alignToLips(head, offset, shadeTeeth = false) {
      // Three rebuilds modelViewMatrix immediately before each material callback. Shift just that draw,
      // including the separate ink ID pass. Never write the mesh's transform or its world matrix.
      const basis = new THREE.Matrix3();
      const delta = new THREE.Vector3();
      const shift = (camera: THREE.Camera, object: THREE.Object3D) => {
        if (!on) return;
        delta.copy(offset).applyMatrix3(basis.setFromMatrix4(head.matrixWorld)).applyMatrix3(basis.setFromMatrix4(camera.matrixWorldInverse));
        const matrix = object.modelViewMatrix.elements;
        matrix[12] += delta.x;
        matrix[13] += delta.y;
        matrix[14] += delta.z;
      };
      const shade = new THREE.Color(C.interior);
      for (const material of this.materials) {
        const enamel = material === mats.band || material === mats.teeth || material === mats.gold;
        const original = enamel ? (material as THREE.MeshBasicMaterial).color.clone() : null;
        material.onBeforeRender = (_r, _s, camera, _g, object) => {
          shift(camera, object);
          if (original) {
            // The first sliver of the aperture is in the shadow of the lip.
            const light =
              shadeTeeth && (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? THREE.MathUtils.smoothstep(lastAperture, 0.1, 0.23) : 1;
            (material as THREE.MeshBasicMaterial).color.copy(shade).lerp(original, light);
          }
        };
      }
      for (const mesh of [parts.upperBand, parts.lowerBand, ...swaps.map((s) => s.mesh)]) mesh.userData.inkMouthShift = shift;
    },
    update(next, aperture = lastAperture) {
      lastAperture = aperture;
      if (next !== on) {
        on = next;
        for (const s of swaps) s.mesh.material = on ? s.drawn : s.real;
      }
      parts.upperBand.visible = on && variant !== 'flat';
      const k = on ? lowerBandScale(aperture) : 0;
      parts.lowerBand.visible = k > 0.02;
      parts.lowerBand.scale.y = Math.max(k, 1e-3);
      parts.lowerBand.position.y = parts.lowerGumY * (1 - parts.lowerBand.scale.y);
      // Lower braces ride on the lower band once it is up.
      for (const o of lower) o.visible = !on || (o.name === 'braces_lower' && k > 0.5);
    },
  };
}
