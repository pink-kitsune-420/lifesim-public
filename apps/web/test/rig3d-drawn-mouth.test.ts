import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { resolveArtStyle, rigPaletteFromVisualSpec } from '@lifesim/bundled';
import { buildProceduralAnimeRig } from '../src/lib/rig3d';
import { buildToothBandGeometry, DRAWN_MOUTH_COLORS, LOWER_BAND_OPEN } from '../src/lib/rig3d/drawn-mouth';

// The anime styles draw the open mouth flat over the anatomical one: flat colours, one tooth band per arch, a flat
// tongue. The geometry, the tooth chart and mouth inspection stay anatomical; editorial realism is untouched.

type Style = Parameters<typeof resolveArtStyle>[0];

/** A document whose 2D contexts accept any call: the painted face (and so the drawn mouth) needs a canvas. */
function stubDocument() {
  const any: object = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'measureText' ? () => ({ width: 1 }) : any),
    apply: () => any,
    set: () => true,
  });
  const canvas = { width: 0, height: 0, style: {}, getContext: () => any, addEventListener() {}, removeEventListener() {} };
  vi.stubGlobal('document', { createElement: () => canvas });
}

function build(style: Style, traits: Record<string, string> = {}) {
  const pal = rigPaletteFromVisualSpec({ topStyle: 'tee', bottomStyle: 'jeans', hairBack: 'low-ponytail', ...traits } as never, {
    actorId: 'mouth-test',
    age: 30,
    dressState: 'clothed',
  });
  return buildProceduralAnimeRig(pal, resolveArtStyle(style).render);
}

function open(rig: ReturnType<typeof build>, v: number) {
  rig.setOralState!({ jawOpen: v, lipOpen: v });
  for (let i = 0; i < 40; i++) rig.update(1 / 30, i / 30);
}

const oral = (rig: ReturnType<typeof build>) => rig.root.getObjectByName('oral_anatomy')!;
const mesh = (rig: ReturnType<typeof build>, name: string) => oral(rig).getObjectByName(name) as THREE.Mesh;
const isFlat = (m: THREE.Mesh) => (m.material as THREE.Material).type === 'MeshBasicMaterial';
const shown = (o: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

afterEach(() => vi.unstubAllGlobals());

describe('drawn anime mouth', () => {
  it('a painted face draws the open mouth flat: interior, tongue and teeth band, lower teeth only as the lower band', () => {
    stubDocument();
    const rig = build('soft-anime-cel');
    try {
      expect(rig.paintedFace).toBeTruthy();
      open(rig, 0.3);
      for (const n of ['palate_and_fauces', 'pharynx_throat', 'tongue', 'teeth_upper', 'gums_upper', 'gums_lower', 'buccal_chamber'])
        expect(isFlat(mesh(rig, n)), n).toBe(true);
      expect((mesh(rig, 'tongue').material as THREE.MeshBasicMaterial).color.getHexString()).toBe(DRAWN_MOUTH_COLORS.tongue.slice(1));
      expect(shown(mesh(rig, 'teeth_band_upper'))).toBe(true);
      expect(mesh(rig, 'teeth_lower').visible).toBe(false);
      // Below the lower band's opening it stays down; a wide-open mouth shows it at full height.
      expect(LOWER_BAND_OPEN[0]).toBeGreaterThan(0.3);
      expect(mesh(rig, 'teeth_band_lower').visible).toBe(false);
      open(rig, 1);
      const lower = mesh(rig, 'teeth_band_lower');
      expect(lower.visible).toBe(true);
      expect(lower.scale.y).toBeCloseTo(1, 3);
      // The head's own mouth lining is drawn in the interior tone too.
      const head = rig.root.getObjectByName('head_skin') as THREE.SkinnedMesh;
      expect((head.material as THREE.Material[])[1]!.type).toBe('MeshBasicMaterial');
    } finally {
      rig.dispose();
    }
  });

  it('mouth inspection shows the anatomy, and the drawn mouth comes back after it', () => {
    stubDocument();
    const rig = build('soft-anime-cel');
    try {
      open(rig, 0.3);
      rig.setInspectionVisibility!({ interiorPortId: 'mouth' });
      // At once, before the next frame.
      expect(mesh(rig, 'tongue').material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      rig.update(1 / 30, 2);
      for (const n of ['palate_and_fauces', 'pharynx_throat', 'tongue', 'teeth_upper', 'teeth_lower', 'gums_upper'])
        expect(isFlat(mesh(rig, n)), n).toBe(false);
      expect(mesh(rig, 'tongue').material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
      expect(mesh(rig, 'teeth_band_upper').visible).toBe(false);
      expect(mesh(rig, 'teeth_band_lower').visible).toBe(false);
      expect(mesh(rig, 'teeth_lower').visible).toBe(true);
      rig.setInspectionVisibility!({ interiorPortId: null });
      rig.update(1 / 30, 3);
      expect(isFlat(mesh(rig, 'tongue'))).toBe(true);
      expect(mesh(rig, 'teeth_band_upper').visible).toBe(true);
    } finally {
      rig.dispose();
    }
  });

  it('the anatomy is unchanged: same oral meshes and tooth geometry as without a painted face, plus the two bands', () => {
    const plain = build('soft-anime-cel');
    stubDocument();
    const drawn = build('soft-anime-cel');
    try {
      expect(plain.paintedFace ?? null).toBeNull();
      const names = (rig: ReturnType<typeof build>) => {
        const out: string[] = [];
        oral(rig).traverse((o) => void ((o as THREE.Mesh).isMesh && out.push(o.name)));
        return out;
      };
      expect(names(drawn).filter((n) => !n.startsWith('teeth_band_'))).toEqual(names(plain));
      expect(
        names(drawn)
          .filter((n) => n.startsWith('teeth_band_'))
          .sort(),
      ).toEqual(['teeth_band_lower', 'teeth_band_upper']);
      for (const n of ['teeth_upper', 'teeth_lower', 'gums_upper', 'tongue']) {
        const a = mesh(plain, n).geometry.getAttribute('position').array;
        const b = mesh(drawn, n).geometry.getAttribute('position').array;
        expect(Array.from(b), n).toEqual(Array.from(a));
      }
      expect(drawn.getOralDebugMetrics!()!.visibleTeethCount).toBe(plain.getOralDebugMetrics!()!.visibleTeethCount);
    } finally {
      plain.dispose();
      drawn.dispose();
    }
  });

  it('chosen dental options still show: gold on the band, a gap for a missing tooth, braces in their own colour', () => {
    stubDocument();
    const rig = build('soft-anime-cel', { dentalTeeth: '7:gold-crown,8:missing', orthodontics: 'ceramic-braces' });
    try {
      open(rig, 0.3);
      const band = mesh(rig, 'teeth_band_upper');
      const col = band.geometry.getAttribute('color');
      const gold = new THREE.Color(DRAWN_MOUTH_COLORS.gold);
      let goldVerts = 0;
      for (let i = 0; i < col.count; i++) if (Math.abs(col.getX(i) - gold.r) < 1e-4 && Math.abs(col.getZ(i) - gold.b) < 1e-4) goldVerts++;
      expect(goldVerts).toBeGreaterThan(0);
      expect(isFlat(mesh(rig, 'gold_teeth_upper'))).toBe(true);
      // A missing tooth leaves a gap: one slot (5 vertex pairs) fewer than the same chart without it.
      const full = build('soft-anime-cel', { dentalTeeth: '7:gold-crown', orthodontics: 'ceramic-braces' });
      const fullCount = (full.root.getObjectByName('teeth_band_upper') as THREE.Mesh).geometry.getAttribute('position').count;
      full.dispose();
      expect(band.geometry.getAttribute('position').count).toBe(fullCount - 10);
      const braces = oral(rig).getObjectByName('braces_upper')!;
      const bracket = braces.children[0] as THREE.Mesh;
      expect(isFlat(bracket)).toBe(true);
      // Ceramic stays near-white rather than turning metal grey.
      const c = (bracket.material as THREE.MeshBasicMaterial).color;
      expect(Math.min(c.r, c.g, c.b)).toBeGreaterThan(0.5);
      expect(shown(braces)).toBe(true);
    } finally {
      rig.dispose();
    }
  });

  it('editorial realism keeps the anatomical mouth: no bands, no flat materials', () => {
    stubDocument();
    const rig = build('editorial-realism');
    try {
      open(rig, 0.5);
      expect(rig.paintedFace ?? null).toBeNull();
      expect(oral(rig).getObjectByName('teeth_band_upper')).toBeUndefined();
      oral(rig).traverse((o) => {
        if ((o as THREE.Mesh).isMesh) expect(isFlat(o as THREE.Mesh), o.name).toBe(false);
      });
    } finally {
      rig.dispose();
    }
  });

  it('a tooth band is one ribbon per slot from root to edge, white or gold', () => {
    const geo = buildToothBandGeometry(
      [
        { s0: -0.2, s1: 0, gold: false },
        { s0: 0, s1: 0.2, gold: true },
      ],
      (s) => ({ x: s, z: 0 }),
      0.01,
      -0.01,
      2,
    );
    expect(geo.getAttribute('position').count).toBe(12);
    expect(geo.index!.count).toBe(2 * 2 * 6);
    const ys = new Set(Array.from({ length: 12 }, (_, i) => geo.getAttribute('position').getY(i)));
    expect([...ys].sort()).toEqual([Math.fround(-0.01), Math.fround(0.01)]);
    expect(geo.getAttribute('color').getX(11)).toBeCloseTo(new THREE.Color(DRAWN_MOUTH_COLORS.gold).r, 5);
  });
});
